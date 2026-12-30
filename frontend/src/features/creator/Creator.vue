<script setup lang="ts">
import { computed, onDeactivated, reactive, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { locale } from '../../shared/i18n'
import { macOS, preview } from '../../shared/desktop'
import { preset, resolveModules } from './preset'
import DisplayOptions from '../../shared/ui/DisplayOptions.vue'
import LayoutPreview from './LayoutPreview.vue'
import display from '../../../display.json'
import { copyText, toast } from '../../shared/ui/toast'
import UiSplitPane from '../../shared/ui/UiSplitPane.vue'
import UiCode from '../../shared/ui/UiCode.vue'
import UiIcon from '../../shared/ui/UiIcon.vue'
import UiSwitch from '../../shared/ui/UiSwitch.vue'
import mark from '../../assets/mark.svg?raw'
import { palette, presets } from '../../app/branding'
import CreatorArt from './CreatorArt.vue'

const tr = (zh: string, en: string) => locale.value === 'en' ? en : zh
const steps = computed(() => [tr('基本信息', 'Project'), tr('品牌外观', 'Brand'), tr('功能模块', 'Modules'), tr('生成配置', 'Create')])
const intro = computed(() => [
  [tr('创建桌面应用', 'Create a desktop app'), tr('为新项目命名，并选择源码的存放位置。', 'Name your project and choose where to save the source files.')],
  [tr('设计应用外观', 'Design your app'), tr('选择图标和主题色，预览应用启动时的效果。', 'Choose an icon and accent color, then preview the first frame.')],
  [tr('选择功能模块', 'Choose modules'), tr('从预设开始，按需调整桌面功能。', 'Start with a preset and adjust the desktop features.')],
  [tr('确认项目配置', 'Review your project'), tr('检查保存位置，选择是否启用 Git 和应用更新。', 'Check the destination and configure Git or app updates.')],
][step.value])
const colors = [
  ['blue', '亮蓝', 'Blue'], ['indigo', '靛紫', 'Indigo'], ['ocean', '海蓝', 'Ocean'],
  ['jade', '松绿', 'Jade'], ['berry', '莓红', 'Berry'],
] as const
import catalog from '../../../modules.json'
import { dependencies } from '../../app/modules'
const { features, recommended: basic } = catalog
const all = features.map(f => f[0])
const initial = () => ({
  mode: 'selected' as 'minimal' | 'selected' | 'full',
  platform: macOS ? 'macos' : 'windows',
  name: '', product: '', id: '', version: '0.1.0', accent: 'blue', modules: resolveModules(basic, dependencies),
  display: { ...display }, example: false, git: false, url: '', github: '', customUrl: '', primary: '', keygen: false, splash: true, tagline: '',
})
const form = reactive(initial())
const step = ref(0)
const wizard = ref<HTMLFormElement>()
watch(step, () => {
  error.value = ''
  clearSecret()
  wizard.value?.closest('main')?.scrollTo(0, 0)
  wizard.value?.querySelector('.scroll-area')?.scrollTo(0, 0)
}, { flush: 'post' })
const folder = ref('')
const icon = ref('')
const iconData = ref('')
const night = ref(false)
const layoutTab = ref(false)
const password = ref('')
const confirm = ref('')
const busy = ref(false)
const error = ref('')
const created = ref('')
const product = computed(() => form.product || form.name)
const identifier = computed(() => form.id || 'com.example.' + form.name)
const theme = computed(() => palette(form.accent))
const accent = computed(() => form.accent.startsWith('#') ? form.accent : theme.value[0])
const logo = computed(() => iconData.value || 'data:image/svg+xml;charset=UTF-8,' +
  encodeURIComponent(mark.replace('#5454db', accent.value)))
const target = computed(() => folder.value.replace(/[\\/]$/, '') + (folder.value.includes('\\') ? '\\' : '/') + form.name)
const commands = computed(() => created.value.startsWith('/')
  ? "cd '" + created.value.replaceAll("'", "'\\''") + "'\nnpm ci\nnpm run dev"
  : "Set-Location -LiteralPath '" + created.value.replaceAll("'", "''") + "'\nnpm ci\nnpm run dev")

function clearSecret() { password.value = confirm.value = '' }
onDeactivated(clearSecret)
const sources = computed(() => [
  ['github','GitHub Releases',form.github], ['r2','Cloudflare R2',form.url], ['custom',tr('自定义 HTTPS','Custom HTTPS'),form.customUrl],
].filter(row => row[2]))
watch(sources, items => {
  if (items.length && !form.modules.includes('updater')) changeFeature('updater', true)
  if (!items.length) form.keygen = false
  if (!items.some(([key]) => key === form.primary)) form.primary = items[0]?.[0] ?? ''
})
watch(() => form.keygen, clearSecret)
watch(() => form.platform, value => {
  if (value === 'macos') Object.assign(form.display, { titlebar: 'native', effect: 'none' })
})
const search = ref('')
const categories = computed(() => [
  [tr('窗口与系统','Window and system'), ['single-instance','window-state','tray','autostart','shortcut','notifications','multi-window','onboarding']],
  [tr('文件与任务','Files and tasks'), ['drop-files','file-tools','tasks','downloads']],
  [tr('网络与设备','Network and devices'), ['http-client','credentials','serial','websocket']],
  [tr('数据与诊断','Data and diagnostics'), ['cache','sqlite','settings','settings-transfer','logging','log-viewer','diagnostics','updater']],
] as const)
const groups = computed(() => categories.value.map(([title, ids]) => ({
  title, choices:features.filter(row => ids.some(k => k === row[0]) &&
    [...row, title].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())),
})).filter(g => g.choices.length))
const scenarios = computed(() => [
  [tr('通用工具','General'), [...basic, 'tray','settings-transfer','onboarding'], 'home'],
  [tr('下载器','Downloader'), [...basic, 'downloads','tray','notifications','multi-window'], 'downloads'],
  [tr('串口调试','Serial console'), [...basic,'serial','cache'], 'serial'],
  [tr('设备管理','Device manager'), [...basic,'serial','websocket','sqlite','credentials'], 'home'],
] as const)
const homes = computed(() => [
  ['auto',tr('首个业务页','First page')], ['home',tr('概览','Overview')], ['settings',tr('设置','Settings')],
  ...features.filter(([key]) => form.modules.includes(key) && ['drop-files','log-viewer','serial','websocket','sqlite','cache','downloads'].includes(key))
    .map(([key,zh,en]) => [key === 'drop-files' ? 'files' : key === 'log-viewer' ? 'logs' : key,tr(zh,en)]),
])
const homeTitle = computed(() => homes.value.find(([key]) => key === form.display.home)?.[1] ?? homes.value[0][1])
watch(homes, choices => { if (!choices.some(([key]) => key === form.display.home)) form.display.home = 'auto' })
function setMode(mode: typeof form.mode) {
  form.mode = mode
  if (mode === 'minimal') {
    Object.assign(form, { example:false, url:'', github:'', customUrl:'', primary:'', keygen:false })
    clearSecret()
    apply([])
  }
}
function apply(keys: readonly string[], home = 'auto') {
  if (keys.length && form.mode === 'minimal') form.mode = 'selected'
  if (!keys.includes('updater') && sources.value.length) changeFeature('updater', false)
  form.modules = resolveModules([...keys], dependencies)
  form.display.home = home
  search.value = ''
}
function changeFeature(key: string, checked: boolean) {
  if (checked && form.mode === 'minimal') form.mode = 'selected'
  if (key === 'updater' && !checked) {
    Object.assign(form, { url:'', github:'', customUrl:'', primary:'', keygen:false })
    clearSecret()
  }
  form.modules = resolveModules(checked ? [...form.modules,key] : form.modules, dependencies, checked ? undefined : key)
}
function requires(key: string) {
  return resolveModules([key], dependencies).filter(id => id !== key).map(id => {
    const row = features.find(f => f[0] === id)!
    return tr(row[1],row[2])
  }).join(' + ')
}
const storageKey = 'rust-skeleton.creator.preferences.v1'
function remember(save: boolean) {
  try {
    if (save) localStorage.setItem(storageKey, JSON.stringify(preset.parse(form)))
    else {
      const values = preset.parse(JSON.parse(localStorage.getItem(storageKey) ?? 'null'))
      Object.assign(form, values)
      setMode(values.mode ?? 'selected')
      apply(values.modules,values.display.home)
    }
    toast(save ? tr('预设已保存到本机','Preset saved locally') : tr('已应用预设','Preset applied'))
  } catch { toast(tr('无法保存或读取有效预设','Could not save or load a valid preset'),true) }
}
const environment = ref<boolean[]>()
const checkFailed = ref(false)
async function inspect() {
  environment.value = undefined
  checkFailed.value = false
  try { environment.value = await invoke<boolean[]>('creator_environment') }
  catch { checkFailed.value = true }
}
watch(step, value => { if (value === 3 && !preview) void inspect() })
async function pick(isIcon: boolean) {
  busy.value = true
  error.value = ''
  try {
    const value = await invoke<{ path: string; preview: string | null } | null>('creator_pick', { icon: isIcon })
    if (!value) return
    if (!isIcon) { folder.value = value.path; return }
    const image = new Image()
    image.src = value.preview ?? ''
    await image.decode()
    if (image.naturalWidth !== image.naturalHeight) throw Error('ICON')
    icon.value = value.path
    iconData.value = image.src
  } catch {
    if (isIcon) {
      icon.value = iconData.value = ''
      error.value = tr('请选择不超过 4 MiB 的方形 PNG 或 SVG 图标。', 'Choose a square PNG or SVG up to 4 MiB.')
    } else error.value = tr('无法打开选择窗口，请重试。', 'Could not open the picker. Try again.')
  }
  finally { busy.value = false }
}

