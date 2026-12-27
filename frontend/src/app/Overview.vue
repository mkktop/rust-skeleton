<script setup lang="ts">
import { useRouter } from 'vue-router'
import { ArrowUpRight } from '@lucide/vue'
import { entries } from './navigation'
import { tr } from '../shared/i18n'
const router = useRouter()
</script>
<template>
  <section class="panel tool">
    <h2>{{ tr('快速访问','Quick access') }}</h2>
    <div class="shortcuts">
      <button v-for="item in entries.filter(e => e.id !== 'home')" :key="item.id" class="outline"
        :aria-label="tr('打开','Open ') + item.label" @click="router.push('/' + item.id)">
        <component v-if="typeof item.icon !== 'string'" :is="item.icon"/>
        <svg v-else viewBox="0 0 24 24"><path :d="item.icon"/></svg>
        {{ item.label }}<ArrowUpRight/>
      </button>
    </div>
  </section>
</template>
<style scoped>
.shortcuts { display:grid; grid-template-columns:repeat(auto-fit,minmax(145px,1fr)); gap:10px }
.shortcuts button { justify-content:flex-start; padding:14px }
.shortcuts svg:first-child { color:var(--accent) }
.shortcuts svg:last-child { margin-left:auto; color:var(--muted) }
</style>
