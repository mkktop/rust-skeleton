<script setup lang="ts">
import { t } from '../../shared/i18n'
import { ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import UiSwitch from '../../shared/ui/UiSwitch.vue'
import { errorMessage, macOS } from '../../shared/desktop'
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
    desktop.autostart !== null || desktop.notifications || desktop.tray" class="group">
    <div class="group-title"><h2>{{ t('桌面行为') }}</h2></div>
    <div v-if="desktop.autostart !== null || desktop.shortcut || desktop.notifications" class="panel rows">
      <div v-if="desktop.autostart !== null" class="row">
        {{ t('登录系统时启动') }}
        <UiSwitch :label="t('登录系统时启动')" :model-value="desktop.autostart"
          :disabled="waiting" @update:model-value="action('autostart')" />
      </div>
      <div v-if="desktop.shortcut" class="row">
        <span>{{ t('全局唤起') }} <kbd>Ctrl + Shift + Space</kbd></span>
        <UiSwitch :label="t('全局唤起')" :model-value="preferences.shortcut" :disabled="busy"
          @update:model-value="emit('update', { shortcut: $event })" />
      </div>
      <div v-if="desktop.notifications" class="row">
        <span>{{ desktop.tasks ? t('任务结束时通知') : t('系统通知') }}
          <button class="test" :disabled="waiting" @click="action('notify')">{{ sent ? t('再次测试') : t('测试通知') }}</button>
        </span>
        <UiSwitch v-if="desktop.tasks" :label="t('任务结束时通知')"
          :model-value="preferences.notifyOnFinish" :disabled="busy"
          @update:model-value="emit('update', { notifyOnFinish: $event })" />
      </div>
    </div>
    <p v-if="desktop.tray || desktop.singleInstance || desktop.windowState">
      {{ [desktop.tray && (macOS ? t('菜单栏图标') : t('系统托盘')), desktop.singleInstance && t('单实例运行'), desktop.windowState && t('窗口记忆')].filter(Boolean).join(' · ') }} {{ t('已启用') }}
    </p>
    <p v-if="sent" role="status">{{ t('已请求系统发送通知，是否显示取决于系统设置。') }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
kbd { margin-left: 8px; font: 12px "Cascadia Mono", Consolas, monospace; padding: 2px 7px; color: var(--muted); background: var(--fill); border-radius: 5px; }
.test { padding: 2px 9px; margin-left: 4px; }
</style>
