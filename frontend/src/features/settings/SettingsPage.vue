<script setup lang="ts">
import Appearance from './Appearance.vue'
import { appearance, shortcut, defaults as initialDisplay } from '../../app/display'
import { tr, t } from '../../shared/i18n'
import { computed, ref } from 'vue'
import UiIcon from '../../shared/ui/UiIcon.vue'
import ConfirmDialog from '../../shared/ui/ConfirmDialog.vue'
import UiSwitch from '../../shared/ui/UiSwitch.vue'
import { copyText } from '../../shared/ui/toast'
import { preview } from '../../shared/desktop'
import { defaults, type Preferences, type SettingsInfo } from './api'

const props = defineProps<{ info: SettingsInfo; busy: boolean }>()
const emit = defineEmits<{ update: [patch: Partial<Preferences>] }>()
const section = defineModel<'general' | 'data' | 'support'>('section', { required: true })
const persistent = __SETTINGS__
const logging = __LOGGING__
const support = __UPDATER__ || __DIAGNOSTICS__
const sections = computed(() => [
  { id: 'general', label: t('常规'), icon: 'panel' },
  { id: 'data', label: t('数据与服务'), icon: 'database' },
  ...(support && !preview ? [{ id: 'support', label: t('更新与诊断'), icon: 'pulse' }] as const : []),
] as const)
const themes = computed(() => [
  { id: 'system', label: t('跟随系统') },
  { id: 'light', label: t('浅色') },
  { id: 'dark', label: t('深色') },
] as const)

function changeLocale(event: Event) {
  const select = event.target as HTMLSelectElement
  const value = select.value
  // Show the saved language until the new one is stored. A failed save must not leave a wrong choice.
  select.value = props.info.preferences.locale
  if (value === 'en' || value === 'zh-CN') emit('update', { locale: value })
}

const reset = ref<InstanceType<typeof ConfirmDialog>>()
</script>

<template>
  <div class="segmented sections" role="group" :aria-label="t('设置分类')">
    <button v-for="tab in sections" :key="tab.id" :aria-pressed="tab.id === section"
      @click="section = tab.id"><UiIcon :name="tab.icon" />{{ tab.label }}</button>
  </div>
  <section v-if="section === 'general'" class="group">
    <div class="group-title">
      <h2>{{ t('外观') }}</h2>
      <button :disabled="busy" @click="reset?.open()">{{ t('恢复默认设置') }}</button>
    </div>
    <ConfirmDialog ref="reset" :title="t('恢复默认设置？')" :confirm="t('确认恢复')" @confirm="appearance = { ...initialDisplay }; shortcut = 'Ctrl+K'; emit('update', defaults)" >
      {{ t('外观和应用内偏好将恢复到初始状态。系统登录启动项、文件和任务记录会保留。') }}
    </ConfirmDialog>
    <div class="panel rows">
      <div class="options" role="group" :aria-label="t('主题')">
        <button v-for="item in themes" :key="item.id" :disabled="busy"
          :aria-pressed="info.preferences.theme === item.id"
          @click="emit('update', { theme: item.id })">
          <span class="swatch" :class="'swatch-' + item.id" aria-hidden="true">
            <span></span><span></span>
          </span>
          {{ item.label }}
        </button>
      </div>
      <div class="row">{{ tr('界面样式','Interface style') }}<Appearance/></div>
      <label class="row">
        <span>{{ t('界面语言') }}</span>
        <select :value="info.preferences.locale" :disabled="busy" @change="changeLocale">
          <option value="zh-CN">简体中文</option>
          <option value="en">English</option>
        </select>
      </label>
      <div v-if="appearance.layout === 'sidebar'" class="row">
        <span>{{ t('收起侧边栏') }}</span>
        <UiSwitch :label="t('收起侧边栏')" :model-value="info.preferences.collapsed"
          :disabled="busy" @update:model-value="emit('update', { collapsed: $event })" />
      </div>
    </div>
  </section>
  <slot v-if="section === 'general'" name="general" />
  <div v-show="section === 'support'" class="support">
    <slot name="support" />
  </div>
  <slot v-if="section === 'data'" name="data" />
  <section v-if="section === 'data'" class="group">
    <div class="group-title"><h2>{{ t('本地数据') }}</h2></div>
    <p v-if="preview && persistent">{{ t('浏览器预览仅保存本地偏好。使用桌面版可查看配置和日志位置。') }}</p>
    <template v-else>
      <div v-if="persistent || logging" class="panel rows">
        <div v-for="entry in [...(persistent ? [{ name: t('配置文件'), path: info.configPath }] : []), ...(logging ? [{ name: t('日志目录'), path: info.logDir }] : [])]"
          :key="entry.name" class="row path">
          <div>
            {{ entry.name }}
            <code>{{ entry.path ?? t('日志服务未能启动') }}</code>
          </div>
          <button v-if="entry.path" class="icon-button" :aria-label="t('复制{n}路径', entry.name)" :title="t('复制{n}路径', entry.name)" @click="copyText(entry.path, t('路径已复制'))">
            <UiIcon name="copy" />
          </button>
        </div>
      </div>
      <p v-if="!persistent">{{ tr('偏好仅在本次运行中生效。','Preferences last for this session only.') }}</p>
      <p v-if="persistent && logging" role="status">{{ t('设置自动保存。日志按天轮换，最多保留 7 个文件。') }}</p>
    </template>
  </section>
