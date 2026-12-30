<script setup lang="ts">
import { useRouter } from 'vue-router'
import { ChevronRight } from '@lucide/vue'
import { entries } from './navigation'
import { tr } from '../shared/i18n'
const router = useRouter()
</script>
<template>
  <section class="group">
    <div class="group-title"><h2>{{ tr('快速访问','Quick access') }}</h2></div>
    <div class="shortcuts">
      <button v-for="item in entries.filter(e => e.id !== 'home')" :key="item.id" class="panel"
        :aria-label="tr('打开','Open ') + item.label" @click="router.push('/' + item.id)">
        <component v-if="typeof item.icon !== 'string'" :is="item.icon" class="tile"/>
        <svg v-else class="tile" viewBox="0 0 24 24"><path :d="item.icon"/></svg>
        {{ item.label }}<ChevronRight/>
      </button>
    </div>
  </section>
</template>
<style scoped>
.shortcuts { display:grid; grid-template-columns:repeat(auto-fill,minmax(172px,1fr)); gap:10px }
.shortcuts button { justify-content:flex-start; gap:10px; padding:11px 12px; border-color:var(--edge); border-radius:var(--radius); color:var(--ink) }
.shortcuts button:hover:enabled { background:color-mix(in srgb,var(--surface) 94%,var(--ink)) }
.shortcuts svg:last-child { margin-left:auto; color:var(--muted); width:14px }
</style>
