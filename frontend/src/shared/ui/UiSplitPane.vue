<script setup lang="ts">
import { ref } from 'vue'
import { tr } from '../i18n'

const split = ref(50)
const pane = ref<HTMLElement>()
function resize(n: number) { split.value = Math.min(70,Math.max(30,Math.round(n))) }
function move(event: PointerEvent) {
  if (!(event.target as HTMLElement).hasPointerCapture(event.pointerId) || !pane.value) return
  const rect = pane.value.getBoundingClientRect()
  resize((event.clientX - rect.left) * 100 / rect.width)
}
</script>
<template>
  <div ref="pane" class="split" :style="{ '--ratio':split + '%' }">
    <div><slot name="first"/></div>
    <div tabindex="0" role="separator" aria-orientation="vertical" :aria-label="tr('调整面板宽度','Resize panels')"
      :aria-valuenow="split" aria-valuemin="30" aria-valuemax="70"
      @pointerdown="($event.target as HTMLElement).setPointerCapture($event.pointerId)" @pointermove="move"
      @dblclick="resize(50)" @keydown.left.prevent="resize(split - 5)" @keydown.right.prevent="resize(split + 5)"/>
    <div><slot name="second"/></div>
  </div>
</template>
<style scoped>
.split { display:grid; grid-template-columns:minmax(0,calc(var(--ratio) - 8px)) 16px minmax(0,1fr) }
.split > div { min-width:0 }
[role=separator] { touch-action:none; cursor:col-resize; background:linear-gradient(var(--line) 0 0) center/2px 100% no-repeat }
[role=separator]:is(:hover,:focus-visible) { background-image:linear-gradient(var(--accent) 0 0) }
@media(max-width:740px) { .split { grid-template-columns:100%; gap:14px } [role=separator] { display:none } }
</style>
