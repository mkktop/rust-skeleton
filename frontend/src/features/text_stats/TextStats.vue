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
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="metric.icon" /></svg>
        {{ metric.name }}
      </dt>
      <dd>{{ metric.value === undefined ? '—' : format.format(metric.value) }}</dd>
      <svg class="ripple" viewBox="0 0 120 80" aria-hidden="true">
        <path v-for="i in 10" :key="i" :transform="'translate(0 ' + i * 4 + ')'"
          d="M0 66 C51 76 41 8 75 18 S109 7 121 -4" />
      </svg>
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
.metric {
  --tone: #6359da;
  position: relative;
  isolation: isolate;
  border: 1px solid color-mix(in srgb, var(--tone) 14%, var(--surface));
  border-radius: var(--radius);
  overflow: hidden;
  background: linear-gradient(115deg, color-mix(in srgb, var(--tone) 5%, var(--surface)), color-mix(in srgb, var(--tone) 12%, var(--surface)));
  padding: 18px var(--inset) 16px;
}
.metric:nth-child(2) { --tone: #08987d; }
.metric:nth-child(3) { --tone: #dc881a; }
.dark .metric { --tone: #9b94ff; }
.dark .metric:nth-child(2) { --tone: #3fcda9; }
.dark .metric:nth-child(3) { --tone: #ffb658; }
dt, label, .tools, footer, footer span { display: flex; align-items: center; }
dt { color: color-mix(in srgb, var(--tone) 42%, var(--ink)); font-size: 13px; font-weight: 500; gap: 8px; }
dt svg { color: color-mix(in srgb, var(--tone) 88%, var(--ink)); }
dd { font-size: clamp(26px, 3.6vw, 36px); font-weight: 650; font-variant-numeric: tabular-nums; margin-top: 8px; line-height: 1.2; letter-spacing: -.7px; }
.ripple { position: absolute; z-index: -1; right: -4px; bottom: -2px; width: 51%; height: auto; stroke: var(--tone); stroke-width: 1.1; opacity: .24; }
.metric:nth-child(2) .ripple { transform: scaleY(.78); transform-origin: bottom; }
.metric:nth-child(3) .ripple { transform: rotate(-10deg) translate(5%, 10%); }
.editor { display: flex; flex-direction: column; flex: 1; container-type: inline-size; }
.editor:has(textarea:focus) { border-color: color-mix(in srgb, var(--accent) 70%, var(--line)); box-shadow: 0 0 0 3px var(--hover); }
.panel-heading { border-bottom: 1px solid var(--divider); padding-block: 12px; }
label { font-weight: 600; font-size: 15px; gap: 9px; }
label svg { color: var(--accent); }
.tools { gap: 6px; }
textarea {
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  padding: 18px var(--inset);
  flex: 1;
  width: 100%;
  min-height: 120px;
  font-size: 16px;
  line-height: 1.95;
}
textarea::placeholder { color: var(--muted); }
footer { margin: 0 var(--inset); border-top: 1px solid var(--divider); padding: 14px 0; gap: 14px; flex-wrap: wrap; }
footer span { gap: 6px; font-size: 12px; color: var(--muted); }
footer svg { width: 14px; height: 14px; color: var(--success); }
.hint { border-left: 1px solid var(--line); padding-left: 14px; }
.usage { margin-left: auto; font-variant-numeric: tabular-nums; gap: 9px; }
progress { width: 70px; height: 5px; appearance: none; }
progress::-webkit-progress-bar { background: var(--line); border-radius: 6px; }
progress::-webkit-progress-value { background: var(--accent); border-radius: 6px; min-width: 2px; }
@container (max-width: 530px) { .hint { display: none; } }
@media (max-width: 860px), (max-height: 590px) {
  .metric { padding: 12px; }
  dt { font-size: 12px; gap: 5px; }
  dt svg { width: 16px; height: 16px; }
  dd { font-size: clamp(19px, 3.5vw, 26px); margin-top: 5px; }
  textarea, .panel-heading, footer { padding-block: 9px; }
}
</style>
