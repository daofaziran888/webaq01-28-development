import { describe, it, expect, beforeEach } from 'vitest'

import { saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import { LAB_ROWS, AUDIT_ROWS, MONTHLY_ROWS } from '@/data/audit-seed'
import {
  applyAuditDecision,
  auditSourceView,
  correctionAvailability,
  createCorrection,
  probeAudit,
} from '@/domain/audit'
import { batchKey, submitAuditBatch } from '@/api/audit-batch'

function reset(options: { withdrawB42?: boolean } = { withdrawB42: true }) {
  const labRows = LAB_ROWS.map((row) => ({ ...row }))
  if (options.withdrawB42 !== false) {
    const target = labRows.find((row) => row['登记编号'] === 'RX-B42')
    if (target) {
      target.status = '已撤回'
      target.pending = false
    }
  }
  saveRows('lab', labRows)
  saveRows('monthly', MONTHLY_ROWS.map((row) => ({ ...row })))
  saveRows('audit', AUDIT_ROWS.map((row) => ({ ...row })))
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem('enviro-monitor-desk:batches')
  }
}

function auditRow(id: number): EntryRow {
  const row = AUDIT_ROWS.find((item) => item.id === id)
  return { ...(row as EntryRow) }
}

describe('审核办理：按原登记号与原版本核对', () => {
  beforeEach(reset)

  it('月报通过的审核不能在同一批次里被改成驳回', () => {
    // 同一条审核重复给出不同决定时，只有第一次能落地。
    const row = auditRow(2)
    const first = applyAuditDecision(row, '通过', 'BATCH-1')
    expect(first.accepted).toBe(true)
    expect(first.outcome).toBe('通过')
    // 再拿同一编号的旧快照提交驳回：已被受理结果挡住。
    const second = applyAuditDecision({ ...row }, '驳回', 'BATCH-1')
    expect(second.accepted).toBe(false)
    const monthly = auditSourceView(auditRow(2)).examined
    expect(monthly?.status).toBe('已确认')
  })

  it('原报告已撤回时驳回不落账，撤回保留，替换报告不留下结论', () => {
    const before = { ...auditRow(1) }
    const result = applyAuditDecision(before, '驳回', 'BATCH-2')
    expect(result.accepted).toBe(false)
    expect(result.outcome).toBe('未受理')
    expect(result.link.regNo).toBe('RX-B42')

    const lab = auditSourceView(auditRow(1))
    expect(lab.examined?.status).toBe('已撤回')
    expect(lab.examined?.['审核结论']).toBeUndefined()
    expect(lab.examined?.['审核批次']).toBeUndefined()
    expect(lab.examined?.['附注']).not.toContain('驳回')
  })

  it('未受理的审核没有对旧版成立的驳回，也不能按原号补正', () => {
    const audit = auditRow(1)
    applyAuditDecision(audit, '驳回', 'BATCH-3')
    const after = auditSourceView(audit)
    const probe = probeAudit(audit)
    expect(probe.accepted).toBe(false)
    expect(probe.decision).toBeNull()
    expect(probe.rejectionOnOriginal).toBe(false)
    expect(probe.correction.ok).toBe(false)

    const correction = createCorrection(audit)
    expect(correction.ok).toBe(false)
    expect(correction.entry).toBeNull()
    // 原来源与任何替换版本都没有被写上审核结论
    for (const row of after.versions) {
      expect(row['审核结论']).toBeUndefined()
    }
  })

  it('同一批次重复提交只生效一次（按批次键判定）', () => {
    const decisions = [
      { auditId: 1, decision: '驳回' as const },
      { auditId: 2, decision: '通过' as const },
      { auditId: 3, decision: '驳回' as const },
    ]
    const key = batchKey(decisions)
    expect(key).toMatch(/^B[0-9A-F]{8}$/)
    expect(batchKey([...decisions].reverse())).toBe(key)

    const first = submitAuditBatch(decisions)
    expect(first.duplicate).toBe(false)
    expect(first.receipt.accepted).toBe(2)
    expect(first.receipt.refused).toBe(1)
    // 重复提交：同一键命中回执，不再改台账
    const labRowsBefore = JSON.stringify([...LAB_ROWS])
    const second = submitAuditBatch([...decisions].reverse())
    expect(second.duplicate).toBe(true)
    const after = auditSourceView(auditRow(3))
    expect(after.examined?.status).toBe('已撤回')
    expect(JSON.stringify([...LAB_ROWS])).toBe(labRowsBefore)
  })
})

describe('审核决定对来源的写回', () => {
  beforeEach(() => reset())

  it('通过把月报写回已确认，并记在月报台账', () => {
    const result = applyAuditDecision(auditRow(2), '通过', 'BATCH-X')
    expect(result.accepted).toBe(true)
    const view = auditSourceView(auditRow(2))
    expect(view.examined?.status).toBe('已确认')
    expect(view.examined?.['审核结论']).toBe('通过')
  })

  it('RX-B42 未撤回时可正常驳回并回写原版', () => {
    reset({ withdrawB42: false })
    const result = applyAuditDecision(auditRow(1), '驳回', 'BATCH-Z')
    expect(result.accepted).toBe(true)
    const view = auditSourceView(auditRow(1))
    expect(view.examined?.status).toBe('已撤回')
    expect(view.examined?.['审核结论']).toBe('驳回')
  })

  it('驳回把可审核的原报告撤回，但只是这一版', () => {
    const result = applyAuditDecision(auditRow(3), '驳回', 'BATCH-Y')
    expect(result.accepted).toBe(true)
    const view = auditSourceView(auditRow(3))
    expect(view.examined?.status).toBe('已撤回')
    expect(correctionAvailability(auditRow(3)).ok).toBe(true)
  })
})

