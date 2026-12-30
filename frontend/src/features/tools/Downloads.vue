<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Channel, invoke } from '@tauri-apps/api/core'
import type { Progress } from '../../shared/contracts'
import { errorMessage, preview } from '../../shared/desktop'
import { addressName, fileSize } from '../../shared/format'
import UiIcon from '../../shared/ui/UiIcon.vue'
import UiState from '../../shared/ui/UiState.vue'
import { t, tr } from '../../shared/i18n'
import { toast } from '../../shared/ui/toast'

const labels = computed(() => ({ ready: t('待处理'), running: t('处理中'), paused: t('已暂停'),
  failed: tr('下载失败','Download failed'), done: t('已完成'), cancelled: t('已取消') }))
type Job = Progress & { id: number; url: string; state: keyof typeof labels.value; attempt: number; error: string }
const rows = ref<Job[]>([])
import { useTasks } from './center'
const store = useTasks()
function sync(row: Job) {
  store.downloads.set(row.id, { name: row.url, status: row.state, processed: row.received, size: row.total || 0 })
}
const speed = ref(0)
const loading = ref(true)
function summary(row: Job) {
  if (row.state === 'ready') return ''
  if (!row.total || row.state === 'done') return ' · ' + fileSize(row.received)
  return ' · ' + fileSize(row.received) + ' / ' + fileSize(row.total) + ' · ' + Math.floor(100 * row.received / row.total) + '%'
}
onMounted(async () => {
  try {
    const urls = preview ? [] : await invoke<string[]>('download_sources')
    rows.value = urls.map((url, id) => ({ id, url, state: 'ready', received: 0, total: null, attempt: 0, error: '' }))
  } catch (error) { toast(errorMessage(error), true) }
  finally { loading.value = false }
})
async function run(row: Job) {
  const attempt = ++row.attempt
  if (!['paused','failed'].includes(row.state)) { row.received = 0; row.total = null }
  row.state = 'running'
  row.error = ''
  sync(row)
  const progress = new Channel<Progress>()
  progress.onmessage = value => {
    if (row.attempt === attempt && row.state === 'running') sync(Object.assign(row, value))
  }
  try {
    row.state = await invoke<Job['state']>('run_download', {
      id: row.id, progress, speed: Math.min(1048576, Math.max(0, Math.floor(speed.value || 0))),
    })
  } catch (error) { row.state = 'failed'; row.error = errorMessage(error) }
  sync(row)
}
async function stop(row: Job, discard: boolean) {
  try {
    await invoke('stop_download', { id: row.id, discard })
    if (row.state !== 'running' && discard) row.state = 'cancelled'
    if (discard) row.error = ''
    sync(row)
  } catch (error) { toast(errorMessage(error), true) }
}
</script>

<template>
  <section class="panel">
    <div class="panel-heading">
      <h2 :aria-label="t('下载管理')"><UiIcon name="tray"/>{{ t('下载管理') }} <small v-if="rows.length">{{ rows.length }}</small></h2>
      <label v-if="rows.length" class="limit" :title="tr('0 表示不限速，开始或继续时生效','0 means no limit. Applies when a download starts or resumes')">
        {{ t('限速') }}<input v-model.number="speed" type="number" min="0" max="1048576">KiB/s</label>
    </div>
    <UiState v-if="!rows.length" :loading="loading" :empty="tr('还没有配置下载地址','No download sources configured')">
      <p>{{ tr('构建前设置 APP_DOWNLOAD_URLS，多个地址用逗号分隔。','Set APP_DOWNLOAD_URLS before building. Separate addresses with commas.') }}</p>
    </UiState>
    <article v-for="row in rows" :key="row.id" class="job" :class="row.state">
      <UiIcon :name="row.state === 'done' ? 'check' : 'file'"/>
      <div class="source"><b>{{ addressName(row.url) }}</b><small :id="'source-' + row.id">{{ row.url }}</small></div>
      <div class="actions">
        <button v-if="row.state === 'running'" class="outline" :aria-describedby="'source-' + row.id" @click="stop(row, false)">{{ t('暂停') }}</button>
        <button v-else class="outline" :aria-describedby="'source-' + row.id" @click="run(row)">{{ row.state === 'paused' ? t('继续') : row.state === 'failed' ? t('重试') : row.state === 'done' ? tr('重新下载','Download again') : t('下载') }}</button>
        <button v-if="['paused','failed','running'].includes(row.state)" :aria-describedby="'source-' + row.id" @click="stop(row, true)">{{ t('取消') }}</button>
      </div>
      <div v-if="row.state !== 'ready'" class="detail">
        <progress v-if="row.state === 'running' || (row.total && ['paused','failed'].includes(row.state))" :value="row.total ? row.received : undefined" :max="row.total || 1" :aria-label="row.url" />
        <span v-if="row.error" role="alert">{{ row.error }}</span>
        <span v-else class="state">{{ labels[row.state] }}{{ summary(row) }}</span>
      </div>
    </article>
  </section>
</template>

<style scoped>
.limit { display:flex; align-items:center; gap:8px; color:var(--muted); font-size:13px }
.limit input { width:88px; height:34px; padding:0 10px; border:1px solid var(--line); border-radius:8px; background:var(--surface); color:var(--ink); font-size:13px }
.job { display:grid; grid-template-columns:36px minmax(0,1fr) auto; align-items:center; gap:10px 12px; padding:14px var(--inset); border-top:1px solid var(--divider) }
.job > svg { width:36px; height:36px; padding:9px; border-radius:9px; color:var(--accent); background:var(--hover) }
.job.done > svg { color:var(--success); background:color-mix(in srgb,var(--success) 11%,transparent) }
.job.failed > svg { color:var(--error); background:color-mix(in srgb,var(--error) 10%,transparent) }
.source { display:grid; gap:1px }
.source :is(b,small) { overflow-wrap:anywhere }
.source b { font-weight:600 }
.source small, .state { color:var(--muted); font-size:12px }
.actions { display:flex; gap:4px }
.detail { grid-column:2 / -1; display:grid; gap:6px; font-size:12px; font-variant-numeric:tabular-nums }
.paused { --tone:var(--warning) }
.failed { --tone:var(--error) }
.done .state { color:var(--success) }
.failed .state { color:var(--error) }
@media(max-width:570px) { .job { grid-template-columns:minmax(0,1fr) auto } .job > svg { display:none } .detail { grid-column:1 / -1 } }
</style>
