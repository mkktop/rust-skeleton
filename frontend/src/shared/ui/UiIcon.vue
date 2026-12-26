<script setup lang="ts">
const paths = {
  database: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 1 0 16 0V6M4 12a8 3 0 1 0 16 0',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  file: 'M5 4a2 2 0 0 1 2-2h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2ZM13 2v6h6M9 12h6M9 16h4',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  filter: 'M3 5h18M6 12h12M9 19h6',
  panel: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM9 4v16',
  folder: 'M3 6q0-1 1-1h6l2 3h8q1 0 1 1v10q0 1-1 1H4q-1 0-1-1ZM3 11h18',
  logs: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Zm2 5 3 3-3 3m6 0h4',
  settings: 'M10 3h4l.7 2.4 2 .9L19 5.5 21 9l-1.8 1.7v2.6L21 15l-2 3.5-2.3-.8-2 .9L14 21h-4l-.7-2.4-2-.9-2.3.8L3 15l1.8-1.7v-2.6L3 9l2-3.5 2.3.8 2-.9ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  tray: 'M12 3v11m-5-5 5 5 5-5M4 14v5h16v-5',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M21 13A9 9 0 1 1 11 3a7.5 7.5 0 0 0 10 10Z',
  copy: 'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM4 16V5q0-2 2-2h10',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  edit: 'M4 16 16 4a2.1 2.1 0 0 1 3 3L7 19l-4 1ZM14 6l3 3M12 20h9',
  upload: 'M4 15v5h16v-5M12 16V4m-5 5 5-5 5 5',
  refresh: 'M20 10a8 8 0 1 0-2 8M20 4v6h-6',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM16 16l5 5',
  check: 'm5 12 5 5L20 7',
  close: 'M6 6l12 12M6 18 18 6',
  back: 'm15 6-6 6 6 6',
  next: 'm9 6 6 6-6 6',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  history: 'M4 10a8 8 0 1 1 1 7M4 5v5h5m3-2v5l3 2',
  empty: 'M3 14l4-9h10l4 9v6H3zM3 14h5l2 2h4l2-2h5',
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v3',
}
defineProps<{ name: keyof typeof paths }>()
</script>

<template>
  <svg viewBox="0 0 24 24" aria-hidden="true" class="ui-icon">
    <path :d="paths[name]" :stroke-width="name === 'more' ? 3.5 : undefined" />
  </svg>
</template>
