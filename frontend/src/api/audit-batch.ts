import { listBatches, listRows, saveBatchReceipt } from '@/data/local-store'
import type { AuditBatchItemResult, AuditBatchReceipt, EntryRow } from '@/data/types'
import {
  applyAuditDecision,
  auditSourceView,
  correctionAvailability,
  createCorrection,
  decisionOf,
  probeAudit,
  sourceModuleName,
  type AuditDecision,
  type SourceModuleKey,
} from '@/domain/audit'

/** 审核可进入批次的记录：尚未办结的审核条目。 */
export function isBatchCandidate(row: EntryRow): boolean {
  if (String(row['受理结果'] || '') !== '') return false
  if (decisionOf(row) !== null) return false
  return ['草稿', '待确认'].includes(String(row.status))
}

export type BatchCandidate = {
  auditId: number
  auditNo: string
  sourceModule: SourceModuleKey | ''
  sourceModuleName: string
  sourceRegNo: string
  sourceVersion: string
  sourceStatus: string
  sourceCurrentVersion: string
  sourceReplaced: boolean
  sample: string
  selectable: boolean
  note: string
}

export function listBatchCandidates(): BatchCandidate[] {
  return listRows('audit')
    .filter(isBatchCandidate)
    .map((row) => {
      const view = auditSourceView(row)
      return {
        auditId: Number(row.id),
        auditNo: String(row['审核编号'] || ''),
        sourceModule: view.link.module,
        sourceModuleName: sourceModuleName(view.link.module),
        sourceRegNo: view.link.regNo,
        sourceVersion: view.link.version || String(view.examined?.['生效版本'] || ''),
        sourceStatus: String(view.examined?.status || ''),
        sourceCurrentVersion: String(view.current?.['生效版本'] || ''),
        sourceReplaced: Boolean(view.current && view.examined && Number(view.current.id) !== Number(view.examined.id)),
        sample: view.link.sample,
        selectable: view.found,
        note: String(row['附注'] || ''),
      }
    })
}

/** 批次键由「审核编号 + 决定」共同决定，同一批在不同页面重复提交只会命中同一张回执。 */
export function batchKey(decisions: { auditId: number; decision: AuditDecision }[]): string {
  const canonical = decisions
    .map((item) => `${item.auditId}:${item.decision}`)
    .sort()
    .join('|')
  let hash = 0x811c9dc5
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `B${hash.toString(16).toUpperCase().padStart(8, '0')}`
}

export type BatchSubmitResult = {
  receipt: AuditBatchReceipt
  duplicate: boolean
  message: string
}

/**
 * 批量受理：按每条审核的原登记号与原版本分别落实决定。
 * 已经存在同键回执时直接返回它，不重复写台账。
 */
export function submitAuditBatch(
  decisions: { auditId: number; decision: AuditDecision }[],
): BatchSubmitResult {
  const key = batchKey(decisions)
  const existing = listBatches().find((item) => item.key === key)
  if (existing) {
    return {
      receipt: existing,
      duplicate: true,
      message: `批次 ${key} 已受理过，本次重复提交不再生效`,
    }
  }

  const submittedAt = new Date().toISOString()
  const items: AuditBatchItemResult[] = []
  for (const item of decisions) {
    const row = listRows('audit').find((r) => Number(r.id) === item.auditId)
    if (!row) {
      items.push({
        auditId: item.auditId,
        auditNo: String(item.auditId),
        decision: item.decision,
        sourceModule: '',
        sourceRegNo: '',
        sourceVersion: '',
        currentVersion: '',
        sourceStatusBefore: '',
        sourceStatusAfter: '',
        accepted: false,
        outcome: '未受理',
        reason: '审核记录已不存在',
        rejectionOnOriginal: false,
        correctionOk: false,
        correctionReason: '审核记录已不存在',
      })
      continue
    }
    const view = auditSourceView(row)
    const result = applyAuditDecision(row, item.decision, key)
    const current = listRows('audit').find((r) => Number(r.id) === Number(row.id)) ?? row
    const probe = probeAudit(current)
    items.push({
      auditId: Number(row.id),
      auditNo: String(row['审核编号'] || row.id),
      decision: item.decision,
      sourceModule: result.link.module,
      sourceRegNo: result.link.regNo,
      sourceVersion: result.link.version || String(view.examined?.['生效版本'] || ''),
      currentVersion: String(view.current?.['生效版本'] || ''),
      sourceStatusBefore: result.sourceBefore,
      sourceStatusAfter: result.sourceAfter,
      accepted: result.accepted,
      outcome: result.outcome,
      reason: result.reason,
      rejectionOnOriginal: probe.rejectionOnOriginal,
      correctionOk: probe.correction.ok,
      correctionReason: probe.correction.reason,
    })
  }

  const receipt: AuditBatchReceipt = {
    key,
    submittedAt,
    items,
    accepted: items.filter((i) => i.accepted).length,
    rejected: items.filter((i) => i.accepted && i.outcome === '驳回').length,
    refused: items.filter((i) => !i.accepted).length,
  }
  saveBatchReceipt(receipt)
  return { receipt, duplicate: false, message: `批次 ${key} 已受理` }
}

/** 读取回执（可为空）。 */
export function findReceipt(key: string): AuditBatchReceipt | null {
  return listBatches().find((item) => item.key === key) ?? null
}

/** 按原登记号、原样资料补正，回执里能直接看到。 */
export function submitCorrection(auditId: number): { ok: boolean; message: string } {
  const row = listRows('audit').find((r) => Number(r.id) === auditId)
  if (!row) return { ok: false, message: '审核记录已不存在' }
  const result = createCorrection(row)
  return { ok: result.ok, message: result.message }
}
