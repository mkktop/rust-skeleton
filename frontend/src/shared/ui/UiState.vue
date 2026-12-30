<script setup lang="ts">
import { t } from '../i18n'
import UiIcon from './UiIcon.vue'
defineProps<{ loading?: boolean; error?: string; empty: string }>()
</script>

<template>
  <div class="state" :role="error ? 'alert' : 'status'">
    <span v-if="loading" class="spinner" aria-hidden="true" />
    <UiIcon v-else name="empty" />
    {{ loading ? t('加载中…') : error || empty }}
    <slot v-if="!loading" />
  </div>
</template>

<style scoped>
.state { padding: 36px 16px; text-align: center; display: grid; justify-items: center; gap: 10px; font-size: 13px; }
.state:not([role=alert]) { color: var(--muted); }
svg { width: 34px; height: 34px; stroke-width: 1.3; }
.spinner { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--accent); animation: spin .7s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
