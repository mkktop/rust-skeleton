import type { Component } from 'vue'
// creator:start
import { defineAsyncComponent } from 'vue'
// creator:end
import TextStats from '../features/text_stats/TextStats.vue'

interface Page {
  title: string
  titleEn?: string
  component: Component
  icon: string
}

// Entries appear in sidebar order. The first page opens on launch.
export const pages: Page[] = [
  { title: '文本统计', titleEn: 'Text analysis', component: TextStats, icon: 'M4 4h16v16H4zM8 8h8m-8 4h8m-8 4h4' },
]

// creator:start
if (import.meta.env.DEV) {
  pages.unshift({
    title: '新建项目', titleEn: 'New project',
    component: defineAsyncComponent(() => import('../features/creator/Creator.vue')),
    icon: 'M3 6h7l2 2h9v12H3ZM12 11v6M9 14h6',
  })
}
// creator:end
