import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { preview, createServer } from 'vite'
import { chromium } from 'playwright-core'

// Serve the production build with an isolated IPC fixture. No desktop settings,
// clipboard, system integrations or user files are touched.
function desktopFixture(safeMode) {
  window.commands = []
  window.faults = []
  window.isTauri = true
  const settings = {
    version: '0.1.0', preferences: { theme: 'light', locale: 'zh-CN', collapsed: false, shortcut: false, notifyOnFinish: false, checkOnStartup: false },
    configPath: 'example/settings.json', logDir: 'example/logs', updatesEnabled: false,
  }
  const files = [
    { id: 1, name: '文章草稿.txt', size: 18302, lines: 186, status: 'done' },
    { id: 2, name: 'README.md', size: 9554, lines: 134, status: 'done' },
    { id: 3, name: '笔记.txt', size: 2817, lines: 52, status: 'done' },
  ]
  let firstHistory = true
  let stored = false
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text } } })
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} }
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
    transformCallback: () => 1,
    invoke: async (name, args) => {
      window.commands.push(name)
      switch (name) {
        case 'startup_info':
          if (safeMode === 'failed') throw Error('sensitive startup details')
          if (safeMode === 'pause') return new Promise(resolve => {
            window.resumeStartup = () => resolve({ safeMode: false, interrupted: false, tracked: true })
          })
          return { safeMode, interrupted: safeMode, tracked: true }
        case 'ui_ready': return
        case 'hide_to_tray': return
        case 'report_fault': window.faults.push(args); return
        case 'export_diagnostics': return true
        case 'close_recovery': return
        case 'creator_environment': return [true,true,true,true]
        case 'creator_pick': return args.icon
          ? { path: 'D:/assets/main.svg', preview: 'data:image/svg+xml,' + encodeURIComponent(
            '<svg width="100" height="100" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" rx="24" fill="#087868"/><path d="M28 52l14 14 30-34" stroke="white" stroke-width="8" fill="none"/></svg>') }
          : { path: 'D:/Workspace', preview: null }
        case 'creator_generate':
          window.project = JSON.parse(JSON.stringify(args.input))
          if (window.conflict) throw 'EXISTS'
          return 'D:/Workspace/' + args.input.name
        case 'desktop_info': return {
          tray: true, singleInstance: true, windowState: true, shortcut: true, notifications: true,
          tasks: true, dropFiles: true, logViewer: true, sqlite: true, autostart: false,
          settingsTransfer: true, credentials: true, httpClient: true, serviceUrl: 'https://example.invalid/status',
        }
        case 'plugin:event|listen': return 1
        case 'plugin:event|unlisten': return
        case 'check_update':
          window.updateTrack = args.beta
          return {version: args.beta ? '1.0.0-beta.2' : '0.9.0', notes:'Testing channels', source:'GitHub · org/demo'}
        case 'download_update': return 'backup.example.org'
        case 'load_settings': return { ...structuredClone(settings), updatesEnabled:!!window.enableUpdates }
        case 'save_settings': settings.preferences = args.input; return
        case 'export_settings': window.exported = JSON.parse(JSON.stringify(args.input)); return true
        case 'import_settings': return { ...settings.preferences, theme: 'dark', locale: 'zh-CN' }
        case 'credential_status': return stored
        case 'store_credential': stored = !!args.input; return
        case 'delete_credential': stored = false; return
        case 'check_service': window.check = structuredClone(args); return
        case 'download_sources': return ['https://example.invalid/notes.zip']
        case 'run_download':
          if (window.failDownload) throw { code:'TRANSFER', message:'下载失败，请检查连接、空间和文件名。' }
          return 'done'
        case 'ports': return window.portList ?? ['COM8']
        case 'serial_connect':
          window.serial = args.events
          window.serial.onmessage(['connected',[]])
          return
        case 'serial_send': (window.sent ??= []).push(args.data); return
        case 'records': return args.action === 'save' ? [[args.key,args.value]] : []
        case 'focus_window': return
        case 'list_files': return window.manyFiles ? Array.from({ length:64 }, (_,id) => ({
          id, name:'example-' + id + '.txt', status: id === 63 ? 'failed' : 'done', size:42, processed:42,
        })) : files.slice()
        case 'pick_files': files.push({ id: 4, name: '长文件名'.repeat(35) + '.txt', size: 7393024, status: 'ready' }); return
        case 'recent_results': {
          const length = firstHistory ? 3 : 17
          firstHistory = false
          return Array.from({ length }, (_, i) => {
            const file = files[i % 3]
            return ['2026-02-08 10:' + (50 - i) + ':30', file.size, file.lines]
          })
        }
        case 'recent_logs': return [
          '2026-02-08T10:50:30.221Z  INFO app: application started version="0.1.0"',
          '2026-02-08T10:50:31.030Z  INFO settings: preferences loaded',
          '2026-02-08T10:50:34.190Z  WARN updates: update service unavailable',
          '2026-02-08T10:51:02.619Z  INFO app: window restored',
          '2026-02-08T10:51:28.082Z  INFO files: batch started',
          '2026-02-08T10:51:31.520Z ERROR files: file scan failed',
          '2026-02-08T10:52:00.814Z  INFO files: retry requested',
          '2026-02-08T10:52:01.226Z  INFO files: batch completed',
          '2026-02-08T10:52:46.382Z  INFO settings: settings saved',
          '2026-02-08T10:53:00.465Z  INFO app: window minimized',
          ...Array.from({ length: 11 }, (_, i) => ' INFO entry-' + (i + 11)),
        ]
        case 'analyze_text': {
          const text = args.input.text
          return { charCount: [...text].length, lineCount: text.split('\n').length - Number(!text || text.endsWith('\n')) }
        }
        default: throw Error('Unexpected IPC request: ' + name)
      }
    },
  }
}

