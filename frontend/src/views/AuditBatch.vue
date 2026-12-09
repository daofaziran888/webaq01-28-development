<template>
  <section class="batch-panel" data-testid="audit-batch">
    <header class="batch-head">
      <div>
        <h3>批量受理审核</h3>
        <p class="page-desc">同一批可选不同来源的审核；每条按原登记号与原版本分别受理、分别回写。</p>
      </div>
      <button class="btn ghost" type="button" data-testid="batch-close" @click="$emit('close')">返回列表</button>
    </header>

    <p v-if="loading" class="cross-empty">正在读取待办清单…</p>
    <p v-if="errorMessage" class="receipt-banner error-text" data-testid="batch-error">{{ errorMessage }}</p>
    <p v-if="notice" class="receipt-banner" data-testid="batch-notice">{{ notice }}</p>

    <table v-if="!loading" class="data-table compact">
      <thead>
        <tr>
          <th>选择</th>
          <th>审核编号</th>
          <th>来源模块</th>
          <th>来源登记号</th>
          <th>来源版本</th>
          <th>当前来源状态</th>
          <th>通过</th>
          <th>驳回</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="item in candidates"
          :key="item.auditId"
          :data-testid="`batch-item-${item.auditNo}`"
          :data-selectable="item.selectable ? 'yes' : 'no'"
        >
          <td>
            <input
              type="checkbox"
              :data-testid="`batch-select-${item.auditNo}`"
              :checked="selectedIds.has(item.auditId)"
              :disabled="!item.selectable"
              @change="toggle(item.auditId)"
            />
          </td>
          <td>{{ item.auditNo }}</td>
          <td>{{ item.sourceModuleName || '—' }}</td>
          <td>{{ item.sourceRegNo || '—' }}</td>
          <td>{{ item.sourceVersion || '—' }}</td>
          <td>{{ item.sourceStatus || '—' }}</td>
          <td>
            <input
              type="radio"
              :name="`decision-${item.auditId}`"
              value="通过"
              :checked="decisions[item.auditId] === '通过'"
              :data-testid="`batch-pass-${item.auditNo}`"
              :disabled="!item.selectable"
              @change="choose(item.auditId, '通过')"
            />
          </td>
          <td>
            <input
              type="radio"
              :name="`decision-${item.auditId}`"
              value="驳回"
              :checked="decisions[item.auditId] === '驳回'"
              :data-testid="`batch-reject-${item.auditNo}`"
              :disabled="!item.selectable"
              @change="choose(item.auditId, '驳回')"
            />
          </td>
        </tr>
      </tbody>
    </table>

    <div class="page-actions">
      <button
        class="btn primary"
        type="button"
        data-testid="batch-submit"
        :disabled="submitting || selectedIds.size === 0"
        @click="submit"
      >{{ submitting ? '受理中…' : `批量受理 ${selectedIds.size} 项` }}</button>
    </div>

    <section v-if="receipt" class="receipt-card" data-testid="batch-receipt">
      <header class="receipt-head">
        <strong>批次回执 {{ receipt.key }}</strong>
        <span>受理 {{ receipt.accepted }} · 驳回 {{ receipt.rejected }} · 未受理 {{ receipt.refused }}</span>
        <span v-if="duplicate" class="error-text">重复提交，本次未再次生效</span>
      </header>
      <table class="data-table compact">
        <thead>
          <tr><th>审核编号</th><th>来源</th><th>原登记号</th><th>决定</th><th>结果</th><th>回写前后</th><th>说明</th></tr>
        </thead>
        <tbody>
          <tr v-for="item in receipt.items" :key="item.auditId" :data-testid="`batch-result-${item.auditNo}`">
            <td>{{ item.auditNo }}</td>
            <td>{{ moduleLabel(item.sourceModule) }}</td>
            <td>{{ item.sourceRegNo || '—' }}</td>
            <td>{{ item.decision }}</td>
            <td :class="item.accepted ? 'ok-text' : 'error-text'" :data-accepted="item.accepted ? 'yes' : 'no'">{{ item.outcome }}</td>
            <td>{{ item.sourceStatusBefore || '—' }} → {{ item.sourceStatusAfter || '—' }}</td>
            <td>{{ item.reason }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import type { AuditDecision } from '@/data/types'
import type { AuditBatchReceipt } from '@/data/types'
import type { AuditSourceLink } from '@/domain/audit'

type Candidate = {
  auditId: number
  auditNo: string
  sourceModule: AuditSourceLink['module']
  sourceModuleName: string
  sourceRegNo: string
  sourceVersion: string
  sourceStatus: string
  selectable: boolean
  note: string
}

const props = defineProps<{ initialSelection?: number[] }>()
const emit = defineEmits<{ done: []; close: [] }>()

const loading = ref(true)
const submitting = ref(false)
const errorMessage = ref('')
const notice = ref('')
const candidates = ref<Candidate[]>([])
const decisions = ref<Record<number, AuditDecision | undefined>>({})
const selectedIds = ref<Set<number>>(new Set())
const receipt = ref<AuditBatchReceipt | null>(null)
const duplicate = ref(false)

const selected = computed(() =>
  candidates.value
    .filter((item) => decisions.value[item.auditId])
    .map((item) => ({ ...item, decision: decisions.value[item.auditId] as AuditDecision })),
)

function moduleLabel(key: string): string {
  if (key === 'lab') return '分析报告'
  if (key === 'monthly') return '监测月报'
  return '—'
}

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    const { listBatchCandidates } = await import('@/api/audit-batch')
    candidates.value = listBatchCandidates().map((item) => ({
      ...item,
      sourceModule: item.sourceModule as AuditSourceLink['module'],
    }))
    const preselected = new Set(props.initialSelection ?? [])
    selectedIds.value = new Set(candidates.value.filter((item) => preselected.has(item.auditId)).map((item) => item.auditId))
    decisions.value = {}
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '读取待办清单失败'
  } finally {
    loading.value = false
  }
}

function choose(auditId: number, decision: AuditDecision) {
  decisions.value = { ...decisions.value, [auditId]: decision }
  selectedIds.value = new Set([...selectedIds.value, auditId])
  notice.value = ''
}

function toggle(auditId: number) {
  const next = new Set(selectedIds.value)
  if (next.has(auditId)) next.delete(auditId)
  else next.add(auditId)
  selectedIds.value = next
  notice.value = ''
}

async function submit() {
  if (selected.value.length === 0) {
    errorMessage.value = '请先为要办理的审核选择通过或驳回'
    return
  }
  submitting.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    const { submitAuditBatch } = await import('@/api/audit-batch')
    if (selected.value.length !== selectedIds.value.size) {
      errorMessage.value = '有记录已选入批次但还没有选择通过或驳回'
      return
    }
    const result = submitAuditBatch(
      selected.value.map((item) => ({ auditId: item.auditId, decision: item.decision })),
    )
    receipt.value = result.receipt
    duplicate.value = result.duplicate
    notice.value = result.message
    emit('done')
    await load()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '批量受理失败'
  } finally {
    submitting.value = false
  }
}

onMounted(load)
</script>
