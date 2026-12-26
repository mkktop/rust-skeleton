import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, lstatSync } from 'node:fs'
import { dirname, extname, join, resolve, relative, sep } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { parseArgs } from 'node:util'
import { source } from './r2.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = join(root, 'node_modules/@tauri-apps/cli/tauri.js')
const strings = ['name', 'product', 'id', 'version', 'dir', 'r2-url', 'icon', 'modules']
const preset = 'single-instance,window-state,log-viewer'
const modules = JSON.parse(readFileSync(join(root, 'src-tauri/Cargo.toml'), 'utf8').match(/^default = (\[.*\])/m)[1])
const flags = ['example', 'keygen', 'git', 'skip-check', 'help']
const options = Object.fromEntries([...strings, ...flags].map(key => [key,
  { type: strings.includes(key) ? 'string' : 'boolean' }]))
const read = path => readFileSync(path, 'utf8')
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
    const product = await field('应用名称', name)
    const id = await field('应用标识', 'com.example.' + name)
    const version = await field('初始版本', '0.1.0')
    const dir = await field('新项目目录', resolve(root, '..', name))
    const example = await yes('保留文本统计示例')
    console.log('可选模块 ' + modules.join(', '))
    const selected = await field('模块（逗号分隔，all 全选，none 不选）', preset)
    const icon = await field('图标文件（PNG 或 SVG，留空使用默认图标）')
    const url = await field('R2 公开更新目录（HTTPS，留空暂不启用）')
    const keygen = url ? await yes('生成新的签名密钥') : false
    const git = await yes('初始化 Git 仓库')
    return { name, product, id, version, dir, example, icon, 'r2-url': url, keygen, git, modules: selected }
  } finally { input.close() }
}

const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i
function validate(o) {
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
  if (o.keygen && !o['r2-url']) throw Error('生成签名密钥前请提供 --r2-url')
  if (o['r2-url']) source(o['r2-url'])
  const selected = o.modules ?? preset
  o.modules = selected === 'all' ? modules : selected === 'none' ? [] :
    [...new Set(selected.split(',').map(s => s.trim()))]
  for (const feature of o.modules) {
    if (!modules.includes(feature)) throw Error('未知模块 ' + feature + '，可选 ' + modules.join(', '))
  }
}

