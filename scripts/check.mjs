import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { parse } from 'smol-toml'
import assert from 'node:assert/strict'
const read = path => readFileSync(path, 'utf8')
const catalog = JSON.parse(read('frontend/modules.json'))
const { features } = parse(read('src-tauri/Cargo.toml'))
const ids = catalog.features.map(([name]) => name)
assert.deepEqual(ids.toSorted(), Object.keys(features).filter(k => k !== 'default').sort())
for (const name of [...features.default, ...catalog.recommended]) assert.ok(ids.includes(name), name)
const en = JSON.parse(read('frontend/src/shared/en.json'))
for (const path of readdirSync('frontend/src', { recursive: true })) {
  if (!/\.(ts|vue)$/.test(path)) continue
  for (const [,key] of read('frontend/src/' + path).matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)) {
    assert.ok(Object.hasOwn(en,key) && en[key].trim(), path + ' missing translation ' + key)
    assert.equal(key.includes('{n}'), en[key].includes('{n}'),key)
  }
}
execFileSync(process.execPath,['scripts/contracts.mjs','--check'], { stdio:'inherit' })
console.log('Module catalog, translations and IPC types verified.')
