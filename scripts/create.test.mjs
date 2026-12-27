import { parse } from 'smol-toml'
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'

mkdirSync('target', { recursive: true })
const temp = mkdtempSync('target/create-test-')
const make = (dir, ...args) => spawnSync(process.execPath,
  ['scripts/create.mjs', '--skip-check', '--dir', join(temp, dir), ...args], { encoding: 'utf8' })
const json = file => JSON.parse(readFileSync(join(temp, file), 'utf8'))

test('new project has an isolated identity and no example or private assets', () => {
  const result = make('minimal', '--platform', 'windows', '--name', 'plain-app', '--product', '独立工具', '--version', '1.2.3',
    '--id', 'dev.qa.plain', '--r2-url', 'https://updates.example.org/plain')
  assert.equal(result.status, 0, result.stderr)
  const cfg = json('minimal/src-tauri/tauri.conf.json')
  assert.equal(cfg.identifier, 'dev.qa.plain')
  assert.equal(cfg.app.windows[0].title, '独立工具')
  assert.equal(json('minimal/release.json').baseUrl, 'https://updates.example.org/plain/')
  assert.equal(json('minimal/package.json').name, 'plain-app')
  for (const file of ['frontend/src/app/pages.ts', 'src-tauri/src/lib.rs']) {
    assert.doesNotMatch(readFileSync(join(temp, 'minimal', file), 'utf8'), /creator/i)
  }
  assert.deepEqual(parse(readFileSync(join(temp, 'minimal/src-tauri/Cargo.toml'), 'utf8')).features.default,
    ['single-instance', 'window-state', 'log-viewer'])
  assert.ok(existsSync(join(temp, 'minimal/src-tauri/icons/icon.ico')))
  assert.ok(existsSync(join(temp, 'minimal/docs/UI.md')))
  assert.ok(existsSync(join(temp, 'minimal/docs/SERVICES.md')))
  for (const file of ['docs/RELIABILITY.md', 'docs/BRANDING.md', 'src-tauri/src/health.rs', 'frontend/src/app/Recovery.vue']) {
    assert.ok(existsSync(join(temp, 'minimal', file)), file)
  }
  assert.match(readFileSync(join(temp, 'minimal/.github/workflows/windows.yml'), 'utf8'),
    /if: hashFiles\('tests\/ui\/package-lock\.json'\) != ''/)
  assert.ok(existsSync(join(temp, 'minimal/frontend/src/shared/ui/UiTable.vue')))
  assert.match(readFileSync(join(temp, 'minimal/README.md'), 'utf8'), /docs\/UI\.md/)
  for (const file of ['node_modules', 'target', '.git', '.env', 'scripts/create.mjs', 'frontend/dist',
    'frontend/src/features/creator', 'src-tauri/src/creator.rs',
    'frontend/src/features/text_stats', 'src-tauri/src/commands/text_stats.rs', 'crates/app-core/src/text_stats.rs']) {
    assert.ok(!existsSync(join(temp, 'minimal', file)), file)
  }
  assert.notEqual(make('minimal', '--name', 'other').status, 0)
  assert.equal(json('minimal/package.json').name, 'plain-app')
})

