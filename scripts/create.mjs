import { parse, stringify } from 'smol-toml'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, lstatSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { dirname, extname, join, resolve, relative, sep } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { parseArgs } from 'node:util'
import { platforms } from './platforms.mjs'
import { specialize, record } from './scaffold.mjs'
import { providers } from './channels.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = join(root, 'node_modules/@tauri-apps/cli/tauri.js')
const defaultPlatform = process.platform === 'darwin' ? 'macos' : 'windows'
const strings = ['mode', 'platform', 'name', 'product', 'id', 'version', 'dir', 'r2-url', 'github-repo', 'static-url', 'primary', 'icon', 'modules', 'accent', 'tagline', 'layout', 'home', 'density', 'radius', 'titlebar', 'effect']
const accents = JSON.parse(readFileSync(join(root, 'frontend/src/app/palettes.json'), 'utf8'))
const catalog = JSON.parse(readFileSync(join(root, 'frontend/modules.json'), 'utf8'))
const preset = catalog.recommended.join(',')
const modules = catalog.features.map(([key]) => key)
const flags = ['example', 'keygen', 'git', 'skip-check', 'no-splash', 'help']
const options = Object.fromEntries([...strings, ...flags].map(key => [key,
  { type: strings.includes(key) ? 'string' : 'boolean' }]))
const read = path => readFileSync(path, 'utf8').replaceAll('\r\n','\n')
const json = path => JSON.parse(read(path))
const writeJson = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n')

async function ask() {
  const input = createInterface({ input: process.stdin, output: process.stdout })
  async function field(label, fallback = '') {
    const answer = await input.question(label + (fallback ? ' [' + fallback + ']' : '') + ' > ')
    return answer.trim() || fallback
  }
  const yes = async label => /^(y|yes|是)$/i.test(await field(label + ' (y/N)'))
  try {
    const name = await field('项目名，例如 mkk-tools')
    const platform = await field('目标平台（windows、macos 或 both）', defaultPlatform)
    const product = await field('应用名称', name)
    const id = await field('应用标识', 'com.example.' + name)
    const version = await field('初始版本', '0.1.0')
    const dir = await field('新项目目录', resolve(root, '..', name))
    const mode = await field('生成模式（minimal 仅窗口、selected 按需、full 保留全部源码）', 'selected')
    const example = mode !== 'minimal' && await yes('保留文本统计示例')
    console.log('可选模块 ' + modules.join(', '))
    const selected = mode === 'minimal' ? 'none' : await field('模块（逗号分隔，all 全选，none 不选）', mode === 'full' ? 'all' : preset)
    const icon = await field('图标文件（PNG 或 SVG，留空使用默认图标）')
    const accent = await field('配色（blue、indigo、ocean、jade、berry 或 #RRGGBB）', 'blue')
    const hideSplash = await yes('关闭启动页')
    const tagline = hideSplash ? '' : await field('启动页副标题（选填）')
    const github = mode === 'minimal' ? '' : await field('GitHub Releases 公开仓库（owner/repo，选填）')
    const url = mode === 'minimal' ? '' : await field('R2 公开更新目录（HTTPS，选填）')
    const custom = mode === 'minimal' ? '' : await field('自定义 HTTPS 目录（选填）')
    const primary = [github,url,custom].filter(Boolean).length > 1 ? await field('主更新源（github、r2 或 custom）',github ? 'github' : 'r2') : ''
    const keygen = url || custom || github ? await yes('生成新的签名密钥') : false
    const git = await yes('初始化 Git 仓库')
    return { name, mode, platform, product, id, version, dir, example, icon, accent, tagline, 'no-splash': hideSplash,
      'r2-url': url, 'github-repo':github, 'static-url':custom, primary, keygen, git, modules: selected }
  } finally { input.close() }
}

