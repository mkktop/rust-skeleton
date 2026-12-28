<script setup lang="ts">
import { t, tr, locale } from '../shared/i18n'
import { defineAsyncComponent, computed, ref, watch, nextTick } from 'vue'
import ToastHost from '../shared/ui/ToastHost.vue'
import UiIcon from '../shared/ui/UiIcon.vue'
import { macOS, preview } from '../shared/desktop'
import { useSettings } from '../features/settings/useSettings'
import DiagnosticsPanel from '../features/settings/DiagnosticsPanel.vue'
import SettingsPage from '../features/settings/SettingsPage.vue'
import UpdateCard from '../features/updates/UpdateCard.vue'
import { useRoute, useRouter } from 'vue-router'
import { useWindowSize } from '@vueuse/core'
import { Search } from '@lucide/vue'
import { entries, startPage } from './navigation'
import { appearance, style, shortcut } from './display'
import display from '../../display.json'
import { useTasks } from '../features/tools/center'
import { useTaskBroadcast } from '../features/tools/broadcast'
import WindowButtons from './WindowButtons.vue'
import CommandPalette from '../shared/ui/CommandPalette.vue'
import DesktopOptions from '../features/desktop/DesktopOptions.vue'
import { useDesktop } from '../features/desktop/useDesktop'

import config from '../../../src-tauri/tauri.conf.json'
const hideLabel = computed(() => macOS ? t('隐藏到菜单栏') : t('隐藏到托盘'))
const guideKey = config.identifier + '.welcome'
const welcome = ref(false)
if (__ONBOARDING__ && __GENERATED__) {
  try { welcome.value = !localStorage.getItem(guideKey) } catch { welcome.value = true }
}
function dismiss() {
  welcome.value = false
  try { localStorage.setItem(guideKey, '1') } catch { /* session only */ }
}
const mark = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href
const product = document.title
const ServicesPanel = (__SETTINGS_TRANSFER__ || __CREDENTIALS__ || __HTTP_CLIENT__) ? defineAsyncComponent(() => import('../features/settings/ServicesPanel.vue')) : null
const { info, preferences, busy, error, dark, reload, update } = useSettings()
const route = useRoute()
const router = useRouter()
const updates = __UPDATER__
const diagnostics = __DIAGNOSTICS__
const available = ref('')
const section = ref<'general' | 'data' | 'support'>('general')
const current = computed(() => entries.value.find(e => e.id === (route.params.view || startPage.value)) ?? entries.value[0])
const { width } = useWindowSize()
const narrowNav = computed(() => width.value < entries.value.length * (locale.value === 'en' ? 120 : 96) + 24)
const settings = computed(() => current.value.id === 'settings')
const groups = computed(() => [...new Set(entries.value.map(e => e.group))].map(label => ({
  label, items: entries.value.filter(e => e.group === label),
})))
function navigate(id: string) {
  if (id === 'settings') section.value = available.value ? 'support' : 'general'
  void router.push('/' + id)
}
function openSettings(target: typeof section.value) {
  navigate('settings')
  section.value = target
}
const { desktop, error: desktopError, hide, skipped, selection } = useDesktop(() => navigate('files'))
const content = ref<HTMLElement>()
const positions = new Map<string, number>()
watch(() => current.value.id + (settings.value ? section.value : ''), (id, last) => {
  positions.set(last, content.value?.scrollTop || 0)
  nextTick(() => content.value?.scrollTo(0, positions.get(id) || 0))
})
const tasks = useTasks()
useTaskBroadcast(tasks)
const palette = ref<InstanceType<typeof CommandPalette>>()
const controls = ref<InstanceType<typeof WindowButtons>>()
const commands = computed(() => [...entries.value, {
  id:'theme', label:dark.value ? t('切换至浅色') : t('切换至深色'), group:t('外观'),
}])
function command(id: string) {
  if (id === 'theme') void update({ theme: dark.value ? 'light' : 'dark' })
  else navigate(id)
}
</script>

