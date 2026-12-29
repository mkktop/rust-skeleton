// Compare two generated projects. Only update existing, untouched template source files.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync, lstatSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { withEdits } from './edits.mjs'
const read = file => readFileSync(file,'utf8')
const digest = text => createHash('sha256').update(text.replaceAll('\r\n','\n')).digest('hex')
const roots = ['frontend/src','src-tauri/src','crates/app-core/src','scripts','docs']
function snapshot(dir) {
  const files = {}
  function visit(rel) {
    const path = join(dir, rel)
    const stat = lstatSync(path)
    if (stat.isSymbolicLink()) throw Error('Unexpected link ' + rel)
    if (stat.isDirectory()) {
      for (const child of readdirSync(path)) visit(rel + '/' + child)
    } else if (/\.(vue|ts|css|rs|mjs|md|tpl|json)$/.test(rel)) files[rel] = digest(read(path))
  }
  roots.filter(root => existsSync(join(dir,root))).forEach(visit)
  return files
}
const meta = JSON.parse(read('template.json'))
const [from, apply] = process.argv.slice(2)
if (from === '--init' && !meta.files) {
  writeFileSync('template.json', JSON.stringify({ ...meta, files: snapshot('.') },null,2) + '\n')
} else {
  if (!from || !existsSync(join(from,'template.json')) || resolve(from) === resolve('.'))
    throw Error('npm run upgrade:template -- <新模板生成的同配置项目目录> [--apply]')
  const next = JSON.parse(read(join(from,'template.json')))
  if ((meta.mode ?? 'full') !== (next.mode ?? 'full') || !isDeepStrictEqual(meta.modules.toSorted(),next.modules.toSorted()) || next.example !== meta.example) throw Error('模块或示例配置不同')
  const old = snapshot('.'), fresh = snapshot(from), edits = {}
  const conflicts = []
  for (const [file, hash] of Object.entries(fresh)) {
    if (hash !== next.files[file]) throw Error('参考项目已被修改 ' + file)
    if (hash === meta.files[file]) continue
    if (!old[file] || (old[file] !== meta.files[file] && old[file] !== hash)) conflicts.push(file)
    else {
      edits[file] = read(join(from,file))
      meta.files[file] = hash
      if (meta.managed) meta.managed[file] = hash
    }
  }
  for (const file of Object.keys(meta.files)) if (!fresh[file]) conflicts.push(file)
  console.log('可同步', Object.keys(edits), '需人工合并', conflicts)
  if (apply === '--apply') {
    if (conflicts.length) throw Error('请先合并冲突，未修改文件')
    edits['template.json'] = JSON.stringify({ ...meta, version: next.version },null,2) + '\n'
    withEdits(edits, () => {})
  }
}