// Marks problems with the submitted options, as opposed to failures while generating.
const invalid = message => Object.assign(Error(message), { invalid: true })
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i
function validate(o) {
  o.platform ??= defaultPlatform
  platforms(o.platform)
  if (!Object.hasOwn(accents, o.accent) && !/^#[a-f0-9]{6}$/i.test(o.accent)) throw Error('请选择预设配色或填写 #RRGGBB')
  if (typeof o.tagline !== 'string' || [...o.tagline].length > 64 || /[\u0000-\u001f]/u.test(o.tagline))
    throw Error('请使用不超过 64 个字符的单行副标题')
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(o.name) || o.name.length > 60 ||
      reserved.test(o.name) || ['app-core', 'rust-skeleton', 'test', 'build', 'deps', 'examples', 'incremental'].includes(o.name)) {
    throw Error('项目名请使用小写英文、数字和连字符，避开保留名称')
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,63}$/u.test(o.product) ||
      /[. ]$/.test(o.product) || reserved.test(o.product)) throw Error('应用名称不合法')
  if (!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(o.id) ||
      o.id === 'dev.example.rustskeleton') throw Error('请使用独立的反向域名标识，例如 com.mkk.tools')
  if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(o.version) ||
      o.version === '0.0.0' || o.version.split('.').some(n => +n > 65535)) throw Error('请使用有效版本，例如 0.1.0')
  if (o.icon && (!/\.(svg|png)$/i.test(o.icon) || !lstatSync(o.icon).isFile())) throw Error('请选择 PNG 或 SVG 文件')
  const sources = providers({ baseUrl:o['r2-url'], github:o['github-repo'], customUrl:o['static-url'], primary:o.primary })
  if (o.keygen && !sources.length) throw Error('生成签名密钥前请先配置更新源')
  o.release = { baseUrl:'' }
  for (const p of sources) {
    if (p.repo) o.release.github = p.repo
    else o.release[p.id === 'r2' ? 'baseUrl' : 'customUrl'] = p.base.href
  }
  if (sources.length > 1) o.release.primary = sources[0].id
  const display = json(join(root,'frontend/display.json'))
  for (const key of Object.keys(display)) display[key] = o[key] ?? o.display?.[key] ?? display[key]
  const choices = {
    layout:['sidebar','top','single'], density:['compact','normal','spacious'], titlebar:['native','custom'],
    home:['auto','home','files','logs','settings','downloads','serial','websocket','cache','sqlite'],
    effect:['none','mica','acrylic'],
  }
  for (const [key,values] of Object.entries(choices)) {
    if (!values.includes(display[key])) throw Error('请使用有效的 ' + key + ' 参数')
  }
  if (!/^([0-9]|1[0-9]|2[0-4])$/.test(String(display.radius))) throw Error('请使用 0 至 24 的圆角')
  display.radius = Number(display.radius)
  if (o.platform === 'macos') Object.assign(display, { titlebar:'native', effect:'none' })
  o.display = display
  o.mode ??= o.modules === 'none' && !o.example && !sources.length ? 'minimal' : 'selected'
  if (!['minimal','selected','full'].includes(o.mode)) throw Error('请使用 minimal、selected 或 full 模式')
  const selected = o.modules ?? (o.mode === 'minimal' ? 'none' : o.mode === 'full' ? 'all' : preset)
  o.modules = selected === 'all' ? modules : selected === 'none' ? [] :
    [...new Set(selected.split(',').map(s => s.trim()))]
  if (sources.length && !o.modules.includes('updater')) o.modules.push('updater')
  if (o.mode === 'minimal' && (o.modules.length || o.example)) throw Error('极简模式不能包含模块、示例或更新源')
  for (const feature of o.modules) {
    if (!modules.includes(feature)) throw Error('未知模块 ' + feature + '，可选 ' + modules.join(', '))
  }
}

async function scaffold(o) {
  const dir = resolve(o.dir || join(root, '..', o.name))
  const local = relative(root, dir)
  if (['frontend', 'src-tauri', 'crates', 'scripts', '.git', '.github', 'docs', 'tests', 'node_modules'].includes(local.split(sep)[0].toLowerCase())) {
    throw invalid('请选择模板源码以外的目录')
  }
  const key = join(homedir(), '.tauri', o.id + '.key')
  if (o.keygen && (existsSync(key) || existsSync(key + '.pub'))) throw Error('已有同名密钥，已停止，未覆盖文件')
  if (existsSync(dir)) throw Error('目标目录已存在，请使用新目录')
  mkdirSync(dirname(dir), { recursive: true })
  const stage = mkdtempSync(join(dirname(dir), '.scaffold-'))
  try {
    await render(o, stage, key)
    if (existsSync(dir)) throw Error('目标目录已存在，请使用新目录')
    renameSync(stage, dir)
  } finally {
    // Only remove this invocation's private staging directory. Keys live outside it.
    rmSync(stage, { recursive: true, force: true, maxRetries: 4 })
  }
  console.log('已创建 ' + dir)
}

