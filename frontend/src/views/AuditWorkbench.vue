<template>
  <section class="page" data-module="audit">
    <header class="page-head">
      <div>
        <h2>数据审核</h2>
        <p class="page-desc">审核列表按审核编号核对来源登记号与原生效版本，未受理的项不产生通过或驳回结论。</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="batch-enter" type="button" @click="openBatch">
          批量办理（{{ pendingCount }} 笔待办）
        </button>
        <button class="btn" data-testid="show-receipt" type="button" @click="showReceipts = !showReceipts">
          {{ showReceipts ? '收起' : '查看' }}批次回执
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <div v-if="notice" class="receipt-banner" data-testid="audit-notice">{{ notice }}</div>
    <div v-if="errorMessage" class="receipt-banner error-text" data-testid="audit-error">{{ errorMessage }}</div>

    <component
      :is="batchComponent"
      v-if="batchVisible && batchComponent"
      :initial-selection="selectedIds"
      @done="refreshAll"
      @close="batchVisible = false"
    />

    <section v-if="showReceipts" class="receipt-panel" data-testid="receipt-panel">
      <h3>批次回执</h3>
      <p v-if="receipts.length === 0" class="cross-empty">还没有已受理的批次</p>
      <article v-for="receipt in receipts" :key="receipt.key" class="receipt-card" :data-testid="`receipt-${receipt.key}`">
        <header class="receipt-head">
          <strong>{{ receipt.key }}</strong>
          <span>{{ receipt.submittedAt.replace('T', ' ').slice(0, 19) }}</span>
          <span>受理 {{ receipt.accepted }} · 驳回 {{ receipt.rejected }} · 未受理 {{ receipt.refused }}</span>
        </header>
        <table class="data-table compact">
          <thead>
            <tr><th>审核编号</th><th>来源</th><th>原登记号</th><th>原版本</th><th>决定</th><th>结果</th><th>对旧版成立的驳回</th><th>按原号补正</th><th>说明</th></tr>
          </thead>
          <tbody>
            <tr v-for="item in receipt.items" :key="item.auditId" :data-testid="`receipt-item-${item.auditNo}`" :data-accepted="item.accepted ? 'yes' : 'no'">
              <td>{{ item.auditNo }}</td>
              <td>{{ moduleName(item.sourceModule) }}</td>
              <td>{{ item.sourceRegNo || '—' }}</td>
              <td>{{ item.sourceVersion || '—' }}</td>
              <td>{{ item.decision }}</td>
              <td :class="item.accepted ? 'ok-text' : 'error-text'">{{ item.outcome }}</td>
              <td :data-testid="`receipt-rejection-${item.auditNo}`">{{ item.rejectionOnOriginal ? '有' : '无' }}</td>
              <td :data-testid="`receipt-correction-${item.auditNo}`">{{ item.correctionOk ? '可以' : '不可以' }}</td>
              <td>{{ item.reason }}</td>
            </tr>
          </tbody>
        </table>
      </article>
    </section>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th>选择</th>
          <th>审核编号</th>
          <th>审核结论</th>
          <th>来源模块</th>
          <th>来源登记号</th>
          <th>来源版本</th>
          <th>受理结果</th>
          <th>当前状态</th>
          <th>决定与核对</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.id"
          :data-testid="`audit-row-${row.auditNo}`"
          :data-status="row.status"
          :data-accepted="row.accepted ? '已受理' : (row.rejected ? '未受理' : '未办理')"
        >
          <td>
            <input
              type="checkbox"
              :data-testid="`select-${row.auditNo}`"
              :checked="selected.has(row.id)"
              :disabled="row.accepted || row.rejected"
              @change="toggle(row.id)"
            />
          </td>
          <td>{{ row.auditNo }}</td>
          <td>{{ row.conclusion }}</td>
          <td>{{ moduleName(row.sourceModule) }}</td>
          <td>{{ row.sourceRegNo || '—' }}</td>
          <td>{{ row.sourceVersion || '—' }}</td>
          <td :class="row.accepted ? 'ok-text' : (row.rejected ? 'error-text' : '')">
            {{ row.accepted ? '已受理' : (row.rejected ? '未受理' : '待办理') }}
          </td>
          <td>{{ row.status }}</td>
          <td class="row-actions">
            <button
              v-for="option in DECISION_OPTIONS"
              :key="option"
              class="link"
              type="button"
              :data-testid="`decision-${row.auditNo}-${option}`"
              :disabled="row.accepted || row.rejected"
              @click="pick(row.id, option)"
            >{{ row.pendingDecision === option ? `✓${option}` : option }}</button>
            <button
              class="link"
              type="button"
              :data-testid="`submit-${row.auditNo}`"
              :disabled="row.accepted || row.rejected"
              @click="submitOne(row)"
            >提交审核</button>
            <button
              class="link"
              type="button"
              :data-testid="`probe-${row.auditNo}`"
              @click="toggleProbe(row.auditNo)"
            >核对</button>
            <button
              v-if="row.accepted && probeFor(row)?.correction.ok"
              class="link"
              type="button"
              :data-testid="`correct-${row.auditNo}`"
              @click="correct(row)"
            >按原样补正</button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td colspan="9" class="empty-state">暂无待办理的数据审核</td>
        </tr>
      </tbody>
    </table></div>

    <section v-if="probeOpen" class="cross-panel" data-testid="audit-probe">
      <h4>审核核对 · {{ probeOpen }}</h4>
      <dl class="probe-grid">
        <dt>审核状态</dt><dd>{{ currentProbe?.auditStatus }}</dd>
        <dt>结论</dt><dd>{{ currentProbe?.decision || '无' }}</dd>
        <dt>是否受理</dt><dd>{{ currentProbe?.accepted ? '已受理' : '未受理' }}</dd>
        <dt>来源</dt><dd>{{ currentProbe?.sourceModule }} / {{ currentProbe?.sourceRegNo }} / {{ currentProbe?.sourceVersion || '—' }}</dd>
        <dt>来源当前版本</dt><dd>{{ currentProbe?.currentVersion || '—' }}</dd>
        <dt>来源当前状态</dt><dd>{{ currentProbe?.sourceStatus || '—' }}</dd>
        <dt>对旧版成立的驳回</dt><dd :data-testid="`probe-rejection-${probeOpen}`">{{ currentProbe?.rejectionOnOriginal ? '有' : '无' }}</dd>
        <dt>按原号补正</dt><dd :data-testid="`probe-correction-${probeOpen}`">{{ currentProbe?.correction.ok ? '可以' : '不可以' }}（{{ currentProbe?.correction.reason }}）</dd>
      </dl>
    </section>

    <footer class="page-foot">
      <span>共 {{ pendingCount }} 条待办理审核</span>
      <span v-if="sideNote" class="side-effect-note">{{ sideNote }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { listBatches, listRows } from '@/data/local-store'
import type { AuditBatchReceipt, AuditDecision, EntryRow } from '@/data/types'
import { auditSourceLink, decisionOf } from '@/domain/audit'
import type { AuditProbe } from '@/domain/audit'

const DECISION_OPTIONS: AuditDecision[] = ['通过', '驳回']
const SOURCE_NAME: Record<string, string> = { lab: '分析报告', monthly: '监测月报' }

type Row = {
  id: number
  auditNo: string
  conclusion: string
  date: string
  sourceModule: 'lab' | 'monthly' | ''
  sourceRegNo: string
  sourceVersion: string
  status: string
  accepted: boolean
  rejected: boolean
  pendingDecision: AuditDecision | ''
  note: string
  raw: EntryRow
}

const rows = ref<Row[]>([])
const selected = ref<Set<number>>(new Set())
const batchVisible = ref(false)
const batchComponent = ref<unknown>(null)
const showReceipts = ref(false)
const receipts = ref<AuditBatchReceipt[]>([])
const probeOpen = ref('')
const probes = ref<Record<string, AuditProbe>>({})
const notice = ref('')
const errorMessage = ref('')
const sideNote = ref('')

function moduleName(key: string): string {
  return SOURCE_NAME[key] || '—'
}

function loadRows() {
  rows.value = listRows('audit').map((raw: EntryRow) => {
    const link = auditSourceLink(raw)
    const decision = decisionOf(raw)
    const accepted = String(raw['受理结果'] || '') === '已受理'
    const rejected = !accepted && String(raw['受理结果'] || '') === '未受理'
    return {
      id: Number(raw.id),
      auditNo: String(raw['审核编号'] || raw.id),
      conclusion: String(raw['审核结论'] || ''),
      date: String(raw['审核日期'] || ''),
      sourceModule: link.module,
      sourceRegNo: link.regNo,
      sourceVersion: link.version,
      status: String(raw.status || ''),
      accepted,
      rejected,
      pendingDecision: decision ?? '',
      note: String(raw['附注'] || ''),
      raw,
    }
  })
  selected.value = new Set()
  probes.value = {}
}

function loadReceipts() {
  receipts.value = [...listBatches()].sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1))
}

