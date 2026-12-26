<template>
  <svg class="art" viewBox="0 0 284 128" aria-hidden="true">
    <defs>
      <pattern id="mesh" width="36" height="18" patternUnits="userSpaceOnUse">
        <path d="M0 9 18 0l18 9-18 9Z" stroke="currentColor" stroke-width=".65" opacity=".32"/>
      </pattern>
      <radialGradient id="falloff">
        <stop stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/>
      </radialGradient>
      <mask id="grid-fade"><ellipse cx="147" cy="70" rx="140" ry="65" fill="url(#falloff)"/></mask>
      <linearGradient id="tile" x1=".15" y1="0" x2=".8" y2="1">
        <stop stop-color="var(--brand-dark-accent)"/><stop offset=".8" stop-color="var(--brand-primary)"/>
      </linearGradient>
      <linearGradient id="edge">
        <stop stop-color="var(--brand-primary)"/><stop offset=".5" stop-color="var(--brand-primary)"/>
        <stop offset=".51" stop-color="var(--brand-accent)"/><stop offset="1" stop-color="var(--brand-accent)"/>
      </linearGradient>
      <path id="plate" d="M-48 1Q-52-1-48-3L-5-25Q0-27 5-25L48-3Q52-1 48 1L5 23Q0 25-5 23Z"/>
    </defs>
    <rect width="284" height="128" fill="url(#mesh)" mask="url(#grid-fade)" stroke="none"/>
    <g transform="translate(146,41)" stroke-width="1">
      <g stroke="currentColor" opacity=".65">
        <path d="M-48 43l-33 17h-29m158-17 34 17h20M-49 1l-29-15h-20M49 1l30-15h25" stroke-dasharray="3 4"/>
        <circle v-for="x in [-110, 102]" :key="x" :cx="x" cy="60" r="2.8" fill="var(--surface)"/>
        <path d="M-111 23h9m-4.5-4.5v9M85 11h8m-4-4v8M-66 65h6m-3-3v6"/>
        <circle cx="104" cy="-14" r="2" fill="currentColor"/>
        <circle cx="-98" cy="-14" r="2" fill="currentColor"/>
      </g>
      <use href="#plate" y="53" fill="var(--accent)" stroke="none" opacity=".09"/>
      <g v-for="y in [44,22]" :key="y" :transform="'translate(0 '+y+')'" stroke="currentColor" stroke-opacity=".7">
        <use href="#plate" y="6" fill="var(--hover)"/>
        <use href="#plate" fill="var(--surface)"/>
        <use href="#plate" fill="var(--accent)" fill-opacity=".08"/>
      </g>
      <path d="M-48-1h96q2 0 2 2v6q0 2-2 3L5 32q-5 2-10 0l-43-22q-2-1-2-3v-6q0-2 2-2Z" fill="url(#edge)" stroke="none"/>
      <use href="#plate" stroke="var(--brand-dark-accent)" fill="url(#tile)"/>
      <path d="m-11-7-10 6 10 5M11-7l10 6-10 5M6-10-6 8" stroke="white" stroke-width="3.3"/>
      <path d="M-50 11v30m100-30v30M0 35v28" stroke="currentColor" stroke-dasharray="2 4" opacity=".48"/>
    </g>
  </svg>
</template>

<style scoped>
.art { width: 254px; height: 116px; color: var(--accent); flex-shrink: 0; }
@media (max-width: 900px) { .art { width: 195px; height: 94px; } }
@media (max-width: 625px), (max-height: 570px) { .art { display: none; } }
</style>
