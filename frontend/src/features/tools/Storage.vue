<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { Database, HardDrive } from '@lucide/vue'
import { toast } from '../../shared/ui/toast'
import UiIcon from '../../shared/ui/UiIcon.vue'
import UiState from '../../shared/ui/UiState.vue'
import { t, tr } from '../../shared/i18n'
import ConfirmDialog from '../../shared/ui/ConfirmDialog.vue'
import UiDataTable from '../../shared/ui/UiDataTable.vue'
import { errorMessage, preview } from '../../shared/desktop'
import { localCache } from './cache'
import config from '../../../../src-tauri/tauri.conf.json'

const props = defineProps<{ db: boolean }>()
const title = computed(() => props.db ? 'SQLite' : t('本地缓存'))
const key = ref('')
const value = ref('')
const ttl = ref(3600)
const busy = ref(false)
const editing = ref(false)
const rows = ref<string[][]>([])
const dialog = ref<InstanceType<typeof ConfirmDialog>>()
const pending = ref<string[] | null>([])
function ask(ids: string[] | null) {
  pending.value = ids
  dialog.value?.open()
}
function reset() { editing.value = false; key.value = value.value = '' }
async function run(action: 'list'|'save'|'delete'|'clear') {
  if (busy.value) return
  busy.value = true
  try {
    const ids = action === 'delete' ? pending.value ?? [] : [key.value]
    for (const id of ids) {
      rows.value = props.db ? await invoke<string[][]>('records', { action, key: id, value: value.value })
        : localCache(localStorage, config.identifier)(action, id, value.value, ttl.value)
      if (action === 'clear' || (action !== 'list' && id === key.value)) reset()
    }
  } catch (cause) { toast(props.db ? errorMessage(cause) : t('操作失败，请检查配置和设备。'), true) }
  finally { busy.value = false }
}
onMounted(() => { if (!props.db || !preview) void run('list') })
</script>
<template>
  <section class="panel">
    <div class="panel-heading">
      <h2 :aria-label="title"><component :is="db ? Database : HardDrive"/>{{ title }} <small v-if="rows.length">{{ rows.length }}</small></h2>
      <div v-if="!db || !preview" class="actions">
        <button type="button" :disabled="busy" @click="run('list')"><UiIcon name="refresh"/>{{ t('刷新') }}</button>
        <button v-if="!db" type="button" class="danger" :disabled="busy || !rows.length" @click="ask(null)"><UiIcon name="trash"/>{{ t('清空') }}</button>
      </div>
    </div>
    <UiState v-if="db && preview" :empty="tr('请在桌面版管理 SQLite 数据。','Manage SQLite records in the desktop app.')"/>
    <template v-else>
      <form class="tool" :class="{ editing }" @submit.prevent="run('save')">
        <label class="labelled">Key<input v-model.trim="key" :readonly="editing" required maxlength="128"></label>
        <label class="labelled">Value<input v-model="value" required maxlength="4096"></label>
        <label v-if="!db" class="labelled ttl">{{ tr('有效期（秒）','TTL (s)') }}<input v-model.number="ttl" type="number" min="1" required></label>
        <div class="actions">
          <button v-if="editing" type="button" @click="reset">{{ t('取消') }}</button>
          <button class="primary" :disabled="busy || !key || !value">{{ editing ? tr('保存修改','Save changes') : t('写入') }}</button>
        </div>
      </form>
      <UiDataTable :label="title" :columns="['Key','Value']" :rows="rows" :busy="busy" @remove="ask">
        <template #default="{ row }">
          <button :disabled="busy" @click="editing = true; key = row[0]; value = row[1]">{{ tr('编辑','Edit') }}</button>
        </template>
      </UiDataTable>
      <ConfirmDialog ref="dialog" danger :title="pending ? tr('删除所选记录？','Delete selected records?') : tr('清空本地缓存？','Clear local cache?')"
        :confirm="tr('确认删除','Confirm deletion')" @confirm="run(pending ? 'delete' : 'clear')">
        {{ title }} · {{ pending?.length ?? rows.length }} {{ tr('条记录，删除后无法恢复。','records. This cannot be undone.') }}
      </ConfirmDialog>
    </template>
  </section>
</template>
<style scoped>
form.tool { display:flex; flex-wrap:wrap; align-items:flex-end; gap:12px }
form.editing { background:color-mix(in srgb,var(--hover) 60%,transparent); padding-top:14px; margin-bottom:12px }
.labelled { flex:1 1 105px }
.tool .ttl { flex:0 1 105px }
.actions { display:flex; gap:4px; margin-left:auto }
form button { min-height:32px }
input:read-only { color:var(--muted) }
</style>
