import { parse } from 'smol-toml'
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readdirSync, readFileSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'

mkdirSync('target', { recursive: true })
const temp = mkdtempSync('target/create-test-')
const make = (dir, ...args) => spawnSync(process.execPath,
  ['scripts/create.mjs', '--skip-check', '--dir', join(temp, dir), ...args], { encoding: 'utf8' })
const json = file => JSON.parse(readFileSync(join(temp, file), 'utf8'))

test('new project has an isolated identity and no example or private assets', () => {
  const result = make('minimal', '--mode', 'full', '--modules','single-instance,window-state,log-viewer', '--platform', 'windows', '--name', 'plain-app', '--product', '独立工具', '--version', '1.2.3',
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
    ['single-instance', 'window-state', 'log-viewer', 'updater'])
  assert.ok(existsSync(join(temp, 'minimal/src-tauri/icons/icon.ico')))
  assert.ok(existsSync(join(temp, 'minimal/docs/UI.md')))
  assert.ok(existsSync(join(temp, 'minimal/docs/SERVICES.md')))
  for (const file of ['docs/RELIABILITY.md', 'docs/BRANDING.md', 'src-tauri/src/health.rs', 'frontend/src/app/Recovery.vue']) {
    assert.ok(existsSync(join(temp, 'minimal', file)), file)
  }
  assert.doesNotMatch(readFileSync(join(temp, 'minimal/.github/workflows/windows.yml'), 'utf8'),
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
  const result = make('release','--mode','full', '--name', 'release-demo', '--version', '1.2.3', '--product', '发布测试')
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
  assert.ok(!existsSync(join(temp,'demo/release.json')))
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
    encoding: 'utf8', env: { ...process.env, USERPROFILE: home, HOME: home,
      RUSTUP_HOME:process.env.RUSTUP_HOME ?? join(homedir(),'.rustup'),
      CARGO_HOME:process.env.CARGO_HOME ?? join(homedir(),'.cargo') },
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
  const result = make('pages','--mode','selected','--name','page-check','--modules','none')
  assert.equal(result.status,0,result.stderr)
  const cwd = join(temp,'pages')
  const deps = () => parse(readFileSync(join(cwd,'src-tauri/Cargo.toml'),'utf8')).dependencies
  assert.ok(!deps()['app-core'])
  const run = (...args) => spawnSync(process.execPath, ['scripts/add.mjs','page',...args], { cwd,encoding:'utf8' })
  assert.equal(run('device-list','设备列表','Devices').status,0)
  const registry = join(cwd,'frontend/src/app/pages.ts')
  const original = readFileSync(registry,'utf8')
  assert.ok(original.includes("DeviceList.vue") && original.includes('设备列表'))
  assert.notEqual(run('device-list').status,0)
  assert.notEqual(run('../other').status,0)
  assert.equal(readFileSync(registry,'utf8'), original)
  assert.ok(readFileSync(join(cwd,'src-tauri/src/lib.rs'),'utf8').includes('page_device_list::summarize_device_list'))
  assert.equal(deps()['app-core'].path,'../crates/app-core')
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
  // Modules added later can be listed in another order.
  meta.modules.reverse()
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
    const run = make(platform,'--mode','full','--name','platform-test','--platform',platform,'--effect','mica','--titlebar','custom')
    assert.equal(run.status,0,run.stderr)
    assert.equal(json(platform+'/desktop-targets.json').platform,platform)
    for (const path of ['src-tauri/icons/icon.icns','.github/workflows/macos.yml','scripts/mac-smoke.mjs','scripts/platforms.mjs']) {
      assert.ok(existsSync(join(temp,platform,path)),path)
    }
    assert.equal(existsSync(join(temp,platform,'.github/workflows/windows.yml')),platform === 'both')
    const workflow = readFileSync(join(temp,platform,'.github/workflows/macos.yml'),'utf8')
    assert.match(workflow,/macos_keychain_roundtrip/)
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

test('minimal means only a Vue window with no optional toolchain or release surface', () => {
  const result = make('bare','--name','bare-app','--platform','both','--modules','none')
  assert.equal(result.status,0,result.stderr)
  const file = path => join(temp,'bare',path)
  assert.equal(json('bare/template.json').mode,'minimal')
  for (const required of ['AGENTS.md','frontend/src/App.vue','src-tauri/src/main.rs','.github/workflows/macos.yml']) {
    assert.ok(existsSync(file(required)),required)
  }
  for (const removed of ['scripts','docs','release.json','crates','src-tauri/tests','src-tauri/capabilities',
    '.github/workflows/release.yml','frontend/src/features','frontend/src/shared','src-tauri/src/commands','src-tauri/icons/android']) {
    assert.ok(!existsSync(file(removed)),removed)
  }
  assert.deepEqual(Object.keys(parse(readFileSync(file('src-tauri/Cargo.toml'),'utf8')).dependencies),['tauri'])
  assert.deepEqual(Object.keys(json('bare/frontend/package.json').dependencies),['vue'])
  assert.deepEqual(Object.keys(json('bare/package.json').devDependencies),['@tauri-apps/cli'])
  const lock = json('bare/package-lock.json').packages
  for (const dep of ['zod','pinia','vue-router','vitest','@aws-sdk/client-s3']) assert.ok(!lock['node_modules/' + dep],dep)
  assert.doesNotMatch(readFileSync(file('Cargo.lock'),'utf8'),/tauri-plugin-updater|tracing-appender|rusqlite|keyring/)
  assert.doesNotMatch(readFileSync(file('.github/workflows/macos.yml'),'utf8'),/keychain_roundtrip|mac-smoke|test:release/)
  for (const args of [['--mode','other'], ['--mode','minimal','--example'], ['--mode','minimal','--modules','tray'],
    ['--mode','minimal','--github-repo','org/app']]) {
    assert.notEqual(make('bad-mode','--name','bad-mode',...args).status,0)
    assert.ok(!existsSync(join(temp,'bad-mode')))
  }
})

test('downloads keep HTTP and progress but omit the updater, logging, settings IO and file tasks', () => {
  const result = make('lean','--name','lean-tool','--modules','downloads')
  assert.equal(result.status,0,result.stderr)
  assert.deepEqual(json('lean/template.json').enabled,['downloads','http-client'])
  const manifest = parse(readFileSync(join(temp,'lean/src-tauri/Cargo.toml'),'utf8'))
  assert.deepEqual(Object.keys(manifest.features).sort(),['default','downloads','http-client'])
  assert.ok(manifest.dependencies.reqwest)
  assert.ok(!manifest.dependencies['tauri-plugin-updater'])
  for (const path of ['src-tauri/src/commands/progress.rs','src-tauri/src/commands/http.rs','frontend/src/features/tools/Downloads.vue']) {
    assert.ok(existsSync(join(temp,'lean',path)),path)
  }
  for (const path of ['src-tauri/src/health.rs','src-tauri/src/platform/settings/persistence.rs','src-tauri/src/files.rs',
    'src-tauri/src/commands/updates.rs','src-tauri/src/commands/updates','frontend/src/features/updates','frontend/src/app/Recovery.vue',
    'scripts/github.mjs','scripts/r2.mjs','docs/RELEASE.md','scripts/release.mjs','docs/RELIABILITY.md','release.json']) {
    assert.ok(!existsSync(join(temp,'lean',path)),path)
  }
  assert.doesNotMatch(readFileSync(join(temp,'lean/frontend/src/main.ts'),'utf8'),/startup_info|report_fault|Recovery/)
})

test('GitHub-only delivery does not ship an R2 client or R2 workflow', () => {
  const result = make('gh','--name','github-only','--modules','none','--github-repo','org/app')
  assert.equal(result.status,0,result.stderr)
  assert.deepEqual(json('gh/template.json').enabled,['updater'])
  assert.ok(!existsSync(join(temp,'gh/scripts/r2.mjs')))
  assert.ok(!json('gh/package-lock.json').packages['node_modules/@aws-sdk/client-s3'])
  const workflow = readFileSync(join(temp,'gh/.github/workflows/release.yml'),'utf8')
  assert.match(workflow,/publish_github:/)
  assert.doesNotMatch(workflow,/R2_|--provider r2/)
  const plan = spawnSync(process.execPath,['scripts/release.mjs','plan'], { cwd:join(temp,'gh'), encoding:'utf8' })
  assert.equal(plan.status,0,plan.stderr)
  assert.match(plan.stdout,/github\.com\/org\/app/)
})

test('module management previews, resolves dependencies and refuses to overwrite edited files', () => {
  const project = join(temp,'change')
  assert.equal(make('change','--name','changes','--modules','none').status,0)
  const run = (...args) => spawnSync(process.execPath,['scripts/modules.mjs',project,...args],{encoding:'utf8'})
  const preview = run('add','sqlite')
  assert.equal(preview.status,0,preview.stderr)
  assert.equal(json('change/template.json').mode,'minimal')
  const add = run('add','sqlite','--apply')
  assert.equal(add.status,0,add.stderr)
  assert.deepEqual(json('change/template.json').enabled,['sqlite','tasks','drop-files'])
  assert.match(run('remove','tasks','--apply').stderr,/sqlite/)
  const page = join(project,'src-tauri/src/files.rs')
  const original = readFileSync(page,'utf8')
  writeFileSync(page,original + '// personal work\n')
  assert.match(run('remove','sqlite','--apply').stderr,/files\.rs/)
  assert.equal(readFileSync(page,'utf8'),original + '// personal work\n')
  assert.ok(existsSync(join(project,'src-tauri/src/platform/database.rs')))
  writeFileSync(page,original)
  const remove = run('remove','sqlite','--apply')
  assert.equal(remove.status,0,remove.stderr)
  assert.equal(json('change/template.json').mode,'minimal')
  assert.ok(!existsSync(page))
})

test('module changes keep added pages, version bumps and edited notes', () => {
  const project = join(temp,'grown')
  assert.equal(make('grown','--name','grown','--modules','tray').status,0)
  const read = path => readFileSync(join(project,path),'utf8')
  const run = (...args) => {
    const result = spawnSync(process.execPath,['scripts/modules.mjs',project,...args,'--apply'],{encoding:'utf8'})
    assert.equal(result.status,0,result.stderr)
    return result.stdout
  }
  const tool = (...args) => {
    const result = spawnSync(process.execPath,args,{cwd:project,encoding:'utf8'})
    assert.equal(result.status,0,result.stderr)
  }
  const locked = name => parse(read('Cargo.lock')).package.find(item => item.name === name)
  const files = ['src-tauri/src/lib.rs','src-tauri/src/commands/mod.rs','crates/app-core/src/lib.rs','src-tauri/Cargo.toml','Cargo.lock']
  tool('scripts/add.mjs','page','device-list','设备')
  writeFileSync(join(project,'Cargo.toml'),read('Cargo.toml').replace('version = "0.1.0"','version = "0.2.0"'))
  writeFileSync(join(project,'Cargo.lock'),read('Cargo.lock').replace(/(name = "(?:grown|app-core)"\nversion = )"0\.1\.0"/g,'$1"0.2.0"'))
  writeFileSync(join(project,'README.md'),read('README.md') + '\n自己的说明\n')
  const before = files.map(read)
  assert.match(run('add','sqlite,downloads'),/保留已编辑的 README\.md/)
  assert.match(read('src-tauri/src/lib.rs'),/commands::page_device_list::summarize_device_list,/)
  assert.match(read('src-tauri/src/commands/mod.rs'),/pub mod page_device_list;/)
  assert.match(read('crates/app-core/src/lib.rs'),/pub mod page_device_list;/)
  assert.match(read('README.md'),/自己的说明/)
  assert.ok(parse(read('src-tauri/Cargo.toml')).dependencies['app-core'])
  assert.equal(locked('grown').version,'0.2.0')
  assert.equal(locked('app-core').version,'0.2.0')
  assert.ok(locked('grown').dependencies.includes('app-core'))
  run('remove','sqlite,downloads,tasks,drop-files,http-client')
  assert.deepEqual(json('grown/template.json').enabled,['tray'])
  assert.deepEqual(files.map(read),before)
})

test('updater settings filled in later survive module changes and can be cleared for removal', () => {
  const project = join(temp,'channel')
  assert.equal(make('channel','--name','channel','--modules','updater').status,0)
  const run = (...args) => spawnSync(process.execPath,['scripts/modules.mjs',project,...args,'--apply'],{encoding:'utf8'})
  const file = join(project,'release.json')
  const filled = JSON.stringify({ baseUrl:'', github:'org/app', pubkey:'public' }) + '\n'
  writeFileSync(file,filled)
  const add = run('add','tray')
  assert.equal(add.status,0,add.stderr)
  assert.equal(readFileSync(file,'utf8'),filled)
  assert.match(run('remove','updater').stderr,/release\.json/)
  assert.equal(readFileSync(file,'utf8'),filled)
  writeFileSync(file,'{ "baseUrl": "" }\n')
  const remove = run('remove','updater')
  assert.equal(remove.status,0,remove.stderr)
  assert.ok(!existsSync(file))
  assert.deepEqual(json('channel/template.json').enabled,['tray'])
})

test('generated guides only link to files that exist', () => {
  for (const [dir, ...args] of [['links-base','--modules','tray'],['links-diagnostics','--modules','diagnostics'],
    ['links-github','--modules','none','--github-repo','org/app'],['links-full','--mode','full']]) {
    assert.equal(make(dir,'--name',dir,...args).status,0)
    const root = join(temp,dir)
    for (const path of ['README.md','AGENTS.md',...readdirSync(join(root,'docs')).map(name => 'docs/' + name)]) {
      for (const [, target] of readFileSync(join(root,path),'utf8').matchAll(/\]\(([^):#]+)(?:#[^)]*)?\)/g)) {
        assert.ok(existsSync(join(root,path,'..',target)),dir + '/' + path + ' → ' + target)
      }
    }
  }
})

test('desktop reports rejected options separately from generation failures', () => {
  const run = extra => spawnSync(process.execPath, ['scripts/create.mjs','--desktop'], {
    encoding:'utf8',
    input:JSON.stringify({ name:'desk-errors', product:'Errors', id:'dev.qa.errors', version:'1.0.0',
      dir:resolve(temp,'desk-errors'), accent:'jade', modules:'none', ...extra }),
  }).stderr.trim().split('\n').at(-1)
  const url = 'https://updates.example.org/app'
  for (const extra of [{ 'r2-url':url, 'static-url':url }, { 'github-repo':'owner' }, { primary:'github' },
    { keygen:true, password:'test-only' }, { icon:'missing.png' }]) assert.equal(run(extra),'INVALID',JSON.stringify(extra))
  const icon = join(temp,'broken-icon.png')
  writeFileSync(icon,'invalid PNG')
  assert.equal(run({ icon }),'CREATE_FAILED')
  assert.ok(!existsSync(join(temp,'desk-errors')))
})
