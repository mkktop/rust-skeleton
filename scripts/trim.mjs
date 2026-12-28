import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parse, stringify } from 'smol-toml'

// Specialize only the template's own rustfmt-formatted cfg blocks. Never parse user code.
// Keep platform guards and the feature switches that still exist in Cargo.toml.
function trimRust(text, has) {
  const lines = text.replaceAll('\r\n','\n').split('\n')
  const output = []
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    if (line.trimStart().startsWith('#[cfg(')) {
      while (!line.endsWith(']') && i + 1 < lines.length) line += '\n' + lines[++i]
      const ids = [...line.matchAll(/feature = "([\w-]+)"/g)].map(m => m[1])
      if (ids.length && ids.every(id => !has(id))) {
        if (line.includes('cfg(not(')) continue
        if (!line.includes('target_os') || line.includes('cfg(all(')) {
          const indent = line.match(/^ */)[0].length
          // Keep the wire enum complete for shared task views.
          if (/^ +[A-Z]\w+,$/.test(lines[i+1])) {
            output.push(' '.repeat(indent) + '#[cfg(any())]')
            continue
          }
          let done = false
          while (++i < lines.length) {
            const part = lines[i]
            if (!part.trim() || part.match(/^ */)[0].length !== indent || part.trimStart().startsWith('#')) continue
            if (/[;,]$/.test(part) || part.trim() === '}') { done = true; break }
          }
          if (!done) throw Error('无法裁剪 Rust 区段 ' + line)
          continue
        }
      }
    }
    // Remove disabled alternatives instead of leaving lists of empty cfg predicates.
    if (line.includes('#[cfg(any(')) {
      const terms = line.slice(line.indexOf('any(')+4,-3).split(',').map(t => t.trim())
        .filter(term => term && (!term.startsWith('feature') || has(term.split('"')[1])))
      if (terms.length) line = line.slice(0,line.indexOf('#')) + '#[cfg(' +
        (terms.length === 1 ? terms[0] : 'any(' + terms.join(', ') + ')') + ')]'
    }
    output.push(line.replace(/cfg!\(feature = "([\w-]+)"\)/g, (m,id) => has(id) ? m : 'false')
      .replace(/feature = "([\w-]+)"/g, (m,id) => has(id) ? m : 'any()'))
  }
  return output.join('\n')
}

function rust({ has, remove, desktop, dest, edit, o }) {
  const any = (...ids) => ids.some(has)
  const sources = {
    'commands/credentials.rs':has('credentials'), 'commands/http.rs':has('http-client'),
    'commands/downloads.rs':has('downloads'), 'commands/serial.rs':has('serial'),
    'commands/transfer.rs':has('settings-transfer'), 'commands/windows.rs':has('multi-window'),
    'commands/socket.rs':has('websocket'), 'commands/updates.rs':has('updater'), 'commands/updates':has('updater'),
    'commands/transport.rs':any('updater','http-client','websocket'),
    'commands/progress.rs':any('updater','downloads'), 'files.rs':has('drop-files'),
    'platform/database.rs':has('sqlite'), 'platform/settings':has('settings'), 'health.rs':has('diagnostics'),
  }
  for (const [file,keep] of Object.entries(sources)) if (!keep) remove('src-tauri/src/' + file)
  if (!has('drop-files')) remove('src-tauri/capabilities')
  const core = 'crates/app-core/'
  const manifest = parse(readFileSync(dest(core + 'Cargo.toml'),'utf8'))
  if (!has('tasks')) {
    remove(core + 'src/task.rs',core + 'src/file_scan.rs')
    delete manifest.features['file-scan']
  }
  if (!has('downloads')) {
    remove(core + 'src/download.rs')
    delete manifest.features.download
  }
  writeFileSync(dest(core + 'Cargo.toml'),stringify(manifest))
  edit(core + 'src/lib.rs', s => trimRust(s, key => has(key === 'download' ? 'downloads' : 'tasks')))
  for (const file of readdirSync(dest('src-tauri/src'),{ recursive:true })) {
    if (file.endsWith('.rs')) edit('src-tauri/src/' + file, s => trimRust(s,has))
  }
  for (const key of Object.keys(desktop.features)) {
    if (key !== 'default' && !has(key)) delete desktop.features[key]
  }
  const used = new Set(Object.values(desktop.features).flat().map(d => d.replace(/^dep:/,'').split('/')[0]))
  const deps = desktop.dependencies
  for (const [key,value] of Object.entries(deps)) if (value.optional && !used.has(key)) delete deps[key]
  if (!any('tasks','downloads') && !o.example) delete deps['app-core']
  if (!has('credentials')) delete desktop.target
  if (!any('drop-files','settings-transfer','diagnostics','downloads')) delete deps.rfd
  if (!any('settings','diagnostics','updater','http-client') && !o.example) delete deps.serde_json
  if (!any('drop-files','diagnostics','updater','settings','sqlite')) delete desktop['dev-dependencies'].tempfile
  if (!has('updater')) delete desktop['dev-dependencies'].tauri
  if (!Object.keys(desktop['dev-dependencies']).length) delete desktop['dev-dependencies']
}

