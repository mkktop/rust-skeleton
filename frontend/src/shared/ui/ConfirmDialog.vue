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
dialog { width: min(400px, 90vw); padding: 24px; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: 0 15px 56px #10172f33; }
dialog::backdrop { background: #0c112765; }
div { color: var(--muted); line-height: 1.8; margin: 12px 0 24px; }
form { display: flex; justify-content: flex-end; gap: 10px; }
</style>
