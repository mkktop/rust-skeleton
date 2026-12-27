// Serial devices deliver arbitrary byte boundaries. Keep decoding state in one place
// so the page can switch between text and HEX while a device stays connected.
export const endings = { none: '', lf: '\n', cr: '\r', crlf: '\r\n' }
export type Ending = keyof typeof endings
export const MAX_SEND = 4096

// Accepts "AA 55", "AA55", "0xAA, 0x55". Returns null instead of guessing at half a byte.
export function parseHex(text: string): number[] | null {
  const bytes: number[] = []
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const digits = token.replace(/^0x/i, '')
    if (!digits || digits.length % 2 || !/^[0-9a-f]+$/i.test(digits)) return null
    for (let i = 0; i < digits.length; i += 2) bytes.push(parseInt(digits.slice(i, i + 2), 16))
  }
  return bytes.length ? bytes : null
}

export function encode(text: string, hex: boolean, ending: Ending): number[] | null {
  return hex ? parseHex(text) : [...new TextEncoder().encode(text + endings[ending])]
}

// One reader per connection. A UTF-8 character split across two reads is held back
// until its remaining bytes arrive.
export function createReader(width = 16) {
  let decoder = new TextDecoder()
  let mode: 'text' | 'hex' = 'text'
  let column = 0
  let fresh = true
  function enter(next: typeof mode) {
    if (mode === next) return ''
    mode = next
    column = 0
    decoder = new TextDecoder()
    return fresh ? '' : '\n'
  }
  function read(bytes: ArrayLike<number>, hex: boolean) {
    let output = enter(hex ? 'hex' : 'text')
    if (hex) {
      for (const byte of Array.from(bytes)) {
        output += byte.toString(16).padStart(2, '0').toUpperCase()
        column = (column + 1) % width
        output += column ? ' ' : '\n'
      }
    } else output += decoder.decode(Uint8Array.from(bytes), { stream: true })
    if (output) fresh = output.endsWith('\n')
    return output
  }
  return { read, clear() { column = 0; fresh = true } }
}
