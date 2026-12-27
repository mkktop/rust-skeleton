<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { toast } from '../../shared/ui/toast'
import { t } from '../../shared/i18n'
import { localCache } from './cache'
import config from '../../../../src-tauri/tauri.conf.json'

const props = defineProps<{ db: boolean }>()
const key = ref('')
const value = ref('')
const ttl = ref(3600)
const busy = ref(false)
const rows = ref<string[][]>([])
async function run(action: 'list'|'save'|'delete'|'clear', id = key.value) {
  busy.value = true
  try {
    rows.value = props.db ? await invoke<string[][]>('records', { action, key: id, value: value.value })
      : localCache(localStorage, config.identifier)(action, id, value.value, ttl.value)
  } catch { toast(t('操作失败，请检查配置和设备。'), true) }
  finally { busy.value = false }
}
onMounted(() => run('list'))
</script>
<template>
  <section class="panel tool">
    <h2>{{ db ? 'SQLite' : t('本地缓存') }}</h2>
    <form class="tools-row" @submit.prevent="run('save')">
      <input v-model.trim="key" placeholder="Key" aria-label="Key" required maxlength="128">
      <input v-model="value" placeholder="Value" aria-label="Value" required maxlength="4096">
      <label v-if="!db">TTL (s) <input v-model.number="ttl" type="number" min="1" required></label>
      <button class="primary" :disabled="busy">{{ t('写入') }}</button>
      <button type="button" class="outline" :disabled="busy" @click="run('list')">{{ t('刷新') }}</button>
      <button v-if="!db" type="button" @click="run('clear')">{{ t('清空') }}</button>
    </form>
    <div v-for="[name, data] in rows" :key="name" class="tools-row">
      <button class="outline" @click="key = name; value = data">{{ name }}</button>
      <span>{{ data }}</span>
      <button :disabled="busy" @click="run('delete', name)">{{ t('删除') }}</button>
    </div>
  </section>
</template>
