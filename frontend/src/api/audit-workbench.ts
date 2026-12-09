/**
 * 数据审核办理入口。
 * 审核列表和单笔送审在这里；批量办理面板只在点击后才加载。
 */
import { runAction } from '@/api/local-service'
import { allRows, listRows, saveRows } from '@/data/local-store'
import type { AuditDecision, EntryRow } from '@/data/types'
import { auditSourceLink, decisionOf } from '@/domain/audit'

const AUDIT_MODULE = 'audit'

export const DECISION_OPTIONS: AuditDecision[] = ['通过', '驳回']

export type AuditListRow = {
  id: number
  auditNo: string
  conclusion: string
  date: string
  regNo: string
  sourceModule: 'lab' | 'monthly' | ''
  sourceModuleName: string
  sourceRegNo: string
  sourceVersion: string
  status: string
  accepted: boolean
  decision: AuditDecision | ''
  note: string
}

const SOURCE_NAME: Record<string, string> = { lab: '分析报告', monthly: '监测月报' }

export function auditListRows(): AuditListRow[] {
  return listRows(AUDIT_MODULE).map((row: EntryRow) => {
    const link = auditSourceLink(row)
    return {
      id: Number(row.id),
      auditNo: String(row['审核编号'] || row.id),
      conclusion: String(row['审核结论'] || ''),
      date: String(row['审核日期'] || ''),
      regNo: String(row['登记编号'] || ''),
      sourceModule: link.module,
      sourceModuleName: SOURCE_NAME[link.module] || '',
      sourceRegNo: link.regNo,
      sourceVersion: link.version,
      status: String(row.status || ''),
      accepted: String(row['受理结果'] || '') === '已受理',
      decision: decisionOf(row) ?? '',
      note: String(row['附注'] || ''),
    }
  })
}

/** 单笔送审：先记下审核员选的结论，再沿用原有「提交审核」流转。 */
export async function submitSingleAudit(auditId: number, decision: AuditDecision): Promise<{ ok: boolean; message: string }> {
  const rows = listRows(AUDIT_MODULE)
  const index = rows.findIndex((row: EntryRow) => Number(row.id) === Number(auditId))
  if (index < 0) return { ok: false, message: `没有找到编号为 ${auditId} 的数据审核` }
  if (String(rows[index]['受理结果'] || '') === '已受理') {
    return { ok: false, message: '该审核已办结，重复提交不再生效' }
  }
  const conclusion = decision === '通过' ? '通过' : '驳回-数据异常'
  saveRows(
    AUDIT_MODULE,
    rows.map((row: EntryRow, i: number) => (i === index ? ({ ...row, 审核结论: conclusion } as EntryRow) : row)),
  )
  const action = await runAction(AUDIT_MODULE, Number(auditId), '提交审核')
  if (!action.ok) return action

  const { applyAuditDecision } = await import('@/domain/audit')
  const updated = listRows(AUDIT_MODULE).find((row: EntryRow) => Number(row.id) === Number(auditId)) as EntryRow
  const result = applyAuditDecision(updated, decision)
  return {
    ok: result.accepted,
    message: result.accepted
      ? `审核已${result.outcome}，来源登记号 ${result.link.regNo} 已回写`
      : `审核未受理：${result.reason}`,
  }
}

export function allAuditRows(): EntryRow[] {
  return allRows()['audit'] ?? []
}