test('generated release workflow previews the project version and refuses a secret as public key', () => {
  const result = make('release', '--name', 'release-demo', '--version', '1.2.3', '--product', '发布测试')
  assert.equal(result.status, 0, result.stderr)
  const cwd = join(temp, 'release')
  for (const file of ['.github/workflows/release.yml', 'scripts/version.mjs', 'docs/RELEASE.md']) {
    assert.ok(existsSync(join(cwd, file)), file)
  }
  const snapshot = () => ['Cargo.toml', 'Cargo.lock', 'CHANGELOG.md'].map(file => readFileSync(join(cwd, file), 'utf8'))
  const before = snapshot()
  assert.match(before[2], /## \[1\.2\.3\]\s+- 发布测试 首次发布/)
  const env = { ...process.env, UPDATE_BASE_URL: 'https://updates.example.org/demo/',
    TAURI_SIGNING_PUBLIC_KEY: Buffer.from('untrusted comment: minisign encrypted secret key\nAAA').toString('base64'),
    TAURI_SIGNING_PRIVATE_KEY: '' }
  const cli = (...args) => spawnSync(process.execPath, ['scripts/release.mjs', ...args], { cwd, encoding: 'utf8', env })
  const plan = cli('plan', 'patch', '--notes', '修复设置')
  assert.equal(plan.status, 0, plan.stderr)
  assert.match(plan.stdout, /1\.2\.3 → 1\.2\.4/)
  assert.match(cli('plan', '--tag', 'v1.2.4').stderr, /标签/)
  assert.match(cli('release', 'patch', '--notes', '修复设置').stderr, /\.pub/)
  assert.deepEqual(snapshot(), before)
})

test('example and custom icon are optional', () => {
  const result = make('demo', '--name', 'demo-tool', '--modules', 'none', '--example', '--icon', 'src-tauri/icons/icon.png')
  assert.equal(result.status, 0, result.stderr)
  assert.ok(existsSync(join(temp, 'demo/frontend/src/features/text_stats/TextStats.vue')))
  assert.ok(existsSync(join(temp, 'demo/frontend/src/assets/mark.png')))
  assert.equal(json('demo/release.json').baseUrl, '')
  assert.deepEqual(parse(readFileSync(join(temp, 'demo/src-tauri/Cargo.toml'), 'utf8')).features.default, [])
})

test('desktop selections use Cargo features and are not copied from previous projects', () => {
  for (const selection of ['all', 'tray,sqlite,shortcut']) {
    const name = selection === 'all' ? 'full' : 'custom'
    const result = make(name, '--name', name, '--modules', selection)
    assert.equal(result.status, 0, result.stderr)
    const manifest = readFileSync(join(temp, name, 'src-tauri/Cargo.toml'), 'utf8')
    const enabled = parse(manifest).features.default
    if (selection === 'all') {
      assert.equal(enabled.length, JSON.parse(readFileSync('frontend/modules.json')).features.length)
      for (const name of ['http-client', 'credentials', 'settings-transfer']) assert.ok(enabled.includes(name))
    }
    else assert.deepEqual(enabled, selection.split(','))
    assert.ok(existsSync(join(temp, name, 'src-tauri/capabilities/main.json')))
  }
})

test('desktop JSON creates a themed project with an isolated signing key and never overwrites it', t => {
  const home = resolve(temp, 'profile')
  mkdirSync(home)
  const password = randomUUID()
  const generate = dir => spawnSync(process.execPath, ['scripts/create.mjs', '--desktop'], {
    encoding: 'utf8', env: { ...process.env, USERPROFILE: home, HOME: home },
    input: JSON.stringify({
      name: 'desk-tool', product: '测试工具', id: 'dev.qa.desktop', version: '1.2.0',
      dir: resolve(temp, dir), accent: 'jade', modules: 'none', password, keygen: true,
      'r2-url': 'https://example.invalid/tools', icon: resolve('src-tauri/icons/icon.png'),
    }),
  })
  const key = join(home, '.tauri/dev.qa.desktop.key')
  t.after(() => { for (const path of [key, key + '.pub']) if (existsSync(path)) unlinkSync(path) })
  const result = generate('desktop project')
  assert.equal(result.status, 0, result.stderr)
  assert.ok(!result.stdout.includes(password) && !result.stderr.includes(password))
  const config = json('desktop project/release.json')
  assert.equal(config.baseUrl, 'https://example.invalid/tools/')
  assert.equal(config.pubkey, readFileSync(key + '.pub', 'utf8').trim())
  assert.ok(!JSON.stringify(config).includes(password))
  assert.deepEqual(json('desktop project/frontend/brand.json'), {
    icon: 'mark.png', accent: 'jade', splash: true, tagline: '',
  })
  assert.ok(existsSync(join(temp, 'desktop project/src-tauri/icons/icon.ico')))
  assert.match(generate('duplicate').stderr, /KEY_EXISTS/)
  assert.ok(!existsSync(join(temp, 'duplicate')))
})

test('custom brand and disabled splash are propagated to all project assets', () => {
  const result = make('branded', '--name', 'qa-notes', '--accent', '#056457', '--no-splash', '--tagline', 'omitted')
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(json('branded/frontend/brand.json'), {
    icon: 'mark.svg', accent: '#056457', splash: false, tagline: '',
  })
  assert.match(readFileSync(join(temp, 'branded/frontend/src/assets/mark.svg'), 'utf8'), /#056457/)
  assert.deepEqual(json('branded/src-tauri/tauri.conf.json').bundle.windows.nsis,
    { installerIcon: 'icons/icon.ico', uninstallerIcon: 'icons/icon.ico' })
})

test('invalid arguments fail before writing files', () => {
  for (const args of [['--name', 'app', '--modules', 'unknown'], ['--name', '../app'], ['--name', 'con'], ['--name', 'abc', '--version', '1'],
    ['--name', 'app', '--accent', 'unknown'], ['--name', 'app', '--accent', '#12zzab'],
    ['--name', 'app', '--tagline', 'x'.repeat(65)], ['--name', 'app', '--id', 'dev.example.rustskeleton'], ['--name', 'app', '--r2-url', 'http://example.org']]) {
    assert.notEqual(make('bad', ...args).status, 0)
    assert.ok(!existsSync(join(temp, 'bad')))
  }
})

test('an invalid icon leaves the destination available for a retry', () => {
  const bad = join(temp, 'broken.png')
  writeFileSync(bad, 'invalid PNG')
  assert.notEqual(make('retry', '--name', 'retry', '--icon', bad).status, 0)
  assert.ok(!existsSync(join(temp, 'retry')))
  assert.equal(make('retry', '--name', 'retry').status, 0)
})

test('page registration is reversible on conflict and repeated names cannot replace work', () => {
  const result = make('pages','--name','page-check','--modules','none')
  assert.equal(result.status,0,result.stderr)
  const cwd = join(temp,'pages')
  const run = (...args) => spawnSync(process.execPath, ['scripts/add.mjs','page',...args], { cwd,encoding:'utf8' })
  assert.equal(run('device-list','设备列表','Devices').status,0)
  const registry = join(cwd,'frontend/src/app/pages.ts')
  const original = readFileSync(registry,'utf8')
  assert.ok(original.includes("DeviceList.vue") && original.includes('设备列表'))
  assert.notEqual(run('device-list').status,0)
  assert.notEqual(run('../other').status,0)
  assert.equal(readFileSync(registry,'utf8'), original)
  assert.ok(readFileSync(join(cwd,'src-tauri/src/lib.rs'),'utf8').includes('page_device_list::summarize_device_list'))
})

test('upgrade previews changes and protects locally edited sources', () => {
  for (const name of ['before','after']) assert.equal(make(name,'--name','upgrade-demo').status,0)
  const cwd = join(temp,'before')
  const path = 'frontend/src/app/pages.ts'
  const current = join(cwd,path)
  const next = join(temp,'after',path)
  const original = readFileSync(current,'utf8')
  writeFileSync(next,original + '// Changed upstream\n')
  const meta = json('after/template.json')
  delete meta.files
  writeFileSync(join(temp,'after/template.json'),JSON.stringify(meta))
  const run = (dir,...args) => spawnSync(process.execPath,['scripts/upgrade.mjs',...args],{cwd:dir,encoding:'utf8'})
  assert.equal(run(join(temp,'after'),'--init').status,0)
  assert.equal(run(cwd,'../after').status,0)
  assert.equal(readFileSync(current,'utf8'),original)
  writeFileSync(current,original + '// Local work\n')
  assert.notEqual(run(cwd,'../after','--apply').status,0)
  assert.ok(readFileSync(current,'utf8').endsWith('// Local work\n'))
  writeFileSync(current,original)
  assert.equal(run(cwd,'../after','--apply').status,0)
  assert.equal(readFileSync(current,'utf8'),readFileSync(next,'utf8'))
})

test('display defaults and Windows effect are generated from validated options', () => {
  const run = make('display', '--platform','windows','--name','display-test','--home','home','--layout','top','--radius','8',
    '--titlebar','custom','--effect','mica','--density','compact')
  assert.equal(run.status, 0, run.stderr)
  assert.deepEqual(json('display/frontend/display.json'), {
    home:'home', layout:'top', radius:8, titlebar:'custom', effect:'mica', density:'compact',
  })
  const win = json('display/src-tauri/tauri.conf.json').app.windows[0]
  assert.ok(win.transparent)
  assert.deepEqual(win.windowEffects.effects,['mica'])
  for (const [key, value] of [['layout','unknown'],['radius','25'],['effect','other']]) {
    assert.notEqual(make('bad-option','--name','bad-option','--' + key,value).status,0)
    assert.ok(!existsSync(join(temp,'bad-option')))
  }
})

test('project can ship GitHub-first updates with R2 and custom mirrors', () => {
  const result = make('channels','--name','channel-demo','--github-repo','org/demo',
    '--r2-url','https://r2.example.org/app','--static-url','https://mirror.example.org','--primary','github')
  assert.equal(result.status,0,result.stderr)
  assert.deepEqual(json('channels/release.json'), {
    github:'org/demo', baseUrl:'https://r2.example.org/app/', customUrl:'https://mirror.example.org/', primary:'github',
  })
  for (const file of ['channels.mjs','github.mjs','release.mjs']) assert.ok(existsSync(join(temp,'channels/scripts',file)))
  assert.notEqual(make('bad-repo','--name','bad-repo','--github-repo','org/repo?token=x').status,0)
  assert.notEqual(make('bad-provider','--name','bad-provider','--primary','github').status,0)
})

test('macOS and dual-platform projects carry native packaging, CI and no Mac window effects', () => {
  for (const platform of ['macos','both']) {
    const run = make(platform,'--name','platform-test','--platform',platform,'--effect','mica','--titlebar','custom')
    assert.equal(run.status,0,run.stderr)
    assert.equal(json(platform+'/desktop-targets.json').platform,platform)
    for (const path of ['src-tauri/icons/icon.icns','.github/workflows/macos.yml','scripts/mac-smoke.mjs','scripts/platforms.mjs']) {
      assert.ok(existsSync(join(temp,platform,path)),path)
    }
    assert.equal(existsSync(join(temp,platform,'.github/workflows/windows.yml')),platform === 'both')
    const workflow = readFileSync(join(temp,platform,'.github/workflows/macos.yml'),'utf8')
    assert.equal(workflow,readFileSync('.github/workflows/macos.yml','utf8'))
    assert.match(readFileSync(join(temp,platform,'docs/RELEASE.md'),'utf8'),/macos-arm64-cross-dmg/)
    const mac = json(platform+'/src-tauri/tauri.macos.conf.json')
    const cfg = json(platform+'/src-tauri/tauri.conf.json')
    assert.deepEqual(mac.bundle.targets,['app','dmg'])
    assert.equal((mac.app ?? cfg.app).windows[0].transparent,undefined)
    assert.equal(cfg.app.windows[0].transparent, platform === 'both' ? true : undefined)
    assert.equal(json(platform+'/frontend/display.json').effect, platform === 'both' ? 'mica' : 'none')
  }
  assert.notEqual(make('unknown','--name','unknown','--platform','invalid').status,0)
})
