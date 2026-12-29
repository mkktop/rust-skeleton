// Re-render two trusted template configurations outside the project. Only the difference
// between them is eligible for application, even if template.json has been edited.
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { parse } from 'smol-toml'
import { closure, digest } from './scaffold.mjs'

const [project, action, list, flag, ...rest] = process.argv.slice(2)
if (!list || !['add','remove'].includes(action) || (flag && flag !== '--apply') || rest.length) {
  throw Error('npm run modules -- <项目路径> add|remove tray,sqlite [--apply]')
}
const root = realpathSync(project)
const json = path => JSON.parse(readFileSync(path))
function local(path) {
  let file = root
  for (const segment of path.split('/')) {
    file = join(file, segment)
    if (lstatSync(file, { throwIfNoEntry:false })?.isSymbolicLink()) throw Error('拒绝操作链接 ' + file)
  }
  return file
}
const meta = json(local('template.json'))
if (!meta.options || !meta.managed) throw Error('项目缺少模块基线，请使用新版模板重新生成参考项目，手动合并。')
const graph = parse(readFileSync('src-tauri/Cargo.toml','utf8')).features
delete graph.default
const ids = list.split(',').map(id => id.trim())
const requested = new Set(meta.modules)
for (const id of [...requested, ...ids]) if (!Object.hasOwn(graph,id)) throw Error('未知模块 ' + id)
for (const id of ids) {
  if (action === 'add') requested.add(id)
  else requested.delete(id)
}
if (action === 'remove') {
  const remaining = closure(graph,requested)
  for (const id of ids) if (remaining.has(id)) {
    const parents = [...requested].filter(key => closure(graph,[key]).has(id))
    throw Error(id + ' 仍被以下模块依赖，请一起移除 ' + parents.join(', '))
  }
}
const release = existsSync(local('release.json')) ? json(local('release.json')) : {}
// Channels chosen at creation decide which release tools exist. release.json may be edited later.
const channels = meta.options.release ?? release
if (!requested.has('updater') && ids.includes('updater') &&
    (release.pubkey || release.baseUrl || release.github || release.customUrl)) {
  throw Error('更新器已有发布配置，请备份并清空 release.json 中的更新源和公钥后再移除。')
}

// Edits made by the template's own commands are not conflicts. "detach" removes added pages and
// version bumps so a file can be compared with its baseline, "attach" applies them to new contents.
const text = path => existsSync(local(path)) ? readFileSync(local(path),'utf8').replaceAll('\r\n','\n') : ''
const workspace = text('Cargo.toml') ? parse(text('Cargo.toml')).workspace?.package?.version : undefined
const handlers = /^[ \t]*commands::page_(\w+)::summarize_\1,\n/gm
const pageModules = /^\/\/ Page: [a-z0-9-]+\npub mod page_\w+;\n/gm
const commands = (text('src-tauri/src/lib.rs').match(handlers) ?? []).join('')
const registries = ['src-tauri/src/commands/mod.rs','crates/app-core/src/lib.rs']
const core = '\n[dependencies.app-core]\npath = "../crates/app-core"\n'
function lock(source, version, link) {
  return source.replace(/^\[\[package\]\]\n(?:[^\n]+\n)+/gm, block => {
    const name = block.match(/^name = "([^"]+)"$/m)?.[1]
    if (![meta.options.name,'app-core'].includes(name) || /^source = /m.test(block)) return block
    block = block.replace(/^version = .*$/m, 'version = "' + version + '"')
    if (name === 'app-core' || link === undefined) return block
    block = block.replace(' "app-core",\n','')
    return link ? block.replace('dependencies = [\n','dependencies = [\n "app-core",\n') : block
  })
}
const linked = source => / "app-core",\n/.test(source)
function detach(path, source, base) {
  if (path === 'Cargo.lock') return lock(source, meta.options.version, commands ? linked(base) : undefined)
  if (!commands) return source
  if (path === 'src-tauri/src/lib.rs') return source.replace(handlers,'')
  if (registries.includes(path)) {
    source = source.replace(pageModules,'')
    return source.trim() === base.trim() ? base : source
  }
  if (path === 'src-tauri/Cargo.toml' && !base.includes(core) && source.endsWith(core)) return source.slice(0,-core.length)
  return source
}
function attach(path, source) {
  if (path === 'Cargo.lock') return lock(source, workspace ?? meta.options.version, commands ? true : undefined)
  if (!commands) return source
  if (path === 'src-tauri/src/lib.rs') return source.replace(/^[ \t]*\/\/ pages:commands$/m, marker => commands + marker)
  if (registries.includes(path)) return (source.trimEnd() + '\n').trimStart() + (text(path).match(pageModules) ?? []).join('')
  if (path === 'src-tauri/Cargo.toml' && !parse(source).dependencies['app-core']) return source.trimEnd() + '\n' + core
  return source
}
const notes = /^(README|AGENTS|CHANGELOG)\.md$/
const temp = mkdtempSync(join(realpathSync(tmpdir()),'modules-'))
function render(name, modules, mode, { github, baseUrl, customUrl, primary } = {}) {
  const dir = join(temp,name)
  const { name:slug, product, id, version, platform, accent, tagline, display } = meta.options
  const spec = {
    dir, name:slug, product, id, version, platform, accent, tagline, display, mode,
    icon:meta.options.png ? 'src-tauri/icons/icon.png' : undefined,
    'no-splash':!!meta.options['no-splash'], example:!!meta.example, modules:modules.join(',') || 'none',
    'github-repo':github, 'r2-url':baseUrl, 'static-url':customUrl, primary,
  }
  execFileSync(process.execPath,['scripts/create.mjs','--desktop'], { input:JSON.stringify(spec), stdio:['pipe','pipe','inherit'] })
  return json(join(dir,'template.json'))
}

