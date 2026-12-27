import { computed, reactive } from 'vue'
import type { Item, Status } from '../../shared/contracts'
import { t } from '../../shared/i18n'

export type Task = { name: string; processed: number; size: number; status: Status }
export const tasks = reactive(new Map<string, Task>())
export function setFiles(items: Item[]) {
  for (const key of tasks.keys()) if (key.startsWith('file:')) tasks.delete(key)
  for (const item of items) tasks.set('file:' + item.id, item)
}

export const statusText = computed(() => ({
  running: t('处理中'), ready: t('待处理'), done: t('已完成'), cancelled: t('已取消'),
  paused: t('已暂停'), queued: t('排队中'), cancelling: t('正在取消'), failed: t('读取失败'),
}))
