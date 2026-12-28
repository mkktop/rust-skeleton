import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { parse } from 'smol-toml'
import { withEdits } from './edits.mjs'
const [kind, id, zh, en] = process.argv.slice(2)
if (kind !== 'page' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id ?? '') || id.length > 48 ||
  /^(con|prn|aux|nul|com\d|lpt\d|creator|text-stats)$/.test(id)) throw Error('npm run add -- page my-page 中文名称 "Page title"')
const slug = id.replaceAll('-', '_')
const name = id.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join('')
const base = 'frontend/src/features/' + id
const read = path => readFileSync(path, 'utf8')
const tpl = file => read('scripts/templates/' + file + '.tpl').replaceAll('{{name}}', name).replaceAll('{{slug}}', slug)
const files = {
  [base + '/' + name + '.vue']: tpl('page.vue'),
  [base + '/api.ts']: tpl('api.ts'),
  [base + '/types.ts']: 'export type Summary = number\n',
  [base + '/use' + name + '.ts']: tpl('use.ts'),
  ['crates/app-core/src/page_' + slug + '.rs']: tpl('logic.rs'),
  ['src-tauri/src/commands/page_' + slug + '.rs']: tpl('command.rs'),
}
if (existsSync(base) || Object.keys(files).some(existsSync)) throw Error('页面已存在，未覆盖')
function insert(file, marker, code) {
  const parts = read(file).split(marker)
  if (parts.length !== 2) throw Error('缺少唯一注册位置 ' + file)
  return parts[0] + code + marker + parts[1]
}
const pages = 'frontend/src/app/pages.ts'
const lib = 'src-tauri/src/lib.rs'
const entry = '{ title: ' + JSON.stringify(zh || name) + ', titleEn: ' + JSON.stringify(en || name) +
  ", component: defineAsyncComponent(() => import('../features/" + id + '/' + name + ".vue')), icon: 'M4 4h16v16H4zM8 9h8M8 14h6' },\n  "
const edits = {
  [pages]: insert(pages, '// pages:entries', entry),
  [lib]: insert(lib, '// pages:commands', 'commands::page_' + slug + '::summarize_' + slug + ',\n                '),
}
for (const path of ['crates/app-core/src/lib.rs', 'src-tauri/src/commands/mod.rs']) {
  const current = read(path).trimEnd()
  edits[path] = (current ? current + '\n' : '') + '// Page: ' + id + '\npub mod page_' + slug + ';\n'
}
// The empty shell has no business dependency until it registers its first command.
const manifest = 'src-tauri/Cargo.toml'
const cargo = read(manifest)
const linkCore = !parse(cargo).dependencies['app-core']
if (linkCore) edits[manifest] = cargo.trimEnd() + '\n\n[dependencies.app-core]\npath = "../crates/app-core"\n'
mkdirSync(base)
const created = []
try {
  withEdits(edits, () => {
    for (const [file, data] of Object.entries(files)) {
      writeFileSync(file, data, { flag: 'wx' })
      created.push(file)
    }
    if (linkCore) execFileSync('cargo',['update','--workspace','--offline'], { stdio:'inherit' })
  })
  console.log('已注册 ' + base)
} catch (error) {
  for (const file of created) rmSync(file)
  rmSync(base, { recursive: true })
  throw error
}
