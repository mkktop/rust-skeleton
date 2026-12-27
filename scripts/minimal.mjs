// The bare window has its own entry points, independent of the application shell.
import { writeFileSync, mkdirSync } from 'node:fs'
import { stringify } from 'smol-toml'

export function minimal({ dest, o, workspace, desktop, configure, remove }) {
  remove('crates', 'scripts', 'docs', 'src-tauri/src', 'src-tauri/tests', 'src-tauri/capabilities',
    'frontend/src/app', 'frontend/src/shared', 'frontend/src/features', 'frontend/src/env.d.ts',
    'frontend/display.json', 'frontend/modules.json', 'CHANGELOG.md', '.github/workflows/release.yml')
  const write = (file, text) => writeFileSync(dest(file), text)
  workspace.workspace.members = ['src-tauri']
  write('Cargo.toml', stringify(workspace))
  mkdirSync(dest('src-tauri/src'))
  delete desktop.lib
  delete desktop.features
  delete desktop.target
  delete desktop['dev-dependencies']
  desktop.dependencies = { tauri: desktop.dependencies.tauri }
  write('src-tauri/src/main.rs', `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("failed to run desktop application");
}
`)
  configure('package.json', pkg => {
    for (const key of Object.keys(pkg.scripts)) {
      if (!['dev','build','web','build:web','tauri'].includes(key)) delete pkg.scripts[key]
    }
    pkg.scripts.check = 'vue-tsc --noEmit -p frontend/tsconfig.json'
    pkg.devDependencies = { '@tauri-apps/cli': pkg.devDependencies['@tauri-apps/cli'] }
  })
  configure('frontend/package.json', pkg => { pkg.dependencies = { vue:pkg.dependencies.vue } })
  write('frontend/index.html', `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${o.product}</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`)
  write('frontend/vite.config.ts', `import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: { host: '127.0.0.1', port: 1420, strictPort: true },
})
`)
  write('frontend/src/main.ts', `import { createApp } from 'vue'
import App from './App.vue'

createApp(App).mount('#app')
`)
  write('frontend/src/App.vue', `<script setup lang="ts">
import brand from '../brand.json'
import mark from './assets/${o.icon?.toLowerCase().endsWith('.png') ? 'mark.png' : 'mark.svg'}'
const title = document.title
</script>

<template>
  <main>
    <img :src="mark" alt="" width="64" height="64" />
    <h1>{{ title }}</h1>
    <p v-if="brand.tagline">{{ brand.tagline }}</p>
  </main>
</template>

<style>
:root { color-scheme: light dark; font: 16px system-ui, sans-serif; }
body { margin: 0; }
main { min-height: 100vh; display: grid; place-content: center; justify-items: center; }
h1 { font-size: 1.5rem; margin: 1rem 0 0; }
p { opacity: .72; }
</style>
`)
}
