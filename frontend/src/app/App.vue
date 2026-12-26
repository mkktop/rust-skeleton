<script setup lang="ts">
import { ref } from 'vue'
import mark from '../assets/mark.svg'
import { preview } from '../shared/desktop'
import { useSettings } from '../features/settings/useSettings'
import SettingsPage from '../features/settings/SettingsPage.vue'
import UpdateCard from '../features/updates/UpdateCard.vue'
import { pages } from './pages'
import DesktopOptions from '../features/desktop/DesktopOptions.vue'
import FileTasks from '../features/desktop/FileTasks.vue'
import Logs from '../features/desktop/Logs.vue'
import { useDesktop } from '../features/desktop/useDesktop'

const { info, preferences, busy, error, dark, reload, update } = useSettings()
const current = ref<number | 'files' | 'logs'>(0)
const settings = ref(pages.length === 0)
const available = ref('')
const { desktop, error: desktopError, hide, skipped, selection } = useDesktop(() => {
  current.value = 'files'
  settings.value = false
})
</script>

<template>
  <div class="shell" :class="{ dark, collapsed: preferences.collapsed }">
    <header>
      <img :src="mark" alt="" width="32" height="32">
      <strong>Rust Skeleton</strong>
      <span class="status">{{ preview ? '浏览器预览' : '本地运行' }}</span>
      <button v-if="desktop?.tray" class="theme" aria-label="隐藏到托盘" title="隐藏到托盘" @click="hide">
        <svg viewBox="0 0 24 24"><path d="M12 3v11m-5-5 5 5 5-5M4 14v5h16v-5"/></svg>
      </button>
      <button class="theme" :disabled="busy || !info" :aria-label="dark ? '切换至浅色' : '切换至深色'"
        @click="update({ theme: dark ? 'light' : 'dark' })">
        <svg v-if="dark" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>
        <svg v-else viewBox="0 0 24 24"><path d="M21 13A9 9 0 0 1 11 3a7.5 7.5 0 0 0 10 10Z"/></svg>
      </button>
    </header>
    <nav aria-label="侧边栏">
      <div class="nav-top">
        <span>工作区</span>
        <button :disabled="busy || !info" :aria-label="preferences.collapsed ? '展开侧边栏' : '收起侧边栏'"
          @click="update({ collapsed: !preferences.collapsed })">
          <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>
        </button>
      </div>
      <button v-for="(page, index) in pages" :key="page.title" class="link" :title="page.title"
        :aria-label="page.title" :aria-current="!settings && current === index ? 'page' : undefined"
        @click="current = index; settings = false">
        <svg viewBox="0 0 24 24"><path :d="page.icon"/></svg>
        <span>{{ page.title }}</span>
      </button>
      <button v-if="desktop?.dropFiles" class="link" title="文件工作台" aria-label="文件工作台"
        :aria-current="!settings && current === 'files' ? 'page' : undefined"
        @click="current = 'files'; settings = false">
        <svg viewBox="0 0 24 24"><path d="M3 5h7l2 3h9v12H3zM3 11h18"/></svg>
        <span>文件工作台</span>
      </button>
      <button v-if="desktop?.logViewer" class="link" title="运行日志" aria-label="运行日志"
        :aria-current="!settings && current === 'logs' ? 'page' : undefined"
        @click="current = 'logs'; settings = false">
        <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/></svg>
        <span>运行日志</span>
      </button>
      <button class="link settings" title="设置" aria-label="设置"
        :aria-current="settings ? 'page' : undefined" @click="settings = true">
        <svg viewBox="0 0 24 24"><path d="M10 3h4l.7 2.4 2 .9L19 5.5 21 9l-1.8 1.7v2.6L21 15l-2 3.5-2.3-.8-2 .9L14 21h-4l-.7-2.4-2-.9-2.3.8L3 15l1.8-1.7v-2.6L3 9l2-3.5 2.3.8 2-.9Z"/><circle cx="12" cy="12" r="3"/></svg>
        <span>设置</span>
        <small v-if="info?.version">{{ available ? '有更新' : 'v' + info.version }}</small>
      </button>
    </nav>
    <main>
      <div v-if="desktopError" class="notice" role="alert">{{ desktopError }}
        <button @click="desktopError = ''">关闭</button>
      </div>
      <div v-if="available && !settings" class="notice">
        发现新版本 v{{ available }} <button @click="settings = true">查看更新</button>
      </div>
      <div v-if="error" class="notice" role="alert">
        {{ error }} <button @click="reload">重新加载</button>
      </div>
      <div v-else-if="info?.damaged" class="notice" role="alert">
        {{ preview ? '预览设置损坏，已使用默认值。' : '配置文件损坏，已使用默认值。下次保存时会备份原文件。' }}
        <button :disabled="busy" @click="update({})">保存当前设置</button>
      </div>
      <div v-if="pages.length" v-show="!settings && typeof current === 'number'" class="page">
        <KeepAlive>
          <component v-if="typeof current === 'number'" :is="pages[current]?.component" />
        </KeepAlive>
      </div>
      <FileTasks v-if="desktop && current === 'files' && !settings"
        :desktop="desktop" :selection="selection" :skipped="skipped" />
      <Logs v-if="current === 'logs' && !settings" />
      <div v-if="info" v-show="settings" class="page">
        <SettingsPage :info="info" :busy="busy" @update="update">
          <UpdateCard :info="info" :busy="busy" @update="update" @available="available = $event" />
          <DesktopOptions v-if="desktop" :desktop="desktop" :preferences="preferences" :busy="busy"
            @update="update" @autostart="desktop.autostart = $event" />
        </SettingsPage>
      </div>
    </main>
  </div>
</template>
