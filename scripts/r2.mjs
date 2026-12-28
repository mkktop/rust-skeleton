import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import semver from 'semver'
import { artifacts } from './platforms.mjs'
import { verifyPublic } from './artifacts.mjs'

async function get(s3, params) {
  try {
    return await s3.send(new GetObjectCommand(params))
  } catch (err) {
    if (err.name === 'NoSuchKey') return null
    throw err
  }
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

function storage(required) {
  const account = required('R2_ACCOUNT_ID')
  if (!/^[0-9a-f]{32}$/i.test(account)) throw new Error('R2_ACCOUNT_ID 格式无效')
  return {
    bucket: required('R2_BUCKET'),
    client: new S3Client({
      region: 'auto', endpoint: 'https://' + account + '.r2.cloudflarestorage.com',
      forcePathStyle: true, requestChecksumCalculation: 'WHEN_REQUIRED',
      credentials: { accessKeyId: required('R2_ACCESS_KEY_ID'), secretAccessKey: required('R2_SECRET_ACCESS_KEY') },
    }),
  }
}

export async function publishR2(required, base, latest, files) {
  const { client, bucket } = storage(required)
  try {
    await publish(client, bucket, base, latest, files)
  } finally {
    client.destroy()
  }
}
