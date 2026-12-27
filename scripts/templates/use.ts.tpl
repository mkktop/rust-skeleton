import { ref } from 'vue'
import { errorMessage } from '../../shared/desktop'
import { summarize } from './api'

export function use{{name}}() {
  const text = ref('')
  const busy = ref(false)
  const result = ref<number>()
  const error = ref('')
  async function run() {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try { result.value = await summarize(text.value) }
    catch (cause) { error.value = errorMessage(cause) }
    finally { busy.value = false }
  }
  return { text, busy, result, error, run }
}
