import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, realpathSync, readdirSync, rmSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

// Windows TEMP may be an 8.3 path. Keep npm, Vite and Tauri on the same canonical path.
const tempRoot = realpathSync.native(process.env.RUNNER_TEMP || tmpdir())
const env = { ...process.env, CARGO_TARGET_DIR: resolve('target') }
const presets = ['none','shell','recommended','downloads','all']
const selected = process.argv[2]
if (selected && !presets.includes(selected)) throw Error('Invalid preset')
for (const preset of selected ? [selected] : presets) {
  const parent = mkdtempSync(join(tempRoot,'skeleton-ci-'))
  const cwd = join(parent, 'matrix-' + preset)
  const run = (command, ...args) => execFileSync(command,args,{ env,cwd,stdio:'inherit' })
  const npm = (...args) => run(process.execPath,process.env.npm_execpath,...args)
  try {
    const flags = preset === 'recommended' ? [] : preset === 'shell'
      ? ['--mode','selected','--modules','none'] : ['--modules',preset]
    if (preset === 'downloads') flags.push('--mode','selected')
    if (preset === 'all') flags.push('--mode','full','--github-repo','example/demo','--static-url','https://updates.example.org/demo/','--primary','github','--example','--layout','top','--home','home','--effect','mica','--titlebar','custom')
    execFileSync(process.execPath,['scripts/create.mjs','--skip-check','--dir',cwd,'--name','matrix-' + preset,...flags],{stdio:'inherit'})
    const meta = JSON.parse(readFileSync(join(cwd,'template.json'),'utf8'))
    assert.equal(meta.mode, preset === 'none' ? 'minimal' : preset === 'all' ? 'full' : 'selected')
    if (preset !== 'all') {
      for (const file of ['release.json','scripts/r2.mjs','src-tauri/src/commands/updates.rs','frontend/src/features/updates']) {
        assert.ok(!existsSync(join(cwd,file)), file)
      }
    }
    npm('ci','--no-audit','--no-fund')
    if (preset !== 'none') npm('run','add','--','page','downloads','下载列表','Downloads')
    run('cargo','fmt','--all','--check')
    npm('run','check')
    npm('run','build:web')
    const assets = readdirSync(join(cwd,'frontend/dist/assets'))
    if (preset === 'none') assert.ok(!assets.some(f => /^(Logs|FileTasks|ServicesPanel|Connection|Storage|Center|Companion)-/.test(f)),assets.join(' '))
    if (preset !== 'none') assert.ok(readFileSync(join(cwd,'src-tauri/src/lib.rs'),'utf8').includes('summarize_downloads'))
    // Same lint as the generated project's own CI. Unused code depends on the selected modules.
    run('cargo','clippy','--locked','--workspace','--all-targets',...(env.CHECK_TARGET ? ['--target',env.CHECK_TARGET] : []),'--','-D','warnings')
    if (preset !== 'none') run('cargo','test','-p','app-core','--all-features','--locked')
    if (process.platform === 'win32' && preset === 'all' && process.env.GITHUB_ACTIONS === 'true') {
      // Ephemeral key and isolated artifact directory. No uploads or repository secrets.
      const key = join(parent,'ci.key')
      const password = randomUUID()
      execFileSync(process.execPath,[join(cwd,'node_modules/@tauri-apps/cli/tauri.js'),'signer','generate','--ci','--password',password,'-w',key],{ cwd,env,stdio:'pipe' })
      npm('run','release:version','--','beta','--notes','CI beta verification')
      const version = '0.1.1-beta.1'
      const isolated = { ...env, RELEASE_OUTPUT_ROOT:parent, TAURI_SIGNING_PUBLIC_KEY:readFileSync(key+'.pub','utf8').trim(),
        TAURI_SIGNING_PRIVATE_KEY:key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD:password }
      for (const key of ['UPDATE_BASE_URL','UPDATE_GITHUB_REPOSITORY','UPDATE_PRIMARY','UPDATE_STATIC_URL']) delete isolated[key]
      execFileSync(process.execPath,['scripts/release.mjs','prepare','--tag','v'+version],{env:isolated,cwd,stdio:'inherit'})
      const stage = join(parent,'updates',version)
      const release = JSON.parse(readFileSync(join(stage,'latest.json'),'utf8'))
      assert.equal(release.platforms['windows-x86_64'].url,'https://github.com/example/demo/releases/download/v'+version+'/windows-x86_64-setup.exe')
      // The custom provider only writes local files. Repeat verification without signing credentials.
      delete isolated.TAURI_SIGNING_PRIVATE_KEY
      delete isolated.TAURI_SIGNING_PRIVATE_KEY_PASSWORD
      execFileSync(process.execPath,['scripts/release.mjs','publish','--provider','custom'],{env:isolated,cwd,stdio:'inherit'})
      const mirror = join(stage,'static','beta')
      const exported = JSON.parse(readFileSync(join(mirror,'latest.json'),'utf8'))
      assert.equal(exported.platforms['windows-x86_64'].url,'https://updates.example.org/demo/beta/releases/'+version+'/windows-x86_64-setup.exe')
      assert.equal(exported.platforms['windows-x86_64'].signature,release.platforms['windows-x86_64'].signature)
      const file = 'windows-x86_64-setup.exe'
      if (preset !== 'none') assert.ok(readFileSync(join(stage,file)).equals(readFileSync(join(mirror,'releases',version,file))))
    } else if (process.platform === 'win32') npm('run','build','--','--no-bundle','--','--locked')
  } finally { rmSync(parent,{recursive:true,force:true,maxRetries:5}) }
}