<template>
  <div class="shell" :class="[appearance.layout !== 'sidebar' && appearance.layout, appearance.density, { dark, collapsed: preferences.collapsed && appearance.layout === 'sidebar',
    glass: !macOS && display.effect !== 'none' }]" :style="style">
    <nav v-if="appearance.layout !== 'single'" :aria-label="t('侧边栏')" class="sidebar" :class="{ narrow:narrowNav }">
      <div class="brand">
        <img :src="mark" alt="" width="32" height="32">
        <strong :title="product">{{ product }}</strong>
      </div>
      <div v-for="group in groups" :key="group.label" class="nav-group" :class="{ 'nav-footer':group.label === t('系统') }">
        <span class="nav-title">{{ group.label }}</span>
        <button v-for="item in group.items" :key="item.id" class="link" :title="item.label" :aria-label="item.label"
          :aria-current="current.id === item.id ? 'page' : undefined" @click="navigate(item.id)">
          <svg v-if="typeof item.icon === 'string'" viewBox="0 0 24 24" aria-hidden="true"><path :d="item.icon"/></svg>
          <component v-else :is="item.icon" aria-hidden="true" />
          <span>{{ item.label }}</span>
          <small v-if="item.id === 'settings' && available">{{ t('有更新') }}</small>
          <small v-if="item.id === 'home' && tasks.running">{{ tasks.running }}</small>
        </button>
      </div>
    </nav>
    <header class="app-bar" @mousedown.left.self="controls?.control('drag')" @dblclick.self="controls?.control('maximize')">
      <button v-if="appearance.layout === 'sidebar'" class="icon-button toggle" :disabled="busy || !info" :aria-expanded="!preferences.collapsed"
        :title="preferences.collapsed ? t('展开侧边栏') : t('收起侧边栏')"
        :aria-label="preferences.collapsed ? t('展开侧边栏') : t('收起侧边栏')"
        @click="update({ collapsed: !preferences.collapsed })"><UiIcon name="panel" /></button>
      <img v-else :src="mark" alt="" width="24" height="24">
      <span class="trail" aria-hidden="true">{{ current.group }}<UiIcon name="next" /></span>
      <h1>{{ current.label }}</h1>
      <button class="quick-search" :title="tr('搜索页面或操作','Search pages and actions') + ' (' + shortcut + ')'"
        :aria-label="tr('命令面板','Command palette')" @click="palette?.open()"><Search/><kbd>{{ shortcut }}</kbd></button>
      <button v-if="desktop?.tray" class="icon-button" :aria-label="hideLabel" :title="hideLabel" @click="hide">
        <UiIcon name="tray" />
      </button>
      <button class="icon-button" :disabled="busy || !info" :aria-label="dark ? t('切换至浅色') : t('切换至深色')"
        :title="dark ? t('切换至浅色') : t('切换至深色')" @click="update({ theme: dark ? 'light' : 'dark' })">
        <UiIcon :name="dark ? 'sun' : 'moon'" />
      </button>
      <WindowButtons v-if="!macOS && display.titlebar === 'custom' && !preview" ref="controls"/>
    </header>
    <main ref="content">
      <div v-if="welcome" class="notice">
        <b>{{ t('欢迎使用') }}</b> {{ t('从左侧选择功能，在设置里调整主题和语言。') }}
        <button class="primary" @click="dismiss">{{ t('开始使用') }}</button>
      </div>
      <div v-if="desktopError" class="notice" role="alert">{{ desktopError }}
        <button @click="desktopError = ''">{{ t('关闭') }}</button>
      </div>
      <div v-if="available && !settings" class="notice">
        {{ t('发现新版本 v') }}{{ available }} <button @click="openSettings('support')">{{ t('查看更新') }}</button>
      </div>
      <div v-if="error" class="notice" role="alert">
        {{ error }} <button @click="reload">{{ t('重新加载') }}</button>
      </div>
      <div v-else-if="info?.damaged" class="notice" role="alert">
        {{ preview ? t('预览设置损坏，已使用默认值。') : t('配置文件损坏，已使用默认值。下次保存时会备份原文件。') }}
        <button :disabled="busy" @click="update({})">{{ t('保存当前设置') }}</button>
      </div>
      <DiagnosticsPanel v-if="diagnostics && !preview && !info && error" />
      <div v-show="!settings" class="page">
        <KeepAlive>
          <component v-if="current.view && (current.id !== 'files' || desktop)" :is="current.view" :key="current.id"
            v-bind="current.id === 'files' ? { desktop, selection, skipped } : current.props" />
        </KeepAlive>
      </div>
      <div v-if="info" v-show="settings" class="page">
        <SettingsPage v-model:section="section" :info="info" :busy="busy" @update="update">
          <template #support>
            <UpdateCard v-if="updates" :info="info" :busy="busy" @update="update" @available="available = $event" />
            <DiagnosticsPanel v-if="diagnostics && !preview" />
          </template>
          <template #general>
            <DesktopOptions v-if="desktop" :desktop="desktop" :preferences="preferences" :busy="busy"
              @update="update" @autostart="desktop.autostart = $event" />
          </template>
          <template #data>
            <ServicesPanel v-if="ServicesPanel && settings && section === 'data' && desktop && (desktop.settingsTransfer || desktop.credentials || desktop.httpClient)"
              :desktop="desktop" :preferences="preferences" :busy="busy" @update="update" />
          </template>
        </SettingsPage>
      </div>
    </main>
    <footer class="status-bar">
      <span class="status">{{ preview ? t('浏览器预览') : t('本地运行') }}</span>
      <span v-if="tasks.running">{{ t('处理中') }} · {{ tasks.running }}</span>
      <span v-if="info?.version">v{{ info.version }}</span>
    </footer>
    <CommandPalette ref="palette" :shortcut="shortcut" :items="commands" @select="command"/>
    <ToastHost />
  </div>
</template>
