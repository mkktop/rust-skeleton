<script setup lang="ts">
import { t } from '../../shared/i18n'
import { computed, ref, onMounted } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { errorMessage } from '../../shared/desktop'
import UiField from '../../shared/ui/UiField.vue'
import UiIcon from '../../shared/ui/UiIcon.vue'
import UiTable from '../../shared/ui/UiTable.vue'
import UiMenu from '../../shared/ui/UiMenu.vue'
import { copyText } from '../../shared/ui/toast'

const rows = ref<string[]>([])
const query = ref('')
const level = ref('')
const entries = computed(() => rows.value.map(raw => {
  const parts = raw.match(/^\s*(?:(\d{4}-\d\d-\d\dT\S+)\s+)?(INFO|WARN|ERROR|DEBUG|TRACE)\s+(.*)$/)
  return { raw, time: parts?.[1], level: parts?.[2], message: parts?.[3] ?? raw }
}))
const error = ref('')
const loading = ref(false)
const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  return entries.value.filter(row => (!level.value || row.level === level.value) && row.raw.toLowerCase().includes(term))
})

async function refresh() {
  if (loading.value) return
  error.value = ''
  loading.value = true
  try { rows.value = await invoke<string[]>('recent_logs') }
  catch (cause) { error.value = errorMessage(cause) }
  finally { loading.value = false }
}
onMounted(refresh)
</script>

<template>
  <section class="panel logs">
    <div class="panel-heading">
      <UiField v-model="query" search :label="t('筛选日志')" :placeholder="t('搜索最近 200 条日志')" />
      <select v-model="level" :aria-label="t('日志级别')">
        <option value="">{{ t('所有级别') }}</option>
        <option v-for="item in ['ERROR', 'WARN', 'INFO', 'DEBUG', 'TRACE']" :key="item">{{ item }}</option>
      </select>
      <button class="outline" :disabled="loading" @click="refresh"><UiIcon name="refresh" />{{ t('刷新日志') }}</button>
    </div>
    <UiTable :label="t('运行日志')" :columns="[t('日志内容')]" :rows="filtered" :reset-key="level + ':' + query" :page-size="10"
      :loading="loading" :error="error" :empty="rows.length ? t('没有匹配的日志') : t('当前没有日志')">
      <template #default="{ row, index }">
        <td>
          <UiMenu :label="t('第 {n} 条日志操作', index + 1)"
            :items="[{ id: 'copy', label: t('复制此条日志') }, { id: 'all', label: t('复制筛选结果') }]"
            @select="copyText($event === 'copy' ? row.raw : filtered.map(entry => entry.raw).join('\n'), t('日志已复制'))">
            <code>
              <time v-if="row.time" :datetime="row.time" :title="row.time">{{ row.time.slice(11, 19) }}</time>
              <b v-if="row.level" :class="row.level">{{ row.level }}</b>
              <span>{{ row.message }}</span>
            </code>
          </UiMenu>
        </td>
      </template>
      <template #fallback><button v-if="(query || level) && !error" class="outline" @click="query = ''; level = ''">{{ t('清除筛选') }}</button></template>
    </UiTable>
  </section>
</template>

<style scoped>
.logs { display: flex; flex-direction: column; min-height: 0; max-height: 100%; }
.panel-heading { flex-wrap: nowrap; padding-block: 15px; }
select { border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; height: 36px; padding-inline: 10px; }
.logs :deep(.table-wrap) { min-height: 0; scrollbar-width: thin; }
.logs :deep(table) { table-layout: fixed; }
.logs :deep(th) { position: sticky; top: 0; z-index: 1; box-shadow: 0 1px var(--line); }
.logs :deep(.menu-wrap > button) { width: 28px; height: 28px; }
.logs :deep(.pagination) { padding-block: 4px; }
code { display: flex; gap: 13px; align-items: baseline; font: 13px/1.6 "Cascadia Mono", Consolas, monospace; overflow-wrap: anywhere; min-width: 0; }
time { color: var(--muted); font-size: 12px; }
code b { color: var(--muted); background: var(--background); font-size: 11px; font-weight: 600; width: 48px; padding: 1px 0; text-align: center; flex-shrink: 0; border-radius: 5px; }
.INFO { color: var(--accent); background: var(--hover); }
.WARN { color: #955408; background: #fff0d9; }
.ERROR { color: var(--error); background: color-mix(in srgb, var(--error) 11%, var(--surface)); }
.dark .WARN { color: #ffcc85; background: #463625; }
.logs td { padding: 6px var(--inset); }
@media (max-width: 640px) {
  .panel-heading { flex-wrap: wrap; gap: 7px; padding: 10px; }
  .panel-heading :deep(.field) { flex-basis: 100%; }
  .panel-heading button { margin-left: auto; }
  code { gap: 7px; font-size: 12px; flex-wrap: wrap; }
  code span { flex: 1 0 135px; }
}
</style>
