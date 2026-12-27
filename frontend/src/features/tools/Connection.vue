<script setup lang="ts">
import { Channel, invoke } from '@tauri-apps/api/core'
import { ref } from 'vue'
import UiTerminal from '../../shared/ui/UiTerminal.vue'
import { t, tr } from '../../shared/i18n'
import { errorMessage, preview } from '../../shared/desktop'
import { toast } from '../../shared/ui/toast'

const props = defineProps<{ kind: 'serial' | 'socket' }>()
const ports = ref<string[]>([])
const port = ref('')
const baud = ref(115200)
const state = ref('idle')
const message = ref('')
const transcript = ref('')
let session = 0

async function refresh() {
  try {
    ports.value = await invoke<string[]>('ports')
    port.value = ports.value[0] ?? ''
  } catch (error) { toast(errorMessage(error), true) }
}
async function toggle() {
  const current = ++session
  try {
    if (state.value !== 'idle') {
      await invoke(props.kind + '_send', { text: null })
      state.value = 'idle'
      return
    }
    state.value = 'waiting'
    const events = new Channel<[string,string]>()
    events.onmessage = ([type, data]) => {
      if (current !== session) return
      if (type === 'data') transcript.value = (transcript.value + data + (props.kind === 'socket' ? '\n' : '')).slice(-16384)
      else state.value = type
    }
    await invoke(props.kind + '_connect', { events, port: port.value, baud: baud.value })
  } catch (error) { state.value = 'idle'; toast(errorMessage(error), true) }
}
async function send() {
  try { await invoke(props.kind + '_send', { text: message.value }); message.value = '' }
  catch (error) { toast(errorMessage(error), true) }
}
</script>

<template>
  <section class="panel tool">
    <div class="tools-row">
      <h2>{{ kind === 'serial' ? t('串口通信') : 'WebSocket' }}</h2>
      <span>{{ state === 'connected' ? t('已连接') : state === 'retry' ? t('重连中') : state === 'waiting' ? t('等待中') : t('已断开') }}</span>
    </div>
    <div class="tools-row">
      <template v-if="kind === 'serial'">
        <button class="outline" :disabled="preview || state !== 'idle'" @click="refresh">{{ t('刷新设备') }}</button>
        <select v-model="port" :disabled="state !== 'idle'" :aria-label="t('串口通信')">
          <option v-if="!ports.length" value="">{{ tr('请刷新设备','Refresh to find ports') }}</option>
          <option v-for="item in ports" :key="item">{{ item }}</option>
        </select>
        <input v-model.number="baud" type="number" :disabled="state !== 'idle'" min="300" :aria-label="t('波特率')">
      </template>
      <code v-else>APP_WS_URL</code>
      <button class="primary" :disabled="preview || state === 'waiting' || (kind === 'serial' && !port)" @click="toggle">{{ state === 'idle' ? t('连接') : t('断开') }}</button>
    </div>
    <p v-if="preview">{{ tr('请在桌面版连接设备。','Connect from the desktop app.') }}</p>
    <UiTerminal :text="transcript" :label="t('接收')"/>
    <form class="tools-row" @submit.prevent="send">
      <input v-model="message" :placeholder="t('消息')" :aria-label="t('消息')" maxlength="4096">
      <button class="outline" :disabled="!message || state !== 'connected'">{{ t('发送') }}</button>
      <button type="button" @click="transcript = ''">{{ t('清空') }}</button>
    </form>
  </section>
</template>
