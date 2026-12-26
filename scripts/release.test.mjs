import test from 'node:test'
import assert from 'node:assert/strict'
import { source, manifest, publish, windows, mac, releaseTarget, verifyPublic } from './r2.mjs'

const base = source('https://updates.example.org/tools/demo')
const release = manifest(base, '1.1.0', 'signature\n', 'notes')
const bytes = Buffer.from('installer')
const key = 'tools/demo/latest.json'
const artifact = 'tools/demo/releases/1.1.0/' + windows.file

test('public downloads must match every byte across chunks and finish at the expected size', async () => {
  const check = (...parts) => verifyPublic(base.href, bytes, (_url, options) => {
    assert.equal(options.redirect, 'error')
    return new Response(new ReadableStream({
      start(controller) {
        for (const part of parts) controller.enqueue(Buffer.from(part))
        controller.close()
      },
    }))
  })
  await check('ins', 'tall', 'er')
  await assert.rejects(check('install'), /不一致/)
  await assert.rejects(check('installer', 'extra'), /不一致/)
  await assert.rejects(check('ins', 'Taller'), /不一致/)
  await assert.rejects(verifyPublic(base.href, bytes, () => new Response(bytes, { status: 206 })), /不一致/)
})

function bucket(version) {
  const calls = []
  return {
    calls,
    async send({ input }) {
      const { Key, Body } = input
      calls.push(input)
      if (Body) return {}
      if (Key === key && version) {
        return { ETag: '"old"', Body: { transformToString: async () => JSON.stringify({ version }) } }
      }
      throw Object.assign(new Error(), { name: 'NoSuchKey' })
    },
  }
}

test('restrict source and stable version', () => {
  for (const bad of ['http://example.org', 'https://user:pw@example.org', 'https://example.org/?s=secret']) {
    assert.throws(() => source(bad))
  }
  assert.throws(() => manifest(base, '1.0.0-beta', 'sig'))
  assert.equal(release.platforms['windows-x86_64'].signature, 'signature')
})

test('promote only verified bytes, preserving concurrent writes', async () => {
  for (const version of [null, '1.0.9']) {
    const s3 = bucket(version)
    const verified = []
    await publish(s3, 'test', base, release, bytes, async (url, body) => {
      verified.push(url)
      if (url.endsWith('/latest.json')) {
        assert.deepEqual(JSON.parse(body), release)
        assert.equal(s3.calls.length, 3)
        return
      }
      assert.equal(url, 'https://updates.example.org/' + artifact)
      assert.deepEqual(body, bytes)
      assert.deepEqual(s3.calls.map(c => c.Key), [key, artifact])
    })
    assert.deepEqual(verified, ['https://updates.example.org/' + artifact, 'https://updates.example.org/' + key])
    const [, binary, pointer] = s3.calls
    assert.equal(binary.IfNoneMatch, '*')
    assert.equal(pointer.Key, key)
    assert.match(pointer.CacheControl, /no-store/)
    assert.equal(version ? pointer.IfMatch : pointer.IfNoneMatch, version ? '"old"' : '*')
  }
})

test('do not promote over a different application in the same bucket prefix', async () => {
  const s3 = { send: async () => ({
    ETag: '"existing"', Body: { transformToString: async () => '{"version":"1.0.0","appId":"org.other"}' },
  }) }
  await assert.rejects(publish(s3, 'test', base, { ...release, appId: 'org.demo' }, bytes), /其他应用/)
})

test('report a stale public manifest separately after a successful write', async () => {
  const s3 = bucket('1.0.0')
  await assert.rejects(publish(s3, 'test', base, release, bytes, url => {
    if (url.endsWith('latest.json')) throw Error('stale')
  }), /已写入清单/)
  assert.equal(s3.calls.at(-1).Key, key)
})

test('public read failure keeps previous manifest intact', async () => {
  const s3 = bucket('1.0.0')
  await assert.rejects(publish(s3, 'test', base, release, bytes, () => { throw Error('offline') }), /offline/)
  assert.deepEqual(s3.calls.map(c => c.Key), [key, artifact])
})

test('reject identical or older versions before writing', async () => {
  for (const version of ['1.1.0', '1.2.0']) {
    const s3 = bucket(version)
    await assert.rejects(publish(s3, 'test', base, release, bytes))
    assert.equal(s3.calls.length, 1)
  }
})

test('resume after interruption only with identical installer', async () => {
  for (const same of [true, false]) {
    const s3 = bucket('1.0.0')
    const client = { send(command) {
      if (command.input.Key === key) return s3.send(command)
      if (command.input.Body) throw Object.assign(new Error(), { $metadata: { httpStatusCode: 412 } })
      return { Body: { transformToByteArray: async () => same ? bytes : Buffer.from('other') } }
    } }
    const result = publish(client, 'test', base, release, bytes, async () => {})
    if (same) await result
    else await assert.rejects(result)
    assert.equal(s3.calls.length, same ? 2 : 1)
  }
})

test('Apple Silicon updates use their own directory and never replace the Windows manifest', async () => {
  assert.equal(releaseTarget('darwin', 'arm64'), mac)
  assert.equal(releaseTarget('win32', 'x64'), windows)
  assert.throws(() => releaseTarget('darwin', 'x64'))
  const s3 = bucket('9.0.0')
  const update = manifest(base, '1.1.0', 'sig', 'notes', mac)
  const prefix = 'tools/demo/darwin-aarch64/'
  const path = prefix + 'releases/1.1.0/darwin-aarch64.app.tar.gz'
  assert.equal(update.platforms['darwin-aarch64'].url, 'https://updates.example.org/' + path)
  await publish(s3, 'test', base, update, bytes, async () => {})
  assert.deepEqual(s3.calls.map(c => c.Key), [prefix + 'latest.json', path, prefix + 'latest.json'])
  update.platforms[mac.key].url = release.platforms[windows.key].url
  await assert.rejects(publish(s3, 'test', base, update, bytes), /地址不匹配/)
  update.platforms[windows.key] = release.platforms[windows.key]
  await assert.rejects(publish(s3, 'test', base, update, bytes), /平台无效/)
})
