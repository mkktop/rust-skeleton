<script setup lang="ts">
import { t, locale } from '../../shared/i18n'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { errorMessage } from '../../shared/desktop'
import UiTable from '../../shared/ui/UiTable.vue'
import UiIcon from '../../shared/ui/UiIcon.vue'
import type { Desktop } from './useDesktop'

const props = defineProps<{ desktop: Desktop; selection: number; skipped: number }>()
const labels = computed(() => ({ ready: t('待处理'), queued: t('排队中'), running: t('处理中'), done: t('已完成'),
  cancelling: t('正在取消'), cancelled: t('已取消'), failed: t('读取失败') }))
interface FileItem {
  id: number
  name: string
  size: number
  processed: number
  status: keyof typeof labels.value
  lines: number
}

const items = ref<FileItem[]>([])
const history = ref<[string, number, number][]>([])
const error = ref('')
const historyLoading = ref(true)
let historyRevision = 0
const historyError = ref('')
const waiting = ref(false)
const pending = computed(() => items.value.filter(f => ['ready', 'failed', 'cancelled'].includes(f.status)).length)
const skipped = ref(props.skipped)
const number = computed(() => new Intl.NumberFormat(locale.value))
const size = (n: number) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1048576).toFixed(1) + ' MiB'
let timer: number | undefined
let revision = 0
let unlisten: UnlistenFn | undefined
let disposed = false

async function refresh() {
  window.clearTimeout(timer)
  const request = ++revision
  try {
    const result = await invoke<FileItem[]>('list_files')
    if (disposed || request !== revision) return
    items.value = result
    if (result.some(row => ['running', 'queued', 'cancelling'].includes(row.status))) {
      timer = window.setTimeout(refresh, 200)
    }
  } catch (cause) { error.value = errorMessage(cause) }
}

async function readHistory() {
  const request = ++historyRevision
  historyError.value = ''
  historyLoading.value = true
  try {
    const result = await invoke<[string, number, number][]>('recent_results')
    if (request === historyRevision) history.value = result
  } catch (cause) {
    if (request === historyRevision) historyError.value = errorMessage(cause)
  } finally {
    if (request === historyRevision) historyLoading.value = false
  }
}

async function action(command: 'clear_files' | 'start_tasks' | 'cancel_task' | 'pick_files', id?: number) {
  waiting.value = true
  error.value = ''
  if (command === 'clear_files') skipped.value = 0
  try {
    await invoke(command, { id })
    await refresh()
  } catch (cause) { error.value = errorMessage(cause) }
  finally { waiting.value = false }
}

watch(() => props.selection, () => {
  skipped.value = props.skipped
  void refresh()
})
onMounted(async () => {
  void refresh()
  if (props.desktop.sqlite) {
    try {
      unlisten = await listen('history-changed', readHistory)
      if (disposed) unlisten()
      else await readHistory()
    } catch (cause) { historyLoading.value = false; historyError.value = errorMessage(cause) }
  }
})
onUnmounted(() => {
  disposed = true
  window.clearTimeout(timer)
  unlisten?.()
})
</script>

<template>
  <button class="drop" :disabled="waiting" @click="action('pick_files')">
    <UiIcon name="upload" />
    <span><b>{{ t('拖放文件到窗口，或点击选择') }}</b><small>{{ t('支持多个本地文件，最多 64 个') }}</small></span>
  </button>
  <div v-if="error" class="notice" role="alert">{{ error }}</div>
  <div v-if="skipped" class="notice">{{ t('已跳过 {n} 个项目，请检查重复文件、目录和数量上限。', skipped) }}</div>
  <section v-if="items.length" class="panel">
    <div class="panel-heading">
      <h2>{{ t('文件列表') }} <small>{{ items.length }}</small></h2>
      <div class="actions">
        <button :disabled="waiting" @click="action('clear_files')"><UiIcon name="trash" />{{ t('清理非活动项') }}</button>
        <button v-if="desktop.tasks" class="primary" :disabled="waiting || pending === 0"
          @click="action('start_tasks')">{{ t('统计行数') }}{{ pending ? ' (' + pending + ')' : '' }}</button>
      </div>
    </div>
    <UiTable :label="t('文件列表')" :columns="desktop.tasks ? [t('文件名'), t('大小'), t('处理结果')] : [t('文件名'), t('大小')]"
      :rows="items" :row-key="row => row.id" :empty="t('暂无文件')">
      <template #default="{ row }">
        <td class="name">{{ row.name }}
          <progress v-if="row.status === 'running'" :aria-label="row.name + t('处理进度')" :max="row.size || 1" :value="row.processed"></progress>
        </td>
        <td>{{ size(row.size) }}</td>
        <td v-if="desktop.tasks">
          <span :class="row.status">{{ row.status === 'done' ? number.format(row.lines) + ' ' + t('行') : labels[row.status] }}</span>
          <button v-if="['queued', 'running'].includes(row.status)" :disabled="waiting"
            @click="action('cancel_task', row.id)">{{ t('取消') }}</button>
        </td>
      </template>
    </UiTable>
  </section>
  <section v-if="desktop.sqlite" class="panel">
    <div class="panel-heading">
      <h2><UiIcon name="history" />{{ t('最近记录') }}</h2>
      <button :disabled="historyLoading" @click="readHistory"><UiIcon name="refresh" />{{ t('刷新') }}</button>
    </div>
    <UiTable :label="t('最近记录')" :columns="[t('处理时间'), t('文件大小'), t('行数')]" :rows="history"
      :loading="historyLoading && !history.length" :error="historyError" :empty="t('完成统计后，这里会显示处理时间、文件大小和行数。')">
      <template #default="{ row }">
        <td>{{ row[0] }}</td><td>{{ size(row[1]) }}</td><td>{{ number.format(row[2]) }} {{ t('行') }}</td>
      </template>
    </UiTable>
  </section>
</template>

<style scoped>
.drop { width: 100%; padding: 27px 12px; gap: 16px; color: var(--accent); border: 1px dashed color-mix(in srgb, var(--accent) 62%, transparent); background: var(--surface); border-radius: var(--radius); text-align: left; }
.drop svg { width: 46px; height: 46px; padding: 11px; border-radius: 14px; background: var(--hover); }
.drop b { font-size: 15px; }
small { color: var(--muted); font-size: 12px; font-weight: 400; }
.drop small { display: block; margin-top: 3px; }
.actions { display: flex; gap: 5px; }
td:not(.name) { white-space: nowrap; }
.name { overflow-wrap: anywhere; width: 55%; }
.done { color: var(--success); }
.failed { color: var(--error); }
progress { display: block; width: 100%; height: 6px; margin-top: 8px; }
</style>
