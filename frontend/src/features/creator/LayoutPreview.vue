<script setup lang="ts">
import type display from '../../../display.json'
defineProps<{ options: typeof display; logo: string; name: string; title: string; color: string; dark: boolean }>()
</script>
<template>
  <div class="scene" :class="['mode-' + options.layout, {night:dark}]" :style="{ '--tint': color, '--curve': options.radius / 2 + 'px',
      '--space': options.density === 'compact' ? '6px' : options.density === 'normal' ? '10px' : '15px' }">
    <header><img :src="logo" width="16" height="16" alt="">{{ name }}<span v-if="options.titlebar === 'custom'">−　□　×</span></header>
    <aside v-if="options.layout !== 'single'"><i/><i/><i/></aside>
    <article>
      <strong>{{ title }}</strong>
      <div><b/><b/><b/></div>
      <section><i/><i/><i/></section>
    </article>
  </div>
</template>
<style scoped>
.scene { --paper:white; display:grid; grid-template-columns:26% 1fr; background:#eff2f9; color:#20283d; border:1px solid var(--line); border-radius:10px; overflow:hidden; min-width:0; font-size:12px; pointer-events:none }
.scene.night { --paper:#2a334b; background:#151b29; color:white }
.scene.mode-top,.scene.mode-single { grid-template-columns:1fr }
header { grid-column:1/-1; display:flex; gap:8px; align-items:center; padding:8px; background:var(--paper); overflow-wrap:anywhere }
header span { margin-left:auto; white-space:nowrap }
aside { background:#192033; padding:var(--space) }
.mode-top aside { display:flex; gap:10px }
i { display:block; height:5px; background:#8c99b857; margin-block:8px; border-radius:3px; width:85% }
aside i:first-child, b:first-child { background:var(--tint) }
article { padding:var(--space) }
section,b { padding:var(--space); background:var(--paper); border-radius:var(--curve) }
article div { display:flex; gap:var(--space); margin-block:var(--space) }
b { flex:1; height:32px }
section i:last-child { width:55% }
</style>