function refreshAll() {
  loadRows()
  loadReceipts()
}

function toggle(id: number) {
  if (selected.value.has(id)) selected.value.delete(id)
  else selected.value.add(id)
  selected.value = new Set(selected.value)
}

function pick(id: number, decision: AuditDecision) {
  const row = rows.value.find((item) => item.id === id)
  if (!row) return
  row.pendingDecision = row.pendingDecision === decision ? '' : decision
  selected.value.add(id)
  selected.value = new Set(selected.value)
}

function probeFor(row: Row): AuditProbe | undefined {
  return probes.value[row.auditNo]
}

async function loadProbes() {
  const { probeAudit } = await import('@/domain/audit')
  const next: Record<string, AuditProbe> = {}
  for (const row of rows.value) next[row.auditNo] = probeAudit(row.raw)
  probes.value = next
}

async function toggleProbe(auditNo: string) {
  if (Object.keys(probes.value).length === 0) await loadProbes()
  probeOpen.value = probeOpen.value === auditNo ? '' : auditNo
}

const currentProbe = computed(() => (probeOpen.value ? probes.value[probeOpen.value] : undefined))

const selectedIds = computed(() => [...selected.value])

const pendingCount = computed(() => rows.value.filter((row) => !row.accepted && !row.rejected).length)

