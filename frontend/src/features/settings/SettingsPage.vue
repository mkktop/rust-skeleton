<script setup lang="ts">
import { ref } from 'vue'
import { preview } from '../../shared/desktop'
import { defaults, type Preferences, type SettingsInfo } from './api'

defineProps<{ info: SettingsInfo; busy: boolean }>()
const emit = defineEmits<{ update: [patch: Partial<Preferences>] }>()
const themes = [
  { id: 'system', label: '跟随系统' },
  { id: 'light', label: '浅色' },
  { id: 'dark', label: '深色' },
] as const

const feedback = ref('')
async function copyPath(path: string) {
  try {
    await navigator.clipboard.writeText(path)
    feedback.value = '路径已复制'
  } catch {
    feedback.value = '无法访问剪贴板，请选中路径手动复制。'
  }
}
</script>

<template>
  <section class="heading">
    <h1>设置</h1>
    <button class="reset" :disabled="busy" @click="emit('update', defaults)">恢复默认设置</button>
  </section>
  <slot />
  <section class="card">
    <h2>外观</h2>
    <div class="options" role="group" aria-label="主题">
      <button v-for="item in themes" :key="item.id" :disabled="busy"
        :aria-pressed="info.preferences.theme === item.id"
        @click="emit('update', { theme: item.id })">
        <span class="swatch" :class="'swatch-' + item.id" aria-hidden="true">
          <span></span><span></span>
        </span>
        {{ item.label }}
      </button>
    </div>
    <div class="row">
      <span>收起侧边栏</span>
      <button role="switch" aria-label="收起侧边栏" :aria-checked="info.preferences.collapsed"
        :disabled="busy" @click="emit('update', { collapsed: !info.preferences.collapsed })"></button>
    </div>
  </section>
  <section class="card">
    <h2>本地数据</h2>
    <p v-if="preview">浏览器预览仅保存本地偏好。使用桌面版可查看配置和日志位置。</p>
    <template v-else>
      <div v-for="entry in [{ name: '配置文件', path: info.configPath }, { name: '日志目录', path: info.logDir }]"
        :key="entry.name" class="row">
        <div>
          {{ entry.name }}
          <code>{{ entry.path ?? '日志服务未能启动' }}</code>
        </div>
        <button v-if="entry.path" :aria-label="'复制' + entry.name + '路径'" @click="copyPath(entry.path)">
          <svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>
        </button>
      </div>
      <p role="status">{{ feedback || '设置自动保存。日志按天轮换，最多保留 7 个文件。' }}</p>
    </template>
  </section>
</template>

<style scoped>
.card { border: 1px solid var(--line); border-radius: 15px; background: var(--surface); padding: 18px 22px; }
h2 { font-size: 16px; margin: 0 0 14px; }
.reset { color: var(--accent); }
.options { display: flex; gap: 14px; margin-bottom: 18px; }
.options button { flex: 1; padding: 5px 5px 8px; flex-direction: column; border: 1px solid var(--line); }
.options button[aria-pressed=true] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); color: var(--accent); background: var(--hover); }
.swatch { width: 100%; height: 70px; border-radius: 5px; display: flex; overflow: hidden; }
.swatch span { flex: 1; background: #eff1f8; position: relative; }
.swatch span::before { content: ""; position: absolute; inset: 0 74% 0 0; background: #fcfcff; }
.swatch span::after { content: ""; position: absolute; inset: 22% 12% auto 36%; height: 6px; background: #8987ec; border-radius: 3px; box-shadow: 0 14px #959cb94d, 0 28px #959cb94d; }
.swatch-light span + span, .swatch-dark span + span { display: none; }
.swatch-dark span, .swatch-system span + span { background: #252938; }
.swatch-dark span::before, .swatch-system span + span::before { background: #191d28; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.row + .row, .options + .row { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
[role=switch] { padding: 3px; width: 40px; border-radius: 20px; background: #9199ad; }
[role=switch][aria-checked=true] { background: #5754d9; justify-content: flex-end; }
[role=switch]::after { content: ""; width: 17px; height: 17px; border-radius: 50%; background: white; }
code, p { font-size: 13px; color: var(--muted); }
code { display: block; overflow-wrap: anywhere; margin-top: 3px; }
p { margin: 16px 0 0; }
</style>
