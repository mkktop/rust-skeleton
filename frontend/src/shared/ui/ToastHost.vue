<script setup lang="ts">
import { t } from '../i18n'
import { message } from './toast'
import UiIcon from './UiIcon.vue'
</script>

<template>
  <div class="toast-host" aria-live="polite" aria-atomic="true">
    <Transition>
      <div v-if="message" :key="message.text" class="toast" :class="{ failed: message.error }">
        <UiIcon :name="message.error ? 'close' : 'check'" />{{ message.text }}
        <button :aria-label="t('关闭提示')" @click="message = undefined"><UiIcon name="close" /></button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.toast-host { position: fixed; inset: auto 16px calc(var(--foot, 0px) + 14px); display: flex; justify-content: center; pointer-events: none; z-index: 4; }
.toast { pointer-events: auto; padding: 6px 6px 6px 14px; display: flex; align-items: center; gap: 9px; color: var(--ink); background: color-mix(in srgb, var(--surface) 95%, transparent); border: 1px solid var(--edge); border-radius: calc(var(--radius) * 1.7); box-shadow: var(--float); -webkit-backdrop-filter: blur(24px) saturate(1.6); backdrop-filter: blur(24px) saturate(1.6); }
.toast > svg { width: 20px; height: 20px; padding: 4px; border-radius: 50%; color: white; background: var(--green); stroke-width: 3; }
.toast.failed > svg { background: var(--red); }
.toast button { color: var(--muted); padding: 5px; }
.v-enter-active, .v-leave-active { transition: .2s ease; }
.v-enter-from, .v-leave-to { transform: translateY(8px) scale(.97); opacity: 0; }
</style>
