<script setup lang="ts">
import { ref } from 'vue'
import { Keyboard } from '@lucide/vue'
import { tr } from '../i18n'

const value = defineModel<string>({ required:true })
const recording = ref(false)
function capture(event: KeyboardEvent) {
  if (!recording.value || event.key === 'Tab') return
  event.preventDefault()
  event.stopPropagation()
  if (event.key === 'Escape') recording.value = false
  if (event.ctrlKey && event.shiftKey && !event.altKey && /^Key[A-Z]$/.test(event.code)) {
    value.value = 'Ctrl+Shift+' + event.code.slice(-1)
    recording.value = false
  }
}
</script>
<template>
  <button type="button" class="outline" :aria-pressed="recording" @click="recording = !recording"
    @blur="recording = false" @keydown="capture">
    <Keyboard/>{{ recording ? tr('请按 Ctrl + Shift + 字母','Press Ctrl + Shift + a letter') : value }}
  </button>
</template>