let server, browser, dev
before(async () => {
  // Initialize the development server first so preview's production defaults
  // do not hide the template-only wizard during its test.
  dev = await createServer({
    root: fileURLToPath(new URL('../../frontend', import.meta.url)),
    cacheDir: 'node_modules/.vite-test',
    server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false },
  })
  await dev.listen()
  server = await preview({
    root: fileURLToPath(new URL('../../frontend', import.meta.url)), configFile: false,
    preview: { host: '127.0.0.1', port: 0 },
  })
  browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'msedge' }), headless: true })
})
after(async () => {
  await browser?.close()
  await server?.close()
  await dev?.close()
})

async function setup(t, width = 960, height = 720, safeMode = false, devServer = null) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  await page.addInitScript(desktopFixture, safeMode)
  await page.goto((devServer ?? server).resolvedUrls.local[0])
  if (devServer) {
    await page.getByRole('heading', { name: '新建项目' }).waitFor()
    return { page, button: name => page.getByRole('button', { name, exact: true }) }
  }
  const ready = safeMode === 'failed' ? '启动失败' : safeMode ? '上次运行未正常结束' : '52'
  await page.getByText(ready, { exact: true }).waitFor()
  return { page, button: name => page.getByRole('button', { name, exact: true }) }
}

async function fits(page) {
  const overflow = await page.locator('body, main, .page, .panel, .metric dt, .metric dd, .table-wrap, .sidebar').evaluateAll(
    nodes => nodes.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className || n.tagName))
  assert.deepEqual(overflow, [])
}

test('branded first frame yields to the app without a forced delay', async t => {
  const page = await browser.newPage({ viewport: { width: 960, height: 720 }, reducedMotion: 'reduce', colorScheme: 'dark' })
  t.after(() => page.close())
  await page.addInitScript(desktopFixture, 'pause')
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => !!window.resumeStartup)
  await page.locator('#startup').waitFor()
  assert.equal(await page.locator('#startup strong').textContent(), await page.title())
  assert.ok(await page.locator('#startup img').evaluate(img => img.naturalWidth > 0))
  assert.equal(await page.locator('#startup i').evaluate(i => getComputedStyle(i, '::after').animationName), 'none')
  if (process.env.UI_SHOTS) await page.screenshot({ path: process.env.UI_SHOTS + '/startup.png' })
  await page.evaluate(() => window.resumeStartup())
  await page.locator('.shell').waitFor()
  assert.equal(await page.locator('#startup').count(), 0)
  assert.equal(await page.locator('.brand strong').textContent(), await page.title())
})

