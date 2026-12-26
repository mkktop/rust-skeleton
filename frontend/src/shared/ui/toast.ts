import { t } from '../i18n'
import { ref } from 'vue'

export const message = ref<{ text: string; error: boolean }>()
let timeout: number | undefined

export function toast(text: string, error = false) {
  window.clearTimeout(timeout)
  message.value = { text, error }
  timeout = window.setTimeout(() => { message.value = undefined }, error ? 5000 : 2500)
}

export async function copyText(text: string, success: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(success)
  } catch {
    toast(t('无法访问剪贴板，请选中内容手动复制。'), true)
  }
}
