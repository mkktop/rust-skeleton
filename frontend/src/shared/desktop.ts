import { invoke, isTauri } from '@tauri-apps/api/core'

export const preview = import.meta.env.DEV && !isTauri()

export function call<T>(command: string, input: object): Promise<T> {
  return invoke<T>(command, { input })
}

export function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error && 'code' in error &&
      'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return '无法连接桌面应用，请重新启动后重试。'
}
