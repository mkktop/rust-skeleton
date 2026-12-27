<script setup lang="ts">
import { defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { locale, t } from '../../shared/i18n'
import { errorMessage, preview } from '../../shared/desktop'
import { toast } from '../../shared/ui/toast'
import type { Item } from '../../shared/contracts'
import { tasks, setFiles, statusText, type Task } from './center'

const Downloads = __DOWNLOADS__ ? defineAsyncComponent(() => import('./Downloads.vue')) : null
const Connection = (__SERIAL__ || __WEBSOCKET__) ? defineAsyncComponent(() => import('./Connection.vue')) : null
const Storage = (__CACHE__ || __SQLITE__) ? defineAsyncComponent(() => import('./Storage.vue')) : null
const serial = __SERIAL__, socket = __WEBSOCKET__, cache = __CACHE__, db = __SQLITE__, windows = __MULTI_WINDOW__
const props = defineProps<{ companion?: boolean }>()
const channel = windows ? new BroadcastChannel('desktop-tasks') : null
const snapshot = ref<Task[]>([])
const stop: UnlistenFn[] = []
let disposed = false
let revision = 0
async function reload() {
  const current = ++revision
  try {
    const rows = await invoke<Item[]>('list_files')
    if (revision === current && !disposed) setFiles(rows)
  } catch (e) { toast(errorMessage(e), true) }
}
function publish() {
  channel?.postMessage({ locale: locale.value, rows: Array.from(tasks.values(), row => ({
    name: row.name, size: row.size, processed: row.processed, status: row.status,
  })) })
}
async function focus() {
  try { await invoke('focus_window', { main: !!props.companion }) }
  catch (e) { toast(errorMessage(e), true) }
}
onMounted(async () => {
  if (channel && props.companion) {
    channel.onmessage = ({ data }) => { snapshot.value = data.rows; locale.value = data.locale }
    channel.postMessage('ready')
    return
  }
  if (channel) {
    channel.onmessage = publish
    stop.push(watch(() => [Array.from(tasks.values()), locale.value], publish, { deep: true }))
  }
  if (__TASKS__ && !preview) {
    try {
      stop.push(await listen<Item>('task-progress', e => tasks.set('file:' + e.payload.id, e.payload)))
      for (const event of ['tasks-changed','files-selected']) stop.push(await listen(event, reload))
      if (!disposed) await reload()
    } catch (e) { toast(errorMessage(e), true) }
    finally { if (disposed) stop.forEach(fn => fn()) }
  }
})
onUnmounted(() => { disposed = true; stop.forEach(fn => fn()); channel?.close() })
</script>

<template>
  <div class="tools">
    <section class="panel tool">
      <div class="tools-row">
        <h2>{{ t('任务中心') }}</h2>
        <button v-if="windows" class="outline" @click="focus">{{ companion ? t('返回主窗口') : t('打开辅助窗口') }}</button>
      </div>
      <p v-if="!(companion ? snapshot.length : tasks.size)">{{ t('没有可显示的记录') }}</p>
      <div v-for="(row,index) in companion ? snapshot : Array.from(tasks.values())" :key="index" class="tools-row">
        <span>{{ row.name }}</span>
        <progress v-if="row.status === 'running'" :aria-label="row.name" :value="row.size ? row.processed : undefined" :max="row.size || 1" />
        <small>{{ statusText[row.status] }}</small>
      </div>
    </section>
    <template v-if="!companion">
      <Downloads v-if="Downloads"/>
      <Connection v-if="serial && Connection" kind="serial"/>
      <Connection v-if="socket && Connection" kind="socket"/>
      <Storage v-if="cache && Storage" :db="false"/>
      <Storage v-if="db && Storage" db/>
    </template>
  </div>
</template>
<style>
.tools { display:grid; gap:var(--gap); min-width:0; grid-template-columns:minmax(0,1fr); padding-bottom:20px }
.tools .tool { display:grid; gap:14px; padding:var(--inset); min-width:0; overflow-wrap:anywhere }
.tools-row { display:flex; flex-wrap:wrap; align-items:center; gap:10px }
.tools-row :is(h2,span) { flex:1; min-width:90px }
.tools-row :is(button, input, select), .tools input { max-width:100%; overflow-wrap:anywhere }
.tools-row :is(span,small), .tools p { color:var(--muted); font-size:13px }
.tools :is(input,select,pre) { border:1px solid var(--line); background:var(--surface); color:var(--ink); border-radius:8px; padding:8px; min-width:0 }
.tools input[type=number] { width:100px }
.tools pre { white-space:pre-wrap; max-height:160px; overflow:auto }
.tools progress { accent-color:var(--accent); height:8px }
</style>
