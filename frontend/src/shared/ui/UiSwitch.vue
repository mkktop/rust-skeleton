<script setup lang="ts">
defineProps<{ label: string; modelValue: boolean; disabled?: boolean }>()
defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<template>
  <button type="button" role="switch" :aria-label="label" :aria-checked="modelValue"
    :disabled="disabled" @click="$emit('update:modelValue', !modelValue)" />
</template>

<style scoped>
button { flex: none; justify-content: flex-start; width: 42px; height: 24px; padding: 2px; border-radius: 20px; background: color-mix(in srgb, var(--grey) 55%, var(--surface)); }
button[aria-checked=true] { background: var(--primary); }
button::after { content: ""; width: 23px; height: 18px; border-radius: 20px; background: white; box-shadow: 0 1px 3px #00000038; transition: transform .2s cubic-bezier(.3,.8,.4,1); }
button[aria-checked=true]::after { transform: translateX(13px); }
</style>
