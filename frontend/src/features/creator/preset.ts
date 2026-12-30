import { z } from 'zod'
import catalog from '../../../modules.json'

const keys = catalog.features.map(f => f[0])
// Only these fields may cross the persistence boundary. Zod strips other form fields.
export const preset = z.object({
  mode: z.enum(['minimal','selected','full']).optional(),
  platform: z.enum(['windows','macos','both']).optional(),
  modules: z.array(z.enum(keys)).max(keys.length),
  accent: z.union([z.enum(['blue','indigo','ocean','jade','berry']), z.string().regex(/^#[0-9a-f]{6}$/i)]),
  example: z.boolean(), splash: z.boolean(),
  display: z.object({
    layout: z.enum(['sidebar','top','single']),
    radius: z.number().int().min(0).max(24),
    density: z.enum(['compact','normal','spacious']),
    effect: z.enum(['none','mica','acrylic']),
    titlebar: z.enum(['native','custom']),
    home: z.enum(['auto','home','settings','files','logs','cache','sqlite','websocket','serial','downloads']),
  }),
})
export function resolveModules(input: string[], graph: Record<string,string[]>, exclude?: string) {
  const chosen = new Set(input)
  for (const key of chosen) for (const dep of graph[key] ?? []) chosen.add(dep)
  function remove(key: string) {
    if (!chosen.delete(key)) return
    for (const other of chosen) if (graph[other]?.includes(key)) remove(other)
  }
  if (exclude) remove(exclude)
  return keys.filter(key => chosen.has(key))
}
