<script setup lang="ts">
import { computed, ref, onUnmounted } from 'vue'
import { Activity, CircleCheck, CircleAlert, Layers, PanelsTopLeft } from '@lucide/vue'
import { invoke } from '@tauri-apps/api/core'
import { locale, t, tr } from '../../shared/i18n'
import { errorMessage, preview } from '../../shared/desktop'
import { toast } from '../../shared/ui/toast'
import UiTable from '../../shared/ui/UiTable.vue'
import UiField from '../../shared/ui/UiField.vue'
import Overview from '../../app/Overview.vue'
import { active, useTasks, statusText, type Task } from './center'
import { channelName } from './broadcast'

const windows = __MULTI_WINDOW__ && !preview
const props = defineProps<{ companion?: boolean }>()
const store = useTasks()
const snapshot = ref<Task[]>([])
if (props.companion) {
  const channel = new BroadcastChannel(channelName)
  channel.onmessage = ({ data }) => { snapshot.value = data.rows; locale.value = data.locale }
  channel.postMessage('ready')
  onUnmounted(() => { channel.postMessage('closed'); channel.close() })
}
async function focus() {
  try { await invoke('focus_window', { main: !!props.companion }) }
  catch (e) { toast(errorMessage(e), true) }
}
const rows = computed(() => props.companion ? snapshot.value : store.rows)
const query = ref('')
const filter = ref(0)
const stats = computed(() => [
  { title:tr('全部任务','All tasks'), icon:Layers, color:'var(--accent)', match: () => true },
  { title:tr('进行中','Active'), icon:Activity, color:'var(--accent)', match:(r:Task) => active(r.status) },
  { title:t('已完成'), icon:CircleCheck, color:'var(--success)', match:(r:Task) => r.status === 'done' },
  { title:tr('失败','Failed'), icon:CircleAlert, color:'var(--error)', match:(r:Task) => r.status === 'failed' },
])
const filtered = computed(() => rows.value.filter(row => stats.value[filter.value].match(row)
  && row.name.toLowerCase().includes(query.value.trim().toLowerCase())))
</script>
<template>
  <div class="tools">
    <div class="statistics">
      <button v-for="(stat, i) in stats" :key="i" class="panel" :style="{ '--tone':stat.color }"
        :aria-pressed="filter === i" @click="filter = i">
        <component :is="stat.icon"/>{{ stat.title }}<b>{{ rows.filter(stat.match).length }}</b>
      </button>
    </div>
    <section class="panel">
      <div class="panel-heading">
        <h2>{{ tr('任务列表','Tasks') }}</h2>
        <UiField v-model="query" search :label="tr('搜索任务','Search tasks')" :placeholder="tr('按名称搜索','Search by name')"/>
        <button v-if="windows" class="outline" @click="focus"><PanelsTopLeft/>{{ companion ? t('返回主窗口') : t('打开辅助窗口') }}</button>
      </div>
      <UiTable :label="t('任务中心')" :columns="[tr('名称','Name'),tr('进度','Progress'),tr('状态','Status')]"
        :rows="filtered" :reset-key="filter + query" :page-size="6" :error="store.error" :empty="t('没有可显示的记录')">
        <template #default="{ row }">
          <td>{{ row.name }}</td>
          <td><progress v-if="row.status === 'running'" :aria-label="row.name" :value="row.size ? row.processed : undefined" :max="row.size || 1"/>
            <span v-else>{{ row.status === 'done' ? '100%' : row.size && row.processed ? Math.floor(100 * row.processed / row.size) + '%' : '—' }}</span></td>
          <td><span class="badge" :class="row.status">{{ statusText[row.status] }}</span></td>
        </template>
        <template #fallback><button v-if="store.error" @click="store.refresh">{{ t('刷新') }}</button></template>
      </UiTable>
    </section>
    <Overview v-if="!companion"/>
  </div>
</template>
<style scoped>
.statistics { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:var(--gap) }
.statistics button { display:grid; grid-template-columns:18px 1fr; gap:6px; text-align:left; padding:14px var(--inset); color:var(--muted) }
.statistics button[aria-pressed=true] { border-color:var(--tone); background:color-mix(in srgb,var(--tone) 5%,var(--surface)) }
.statistics svg { color:var(--tone) }
.statistics b { grid-column:span 2; font-size:26px; line-height:1.2; color:var(--ink); font-variant-numeric:tabular-nums }
.panel-heading .field { max-width:250px; margin-left:auto; min-width:116px }
td:first-child { overflow-wrap:anywhere; width:56% }
td progress { width:min(14vw,160px); accent-color:var(--accent) }
.badge { white-space:nowrap; color:var(--accent); border-radius:6px; background:color-mix(in srgb,currentColor 9%,transparent); padding:3px 7px }
.done { color:var(--success) }
.failed { color:var(--error) }
@media(max-width:650px) { .statistics { gap:6px } .statistics button { padding:10px 8px; display:flex; flex-direction:column; font-size:12px } .statistics svg { display:none } }
</style>
