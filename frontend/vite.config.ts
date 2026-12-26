import { defineConfig } from 'vite'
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

export default defineConfig({
  plugins: [vue(), {
    name: 'desktop-brand',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace('<!-- theme -->', '<style>:root{' + theme + '}</style>')
          .replace('__MARK__', icon).replace('<!-- title -->', () => title)
          .replace('<!-- startup -->', () => splash)
      },
    },
  }],
  server: { host: '127.0.0.1', port: 1420, strictPort: true },
})
