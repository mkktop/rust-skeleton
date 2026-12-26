import type { Locale } from '../../shared/i18n'
import { call, preview } from '../../shared/desktop'

export interface Preferences {
  locale: Locale
  theme: 'system' | 'light' | 'dark'
  collapsed: boolean
  checkOnStartup: boolean
  shortcut: boolean
  notifyOnFinish: boolean
}

export interface SettingsInfo {
  preferences: Preferences
  damaged: boolean
  configPath: string
  logDir: string | null
  version: string
  updatesEnabled: boolean
}

export const defaults: Preferences = {
  theme: 'system', locale: 'zh-CN', collapsed: false, checkOnStartup: false, shortcut: false, notifyOnFinish: false,
}
const previewKey = 'rust-skeleton.preview.v1'

export async function loadSettings(): Promise<SettingsInfo> {
  if (!preview) return call<SettingsInfo>('load_settings', {})

  const stored = localStorage.getItem(previewKey)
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
  localStorage.setItem(previewKey, JSON.stringify(input))
}
