<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { errorMessage } from '../../shared/desktop'
import { analyzeText, type TextReport } from './api'

const example = '欢迎使用 Rust Skeleton。\n输入或粘贴一段文字，统计结果会实时更新。\n所有内容仅在本机处理。'
const text = ref(example)
const editor = ref<HTMLTextAreaElement>()
const report = ref<TextReport>()
const error = ref('')
const bytes = computed(() => new TextEncoder().encode(text.value).length)
const format = new Intl.NumberFormat('zh-CN')
const metrics = computed(() => [
  { name: '字符数', value: report.value?.charCount, icon: 'M3 19 9 5l6 14M5 14h8m3-5h5m-2.5 0v10M16 19h5' },
  { name: '行数', value: report.value?.lineCount, icon: 'M4 6h16M4 12h16M4 18h10' },
  { name: 'UTF-8 字节数', value: bytes.value, icon: 'M8 4v16m8-16v16M4 8h16M4 16h16' },
])

watch(text, (value, _, onCleanup) => {
  error.value = ''
  if (bytes.value > 1024 * 1024) {
    report.value = undefined
    error.value = '文本超过 1 MiB，请缩短后重试。'
    return
  }

  let active = true
  const timer = window.setTimeout(async () => {
    try {
      const result = await analyzeText(value)
      if (active) report.value = result
    } catch (cause) {
      if (active) {
        report.value = undefined
        error.value = errorMessage(cause)
      }
    }
  }, 100)
  onCleanup(() => {
    active = false
    window.clearTimeout(timer)
  })
}, { immediate: true })

function replaceText(next: string) {
  text.value = next
  editor.value?.focus()
}
</script>

<template>
  <section class="heading">
    <h1>文本统计</h1>
    <button v-if="!text" class="sample" @click="replaceText(example)">载入示例</button>
  </section>
  <dl aria-live="polite">
    <div v-for="metric in metrics" :key="metric.name" class="metric">
      <dt>
        <svg viewBox="0 0 24 24"><path :d="metric.icon" /></svg>
        {{ metric.name }}
      </dt>
      <dd>{{ metric.value === undefined ? '—' : format.format(metric.value) }}</dd>
    </div>
  </dl>
  <section class="editor">
    <div class="toolbar">
      <label for="source">输入文本</label>
      <button :disabled="!text" @click="replaceText('')">
        <svg viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>
        清空
      </button>
    </div>
    <textarea id="source" ref="editor" v-model="text" spellcheck="false"
      placeholder="在这里输入或粘贴文字…" aria-describedby="note"></textarea>
    <footer id="note">
      <span v-if="error" role="alert">{{ error }}</span>
      <template v-else>
        <span>字符数包含空格和换行符</span>
        <span>最多 1 MiB</span>
      </template>
    </footer>
  </section>
</template>

<style scoped>
dl, dd { margin: 0; }
.toolbar, footer, dt { display: flex; align-items: center; }
.toolbar, footer { justify-content: space-between; }
.sample { background: var(--hover); color: var(--accent); }
dl { display: grid; gap: 16px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.metric, .editor {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 15px;
  box-shadow: 0 3px 8px #22285105;
}
.metric { padding: 18px 22px 16px; }
dt { gap: 9px; color: var(--muted); }
dt svg {
  width: 30px;
  height: 30px;
  padding: 6px;
  border-radius: 9px;
  background: #ededff;
  color: #5552d3;
}
.metric:nth-child(2) svg { background: #dcf7f0; color: #13846c; }
.metric:nth-child(3) svg { background: #fff1de; color: #b96919; }
dd { font-size: 32px; font-weight: 600; font-variant-numeric: tabular-nums; margin-top: 6px; }
.editor { flex: 1; display: flex; flex-direction: column; }
.editor:focus-within { border-color: var(--accent); }
.toolbar { padding: 12px 13px 12px 22px; border-bottom: 1px solid var(--line); }
label { font-weight: 600; font-size: 15px; }
.toolbar svg { width: 16px; }
textarea {
  border: none;
  outline: none;
  resize: none;
  color: inherit;
  background: transparent;
  padding: 18px 22px;
  flex: 1;
  width: 100%;
  min-height: 130px;
  font: inherit;
  font-size: 16px;
  line-height: 1.95;
}
textarea::placeholder { color: var(--muted); }
footer { color: var(--muted); padding: 12px 22px 16px; font-size: 13px; }

@media (max-width: 820px), (max-height: 590px) {
  dl { gap: 8px; }
  dt { font-size: 12px; gap: 5px; }
  dt svg { width: 23px; height: 23px; padding: 4px; }
  dd { font-size: clamp(17px, 3.5vw, 23px); }
  .metric { padding: 12px; }
  .toolbar { padding: 7px 10px 7px 16px; }
  textarea, footer { padding: 10px 16px; }
}
</style>