function validate() {
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(form.name) || reserved.test(form.name) ||
      ['app-core', 'rust-skeleton', 'test', 'build', 'deps', 'examples', 'incremental'].includes(form.name))
    return tr('项目名请以小写字母开头，使用小写字母、数字和连字符，避开保留名。', 'Use a non-reserved lowercase name with letters, digits and hyphens.')
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,63}$/u.test(product.value) || /[. ]$/.test(product.value) || reserved.test(product.value))
    return tr('请检查应用名称。', 'Check the display name.')
  if (!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(identifier.value) || identifier.value === 'dev.example.rustskeleton')
    return tr('请填写独立的应用标识，例如 com.studio.notes。', 'Use a unique identifier such as com.studio.notes.')
  if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(form.version) || form.version === '0.0.0' || form.version.split('.').some(n => +n > 65535))
    return tr('请填写有效的三段版本号。', 'Enter a valid three-part version.')
  if (!folder.value && !preview) return tr('请选择项目的父目录。', 'Choose a parent folder.')
  if (step.value === 3) {
    if (form.github && (!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(form.github) || /\/\.+$/.test(form.github)))
      return tr('GitHub 仓库格式应为 owner/repo。','Use owner/repo for a public GitHub repository.')
    if ([form.url, form.customUrl].some(url => url && !/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[a-z0-9._/-]*)?$/i.test(url)))
      return tr('请填写公开 HTTPS 目录地址，去掉参数和凭据。', 'Use a public HTTPS directory without credentials or query parameters.')
    if (form.keygen && (!password.value.trim() || password.value !== confirm.value))
      return tr('请填写签名口令并确认两次输入一致。', 'Enter and confirm the same nonempty password.')
  }
  return ''
}

