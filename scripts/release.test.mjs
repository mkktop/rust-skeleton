import test from 'node:test'
import assert from 'node:assert/strict'
import { publish } from './r2.mjs'
import { source, manifest, file, verifyPublic } from './artifacts.mjs'

const base = source('https://updates.example.org/tools/demo')
const release = manifest(base, '1.1.0', 'signature\n', 'notes')
const bytes = Buffer.from('installer')
const files = new Map([[file,bytes]])
const key = 'tools/demo/latest.json'
const artifact = 'tools/demo/releases/1.1.0/' + file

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
    await publish(s3, 'test', base, release, files, async (url, body) => {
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
  await assert.rejects(publish(s3, 'test', base, { ...release, appId: 'org.demo' }, files), /其他应用/)
})

test('report a stale public manifest separately after a successful write', async () => {
  const s3 = bucket('1.0.0')
  await assert.rejects(publish(s3, 'test', base, release, files, url => {
    if (url.endsWith('latest.json')) throw Error('stale')
  }), /已写入清单/)
  assert.equal(s3.calls.at(-1).Key, key)
})

test('public read failure keeps previous manifest intact', async () => {
  const s3 = bucket('1.0.0')
  await assert.rejects(publish(s3, 'test', base, release, files, () => { throw Error('offline') }), /offline/)
  assert.deepEqual(s3.calls.map(c => c.Key), [key, artifact])
})

test('reject identical or older versions before writing', async () => {
  for (const version of ['1.1.0', '1.2.0']) {
    const s3 = bucket(version)
    await assert.rejects(publish(s3, 'test', base, release, files))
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
    const result = publish(client, 'test', base, release, files, async () => {})
    if (same) await result
    else await assert.rejects(result)
    assert.equal(s3.calls.length, same ? 2 : 1)
  }
})

import { createHash } from 'node:crypto'
import { providers, target, endpoint, metadata, combine } from './channels.mjs'
import { publishGithub } from './github.mjs'

const github = providers({ github:'org/demo' })[0]
const commit = 'a'.repeat(40)
const githubData = version => metadata(github, version, 'signed', 'Release notes', 'org.demo')

test('legacy R2 stays compatible, multiple sources are ordered and use separate paths', () => {
  const config = { baseUrl:base.href, github:github.repo, customUrl:'https://mirror.example.org/test', primary:'github' }
  const all = providers(config)
  assert.deepEqual(all.map(p => p.id), ['github','r2','custom'])
  assert.equal(endpoint(all[0]), 'https://github.com/org/demo/releases/latest/download/latest.json')
  assert.equal(endpoint(all[1]), base.href + 'latest.json')
  assert.equal(target(all[2],'1.2.3-beta.1').latest,'https://mirror.example.org/test/beta/latest.json')
  assert.equal(target(all[1],'1.2.3').url, base.href + 'releases/1.2.3/' + file)
  assert.equal(providers(config,{ UPDATE_PRIMARY:'custom' })[0].id,'custom')
  for (const github of ['org','org/demo/extra','org/..','https://github.com/org/demo','org/a?token=x','org/a#b']) {
    assert.throws(() => providers({ github }))
  }
  assert.throws(() => providers({ primary:'github', baseUrl:base.href }))
  assert.throws(() => providers({ ...config, customUrl:base.href }))
  assert.throws(() => providers({ customUrl:'http://insecure.example.org' }))
})

test('R2 beta publication never writes the stable pointer', async () => {
  const provider = providers({baseUrl:base.href})[0]
  const data = metadata(provider,'1.2.0-beta.3','signature','','org.demo')
  const s3 = bucket(null)
  await publish(s3,'bucket',target(provider,data.version).base,data,files,async () => {})
  assert.equal(s3.calls[2].Key,'tools/demo/beta/latest.json')
  assert.equal(s3.calls[1].Key,'tools/demo/beta/releases/1.2.0-beta.3/'+file)
})

