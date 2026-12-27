<script setup lang="ts">
import { locale } from '../../shared/i18n'
import { use{{name}} } from './use{{name}}'
const { text, run, result, busy, error } = use{{name}}()
</script>

<template>
  <form class="panel" @submit.prevent="run">
    <label>{{ locale === 'en' ? 'Text' : '文本' }}
      <textarea v-model="text" maxlength="65536" rows="5" />
    </label>
    <button class="primary" :disabled="busy">{{ locale === 'en' ? 'Count characters' : '统计字符' }}</button>
    <output>{{ result }}</output>
    <p v-if="error" role="alert">{{ error }}</p>
  </form>
</template>

<style scoped>
form { padding: var(--inset); }
textarea { display: block; margin: 12px 0; width: 100%; }
output { margin-left: 14px; }
</style>
