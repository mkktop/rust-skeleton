<script setup lang="ts">
defineProps<{ text: string; label: string }>()
</script>
<template>
  <pre tabindex="0" :aria-label="label"><code v-for="(line,i) in text.split('\n')" :key="i">{{ line || ' ' }}</code></pre>
</template>
<style scoped>
pre { background:var(--background); margin:0; border:1px solid var(--divider); border-radius:var(--radius); padding:12px; font:13px/1.8 Consolas,monospace; max-height:260px; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; counter-reset:line }
code { display:block; padding-left:3ch; text-indent:-3ch }
code::before { content:counter(line); counter-increment:line; text-indent:0; display:inline-block; width:3ch; color:var(--muted); user-select:none }
</style>