test('recovery skips business IPC and allows only local diagnostics and exit', async t => {
  const { page, button } = await setup(t, 520, 480, true)
  await page.locator('.shell.recovery').waitFor()
  assert.equal(await page.locator('#startup').count(), 0)
  await button('导出诊断报告').click()
  await page.getByText('诊断报告已保存', { exact: true }).waitFor()
  await button('关闭安全模式').click()
  assert.deepEqual(await page.evaluate(() => window.commands),
    ['startup_info', 'ui_ready', 'export_diagnostics', 'close_recovery'])
  await fits(page)
})

test('a stalled startup opens recovery and a late response cannot replace it', async t => {
  const page = await browser.newPage()
  t.after(() => page.close())
  await page.clock.install()
  await page.addInitScript(desktopFixture, 'pause')
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => !!window.resumeStartup)
  await page.clock.fastForward(16000)
  await page.locator('.shell.recovery').waitFor()
  await page.evaluate(() => window.resumeStartup())
  await page.clock.runFor(500)
  assert.equal(await page.locator('.shell.recovery').count(), 1)
  assert.equal(await page.locator('#startup').count(), 0)
  assert.equal(await page.evaluate(() => window.commands.includes('load_settings')), false)
})

test('startup failure offers a retry without exposing the exception', async t => {
  const { page, button } = await setup(t, 520, 480, 'failed')
  await button('重新加载').waitFor()
  assert.deepEqual(await page.evaluate(() => window.faults), [{ kind: 'startup' }])
  assert.doesNotMatch(await page.locator('body').innerText(), /sensitive startup details/)
  assert.equal(await page.evaluate(() => window.commands.includes('load_settings')), false)
})

test('fault reports contain only categories and suppress duplicates', async t => {
  const { page, button } = await setup(t)
  await page.evaluate(() => {
    for (let n = 0; n < 2; n++) {
      window.dispatchEvent(new ErrorEvent('error', { message: 'private input' }))
      window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', {
        promise: Promise.resolve(), reason: 'private path',
      }))
    }
  })
  assert.deepEqual(await page.evaluate(() => window.faults), [{ kind: 'script' }, { kind: 'rejection' }])
  await button('设置').click()
  await button('更新与诊断').click()
  await button('导出诊断报告').click()
  await page.getByText('诊断报告已保存', { exact: true }).waitFor()
})

