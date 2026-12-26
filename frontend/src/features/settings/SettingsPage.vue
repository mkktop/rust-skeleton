<script setup lang="ts">
import { t } from '../../shared/i18n'
import { computed, ref } from 'vue'
import UiIcon from '../../shared/ui/UiIcon.vue'
import ConfirmDialog from '../../shared/ui/ConfirmDialog.vue'
import UiSwitch from '../../shared/ui/UiSwitch.vue'
import { copyText } from '../../shared/ui/toast'
import { preview } from '../../shared/desktop'
import { defaults, type Preferences, type SettingsInfo } from './api'

defineProps<{ info: SettingsInfo; busy: boolean }>()
const emit = defineEmits<{ update: [patch: Partial<Preferences>] }>()
const themes = computed(() => [
  { id: 'system', label: t('跟随系统') },
  { id: 'light', label: t('浅色') },
  { id: 'dark', label: t('深色') },
] as const)

function changeLocale(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'en' || value === 'zh-CN') emit('update', { locale: value })
}

const reset = ref<InstanceType<typeof ConfirmDialog>>()
</script>

<template>
  <section class="panel card">
    <div class="row">
      <h2>{{ t('外观') }}</h2>
      <button class="reset" :disabled="busy" @click="reset?.open()"><UiIcon name="undo" />{{ t('恢复默认设置') }}</button>
    </div>
    <ConfirmDialog ref="reset" :title="t('恢复默认设置？')" :confirm="t('确认恢复')" @confirm="emit('update', defaults)">
      {{ t('外观和应用内偏好将恢复到初始状态。系统登录启动项、文件和任务记录会保留。') }}
    </ConfirmDialog>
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
    <label class="row">
      <span>{{ t('界面语言') }}</span>
      <select :value="info.preferences.locale" :disabled="busy" @change="changeLocale">
        <option value="zh-CN">简体中文</option>
        <option value="en">English</option>
      </select>
    </label>
    <div class="row">
      <span>{{ t('收起侧边栏') }}</span>
      <UiSwitch :label="t('收起侧边栏')" :model-value="info.preferences.collapsed"
        :disabled="busy" @update:model-value="emit('update', { collapsed: $event })" />
    </div>
  </section>
  <slot />
  <section class="panel card">
    <h2>{{ t('本地数据') }}</h2>
    <p v-if="preview">{{ t('浏览器预览仅保存本地偏好。使用桌面版可查看配置和日志位置。') }}</p>
    <template v-else>
      <div v-for="entry in [{ name: t('配置文件'), path: info.configPath }, { name: t('日志目录'), path: info.logDir }]"
        :key="entry.name" class="row">
        <div>
          {{ entry.name }}
          <code>{{ entry.path ?? t('日志服务未能启动') }}</code>
        </div>
        <button v-if="entry.path" :aria-label="t('复制{n}路径', entry.name)" @click="copyText(entry.path, t('路径已复制'))">
          <UiIcon name="copy" />
        </button>
      </div>
      <p role="status">{{ t('设置自动保存。日志按天轮换，最多保留 7 个文件。') }}</p>
    </template>
  </section>
</template>

<style scoped>
.card { padding: 16px var(--inset); }
.reset { margin-right: -10px; color: var(--accent); }
.options { display: flex; gap: 12px; margin: 10px 0 14px; }
.options button { flex: 1; padding: 5px 5px 8px; flex-direction: column; border: 1px solid var(--line); }
.options button[aria-pressed=true] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); color: var(--accent); background: var(--hover); }
.swatch { width: 100%; height: 52px; border-radius: 5px; display: flex; overflow: hidden; }
.swatch span { flex: 1; background: #eff1f8; position: relative; }
.swatch span::before { content: ""; position: absolute; inset: 0 74% 0 0; background: #fcfcff; }
.swatch span::after { content: ""; position: absolute; inset: 22% 12% auto 36%; height: 4px; background: #8987ec; border-radius: 3px; box-shadow: 0 11px #959cb94d, 0 22px #959cb94d; }
.swatch-light span + span, .swatch-dark span + span { display: none; }
.swatch-dark span, .swatch-system span + span { background: #252938; }
.swatch-dark span::before, .swatch-system span + span::before { background: #191d28; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.row > div { min-width: 0; }
.card > h2 { margin-bottom: 14px; }
.row + .row, .options + .row { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
code, p { font-size: 13px; color: var(--muted); }
code { display: block; overflow-wrap: anywhere; margin-top: 3px; }
p { margin: 16px 0 0; }
select { font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; }
</style>
