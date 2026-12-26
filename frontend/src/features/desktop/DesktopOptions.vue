<script setup lang="ts">
import { ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { errorMessage } from '../../shared/desktop'
import type { Preferences } from '../settings/api'
import type { Desktop } from './useDesktop'

const props = defineProps<{ desktop: Desktop; preferences: Preferences; busy: boolean }>()
const emit = defineEmits<{ update: [patch: Partial<Preferences>]; autostart: [enabled: boolean] }>()
const waiting = ref(false)
const error = ref('')
const sent = ref(false)

async function action(kind: 'autostart' | 'notify') {
  error.value = ''
  waiting.value = true
  try {
    if (kind === 'autostart') {
      const enabled = await invoke<boolean>('set_autostart', { enabled: !props.desktop.autostart })
      emit('autostart', enabled)
    } else {
      await invoke('test_notification')
      sent.value = true
    }
  } catch (cause) { error.value = errorMessage(cause) }
  finally { waiting.value = false }
}
</script>

<template>
  <section v-if="desktop.singleInstance || desktop.windowState || desktop.shortcut ||
    desktop.autostart !== null || desktop.notifications || desktop.tray" class="options-card">
    <h2>桌面行为</h2>
    <div v-if="desktop.autostart !== null">
      登录系统时启动
      <button role="switch" aria-label="登录系统时启动" :aria-checked="desktop.autostart"
        :disabled="waiting" @click="action('autostart')" />
    </div>
    <div v-if="desktop.shortcut">
      <span>全局唤起 <kbd>Ctrl + Shift + Space</kbd></span>
      <button role="switch" aria-label="全局唤起" :aria-checked="preferences.shortcut" :disabled="busy"
        @click="emit('update', { shortcut: !preferences.shortcut })" />
    </div>
    <div v-if="desktop.notifications">
      <span>{{ desktop.tasks ? '任务结束时通知' : '系统通知' }}
        <button class="test" :disabled="waiting" @click="action('notify')">{{ sent ? '再次测试' : '测试通知' }}</button>
      </span>
      <button v-if="desktop.tasks" role="switch" aria-label="任务结束时通知"
        :aria-checked="preferences.notifyOnFinish" :disabled="busy"
        @click="emit('update', { notifyOnFinish: !preferences.notifyOnFinish })" />
    </div>
    <p v-if="desktop.tray || desktop.singleInstance || desktop.windowState">
      {{ [desktop.tray && '系统托盘', desktop.singleInstance && '单实例运行', desktop.windowState && '窗口记忆'].filter(Boolean).join(' · ') }} 已启用
    </p>
    <p v-if="sent" role="status">已请求系统发送通知，是否显示取决于系统设置。</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.options-card { background: var(--surface); border-radius: 15px; border: 1px solid var(--line); padding: 16px 22px; }
h2 { font-size: 16px; margin: 0; }
.options-card div { display: flex; align-items: center; justify-content: space-between; padding: 12px 0; }
.options-card div + div { border-top: 1px solid var(--line); }
p, kbd { font-size: 13px; margin: 10px 0 0; }
p:not([role=alert]), kbd { color: var(--muted); }
kbd { margin-left: 8px; }
.test { display: inline-flex; padding: 2px 8px; margin-left: 6px; font-size: 13px; color: var(--accent); }
[role=switch] { padding: 3px; width: 40px; border-radius: 20px; background: #9199ad; }
[role=switch][aria-checked=true] { background: #5754d9; justify-content: flex-end; }
[role=switch]::after { content: ""; width: 17px; height: 17px; border-radius: 50%; background: white; }
</style>
