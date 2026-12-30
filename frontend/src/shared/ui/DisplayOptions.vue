<script setup lang="ts">
import { computed } from 'vue'
import { PanelLeft, PanelTop, Square } from '@lucide/vue'
import { tr } from '../i18n'
const layout = defineModel<string>('layout', { required: true })
const density = defineModel<string>('density', { required: true })
const radius = defineModel<number>('radius', { required: true })
const layouts = computed(() => [
  ['sidebar',tr('侧边栏','Sidebar'), PanelLeft], ['top',tr('顶部导航','Top'), PanelTop], ['single',tr('单页','Single'), Square],
] as const)
</script>
<template>
  <div class="display-options">
    <div class="segmented" role="group" :aria-label="tr('导航布局','Navigation')">
      <button type="button" v-for="[key,name,icon] of layouts" :key="key" :aria-pressed="layout === key" @click="layout = key">
        <component :is="icon"/>{{ name }}
      </button>
    </div>
    <div class="segmented" role="group" :aria-label="tr('间距','Density')">
      <button type="button" v-for="[key,name] of [['compact',tr('紧凑','Compact')],['normal',tr('标准','Normal')],['spacious',tr('宽松','Spacious')]]"
        :key="key" :aria-pressed="density === key" @click="density = key">{{ name }}</button>
    </div>
    <label>{{ tr('圆角','Radius') }} <input type="range" v-model.number="radius" min="0" max="24">{{ radius }} px</label>
  </div>
</template>
<style scoped>
.display-options { display:grid; gap:10px; min-width:0 }
label { display:flex; gap:9px; align-items:center; font-size:13px; white-space:nowrap }
button { padding-inline:6px; font-size:12px }
input { flex:1; min-width:40px }
</style>
