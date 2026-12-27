<script setup lang="ts">
import { t, locale } from '../shared/i18n'
import { defineAsyncComponent, computed, ref, watch } from 'vue'
import ToastHost from '../shared/ui/ToastHost.vue'
import UiIcon from '../shared/ui/UiIcon.vue'
import { preview } from '../shared/desktop'
import { useSettings } from '../features/settings/useSettings'
import DiagnosticsPanel from '../features/settings/DiagnosticsPanel.vue'
import SettingsPage from '../features/settings/SettingsPage.vue'
import UpdateCard from '../features/updates/UpdateCard.vue'
import { pages } from './pages'
import DesktopOptions from '../features/desktop/DesktopOptions.vue'
import { useDesktop } from '../features/desktop/useDesktop'

import config from '../../../src-tauri/tauri.conf.json'
const guideKey = config.identifier + '.welcome'
const welcome = ref(false)
if (__ONBOARDING__ && __GENERATED__) {
  try { welcome.value = !localStorage.getItem(guideKey) } catch { welcome.value = true }
}
function dismiss() {
  welcome.value = false
  try { localStorage.setItem(guideKey, '1') } catch { /* session only */ }
}
const Center = (__TASKS__ || __DOWNLOADS__ || __CACHE__ || __SERIAL__ || __WEBSOCKET__ || __MULTI_WINDOW__)
  ? defineAsyncComponent(() => import('../features/tools/Center.vue')) : null
const visited = ref(false)
const mark = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href
const product = document.title
const ServicesPanel = (__SETTINGS_TRANSFER__ || __CREDENTIALS__ || __HTTP_CLIENT__) ? defineAsyncComponent(() => import('../features/settings/ServicesPanel.vue')) : null
const FileTasks = __DROP_FILES__ ? defineAsyncComponent(() => import('../features/desktop/FileTasks.vue')) : null
const Logs = __LOG_VIEWER__ ? defineAsyncComponent(() => import('../features/desktop/Logs.vue')) : null

const { info, preferences, busy, error, dark, reload, update } = useSettings()
const current = ref<number | 'files' | 'logs' | 'tools'>(0)
const settings = ref(pages.length === 0)
const section = ref<'general' | 'data' | 'support'>('general')
function openSettings(target: typeof section.value = 'general') {
  section.value = target
  settings.value = true
}
const available = ref('')
const { desktop, error: desktopError, hide, skipped, selection } = useDesktop(() => {
  current.value = 'files'
  settings.value = false
})
const pageTitle = (page: typeof pages[number]) => locale.value === 'en' ? page.titleEn ?? page.title : page.title
const content = ref<HTMLElement>()
const title = computed(() => settings.value ? t('设置') : current.value === 'files' ? t('文件工作台')
  : current.value === 'tools' ? t('任务中心') : current.value === 'logs' ? t('运行日志') : pageTitle(pages[current.value]))
watch([current, settings, section], () => content.value?.scrollTo(0, 0), { flush: 'post' })
</script>

<template>
  <div class="shell" :class="{ dark, collapsed: preferences.collapsed }">
    <nav :aria-label="t('侧边栏')" class="sidebar">
      <div class="brand">
        <img :src="mark" alt="" width="32" height="32">
        <strong :title="product">{{ product }}</strong>
      </div>
      <div v-if="pages.length || desktop?.dropFiles" class="nav-group">
        <span class="nav-title">{{ t('工作区') }}</span>
        <button v-for="(page, index) in pages" :key="page.title" class="link" :title="pageTitle(page)"
          :aria-label="pageTitle(page)" :aria-current="!settings && current === index ? 'page' : undefined"
          @click="current = index; settings = false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="page.icon"/></svg>
          <span>{{ pageTitle(page) }}</span>
        </button>
        <button v-if="desktop?.dropFiles" class="link" :title="t('文件工作台')" :aria-label="t('文件工作台')"
          :aria-current="!settings && current === 'files' ? 'page' : undefined"
          @click="current = 'files'; settings = false">
          <UiIcon name="folder" /><span>{{ t('文件工作台') }}</span>
        </button>
      </div>
      <div class="nav-footer">
        <button v-if="Center" class="link" :title="t('任务中心')" :aria-label="t('任务中心')"
          :aria-current="!settings && current === 'tools' ? 'page' : undefined"
          @click="visited = true; current = 'tools'; settings = false">
          <UiIcon name="pulse"/><span>{{ t('任务中心') }}</span>
        </button>
        <button v-if="desktop?.logViewer" class="link" :title="t('运行日志')" :aria-label="t('运行日志')"
          :aria-current="!settings && current === 'logs' ? 'page' : undefined"
          @click="current = 'logs'; settings = false">
          <UiIcon name="logs" /><span>{{ t('运行日志') }}</span>
        </button>
        <button class="link" :title="t('设置')" :aria-label="t('设置')"
          :aria-current="settings ? 'page' : undefined" @click="openSettings(available ? 'support' : 'general')">
          <UiIcon name="settings" /><span>{{ t('设置') }}</span>
          <small v-if="info?.version">{{ available ? t('有更新') : 'v' + info.version }}</small>
        </button>
      </div>
    </nav>
    <header class="app-bar">
      <button class="icon-button toggle" :disabled="busy || !info" :aria-expanded="!preferences.collapsed"
        :title="preferences.collapsed ? t('展开侧边栏') : t('收起侧边栏')"
        :aria-label="preferences.collapsed ? t('展开侧边栏') : t('收起侧边栏')"
        @click="update({ collapsed: !preferences.collapsed })"><UiIcon name="panel" /></button>
      <span class="trail" aria-hidden="true">{{ settings || current === 'logs' ? t('系统') : t('工作区') }}<UiIcon name="next" /></span>
      <h1>{{ title }}</h1>
      <span class="status">{{ preview ? t('浏览器预览') : t('本地运行') }}</span>
      <button v-if="desktop?.tray" class="icon-button" :aria-label="t('隐藏到托盘')" :title="t('隐藏到托盘')" @click="hide">
        <UiIcon name="tray" />
      </button>
      <button class="icon-button" :disabled="busy || !info" :aria-label="dark ? t('切换至浅色') : t('切换至深色')"
        :title="dark ? t('切换至浅色') : t('切换至深色')" @click="update({ theme: dark ? 'light' : 'dark' })">
        <UiIcon :name="dark ? 'sun' : 'moon'" />
      </button>
    </header>
    <main ref="content">
      <div v-if="welcome" class="notice">
        <b>{{ t('欢迎使用') }}</b> {{ t('从左侧选择功能，在设置里调整主题和语言。') }}
        <button class="primary" @click="dismiss">{{ t('开始使用') }}</button>
      </div>
      <Center v-if="Center && visited" v-show="current === 'tools' && !settings"/>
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
      <DiagnosticsPanel v-if="!preview && !info && error" />
      <div v-if="pages.length" v-show="!settings && typeof current === 'number'" class="page">
        <KeepAlive>
          <component v-if="typeof current === 'number'" :is="pages[current]?.component" />
        </KeepAlive>
      </div>
      <FileTasks v-if="FileTasks && desktop && current === 'files' && !settings"
        :desktop="desktop" :selection="selection" :skipped="skipped" />
      <Logs v-if="Logs && current === 'logs' && !settings" />
      <div v-if="info" v-show="settings" class="page">
        <SettingsPage v-model:section="section" :info="info" :busy="busy" @update="update">
          <template #support>
            <UpdateCard :info="info" :busy="busy" @update="update" @available="available = $event" />
            <DiagnosticsPanel v-if="!preview" />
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
    <ToastHost />
  </div>
</template>
