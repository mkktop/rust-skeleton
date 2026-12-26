<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { errorMessage } from '../../shared/desktop'

const rows = ref<string[]>([])
const query = ref('')
const error = ref('')
const filtered = computed(() => rows.value.filter(line => line.toLowerCase().includes(query.value.trim().toLowerCase())))

async function refresh() {
  error.value = ''
  try { rows.value = await invoke<string[]>('recent_logs') }
  catch (cause) { error.value = errorMessage(cause) }
}
onMounted(refresh)
</script>

<template>
  <div class="heading"><h1>运行日志</h1><button @click="refresh">刷新日志</button></div>
  <section>
    <input type="search" v-model="query" aria-label="筛选日志" placeholder="搜索最近 200 条日志">
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="!filtered.length">{{ rows.length ? '没有匹配的日志' : '当前没有日志' }}</p>
    <code v-for="(row, i) in filtered" :key="i" :class="{ warn: / WARN | ERROR /.test(row) }">{{ row }}</code>
  </section>
</template>

<style scoped>
section { padding: 16px; border: 1px solid var(--line); background: var(--surface); border-radius: 14px; }
input { width: 100%; border: 1px solid var(--line); background: var(--background); color: inherit; border-radius: 8px; font: inherit; padding: 9px 12px; margin-bottom: 10px; }
code { font-size: 13px; display: block; padding: 10px 2px; overflow-wrap: anywhere; }
code + code { border-top: 1px solid var(--line); }
button { color: var(--accent); }
.warn { color: var(--error); }
</style>
