<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { toast } from '../../shared/ui/toast'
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
  <section class="panel tool">
    <h2>{{ title }}</h2>
    <p v-if="db && preview">{{ tr('请在桌面版管理 SQLite 数据。','Manage SQLite records in the desktop app.') }}</p>
    <template v-else>
      <form class="tools-row" @submit.prevent="run('save')">
        <label>Key<input v-model.trim="key" :readonly="editing" required maxlength="128"></label>
        <label>Value<input v-model="value" required maxlength="4096"></label>
        <label v-if="!db">TTL (s)<input v-model.number="ttl" type="number" min="1" required></label>
        <button class="primary" :disabled="busy || !key || !value">{{ editing ? tr('保存修改','Save changes') : t('写入') }}</button>
        <button v-if="editing" type="button" @click="reset">{{ t('取消') }}</button>
        <button type="button" class="outline" :disabled="busy" @click="run('list')">{{ t('刷新') }}</button>
        <button v-if="!db" type="button" :disabled="busy || !rows.length" @click="ask(null)">{{ t('清空') }}</button>
      </form>
      <UiDataTable :label="title" :columns="['Key','Value']" :rows="rows" :busy="busy" @remove="ask">
        <template #default="{ row }">
          <button :disabled="busy" @click="editing = true; key = row[0]; value = row[1]">{{ tr('编辑','Edit') }}</button>
        </template>
      </UiDataTable>
      <ConfirmDialog ref="dialog" :title="pending ? tr('删除所选记录？','Delete selected records?') : tr('清空本地缓存？','Clear local cache?')"
        :confirm="tr('确认删除','Confirm deletion')" @confirm="run(pending ? 'delete' : 'clear')">
        {{ title }} · {{ pending?.length ?? rows.length }} {{ tr('条记录，删除后无法恢复。','records. This cannot be undone.') }}
      </ConfirmDialog>
    </template>
  </section>
</template>
<style scoped>
form { align-items:flex-end }
label { display:grid; gap:5px; font-size:12px; color:var(--muted); min-width:0 }
label:nth-child(-n+2) { flex:1 1 120px }
label input { color:var(--ink) }
</style>