</template>

<style scoped>
.sections { align-self: center; margin-bottom: 4px; }
.sections button { padding: 5px 18px; }
.sections svg { color: var(--muted); }
.sections [aria-pressed=true] svg { color: var(--accent); }
.support { display: flex; flex-direction: column; gap: var(--gap); }
.options { display: flex; justify-content: center; gap: clamp(14px, 4vw, 34px); padding: 18px 0 14px; }
.options button { flex: 0 1 132px; padding: 0; min-width: 0; flex-direction: column; gap: 9px; color: var(--ink); border-radius: var(--control); }
.options button:hover:enabled { background: transparent; }
.options button[aria-pressed=true] { font-weight: 600; }
.options [aria-pressed=true] .swatch { outline: 3px solid var(--primary); outline-offset: 2px; }
.path { flex-wrap: nowrap; }
.swatch { width: 100%; height: 78px; border-radius: 9px; display: flex; overflow: hidden; box-shadow: 0 0 0 1px var(--edge), 0 2px 8px #0000001c; }
.swatch span { --window: #fff; --rail: #ececf0; --text: #1d1d1f2e; flex: 1; background: linear-gradient(150deg, #a9cdf5, #d9d3f7); position: relative; }
.swatch span::before {
  content: ""; position: absolute; inset: 20% 0 0 16%; border-radius: 6px 0 0;
  background: linear-gradient(90deg, var(--rail) 32%, var(--window) 0); box-shadow: 0 2px 8px #0000002b;
}
.swatch span::after {
  content: ""; position: absolute; inset: 34% 8% 14% 21%;
  background: linear-gradient(var(--brand-primary) 0 0) 0 0 / 22% 6px no-repeat,
    linear-gradient(var(--text) 0 0) 0 13px / 18% 4px no-repeat, linear-gradient(var(--text) 0 0) 0 23px / 20% 4px no-repeat,
    linear-gradient(var(--text) 0 0) 64% 1px / 46% 4px no-repeat, linear-gradient(var(--text) 0 0) 100% 13px / 64% 4px no-repeat,
    linear-gradient(var(--text) 0 0) 82% 23px / 56% 4px no-repeat;
}
.swatch-light span + span, .swatch-dark span + span { display: none; }
.swatch-dark span, .swatch-system span + span { --window: #1c1c1e; --rail: #323236; --text: #f5f5f740; background: linear-gradient(150deg, #28456e, #463a70); }
@media (max-width: 650px) {
  .sections { align-self: stretch; }
  .sections button { font-size: 12px; padding: 4px 6px; }
  .sections svg { display: none; }
  .options { gap: 12px; padding-block: 13px; }
  .swatch { height: 58px; }
}
</style>