const stats = computed(() => [
  { label: '审核总数', value: rows.value.length },
  { label: '待办理', value: pendingCount.value },
  { label: '已受理', value: rows.value.filter((row) => row.accepted).length },
])

const statusSummary = computed(() =>
  ['草稿', '待确认', '已确认', '已撤回'].map((status) => ({
    status,
    count: rows.value.filter((row) => row.status === status).length,
  })),
)

async function submitOne(row: Row) {
  notice.value = ''
  errorMessage.value = ''
  if (!row.pendingDecision) {
    errorMessage.value = `审核 ${row.auditNo} 还未选择通过或驳回`
    return
  }
  const { submitSingleAudit } = await import('@/api/audit-workbench')
  const result = await submitSingleAudit(row.id, row.pendingDecision)
  if (result.ok) notice.value = result.message
  else errorMessage.value = result.message
  refreshAll()
}

async function correct(row: Row) {
  const { submitCorrection } = await import('@/api/audit-batch')
  const result = submitCorrection(row.id)
  sideNote.value = result.message
  if (!result.ok) errorMessage.value = result.message
  refreshAll()
}

async function openBatch() {
  batchVisible.value = true
  if (!batchComponent.value) {
    const module = await import('./AuditBatch.vue')
    batchComponent.value = module.default
  }
}

onMounted(refreshAll)
</script>
