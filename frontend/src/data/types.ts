/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 审核员为一条待办选定的结论。 */
export type AuditDecision = '通过' | '驳回'

/** 批次受理时逐项回执：按原登记号分别记录是否受理、写回后的来源状态。 */
export type AuditBatchItemResult = {
  auditId: number
  auditNo: string
  decision: AuditDecision
  sourceModule: 'lab' | 'monthly' | ''
  sourceRegNo: string
  sourceVersion: string
  currentVersion: string
  sourceStatusBefore: string
  sourceStatusAfter: string
  accepted: boolean
  outcome: '通过' | '驳回' | '未受理'
  reason: string
  /** 是否存在对原版本成立的驳回（受理且结论为驳回）。 */
  rejectionOnOriginal: boolean
  /** 能否按原登记号、用原来样资料办理补正。 */
  correctionOk: boolean
  correctionReason: string
}

export type AuditBatchReceipt = {
  key: string
  submittedAt: string
  items: AuditBatchItemResult[]
  accepted: number
  rejected: number
  refused: number
}