async function next() {
  if (busy.value || (preview && step.value === 3)) return
  error.value = validate()
  if (error.value) return
  if (step.value < 3) { step.value++; return }
  busy.value = true
  try {
    const request = invoke<string>('creator_generate', { input: {
      ...form, id: identifier.value, product: product.value, icon: !!icon.value,
      password: form.keygen ? password.value : '',
    } })
    clearSecret()
    created.value = await request
  } catch (cause) {
    const reasons: Record<string, string> = {
      EXISTS: tr('目录已存在，请返回第一步换一个项目名或目录。', 'Folder already exists. Change the name or location in step one.'),
      KEY_EXISTS: tr('已有同名密钥，未覆盖。请更换应用标识或取消生成密钥。', 'A key already exists. Change the identifier or disable key generation.'),
      SOURCE: tr('请在模板中安装 Node.js 依赖后重新启动。', 'Install Node.js and the template dependencies, then restart.'),
      INVALID: tr('请检查项目参数、图标文件与更新地址。', 'Check the project fields, icon and update URL.'),
    }
    error.value = reasons[String(cause)] || tr('生成失败，请检查图标、目录权限和已生成的文件。', 'Check the icon, folder permissions and any partial output.')
  } finally { busy.value = false; clearSecret() }
}
function reset() {
  Object.assign(form, initial())
  clearSecret()
  search.value = ''
  night.value = layoutTab.value = false
  icon.value = iconData.value = created.value = error.value = ''
  step.value = 0
}
</script>

