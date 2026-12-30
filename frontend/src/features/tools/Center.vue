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
  { title:tr('全部任务','All tasks'), icon:Layers, color:'var(--grey)', match: () => true },
  { title:tr('进行中','Active'), icon:Activity, color:'var(--blue)', match:(r:Task) => active(r.status) },
  { title:t('已完成'), icon:CircleCheck, color:'var(--green)', match:(r:Task) => r.status === 'done' },
  { title:tr('失败','Failed'), icon:CircleAlert, color:'var(--red)', match:(r:Task) => r.status === 'failed' },
])
const filtered = computed(() => rows.value.filter(row => stats.value[filter.value].match(row)
  && row.name.toLowerCase().includes(query.value.trim().toLowerCase())))
</script>
<template>
  <div class="tools">
    <div class="statistics">
      <button v-for="(stat, i) in stats" :key="i" class="panel" :style="{ '--tone':stat.color }"
        :aria-pressed="filter === i" @click="filter = i">
        <component :is="stat.icon" class="tile"/><b>{{ rows.filter(stat.match).length }}</b><span>{{ stat.title }}</span>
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
          <td><div class="meter"><progress v-if="row.status === 'running'" :aria-label="row.name" :value="row.size ? row.processed : undefined" :max="row.size || 1"/>
            <span>{{ row.status === 'done' ? '100%' : row.size && row.processed ? Math.floor(100 * row.processed / row.size) + '%' : row.status === 'running' ? '' : '—' }}</span></div></td>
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
.statistics button { display:grid; grid-template-columns:auto 1fr; gap:9px 0; text-align:left; padding:13px 15px 11px; border-color:var(--edge); border-radius:var(--radius); color:var(--muted); font-weight:550 }
.statistics button:hover:enabled { background:color-mix(in srgb,var(--surface) 95%,var(--ink)) }
.statistics button[aria-pressed=true] { color:var(--ink); border-color:var(--tone); box-shadow:0 0 0 1px var(--tone),var(--shadow) }
.statistics svg { width:30px; height:30px; padding:6px; border-radius:50% }
.statistics b { font-size:26px; line-height:30px; font-weight:700; text-align:right; color:var(--ink); font-variant-numeric:tabular-nums }
.statistics span { grid-column:span 2; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.panel-heading .field { max-width:250px; margin-left:auto; min-width:116px }
td:first-child { overflow-wrap:anywhere; width:52% }
.meter { display:flex; align-items:center; gap:9px }
.meter progress { width:min(13vw,150px) }
@media(max-width:650px) { .statistics { gap:6px } .statistics button { padding:9px; font-size:12px; gap:5px 0 } .statistics svg { width:24px; height:24px; padding:5px } .statistics b { font-size:20px; line-height:24px } }
</style>
