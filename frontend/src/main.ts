import { createApp, type Component } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { preview } from './shared/desktop'
import { toast } from './shared/ui/toast'
import { t } from './shared/i18n'
import Recovery from './app/Recovery.vue'
import './app/style.css'

type Fault = 'vue' | 'script' | 'rejection' | 'startup'
import type { Startup } from './shared/contracts'
const reported = new Set<Fault>()
function report(kind: Fault) {
  // Never send error messages, rejection reasons or stack traces through IPC.
  if (reported.has(kind)) return
  reported.add(kind)
  if (__DIAGNOSTICS__ && !preview) void invoke('report_fault', { kind }).catch(() => {})
  toast(t('界面发生异常，可在设置中导出诊断报告。'), true)
}

window.addEventListener('error', () => report('script'))
window.addEventListener('unhandledrejection', () => report('rejection'))

function mount(view: Component, props = {}, install?: typeof import('./app/install').install) {
  const app = createApp(view, props)
  let failed = false
  app.config.errorHandler = (cause, instance, info) => {
    report('vue')
    if (import.meta.env.DEV) console.error(info, cause)
    // Handle a failed root component without discarding drafts on child errors.
    const rendering = /^(setup|render) function$|#runtime-[01]$/.test(info)
    if (rendering && view !== Recovery && instance?.$root === instance && !failed) {
      failed = true
      queueMicrotask(() => {
        app.unmount()
        mount(Recovery, { failed: true })
      })
    }
  }
  install?.(app)
  app.mount('#app')
  if (__DIAGNOSTICS__ && !preview && !failed) requestAnimationFrame(() => { void invoke('ui_ready').catch(() => {}) })
}

async function loadView() {
  const startup = !__DIAGNOSTICS__ || preview ? undefined : await invoke<Startup>('startup_info')
  if (startup?.safeMode) return { view: Recovery, props: { interrupted: startup.interrupted } }
  const { install } = await import('./app/install')
  if (__MULTI_WINDOW__ && !preview && (await import('@tauri-apps/api/webviewWindow')).getCurrentWebviewWindow().label === 'companion') {
    return { view: (await import('./features/tools/Companion.vue')).default, props: {}, install }
  }
  const { default: App } = await import('./app/App.vue')
  return { view: App, props: {}, install }
}

async function start() {
  let timer: number | undefined
  try {
    // A late reply must never replace recovery after the timeout.
    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('Startup timeout')), 15000)
    })
    const { view, props, install } = await Promise.race([loadView(), timeout])
    mount(view, props, install)
  } catch {
    report('startup')
    mount(Recovery, { failed: true })
  } finally {
    window.clearTimeout(timer)
  }
}

void start()
