import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright-core'

// Serve the production build with an isolated IPC fixture. No desktop settings,
// clipboard, system integrations or user files are touched.
function desktopFixture() {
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
    transformCallback: () => 1,
    invoke: async (name, args) => {
      switch (name) {
        case 'desktop_info': return {
          tray: true, singleInstance: true, windowState: true, shortcut: true, notifications: true,
          tasks: true, dropFiles: true, logViewer: true, sqlite: true, autostart: false,
          settingsTransfer: true, credentials: true, httpClient: true, serviceUrl: 'https://example.invalid/status',
        }
        case 'plugin:event|listen': return 1
        case 'plugin:event|unlisten': return
        case 'load_settings': return structuredClone(settings)
        case 'save_settings': settings.preferences = args.input; return
        case 'export_settings': window.exported = JSON.parse(JSON.stringify(args.input)); return true
        case 'import_settings': return { ...settings.preferences, theme: 'dark', locale: 'zh-CN' }
        case 'credential_status': return stored
        case 'store_credential': stored = !!args.input; return
        case 'delete_credential': stored = false; return
        case 'check_service': window.check = structuredClone(args); return
        case 'list_files': return files.slice()
        case 'pick_files': files.push({ id: 4, name: '长文件名'.repeat(35) + '.txt', size: 7393024, status: 'ready' }); return
        case 'recent_results': {
          const length = firstHistory ? 3 : 17
          firstHistory = false
          return Array.from({ length }, (_, i) => {
            const file = files[i % 3]
            return ['2026-02-08 10:' + (50 - i) + ':30', file.size, file.lines]
          })
        }
        case 'recent_logs': return Array.from({ length: 21 }, (_, i) => ' INFO entry-' + (i + 1))
        case 'analyze_text': {
          const text = args.input.text
          return { charCount: [...text].length, lineCount: text.split('\n').length - Number(!text || text.endsWith('\n')) }
        }
        default: throw Error('Unexpected IPC request: ' + name)
      }
    },
  }
}

let server, browser
before(async () => {
  server = await preview({
    root: fileURLToPath(new URL('../../frontend', import.meta.url)), configFile: false,
    preview: { host: '127.0.0.1', port: 0 },
  })
  browser = await chromium.launch({ channel: 'msedge', headless: true })
})
after(async () => {
  await browser?.close()
  await server?.close()
})

async function setup(t, width = 960, height = 720) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  await page.addInitScript(desktopFixture)
  await page.goto(server.resolvedUrls.local[0])
  await page.getByText('52', { exact: true }).waitFor()
  return { page, button: name => page.getByRole('button', { name, exact: true }) }
}

async function fits(page) {
  const overflow = await page.locator('body, main, .page, .panel, .metric dt, .metric dd, .table-wrap, .sidebar').evaluateAll(
    nodes => nodes.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className || n.tagName))
  assert.deepEqual(overflow, [])
}

test('editor, undo, clipboard and a preserved draft', async t => {
  const { page, button } = await setup(t)
  const text = page.getByLabel('输入文本')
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
  await button('下一页').click()
  const row = page.locator('code').first()
  assert.equal((await row.innerText()).trim(), 'INFO entry-11')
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
  assert.equal((await row.innerText()).trim(), 'INFO entry-1')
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
