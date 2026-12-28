import { defineConfig } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { parse } from 'smol-toml'
import catalog from './modules.json'
import vue from '@vitejs/plugin-vue'
import config from '../src-tauri/tauri.conf.json'
import brand from './brand.json'
import { palette } from './src/app/branding'

// Build the first frame into the document so it can paint before the WebView loads Vue.
const escapeText = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('%', '&#37;')
const title = escapeText(config.productName)
if (!['mark.svg', 'mark.png'].includes(brand.icon) || typeof brand.splash !== 'boolean'
  || typeof brand.tagline !== 'string' || [...brand.tagline].length > 64) throw Error('Invalid frontend/brand.json')
const icon = '/src/assets/' + brand.icon
const names = ['primary', 'accent', 'hover', 'dark-primary', 'dark-accent', 'dark-hover']
const theme = palette(brand.accent).map((color, i) => '--brand-' + names[i] + ':' + color).join(';')
const splash = brand.splash ? [
  '<div id="startup" class="launch" role="status" aria-busy="true">',
  '<img src="' + icon + '" alt="" width="78" height="78">',
  '<strong>' + title + '</strong>',
  brand.tagline ? '<small>' + escapeText(brand.tagline) + '</small>' : '',
  '<i aria-hidden="true"></i></div>',
].join('') : ''

// Use Cargo's actual feature graph, including transitive feature dependencies.
const features = parse(readFileSync(new URL('../src-tauri/Cargo.toml', import.meta.url), 'utf8')).features as Record<string, string[]>
const namesOfModules = (catalog.features as string[][]).map(([name]) => name)
const graph = Object.fromEntries(namesOfModules.map(name => [name, features[name].filter(dep => namesOfModules.includes(dep))]))
const enabled = new Set(features.default)
for (const name of enabled) for (const dependency of graph[name] ?? []) enabled.add(dependency)
export default defineConfig({
  define: {
    __GENERATED__: existsSync(new URL('../template.json', import.meta.url)),
    __DEPENDENCIES__: JSON.stringify(graph),
    ...Object.fromEntries(namesOfModules.map(name => ['__' + name.toUpperCase().replaceAll('-', '_') + '__', enabled.has(name)])),
  },
  plugins: [vue(), {
    name: 'desktop-brand',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace('__MARK__', icon).replace('<!-- title -->', () => title)
          .replace('<!-- startup -->', () => splash)
      },
    },
  }, {
    // Inject validated theme tokens after Vite's HTML proxy pass.
    name: 'first-frame-theme',
    transformIndexHtml: {
      order: 'post',
      handler: () => [{ tag: 'style', children: ':root{' + theme + '}', injectTo: 'head-prepend' }],
    },
  }],
  // Avoid a dev-server reload (and loss of wizard state) on first navigation.
  optimizeDeps: { include: ['@lucide/vue','@vueuse/core','pinia','vue-router', ...(existsSync(new URL('./src/features/creator', import.meta.url)) ? ['zod'] : [])] },
  server: { host: '127.0.0.1', port: 1420, strictPort: true },
})