test('development wizard validates inputs, handles dependencies and shows startup commands', async t => {
  const { page, button } = await setup(t, 960, 720, false, dev)
  if (process.env.UI_SHOTS) {
    await button('选择目录').waitFor()
    await page.screenshot({ path: process.env.UI_SHOTS + '/start.png' })
    await button('切换至深色').click()
    await page.locator('.shell.dark').waitFor()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.screenshot({ path: process.env.UI_SHOTS + '/wide.png' })
    await page.setViewportSize({ width: 960, height: 720 })
    await button('切换至浅色').click()
    await page.locator('.shell:not(.dark)').waitFor()
  }
  await button('下一步').click()
  await page.getByRole('alert').waitFor()
  await page.getByLabel('目标平台').selectOption('both')
  await page.getByLabel('项目名', { exact: true }).fill('my-app')
  await page.getByLabel('应用名称').fill('我的应用')
  await button('选择目录').click()
  await button('下一步').click()
  await page.getByLabel('自定义配色').fill('#f9e013')
  assert.equal(await page.locator('.swatches code').textContent(), '#f9e013')
  await button('松绿').click()
  await page.getByLabel('启动页副标题').fill('记录想法，整理日常')
  await page.locator('.launch small').getByText('记录想法，整理日常').waitFor()
  await button('PNG / SVG').click()
  await page.getByText('main.svg').waitFor()
  assert.ok(await page.locator('.launch img').evaluate(img => img.naturalWidth === 100))
  if (process.env.UI_SHOTS) await page.screenshot({ path: process.env.UI_SHOTS + '/creator.png' })
  await button('深色预览').click()
  await page.locator('.launch.night').waitFor()
  await page.getByRole('switch', { name: '显示启动页' }).click()
  await page.locator('.launch.compact').waitFor()
  await page.getByRole('switch', { name: '显示启动页' }).click()
  await button('布局与窗口').click()
  await button('顶部导航').click()
  await button('紧凑').click()
  await page.getByLabel('窗口材质').selectOption('mica')
  await page.setViewportSize({ width: 520, height: 480 })
  await fits(page)
  await button('下一步').click()
  if (process.env.UI_SHOTS) await page.screenshot({ path: process.env.UI_SHOTS + '/modules.png' })
  await button('下载器').click()
  await page.getByLabel('搜索模块').fill('http')
  assert.ok(await page.getByRole('checkbox', { name:'HTTPS 客户端', exact:true }).isChecked())
  await button('保存预设').click()
  const saved = await page.evaluate(() => localStorage.getItem('rust-skeleton.creator.preferences.v1'))
  assert.ok(saved && !/my-app|Workspace|password|icon|url|我的应用/.test(saved))
  await button('精简').click()
  await button('载入预设').click()
  assert.equal(await page.getByLabel('启动首页').inputValue(),'downloads')
  await button('精简').click()
  await page.getByRole('checkbox', { name:'SQLite 历史', exact:true }).check()
  assert.ok(await page.getByRole('checkbox', { name:'文件拖放', exact:true }).isChecked())
  assert.ok(await page.getByRole('checkbox', { name:'后台任务', exact:true }).isChecked())
  await page.setViewportSize({ width: 520, height: 480 })
  await fits(page)
  await page.getByRole('checkbox', { name:'文件拖放', exact:true }).uncheck()
  assert.ok(!await page.getByRole('checkbox', { name:'SQLite 历史', exact:true }).isChecked())
  await button('推荐').click()
  await button('下一步').click()
  await fits(page)
  if (process.env.UI_SHOTS) await page.screenshot({ path: process.env.UI_SHOTS + '/confirm.png' })
  await page.getByLabel(/GitHub Releases 公开/).fill('https://invalid.example.org')
  await button('生成项目').click()
  await page.getByText(/仓库格式/).waitFor()
  await page.getByLabel(/GitHub Releases 公开/).fill('org/demo')
  await page.getByLabel(/自定义 HTTPS/).fill('https://updates.example.org/app/')
  await page.getByLabel(/R2 公开/).fill('https://example.invalid/my-app/')
  await page.getByLabel('首选更新源').selectOption('github')
  await page.getByLabel('生成应用专属签名密钥').check()
  await button('生成项目').click()
  await page.getByText(/两次输入一致/).waitFor()
  await page.getByLabel('生成应用专属签名密钥').uncheck()
  await page.evaluate(() => { window.conflict = true })
  await button('生成项目').click()
  await page.getByText(/目录已存在/).waitFor()
  await page.evaluate(() => { window.conflict = false })
  await button('生成项目').click()
  await button('复制启动命令').click()
  const data = await page.evaluate(() => ({ project: window.project, copied: window.copied }))
  assert.equal(data.project.mode, 'selected')
  assert.deepEqual(data.project.modules, ['single-instance', 'window-state', 'log-viewer', 'settings', 'logging', 'updater'])
  assert.equal(data.project.platform, 'both')
  assert.equal(data.project.id, 'com.example.my-app')
  assert.equal(data.project.accent, 'jade')
  assert.equal(data.project.display.layout, 'top')
  assert.equal(data.project.display.density, 'compact')
  assert.equal(data.project.display.effect, 'mica')
  assert.equal(data.project.splash, true)
  assert.equal(data.project.tagline, '记录想法，整理日常')
  assert.equal(data.project.icon, true)
  assert.equal(data.project.github, 'org/demo')
  assert.equal(data.project.primary, 'github')
  assert.equal(data.project.customUrl, 'https://updates.example.org/app/')
  assert.equal(data.project.password, '')
  assert.match(data.copied, /my-app'\nnpm ci\nnpm run dev/)
  await button('再建一个').click()
  assert.equal(await page.getByLabel('项目名', { exact: true }).inputValue(), '')
  await fits(page)
})

test('compact wizard keeps the footer visible and preserves data across steps', async t => {
  const { page, button } = await setup(t, 520, 480, false, dev)
  await button('设置').click()
  await page.getByRole('combobox').selectOption('en')
  await button('New project').click()
  await page.getByLabel('Project name', { exact: true }).fill('compact-notes')
  await button('Browse').click()
  for (const label of ['Project', 'Brand', 'Modules', 'Create']) {
    await page.locator('.steps [aria-current]').filter({ hasText: label }).waitFor()
    await fits(page)
    assert.ok(await page.locator('.wizard footer').evaluate(n => {
      const bounds = n.getBoundingClientRect()
      return bounds.bottom <= innerHeight && bounds.top >= 0
    }))
    if (label !== 'Create') await button('Next').click()
  }
  await page.locator('.steps button').filter({ hasText: 'Project' }).click()
  assert.equal(await page.getByLabel('Project name', { exact: true }).inputValue(), 'compact-notes')
  assert.equal(await page.evaluate(() => window.commands.includes('creator_generate')), false)
})

test('editor, undo, clipboard and a preserved draft', async t => {
  const { page, button } = await setup(t)
  const text = page.getByLabel('输入文本')
  assert.equal(await button('新建项目').count(), 0)
  await text.fill('你好 Rust')
  await page.getByText('11', { exact: true }).waitFor()
  await button('复制文本').click()
  await page.getByText('文本已复制').waitFor()
  assert.equal(await page.evaluate(() => window.copied), '你好 Rust')
  await button('清空').click()
  await button('撤销清空').click()
  await button('文件工作台').click()
  await button('文本统计').click()
  assert.equal(await text.inputValue(), '你好 Rust')
})

test('macOS uses menu bar labels and preserves the hide command', async t => {
  const { page, button } = await setup(t)
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value:'MacIntel' }))
  await page.reload()
  await button('隐藏到菜单栏').click()
  assert.equal(await page.evaluate(() => window.commands.filter(c => c === 'hide_to_tray').length), 1)
  await button('设置').click()
  await page.getByText(/菜单栏图标/).waitFor()
  await page.getByRole('combobox').selectOption('en')
  await button('Hide to menu bar').waitFor()
  await page.getByText(/Menu bar icon/).waitFor()
})

