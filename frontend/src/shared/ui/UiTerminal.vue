<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { useVirtualList } from '@vueuse/core'
import { tr } from '../i18n'
const props = defineProps<{ text: string; label: string }>()
const lines = computed(() => props.text.split('\n'))
const follow = ref(true)
const { list, containerProps, wrapperProps, scrollTo } = useVirtualList(lines, { itemHeight:22, overscan:6 })
watch([lines, follow], async () => {
  if (follow.value) { await nextTick(); scrollTo(lines.value.length - 1) }
})
</script>
<template>
  <div class="terminal">
    <div class="tools-row"><span>{{ label }}</span>
      <label><input v-model="follow" type="checkbox">{{ tr('跟随输出','Follow output') }}</label></div>
    <div v-bind="containerProps" class="output" tabindex="0" :aria-label="label">
      <div v-bind="wrapperProps"><div v-for="row in list" :key="row.index">{{ row.data || ' ' }}</div></div>
    </div>
  </div>
</template>
<style scoped>
.terminal { min-width:0; background:#141b2b; color:#d4e4ff; border-radius:var(--radius); padding:12px }
.terminal :is(span,label) { color:#a3b7d9; font-size:12px }
.output { margin-top:10px; height:154px; white-space:pre; font:13px/22px Consolas,monospace }
</style>
