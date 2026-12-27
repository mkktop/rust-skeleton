import { describe, it, expect } from 'vitest'
import { preset, resolveModules } from '../../frontend/src/features/creator/preset'
import { localCache } from '../../frontend/src/features/tools/cache'
import display from '../../frontend/display.json'
import { palette } from '../../frontend/src/app/branding'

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
