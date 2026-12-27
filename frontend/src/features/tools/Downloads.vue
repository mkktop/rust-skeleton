<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Channel, invoke } from '@tauri-apps/api/core'
import type { Progress } from '../../shared/contracts'
import { errorMessage, preview } from '../../shared/desktop'
import { t, tr } from '../../shared/i18n'
import { toast } from '../../shared/ui/toast'

const labels = computed(() => ({ ready: t('待处理'), running: t('处理中'), paused: t('已暂停'),
  failed: tr('下载失败','Download failed'), done: t('已完成'), cancelled: t('已取消') }))
type Job = Progress & { id: number; url: string; state: keyof typeof labels.value; attempt: number }
const rows = ref<Job[]>([])
import { useTasks } from './center'
const store = useTasks()
function sync(row: Job) {
  store.downloads.set(row.id, { name: row.url, status: row.state, processed: row.received, size: row.total || 0 })
}
const speed = ref(0)
const mb = (n: number) => (n / 1048576).toFixed(2)
onMounted(async () => {
  try {
    const urls = preview ? [] : await invoke<string[]>('download_sources')
    rows.value = urls.map((url, id) => ({ id, url, state: 'ready', received: 0, total: null, attempt: 0 }))
  } catch (error) { toast(errorMessage(error), true) }
})
async function run(row: Job) {
  const attempt = ++row.attempt
  if (!['paused','failed'].includes(row.state)) { row.received = 0; row.total = null }
  row.state = 'running'
  sync(row)
  const progress = new Channel<Progress>()
  progress.onmessage = value => {
    if (row.attempt === attempt && row.state === 'running') sync(Object.assign(row, value))
  }
  try {
    row.state = await invoke<Job['state']>('run_download', {
      id: row.id, progress, speed: Math.min(1048576, Math.max(0, Math.floor(speed.value || 0))),
    })
  } catch (error) { row.state = 'failed'; toast(errorMessage(error), true) }
  sync(row)
}
async function stop(row: Job, discard: boolean) {
  try {
    await invoke('stop_download', { id: row.id, discard })
    if (row.state !== 'running' && discard) row.state = 'cancelled'
    sync(row)
  } catch (error) { toast(errorMessage(error), true) }
}
</script>

<template>
  <section class="panel tool">
    <h2>{{ t('下载管理') }}</h2>
    <p v-if="!rows.length">{{ t('未配置') }} · APP_DOWNLOAD_URLS</p>
    <label v-else>{{ t('限速') }} (KiB/s) <input v-model.number="speed" type="number" min="0" max="1048576"></label>
    <div v-for="row in rows" :key="row.id" class="job">
      <b>{{ row.url }}</b>
      <progress v-if="row.state === 'running' || (row.total && row.state !== 'cancelled')" :value="row.total ? row.received : undefined" :max="row.total || 1" :aria-label="row.url" />
      <div class="tools-row">
        <span>{{ labels[row.state] }} · {{ mb(row.received) }} / {{ row.total ? mb(row.total) : '—' }} MiB</span>
        <button v-if="row.state === 'running'" class="outline" @click="stop(row, false)">{{ t('暂停') }}</button>
        <button v-else class="primary" @click="run(row)">{{ row.state === 'paused' ? t('继续') : row.state === 'failed' ? t('重试') : t('下载') }}</button>
        <button v-if="['paused','failed','running'].includes(row.state)" @click="stop(row, true)">{{ t('取消') }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.job { display:grid; gap:8px; padding-top:12px; border-top:1px solid var(--line); overflow-wrap:anywhere }
progress { width:100%; height:7px; accent-color:var(--accent) }
</style>
