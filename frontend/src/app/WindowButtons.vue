<script setup lang="ts">
import { Minus, Square, X } from '@lucide/vue'
import { invoke } from '@tauri-apps/api/core'
import { onMounted, ref } from 'vue'
import { tr } from '../shared/i18n'
import { toast } from '../shared/ui/toast'

const ready = ref(false)
async function control(action: string) {
  try { await invoke('window_control', { action }); ready.value = true }
  catch { toast(tr('窗口操作失败','Window action failed'), true) }
}
onMounted(() => control('custom'))
defineExpose({ control })
</script>
<template>
  <div v-if="ready" class="caption-buttons">
    <button :aria-label="tr('最小化','Minimize')" @click="control('minimize')"><Minus/></button>
    <button :aria-label="tr('最大化或还原','Maximize or restore')" @click="control('maximize')"><Square/></button>
    <button :aria-label="tr('关闭窗口','Close window')" @click="control('close')"><X/></button>
  </div>
</template>
<style scoped>
div { display:flex; align-self:stretch; margin-right:calc(-1 * var(--pad)) }
button { border-radius:0; color:var(--ink); width:clamp(30px,5vw,46px); padding:0 }
button:last-child:hover { color:white; background:#c42b1c }
</style>
