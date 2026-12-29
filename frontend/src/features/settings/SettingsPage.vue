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
  <div class="sections" role="group" :aria-label="t('设置分类')">
    <button v-for="tab in sections" :key="tab.id" :aria-pressed="tab.id === section"
      @click="section = tab.id"><UiIcon :name="tab.icon" />{{ tab.label }}</button>
  </div>
  <section v-if="section === 'general'" class="panel card">
    <div class="row">
      <h2>{{ t('外观') }}</h2>
      <Appearance/>
      <button class="reset" :disabled="busy" @click="reset?.open()"><UiIcon name="undo" />{{ t('恢复默认设置') }}</button>
    </div>
    <ConfirmDialog ref="reset" :title="t('恢复默认设置？')" :confirm="t('确认恢复')" @confirm="appearance = { ...initialDisplay }; shortcut = 'Ctrl+K'; emit('update', defaults)" >
      {{ t('外观和应用内偏好将恢复到初始状态。系统登录启动项、文件和任务记录会保留。') }}
    </ConfirmDialog>
    <div class="options" role="group" :aria-label="t('主题')">
      <button v-for="item in themes" :key="item.id" :disabled="busy"
        :aria-pressed="info.preferences.theme === item.id"
        @click="emit('update', { theme: item.id })">
        <span class="swatch" :class="'swatch-' + item.id" aria-hidden="true">
          <span></span><span></span>
        </span>
        <span class="caption"><i aria-hidden="true"></i>{{ item.label }}</span>
      </button>
    </div>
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
  </section>
  <slot v-if="section === 'general'" name="general" />
  <div v-show="section === 'support'" class="support">
    <slot name="support" />
  </div>
  <slot v-if="section === 'data'" name="data" />
  <section v-if="section === 'data'" class="panel card">
    <h2>{{ t('本地数据') }}</h2>
    <p v-if="preview && persistent">{{ t('浏览器预览仅保存本地偏好。使用桌面版可查看配置和日志位置。') }}</p>
    <template v-else>
      <div v-for="entry in [...(persistent ? [{ name: t('配置文件'), path: info.configPath }] : []), ...(logging ? [{ name: t('日志目录'), path: info.logDir }] : [])]"
        :key="entry.name" class="row">
        <div>
          {{ entry.name }}
          <code>{{ entry.path ?? t('日志服务未能启动') }}</code>
        </div>
        <button v-if="entry.path" :aria-label="t('复制{n}路径', entry.name)" @click="copyText(entry.path, t('路径已复制'))">
          <UiIcon name="copy" />
        </button>
      </div>
      <p v-if="!persistent">{{ tr('偏好仅在本次运行中生效。','Preferences last for this session only.') }}</p>
      <p v-if="persistent && logging" role="status">{{ t('设置自动保存。日志按天轮换，最多保留 7 个文件。') }}</p>
    </template>
  </section>
</template>

<style scoped>
.sections { display: flex; border-bottom: 1px solid var(--line); gap: 22px; margin-bottom: 3px; }
.sections button { border: 0; border-radius: 0; padding: 0 3px 14px; font-size: 14px; white-space: nowrap; }
.sections button:hover:enabled { background: transparent; color: var(--accent); }
.sections button[aria-pressed=true] { color: var(--accent); font-weight: 600; box-shadow: 0 2px var(--accent); }
.support { display: flex; flex-direction: column; gap: var(--gap); }
.card { padding: 16px var(--inset); }
.reset { margin-right: -10px; font-size: 12px; }
.options { display: flex; gap: 16px; margin: 12px 0 18px; }
.options button { flex: 1; padding: 0; min-width: 0; flex-direction: column; gap: 10px; }
.options button:hover:enabled { background: transparent; }
.caption { display: flex; align-items: center; gap: 7px; }
.caption i { border: 1px solid var(--muted); border-radius: 50%; width: 13px; height: 13px; }
.options button[aria-pressed=true] { color: var(--accent); font-weight: 550; }
.options [aria-pressed=true] .caption i { border: 4px solid var(--primary); }
.options [aria-pressed=true] .swatch { outline: 2px solid var(--primary); outline-offset: 2px; }
.swatch { width: 100%; height: 72px; border-radius: 7px; display: flex; overflow: hidden; border: 1px solid var(--line); }
.swatch span { flex: 1; background: #eef1f6; position: relative; }
.swatch span::before {
  content: ""; position: absolute; inset: 0 74% 0 0;
  background: linear-gradient(#edf2ff99 0 0) 50% 22% / 62% 4px no-repeat,
    linear-gradient(#edf2ff38 0 0) 50% 46% / 62% 3px no-repeat,
    linear-gradient(#edf2ff38 0 0) 50% 63% / 62% 3px no-repeat, #21293e;
}
.swatch span::after {
  content: ""; position: absolute; inset: 18% 9% 16% 35%;
  background: linear-gradient(var(--brand-primary) 0 0) 14% 28% / 48% 5px no-repeat,
    linear-gradient(#939eb741 0 0) 30% 60% / 76% 3px no-repeat,
    linear-gradient(#939eb741 0 0) 19% 77% / 62% 3px no-repeat, white;
  border-radius: 4px; box-shadow: 0 1px 3px #0b153210;
}
.swatch-light span + span, .swatch-dark span + span { display: none; }
.swatch-dark span, .swatch-system span + span { background: #181d29; }
.swatch-dark span::before, .swatch-system span + span::before { background-color: #0e1220; }
.swatch-dark span::after, .swatch-system span + span::after { background-color: #30384e; }
@media (max-width: 650px) {
  .sections { gap: 12px; }
  .sections button { font-size: 13px; padding: 0 2px 10px; }
  .sections svg { display: none; }
  .options { gap: 12px; }
  .swatch { height: 54px; }
}
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.row > div { min-width: 0; }
.card > h2 { margin-bottom: 14px; }
.row + .row, .options + .row { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--divider); }
code, p { font-size: 13px; color: var(--muted); }
code { display: block; overflow-wrap: anywhere; margin-top: 3px; }
p { margin: 16px 0 0; }
select { font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; }
</style>
