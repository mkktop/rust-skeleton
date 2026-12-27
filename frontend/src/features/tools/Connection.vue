<script setup lang="ts">
import { Channel, invoke } from '@tauri-apps/api/core'
import { ref } from 'vue'
import UiTerminal from '../../shared/ui/UiTerminal.vue'
import { t, tr } from '../../shared/i18n'
import { errorMessage, preview } from '../../shared/desktop'
import { toast } from '../../shared/ui/toast'
import { createReader, encode, MAX_SEND, type Ending } from './serial'

const props = defineProps<{ kind: 'serial' | 'socket' }>()
const ports = ref<string[]>([])
const port = ref('')
const baud = ref(115200)
const state = ref('idle')
const message = ref('')
const transcript = ref('')
const hex = ref(false)
const ending = ref<Ending>('none')
let reader = createReader()
let session = 0

async function refresh() {
  try {
    ports.value = await invoke<string[]>('ports')
    if (!ports.value.includes(port.value)) port.value = ports.value[0] ?? ''
  } catch (error) { toast(errorMessage(error), true) }
}
async function toggle() {
  const current = ++session
  try {
    if (state.value !== 'idle') {
      await invoke(props.kind + '_send', props.kind === 'serial' ? { data: null } : { text: null })
      state.value = 'idle'
      return
    }
    state.value = 'waiting'
    reader = createReader()
    const events = new Channel<[string, string | number[]]>()
    events.onmessage = ([type, data]) => {
      if (current !== session) return
      if (type === 'data') {
        const text = typeof data === 'string' ? data + '\n' : reader.read(data, hex.value)
        transcript.value = (transcript.value + text).slice(-16384)
      }
      else state.value = type
    }
    await invoke(props.kind + '_connect', { events, port: port.value, baud: baud.value })
  } catch (error) { state.value = 'idle'; toast(errorMessage(error), true) }
}
async function send() {
  try {
    if (props.kind === 'serial') {
      const data = encode(message.value, hex.value, ending.value)
      if (!data) return toast(tr('请输入成对的十六进制数，例如 AA 55 0D','Use pairs of hex digits, such as AA 55 0D'), true)
      if (data.length > MAX_SEND) return toast(tr('单次最多发送 4096 字节','Send up to 4096 bytes at a time'), true)
      await invoke('serial_send', { data })
    } else await invoke('socket_send', { text: message.value })
    message.value = ''
  } catch (error) { toast(errorMessage(error), true) }
}
function clear() {
  transcript.value = ''
  reader.clear()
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
      <input v-model="message" class="message" :placeholder="kind === 'serial' && hex ? 'AA 55 0D' : t('消息')" :aria-label="t('消息')" :maxlength="hex ? 16384 : MAX_SEND" spellcheck="false">
      <template v-if="kind === 'serial'">
        <select v-model="ending" :disabled="hex" :aria-label="tr('行尾','Line ending')" :title="tr('发送文本时附加的行尾','Appended to text messages')">
          <option value="none">{{ tr('无行尾','No ending') }}</option>
          <option value="lf">LF \n</option>
          <option value="cr">CR \r</option>
          <option value="crlf">CRLF \r\n</option>
        </select>
        <label><input v-model="hex" type="checkbox"> HEX</label>
      </template>
      <button class="outline" :disabled="(!message && (kind !== 'serial' || hex || ending === 'none')) || state !== 'connected'">{{ t('发送') }}</button>
      <button type="button" @click="clear">{{ t('清空') }}</button>
    </form>
  </section>
</template>
<style scoped>
.message { flex:1 1 180px }
label { display:flex; align-items:center; gap:5px; white-space:nowrap }
</style>
