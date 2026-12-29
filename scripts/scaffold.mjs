import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { stringify } from 'smol-toml'
import { minimal } from './minimal.mjs'
import { trimSources } from './trim.mjs'

export function closure(features, requested) {
  const enabled = new Set(requested)
  for (const key of enabled) {
    for (const dep of features[key]) if (Object.hasOwn(features, dep)) enabled.add(dep)
  }
  return enabled
}

function releaseTools({ dest, edit, configure, o, has, remove }) {
  const release = has('updater')
  const { baseUrl, github, customUrl } = o.release
  const configurable = o.mode === 'full' || !(baseUrl || github || customUrl)
  const r2 = release && (configurable || !!baseUrl)
  const gh = release && (configurable || !!github)
  if (!r2) remove('scripts/r2.mjs','docs/R2-UPDATES.md')
  if (!gh) remove('scripts/github.mjs')
  if (!gh || !r2) remove('scripts/release.test.mjs')
  if (!release) {
    remove('CHANGELOG.md','docs/RELEASE.md','src-tauri/tests/release.rs','.github/workflows/release.yml',
      ...['artifacts','channels','platforms','mac-smoke','release','version','version.test'].map(k => 'scripts/' + k + '.mjs'))
  } else if (!configurable) {
    edit('.github/workflows/release.yml', source => {
      for (const job of [!gh && 'publish_github', !r2 && 'publish'].filter(Boolean)) {
        source = source.replace(new RegExp('^  ' + job + ':[\\s\\S]*?(?=^  \\w|$(?![\\s\\S]))','m'), '')
          .replace(new RegExp('^      ' + job + ':\\r?\\n(?:        .*\\r?\\n)+','m'),'')
      }
      if (!gh && !r2) source = source.replace(/^    inputs:\s*$/m,'')
      if (!r2) source = source.replace(/^  UPDATE_BASE_URL:.*\n/m,'')
      if (!customUrl) source = source.replace(/^  UPDATE_STATIC_URL:.*\n/m,'')
      if (!gh) source = source.replace(/^  UPDATE_GITHUB_REPOSITORY:.*\n/m,'')
      return source.trimEnd() + '\n'
    })
    edit('scripts/release.mjs', source => {
      if (!r2) source = source.replace(/^  r2: .*?\n/m, '')
      if (!gh) source = source.replace(/^  github: .*?\n/m, '')
      return source
    })
    // Only configured providers may be used by release commands, including via CI env vars.
    const allowed = [gh && 'github',r2 && 'r2',customUrl && 'custom'].filter(Boolean)
    edit('docs/RELEASE.md', source => '本项目仅生成 ' + allowed.join('、') + ' 渠道。下文仅适用已生成渠道的步骤。\n\n' + source)
    edit('scripts/channels.mjs', source => source.replace(/  return list\r?\n/,
      '  if (list.some(p => !' + JSON.stringify(allowed) + '.includes(p.id))) throw Error("未生成该更新渠道")\n  return list\n'))
    if (o.platform !== 'windows' && !gh) {
      edit('scripts/mac-smoke.mjs', src => src.replace("UPDATE_GITHUB_REPOSITORY:'example/test-app', UPDATE_PRIMARY:'github'",
        r2 ? "UPDATE_BASE_URL:'https://example.org/test-app/', UPDATE_PRIMARY:'r2'" :
          "UPDATE_STATIC_URL:'https://example.org/test-app/', UPDATE_PRIMARY:'custom'"))
    }
  }
  configure('package.json', pkg => {
    delete pkg.devDependencies.vitest
    if (!r2) delete pkg.devDependencies['@aws-sdk/client-s3']
    if (!release) {
      delete pkg.devDependencies.semver
      for (const name of Object.keys(pkg.scripts)) if (name.includes('release')) delete pkg.scripts[name]
    } else if (!gh || !r2) pkg.scripts['test:release'] = 'node --test scripts/version.test.mjs'
  })
  for (const os of ['windows','macos']) {
    const file = '.github/workflows/' + os + '.yml'
    if (!existsSync(dest(file))) continue
    edit(file, source => {
      const omit = ['Test template desktop generator','Test desktop UI in Edge']
      if (!o.modules.includes('updater')) omit.push('Exercise a signed app update')
      if (!has('credentials')) omit.push('Exercise native Keychain')
      return source.split(/(?=^      - )/m).filter(step =>
        !omit.some(title => step.startsWith('      - name: ' + title)) &&
        !/^      - run: npm run test:(create|unit)/.test(step) &&
        (release || !/^      - run: npm run (test:release|release:plan)/.test(step))).join('')
    })
  }
}

