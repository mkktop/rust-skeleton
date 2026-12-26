<script setup lang="ts">
defineProps<{ label: string; modelValue: boolean; disabled?: boolean }>()
defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<template>
  <button type="button" role="switch" :aria-label="label" :aria-checked="modelValue"
    :disabled="disabled" @click="$emit('update:modelValue', !modelValue)" />
</template>

<style scoped>
button { flex: none; justify-content: flex-start; width: 36px; padding: 2px; border-radius: 20px; background: #8993aa; }
button[aria-checked=true] { background: var(--primary); }
button::after { content: ""; width: 16px; height: 16px; border-radius: 50%; background: white; transition: transform .15s; }
button[aria-checked=true]::after { transform: translateX(14px); }
</style>
