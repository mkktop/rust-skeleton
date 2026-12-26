<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { errorMessage } from '../../shared/desktop'
import type { Desktop } from './useDesktop'

const props = defineProps<{ desktop: Desktop; selection: number; skipped: number }>()
const labels = { ready: '待处理', queued: '排队中', running: '处理中', done: '已完成',
  cancelling: '正在取消', cancelled: '已取消', failed: '读取失败' }
interface FileItem {
  id: number
  name: string
  size: number
  processed: number
  status: keyof typeof labels
  lines: number
}

const items = ref<FileItem[]>([])
const history = ref<[string, number, number][]>([])
const error = ref('')
const historyError = ref('')
const waiting = ref(false)
const pending = computed(() => items.value.filter(f => ['ready', 'failed', 'cancelled'].includes(f.status)).length)
const skipped = ref(props.skipped)
const number = new Intl.NumberFormat('zh-CN')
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
  try {
    history.value = await invoke('recent_results')
    historyError.value = ''
  } catch (cause) { historyError.value = errorMessage(cause) }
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
    } catch (cause) { historyError.value = errorMessage(cause) }
  }
})
onUnmounted(() => {
  disposed = true
  window.clearTimeout(timer)
  unlisten?.()
})
</script>

<template>
  <div class="heading">
    <h1>文件工作台</h1>
    <button v-if="items.length" :disabled="waiting" @click="action('clear_files')">清理非活动项</button>
  </div>
  <button class="drop" :disabled="waiting" @click="action('pick_files')">
    <svg viewBox="0 0 24 24"><path d="M4 15v5h16v-5M12 16V4m-5 5 5-5 5 5"/></svg>
    <b>拖放文件到窗口，或点击选择</b>
    <span>支持多个本地文件，最多 64 个</span>
  </button>
  <p v-if="error" role="alert">{{ error }}</p>
  <p v-if="skipped">已跳过 {{ skipped }} 个项目，请检查重复文件、目录和数量上限。</p>
  <section v-if="items.length">
    <div class="row">
      <b>文件列表 · {{ items.length }}</b>
      <button v-if="desktop.tasks" class="start" :disabled="waiting || pending === 0"
        @click="action('start_tasks')">统计行数{{ pending ? ' (' + pending + ')' : '' }}</button>
    </div>
    <div class="row" v-for="file in items" :key="file.id">
      <div class="name">
        {{ file.name }} <small>{{ size(file.size) }}</small>
        <progress v-if="file.status === 'running'" :max="file.size || 1" :value="file.processed"></progress>
      </div>
      <span v-if="desktop.tasks">{{ file.status === 'done' ? number.format(file.lines) + ' 行' : labels[file.status] }}</span>
      <button v-if="['queued', 'running'].includes(file.status)" :disabled="waiting"
        @click="action('cancel_task', file.id)">取消</button>
    </div>
  </section>
  <section v-if="desktop.sqlite">
    <div class="row"><b>最近记录</b><button @click="readHistory">刷新</button></div>
    <p v-if="historyError" role="alert">{{ historyError }}</p>
    <p v-else-if="!history.length">完成统计后，这里会显示处理时间、文件大小和行数。</p>
    <div class="row" v-for="([at, bytes, lines], index) in history" :key="index">
      <span>{{ at }}</span><span>{{ size(bytes) }}</span><span>{{ number.format(lines) }} 行</span>
    </div>
  </section>
</template>

<style scoped>
.drop { width: 100%; padding: 32px 12px; display: flex; flex-direction: column; gap: 8px; color: var(--accent); border: 1px dashed var(--accent); background: var(--surface); border-radius: 15px; }
.drop svg { width: 30px; height: 30px; }
.drop b { font-size: 16px; }
small, .drop span, p:not([role=alert]) { color: var(--muted); font-size: 13px; }
section { background: var(--surface); border: 1px solid var(--line); padding: 4px 18px; border-radius: 15px; }
.row { display: flex; gap: 12px; align-items: center; padding: 12px 0; justify-content: space-between; }
.row + .row { border-top: 1px solid var(--line); }
.name { flex: 1; overflow-wrap: anywhere; }
small { margin-left: 6px; }
progress { display: block; width: 100%; height: 6px; margin-top: 8px; accent-color: var(--accent); }
.start { background: var(--hover); color: var(--accent); }
</style>
