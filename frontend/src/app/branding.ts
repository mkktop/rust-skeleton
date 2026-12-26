import palettes from './palettes.json'

export const presets = palettes
const hex = /^#[0-9a-f]{6}$/i

// Custom colors retain their chosen hue. Adjust the button and link colors for legibility.
function mix(color: string, target: string, amount: number) {
  const channel = (value: string, i: number) => parseInt(value.slice(i, i + 2), 16)
  return '#' + [1, 3, 5].map(i => Math.round(channel(color, i) * (1 - amount) +
    channel(target, i) * amount).toString(16).padStart(2, '0')).join('')
}
function luminance(color: string) {
  return [1, 3, 5].reduce((sum, i, index) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255
    return sum + [0.2126, 0.7152, 0.0722][index] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  }, 0)
}
export function palette(value: string) {
  if (Object.hasOwn(presets, value)) {
    const colors = presets[value as keyof typeof presets]
    if (colors.length === 6 && colors.every(color => hex.test(color))) return colors
  }
  if (!hex.test(value)) throw Error('Invalid brand accent')
  let primary = value
  let bright = value
  while (luminance(primary) > 0.17) primary = mix(primary, '#000000', 0.1)
  while (luminance(bright) < 0.46) bright = mix(bright, '#ffffff', 0.1)
  return [primary, primary, mix(primary, '#ffffff', 0.91), primary, bright, mix(bright, '#121520', 0.16)]
}
