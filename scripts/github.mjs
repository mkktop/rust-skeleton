import { createHash } from 'node:crypto'
import semver from 'semver'
import { repository, target, endpoint } from './channels.mjs'
import { artifacts } from './platforms.mjs'
import { verifyPublic } from './artifacts.mjs'

export async function verifyGithub(provider, latest, files, request = fetch) {
  const dest = target(provider, latest.version)
  const get = async (url, options) => {
    const read = path => request(path, { ...options, redirect: 'manual' })
    let response = await read(url)
    if (url === endpoint(provider) && [301,302,303,307,308].includes(response.status)) {
      await response.body?.cancel()
      if (response.headers.get('location') !== dest.latest) throw Error('GitHub Latest 未指向本次版本')
      response = await read(dest.latest)
    }
    if (![301,302,303,307,308].includes(response.status)) return response
    await response.body?.cancel()
    const asset = new URL(response.headers.get('location'))
    if (asset.protocol !== 'https:' || asset.port || asset.username || asset.password ||
        !['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(asset.hostname)) {
      throw Error('GitHub 附件重定向无效')
    }
    return read(asset.href)
  }
  await verifyPublic(dest.beta ? dest.latest : endpoint(provider), Buffer.from(JSON.stringify(latest,null,2)), get)
  for (const { url, bytes } of artifacts(latest,files,dest.directory)) await verifyPublic(url,bytes,get)
}

// Never forward the publishing token to an asset URL or follow an API redirect.
export async function publishGithub(provider, latest, files, token, commit, request = fetch) {
  const repo = repository(provider.repo)
  const dest = target(provider, latest.version)
  const tag = 'v' + latest.version
  const packages = artifacts(latest,files,dest.directory)
  if (!token || !/^[0-9a-f]{40}$/.test(commit)) throw Error('GitHub 发布参数无效')
  async function api(path, method = 'GET', data, type) {
    const host = type ? 'uploads.github.com' : 'api.github.com'
    const response = await request('https://' + host + '/repos/' + repo + path, {
      method, redirect:'error', signal:AbortSignal.timeout(180000),
      headers: { Accept:'application/vnd.github+json', Authorization:'Bearer ' + token, 'Content-Type': type || 'application/json' },
      body: type ? data : JSON.stringify(data),
    })
    if (!response.ok) throw Error('GitHub 发布失败，HTTP ' + response.status + '，请检查标签、权限和已有草稿')
    return response.json()
  }
  if ((await api('/commits/' + tag)).sha !== commit) throw Error('GitHub 版本标签与当前提交不一致')
  const assets = []
  for (const { name, bytes, signature } of packages) {
    assets.push([name, bytes, 'application/octet-stream'])
    if (signature) assets.push([name + '.sig', Buffer.from(signature + '\n'), 'text/plain'])
  }
  assets.push(['latest.json', Buffer.from(JSON.stringify(latest, null, 2)), 'application/json'])
  const payload = { tag_name:tag, name:tag, body:latest.notes, prerelease:dest.beta }
  let draft
  for (let page = 1; ; page++) {
    const list = await api('/releases?per_page=100&page=' + page)
    for (const release of list) {
      if (release.draft) {
        if (release.tag_name === tag) draft = release
        continue
      }
      const version = release.tag_name.replace(/^v/,'')
      if (release.tag_name === tag || (release.prerelease === dest.beta && semver.valid(version) &&
          semver.gte(version, latest.version))) throw Error('GitHub 已存在同版本或更高版本，不能覆盖或回退')
    }
    if (list.length < 100) break
  }
  draft ??= await api('/releases','POST',{ ...payload, draft:true })
  if (!Number.isSafeInteger(draft.id) || !draft.draft || draft.tag_name !== tag ||
      draft.name !== tag || draft.prerelease !== dest.beta || (draft.body ?? '').replaceAll('\r\n','\n') !== latest.notes.replaceAll('\r\n','\n') ||
      draft.assets.some(a => !assets.some(([name]) => a.name === name))) throw Error('GitHub 草稿与本次发布不一致')
  for (const [name, body, type] of assets) {
    const existing = draft.assets.find(a => a.name === name)
    const asset = existing ?? await api('/releases/' + draft.id + '/assets?name=' + name, 'POST', body, type)
    const digest = 'sha256:' + createHash('sha256').update(body).digest('hex')
    if (asset.name !== name || asset.state !== 'uploaded' || asset.digest !== digest || asset.size !== body.length) {
      throw Error('GitHub 草稿附件校验失败，未发布，请检查 ' + name)
    }
  }
  await api('/releases/' + draft.id, 'PATCH', { draft:false, make_latest:dest.beta ? 'false' : 'true' })
  try { await verifyGithub(provider, latest, files, request) }
  catch { throw Error('GitHub Release 已发布，公网尚未确认，请重试 release:verify -- --provider github --remote') }
}
