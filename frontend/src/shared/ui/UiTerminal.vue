<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { useVirtualList } from '@vueuse/core'
import { tr } from '../i18n'
const props = defineProps<{ text: string; label: string; hint?: string }>()
const lines = computed(() => props.text.split('\n'))
const follow = ref(true)
const { list, containerProps, wrapperProps, scrollTo } = useVirtualList(lines, { itemHeight:22, overscan:6 })
watch([lines, follow], async () => {
  if (follow.value) { await nextTick(); scrollTo(lines.value.length - 1) }
})
</script>
<template>
  <div class="terminal">
    <div class="bar"><span>{{ label }}</span>
      <label><input v-model="follow" type="checkbox">{{ tr('跟随输出','Follow output') }}</label><slot/></div>
    <div class="screen">
      <p v-if="!text && hint">{{ hint }}</p>
      <div v-bind="containerProps" class="output" tabindex="0" :aria-label="label">
        <div v-bind="wrapperProps"><div v-for="row in list" :key="row.index">{{ row.data || ' ' }}</div></div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.terminal { color-scheme:dark; min-width:0; overflow:hidden; background:#141b2b; color:#d4e4ff; border:1px solid #2a3550; border-radius:min(var(--radius),12px) }
.bar { display:flex; align-items:center; gap:12px; min-height:38px; padding:3px 6px 3px 14px; background:#1b2438; border-bottom:1px solid #2a3550 }
.bar :is(span,label), .terminal p { color:#a3b7d9; font-size:12px }
.bar span { margin-right:auto }
label { display:flex; align-items:center; gap:6px; white-space:nowrap }
.bar :slotted(button) { color:#c3d3ee; padding:4px 9px; font-size:12px }
.bar :slotted(button:hover:enabled) { color:white; background:#ffffff14 }
.screen { position:relative }
.screen p { position:absolute; inset:0; display:grid; place-items:center; margin:0; padding:12px; text-align:center; pointer-events:none }
.output { height:clamp(154px,40vh,420px); padding:10px 14px; white-space:pre; font:13px/22px "Cascadia Mono",Consolas,monospace; scrollbar-color:#40506f transparent; scrollbar-width:thin }
.output:focus-visible { outline-offset:-3px }
</style>