function sections(source, example) {
  const output = []
  let block = null
  for (const line of source.split(/\r?\n/)) {
    const marker = line.trim()
    if (marker === '// creator:start' || marker === '// example:start') {
      if (block) throw Error('模板区段不能嵌套')
      block = marker.split(':')[0]
    } else if (marker === '// creator:end' || marker === '// example:end') {
      if (marker !== block + ':end') throw Error('模板区段不匹配')
      block = null
    } else if (!block || (block === '// example' && example)) output.push(line)
  }
  if (block) throw Error('模板区段未结束')
  return output.join('\n')
}

async function render(o, dir, key) {
  const dest = path => join(dir, path)
  function run(command, args, quiet = false) {
    const result = spawnSync(command, args, { cwd: dir, stdio: quiet ? ['inherit', 'ignore', 'pipe'] : 'inherit' })
    if (result.error) throw result.error
    if (result.status !== 0) throw Error((result.stderr?.toString() || command + ' 执行失败'))
  }

  function copy(path) {
    if (o.mode === 'minimal' && /^(crates|docs|scripts|src-tauri\/(src|tests|capabilities)|frontend\/src\/(features|app|shared))(\/|$)/.test(path)) return
    const from = join(root, path)
    const stat = lstatSync(from)
    if (stat.isSymbolicLink()) throw Error('模板源码中不应包含链接 ' + path)
    if (path === 'frontend/src/features/creator' || path === 'src-tauri/src/creator.rs') return
    if (!o.example && /(^|\/)text_stats($|\.)/.test(path)) return
    if (stat.isDirectory()) {
      for (const entry of readdirSync(from)) {
        if (!entry.startsWith('.') && entry !== 'node_modules') copy(path + '/' + entry)
      }
    } else if (stat.isFile() && (path === 'LICENSE' || /\.(toml|rs|ts|css|vue|svg|html|json|mjs|md|lock|yml|gitignore|tpl)$/.test(path))) {
      mkdirSync(dirname(dest(path)), { recursive: true })
      copyFileSync(from, dest(path))
    }
  }
  for (const file of ['.gitignore', 'LICENSE', 'frontend/modules.json', 'scripts/edits.mjs', 'scripts/add.mjs', 'scripts/templates', 'scripts/contracts.mjs', 'scripts/upgrade.mjs', 'scripts/check.mjs', 'docs/MODULES.md', 'Cargo.toml', 'Cargo.lock', 'package.json', 'package-lock.json',
    'frontend/index.html', 'frontend/src', 'frontend/package.json', 'frontend/tsconfig.json', 'frontend/vite.config.ts',
    'src-tauri/src', 'src-tauri/tests', 'src-tauri/capabilities', 'src-tauri/Cargo.toml', 'src-tauri/tauri.conf.json', 'src-tauri/build.rs',
    'crates/app-core/Cargo.toml', 'crates/app-core/src', 'scripts/release.mjs', 'scripts/artifacts.mjs', 'scripts/r2.mjs', 'scripts/channels.mjs', 'scripts/github.mjs',
    'scripts/platforms.mjs', 'scripts/release.test.mjs', 'scripts/version.mjs', 'scripts/version.test.mjs',
    'docs/R2-UPDATES.md', 'docs/RELEASE.md', 'docs/DESKTOP.md', 'docs/UI.md', 'docs/SERVICES.md',
    'docs/RELIABILITY.md', 'docs/BRANDING.md',
    '.github/workflows/release.yml']) copy(file)
  writeJson(dest('desktop-targets.json'), { platform:o.platform })
  if (o.platform !== 'macos') copy('.github/workflows/windows.yml')
  if (o.platform !== 'windows') {
    copy('.github/workflows/macos.yml')
    copy('src-tauri/tauri.macos.conf.json')
    if (o.mode !== 'minimal') copy('scripts/mac-smoke.mjs')
  }
  const edit = (file, fn) => writeFileSync(dest(file), fn(read(dest(file))))
  const configure = (file, fn) => {
    const obj = json(dest(file))
    fn(obj)
    writeJson(dest(file), obj)
  }
  if (o.platform !== 'macos') edit('.github/workflows/windows.yml', text => text.split('  # Generated projects omit')[0].trimEnd() + '\n')
  const ui = o.name + '-frontend'
  configure('package.json', pkg => {
    pkg.name = o.name
    delete pkg.scripts.modules
    delete pkg.scripts.create
    delete pkg.scripts['test:unit']
    delete pkg.scripts['test:matrix']
    delete pkg.scripts['test:create']
  })
  configure('frontend/package.json', pkg => { pkg.name = ui })
  configure('package-lock.json', lock => {
    lock.name = lock.packages[''].name = o.name
    lock.packages.frontend.name = ui
    lock.packages['node_modules/' + ui] = lock.packages['node_modules/skeleton-frontend']
    if (ui !== 'skeleton-frontend') delete lock.packages['node_modules/skeleton-frontend']
  })
  configure('src-tauri/tauri.conf.json', cfg => {
    cfg.productName = cfg.app.windows[0].title = o.product
    cfg.identifier = o.id
    if (o.platform === 'macos') cfg.bundle.targets = ['app','dmg']
    if (o.display.effect !== 'none') {
      if (o.platform === 'both') {
        configure('src-tauri/tauri.macos.conf.json', mac => { mac.app = structuredClone(cfg.app) })
      }
      cfg.app.windows[0].transparent = true
      cfg.app.windows[0].windowEffects = { effects:[o.display.effect] }
    }
  })
  const workspace = parse(read(dest('Cargo.toml')))
  const templateVersion = workspace.workspace.package.version
  workspace.workspace.package.version = o.version
  writeFileSync(dest('Cargo.toml'), stringify(workspace))
  const desktop = parse(read(dest('src-tauri/Cargo.toml')))
  const original = desktop.package.name
  desktop.package.name = o.name
  desktop.features.default = o.modules
  desktop.lib = { name: 'desktop_app' }
  writeFileSync(dest('src-tauri/Cargo.toml'), stringify(desktop))
  edit('Cargo.lock', text => {
    const lock = parse(text)
    for (const pkg of lock.package) {
      if (pkg.source || ![original, 'app-core'].includes(pkg.name)) continue
      if (pkg.name === original) pkg.name = o.name
      pkg.version = o.version
    }
    lock.package.sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))
    return '# This file is automatically @generated by Cargo.\n' + stringify(lock)
  })
  if (o.mode !== 'minimal') writeFileSync(dest('src-tauri/src/main.rs'), read(join(root, 'scripts/templates/main.rs.tpl')))
  if (o.mode !== 'minimal') for (const file of ['frontend/src/app/pages.ts', 'src-tauri/src/lib.rs', 'src-tauri/src/commands/mod.rs', 'crates/app-core/src/lib.rs']) {
    edit(file, text => sections(text, o.example))
  }
  writeJson(dest('template.json'), { version: templateVersion, modules: o.modules, example: !!o.example })
  const mark = 'frontend/src/assets/mark' + (o.icon ? extname(o.icon).toLowerCase() : '.svg')
  if (o.icon) copyFileSync(o.icon, dest(mark))
  else edit(mark, svg => svg.replace('#5454db', accents[o.accent]?.[0] || o.accent))
  writeJson(dest('frontend/display.json'), o.display)
  writeJson(dest('frontend/brand.json'), {
    icon: 'mark' + extname(mark), accent: o.accent, splash: !o['no-splash'],
    tagline: o['no-splash'] ? '' : o.tagline.trim(),
  })
  run(process.execPath, [cli, 'icon', mark, '-o', 'src-tauri/icons'], true)
  const release = o.release
  writeFileSync(dest('CHANGELOG.md'), '# 更新日志\n\n## [未发布]\n\n## [' + o.version + ']\n\n- ' + o.product + ' 首次发布。\n')
  if (o.mode === 'full') writeFileSync(dest('README.md'), [
    '# ' + o.product, '', '使用边界见 [LICENSE](LICENSE)。开发工具说明见 [模块指南](docs/MODULES.md)。', '', '应用标识 ' + o.id + '，来源模板版本 ' + templateVersion + '。', '',
    '运行 npm ci 后使用 npm run dev 启动桌面应用。npm run web 可单独调试前端。', '',
    '在 frontend/brand.json 修改主题色和启动页，参见[品牌与图标](docs/BRANDING.md)。', '',
    '在 frontend/src/app/pages.ts 注册页面，参见[界面组件与示例](docs/UI.md)。核心逻辑放在 crates/app-core，命令在 src-tauri/src/lib.rs 注册。', '',
    '桌面模块选择见 src-tauri/Cargo.toml。使用方式见 [桌面模块](docs/DESKTOP.md) 和 [业务基础设施](docs/SERVICES.md)。', '',
    '使用 cargo test --workspace 检查 Rust，npm run build 构建本地安装包。参见[安全模式与诊断](docs/RELIABILITY.md)。', '',
    '使用 npm run release:plan 预览版本与更新说明。参见 [自动发布](docs/RELEASE.md) 和 [R2 配置](docs/R2-UPDATES.md)。', '',
  ].join('\n'))
  const npm = args => {
    if (process.env.npm_execpath) run(process.execPath, [process.env.npm_execpath, ...args])
    else if (process.platform === 'win32') run('cmd.exe', ['/d', '/c', 'npm', ...args])
    else run('npm', args)
  }
  specialize({ o, dir, dest, edit, configure, desktop, workspace, catalog, run, npm })
  if (o.mode !== 'minimal') {
    run(process.execPath, [join(root, 'scripts/contracts.mjs')])
    run(process.execPath, [join(root, 'scripts/upgrade.mjs'), '--init'])
  }
  if (o.git) run('git', ['init', '-b', 'main'])
  if (!o['skip-check']) {
    npm(['ci', '--no-audit', '--no-fund'])
    npm(['run', 'build:web'])
    run('cargo', ['check', '--workspace', '--locked'])
  }
  if (o.keygen) {
    mkdirSync(dirname(key), { recursive: true })
    console.log('私钥保存在 ' + key + '，请设置口令并安全备份。')
    if (o.password) {
      // Run the native CLI binding in this process. The password stays out of process arguments.
      const { run: signer } = await import('@tauri-apps/cli')
      await signer(['signer', 'generate', '--ci', '--password', o.password, '-w', key], 'tauri')
      o.password = undefined
    } else run(process.execPath, [cli, 'signer', 'generate', '-w', key])
    release.pubkey = read(key + '.pub').trim()
  }
  if (o.mode === 'full' || o.modules.includes('updater')) writeJson(dest('release.json'), release)
  record(dir, o)
}

