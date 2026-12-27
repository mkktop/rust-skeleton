import { versionNumber } from './version.mjs'

import { windows, platform } from './platforms.mjs'
export const file = platform(windows).file

export function source(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !/^\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]*$/.test(url.pathname)) {
    throw new Error('UPDATE_BASE_URL 必须为不含凭据、参数和片段的 HTTPS 目录地址')
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url
}

export function manifest(base, version, signature, notes = '', id = windows) {
  versionNumber(version)
  const url = new URL('releases/' + version + '/' + platform(id).file, base).href
  return {
    version, notes, pub_date: new Date().toISOString(),
    platforms: { [id]: { url, signature: signature.trim() } },
  }
}

export async function verifyPublic(url, bytes, request = fetch) {
  const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(120000) })
  const mismatch = new Error('公网内容与本地产物不一致，请检查域名、访问权限和缓存。')
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel()
    throw mismatch
  }
  // Compare decoded bytes incrementally. Compressed responses can have a different Content-Length.
  let offset = 0
  for await (const chunk of response.body) {
    if (!bytes.subarray(offset, offset + chunk.length).equals(chunk)) throw mismatch
    offset += chunk.length
  }
  if (offset !== bytes.length) throw mismatch
}