function frontend({ has, edit, configure, remove, dest, catalog }) {
  const any = (...ids) => ids.some(has)
  const app = 'frontend/src/'
  const features = app + 'features/'
  const center = any('tasks','downloads','multi-window')
  const store = center || has('drop-files')
  const services = any('credentials','settings-transfer','http-client')
  const views = {
    'desktop/FileTasks':has('drop-files'), 'desktop/Logs':has('log-viewer'),
    'tools/Center':center, 'tools/Downloads':has('downloads'), 'tools/Companion':has('multi-window'),
    'tools/Connection':any('serial','websocket'), 'tools/Storage':any('cache','sqlite'),
    'settings/DiagnosticsPanel':has('diagnostics'), 'settings/ServicesPanel':services,
  }
  for (const [name,keep] of Object.entries(views)) if (!keep) remove(features + name + '.vue')
  remove(app + 'app/modules.ts', 'scripts/templates/main.rs.tpl')
  edit('frontend/vite.config.ts', s => s.replace(/, \.\.\.\(existsSync.*?\? \['zod'\] : \[\]\)/, ''))
  if (!any('tray','single-instance','window-state','shortcut','autostart','notifications')) {
    remove(features + 'desktop/DesktopOptions.vue')
    edit(app + 'app/App.vue', s => s.replace(/^import DesktopOptions.*\n/m,'')
      .replace(/          <template #general>[\s\S]*?<\/template>\n/,''))
  }
  if (!has('updater')) remove(features + 'updates')
  if (!views['tools/Storage']) remove(features + 'tools/cache.ts')
  if (!views['tools/Connection']) remove(features + 'tools/serial.ts')
  if (!store) {
    remove(features + 'tools/center.ts')
    configure('frontend/package.json', pkg => { delete pkg.dependencies.pinia })
    edit(app + 'app/install.ts', s => s.replace(/^.*createPinia.*\n/gm,''))
    edit('frontend/vite.config.ts', s => s.replace("'pinia',",''))
  }
  if (!center) remove(features + 'tools/broadcast.ts')
  if (!has('drop-files')) {
    edit(features + 'desktop/useDesktop.ts', s => s.replace(/^.*(useTasks|import type \{ Item).*?\n/gm,'')
      .replace(/      if \(!disposed && desktop\.value\.dropFiles\) \{[\s\S]*?\n      }\n/,''))
    if (center) edit(features + 'tools/Center.vue', s => s.replace(/^.*store\.refresh.*\n/gm,''))
    if (store) edit(features + 'tools/center.ts', s => s
      .replace(/import type \{ Item, Status } .*/, "type Status = 'ready' | 'queued' | 'running' | 'paused' | 'cancelling' | 'cancelled' | 'done' | 'failed'")
      .replace(/^  const files = .*\n/m,'').replace(', ...files.values()','')
      .replace(/  let revision = 0[\s\S]*?  return \{ files, downloads, rows, running, refresh, progress, error }/,
        '  return { downloads, rows, running, error }'))
  }
  edit(app + 'app/navigation.ts', s => {
    for (const [name,keep] of Object.entries(views)) {
      if (keep) continue
      const line = s.split('\n').find(row => row.includes('/features/' + name + '.vue'))
      if (!line) continue
      const variable = line.split(' ')[1]
      if (variable === 'Center') s = s.replace(line,"const Center = defineAsyncComponent(() => import('./Overview.vue'))")
      else s = s.replace(line + '\n','').split('\n').filter(row => !row.includes('if (' + variable)).join('\n')
    }
    return s
  })
  edit(app + 'app/App.vue', s => {
    if (!has('updater')) s = s.replace(/^const (updates|available) = .*\n/gm,'')
      .replace("available.value ? 'support' : 'general'", "'general'").replace(/^.*(UpdateCard|<small v-if="item.id === 'settings' && available).*?\n/gm,'')
      .replace(/      <div v-if="available && !settings"[\s\S]*?<\/div>\n/,'')
    if (!has('diagnostics')) s = s.replace(/^const diagnostics = .*\n/m,'').replace(/^.*DiagnosticsPanel.*\n/gm,'')
    if (!services) s = s.replace(/^const ServicesPanel .*\n/m,'').replace(/          <template #data>[\s\S]*?<\/template>\n/,'')
    if (!center) s = s.replace(/^.*useTaskBroadcast.*\n/gm,'')
    if (!store) s = s.replace(/^.*(useTasks|tasks.running).*\n/gm,'')
    if (!has('onboarding')) s = s.replace(/const guideKey [\s\S]*?const mark =/, 'const mark =')
      .replace(/      <div v-if="welcome[^"]*"[\s\S]*?<\/div>\n/,'')
    return s
  })
  if (!has('diagnostics')) {
    remove(app + 'app/Recovery.vue')
    edit(app + 'main.ts', () => [
      "import { createApp } from 'vue'", "import { install } from './app/install'", "import './app/style.css'",
      ...(has('multi-window') ? [
        "import { preview } from './shared/desktop'", '', 'async function start() {',
        "  if (!preview && (await import('@tauri-apps/api/webviewWindow')).getCurrentWebviewWindow().label === 'companion') {",
        "    return mount((await import('./features/tools/Companion.vue')).default)",
        "  }", "  const { default: App } = await import('./app/App.vue')",
        '  mount(App)', '}', "function mount(view: import('vue').Component) {", '  const app = createApp(view)', '  install(app)', "  app.mount('#app')", '}', 'void start()',
      ] : ["import App from './app/App.vue'", '', 'const app = createApp(App)', 'install(app)', "app.mount('#app')"]), '',
    ].join('\n'))
  } else if (!has('multi-window')) {
    edit(app + 'main.ts', s => s.replace(/  if \(__MULTI_WINDOW__[\s\S]*?\n  }\n/,''))
  }
  configure('frontend/modules.json', data => {
    data.recommended = data.recommended.filter(has)
    data.features = data.features.filter(([key]) => has(key))
  })
  const disabled = new Set(catalog.features.filter(([key]) => !has(key)).map(([key]) => '__' + key.toUpperCase().replaceAll('-','_') + '__'))
  for (const file of readdirSync(dest(app), { recursive:true })) {
    if (!/\.(ts|vue)$/.test(file)) continue
    edit(app + file, s => s.replace(/__[A-Z_]+__/g, id => disabled.has(id) ? 'false' : id)
      .replace(/^  if \(\w+ && false\) list\.push.*\r?\n/gm,'')
      .replace(/^declare const false: boolean\r?\n/gm,''))
  }
  // Retain shared controls referenced by the shell, installed views or other controls.
  const ui = app + 'shared/ui/'
  const pending = readdirSync(dest(app), { recursive:true })
    .filter(file => /\.(ts|vue)$/.test(file) && !file.replaceAll('\\','/').startsWith('shared/ui/'))
  const controls = new Set()
  for (const file of pending) {
    const source = readFileSync(dest(app + file),'utf8')
    for (const [,name] of source.matchAll(/\/(\w+\.vue)['"]/g)) {
      if (!controls.has(name) && existsSync(dest(ui + name))) {
        controls.add(name)
        pending.push('shared/ui/' + name)
      }
    }
  }
  for (const file of readdirSync(dest(ui))) {
    if (file.endsWith('.vue') && !controls.has(file)) remove(ui + file)
  }
  edit('docs/UI.md', text => text.split('## 更多组件')[0].split('\n').filter(line => {
    const name = line.match(/^\| `(\w+)`/)
    return !name || controls.has(name[1] + '.vue')
  }).join('\n').replace(/\[([^\]]+)\]\(\.\.\/([^)]+)\)/g, (link,title,path) =>
    existsSync(dest(path)) ? link : title))
  if (!readdirSync(dest(features + 'tools')).length) remove(features + 'tools')
}

export function trimSources(ctx) {
  rust(ctx)
  frontend(ctx)
}