test('settings switches, cancel and confirm reset', async t => {
  const { page, button } = await setup(t)
  await button('设置').click()
  await button('深色').click()
  await page.getByRole('switch', { name: '收起侧边栏' }).click()
  await page.locator('.shell.dark.collapsed').waitFor()
  await button('恢复默认设置').click()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.locator('.shell.dark.collapsed').waitFor()
  await button('恢复默认设置').click()
  await button('确认恢复').click()
  await page.locator('.shell:not(.dark):not(.collapsed)').waitFor()
})

test('language, credential isolation, explicit authenticated requests and confirmed import', async t => {
  const { page, button } = await setup(t, 520, 480)
  await page.locator('textarea').fill('draft')
  await button('设置').click()
  await page.getByRole('combobox').selectOption('en')
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  await fits(page)
  await button('Text analysis').click()
  assert.equal(await page.locator('textarea').inputValue(), 'draft')
  await button('Settings').click()
  await button('Data & services').click()
  const input = page.getByLabel('Access token', { exact: true })
  await input.fill('test-only')
  await button('Save token').click()
  assert.equal(await input.inputValue(), '')
  await button('Test connection').click()
  assert.deepEqual(await page.evaluate(() => window.check), { authenticated: false })
  await page.getByRole('checkbox').check()
  await button('Test connection').click()
  assert.deepEqual(await page.evaluate(() => window.check), { authenticated: true })
  await button('Export JSON').click()
  const exported = await page.evaluate(() => window.exported)
  assert.equal(exported.locale, 'en')
  assert.ok(!JSON.stringify(exported).includes('test-only'))
  await button('Remove token').click()
  await button('Remove').click()
  await button('Save token').waitFor()
  await button('Import JSON').click()
  await button('Cancel').click()
  await page.locator('.shell:not(.dark)').waitFor()
  await button('Import JSON').click()
  await button('Apply settings').click()
  await page.locator('.shell.dark').waitFor()
  await page.getByRole('heading', { name: '设置', exact: true }).waitFor()
})

