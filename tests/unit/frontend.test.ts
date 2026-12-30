import { describe, it, expect } from 'vitest'
import { preset, resolveModules } from '../../frontend/src/features/creator/preset'
import { localCache } from '../../frontend/src/features/tools/cache'
import { createReader, encode, parseHex } from '../../frontend/src/features/tools/serial'
import display from '../../frontend/display.json'
import { palette, presets } from '../../frontend/src/app/branding'
import { addressName, fileSize } from '../../frontend/src/shared/format'

describe('creator', () => {
  const graph = { tasks:['drop-files'], sqlite:['tasks'], 'file-tools':['drop-files'] }
  it('adds dependencies in catalog order and removes every dependent', () => {
    const modules = resolveModules(['sqlite','cache','file-tools'],graph)
    expect(modules).toEqual(['drop-files','tasks','sqlite','cache','file-tools'])
    expect(resolveModules(modules,graph,'drop-files')).toEqual(['cache'])
  })
  it('keeps secrets, paths, and unrelated fields out of presets', () => {
    const safe = { display, accent:'#112233', modules:['sqlite'], example:false, splash:true }
    expect(preset.parse({ ...safe, password:'secret', icon:'private', url:'private', display:{ ...display, private:true } })).toEqual(safe)
    expect(preset.safeParse({ ...safe, modules:['invalid'] }).success).toBe(false)
    expect(preset.safeParse({ ...safe, display:{ ...display, radius:50 } }).success).toBe(false)
  })
})
it('normalizes extremely light and dark colors', () => {
  expect(palette('#ffffff')[0]).not.toBe('#ffffff')
  expect(palette('#000000')[4]).not.toBe('#000000')
  expect(() => palette('red;background:blue')).toThrow()
})
it('keeps every preset readable in light and dark mode', () => {
  const luminance = (hex:string) => [1,3,5].map(i => parseInt(hex.slice(i,i + 2),16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    .reduce((sum,c,i) => sum + c * [0.2126,0.7152,0.0722][i],0)
  const contrast = (a:string,b:string) => {
    const [high,low] = [luminance(a),luminance(b)].sort((x,y) => y - x)
    return (high + 0.05) / (low + 0.05)
  }
  for (const [name,[primary,accent,hover,darkPrimary,darkAccent,darkHover]] of Object.entries(presets)) {
    for (const [text,surface] of [['#ffffff',primary],[accent,'#ffffff'],[accent,hover],['#ffffff',darkPrimary],[darkAccent,'#2a2a2c'],[darkAccent,darkHover]]) {
      expect(contrast(text,surface),`${name} ${text} on ${surface}`).toBeGreaterThanOrEqual(4.5)
    }
  }
})
it('cache updates keys, deletes and clears only its own namespace', () => {
  const map = new Map<string,string>()
  const storage = { getItem:(k:string) => map.get(k), setItem:(k:string,v:string) => map.set(k,v) } as unknown as Storage
  const cache = localCache(storage,'a')
  localCache(storage,'b')('save','k','b')
  cache('save','k','first')
  expect(cache('save','k','next')).toEqual([['k','next']])
  expect(cache('delete','k')).toEqual([])
  cache('clear')
  expect(localCache(storage,'b')('list')).toEqual([['k','b']])
})
it('cache recovers from unreadable stored data', () => {
  let stored = '{broken'
  const storage = { getItem:() => stored, setItem:(_:string,v:string) => { stored = v } } as unknown as Storage
  const cache = localCache(storage,'a')
  expect(cache('list')).toEqual([])
  expect(cache('save','k','v')).toEqual([['k','v']])
})
describe('serial', () => {
  it('parses byte pairs and rejects ambiguous input', () => {
    for (const text of ['AA 55 0D','aa550d','0xAA, 0x55,0x0d']) expect(parseHex(text)).toEqual([0xaa,0x55,0x0d])
    for (const text of ['','A','AA 5','0x','GG','AA-55']) expect(parseHex(text)).toBeNull()
  })
  it('adds line endings to text only', () => {
    expect(encode('AT',false,'crlf')).toEqual([65,84,13,10])
    expect(encode('',false,'cr')).toEqual([13])
    expect(encode('好',false,'none')).toEqual([0xe5,0xa5,0xbd])
    expect(encode('41',true,'crlf')).toEqual([0x41])
  })
  it('joins characters split between reads', () => {
    const reader = createReader()
    const bytes = new TextEncoder().encode('温度 25℃\n')
    expect([...bytes].map(byte => reader.read([byte],false)).join('')).toBe('温度 25℃\n')
  })
  it('wraps HEX output and starts a new line when the view changes', () => {
    const reader = createReader(4)
    expect(reader.read([1,2,255],true)).toBe('01 02 FF ')
    expect(reader.read([16,17],true)).toBe('10\n11 ')
    expect(reader.read([79,75],false)).toBe('\nOK')
    expect(reader.read([10],false)).toBe('\n')
    expect(reader.read([1],true)).toBe('01 ')
    reader.clear()
    expect(reader.read([2,3,4,5],true)).toBe('02 03 04 05\n')
  })
})

describe('format', () => {
  it('picks a readable unit', () => {
    expect([0,1023,1536,3 * 1048576,5 * 1073741824].map(fileSize)).toEqual(['0 B','1023 B','1.5 KiB','3.0 MiB','5.00 GiB'])
  })
  it('names a download after its address and keeps malformed input readable', () => {
    expect(addressName('https://files.example.org/a/%E6%89%8B%E5%86%8C.pdf')).toBe('手册.pdf')
    expect(addressName('https://files.example.org/')).toBe('files.example.org')
    expect(addressName('https://files.example.org/bad%ZZ.zip')).toBe('https://files.example.org/bad%ZZ.zip')
  })
})
