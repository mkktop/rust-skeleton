import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

mkdirSync('target', { recursive: true })
const temp = mkdtempSync('target/create-test-')
const make = (dir, ...args) => spawnSync(process.execPath,
  ['scripts/create.mjs', '--skip-check', '--dir', join(temp, dir), ...args], { encoding: 'utf8' })
const json = file => JSON.parse(readFileSync(join(temp, file), 'utf8'))

test('new project has an isolated identity and no example or private assets', () => {
  const result = make('minimal', '--name', 'plain-app', '--product', '独立工具', '--version', '1.2.3',
    '--id', 'dev.qa.plain', '--r2-url', 'https://updates.example.org/plain')
  assert.equal(result.status, 0, result.stderr)
  const cfg = json('minimal/src-tauri/tauri.conf.json')
  assert.equal(cfg.identifier, 'dev.qa.plain')
  assert.equal(cfg.app.windows[0].title, '独立工具')
  assert.equal(json('minimal/release.json').baseUrl, 'https://updates.example.org/plain/')
  assert.equal(json('minimal/package.json').name, 'plain-app')
  assert.match(readFileSync(join(temp, 'minimal/src-tauri/Cargo.toml'), 'utf8'),
    /default = \["single-instance","window-state","log-viewer"\]/)
  assert.ok(existsSync(join(temp, 'minimal/src-tauri/icons/icon.ico')))
  assert.ok(existsSync(join(temp, 'minimal/docs/UI.md')))
  assert.ok(existsSync(join(temp, 'minimal/docs/SERVICES.md')))
  assert.ok(existsSync(join(temp, 'minimal/frontend/src/shared/ui/UiTable.vue')))
  assert.match(readFileSync(join(temp, 'minimal/README.md'), 'utf8'), /docs\/UI\.md/)
  for (const file of ['node_modules', 'target', '.git', '.env', 'scripts/create.mjs', 'frontend/dist',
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
  assert.match(readFileSync(join(temp, 'demo/src-tauri/Cargo.toml'), 'utf8'), /default = \[\]/)
})

test('desktop selections use Cargo features and are not copied from previous projects', () => {
  for (const selection of ['all', 'tray,sqlite,shortcut']) {
    const name = selection === 'all' ? 'full' : 'custom'
    const result = make(name, '--name', name, '--modules', selection)
    assert.equal(result.status, 0, result.stderr)
    const manifest = readFileSync(join(temp, name, 'src-tauri/Cargo.toml'), 'utf8')
    const enabled = JSON.parse(manifest.match(/^default = (\[.*\])/m)[1])
    if (selection === 'all') {
      assert.equal(enabled.length, 13)
      for (const name of ['http-client', 'credentials', 'settings-transfer']) assert.ok(enabled.includes(name))
    }
    else assert.deepEqual(enabled, selection.split(','))
    assert.ok(existsSync(join(temp, name, 'src-tauri/capabilities/main.json')))
  }
})

test('invalid arguments fail before writing files', () => {
  for (const args of [['--name', 'app', '--modules', 'unknown'], ['--name', '../app'], ['--name', 'con'], ['--name', 'abc', '--version', '1'],
    ['--name', 'app', '--id', 'dev.example.rustskeleton'], ['--name', 'app', '--r2-url', 'http://example.org']]) {
    assert.notEqual(make('bad', ...args).status, 0)
    assert.ok(!existsSync(join(temp, 'bad')))
  }
})
