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
.toast-host { position: fixed; inset: auto 16px calc(var(--foot, 0px) + 16px); display: flex; justify-content: center; pointer-events: none; z-index: 4; }
.toast { pointer-events: auto; padding: 8px 8px 8px 15px; display: flex; align-items: center; gap: 10px; color: var(--surface); background: var(--ink); border-radius: 10px; box-shadow: 0 6px 24px #12143226; }
.toast > svg { color: #50dcbc; }
.dark .toast > svg { color: #007c63; }
.failed > svg { color: #ff8395; }
.toast button { color: inherit; padding: 4px; }
.v-enter-active, .v-leave-active { transition: .16s ease; }
.v-enter-from, .v-leave-to { transform: translateY(6px); opacity: 0; }
</style>
