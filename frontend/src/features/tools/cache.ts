// A bounded cache for non-sensitive values. Do not store credentials here.
export function localCache(storage: Storage, namespace: string, limit = 1024 * 1024) {
  type Entry = [string, string, number]
  const key = namespace + '.cache.v1'
  function read(): Entry[] {
    let data: unknown
    // Unreadable data would otherwise block every later save. The next write replaces it.
    try { data = JSON.parse(storage.getItem(key) || '[]') } catch { return [] }
    if (!Array.isArray(data)) return []
    return data.filter(row => Array.isArray(row) && typeof row[0] === 'string' &&
      typeof row[1] === 'string' && Number.isFinite(row[2]) && row[2] > Date.now()) as Entry[]
  }
  return (action: 'save'|'delete'|'list'|'clear', id = '', value = '', ttl = 3600) => {
    const rows = action === 'clear' ? [] : read().filter(row => action === 'list' || row[0] !== id)
    if (action === 'save') {
      if (!id || !Number.isFinite(ttl) || ttl <= 0 || value.length > 65536) throw Error('Invalid cache entry')
      rows.unshift([id, value, Date.now() + ttl * 1000])
    }
    if (rows.length > 100) rows.length = 100
    while (rows.length && new TextEncoder().encode(JSON.stringify(rows)).length > limit) rows.pop()
    storage.setItem(key, JSON.stringify(rows))
    return rows.map(([name, text]) => [name, text])
  }
}
