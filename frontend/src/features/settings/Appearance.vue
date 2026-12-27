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
      <DisplayOptions v-model:layout="appearance.layout" v-model:density="appearance.density" v-model:radius="appearance.radius"/>
      <div class="colors">{{ tr('命令面板快捷键','Palette shortcut') }}<UiShortcut v-model="shortcut"/>
        <button v-if="shortcut !== 'Ctrl+K'" @click="shortcut = 'Ctrl+K'">{{ tr('重置','Reset') }}</button>
      </div>
      <p>{{ tr('使用 Ctrl + K 切换页面。布局和配色仅保存在当前设备。','Use Ctrl + K to switch pages. Layout and colors stay on this device.') }}</p>
    </div>
  </dialog>
</template>
<style scoped>
dialog { height:100%; max-height:none; margin:0 0 0 auto; padding:0; width:min(385px,95vw); border:0; background:var(--surface); color:var(--ink); box-shadow:0 0 40px #10173024 }
dialog::backdrop { background:#10183050 }
.body { padding:var(--inset); display:grid; gap:24px }
.colors,label { display:flex; align-items:center; gap:10px; flex-wrap:wrap }
.colors button { color:white; border-radius:50% }
label,p { font-size:13px; color:var(--muted) }
input { padding:0; border:0; background:none; width:32px; cursor:pointer }
</style>