function githubFixture(latest, options = {}) {
  const calls = []
  const assets = new Map()
  const dest = target(github,latest.version)
  const api = 'https://api.github.com/repos/org/demo'
  const mock = async (url, init) => {
    const path = new URL(url)
    calls.push([init.method || 'GET',path.pathname])
    if (path.host === 'api.github.com' || path.host === 'uploads.github.com') {
      assert.equal(init.headers.Authorization,'Bearer test-token')
      assert.equal(init.redirect,'error')
      if (url === api+'/commits/v'+latest.version) return Response.json({ sha:options.commit ?? commit })
      if (url === api+'/releases?per_page=100&page=1') return Response.json(options.list ?? [])
      if (url === api+'/releases' && init.method === 'POST') {
        const data = JSON.parse(init.body)
        assert.equal(data.draft,true)
        assert.equal(data.prerelease,dest.beta)
        return Response.json({ ...data, assets:[], id:123 })
      }
      if (path.host === 'uploads.github.com') {
        assert.equal(path.pathname,'/repos/org/demo/releases/123/assets')
        const name = path.searchParams.get('name')
        assets.set(name,init.body)
        const digest = 'sha256:' + createHash('sha256').update(init.body).digest('hex')
        return Response.json({ name, state:'uploaded', size:init.body.length, digest:options.digest ?? digest })
      }
      assert.equal(url,api+'/releases/123')
      assert.equal(init.method,'PATCH')
      assert.deepEqual(JSON.parse(init.body), { draft:false, make_latest:dest.beta?'false':'true' })
      assert.equal(assets.size,options.count ?? 3)
      return Response.json({})
    }
    assert.equal(init.headers,undefined)
    assert.equal(init.redirect,'manual')
    if (url === endpoint(github)) return Response.redirect(dest.latest)
    if (url.startsWith(dest.directory.href)) return Response.redirect('https://' + (options.cdn || 'release-assets.githubusercontent.com') + '/' + path.pathname.split('/').pop())
    assert.equal(path.host,'release-assets.githubusercontent.com')
    return new Response(assets.get(path.pathname.slice(1)))
  }
  return { calls, assets, mock }
}

test('publish a draft after all digests match, beta never replaces GitHub Latest', async () => {
  for (const version of ['1.2.0','1.3.0-beta.1']) {
    const latest = githubData(version)
    const { assets, mock } = githubFixture(latest)
    await publishGithub(github,latest,files,'test-token',commit,mock)
    assert.deepEqual(JSON.parse(assets.get('latest.json').toString()),latest)
    assert.equal(assets.get(file+'.sig').toString(),'signed\n')
  }
})

test('stop before promotion on tag mismatch, downgrade, conflicting draft or corrupt attachment', async () => {
  const latest = githubData('1.2.0')
  for (const options of [{commit:'b'.repeat(40)}, {digest:'invalid'},
    {list:[{tag_name:'v1.3.0',prerelease:false}]}, {list:[{tag_name:'v1.2.0',draft:true}]}]) {
    const { mock,calls } = githubFixture(latest,options)
    await assert.rejects(publishGithub(github,latest,files,'test-token',commit,mock))
    assert.ok(!calls.some(([method]) => method === 'PATCH'))
  }
})

test('GitHub public verification never follows an untrusted redirect', async () => {
  const latest = githubData('1.2.0')
  const { mock, calls } = githubFixture(latest,{cdn:'other.example.org'})
  await assert.rejects(publishGithub(github,latest,files,'test-token',commit,mock),/尚未确认/)
  assert.ok(!calls.some(([,path]) => path === '/latest.json'))
})

import { platforms } from './platforms.mjs'

test('one manifest promotes all signed architectures and both disk images together', async () => {
  const builds = platforms('both')
  const packages = new Map()
  for (const { file, dmg } of builds) {
    packages.set(file,Buffer.from(file))
    if (dmg) packages.set(dmg,Buffer.from(dmg))
  }
  const parts = provider => builds.map(({id}) => metadata(provider,'2.0.0','sig-'+id,'notes','org.demo',undefined,id))
  const latest = combine(parts(github),builds)
  assert.equal(latest.platforms['darwin-aarch64'].url,'https://github.com/org/demo/releases/download/v2.0.0/darwin-aarch64.app.tar.gz')
  const { assets, mock } = githubFixture(latest,{count:9})
  await publishGithub(github,latest,packages,'test-token',commit,mock)
  for (const [name,bytes] of packages) assert.deepEqual(assets.get(name),bytes)
  assert.equal(assets.get('darwin-x86_64.app.tar.gz.sig').toString(),'sig-darwin-x86_64\n')
  const staticParts = parts(providers({baseUrl:base.href})[0])
  const s3 = bucket(null)
  await publish(s3,'test',base,combine(staticParts,builds),packages,async () => {})
  assert.equal(s3.calls.at(-1).Key,key)
  assert.equal(s3.calls.length,7)
  const macOnly = combine(staticParts.slice(1),platforms('macos'))
  assert.equal(macOnly.platforms['windows-x86_64'],undefined)
  assert.throws(() => combine(staticParts.slice(1),builds))
  assert.throws(() => combine([staticParts[0],staticParts[0],staticParts[2]],builds))
  assert.throws(() => combine([{...staticParts[0],appId:'other'},...staticParts.slice(1)],builds))
  packages.delete('darwin-x86_64.dmg')
  await assert.rejects(publishGithub(github,latest,packages,'test-token',commit,mock),/缺少/)
})
