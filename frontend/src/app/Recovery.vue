<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core'
import { t, locale } from '../shared/i18n'
import DiagnosticsPanel from '../features/settings/DiagnosticsPanel.vue'
import UiIcon from '../shared/ui/UiIcon.vue'
import ToastHost from '../shared/ui/ToastHost.vue'

defineProps<{ interrupted?: boolean; failed?: boolean }>()
function toggleLanguage() {
  locale.value = locale.value === 'en' ? 'zh-CN' : 'en'
  document.documentElement.lang = locale.value
}
function reload() { window.location.reload() }
</script>

<template>
  <div class="shell recovery">
    <div class="recovery-body">
      <div class="actions">
        <span><UiIcon name="panel" />{{ failed ? t('启动失败') : t('安全模式') }}</span>
        <button @click="toggleLanguage">{{ locale === 'en' ? '简体中文' : 'English' }}</button>
      </div>
      <h1>{{ interrupted ? t('上次运行未正常结束') : t('应用恢复') }}</h1>
      <p v-if="failed">{{ t('界面加载失败，请重新加载或使用 --safe-mode 启动。') }}</p>
      <p v-else>{{ t('已暂时停用业务页面和桌面扩展，原有设置保持不变。正常关闭后，再次启动即可返回应用。') }}</p>
      <DiagnosticsPanel />
      <button v-if="failed" class="primary" @click="reload">{{ t('重新加载') }}</button>
      <button v-else class="primary" @click="invoke('close_recovery')">{{ t('关闭安全模式') }}</button>
    </div>
    <ToastHost />
  </div>
</template>

<style scoped>
.recovery { display: flex; overflow: auto; padding: 24px; }
.recovery-body { margin: auto; width: min(520px, 100%); }
.actions, span { display: flex; align-items: center; gap: 8px; color: var(--muted); }
.actions { justify-content: space-between; margin-bottom: 18px; }
h1 { font-size: 26px; letter-spacing: -.02em; }
p { margin: 12px 0 20px; color: var(--muted); line-height: 1.7; }
.primary { margin-top: 20px; padding: 7px 20px; }
</style>