<template>
  <section v-if="created" class="panel result">
    <UiIcon name="check" />
    <h2>{{ tr('项目已创建', 'Project created') }}</h2>
    <p>{{ created }}</p>
    <p v-if="form.keygen">{{ tr('请单独备份私钥和口令。私钥位于', 'Back up the password and private key separately. Key location') }} ~/.tauri/{{ identifier }}.key</p>
    <p>{{ tr('复制命令，关闭模板开发程序以释放端口 1420，再在终端中运行。', 'Copy the commands, stop the template dev app to free port 1420, then run them in your terminal.') }}</p>
    <UiCode :text="commands" :label="tr('启动命令','Start commands')"/>
    <div class="row">
      <button class="primary" @click="copyText(commands, tr('启动命令已复制', 'Commands copied'))"><UiIcon name="copy" />{{ tr('复制启动命令', 'Copy commands') }}</button>
      <button class="outline" @click="reset">{{ tr('再建一个', 'Create another') }}</button>
    </div>
  </section>
  <form v-else ref="wizard" class="wizard" @submit.prevent="next">
    <header class="intro">
      <div>
        <h2>{{ intro[0] }}</h2>
        <p>{{ intro[1] }}</p>
      </div>
      <CreatorArt />
    </header>
    <div class="panel sheet">
      <div class="steps" role="group" :aria-label="tr('创建步骤', 'Project steps')">
        <div v-for="(title, i) in steps" :key="i" :class="{ done: i < step }">
          <button type="button" :disabled="i >= step || busy" :aria-current="step === i ? 'step' : undefined" @click="step = i">
            <b><UiIcon v-if="i < step" name="check" /><template v-else>{{ i + 1 }}</template></b>{{ title }}
          </button>
        </div>
      </div>
      <div class="scroll-area">
        <fieldset :disabled="busy">
          <p v-if="preview" class="hint">{{ tr('浏览器仅供预览，请在模板桌面开发版创建项目。', 'Use the template desktop dev app to create projects.') }}</p>
          <template v-if="step === 0">
            <div class="grid">
              <label>{{ tr('项目名', 'Project name') }}<input v-model.trim="form.name" maxlength="60" placeholder="my-tool" spellcheck="false" aria-describedby="name-hint"></label>
              <label>{{ tr('应用名称', 'Display name') }}<input v-model.trim="form.product" :placeholder="form.name || tr('我的工具', 'My Tool')" maxlength="64"></label>
              <label>{{ tr('应用标识', 'Identifier') }}<input v-model.trim="form.id" :placeholder="'com.example.' + (form.name || 'my-tool')" spellcheck="false"></label>
              <label>{{ tr('初始版本', 'Version') }}<input v-model.trim="form.version" spellcheck="false"></label>
            </div>
            <label>{{ tr('目标平台', 'Target platform') }}
              <select v-model="form.platform">
                <option value="windows">Windows x64</option>
                <option value="macos">macOS (Apple Silicon + Intel)</option>
                <option value="both">Windows x64 + macOS (Apple Silicon + Intel)</option>
              </select>
            </label>
            <div class="field">{{ tr('项目位置', 'Location') }}
              <div class="row">
                <button type="button" class="path" :aria-label="tr('选择目录', 'Browse')" :title="folder ? target : ''" :disabled="preview" @click="pick(false)">
                  <UiIcon name="folder"/><span><bdi dir="ltr">{{ folder ? target : tr('尚未选择父目录', 'No parent folder selected') }}</bdi></span>
                  <b>{{ tr('选择目录', 'Browse') }}</b>
                </button>
              </div>
            </div>
            <p id="name-hint">{{ tr('项目名使用小写字母、数字和连字符。将在所选目录下创建同名文件夹。', 'Use lowercase letters, digits and hyphens. A subfolder with the project name will be created.') }}</p>
          </template>
          <template v-else-if="step === 1">
            <div class="segmented brand-tabs">
              <button type="button" :aria-pressed="!layoutTab" @click="layoutTab = false">{{ tr('图标与启动页','Icon and splash') }}</button>
              <button type="button" :aria-pressed="layoutTab" @click="layoutTab = true">{{ tr('布局与窗口','Layout and window') }}</button>
            </div>
            <div v-if="!layoutTab" class="identity">
              <div class="options">
                <div class="field">
                  {{ tr('应用图标', 'App icon') }}
                  <div class="row">
                    <img :src="logo" alt="" width="36" height="36">
                    <button class="outline icon-picker" type="button" :title="icon" :disabled="preview" @click="pick(true)"><UiIcon name="upload"/><span>{{ icon.split(/[\\/]/).pop() || 'PNG / SVG' }}</span></button>
                    <button v-if="icon" type="button" :aria-label="tr('移除图标', 'Remove icon')" @click="icon = iconData = ''"><UiIcon name="close"/></button>
                  </div>
                </div>
                <div class="field">
                  {{ tr('主题配色', 'Accent color') }}
                  <div class="row swatches">
                    <button v-for="[key, zh, en] in colors" :key="key" type="button" class="swatch"
                      :style="{ background: presets[key][0] }" :aria-pressed="form.accent === key" :aria-label="tr(zh, en)" :title="tr(zh, en)"
                      @click="form.accent = key"><UiIcon v-if="form.accent === key" name="check"/></button>
                    <label class="custom" :title="tr('自定义配色', 'Custom color')" :class="{ chosen: form.accent.startsWith('#') }">
                      <input type="color" :aria-label="tr('自定义配色', 'Custom color')" :value="accent" @input="form.accent = ($event.target as HTMLInputElement).value">
                    </label>
                    <code>{{ accent }}</code>
                  </div>
                </div>
                <div class="row toggle-splash">
                  {{ tr('显示启动页', 'Show splash screen') }}
                  <UiSwitch v-model="form.splash" :label="tr('显示启动页', 'Show splash screen')" />
                </div>
                <label v-if="form.splash">{{ tr('启动页副标题', 'Tagline') }}
                  <input v-model="form.tagline" maxlength="64" :placeholder="tr('选填，最多 64 个字符', 'Optional, up to 64 characters')">
                </label>
                <p v-else>{{ tr('应用加载后直接进入主界面。', 'The app opens directly on its main screen.') }}</p>
              </div>
              <div class="mock" :style="{ '--launch-brand': night ? theme[4] : theme[0] }">
                <div class="row preview-bar">
                  <span>{{ form.splash ? tr('启动页预览', 'Splash preview') : tr('侧栏预览', 'Sidebar preview') }}</span>
                  <button type="button" class="icon-button" :aria-label="tr('深色预览', 'Dark preview')" :aria-pressed="night" @click="night = !night">
                    <UiIcon :name="night ? 'sun' : 'moon'" />
                  </button>
                </div>
                <div class="launch" :class="{ night, compact: !form.splash }">
                  <img :src="logo" alt="">
                  <strong>{{ product }}</strong>
                  <small v-if="form.splash && form.tagline.trim()">{{ form.tagline.trim() }}</small>
                  <i v-if="form.splash" aria-hidden="true"></i>
                  <span v-else :style="{ background: night ? theme[3] : theme[0] }"><UiIcon name="panel" />{{ tr('工作区', 'Workspace') }}</span>
                </div>
              </div>
            </div>
            <div v-else class="identity">
              <div class="options">
                <DisplayOptions v-model:layout="form.display.layout" v-model:density="form.display.density" v-model:radius="form.display.radius"/>
                <div v-if="form.platform !== 'macos'" class="grid">
                  <label>{{ tr('标题栏','Title bar') }}
                    <select v-model="form.display.titlebar"><option value="native">{{ tr('系统','Native') }}</option><option value="custom">{{ tr('自定义','Custom') }}</option></select>
                  </label>
                  <label>{{ tr('窗口材质','Backdrop') }}
                    <select v-model="form.display.effect"><option value="none">{{ tr('纯色','Solid') }}</option><option value="mica">Mica</option><option value="acrylic">Acrylic</option></select>
                  </label>
                </div>
                <p v-if="form.platform !== 'windows'">{{ tr('macOS 使用系统标题栏和纯色背景。','macOS uses a native title bar and solid background.') }}</p>
              </div>
              <LayoutPreview :options="form.display" :name="product" :title="homeTitle" :logo="logo" :color="accent" :dark="night"/>
            </div>
          </template>
          <template v-else-if="step === 2">
            <div>
              <label>{{ tr('生成模式','Project mode') }}
                <select :value="form.mode" @change="setMode(($event.target as HTMLSelectElement).value as typeof form.mode)">
                  <option value="minimal">{{ tr('极简 · 仅窗口','Minimal · window only') }}</option>
                  <option value="selected">{{ tr('按需 · 仅保留所选模块','Selected modules only') }}</option>
                  <option value="full">{{ tr('完整 · 保留全部源码','Full source') }}</option>
                </select>
              </label>
            </div>
            <p v-if="form.mode === 'minimal'">{{ tr('只保留一个 Vue 页面和原生窗口。选择模块后会切换为按需模式。','One Vue page and a native window. Adding a module switches to selected mode.') }}</p>
            <div class="row presets">
              <h2>{{ tr('桌面模块', 'Desktop modules') }} · {{ form.modules.length }}/{{ all.length }}</h2>
              <button v-for="[label, keys] in [[tr('精简','Minimal'), []], [tr('推荐','Recommended'), basic], [tr('全部','All'), all]] as const"
                :key="label" class="outline" type="button" @click="keys.length ? apply(keys) : setMode('minimal')">{{ label }}</button>
            </div>
            <div class="row presets">
              <button v-for="[label,keys,home] in scenarios" :key="label" type="button" class="outline" @click="apply(keys,home)">{{ label }}</button>
              <button type="button" @click="remember(true)">{{ tr('保存预设','Save preset') }}</button>
              <button type="button" @click="remember(false)">{{ tr('载入预设','Load preset') }}</button>
            </div>
            <div class="grid">
              <label>{{ tr('搜索模块','Search modules') }}
                <input v-model="search" type="search" :placeholder="tr('名称或关键词','Name or keyword')" @keydown.enter.prevent>
              </label>
              <label>{{ tr('启动首页','Start page') }}
                <select v-model="form.display.home"><option v-for="[key,label] in homes" :key="key" :value="key">{{ label }}</option></select>
              </label>
            </div>
            <p v-if="!groups.length">{{ tr('没有匹配的模块','No matching modules') }}</p>
            <section v-for="group in groups" :key="group.title">
              <h3>{{ group.title }}</h3>
              <div class="features">
                <label v-for="[key, zh, en] in group.choices" :key="key" :title="key">
                  <input type="checkbox" :checked="form.modules.includes(key)" :aria-label="tr(zh,en)" @change="changeFeature(key, ($event.target as HTMLInputElement).checked)">
                  <span>{{ tr(zh, en) }}<small v-if="requires(key)">{{ tr('含 ','Includes ') }}{{ requires(key) }}</small></span>
                </label>
              </div>
            </section>
            <label class="check"><input type="checkbox" v-model="form.example" :disabled="form.mode === 'minimal'">{{ tr('保留文本统计示例', 'Include the text analysis example') }}</label>
          </template>
          <template v-else>
            <div class="summary">
              <h2 class="row"><img :src="logo" alt="" width="28" height="28">{{ product }} · v{{ form.version }}</h2>
              <p>{{ identifier }} · {{ form.mode }} · {{ form.modules.length }} {{ tr('个可选模块', 'modules') }}</p>
              <p v-if="folder">{{ target }}</p>
            </div>
            <UiSplitPane>
              <template #first><LayoutPreview :options="form.display" :name="product" :title="homeTitle" :logo="logo" :color="accent" :dark="night"/></template>
              <template #second><div v-if="!preview" class="options">
                <h2>{{ tr('开发环境','Environment') }}</h2>
                <p v-if="checkFailed">{{ tr('环境检查失败','Check failed') }}</p>
                <p v-else-if="!environment">{{ tr('正在检查…','Checking…') }}</p>
                <div v-else class="checks">
                  <span v-for="(tool,i) in ['Node.js','Cargo','Git','Tauri CLI']" :key="tool">{{ tool }} {{ environment[i] ? '✓' : tr('未找到','missing') }}</span>
                </div>
                <button type="button" class="outline" @click="inspect">{{ tr('重新检查','Check again') }}</button>
              </div>
              <p v-else>{{ tr('环境检查仅在桌面端可用。','Environment checks require the desktop app.') }}</p></template>
            </UiSplitPane>
            <label class="check"><input type="checkbox" v-model="form.git">{{ tr('初始化 Git 仓库', 'Initialize a Git repository') }}</label>
            <template v-if="form.mode !== 'minimal'">
            <h2>{{ tr('在线更新（选填）','Online updates (optional)') }}</h2>
            <p>{{ tr('留空可跳过。填写多个公开来源时，请为各来源发布同一份签名安装包。','Leave blank to skip. Publish the same signed installer to every configured source.') }}</p>
            <label>{{ tr('GitHub Releases 公开仓库','Public GitHub Releases repository') }}<input v-model.trim="form.github" placeholder="owner/repo" spellcheck="false"></label>
            <label>{{ tr('R2 公开更新目录（选填）', 'Public R2 update directory (optional)') }}<input v-model.trim="form.url" placeholder="https://updates.example.com/my-tool/" spellcheck="false"></label>
            <label>{{ tr('自定义 HTTPS 更新目录','Custom HTTPS directory') }}<input v-model.trim="form.customUrl" placeholder="https://mirror.example.com/my-tool/" spellcheck="false"></label>
            <label v-if="sources.length > 1">{{ tr('首选更新源','Primary source') }}
              <select v-model="form.primary"><option v-for="[key,name] in sources" :key="key" :value="key">{{ name }}</option></select>
            </label>
            <label class="check"><input type="checkbox" :disabled="!sources.length" v-model="form.keygen">{{ tr('生成应用专属签名密钥', 'Generate a signing key pair') }}</label>
            <div v-if="form.keygen" class="grid">
              <label>{{ tr('签名口令', 'Key password') }}<input v-model="password" type="password" autocomplete="new-password"></label>
              <label>{{ tr('确认口令', 'Confirm password') }}<input v-model="confirm" type="password" autocomplete="new-password"></label>
            </div>
            </template>
            <p>{{ tr('仅生成本地源码。私钥保存在用户目录的 .tauri 中，生成过程不会上传文件。', 'Creates local source files only. Keys stay in your home .tauri directory. No uploads.') }}</p>
          </template>
        </fieldset>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <progress v-if="busy && step === 3" :aria-label="tr('正在生成项目','Generating project')"/>
      <footer>
        <button v-if="step" type="button" :disabled="busy" @click="step--"><UiIcon name="back"/>{{ tr('上一步','Back') }}</button>
        <span v-else class="local"><UiIcon name="lock" />{{ tr('仅在本地创建', 'Local files only') }}</span>
        <button class="primary" :disabled="busy || (preview && step === 3)">
          {{ step < 3 ? tr('下一步','Next') : busy ? tr('生成中…','Creating…') : tr('生成项目','Create project') }}
          <UiIcon :name="step < 3 ? 'arrow' : 'check'"/>
        </button>
      </footer>
    </div>
  </form>
</template>

<style scoped src="./creator.css"></style>
