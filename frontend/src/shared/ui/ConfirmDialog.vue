<script setup lang="ts">
import { t } from '../i18n'
import { ref, useId } from 'vue'

defineProps<{ title: string; confirm: string; danger?: boolean }>()
defineEmits<{ confirm: [] }>()
const dialog = ref<HTMLDialogElement>()
const id = useId()
defineExpose({ open: () => dialog.value?.showModal() })
</script>

<template>
  <dialog ref="dialog" :aria-labelledby="id" :aria-describedby="id + '-body'">
    <h2 :id="id">{{ title }}</h2>
    <div :id="id + '-body'"><slot /></div>
    <form method="dialog">
      <button class="outline" autofocus>{{ t('取消') }}</button>
      <button class="primary" :class="{ danger }" @click="$emit('confirm')">{{ confirm }}</button>
    </form>
  </dialog>
</template>

<style scoped>
dialog { width: min(300px, 90vw); padding: 20px 16px 16px; border-radius: calc(var(--radius) + 11px); }
h2, div { padding-inline: 6px; }
div { color: var(--muted); margin: 6px 0 20px; }
form { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
button { padding-block: 6px; }
</style>