test('pagination, filtering, empty results and keyboard menu', async t => {
  const { page, button } = await setup(t)
  await button('运行日志').click()
  const levels = page.getByLabel('日志级别')
  await levels.selectOption('ERROR')
  await page.getByText('files: file scan failed').waitFor()
  assert.equal(await page.locator('.logs tbody tr').count(), 1)
  await levels.selectOption('')
  await button('下一页').click()
  const row = page.locator('code').first()
  assert.equal(await row.locator('b').textContent(), 'INFO')
  assert.equal(await row.locator('span').textContent(), 'entry-11')
  await row.click({ button: 'right' })
  await page.getByRole('menu').waitFor()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.equal((await page.evaluate(() => window.copied)).split('\n').length, 21)
  await page.getByRole('searchbox').fill('entry-20')
  await page.getByRole('button', { name: '第 1 条日志操作' }).click()
  await page.getByRole('menuitem', { name: '复制此条日志' }).click()
  assert.equal((await page.evaluate(() => window.copied)).trim(), 'INFO entry-20')
  await page.getByRole('searchbox').fill('no matches')
  await page.getByText('没有匹配的日志').waitFor()
  await button('清除筛选').click()
  assert.equal(await row.locator('time').getAttribute('datetime'), '2026-02-08T10:50:30.221Z')
  assert.equal(await row.locator('span').textContent(), 'app: application started version="0.1.0"')
  await page.getByRole('button', { name: '第 1 条日志操作' }).click()
  await page.getByRole('menuitem', { name: '复制此条日志' }).click()
  assert.equal(await page.evaluate(() => window.copied), '2026-02-08T10:50:30.221Z  INFO app: application started version="0.1.0"')
})

for (const [width, height] of [[520, 480], [960, 720], [1440, 900]]) {
  test('layout ' + width + 'x' + height, async t => {
    const { page, button } = await setup(t, width, height)
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') {
        await button('切换至深色').click()
        await page.locator('.shell.dark').waitFor()
      }
      for (const title of ['文本统计', '设置', '运行日志', '文件工作台']) {
        await button(title).click()
        if (title === '运行日志') await page.locator('code').first().waitFor()
        if (title === '文件工作台') await page.getByRole('table', { name: '最近记录' }).waitFor()
        await fits(page)
        if (title === '文本统计') {
          assert.ok(await page.locator('main').evaluate(n => n.scrollHeight <= n.clientHeight + 1))
        }
        if (process.env.UI_SHOTS && width === 960) {
          await page.screenshot({ path: process.env.UI_SHOTS + '/' + title + '-' + theme + '.png' })
        }
        if (title === '文件工作台' && theme === 'light') {
          await button('刷新').click()
          await page.getByText('1 / 3').waitFor()
        }
      }
    }
    await page.getByText('拖放文件到窗口，或点击选择').click()
    await page.getByText(/长文件名/).waitFor()
    await fits(page)
    await button('下一页').click()
    await page.getByText('2 / 3').waitFor()
  })
}

