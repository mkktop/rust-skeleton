import { onMounted, onUnmounted, ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { errorMessage, preview } from '../../shared/desktop'

export interface Desktop {
  tray: boolean
  singleInstance: boolean
  windowState: boolean
  autostart: boolean | null
  shortcut: boolean
  notifications: boolean
  logViewer: boolean
  settingsTransfer: boolean
  credentials: boolean
  httpClient: boolean
  serviceUrl: string | null
  dropFiles: boolean
  tasks: boolean
  sqlite: boolean
}

export function useDesktop(openFiles: () => void) {
  const desktop = ref<Desktop>()
  const error = ref('')
  const skipped = ref(0)
  const selection = ref(0)
  let unlisten: UnlistenFn | undefined

  onMounted(async () => {
    if (preview) return
    try {
      desktop.value = await invoke<Desktop>('desktop_info')
      if (desktop.value.dropFiles) {
        unlisten = await listen<number>('files-selected', event => {
          skipped.value = event.payload
          selection.value++
          openFiles()
        })
      }
    } catch (cause) { error.value = errorMessage(cause) }
  })
  onUnmounted(() => unlisten?.())

  async function hide() {
    try { await invoke('hide_to_tray') }
    catch (cause) { error.value = errorMessage(cause) }
  }

  return { desktop, error, skipped, selection, hide }
}
