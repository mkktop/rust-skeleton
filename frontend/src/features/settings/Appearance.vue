<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue'
import { SlidersHorizontal, X, Check } from '@lucide/vue'
import { presets, palette } from '../../app/branding'
import UiShortcut from '../../shared/ui/UiShortcut.vue'
import { appearance, shortcut } from '../../app/display'
import { tr, t } from '../../shared/i18n'
const DisplayOptions = defineAsyncComponent(() => import('../../shared/ui/DisplayOptions.vue'))
const active = ref(false)

const dialog = ref<HTMLDialogElement>()
</script>
<template>
  <button class="outline" @click="active = true; dialog?.showModal()"><SlidersHorizontal/>{{ tr('配色与布局','Colors and layout') }}</button>
  <dialog ref="dialog" @close="active = false" :aria-label="t('外观')">
    <div class="panel-heading">
      <h2>{{ tr('配色与布局','Colors and layout') }}</h2>
      <button class="icon-button" :aria-label="t('关闭')" @click="dialog?.close()"><X/></button>
    </div>
    <div v-if="active" class="body">
      <h3>{{ tr('主题配色','Accent color') }}</h3>
      <div class="colors">
        <button v-for="(colors,key) of presets" :key="key" class="icon-button" :style="{ background: colors[0] }"
          :aria-label="String(key)" :aria-pressed="appearance.accent === key" @click="appearance.accent = key">
          <Check v-if="appearance.accent === key"/>
        </button>
        <label>{{ tr('自定义配色','Custom color') }}
          <input type="color" :value="appearance.accent.startsWith('#') ? appearance.accent : palette(appearance.accent)[0]"
            @input="appearance.accent = ($event.target as HTMLInputElement).value">
        </label>
      </div>
      <h3>{{ tr('布局','Layout') }}</h3>
      <DisplayOptions v-model:layout="appearance.layout" v-model:density="appearance.density" v-model:radius="appearance.radius"/>
      <h3>{{ tr('命令面板快捷键','Palette shortcut') }}</h3>
      <div class="colors"><UiShortcut v-model="shortcut"/>
        <button v-if="shortcut !== 'Ctrl+K'" @click="shortcut = 'Ctrl+K'">{{ tr('重置','Reset') }}</button>
      </div>
      <p>{{ tr('使用 Ctrl + K 切换页面。布局和配色仅保存在当前设备。','Use Ctrl + K to switch pages. Layout and colors stay on this device.') }}</p>
    </div>
  </dialog>
</template>
<style scoped>
dialog { height:calc(100% - 20px); max-height:none; margin:10px 10px 10px auto; padding:0; width:min(350px,calc(100vw - 20px)); border-radius:calc(var(--radius) + 7px); background:var(--background) }
@media (prefers-reduced-motion:no-preference) { dialog[open] { animation-name:slide } }
@keyframes slide { from { opacity:0; transform:translateX(24px) } }
.panel-heading { padding-right:12px }
.body { padding:0 var(--inset) var(--inset); display:grid; gap:10px }
h3 { margin:12px 0 0; font-size:12px; font-weight:600; color:var(--muted) }
.colors,label { display:flex; align-items:center; gap:10px; flex-wrap:wrap }
.colors .icon-button { width:26px; height:26px; color:white; border-radius:50% }
.colors .icon-button[aria-pressed=true] { box-shadow:0 0 0 2px var(--background),0 0 0 4px var(--accent) }
.colors .icon-button svg { width:14px; height:14px; stroke-width:2.6 }
label,p { font-size:12px; color:var(--muted) }
p { margin-top:8px }
input { padding:0; border:0; background:none; width:30px; cursor:pointer }
</style>
