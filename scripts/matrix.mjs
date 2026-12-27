import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, readdirSync, rmSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

// Windows TEMP may be an 8.3 path. Keep npm, Vite and Tauri on the same canonical path.
const tempRoot = realpathSync.native(process.env.RUNNER_TEMP || tmpdir())
const env = { ...process.env, CARGO_TARGET_DIR: resolve('target') }
const presets = ['none','recommended','all']
const selected = process.argv[2]
if (selected && !presets.includes(selected)) throw Error('Invalid preset')
for (const preset of selected ? [selected] : presets) {
  const parent = mkdtempSync(join(tempRoot,'skeleton-ci-'))
  const cwd = join(parent, 'matrix-' + preset)
  const run = (command, ...args) => execFileSync(command,args,{ env,cwd,stdio:'inherit' })
  const npm = (...args) => run(process.execPath,process.env.npm_execpath,...args)
  try {
    const flags = preset === 'recommended' ? [] : ['--modules',preset]
    if (preset === 'all') flags.push('--example','--layout','top','--home','home','--effect','mica','--titlebar','custom')
    execFileSync(process.execPath,['scripts/create.mjs','--skip-check','--dir',cwd,'--name','matrix-' + preset,...flags],{stdio:'inherit'})
    npm('ci','--no-audit','--no-fund')
    npm('run','add','--','page','downloads','下载列表','Downloads')
    run('cargo','fmt','--all','--check')
    npm('run','check')
    npm('run','build:web')
    const assets = readdirSync(join(cwd,'frontend/dist/assets'))
    if (preset === 'none') assert.ok(!assets.some(f => /^(Logs|FileTasks|ServicesPanel|Connection|Storage|Center|Companion)-/.test(f)),assets.join(' '))
    assert.ok(readFileSync(join(cwd,'src-tauri/src/lib.rs'),'utf8').includes('summarize_downloads'))
    run('cargo','check','--locked','--workspace','--all-targets',...(env.CHECK_TARGET ? ['--target',env.CHECK_TARGET] : []))
    run('cargo','test','-p','app-core','--all-features','--locked')
    if (process.platform === 'win32') npm('run','build','--','--no-bundle','--','--locked')
  } finally { rmSync(parent,{recursive:true,force:true,maxRetries:5}) }
}