test('task center keeps transfers and cache state across navigation', async t => {
  const { page, button } = await setup(t, 520, 480)
  await button('任务中心').click()
  await button('打开辅助窗口').click()
  assert.ok(await page.evaluate(() => window.commands.includes('focus_window')))
  await button('下载管理').click()
  await page.getByText('https://example.invalid/notes.zip', { exact: true }).waitFor()
  assert.equal(await page.getByRole('progressbar').count(),0)
  await page.evaluate(() => { window.failDownload = true })
  await button('下载').click()
  await page.locator('.job').getByRole('alert').getByText(/请检查连接/).waitFor()
  await fits(page)
  await page.evaluate(() => { window.failDownload = false })
  await button('重试').click()
  await page.getByText(/已完成 ·/).waitFor()
  await button('串口通信').click()
  await button('刷新设备').click()
  await page.waitForFunction(() => [...document.querySelectorAll('option')].some(n => n.text === 'COM8'))
  for (const label of ['本地缓存','SQLite']) {
    await button(label).click()
    const area = page.locator('section').filter({ has: page.getByRole('heading', { name: label, exact: true }) })
    await area.getByLabel('Key', { exact: true }).fill('draft')
    await area.getByLabel('Value', { exact: true }).fill(label + ' demo')
    await area.getByRole('button', { name: '写入' }).click()
    await area.getByText(label + ' demo', { exact: true }).waitFor()
    await fits(page)
  }
  await button('设置').click()
  await button('本地缓存').click()
  await page.getByText('本地缓存 demo', { exact: true }).waitFor()
  await button('编辑').click()
  await page.getByLabel('Value', { exact:true }).fill('edited')
  await button('保存修改').click()
  await page.getByText('edited',{ exact:true }).waitFor()
  await button('清空').click()
  await page.keyboard.press('Escape')
  await page.getByText('edited',{ exact:true }).waitFor()
  await button('全选结果').click()
  await button('删除 (1)').click()
  await button('确认删除').click()
  await page.getByText('edited', { exact:true }).waitFor({ state:'detached' })
  await button('下载管理').click()
  await page.getByText(/已完成 ·/).waitFor()
})

test('serial console joins split characters, switches to HEX and sends exact bytes', async t => {
  const { page, button } = await setup(t, 520, 480)
  await page.evaluate(() => { window.portList = ['COM3','COM8'] })
  await button('串口通信').click()
  await button('刷新设备').click()
  await page.waitForFunction(() => [...document.querySelectorAll('option')].some(n => n.text === 'COM8'))
  const port = page.getByRole('combobox', { name:'串口通信' })
  await port.selectOption('COM8')
  await button('刷新设备').click()
  assert.equal(await port.inputValue(),'COM8')
  await button('连接').click()
  await page.getByText('已连接', { exact:true }).waitFor()
  const receive = bytes => page.evaluate(data => window.serial.onmessage(['data',data]), bytes)
  const bytes = [...Buffer.from('温度正常\n')]
  await receive(bytes.slice(0,4))
  await receive(bytes.slice(4))
  await page.getByText('温度正常', { exact:true }).waitFor()
  const message = page.getByLabel('消息', { exact:true })
  await page.getByLabel('行尾').selectOption('crlf')
  await message.fill('AT')
  await button('发送').click()
  await page.waitForFunction(() => window.sent?.length === 1)
  await page.getByLabel('HEX').check()
  await receive([0xaa,0x05])
  await page.getByText('AA 05', { exact:true }).waitFor()
  await message.fill('AA 5')
  await button('发送').click()
  await page.getByText(/成对的十六进制数/).waitFor()
  assert.equal(await message.inputValue(),'AA 5')
  await message.fill('AA 55')
  await button('发送').click()
  await page.waitForFunction(() => window.sent.length === 2)
  assert.deepEqual(await page.evaluate(() => window.sent),[[65,84,13,10],[0xaa,0x55]])
  await fits(page)
  await button('断开').click()
  await page.getByText('已断开', { exact:true }).waitFor()
  assert.equal(await page.evaluate(() => window.sent.at(-1)),null)
})

