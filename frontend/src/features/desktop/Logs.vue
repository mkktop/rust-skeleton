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
const error = ref('')
const loading = ref(false)
const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  return rows.value.filter(line => line.toLowerCase().includes(term))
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
  <section class="panel">
    <div class="panel-heading">
      <UiField v-model="query" search :label="t('筛选日志')" :placeholder="t('搜索最近 200 条日志')" />
      <button class="outline" :disabled="loading" @click="refresh"><UiIcon name="refresh" />{{ t('刷新日志') }}</button>
    </div>
    <UiTable :label="t('运行日志')" :columns="[t('日志内容')]" :rows="filtered" :reset-key="query" :page-size="10"
      :loading="loading" :error="error" :empty="rows.length ? t('没有匹配的日志') : t('当前没有日志')">
      <template #default="{ row, index }">
        <td>
          <UiMenu :label="t('第 {n} 条日志操作', index + 1)"
            :items="[{ id: 'copy', label: t('复制此条日志') }, { id: 'all', label: t('复制筛选结果') }]"
            @select="copyText($event === 'copy' ? row : filtered.join('\n'), t('日志已复制'))">
            <code :class="{ warn: / WARN | ERROR /.test(row) }">{{ row }}</code>
          </UiMenu>
        </td>
      </template>
      <template #fallback><button v-if="query && !error" class="outline" @click="query = ''">{{ t('清除筛选') }}</button></template>
    </UiTable>
  </section>
</template>

<style scoped>
.panel-heading { flex-wrap: nowrap; padding-block: 16px; }
code { font: 13px/1.7 Consolas, monospace; overflow-wrap: anywhere; text-align: left; min-width: 0; }
.warn { color: var(--error); }
td { padding-block: 6px; }
</style>
