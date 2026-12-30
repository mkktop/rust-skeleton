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
  <section class="group">
    <div class="group-title"><h2>{{ t('数据与服务') }}</h2></div>
    <div class="panel rows">
      <div v-if="desktop.settingsTransfer" class="row">
        <div>{{ t('偏好设置备份') }}<small>{{ t('仅包含应用偏好，不含令牌、日志和任务记录。') }}</small></div>
        <div class="actions">
          <button class="outline" :disabled="pending || busy" @click="exportSettings">{{ t('导出 JSON') }}</button>
          <button class="outline" :disabled="pending || busy" @click="importSettings">{{ t('导入 JSON') }}</button>
        </div>
      </div>
      <div v-if="desktop.credentials" class="row">
        <div>{{ t('访问令牌') }}<small>{{ t('保存在系统凭据存储中（Windows 凭据管理器或 macOS 钥匙串）。') }}</small></div>
        <button v-if="!checked" class="outline" :disabled="pending" @click="status">{{ t('读取状态') }}</button>
        <button v-else-if="stored" class="danger" :disabled="pending" @click="removing?.open()">{{ t('移除令牌') }}</button>
        <form v-if="checked" @submit.prevent="saveToken">
          <input type="password" autocomplete="off" v-model="secret" maxlength="1024" :aria-label="t('访问令牌')"
            :placeholder="stored ? t('已保存，输入新令牌可替换') : t('输入 API 令牌')" :disabled="pending">
          <button class="outline" :disabled="pending || !secret">{{ stored ? t('替换令牌') : t('保存令牌') }}</button>
        </form>
      </div>
      <div v-if="desktop.httpClient" class="row">
        <div>{{ t('服务连接') }}<small>{{ desktop.serviceUrl || t('构建时未配置 APP_HEALTH_URL') }}</small></div>
        <button class="outline" :disabled="pending || !desktop.serviceUrl" @click="testService">{{ t('测试连接') }}</button>
        <label v-if="stored && desktop.serviceUrl"><input v-model="authenticated" type="checkbox" :disabled="pending">{{ t('向上方地址发送已保存的令牌') }}</label>
      </div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <ConfirmDialog ref="importing" :title="t('导入设置？')" :confirm="t('应用设置')" @confirm="backup && emit('update', backup)">
      {{ t('此操作将替换当前外观、语言和应用内偏好，包括快捷键及更新检查开关。') }}
    </ConfirmDialog>
    <ConfirmDialog ref="removing" danger :title="t('移除令牌？')" :confirm="t('确认移除')" @confirm="removeToken">
      {{ t('将从系统凭据管理器删除此应用保存的令牌。') }}
    </ConfirmDialog>
  </section>
</template>

<style scoped>
.row > div:first-child { flex: 1 1 220px; }
.actions, form, label { display: flex; align-items: center; gap: 8px; }
form, label { flex: 1 0 100%; padding-bottom: 4px; }
input[type=password] { flex: 1; height: 32px; padding: 0 10px; }
label { color: var(--muted); font-size: 12px; }
</style>
