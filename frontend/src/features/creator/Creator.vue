<script setup lang="ts">
import { computed, onDeactivated, reactive, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { locale } from '../../shared/i18n'
import { preview } from '../../shared/desktop'
import { copyText } from '../../shared/ui/toast'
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
  ['indigo', '靛紫', 'Indigo'], ['ocean', '海蓝', 'Ocean'],
  ['jade', '松绿', 'Jade'], ['berry', '莓红', 'Berry'],
] as const
const features = [
  ['single-instance', '单实例', 'Single instance'], ['window-state', '记住窗口', 'Window state'],
  ['log-viewer', '日志查看', 'Log viewer'], ['tray', '系统托盘', 'System tray'],
  ['autostart', '开机启动', 'Launch at login'], ['shortcut', '全局快捷键', 'Global shortcut'],
  ['notifications', '系统通知', 'Notifications'], ['drop-files', '文件拖放', 'File drop'],
  ['tasks', '后台任务', 'Background jobs'], ['sqlite', 'SQLite 历史', 'SQLite history'],
  ['settings-transfer', '设置备份', 'Settings backup'], ['http-client', 'HTTPS 客户端', 'HTTPS client'],
  ['credentials', '系统凭据', 'System credentials'],
]
const all = features.map(f => f[0])
const basic = all.slice(0, 3)
const initial = () => ({
  name: '', product: '', id: '', version: '0.1.0', accent: 'indigo', modules: [...basic],
  example: false, git: false, url: '', keygen: false, splash: true, tagline: '',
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
const commands = computed(() => {
  const path = created.value
  // Native absolute paths come from the desktop generator, including spaces and quotes.
  const changeDir = path.startsWith('/')
    ? "cd -- '" + path.replaceAll("'", "'\\''") + "'"
    : "Set-Location -LiteralPath '" + path.replaceAll("'", "''") + "'"
  return changeDir + '\nnpm ci\nnpm run dev'
})

function clearSecret() { password.value = confirm.value = '' }
onDeactivated(clearSecret)
watch(() => form.url, url => { if (!url) form.keygen = false })
watch(() => form.keygen, clearSecret)
function changeFeature(key: string, checked: boolean) {
  const chosen = new Set(form.modules)
  if (checked) {
    chosen.add(key)
    if (key === 'sqlite') chosen.add('tasks')
    if (chosen.has('tasks')) chosen.add('drop-files')
  } else {
    chosen.delete(key)
    if (key === 'drop-files') chosen.delete('tasks')
    if (!chosen.has('tasks')) chosen.delete('sqlite')
  }
  form.modules = all.filter(k => chosen.has(k))
}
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
    if (form.url && !/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[a-z0-9._/-]*)?$/i.test(form.url))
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
  night.value = false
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
    <pre>{{ commands }}</pre>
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
            <div class="identity">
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
          </template>
          <template v-else-if="step === 2">
            <div class="row presets">
              <h2>{{ tr('桌面模块', 'Desktop modules') }} · {{ form.modules.length }}/{{ all.length }}</h2>
              <button v-for="[label, keys] in [[tr('精简','Minimal'), []], [tr('推荐','Recommended'), basic], [tr('全部','All'), all]] as const"
                :key="label" class="outline" type="button" @click="form.modules = [...keys]">{{ label }}</button>
            </div>
            <div class="features">
              <label v-for="[key, zh, en] in features" :key="key" :title="key">
                <input type="checkbox" :checked="form.modules.includes(key)" @change="changeFeature(key, ($event.target as HTMLInputElement).checked)">
                {{ tr(zh, en) }}
              </label>
            </div>
            <p>{{ tr('SQLite 历史依赖后台任务和文件拖放，勾选时会自动同步。', 'SQLite history includes background jobs and file drop. Dependencies stay in sync.') }}</p>
            <label class="check"><input type="checkbox" v-model="form.example">{{ tr('保留文本统计示例', 'Include the text analysis example') }}</label>
          </template>
          <template v-else>
            <div class="summary">
              <h2 class="row"><img :src="logo" alt="" width="28" height="28">{{ product }} · v{{ form.version }}</h2>
              <p>{{ identifier }} · {{ form.modules.length }} {{ tr('个可选模块', 'modules') }}</p>
              <p v-if="folder">{{ target }}</p>
            </div>
            <label class="check"><input type="checkbox" v-model="form.git">{{ tr('初始化 Git 仓库', 'Initialize a Git repository') }}</label>
            <label>{{ tr('R2 公开更新目录（选填）', 'Public R2 update directory (optional)') }}<input v-model.trim="form.url" placeholder="https://updates.example.com/my-tool/" spellcheck="false"></label>
            <label class="check"><input type="checkbox" :disabled="!form.url" v-model="form.keygen">{{ tr('生成应用专属签名密钥', 'Generate a signing key pair') }}</label>
            <div v-if="form.keygen" class="grid">
              <label>{{ tr('签名口令', 'Key password') }}<input v-model="password" type="password" autocomplete="new-password"></label>
              <label>{{ tr('确认口令', 'Confirm password') }}<input v-model="confirm" type="password" autocomplete="new-password"></label>
            </div>
            <p>{{ tr('仅生成本地源码。私钥保存在用户目录的 .tauri 中，生成过程不会上传文件。', 'Creates local source files only. Keys stay in your home .tauri directory. No uploads.') }}</p>
          </template>
        </fieldset>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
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