try {
  const original = meta.originalMode ?? meta.mode
  const mode = original === 'minimal' && requested.size ? 'selected' : original
  const before = render('before',meta.modules,meta.mode,channels)
  const next = render('after',[...requested],mode,requested.has('updater') ? channels : {})
  next.originalMode = original
  const changes = new Map()
  const conflicts = []
  const kept = []
  const seen = new Map()
  for (const path of new Set([...Object.keys(before.managed), ...Object.keys(next.managed)])) {
    if (before.managed[path] === next.managed[path]) {
      // Keep the actual old baseline for unchanged, possibly customized files.
      if (meta.managed[path]) next.managed[path] = meta.managed[path]
      if (meta.files?.[path] && next.files) next.files[path] = meta.files[path]
      continue
    }
    const file = local(path)
    const old = existsSync(file) ? readFileSync(file) : null
    seen.set(path, old ? digest(old) : undefined)
    // Settings and notes belong to the project. Removal of release.json was checked above.
    if (path === 'release.json' && (old || !next.managed[path])) {
      if (!next.managed[path] && old) changes.set(path,null)
      continue
    }
    const base = join(temp,'before',path)
    const current = old && next.managed[path] && existsSync(base)
      ? digest(detach(path,text(path),readFileSync(base,'utf8').replaceAll('\r\n','\n'))) : seen.get(path)
    if (seen.get(path) === next.managed[path] && before.managed[path] !== undefined) continue
    if (current !== before.managed[path]) {
      if (old && notes.test(path)) {
        // Keep the edited copy and its old baseline.
        if (meta.managed[path]) next.managed[path] = meta.managed[path]
        kept.push(path)
      } else conflicts.push(path)
      continue
    }
    changes.set(path, next.managed[path] ? Buffer.from(attach(path,readFileSync(join(temp,'after',path),'utf8'))) : null)
  }
  console.log('将启用', next.enabled.join(', ') || '无')
  for (const [path,data] of changes) console.log(data ? '写入' : '删除',path)
  for (const path of kept) console.log('保留已编辑的',path)
  if (conflicts.length) throw Error('以下文件与生成基线不同，未修改项目\n' + conflicts.join('\n'))
  if (flag === '--apply') {
    changes.set('template.json',Buffer.from(JSON.stringify(next,null,2) + '\n'))
    const saved = new Map()
    try {
      for (const [path,data] of changes) {
        const file = local(path)
        const old = existsSync(file) ? readFileSync(file) : null
        if (path !== 'template.json' && (old ? digest(old) : undefined) !== seen.get(path)) throw Error('文件已变更 ' + path)
        if (data) {
          mkdirSync(dirname(file),{ recursive:true })
          if (!old) {
            writeFileSync(file,data,{ flag:'wx' })
            saved.set(file,null)
            continue
          }
        }
        saved.set(file,old)
        if (data) writeFileSync(file,data)
        else rmSync(file)
      }
    } catch (error) {
      for (const [file,old] of [...saved].reverse()) {
        if (old) writeFileSync(file,old)
        else rmSync(file,{ force:true })
      }
      throw error
    }
    for (const [path,data] of changes) {
      if (data) continue
      // Only remove directories made empty by the operation. Never recurse over user files.
      for (let dir = dirname(local(path)); dir !== root; dir = dirname(dir)) {
        try { rmdirSync(dir) } catch { break }
      }
    }
    console.log('模块已更新，请在项目中运行 npm ci 和 npm run check。')
  } else console.log('仅预览，添加 --apply 后执行。')
} finally {
  rmSync(temp,{ recursive:true, force:true, maxRetries:4 })
}
