import { computed, ref, shallowReactive } from 'vue'
import { defineStore } from 'pinia'
import { invoke } from '@tauri-apps/api/core'
import type { Item, Status } from '../../shared/contracts'
import { t, tr } from '../../shared/i18n'
import { errorMessage } from '../../shared/desktop'

export type Task = { name: string; processed: number; size: number; status: Status }

export const useTasks = defineStore('tasks', () => {
  const files = shallowReactive(new Map<number, Item>())
  const downloads = shallowReactive(new Map<number, Task>())
  const error = ref('')
  const rows = computed(() => [...downloads.values(), ...files.values()])
  const running = computed(() => rows.value.filter(row => active(row.status)).length)
  let revision = 0
  async function refresh() {
    const request = ++revision
    try {
      const data = await invoke<Item[]>('list_files')
      if (request !== revision) return
      error.value = ''
      files.clear()
      for (const row of data) files.set(row.id, row)
    } catch (cause) { if (request === revision) error.value = errorMessage(cause) }
  }
  function progress(row: Item) {
    const old = files.get(row.id)
    if (old && active(old.status) && row.processed >= old.processed) files.set(row.id, row)
  }
  return { files, downloads, rows, running, refresh, progress, error }
})

export function active(status: Status) {
  return ['queued', 'running', 'cancelling'].includes(status)
}
export const statusText = computed(() => ({
  running: t('处理中'), ready: t('待处理'), done: t('已完成'), cancelled: t('已取消'),
  paused: t('已暂停'), queued: t('排队中'), cancelling: t('正在取消'), failed: tr('失败','Failed'),
}))
