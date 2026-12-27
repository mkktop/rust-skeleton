import { t, commandMessage } from './i18n'
import { invoke, isTauri } from '@tauri-apps/api/core'

export const macOS = navigator.platform.startsWith('Mac')
export const preview = import.meta.env.DEV && !isTauri()

export function call<T>(command: string, input: object): Promise<T> {
  return invoke<T>(command, { input })
}

export function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error && 'code' in error &&
      typeof error.code === 'string' && 'message' in error && typeof error.message === 'string') {
    return commandMessage(error.code, error.message)
  }
  return t('无法连接桌面应用，请重新启动后重试。')
}