test('palette, browser history and persistent display options', async t => {
  const { page, button } = await setup(t)
  await page.keyboard.press('Control+k')
  await page.getByLabel('搜索命令').fill('日志')
  await page.keyboard.press('Enter')
  await page.getByLabel('筛选日志').fill('app:')
  await button('设置').click()
  await page.goBack()
  assert.equal(await page.getByLabel('筛选日志').inputValue(),'app:')
  await page.goForward()
  await button('配色与布局').click()
  await button('紧凑').click()
  await button('顶部导航').click()
  await page.getByLabel('自定义配色').fill('#118045')
  await page.keyboard.press('Escape')
  await page.reload()
  await page.locator('.shell.top.compact').waitFor()
  await fits(page)
  await button('配色与布局').click()
  assert.equal(await page.getByLabel('自定义配色').inputValue(), '#118045')
  await page.getByRole('dialog').getByRole('button', { name:'Ctrl+K', exact:true }).click()
  await page.keyboard.press('Control+Shift+J')
  await page.getByRole('dialog').getByText('Ctrl+Shift+J').waitFor()
  await button('单页').click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+Shift+J')
  await page.getByLabel('搜索命令').fill('文本统计')
  await page.keyboard.press('Enter')
  await page.getByLabel('输入文本').waitFor()
  assert.equal(await page.locator('dialog[open]').count(),0)
  await page.keyboard.press('Control+k')
  await page.getByLabel('搜索命令').fill('任务中心')
  await page.keyboard.press('Enter')
  await page.getByLabel('搜索任务').waitFor()
})

test('64 tasks stay paginated with filters and navigation intact', async t => {
  const { page, button } = await setup(t)
  await page.addInitScript(() => { window.manyFiles = true })
  await page.reload()
  await button('任务中心').click()
  await page.getByText('1 / 11').waitFor()
  await fits(page)
  if (process.env.UI_SHOTS) await page.screenshot({ path:process.env.UI_SHOTS + '/overview.png' })
  await button('下一页').click()
  await button('下载管理').click()
  await button('下载').waitFor()
  assert.ok(await button('下载').evaluate(n => n.getBoundingClientRect().bottom < innerHeight))
  await button('任务中心').click()
  await page.getByText('2 / 11').waitFor()
  await page.getByLabel('搜索任务').fill('example-63')
  await page.getByText('example-63.txt').waitFor()
  await button('运行日志').click()
  await button('任务中心').click()
  assert.equal(await page.getByLabel('搜索任务').inputValue(),'example-63')
  await page.getByText('example-63.txt').waitFor()
})

test('switching update channels clears a verified package and remembers the choice', async t => {
  const { page, button } = await setup(t,520,480)
  await page.addInitScript(() => { window.enableUpdates = true })
  await page.reload()
  await button('设置').click()
  await button('更新与诊断').click()
  assert.equal(await button('Stable').getAttribute('aria-pressed'),'true')
  await button('检查更新').click()
  await page.getByText('GitHub · org/demo').waitFor()
  assert.equal(await page.evaluate(() => window.updateTrack),false)
  await button('下载更新').click()
  await page.getByText('backup.example.org').waitFor()
  await button('退出并安装').waitFor()
  await button('Beta').click()
  assert.equal(await button('退出并安装').count(),0)
  await button('检查更新').click()
  await page.getByText(/新版本 v1.0.0-beta.2/).waitFor()
  assert.equal(await page.evaluate(() => window.updateTrack),true)
  await fits(page)
  await page.reload()
  await button('更新与诊断').click()
  assert.equal(await button('Beta').getAttribute('aria-pressed'),'true')
  await button('Stable').click()
  await button('检查更新').waitFor()
  assert.equal(await page.evaluate(() => window.commands.includes('install_update')),false)
})
