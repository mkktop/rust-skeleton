import { computed, defineAsyncComponent, type Component } from 'vue'
import { Activity, Cable, Database, Download, FolderOpen, HardDrive, House, Logs, Settings, Unplug } from '@lucide/vue'
import { t, tr, locale } from '../shared/i18n'
import { preview } from '../shared/desktop'
import { pages } from './pages'
import display from '../../display.json'

interface Entry {
  id: string
  group: string
  label: string
  icon: Component | string
  view?: Component
  props?: Record<string, unknown>
}
const Center = (__TASKS__ || __DOWNLOADS__ || __MULTI_WINDOW__) ? defineAsyncComponent(() => import('../features/tools/Center.vue')) : defineAsyncComponent(() => import('./Overview.vue'))
const Files = __DROP_FILES__ ? defineAsyncComponent(() => import('../features/desktop/FileTasks.vue')) : null
const Downloads = __DOWNLOADS__ ? defineAsyncComponent(() => import('../features/tools/Downloads.vue')) : null
const Connection = (__SERIAL__ || __WEBSOCKET__) ? defineAsyncComponent(() => import('../features/tools/Connection.vue')) : null
const Storage = (__CACHE__ || __SQLITE__) ? defineAsyncComponent(() => import('../features/tools/Storage.vue')) : null
const LogViewer = __LOG_VIEWER__ ? defineAsyncComponent(() => import('../features/desktop/Logs.vue')) : null
export const hasTasks = __TASKS__ || __DOWNLOADS__ || __MULTI_WINDOW__
export const entries = computed(() => {
  const workspace = t('工作区'), tools = tr('工具','Tools'), system = t('系统')
  const list: Entry[] = pages.map((page, index) => ({
    id: 'page-' + index, group: workspace, label: locale.value === 'en' ? page.titleEn ?? page.title : page.title,
    icon: page.icon, view: page.component,
  }))
  list.push({ id: 'home', group: workspace, label: hasTasks ? t('任务中心') : tr('概览','Overview'), icon: hasTasks ? Activity : House, view: Center })
  if (Files && !preview) list.push({ id:'files', group:workspace, label:t('文件工作台'), icon:FolderOpen, view: Files })
  if (Downloads) list.push({ id:'downloads', group:tools, label:t('下载管理'), icon:Download, view:Downloads })
  if (Connection && __SERIAL__) list.push({ id:'serial', group:tools, label:t('串口通信'), icon:Cable, view:Connection, props:{ kind:'serial' } })
  if (Connection && __WEBSOCKET__) list.push({ id:'websocket', group:tools, label:'WebSocket', icon:Unplug, view:Connection, props:{ kind:'socket' } })
  if (Storage && __CACHE__) list.push({ id:'cache', group:tools, label:t('本地缓存'), icon:HardDrive, view:Storage, props:{ db:false } })
  if (Storage && __SQLITE__) list.push({ id:'sqlite', group:tools, label:'SQLite', icon:Database, view:Storage, props:{ db:true } })
  if (LogViewer && !preview) list.push({ id:'logs', group:system, label:t('运行日志'), icon:Logs, view:LogViewer })
  list.push({ id:'settings', group:system, label:t('设置'), icon:Settings })
  return list
})
export const startPage = computed(() => entries.value.find(e => e.id === display.home)?.id ?? entries.value[0].id)
