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
if (!requested.has('updater') && ids.includes('updater') &&
    (release.pubkey || release.baseUrl || release.github || release.customUrl)) {
  throw Error('更新器已有发布配置，请备份并清空 release.json 中的更新源和公钥后再移除。')
}
const temp = mkdtempSync(join(realpathSync(tmpdir()),'modules-'))
function render(name, modules, mode) {
  const dir = join(temp,name)
  const { name:slug, product, id, version, platform, accent, tagline, display } = meta.options
  const spec = {
    dir, name:slug, product, id, version, platform, accent, tagline, display, mode,
    icon:meta.options.png ? 'src-tauri/icons/icon.png' : undefined,
    'no-splash':!!meta.options['no-splash'], example:!!meta.example, modules:modules.join(',') || 'none',
    'github-repo':release.github, 'r2-url':release.baseUrl, 'static-url':release.customUrl, primary:release.primary,
  }
  execFileSync(process.execPath,['scripts/create.mjs','--desktop'], { input:JSON.stringify(spec), stdio:['pipe','pipe','inherit'] })
  return json(join(dir,'template.json'))
}

try {
  const original = meta.originalMode ?? meta.mode
  const mode = original === 'minimal' && requested.size ? 'selected' : original
  const before = render('before',meta.modules,meta.mode)
  const next = render('after',[...requested],mode)
  next.originalMode = original
  const changes = new Map()
  const conflicts = []
  for (const path of new Set([...Object.keys(before.managed), ...Object.keys(next.managed)])) {
    if (before.managed[path] === next.managed[path]) {
      // Keep the actual old baseline for unchanged, possibly customized files.
      if (meta.managed[path]) next.managed[path] = meta.managed[path]
      if (meta.files?.[path] && next.files) next.files[path] = meta.files[path]
      continue
    }
    const file = local(path)
    const current = existsSync(file) ? digest(readFileSync(file)) : undefined
    if (current === next.managed[path] && before.managed[path] !== undefined) continue
    if (current !== meta.managed[path] || current !== before.managed[path]) {
      conflicts.push(path)
      continue
    }
    const contents = next.managed[path] ? readFileSync(join(temp,'after',path)) : null
    changes.set(path,contents)
  }
  console.log('将启用', next.enabled.join(', ') || '无')
  for (const [path,data] of changes) console.log(data ? '写入' : '删除',path)
  if (conflicts.length) throw Error('以下文件与生成基线不同，未修改项目\n' + conflicts.join('\n'))
  if (flag === '--apply') {
    changes.set('template.json',Buffer.from(JSON.stringify(next,null,2) + '\n'))
    const saved = new Map()
    try {
      for (const [path,data] of changes) {
        const file = local(path)
        const old = existsSync(file) ? readFileSync(file) : null
        if (path !== 'template.json' && (old ? digest(old) : undefined) !== meta.managed[path]) throw Error('文件已变更 ' + path)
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