describe('替换版本与跨页面重复提交', () => {
  beforeEach(reset)

  it('原报告被替换后，未受理项不给替换版本留下结论', () => {
    // 同一登记号出现新版本 v2，审核仍指向 v1。
    const replacement: EntryRow = {
      id: 90,
      status: '已确认',
      pending: false,
      abnormal: false,
      样本编号: 'LAB-2026-1001-R',
      检测指标: 'COD、氨氮',
      分析方法: '重铬酸钾法',
      登记编号: 'RX-B42',
      负责人: '陆青',
      生效版本: 'v2',
      附注: '替换后报告',
    }
    saveRows('lab', [...LAB_ROWS.map((row) => ({ ...row })), replacement])
    const original = auditRow(1)
    const result = applyAuditDecision(original, '驳回', 'BATCH-R')
    expect(result.accepted).toBe(false)
    const view = auditSourceView(original)
    // v2 与 v1 都没有拿到驳回结论
    for (const row of view.versions) {
      expect(row['审核结论']).toBeUndefined()
      expect(row['审核批次']).toBeUndefined()
    }
    expect(view.current?.['生效版本']).toBe('v2')
    expect(createCorrection(original).ok).toBe(false)
  })

  it('两个页面用同一组决定重复提交，只生成一张回执、只生效一次', () => {
    const decisions = [
      { auditId: 2, decision: '通过' as const },
      { auditId: 3, decision: '驳回' as const },
    ]
    const a = submitAuditBatch(decisions)
    expect(a.duplicate).toBe(false)
    const monthly = auditSourceView(auditRow(2)).examined
    const labBefore = JSON.stringify(auditSourceView(auditRow(3)).versions)
    // 另一个页面还拿着同一组决定
    const b = submitAuditBatch([...decisions].reverse())
    expect(b.duplicate).toBe(true)
    expect(b.receipt.key).toBe(a.receipt.key)
    expect(auditSourceView(auditRow(2)).examined?.status).toBe(monthly?.status)
    expect(JSON.stringify(auditSourceView(auditRow(3)).versions)).toBe(labBefore)
    expect(b.receipt.accepted).toBe(a.receipt.accepted)
  })
})

describe('同一批次内的逐项受理', () => {
  beforeEach(() => reset({ withdrawB42: false }))

  it('同一编号先通过后驳回，驳回不再改掉已通过的月报', () => {
    const result = submitAuditBatch([
      { auditId: 2, decision: '通过' },
      { auditId: 2, decision: '驳回' },
    ])
    expect(result.receipt.items).toHaveLength(2)
    expect(result.receipt.items[0].accepted).toBe(true)
    expect(result.receipt.items[0].outcome).toBe('通过')
    expect(result.receipt.items[1].accepted).toBe(false)
    const view = auditSourceView(auditRow(2))
    expect(view.examined?.status).toBe('已确认')
    expect(view.examined?.['审核结论']).toBe('通过')
    expect(result.receipt.accepted).toBe(1)
    expect(result.receipt.refused).toBe(1)
  })

  it('同一批次里不同来源分别受理，各按原登记号回写', () => {
    const result = submitAuditBatch([
      { auditId: 1, decision: '驳回' },
      { auditId: 2, decision: '通过' },
      { auditId: 3, decision: '通过' },
    ])
    expect(result.receipt.items.map((i) => i.sourceRegNo)).toEqual(['RX-B42', 'BXM-2026-10', 'RX-B43'])
    expect(result.receipt.items.every((i) => i.accepted)).toBe(true)
    expect(auditSourceView(auditRow(2)).examined?.status).toBe('已确认')
    expect(auditSourceView(auditRow(1)).examined?.status).toBe('已撤回')
    expect(auditSourceView(auditRow(3)).examined?.status).toBe('已确认')
    const byNo = Object.fromEntries(result.receipt.items.map((i) => [i.auditNo, i]))
    expect(byNo['AUDIT-0001'].rejectionOnOriginal).toBe(true)
    expect(byNo['AUDIT-0001'].correctionOk).toBe(true)
    expect(byNo['AUDIT-0002'].rejectionOnOriginal).toBe(false)
    expect(byNo['AUDIT-0002'].correctionOk).toBe(false)
  })

  it('对旧版成立的驳回可以按原号原样资料补正，原版保留驳回', () => {
    submitAuditBatch([{ auditId: 1, decision: '驳回' }])
    const correction = createCorrection(auditRow(1))
    expect(correction.ok).toBe(true)
    const view = auditSourceView(auditRow(1))
    expect(view.examined?.status).toBe('已撤回')
    expect(view.examined?.['审核结论']).toBe('驳回')
    expect(view.current?.['生效版本']).toBe('补正-AUDIT-0001')
    expect(view.current?.status).toBe('草稿')
    expect(view.current?.['审核结论']).toBeUndefined()
    expect(view.current?.['登记编号']).toBe('RX-B42')
    expect(view.current?.['样本编号']).toBe('LAB-2026-1001')
    expect(correctionAvailability(auditRow(1)).ok).toBe(false)
  })
})