export function specialize(ctx) {
  const { o, dest, edit, configure, catalog, desktop, run, npm } = ctx
  const enabled = closure(desktop.features, o.modules)
  const has = key => o.mode === 'full' || enabled.has(key)
  const remove = (...files) => files.forEach(file => rmSync(dest(file), { recursive:true, force:true }))
  const context = { ...ctx, has, remove }
  releaseTools(context)
  configure('frontend/package.json', pkg => { delete pkg.dependencies.zod })
  delete desktop.dependencies.base64
  if (o.mode === 'minimal') minimal(context)
  else if (o.mode === 'selected') trimSources(context)
  writeFileSync(dest('src-tauri/Cargo.toml'), stringify(desktop))

  const names = catalog.features.filter(([id]) => enabled.has(id)).map(([id,zh]) => zh + ' (' + id + ')')
  const bare = o.mode === 'minimal'
  const guide = [
    '# ' + o.product, '',
    '应用标识 ' + o.id + '。使用边界见 [LICENSE](LICENSE)。', '',
    '生成模式 ' + o.mode + '，目标平台 ' + o.platform + '。' ,
    names.length ? '启用的模块包括 ' + names.join('、') + '。' : '没有启用可选模块。', '',
    '使用 npm ci 安装依赖，npm run web 预览界面，npm run dev 启动桌面程序。',
    '提交前运行 npm run check、npm run build:web 和 cargo test --workspace --locked。使用 npm run build 打包。', '',
    bare ? '界面入口在 frontend/src/App.vue，桌面入口在 src-tauri/src/main.rs。' :
      '在 frontend/src/app/pages.ts 注册页面，在 src-tauri/src/lib.rs 注册命令。业务逻辑放在 crates/app-core。修改 IPC 类型后运行 npm run contracts。',
    '只开放业务需要的 Tauri 权限。不要把密钥或口令写进代码和日志。',
    'template.json 记录生成配置与文件摘要。请在原模板仓库运行 npm run modules -- <项目目录> add|remove <模块列表> 预览变更。', '',
  ].join('\n')
  writeFileSync(dest('AGENTS.md'), guide)
  if (o.mode !== 'full') {
    remove('docs/DESKTOP.md','docs/SERVICES.md','docs/MODULES.md')
    if (!has('diagnostics')) remove('docs/RELIABILITY.md')
    // Omitted guides leave plain text instead of dead links.
    for (const name of existsSync(dest('docs')) ? readdirSync(dest('docs')) : []) {
      edit('docs/' + name, source => source.replace(/\[([^\]]+)\]\(([\w./-]+\.md)(?:#[^)]*)?\)/g,
        (link, title, path) => existsSync(join(dest('docs'),path)) ? link : title))
    }
    for (const item of readdirSync(dest('src-tauri/icons'))) {
      if (/^(android|ios|Square.*|StoreLogo.png)$/.test(item)) remove('src-tauri/icons/' + item)
    }
    if (o.icon?.toLowerCase().endsWith('.png')) remove('frontend/src/assets/mark.svg')
    if (o.platform === 'windows') remove('src-tauri/icons/icon.icns')
    writeFileSync(dest('README.md'), guide + (bare ? '' :
      '\n- [界面开发](docs/UI.md)\n- [品牌与图标](docs/BRANDING.md)\n' +
      (has('diagnostics') ? '- [诊断](docs/RELIABILITY.md)\n' : '') +
      (has('updater') ? '- [在线更新](docs/RELEASE.md)\n' : '')))
  }
  configure('template.json', meta => {
    meta.mode = o.mode
    meta.enabled = [...enabled]
  })
  // Resolve only from the template's pinned versions whenever possible.
  npm(['install','--package-lock-only','--ignore-scripts','--offline','--no-audit','--no-fund'])
  try { run('cargo', ['update','--workspace','--offline'], true) }
  catch { run('cargo', ['update','--workspace']) }
  if (o.mode === 'selected') run('cargo', ['fmt','--all'])
}

export const digest = data => createHash('sha256').update(data.toString().replaceAll('\r\n','\n')).digest('hex')
export function record(dir, o) {
  const file = join(dir,'template.json')
  const meta = JSON.parse(readFileSync(file))
  const { pubkey, ...release } = o.release
  meta.options = { name:o.name, product:o.product, id:o.id, version:o.version, platform:o.platform,
    png:!!o.icon?.toLowerCase().endsWith('.png'), accent:o.accent, tagline:o.tagline, 'no-splash':!!o['no-splash'], display:o.display, release }
  meta.managed = {}
  function visit(rel) {
    for (const item of readdirSync(join(dir,rel),{ withFileTypes:true })) {
      const path = rel + item.name
      if (['template.json','.git','node_modules','target','frontend/dist','src-tauri/gen','src-tauri/icons'].includes(path)) continue
      if (item.name === 'node_modules') continue
      if (item.isDirectory()) visit(path + '/')
      else if (item.isFile() && !path.startsWith('frontend/src/assets/')) meta.managed[path] = digest(readFileSync(join(dir,path)))
    }
  }
  visit('')
  writeFileSync(file, JSON.stringify(meta,null,2) + '\n')
}
