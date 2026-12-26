import { locale } from '../../shared/i18n'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { errorMessage } from '../../shared/desktop'
import { defaults, loadSettings, saveSettings, type Preferences, type SettingsInfo } from './api'

export function useSettings() {
  const info = ref<SettingsInfo>()
  const preferences = computed(() => info.value?.preferences ?? defaults)
  const busy = ref(false)
  const error = ref('')
  const system = window.matchMedia('(prefers-color-scheme: dark)')
  const systemDark = ref(system.matches)
  const dark = computed(() => preferences.value.theme === 'dark' ||
    (preferences.value.theme === 'system' && systemDark.value))

  watch(() => preferences.value.locale, value => {
    locale.value = value === 'en' ? 'en' : 'zh-CN'
    document.documentElement.lang = locale.value
  }, { immediate: true })

  function detectTheme() { systemDark.value = system.matches }

  async function reload() {
    busy.value = true
    error.value = ''
    try {
      info.value = await loadSettings()
    } catch (cause) {
      error.value = errorMessage(cause)
    } finally {
      busy.value = false
    }
  }

  async function update(patch: Partial<Preferences>) {
    if (busy.value || !info.value) return
    busy.value = true
    error.value = ''
    const next = { ...preferences.value, ...patch }
    try {
      await saveSettings(next)
      info.value.preferences = next
      info.value.damaged = false
    } catch (cause) {
      error.value = errorMessage(cause)
    } finally {
      busy.value = false
    }
  }

  onMounted(() => {
    system.addEventListener('change', detectTheme)
    void reload()
  })
  onUnmounted(() => system.removeEventListener('change', detectTheme))

  return { info, preferences, busy, error, dark, reload, update }
}
