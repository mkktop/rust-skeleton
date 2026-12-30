<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { Search, CornerDownLeft } from '@lucide/vue'
import { tr, t } from '../i18n'

const props = defineProps<{ shortcut:string; items: { id: string; label: string; group: string }[] }>()
const emit = defineEmits<{ select: [id: string] }>()
const dialog = ref<HTMLDialogElement>()
const query = ref('')
const selected = ref(0)
const matches = computed(() => props.items.filter(item =>
  [item.group, item.label, item.id].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())))
watch(query, () => { selected.value = 0 })
function open() {
  query.value = ''
  selected.value = 0
  dialog.value?.showModal()
  dialog.value?.querySelector('input')?.focus()
}
defineExpose({ open })
useEventListener('keydown', event => {
  const chord = 'Ctrl+' + (event.shiftKey ? 'Shift+' : '') + event.code.replace(/^Key/, '')
  if (!event.isComposing && !event.altKey && (event.ctrlKey || event.metaKey) && (chord === 'Ctrl+K' || chord === props.shortcut)) {
    event.preventDefault()
    if (!document.querySelector('dialog[open]')) open()
  }
})
function move(n: number) {
  const count = matches.value.length
  if (!count) return
  selected.value = (selected.value + count + n) % count
  nextTick(() => dialog.value?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }))
}
function confirm(event: KeyboardEvent) {
  if (event.isComposing) return
  // Closing restores the old focus. Do not activate that button with the same Enter.
  event.preventDefault()
  choose(selected.value)
}
function choose(index: number) {
  const item = matches.value[index]
  if (!item) return
  dialog.value?.close()
  emit('select', item.id)
}
</script>
<template>
  <dialog ref="dialog" :aria-label="tr('命令面板','Command palette')" @click.self="dialog?.close()">
    <label><Search/><input v-model="query" autofocus role="combobox" aria-controls="commands" aria-expanded="true"
      :aria-activedescendant="matches.length ? 'cmd-' + selected : undefined" :aria-label="tr('搜索命令','Search commands')"
      :placeholder="tr('搜索页面或操作…','Search pages and actions…')" @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)" @keydown.enter="confirm"><kbd>Esc</kbd></label>
    <div id="commands" role="listbox">
      <button v-for="(item,i) in matches" :id="'cmd-' + i" :key="item.id" role="option" tabindex="-1"
        :aria-selected="i === selected" @click="choose(i)"><small>{{ item.group }}</small>{{ item.label }}<CornerDownLeft v-if="i === selected"/></button>
      <p v-if="!matches.length">{{ t('没有可显示的记录') }}</p>
    </div>
  </dialog>
</template>
<style scoped>
dialog { inset:12vh 0 auto; margin:auto; width:min(540px,90vw); padding:0; border-radius:calc(var(--radius) + 9px); background:color-mix(in srgb,var(--surface) 95%,transparent); -webkit-backdrop-filter:blur(34px) saturate(1.7); backdrop-filter:blur(34px) saturate(1.7); overflow:hidden }
dialog::backdrop { background:#00000026 }
label { padding:15px 18px; display:flex; align-items:center; gap:12px; border-bottom:1px solid var(--divider) }
label svg { width:21px; height:21px; color:var(--muted) }
label input { flex:1; background:transparent!important; border:0!important; box-shadow:none!important; font-size:19px!important }
kbd { color:var(--muted) }
div { max-height:55vh; overflow:auto; padding:8px }
button { width:100%; justify-content:flex-start; padding:7px 11px; color:var(--ink); border-radius:min(var(--radius),10px) }
button[aria-selected=true], button[aria-selected=true]:hover:enabled { background:var(--primary); color:white }
button svg { margin-left:auto }
small { color:var(--muted); min-width:64px; text-align:left; font-size:12px }
[aria-selected=true] small { color:inherit }
p { text-align:center; padding:18px; color:var(--muted) }
</style>