function scaffold(o) {
  const dir = resolve(o.dir || join(root, '..', o.name))
  const local = relative(root, dir)
  if (['frontend', 'src-tauri', 'crates', 'scripts', '.github', 'docs', 'node_modules'].includes(local.split(sep)[0])) {
    throw Error('请选择模板源码以外的目录')
  }
  const key = join(homedir(), '.tauri', o.id + '.key')
  if (o.keygen && (existsSync(key) || existsSync(key + '.pub'))) throw Error('已有同名密钥，已停止，未覆盖文件')
  if (existsSync(dir)) throw Error('目标目录已存在，请使用新目录')
  mkdirSync(dirname(dir), { recursive: true })
  mkdirSync(dir)
  const dest = path => join(dir, path)
  function run(command, args, quiet = false) {
    const result = spawnSync(command, args, { cwd: dir, stdio: quiet ? ['inherit', 'ignore', 'pipe'] : 'inherit' })
    if (result.error) throw result.error
    if (result.status !== 0) throw Error((result.stderr?.toString() || command + ' 执行失败') + '\n请检查 ' + dir)
  }

  function copy(path) {
    const from = join(root, path)
    const stat = lstatSync(from)
    if (stat.isSymbolicLink()) throw Error('模板源码中不应包含链接 ' + path)
    if (!o.example && /(^|\/)text_stats($|\.)/.test(path)) return
    if (stat.isDirectory()) {
      for (const entry of readdirSync(from)) {
        if (!entry.startsWith('.') && entry !== 'node_modules') copy(path + '/' + entry)
      }
    } else if (stat.isFile() && /\.(toml|rs|ts|css|vue|svg|html|json|mjs|md|lock|yml|gitignore)$/.test(path)) {
      mkdirSync(dirname(dest(path)), { recursive: true })
      copyFileSync(from, dest(path))
    }
  }
  for (const file of ['.gitignore', 'Cargo.toml', 'Cargo.lock', 'package.json', 'package-lock.json',
    'frontend/index.html', 'frontend/src', 'frontend/package.json', 'frontend/tsconfig.json', 'frontend/vite.config.ts',
    'src-tauri/src', 'src-tauri/tests', 'src-tauri/capabilities', 'src-tauri/Cargo.toml', 'src-tauri/tauri.conf.json', 'src-tauri/build.rs',
    'crates/app-core/Cargo.toml', 'crates/app-core/src', 'scripts/release.mjs', 'scripts/r2.mjs',
    'scripts/release.test.mjs', 'scripts/version.mjs', 'scripts/version.test.mjs',
    'docs/R2-UPDATES.md', 'docs/RELEASE.md', 'docs/DESKTOP.md', 'docs/UI.md', 'docs/SERVICES.md',
    '.github/workflows/windows.yml', '.github/workflows/release.yml']) copy(file)
  const edit = (file, fn) => writeFileSync(dest(file), fn(read(dest(file))))
  const configure = (file, fn) => {
    const obj = json(dest(file))
    fn(obj)
    writeJson(dest(file), obj)
  }
  const ui = o.name + '-frontend'
  configure('package.json', pkg => {
    pkg.name = o.name
    delete pkg.scripts.create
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
  })
  edit('Cargo.toml', s => s.replace(/^version = ".*"/m, 'version = "' + o.version + '"'))
  edit('Cargo.lock', s => s.replace(/name = "(rust-skeleton|app-core)"\r?\nversion = "[^"]+"/g,
    (_, name) => 'name = "' + (name === 'app-core' ? name : o.name) + '"\nversion = "' + o.version + '"'))
  edit('src-tauri/Cargo.toml', s => s.replace('rust-skeleton', o.name)
    .replace(/^default = .*$/m, 'default = ' + JSON.stringify(o.modules)) + '\n[lib]\nname = "desktop_app"\n')
  edit('src-tauri/src/main.rs', s => s.replace('rust_skeleton::', 'desktop_app::'))
  edit('frontend/src/features/settings/api.ts', s => s.replace('rust-skeleton.preview', o.id + '.preview'))
  for (const file of ['frontend/index.html', 'frontend/src/app/App.vue', ...(o.example ? ['frontend/src/features/text_stats/TextStats.vue'] : [])]) {
    edit(file, s => s.replaceAll('Rust Skeleton', o.product))
  }
  if (!o.example) {
    for (const file of ['frontend/src/app/pages.ts', 'src-tauri/src/lib.rs', 'src-tauri/src/commands/mod.rs', 'crates/app-core/src/lib.rs']) {
      edit(file, s => s.split(/\r?\n/).filter(line => !/text_stats|TextStats/.test(line)).join('\n') || '\n')
    }
  }
  const mark = 'frontend/src/assets/mark' + (o.icon ? extname(o.icon).toLowerCase() : '.svg')
  if (o.icon) copyFileSync(o.icon, dest(mark))
  if (mark.endsWith('.png')) {
    for (const file of ['frontend/index.html', 'frontend/src/app/App.vue']) edit(file, s => s.replace('mark.svg', 'mark.png'))
  }
  run(process.execPath, [cli, 'icon', mark, '-o', 'src-tauri/icons'], true)
  const release = { baseUrl: o['r2-url'] ? source(o['r2-url']).href : '' }
  if (o.keygen) {
    mkdirSync(dirname(key), { recursive: true })
    console.log('私钥保存在 ' + key + '，请设置口令并安全备份。')
    run(process.execPath, [cli, 'signer', 'generate', '-w', key])
    release.pubkey = read(key + '.pub').trim()
  }
  writeJson(dest('release.json'), release)
  writeFileSync(dest('CHANGELOG.md'), '# 更新日志\n\n## [未发布]\n\n## [' + o.version + ']\n\n- ' + o.product + ' 首次发布。\n')
  const templateVersion = read(join(root, 'Cargo.toml')).match(/^version = "(.+)"/m)[1]
  writeFileSync(dest('README.md'), [
    '# ' + o.product, '', '应用标识 ' + o.id + '，来源模板版本 ' + templateVersion + '。', '',
    '运行 npm ci 后使用 npm run dev 启动桌面应用。npm run web 可单独调试前端。', '',
    '在 frontend/src/app/pages.ts 注册页面，参见[界面组件与示例](docs/UI.md)。核心逻辑放在 crates/app-core，命令在 src-tauri/src/lib.rs 注册。', '',
    '桌面模块选择见 src-tauri/Cargo.toml。使用方式见 [桌面模块](docs/DESKTOP.md) 和 [业务基础设施](docs/SERVICES.md)。', '',
    '使用 cargo test --workspace 检查 Rust，npm run build 构建本地安装包。', '',
    '使用 npm run release:plan 预览版本与更新说明。参见 [自动发布](docs/RELEASE.md) 和 [R2 配置](docs/R2-UPDATES.md)。', '',
  ].join('\n'))
  if (o.git) run('git', ['init', '-b', 'main'])
  if (!o['skip-check']) {
    const npm = args => run(process.execPath, [process.env.npm_execpath, ...args])
    npm(['ci', '--no-audit', '--no-fund'])
    npm(['run', 'build:web'])
    run('cargo', ['check', '--workspace', '--locked'])
  }
  console.log('已创建 ' + dir)
}

try {
  const args = process.argv.slice(2)
  const o = args.length ? parseArgs({ options }).values : await ask()
  if (o.help) console.log('npm run create -- --name my-tool [--product 名称] [--id com.example.tool] [--version 0.1.0] [--dir 目录] [--example] [--modules all|none|逗号分隔列表] [--icon 路径] [--r2-url HTTPS目录] [--keygen] [--git] [--skip-check]')
  else {
    o.product ||= o.name
    o.id ||= 'com.example.' + o.name
    o.version ||= '0.1.0'
    if (!o.name) throw Error('请提供 --name')
    validate(o)
    scaffold(o)
  }
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
}
