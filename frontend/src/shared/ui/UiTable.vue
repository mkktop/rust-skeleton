<script setup lang="ts" generic="T">
import { t } from '../i18n'
import { computed, ref, watch } from 'vue'
import UiIcon from './UiIcon.vue'
import UiState from './UiState.vue'

const props = withDefaults(defineProps<{
  label: string
  columns: string[]
  rows: T[]
  rowKey?: (row: T) => string | number
  pageSize?: number
  empty: string
  loading?: boolean
  error?: string
  resetKey?: string
}>(), { pageSize: 8 })
const wrap = ref<HTMLDivElement>()
const page = ref(1)
const size = computed(() => Math.max(1, Math.trunc(props.pageSize) || 1))
const count = computed(() => Math.max(1, Math.ceil(props.rows.length / size.value)))
const offset = computed(() => (page.value - 1) * size.value)
const visible = computed(() => props.rows.slice(offset.value, offset.value + size.value))
watch(count, max => { page.value = Math.min(page.value, max) })
watch([() => props.resetKey, size], () => { page.value = 1 })
watch([page, () => props.resetKey, size], () => wrap.value?.scrollTo(0, 0), { flush: 'post' })
</script>

<template>
  <UiState v-if="loading || error || !rows.length" :loading="loading" :error="error" :empty="empty">
    <slot name="fallback" />
  </UiState>
  <template v-else>
    <div ref="wrap" class="table-wrap">
      <table :aria-label="label">
        <thead>
          <tr><th v-for="name in columns" :key="name" scope="col">{{ name }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in visible" :key="rowKey ? rowKey(row) : offset + index">
            <slot :row="row" :index="offset + index" />
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="count > 1" class="pagination" role="group" :aria-label="label + t('分页')">
      <span>{{ t('共 {n} 条', rows.length) }}</span>
      <button class="icon-button" :disabled="page <= 1" :aria-label="t('上一页')" @click="page--"><UiIcon name="back" /></button>
      <span aria-live="polite">{{ page }} / {{ count }}</span>
      <button class="icon-button" :disabled="page >= count" :aria-label="t('下一页')" @click="page++"><UiIcon name="next" /></button>
    </div>
  </template>
</template>

<style scoped>
.table-wrap { overflow-x: auto; border-radius: 0 0 var(--radius) var(--radius); }
table { border-collapse: collapse; width: 100%; font-size: 13px; text-align: left; font-variant-numeric: tabular-nums; }
th { background: var(--surface); font-weight: 600; color: var(--muted); font-size: 11px; white-space: nowrap; }
th, :slotted(td) { padding: 9px 8px; vertical-align: middle; }
th { padding-block: 7px; }
:slotted(td) { border-top: 1px solid var(--divider); }
th:first-child, :slotted(td:first-child) { padding-left: var(--inset); }
th:last-child:not(:first-child), :slotted(td:last-child:not(:first-child)) { text-align: right; padding-right: var(--inset); }
tbody tr:hover { background: color-mix(in srgb, var(--fill) 45%, transparent); }
.pagination { border-top: 1px solid var(--divider); padding: 6px var(--inset); display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12px; }
.pagination span:first-child { margin-right: auto; }
</style>
