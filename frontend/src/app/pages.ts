import type { Component } from 'vue'
import { defineAsyncComponent } from 'vue'
// example:start
import TextStats from '../features/text_stats/TextStats.vue'
// example:end

interface Page {
  title: string
  titleEn?: string
  component: Component
  icon: string
}

// Entries appear in sidebar order. The first page opens on launch.
export const pages: Page[] = [
  // pages:entries
// example:start
  { title: '文本统计', titleEn: 'Text analysis', component: TextStats, icon: 'M4 6V4h16v2M12 4v16M8 20h8' },
// example:end
]

// creator:start
if (import.meta.env.DEV) {
  pages.unshift({
    title: '新建项目', titleEn: 'New project',
    component: defineAsyncComponent(() => import('../features/creator/Creator.vue')),
    icon: 'M3 6a2 2 0 0 1 2-2h5l2.5 3H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM12 10.5v6M9 13.5h6',
  })
}
// creator:end
