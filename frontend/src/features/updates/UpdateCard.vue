<script setup lang="ts">
import { useStorage } from '@vueuse/core'
import config from '../../../../src-tauri/tauri.conf.json'
import { t, tr } from '../../shared/i18n'
import { computed, onMounted, ref } from 'vue'
import { Channel, invoke } from '@tauri-apps/api/core'
import UiSwitch from '../../shared/ui/UiSwitch.vue'
import { errorMessage, preview } from '../../shared/desktop'
import type { SettingsInfo, Preferences } from '../settings/api'

const props = defineProps<{ info: SettingsInfo; busy: boolean }>()
const emit = defineEmits<{
  update: [patch: Partial<Preferences>]
  available: [version: string]
}>()

type Phase = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'verified' | 'installing' | 'failed'
import type { Release, Progress } from '../../shared/contracts'
const beta = __SETTINGS__ ? useStorage(config.identifier + '.updates.beta', props.info.version.includes('-beta.')) : ref(props.info.version.includes('-beta.'))
function selectTrack(value: boolean) {
  if (working.value || value === beta.value) return
  beta.value = value
  release.value = undefined
  error.value = ''
  phase.value = 'idle'
  emit('available','')
}
const phase = ref<Phase>('idle')
const release = ref<Release>()
const progress = ref<Progress>({ received: 0, total: null })
const error = ref('')
const working = computed(() => ['checking', 'downloading', 'installing'].includes(phase.value))
const action = computed(() => ({
  idle: t('检查更新'), checking: t('正在检查…'), current: t('再次检查'), available: t('下载更新'),
  downloading: t('正在下载…'), verified: t('退出并安装'), installing: t('正在安装…'), failed: t('重新检查'),
})[phase.value])

async function proceed() {
  if (working.value || !props.info.updatesEnabled) return
  error.value = ''
  try {
    if (phase.value === 'verified' && release.value) {
      phase.value = 'installing'
      await invoke('install_update', { version: release.value.version })
    } else if (phase.value === 'available' && release.value) {
      phase.value = 'downloading'
      progress.value = { received: 0, total: null }
      const channel = new Channel<Progress>()
      channel.onmessage = value => { progress.value = value }
      release.value.source = await invoke<string>('download_update', { version: release.value.version, progress: channel })
      phase.value = 'verified'
    } else {
      phase.value = 'checking'
      release.value = await invoke<Release | null>('check_update', { beta: beta.value }) ?? undefined
      phase.value = release.value ? 'available' : 'current'
      emit('available', release.value?.version ?? '')
    }
  } catch (cause) {
    error.value = errorMessage(cause)
    phase.value = 'failed'
    release.value = undefined
    emit('available', '')
  }
}

onMounted(() => {
  if (props.info.preferences.checkOnStartup) void proceed()
})
</script>

<template>
  <section v-if="!preview" class="updates panel" :aria-label="t('应用更新')">
    <div class="line">
      <h2>{{ t('应用更新') }} <small>v{{ info.version }}</small></h2>
      <button class="outline" v-if="info.updatesEnabled" :disabled="working || busy" @click="proceed">{{ action }}</button>
      <button v-if="phase === 'downloading'" @click="invoke('cancel_update')">{{ t('取消下载') }}</button>
      <span v-if="!info.updatesEnabled">{{ t('此构建未配置更新源') }}</span>
    </div>
    <template v-if="info.updatesEnabled">
      <div class="line track">
        <span>{{ tr('更新通道','Release channel') }}</span>
        <div role="group" :aria-label="tr('更新通道','Release channel')">
          <button :aria-pressed="!beta" :disabled="working" @click="selectTrack(false)">Stable</button>
          <button :aria-pressed="beta" :disabled="working" @click="selectTrack(true)">Beta</button>
        </div>
      </div>
      <p v-if="beta" class="hint">{{ tr('测试版可能不稳定。切回 Stable 后，只会收到版本号更高的正式版。','Beta builds may be unstable. Switching to Stable will only offer newer stable versions.') }}</p>
      <div aria-live="polite">
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-if="phase === 'current'">{{ t('已是最新版本') }}</p>
        <p v-if="release">{{ t('新版本 v') }}{{ release.version }} <small>{{ release.source }}</small></p>
        <p v-if="release?.notes" class="notes">{{ release.notes }}</p>
        <div v-if="phase === 'downloading'" class="line">
          <progress :value="progress.total ? progress.received : undefined" :max="progress.total || 1"></progress>
          {{ (progress.received / 1048576).toFixed(1) }} MiB
        </div>
        <p v-if="phase === 'verified'">{{ t('签名验证通过。安装会关闭应用，请先保存正在处理的内容。') }}</p>
      </div>
      <div class="line startup">
        {{ t('启动时自动检查更新') }}
        <UiSwitch :label="t('启动时自动检查更新')" :model-value="info.preferences.checkOnStartup" :disabled="busy"
          @update:model-value="emit('update', { checkOnStartup: $event })" />
      </div>
    </template>
  </section>
</template>

<style scoped>
.track { margin-top:14px }
.track div { background:var(--background); border-radius:9px; padding:3px }
.track [aria-pressed=true] { color:var(--accent); background:var(--surface); box-shadow:var(--shadow); border-color:var(--line) }
.hint { color:var(--muted); font-size:13px }
.line { flex-wrap:wrap }
.updates { padding: 16px var(--inset); }
.line { display: flex; align-items: center; gap: 10px; }
.line { justify-content: space-between; }
span, small, .notes { color: var(--muted); font-size: 13px; font-weight: normal; }
small { margin-left: 6px; }
.startup { border-top: 1px solid var(--divider); margin-top: 14px; padding-top: 14px; }
progress { flex: 1; }
p { margin: 10px 0; }
.notes { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 9em; overflow: auto; }
</style>
