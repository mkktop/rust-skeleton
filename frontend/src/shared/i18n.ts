import { ref } from 'vue'

import type { Locale } from './contracts'
export type { Locale } from './contracts'
export const locale = ref<Locale>('zh-CN')

import english from './en.json'

export function t(key: keyof typeof english, n?: string | number) {
  const value = locale.value === 'en' ? english[key] : key
  return n === undefined ? value : value.replace('{n}', () => String(n))
}

const errors: Record<string, string> = {
  SETTINGS_UNAVAILABLE: 'Cannot read preferences. Check folder permissions.',
  UNSUPPORTED_VERSION: 'Incompatible settings version. Saving is disabled.',
  SETTINGS_WRITE_FAILED: 'Could not save settings. Check permissions and free space.',
  TRAY_UNAVAILABLE: 'System tray unavailable. The window is still open.',
  SHORTCUT_FAILED: 'Check whether Ctrl+Shift+Space is already in use.',
  AUTOSTART_FAILED: 'Could not change login startup. Check system permissions.',
  NOTIFY_FAILED: 'Notification failed. Check system settings.',
  LOG_READ: 'Could not read recent logs.',
  HISTORY_READ: 'Could not read task history.',
  UPDATE_CANCELLED: "Download cancelled.",
  TRANSFER: 'Download failed. Check the connection, space and file name.',
  DOWNLOAD_EXISTS: 'File already exists. Choose a new filename.',
  DOWNLOAD_CONFLICT: 'Downloaded, but a file with the same name has appeared. Move it away and retry.',
  PORT: 'Check the port, device and baud rate.',
  PORT_DATA: 'Send up to 4096 bytes at a time.',
  SOCKET: 'Check APP_WS_URL and the connection.',
  DATABASE: 'Database write failed. Check value length and permissions.',
  WINDOW: 'Cannot open window.',
  FILE_IO: "File operation failed. Check the destination folder.",
  UPDATE_BUSY: 'An update is already in progress.',
  UPDATE_STALE: 'Update state changed. Check again.',
  UPDATE_DISABLED: 'No update source configured.',
  UPDATE_CONFIG: 'Invalid update source.',
  UPDATE_CHECK: 'Cannot check for updates. Check your connection.',
  UPDATE_SOURCE: 'Manifest, release channel or installer URL does not match the app.',
  UPDATE_DOWNLOAD: 'Download or signature verification failed. Nothing was installed.',
  UPDATE_INSTALL: 'Cannot launch the installer. Check for updates again.',
  TEXT_TOO_LARGE: english['文本超过 1 MiB，请缩短后重试。'],
  IMPORT_INVALID: 'Choose a valid settings backup for this app, up to 64 KiB.',
  EXPORT_EXISTS: 'File already exists. Choose a new filename.',
  EXPORT_FAILED: 'Could not export preferences. Check the file extension and permissions.',
  CREDENTIAL_STORE: 'Could not access the system credential store.',
  CREDENTIAL_INVALID: 'Use 1–1024 visible ASCII characters without spaces.',
  CREDENTIAL_MISSING: 'Save an access token first.',
  HTTP_REQUEST: 'Could not reach the service. Check your connection.',
  HTTP_TIMEOUT: 'Request timed out.',
  HTTP_STATUS: 'Service returned an error. Check the address and permissions.',
  HTTP_RESPONSE: 'Invalid JSON response or response larger than 1 MiB.',
  HTTP_CONFIG: 'No valid service address configured.',
}

export function commandMessage(code: string, message: string) {
  return locale.value === 'en' && Object.hasOwn(errors, code) ? errors[code] : message
}

export function tr(zh: string, en: string) {
  return locale.value === 'en' ? en : zh
}
