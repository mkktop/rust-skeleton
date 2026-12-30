<script setup lang="ts">
import { Channel, invoke } from '@tauri-apps/api/core'
import { computed, ref } from 'vue'
import { Cable, RefreshCw, Unplug } from '@lucide/vue'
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
const error = ref('')
const status = computed(() => ({ connected:t('已连接'), retry:t('重连中'), waiting:t('等待中') })[state.value] ?? t('已断开'))
const hint = computed(() => preview ? tr('请在桌面版连接设备。','Connect from the desktop app.')
  : state.value === 'connected' ? tr('等待对方发送数据…','Waiting for incoming data…') : tr('连接后，收到的数据会显示在这里。','Incoming data appears here once connected.'))

async function refresh() {
  error.value = ''
  try {
    ports.value = await invoke<string[]>('ports')
    if (!ports.value.includes(port.value)) port.value = ports.value[0] ?? ''
    if (!ports.value.length) toast(tr('没有找到串口，请检查连接线和驱动。','No serial ports found. Check the cable and driver.'), true)
  } catch (cause) { error.value = errorMessage(cause) }
}
async function toggle() {
  const current = ++session
  error.value = ''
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
  } catch (cause) { state.value = 'idle'; error.value = errorMessage(cause) }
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
  } catch (cause) { toast(errorMessage(cause), true) }
}
function clear() {
  transcript.value = ''
  reader.clear()
}
</script>

<template>
  <section class="panel">
    <div class="panel-heading">
      <h2><component :is="kind === 'serial' ? Cable : Unplug"/>{{ kind === 'serial' ? t('串口通信') : 'WebSocket' }}</h2>
      <span class="badge" :class="state" role="status">{{ status }}</span>
    </div>
    <div class="tool">
      <div class="settings">
        <template v-if="kind === 'serial'">
          <div class="labelled port"><span aria-hidden="true">{{ tr('串口','Port') }}</span>
            <div><select v-model="port" :disabled="state !== 'idle'" :aria-label="t('串口通信')">
              <option v-if="!ports.length" value="">{{ tr('请刷新设备','Refresh to find ports') }}</option>
              <option v-for="item in ports" :key="item">{{ item }}</option>
            </select>
            <button class="outline icon-button" :disabled="preview || state !== 'idle'" :aria-label="t('刷新设备')" :title="t('刷新设备')" @click="refresh"><RefreshCw/></button></div>
          </div>
          <label class="labelled baud">{{ t('波特率') }}
            <input v-model.number="baud" type="number" list="baud-rates" :disabled="state !== 'idle'" min="300"></label>
          <datalist id="baud-rates"><option v-for="rate in [9600,19200,38400,57600,115200,230400,460800,921600]" :key="rate" :value="rate"/></datalist>
        </template>
        <p v-else>{{ tr('连接地址在构建时由 APP_WS_URL 指定。','The address is set by APP_WS_URL at build time.') }}</p>
        <button :class="state === 'idle' ? 'primary' : 'outline'" :disabled="preview || state === 'waiting' || (kind === 'serial' && !port)" @click="toggle">{{ state === 'idle' ? t('连接') : t('断开') }}</button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <UiTerminal :text="transcript" :label="t('接收')" :hint="hint">
        <button type="button" :disabled="!transcript" @click="clear">{{ t('清空') }}</button>
      </UiTerminal>
      <form class="tools-row" @submit.prevent="send">
        <input v-model="message" class="message" :placeholder="kind === 'serial' && hex ? 'AA 55 0D' : tr('输入要发送的消息','Type a message to send')" :aria-label="t('消息')" :maxlength="hex ? 16384 : MAX_SEND" spellcheck="false">
        <template v-if="kind === 'serial'">
          <select v-model="ending" :disabled="hex" :aria-label="tr('行尾','Line ending')" :title="tr('发送文本时附加的行尾','Appended to text messages')">
            <option value="none">{{ tr('无行尾','No ending') }}</option>
            <option value="lf">LF \n</option>
            <option value="cr">CR \r</option>
            <option value="crlf">CRLF \r\n</option>
          </select>
          <label><input v-model="hex" type="checkbox"> HEX</label>
        </template>
        <button class="primary" :disabled="(!message && (kind !== 'serial' || hex || ending === 'none')) || state !== 'connected'">{{ t('发送') }}</button>
      </form>
    </div>
  </section>
</template>
<style scoped>
.settings { display:flex; flex-wrap:wrap; align-items:flex-end; gap:10px }
.settings > button { min-height:34px; min-width:72px; margin-left:auto }
.settings p { align-self:center }
.port { flex:1 1 150px; max-width:240px }
.port > div { display:flex; gap:6px }
.baud { width:112px }
.message { flex:1 1 180px }
.tools-row label { display:flex; align-items:center; gap:6px; font-size:13px; white-space:nowrap }
.tool [role=alert] { color:var(--error) }
</style>
