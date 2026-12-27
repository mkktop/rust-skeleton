import { call, preview } from '../../shared/desktop'
import type { Preferences, SettingsInfo } from '../../shared/contracts'
export type { Preferences, SettingsInfo } from '../../shared/contracts'

export const defaults: Preferences = {
  theme: 'system', locale: 'zh-CN', collapsed: false, checkOnStartup: false, shortcut: false, notifyOnFinish: false,
}
import config from '../../../../src-tauri/tauri.conf.json'
const previewKey = config.identifier + '.preview.v1'

export async function loadSettings(): Promise<SettingsInfo> {
  if (!preview) return call<SettingsInfo>('load_settings', {})

  const stored = __SETTINGS__ && localStorage.getItem(previewKey)
  let preferences = defaults
  let damaged = false
  if (stored) {
    try {
      const value = JSON.parse(stored)
      if (['light', 'dark', 'system'].includes(value?.theme) && typeof value.collapsed === 'boolean') {
        preferences = { ...defaults, ...value, locale: value.locale === 'en' ? 'en' : 'zh-CN' }
      } else damaged = true
    } catch {
      damaged = true
    }
  }
  return { preferences, damaged, configPath: '', logDir: null, version: '', updatesEnabled: false }
}

export async function saveSettings(input: Preferences): Promise<void> {
  if (!preview) return call<void>('save_settings', input)
  if (__SETTINGS__) localStorage.setItem(previewKey, JSON.stringify(input))
}