const desktop = process.argv.length === 3 && process.argv[2] === '--desktop'
try {
  const args = process.argv.slice(2)
  const o = desktop ? JSON.parse(readFileSync(0, 'utf8')) : args.length ? parseArgs({ options }).values : await ask()
  if (desktop) {
    o['skip-check'] = true
    if (o.keygen && !o.password?.trim()) throw invalid('请设置签名口令')
  }
  if (o.help) console.log('npm run create -- --name my-tool [--mode minimal|selected|full] [--platform windows|macos|both] [--product 名称] [--id com.example.tool] [--version 0.1.0] [--dir 目录] [--example] [--modules all|none|逗号分隔列表] [--accent indigo|ocean|jade|berry|#RRGGBB] [--layout sidebar|top|single] [--home auto|home|settings|模块页] [--density compact|normal|spacious] [--radius 0-24] [--titlebar native|custom] [--effect none|mica|acrylic] [--tagline 副标题] [--no-splash] [--icon 路径] [--github-repo owner/repo] [--r2-url HTTPS目录] [--static-url HTTPS目录] [--primary github|r2|custom] [--keygen] [--git] [--skip-check]')
  else {
    o.product ||= o.name
    o.id ||= 'com.example.' + o.name
    o.version ||= '0.1.0'
    o.accent ||= 'blue'
    o.tagline ??= ''
    if (!o.name) throw Error('请提供 --name')
    try { validate(o) }
    catch (cause) { throw invalid(cause.message) }
    await scaffold(o)
  }
} catch (err) {
  if (desktop) {
    const message = err.message
    console.error(message.startsWith('已有同名密钥') ? 'KEY_EXISTS'
      : message.startsWith('目标目录已存在') ? 'EXISTS'
      : err.invalid ? 'INVALID' : 'CREATE_FAILED')
  } else console.error(err.message)
  process.exitCode = 1
}
