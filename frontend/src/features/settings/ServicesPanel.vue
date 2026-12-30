<script setup lang="ts">
import { t } from '../../shared/i18n'
import { onMounted, ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { errorMessage } from '../../shared/desktop'
import ConfirmDialog from '../../shared/ui/ConfirmDialog.vue'
import { toast } from '../../shared/ui/toast'
import type { Desktop } from '../desktop/useDesktop'
import type { Preferences } from './api'

const props = defineProps<{ desktop: Desktop; preferences: Preferences; busy: boolean }>()
const emit = defineEmits<{ update: [value: Preferences] }>()
const pending = ref(false)
const error = ref('')
const stored = ref(false)
const checked = ref(false)
const secret = ref('')
const authenticated = ref(false)
const backup = ref<Preferences>()
const importing = ref<InstanceType<typeof ConfirmDialog>>()
const removing = ref<InstanceType<typeof ConfirmDialog>>()

async function run(action: () => Promise<void>) {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try { await action() }
  catch (cause) { error.value = errorMessage(cause) }
  finally { pending.value = false }
}

function status() {
  return run(async () => {
    stored.value = await invoke<boolean>('credential_status')
    checked.value = true
  })
}

onMounted(() => { if (props.desktop.credentials) void status() })

function saveToken() {
  void run(async () => {
    const input = secret.value
    secret.value = ''
    await invoke('store_credential', { input })
    stored.value = true
    authenticated.value = false
    toast(t('令牌已保存'))
  })
}

function removeToken() {
  void run(async () => {
    await invoke('delete_credential')
    stored.value = false
    authenticated.value = false
    secret.value = ''
    toast(t('令牌已移除'))
  })
}

function testService() {
  void run(async () => {
    await invoke('check_service', { authenticated: authenticated.value && stored.value })
    toast(t('连接成功，已收到 JSON 响应'))
  })
}

function exportSettings() {
  void run(async () => {
    if (await invoke<boolean>('export_settings', { input: props.preferences })) toast(t('设置已导出'))
  })
}

function importSettings() {
  void run(async () => {
    backup.value = await invoke<Preferences | null>('import_settings') ?? undefined
    if (backup.value) importing.value?.open()
  })
}
</script>

<template>
  <section class="panel services">
    <div v-if="desktop.settingsTransfer" class="group">
      <div class="row">
        <h2>{{ t('偏好设置备份') }}</h2>
        <div class="actions">
          <button class="outline" :disabled="pending || busy" @click="exportSettings">{{ t('导出 JSON') }}</button>
          <button class="outline" :disabled="pending || busy" @click="importSettings">{{ t('导入 JSON') }}</button>
        </div>
      </div>
      <p>{{ t('仅包含应用偏好，不含令牌、日志和任务记录。') }}</p>
      <ConfirmDialog ref="importing" :title="t('导入设置？')" :confirm="t('应用设置')" @confirm="backup && emit('update', backup)">
        {{ t('此操作将替换当前外观、语言和应用内偏好，包括快捷键及更新检查开关。') }}
      </ConfirmDialog>
    </div>
    <div v-if="desktop.credentials" class="group">
      <div class="row">
        <h2>{{ t('访问令牌') }}</h2>
        <button v-if="!checked" :disabled="pending" @click="status">{{ t('读取状态') }}</button>
        <button v-else-if="stored" :disabled="pending" @click="removing?.open()">{{ t('移除令牌') }}</button>
      </div>
      <p>{{ t('保存在系统凭据存储中（Windows 凭据管理器或 macOS 钥匙串）。') }}</p>
      <form v-if="checked" @submit.prevent="saveToken">
        <input type="password" autocomplete="off" v-model="secret" maxlength="1024" :aria-label="t('访问令牌')"
          :placeholder="stored ? t('已保存，输入新令牌可替换') : t('输入 API 令牌')" :disabled="pending">
        <button class="outline" :disabled="pending || !secret">{{ stored ? t('替换令牌') : t('保存令牌') }}</button>
      </form>
      <ConfirmDialog ref="removing" danger :title="t('移除令牌？')" :confirm="t('确认移除')" @confirm="removeToken">
        {{ t('将从系统凭据管理器删除此应用保存的令牌。') }}
      </ConfirmDialog>
    </div>
    <div v-if="desktop.httpClient" class="group">
      <div class="row">
        <h2>{{ t('服务连接') }}</h2>
        <button class="outline" :disabled="pending || !desktop.serviceUrl" @click="testService">{{ t('测试连接') }}</button>
      </div>
      <p>{{ desktop.serviceUrl || t('构建时未配置 APP_HEALTH_URL') }}</p>
      <label v-if="stored && desktop.serviceUrl"><input v-model="authenticated" type="checkbox" :disabled="pending">{{ t('向上方地址发送已保存的令牌') }}</label>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.services { padding: 16px var(--inset); }
.group + .group { border-top: 1px solid var(--divider); margin-top: 16px; padding-top: 16px; }
.row, form, .actions, label { display: flex; align-items: center; gap: 8px; }
.row { justify-content: space-between; flex-wrap: wrap; }
form, label { margin-top: 12px; }
input[type=password] { flex: 1; min-width: 0; background: var(--background); border-radius: 8px; padding: 6px 10px; border: 1px solid var(--line); }
p, label { font-size: 13px; margin-top: 7px; overflow-wrap: anywhere; }
p:not([role=alert]), label { color: var(--muted); }
</style>
