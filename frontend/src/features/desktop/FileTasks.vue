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
const labels = computed(() => ({ ready: t('待处理'), queued: t('排队中'), running: t('处理中'), paused: t('已暂停'), done: t('已完成'),
  cancelling: t('正在取消'), cancelled: t('已取消'), failed: t('读取失败') }))
import type { Item as FileItem } from '../../shared/contracts'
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
const listeners: UnlistenFn[] = []
let revision = 0
let unlisten: UnlistenFn | undefined
let disposed = false

async function refresh() {
  const request = ++revision
  try {
    const result = await invoke<FileItem[]>('list_files')
    if (disposed || request !== revision) return
    items.value = result
    if (__TASKS__) void import('../tools/center').then(({ setFiles }) => { if (request === revision) setFiles(result) })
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

async function action(command: 'clear_files' | 'start_tasks' | 'cancel_task' | 'pick_files' | 'pause_task' | 'pick_folder' | 'copy_files', id?: number, paused?: boolean) {
  waiting.value = true
  error.value = ''
  if (command === 'clear_files') skipped.value = 0
  try {
    const count = await invoke<number>(command, { id, paused })
    if (command === 'copy_files' && count != null) toast(t('已复制 {n} 个文件', count))
    await refresh()
  } catch (cause) { error.value = errorMessage(cause) }
  finally { waiting.value = false }
}

watch(() => props.selection, () => {
  skipped.value = props.skipped
  void refresh()
})
const fileTools = __FILE_TOOLS__
import { toast } from '../../shared/ui/toast'
onMounted(async () => {
  if (props.desktop.tasks) {
    try {
      listeners.push(await listen<FileItem>('task-progress', ({ payload }) => {
        const i = items.value.findIndex(item => item.id === payload.id)
        if (i >= 0 && items.value[i].status === 'running') items.value[i] = payload
      }))
      listeners.push(await listen('tasks-changed', refresh))
    } catch (cause) { error.value = errorMessage(cause) }
    if (disposed) { listeners.forEach(stop => stop()); return }
  }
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
  listeners.forEach(stop => stop())
  unlisten?.()
})
</script>

<template>
  <button class="drop" :disabled="waiting" @click="action('pick_files')">
    <svg class="papers" viewBox="0 0 68 60" aria-hidden="true">
      <rect x="11" y="9" width="34" height="42" rx="5" transform="rotate(-14 28 30)" fill="var(--hover)" stroke="currentColor" opacity=".65"/>
      <g transform="rotate(7 37 29)">
        <path d="M20 10Q20 5 25 5H44L55 16V45Q55 50 50 50H25Q20 50 20 45Z" stroke="currentColor" fill="var(--surface)"/>
        <path d="M44 5V16H55M28 23H46M28 29H43M28 35H37"/>
      </g>
      <circle cx="50" cy="43" r="12" fill="var(--primary)" stroke="var(--surface)" stroke-width="2.5"/>
      <path d="M50 48V38m-4 4 4-4 4 4" stroke="white" stroke-width="2"/>
    </svg>
    <span><b>{{ t('拖放文件到窗口，或点击选择') }}</b><small>{{ t('支持多个本地文件，最多 64 个') }}</small></span>
    <span class="pick"><UiIcon name="folder"/>{{ t('选择文件') }}</span>
  </button>
  <div v-if="fileTools" class="actions">
    <button class="outline" :disabled="waiting" @click="action('pick_folder')">{{ t('选择文件夹') }}</button>
    <button class="outline" :disabled="waiting || !items.length" @click="action('copy_files')">{{ t('批量复制') }}</button>
  </div>
  <div v-if="error"  class="notice" role="alert">{{ error }}</div>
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
        <td class="name"><div><UiIcon name="file" />{{ row.name }}</div>
          <progress v-if="row.status === 'running'" :aria-label="row.name + t('处理进度')" :max="row.size || 1" :value="row.processed"></progress>
        </td>
        <td>{{ size(row.size) }}</td>
        <td v-if="desktop.tasks">
          <span :class="row.status"><UiIcon v-if="row.status === 'done'" name="check" />{{ row.status === 'done' ? number.format(row.lines) + ' ' + t('行') : labels[row.status] }}</span>
          <button v-if="['running','paused'].includes(row.status)" :disabled="waiting"
            @click="action('pause_task', row.id, row.status === 'running')">{{ row.status === 'paused' ? t('继续') : t('暂停') }}</button>
          <button v-if="['queued', 'running', 'paused'].includes(row.status)" :disabled="waiting"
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
.drop {
  width: 100%; flex-shrink: 0; padding: 16px var(--inset); justify-content: flex-start; gap: 17px;
  color: var(--accent); border: 1px dashed color-mix(in srgb, var(--accent) 48%, var(--line));
  background: linear-gradient(105deg, color-mix(in srgb, var(--hover) 62%, var(--surface)), var(--surface));
  border-radius: var(--radius); text-align: left;
}
.drop:hover:enabled { border-color: var(--accent); background: var(--hover); }
.drop .papers { width: 58px; height: 54px; stroke-width: 1.6; }
.drop b { font-size: 14px; color: var(--ink); font-weight: 600; }
.pick { display: inline-flex; gap: 7px; align-items: center; margin-left: auto; color: var(--ink); background: var(--surface); padding: 7px 12px; border-radius: 8px; border: 1px solid var(--line); white-space: nowrap; box-shadow: var(--shadow); }
small { color: var(--muted); font-size: 12px; font-weight: 400; }
.drop small { display: block; margin-top: 4px; }
h2 small { padding: 0 6px; background: var(--hover); border-radius: 5px; color: var(--accent); font-weight: 550; }
.actions { display: flex; gap: 5px; }
td:not(.name) { white-space: nowrap; font-variant-numeric: tabular-nums; }
.name { overflow-wrap: anywhere; width: 53%; }
.name div, .done { display: flex; align-items: center; gap: 8px; }
.name svg { color: var(--muted); width: 16px; }
.done { color: var(--success); font-weight: 500; justify-content: end; gap: 5px; }
.done svg { width: 15px; height: 15px; stroke-width: 2.2; }
.failed { color: var(--error); }
progress { display: block; width: 100%; height: 6px; margin-top: 8px; }
@media (max-width: 640px) {
  .drop { padding: 15px; gap: 11px; }
  .drop .papers { width: 42px; height: 42px; }
  .pick { display: none; }
  .name { width: 44%; }
}
</style>
