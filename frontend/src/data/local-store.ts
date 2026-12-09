import { SEED_ROWS } from './seed'
import type { AuditBatchReceipt, EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'enviro-monitor-desk:entries'
const BATCH_KEY = 'enviro-monitor-desk:batches'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function hasStorage(): boolean {
  return typeof window !== 'undefined' && Boolean(window.localStorage)
}

function readStorage(): Record<string, EntryRow[]> {
  const fallback = clone(SEED_ROWS)
  if (!hasStorage()) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

// 每次都从 localStorage 读：多个页面同时办理时，另一页的撤回、受理结果能马上看到。
export function allRows(): Record<string, EntryRow[]> {
  return readStorage()
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...readStorage(), [key]: rows }
  if (hasStorage()) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}

// === 审核批次回执：批次是否已经生效以这里为准，跨页面重复提交不会再次受理 ===

export function listBatches(): AuditBatchReceipt[] {
  if (!hasStorage()) return []
  const raw = window.localStorage.getItem(BATCH_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as AuditBatchReceipt[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveBatchReceipt(receipt: AuditBatchReceipt): void {
  const records = listBatches()
  const index = records.findIndex((item) => item.key === receipt.key)
  if (index >= 0) records[index] = receipt
  else records.push(receipt)
  if (hasStorage()) {
    window.localStorage.setItem(BATCH_KEY, JSON.stringify(records))
  }
}
