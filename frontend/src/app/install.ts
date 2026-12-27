import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import type { App } from 'vue'

export function install(app: App) {
  app.use(createPinia())
  app.use(createRouter({
    history: createWebHashHistory(),
    routes: [{ path: '/:view?', component: { render: () => null } }, { path: '/:rest(.*)*', redirect: '/' }],
  }))
}
