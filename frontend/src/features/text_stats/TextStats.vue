<script setup lang="ts">
import { t, locale } from '../../shared/i18n'
import { computed, ref, watch } from 'vue'
import UiIcon from '../../shared/ui/UiIcon.vue'
import { copyText } from '../../shared/ui/toast'
import { errorMessage } from '../../shared/desktop'
import { analyzeText, type TextReport } from './api'

const example = computed(() => locale.value === 'en'
  ? 'Welcome to ' + document.title + '.\nType or paste text to see live statistics.\nAll processing stays on your device.'
  : '欢迎使用 ' + document.title + '。\n输入或粘贴一段文字，统计结果会实时更新。\n所有内容仅在本机处理。')
const text = ref(example.value)
watch(example, (next, old) => { if (text.value === old) text.value = next })
const previous = ref('')
const editor = ref<HTMLTextAreaElement>()
const report = ref<TextReport>()
const error = ref('')
const bytes = computed(() => new TextEncoder().encode(text.value).length)
const format = computed(() => new Intl.NumberFormat(locale.value))
const metrics = computed(() => [
  { name: t('字符数'), value: report.value?.charCount, icon: 'M3 19 9 5l6 14M5 14h8m3-5h5m-2.5 0v10M16 19h5' },
  { name: t('行数'), value: report.value?.lineCount, icon: 'M4 6h16M4 12h16M4 18h10' },
  { name: t('UTF-8 字节数'), value: bytes.value, icon: 'M8 4v16m8-16v16M4 8h16M4 16h16' },
])

watch(text, (value, _, onCleanup) => {
  error.value = ''
  if (bytes.value > 1024 * 1024) {
    report.value = undefined
    error.value = t('文本超过 1 MiB，请缩短后重试。')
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
  <dl aria-live="polite">
    <div v-for="metric in metrics" :key="metric.name" class="metric">
      <dt>
        <svg class="tile" viewBox="0 0 24 24" aria-hidden="true"><path :d="metric.icon" /></svg>
        {{ metric.name }}
      </dt>
      <dd>{{ metric.value === undefined ? '—' : format.format(metric.value) }}</dd>
    </div>
  </dl>
  <section class="editor panel">
    <div class="panel-heading">
      <label for="source"><UiIcon name="edit" />{{ t('输入文本') }}</label>
      <div class="tools">
        <template v-if="!text">
          <button v-if="previous" @click="replaceText(previous)"><UiIcon name="undo" />{{ t('撤销清空') }}</button>
          <button class="outline" @click="replaceText(example)">{{ t('载入示例') }}</button>
        </template>
        <template v-else>
          <button @click="previous = text; replaceText('')"><UiIcon name="trash" />{{ t('清空') }}</button>
          <button class="primary" @click="copyText(text, t('文本已复制'))"><UiIcon name="copy" />{{ t('复制文本') }}</button>
        </template>
      </div>
    </div>
    <textarea id="source" ref="editor" v-model="text" spellcheck="false" @input="previous = ''"
      :placeholder="t('在这里输入或粘贴文字…')" aria-describedby="note"></textarea>
    <footer id="note">
      <span v-if="error" role="alert">{{ error }}</span>
      <template v-else>
        <span><UiIcon name="lock" />{{ t('仅在本机处理') }}</span>
        <span class="hint">{{ t('字符数包含空格和换行符') }}</span>
        <span class="usage">
          <progress :aria-label="t('文本容量')" :value="bytes" :max="1048576"></progress>
          {{ bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KiB' }} / 1 MiB
        </span>
      </template>
    </footer>
  </section>
</template>

<style scoped>
dl, dd { margin: 0; }
dl { display: grid; gap: var(--gap); grid-template-columns: repeat(3, minmax(0, 1fr)); }
.metric { --tone: var(--blue); border: 1px solid var(--edge); border-radius: var(--radius); overflow: hidden; background: var(--surface); box-shadow: var(--shadow); padding: 14px var(--inset); }
.metric:nth-child(2) { --tone: var(--green); }
.metric:nth-child(3) { --tone: var(--orange); }
dt, label, .tools, footer, footer span { display: flex; align-items: center; }
dt { color: var(--muted); font-weight: 550; gap: 9px; }
dd { font-size: clamp(26px, 3.4vw, 34px); font-weight: 700; font-variant-numeric: tabular-nums; margin-top: 7px; line-height: 1.2; letter-spacing: -.02em; }
.editor { display: flex; flex-direction: column; flex: 1; container-type: inline-size; }
.editor:has(textarea:focus-visible) { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
.panel-heading { padding-block: 11px; }
label { font-weight: 600; font-size: 14px; gap: 9px; }
label svg { color: var(--accent); }
.tools { gap: 6px; }
textarea {
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  padding: 4px var(--inset) 16px;
  flex: 1;
  width: 100%;
  min-height: 120px;
  font-size: 15px;
  line-height: 1.8;
  caret-color: var(--accent);
}
textarea::placeholder { color: var(--muted); }
footer { margin: 0 var(--inset); border-top: 1px solid var(--divider); padding: 11px 0; gap: 14px; flex-wrap: wrap; }
footer span { gap: 6px; font-size: 12px; color: var(--muted); }
footer svg { width: 14px; height: 14px; color: var(--success); }
.usage { margin-left: auto; font-variant-numeric: tabular-nums; gap: 9px; }
progress { width: 70px; height: 5px; }
progress::-webkit-progress-value { min-width: 2px; }
@container (max-width: 530px) { .hint { display: none; } }
@media (max-width: 860px), (max-height: 590px) {
  .metric { padding: 12px; }
  dt { font-size: 12px; gap: 5px; }
  dt svg.tile { width: 20px; height: 20px; padding: 4px; }
  dd { font-size: clamp(19px, 3.5vw, 26px); margin-top: 5px; }
  textarea, .panel-heading, footer { padding-block: 9px; }
}
</style>
