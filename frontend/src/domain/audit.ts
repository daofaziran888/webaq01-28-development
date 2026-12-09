import { listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

export const MODULE = 'audit'
export const ENTITY = '数据审核'
export const NAME = '数据审核'
export const OPERATION_TERM = "提交审核"
export const FIELDS = ["审核编号", "审核结论", "审核日期", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["审核编号", "审核结论", "审核日期"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交审核": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

// === 审核对象关联：登记号 + 生效版本 ===
// 审核针对的是某个登记号下的某一个生效版本；受理时必须按这两个键回到原台账核对。

export type AuditDecision = '通过' | '驳回'
export type SourceModuleKey = 'lab' | 'monthly'
export type AuditSourceLink = {
  module: SourceModuleKey | ''
  regNo: string
  version: string
  sample: string
}
export type AuditSourceView = {
  link: AuditSourceLink
  found: boolean
  /** 与审核登记号相同、同属一个来源的全部版本 */
  versions: EntryRow[]
  /** 审核针对的那一版（有版本号时按版本号精确匹配） */
  examined: EntryRow | null
  /** 该登记号目前生效的版本 */
  current: EntryRow | null
}

const SOURCE_LABEL: Record<SourceModuleKey, string> = {
  lab: '分析报告',
  monthly: '监测月报',
}

export function sourceModuleName(module: SourceModuleKey | ''): string {
  return module ? SOURCE_LABEL[module] : ''
}

export function decisionOf(row: EntryRow): AuditDecision | null {
  const text = String(row['审核结论'] || '')
  if (text.includes('未受理')) return null
  if (text.includes('不通过') || text.includes('驳回')) return '驳回'
  if (text.includes('通过') || text.includes('合格')) return '通过'
  return null
}

function noteText(row: EntryRow): string {
  return String(row['附注'] || '')
}

/** 解析审核指向的来源：优先读审核行上的关联字段，旧数据从附注里还原。 */
export function auditSourceLink(row: EntryRow): AuditSourceLink {
  const moduleField = String(row['来源模块'] || '')
  const regNoField = String(row['来源登记号'] || '')
  const versionField = String(row['来源版本'] || '')
  const sampleField = String(row['来源样本'] || '')
  if (regNoField) {
    const module: SourceModuleKey | '' =
      moduleField === 'lab' || moduleField === 'monthly'
        ? moduleField
        : inferModuleFromNote(noteText(row))
    return { module, regNo: regNoField, version: versionField, sample: sampleField }
  }

  const note = noteText(row)
  const module = inferModuleFromNote(note)
  if (!module) return { module: '', regNo: '', version: '', sample: '' }

  const regMatch = note.match(/登记号[：:\s]*([A-Za-z0-9_.\-/]+)/)
  let regNo = regMatch ? regMatch[1] : ''
  let version = ''
  const versionMatch = note.match(/生效版本[：:\s]*([A-Za-z0-9_.\-/]+)/)
  if (versionMatch) version = versionMatch[1]

  // 旧版附注没有登记号时，按样本编号/统计月份回查台账，反推出登记号。
  if (!regNo) {
    const rows = listRows(module)
    if (module === 'lab') {
      const sampleMatch = note.match(/[A-Za-z0-9_.\-/]+/)
      if (sampleMatch) {
        const sample = sampleMatch[0]
        const hit = rows.find((r) => {
          const value = String(r['样本编号'] || '')
          return value === sample || value.startsWith(sample) || sample.startsWith(value)
        })
        if (hit) {
          regNo = String(hit['登记编号'] || '')
          version = version || String(hit['生效版本'] || '')
        }
      }
    } else {
      const hit = rows.find((r) => {
        const month = String(r['统计月份'] || '')
        const basin = String(r['流域名称'] || '')
        return (month && note.includes(month)) || (basin && note.includes(basin))
      })
      if (hit) {
        regNo = String(hit['登记编号'] || '')
        version = version || String(hit['生效版本'] || '')
      }
    }
  }

  let sample = sampleField
  if (!sample) {
    const sampleMatch = note.match(/样本编号[：:\s]*([A-Za-z0-9_.\-/]+)/)
    if (sampleMatch) sample = sampleMatch[1]
  }
  return { module, regNo, version, sample }
}

function inferModuleFromNote(note: string): SourceModuleKey | '' {
  if (note.includes('分析报告') || note.includes('LAB') || note.includes('样本编号')) return 'lab'
  if (note.includes('监测月报') || note.includes('月报')) return 'monthly'
  return ''
}

/** 按登记号（与生效版本）到来源台账核对，列出同号的全部版本。 */
export function auditSourceView(row: EntryRow): AuditSourceView {
  const link = auditSourceLink(row)
  const empty: AuditSourceView = { link, found: false, versions: [], examined: null, current: null }
  if (!link.module || !link.regNo) return empty

  const versions = listRows(link.module).filter(
    (r) => String(r['登记编号'] || '') === link.regNo,
  )
  if (versions.length === 0) return empty

  const examined = link.version
    ? versions.find((r) => String(r['生效版本'] || '') === link.version) ?? null
    : latestVersion(versions)
  const current = latestVersion(versions)
  return { link, found: true, versions, examined, current }
}

function markAuditRefused(row: EntryRow, reason: string): void {
  const audits = listRows('audit')
  const updated: EntryRow = {
    ...row,
    status: '已确认',
    pending: false,
    审核结论: '未受理',
    受理结果: '未受理',
    受理说明: reason,
  }
  saveRows('audit', audits.map((r) => (Number(r.id) === Number(row.id) ? updated : r)))
}

function latestVersion(rows: EntryRow[]): EntryRow | null {
  if (rows.length === 0) return null
  return rows.reduce((a, b) => (Number(a.id) >= Number(b.id) ? a : b))
}

/** 来源是否仍停在审核当时的状态：同版本、且为已确认。 */
function acceptanceProblem(view: AuditSourceView): string {
  const { link, examined, current } = view
  if (!view.found) return `在${SOURCE_LABEL[link.module as SourceModuleKey]}台账中找不到登记号 ${link.regNo}`
  if (!examined) return `登记号 ${link.regNo} 下找不到生效版本 ${link.version || '（未知）'}`
  if (current && examined && Number(current.id) !== Number(examined.id)) {
    return `登记号 ${link.regNo} 已有新版本 ${String(current['生效版本'] || '')}，原版本 ${link.version} 不再受理`
  }
  if (String(examined.status) === '已撤回') {
    return `来源记录 ${link.regNo} 已撤回，保留撤回结果，不再受理本次审核决定`
  }
  if (String(examined.status) !== '已确认') {
    return `来源记录 ${link.regNo} 当前状态为「${String(examined.status)}」，不是可审核的已确认版本`
  }
  return ''
}

function appendAuditNote(source: EntryRow, auditNo: string, decision: AuditDecision, batchKey: string): string {
  const note = String(source['附注'] || '')
  const marker = `审核${auditNo}${decision === '通过' ? '通过' : '驳回'}`
  if (note.includes(marker)) return note
  const addition = `${marker}${batchKey ? `（批次${batchKey}）` : ''}`
  return note ? `${note}；${addition}` : addition
}

function currentAuditRow(row: EntryRow): EntryRow {
  return listRows('audit').find((r) => Number(r.id) === Number(row.id)) ?? row
}

export type DecisionResult = {
  accepted: boolean
  outcome: '通过' | '驳回' | '未受理'
  reason: string
  link: AuditSourceLink
  sourceBefore: string
  sourceAfter: string
}

/**
 * 对一条审核落实决定：按来源登记号与生效版本回写台账。
 * 来源已撤回/被新版本替换时不受理，且绝不改动替换后的版本。
 */
export function applyAuditDecision(
  passedRow: EntryRow,
  rawDecision: string,
  batchKey = '',
): DecisionResult {
  const auditRow = currentAuditRow(passedRow)
  const decision: AuditDecision | null =
    rawDecision === '通过'
      ? '通过'
      : rawDecision === '驳回' || rawDecision === '不通过' || rawDecision === '拒绝'
        ? '驳回'
        : decisionOf(auditRow)
  const link = auditSourceLink(auditRow)
  const view = auditSourceView(auditRow)
  const sourceBefore = view.examined ? String(view.examined.status) : ''

  if (!decision) {
    return { accepted: false, outcome: '未受理', reason: '尚未选择通过或驳回决定', link, sourceBefore, sourceAfter: sourceBefore }
  }

  if (String(auditRow['受理结果'] || '') !== '') {
    return { accepted: false, outcome: '未受理', reason: '该审核已有受理结果，重复决定不再生效', link, sourceBefore, sourceAfter: sourceBefore }
  }

  const problem = acceptanceProblem(view)
  if (problem) {
    // 未受理：来源台账保持撤回/原状，替换后的报告也不留下任何审核结论。
    markAuditRefused(auditRow, problem)
    return { accepted: false, outcome: '未受理', reason: problem, link, sourceBefore, sourceAfter: sourceBefore }
  }

  const examined = view.examined as EntryRow
  const auditNo = String(auditRow['审核编号'] || `AUDIT-${auditRow.id}`)
  const date = new Date().toISOString().slice(0, 10)
  const sourceRows = listRows(link.module as SourceModuleKey)
  const updatedSource: EntryRow = {
    ...examined,
    status: decision === '通过' ? '已确认' : '已撤回',
    pending: false,
    abnormal: decision === '驳回',
    审核结论: decision,
    审核批次: batchKey,
    审核日期: date,
    附注: appendAuditNote(examined, auditNo, decision, batchKey),
  }
  saveRows(
    link.module as SourceModuleKey,
    sourceRows.map((r) => (Number(r.id) === Number(examined.id) ? updatedSource : r)),
  )

  const audits = listRows('audit')
  const updatedAudit: EntryRow = {
    ...auditRow,
    status: '已确认',
    pending: false,
    abnormal: decision === '驳回',
    审核结论: decision,
    审核日期: date,
    受理结果: '已受理',
    受理说明: '',
    审核批次: batchKey,
    来源模块: link.module,
    来源登记号: link.regNo,
    来源版本: link.version || String(examined['生效版本'] || ''),
  }
  saveRows('audit', audits.map((r) => (Number(r.id) === Number(auditRow.id) ? updatedAudit : r)))

  return {
    accepted: true,
    outcome: decision,
    reason: decision === '通过' ? '已通过并回写台账' : '已驳回并回写台账',
    link,
    sourceBefore,
    sourceAfter: String(updatedSource.status),
  }
}

/** 是否有对某个原版本成立的驳回（受理过、且来源版本可核对）。 */
export function acceptedRejectionFor(passedRow: EntryRow): boolean {
  const row = currentAuditRow(passedRow)
  if (String(row['受理结果'] || '') !== '已受理') return false
  if (decisionOf(row) !== '驳回') return false
  return auditSourceView(row).examined !== null
}

/** 能否按原登记号、用原样资料办理补正：只在原版本仍在、且没有更新版本接管时成立。 */
export function correctionAvailability(passedRow: EntryRow): { ok: boolean; reason: string } {
  const row = currentAuditRow(passedRow)
  if (String(row['受理结果'] || '') !== '已受理' || decisionOf(row) !== '驳回') {
    return { ok: false, reason: '没有对该原版本成立的驳回，不能按原登记号办理补正' }
  }
  const view = auditSourceView(row)
  if (!view.found || !view.examined) {
    return { ok: false, reason: '原登记号或原版本已无法核对，不能按原样资料补正' }
  }
  if (view.current && Number(view.current.id) !== Number(view.examined.id)) {
    return { ok: false, reason: `登记号 ${view.link.regNo} 已有替换版本，补正应在新版本上办理` }
  }
  return { ok: true, reason: '可按原登记号与原始样资料办理补正' }
}

/** 按原登记号、原样资料补正出一条新版本草稿（不动原版本）。 */
export function createCorrection(row: EntryRow): { ok: boolean; entry: EntryRow | null; message: string } {
  const availability = correctionAvailability(row)
  if (!availability.ok) return { ok: false, entry: null, message: availability.reason }
  const view = auditSourceView(row)
  const old = view.examined as EntryRow
  const module = view.link.module as SourceModuleKey
  const rows = listRows(module)
  const id = Math.max(0, ...rows.map((r) => Number(r.id) || 0)) + 1
  const auditNo = String(row['审核编号'] || row.id)
  const copyFields =
    module === 'lab'
      ? ['样本编号', '检测指标', '分析方法']
      : ['统计月份', '流域名称', '达标率']
  const entry: EntryRow = {
    id,
    status: '草稿',
    pending: true,
    abnormal: false,
    ...Object.fromEntries(copyFields.map((f) => [f, old[f] ?? ''])),
    登记编号: view.link.regNo,
    负责人: String(old['负责人'] || ''),
    生效版本: `补正-${auditNo}`,
    附注: `按原登记号 ${view.link.regNo} 补正，依据审核 ${auditNo}`,
  }
  saveRows(module, [...rows, entry])
  return { ok: true, entry, message: `已按登记号 ${view.link.regNo} 的原始样资料补正，新版本「${entry['生效版本']}」` }
}

// === 兼容旧调用 ===

/** 获取审核关联的分析报告（消费者：audit→lab） */
export function getLabReportForAudit(auditRow: EntryRow): EntryRow | null {
  const view = auditSourceView(auditRow)
  if (view.link.module === 'lab') return view.examined ?? view.current
  return null
}

/** 获取审核关联的监测月报（消费者：audit→monthly） */
export function getMonthlyReportForAudit(auditRow: EntryRow): EntryRow | null {
  const view = auditSourceView(auditRow)
  if (view.link.module === 'monthly') return view.examined ?? view.current
  return null
}

/** 获取审核关联的超标报警（消费者：audit→alert） */
export function getAlertsForAudit(auditRow: EntryRow): EntryRow[] {
  return listRows('alert').filter((r) =>
    String(r['附注'] || '').includes(`#${auditRow.id}`) || String(r['登记编号']).includes(String(auditRow['审核编号'] || '').substring(5, 9))
  )
}

/** 审核不通过时撤回关联记录状态（旧调用方式，保留为按登记号落实驳回）。 */
export function rejectAuditAndRevert(auditRow: EntryRow): { revertedModules: string[]; revertCount: number } {
  const decision = decisionOf(auditRow)
  if (decision !== '驳回') {
    return { revertedModules: [], revertCount: 0 }
  }
  const result = applyAuditDecision(auditRow, '驳回')
  return {
    revertedModules: result.accepted ? [result.link.module].filter(Boolean) as string[] : [],
    revertCount: result.accepted ? 1 : 0,
  }
}

/** 审核通过率统计（转换者：audit→按结论聚合） */
export function auditPassRate(): { total: number; passed: number; rejected: number; rate: number } {
  const recs = listRows('audit').filter((r) => String(r['受理结果'] || '') === '已受理')
  const passed = recs.filter((r) => decisionOf(r) === '通过').length
  const rejected = recs.filter((r) => decisionOf(r) === '驳回').length
  return { total: recs.length, passed, rejected, rate: recs.length > 0 ? passed / recs.length : 0 }
}

export type AuditProbe = {
  auditNo: string
  auditStatus: string
  decision: AuditDecision | null
  accepted: boolean
  sourceModule: string
  sourceRegNo: string
  sourceVersion: string
  sourceStatus: string
  currentVersion: string
  /** 是否存在对原版本成立的驳回。 */
  rejectionOnOriginal: boolean
  /** 能否按原登记号、用原来样资料办理补正。 */
  correction: { ok: boolean; reason: string }
  note: string
}

/** 从审核列表进入时核对一条审核的实际结果。 */
export function probeAudit(row: EntryRow): AuditProbe {
  const view = auditSourceView(row)
  const decision = decisionOf(row)
  const accepted = String(row['受理结果'] || '') === '已受理'
  return {
    auditNo: String(row['审核编号'] || row.id),
    auditStatus: String(row.status || ''),
    decision,
    accepted,
    sourceModule: sourceModuleName(view.link.module),
    sourceRegNo: view.link.regNo,
    sourceVersion: view.link.version || String(view.examined?.['生效版本'] || ''),
    sourceStatus: String(view.examined?.status || ''),
    currentVersion: String(view.current?.['生效版本'] || ''),
    rejectionOnOriginal: accepted && decision === '驳回' && Boolean(view.examined),
    correction: correctionAvailability(row),
    note: String(row['附注'] || ''),
  }
}

/** 审核与来源的核对摘要，列表和回执都按登记号引用同一份结果。 */
export function auditSummary(row: EntryRow): {
  auditNo: string
  sourceModule: string
  sourceRegNo: string
  sourceVersion: string
  outcome: '已受理-通过' | '已受理-驳回' | '未受理' | '待办理'
  reason: string
} {
  const view = auditSourceView(row)
  const accepted = String(row['受理结果'] || '') === '已受理'
  const refused = String(row['受理结果'] || '') === '未受理'
  const decision = decisionOf(row)
  return {
    auditNo: String(row['审核编号'] || row.id),
    sourceModule: sourceModuleName(view.link.module),
    sourceRegNo: view.link.regNo,
    sourceVersion: view.link.version || String(view.examined?.['生效版本'] || ''),
    outcome: accepted && decision === '通过' ? '已受理-通过'
      : accepted && decision === '驳回' ? '已受理-驳回'
        : refused ? '未受理' : '待办理',
    reason: String(row['受理说明'] || ''),
  }
}
