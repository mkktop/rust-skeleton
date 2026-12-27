import { onMounted, onUnmounted, ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { errorMessage, preview } from '../../shared/desktop'

import { useTasks } from '../tools/center'
import type { Item } from '../../shared/contracts'
import type { DesktopInfo as Desktop } from '../../shared/contracts'
export type { DesktopInfo as Desktop } from '../../shared/contracts'

export function useDesktop(openFiles: () => void) {
  const desktop = ref<Desktop>()
  const error = ref('')
  const skipped = ref(0)
  const selection = ref(0)
  let disposed = false
  const tasks = useTasks()
  const listeners: UnlistenFn[] = []
  function add(stop: UnlistenFn) {
    if (disposed) stop()
    else listeners.push(stop)
  }

  onMounted(async () => {
    if (preview) return
    try {
      desktop.value = await invoke<Desktop>('desktop_info')
      if (!disposed && desktop.value.dropFiles) {
        add(await listen<number>('files-selected', event => {
          skipped.value = event.payload
          selection.value++
          void tasks.refresh()
          openFiles()
        }))
        if (desktop.value.tasks) {
          add(await listen<Item>('task-progress', event => tasks.progress(event.payload)))
          add(await listen('tasks-changed', tasks.refresh))
        }
        if (!disposed) await tasks.refresh()
      }
    } catch (cause) { error.value = errorMessage(cause) }
  })
  onUnmounted(() => { disposed = true; listeners.forEach(stop => stop()) })

  async function hide() {
    try { await invoke('hide_to_tray') }
    catch (cause) { error.value = errorMessage(cause) }
  }

  return { desktop, error, skipped, selection, hide }
}
