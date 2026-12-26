import type { Component } from 'vue'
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
