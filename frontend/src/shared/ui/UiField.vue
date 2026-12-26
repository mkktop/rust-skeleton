<script setup lang="ts">
import { useId } from 'vue'
import UiIcon from './UiIcon.vue'

defineOptions({ inheritAttrs: false })
defineProps<{ label: string; search?: boolean; error?: string }>()
const value = defineModel<string>({ required: true })
const id = useId()
</script>

<template>
  <div class="field">
    <label v-if="!search" :for="id">{{ label }}</label>
    <UiIcon v-else name="search" />
    <input :id="id" v-model="value" :type="search ? 'search' : 'text'"
      :aria-label="label" :aria-invalid="!!error" :aria-describedby="error ? id + '-error' : undefined" v-bind="$attrs">
    <small v-if="error" :id="id + '-error'" role="alert">{{ error }}</small>
  </div>
</template>

<style scoped>
.field { min-width: 0; flex: 1; position: relative; }
label, small { display: block; margin: 4px 0; }
svg { position: absolute; left: 10px; top: 10px; pointer-events: none; color: var(--muted); width: 16px; height: 16px; }
input { display: block; width: 100%; border: 1px solid var(--line); border-radius: 8px; padding: 7px 12px; background: var(--background); font-size: 13px; }
input[type=search] { padding-left: 34px; }
input:focus { background: var(--surface); }
input[aria-invalid=true] { border-color: var(--error); }
</style>
