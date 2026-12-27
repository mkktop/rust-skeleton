import { computed } from 'vue'
import { useStorage } from '@vueuse/core'
import brand from '../../brand.json'
import display from '../../display.json'
import config from '../../../src-tauri/tauri.conf.json'
import { palette } from './branding'

export const defaults = { layout: display.layout, density: display.density, radius: display.radius, accent: brand.accent }
export function parseDisplay(raw: string) {
  try {
    const { layout, density, radius, accent } = JSON.parse(raw)
    if (['sidebar','top','single'].includes(layout) && ['compact','normal','spacious'].includes(density)
      && Number.isInteger(radius) && radius >= 0 && radius <= 24 && typeof accent === 'string') {
      palette(accent)
      return { layout, density, radius, accent } as typeof defaults
    }
  } catch { /* Ignore malformed local preferences. */ }
  return { ...defaults }
}
export const shortcut = useStorage(config.identifier + '.palette-key', 'Ctrl+K', undefined, {
  serializer: { read: value => /^Ctrl\+Shift\+[A-Z]$/.test(value) ? value : 'Ctrl+K', write: String },
})
export const appearance = useStorage(config.identifier + '.appearance.v1', { ...defaults }, undefined,
  { serializer: { read: parseDisplay, write: JSON.stringify } })
const tokens = ['primary','accent','hover','dark-primary','dark-accent','dark-hover']
export const style = computed(() => ({
  '--radius': appearance.value.radius + 'px',
  ...Object.fromEntries(palette(appearance.value.accent).map((color,i) => ['--brand-' + tokens[i], color])),
}))
