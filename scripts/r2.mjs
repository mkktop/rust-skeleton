import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import semver from 'semver'
import { versionNumber } from './version.mjs'

import { windows, platform, artifacts } from './platforms.mjs'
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

async function get(s3, params) {
  try {
    return await s3.send(new GetObjectCommand(params))
  } catch (err) {
    if (err.name === 'NoSuchKey') return null
    throw err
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

export async function publish(s3, Bucket, base, latest, files, verify = verifyPublic) {
  const prefix = base.pathname.slice(1)
  const pointer = { Bucket, Key: prefix + 'latest.json' }
  const prev = await get(s3, pointer)
  if (prev) {
    const current = JSON.parse(await prev.Body.transformToString())
    if (current.appId && current.appId !== latest.appId) {
      throw new Error('更新目录已用于其他应用，请检查应用标识和 UPDATE_BASE_URL')
    }
    if (!prev.ETag || !semver.gt(latest.version, current.version)) {
      throw new Error('新版本必须高于当前版本，不能覆盖或回退')
    }
  }

  const folder = 'releases/' + latest.version + '/'
  for (const { name, bytes, url } of artifacts(latest, files, new URL(folder, base))) {
    const path = folder + name
    const dest = { Bucket, Key: prefix + path }
    try {
      await s3.send(new PutObjectCommand({
        ...dest, Body: bytes, ContentType: 'application/octet-stream',
        CacheControl: 'public, max-age=31536000, immutable', IfNoneMatch: '*',
      }))
    } catch (err) {
      if (err.$metadata?.httpStatusCode !== 412) throw err
      // A previous publish may have stopped before promoting the manifest.
      const existing = await get(s3, dest)
      if (!existing || !bytes.equals(await existing.Body.transformToByteArray())) {
        throw new Error('同版本安装包已存在且内容不同，请提升版本号')
      }
    }
    try {
      await verify(url, bytes)
    } catch (err) {
      throw new Error('公网安装包验证失败，清单未更改。' + err.message)
    }
  }
  const body = JSON.stringify(latest, null, 2)
  await s3.send(new PutObjectCommand({
    ...pointer, Body: body, ContentType: 'application/json',
    CacheControl: 'no-store, max-age=0', ...(prev ? { IfMatch: prev.ETag } : { IfNoneMatch: '*' }),
  }))
  try {
    await verify(new URL('latest.json', base).href, Buffer.from(body))
  } catch (err) {
    throw new Error('R2 已写入清单，公网尚未确认。请检查缓存后运行 npm run release:verify -- --remote。' + err.message)
  }
}
