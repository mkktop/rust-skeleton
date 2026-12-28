import { source, manifest } from './artifacts.mjs'
import { windows, platform } from './platforms.mjs'
import { versionNumber } from './version.mjs'

export function repository(name) {
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(name) ||
      /^\.+$/.test(name.split('/')[1])) throw Error('GitHub 仓库格式应为 owner/repo')
  return name
}

// Each provider gets its own pinned manifest URL.
export function providers(config, env = {}) {
  const github = env.UPDATE_GITHUB_REPOSITORY || config.github
  const r2 = env.UPDATE_BASE_URL || config.baseUrl
  const custom = env.UPDATE_STATIC_URL || config.customUrl
  const primary = env.UPDATE_PRIMARY || config.primary
  const list = []
  if (r2) list.push({ id: 'r2', base: source(r2) })
  if (github) list.push({ id: 'github', repo: repository(github), base: new URL('https://github.com/' + github + '/') })
  if (custom) list.push({ id: 'custom', base: source(custom) })
  if (list.some(p => p.id !== 'github' && ['github.com','api.github.com'].includes(p.base.hostname))) {
    throw Error('请使用 GitHub 仓库选项配置 GitHub Releases')
  }
  if (new Set(list.map(p => p.base.href)).size !== list.length) throw Error('更新源地址重复')
  if (primary) {
    const index = list.findIndex(p => p.id === primary)
    if (index < 0) throw Error('主更新源未配置')
    list.unshift(...list.splice(index,1))
  }
  return list
}

export function endpoint(provider) {
  return new URL(provider.repo ? 'releases/latest/download/latest.json' : 'latest.json', provider.base).href
}

export function target(provider, version, id = windows) {
  const beta = versionNumber(version).includes('-beta.')
  const base = beta && !provider.repo ? new URL('beta/', provider.base) : provider.base
  const path = provider.repo ? 'releases/download/v' + version + '/' : 'releases/' + version + '/'
  return {
    base, beta, directory: new URL(path, base), url: new URL(path + platform(id).file, base).href,
    latest: new URL((provider.repo ? path : '') + 'latest.json', base).href,
  }
}

export function metadata(provider, version, signature, notes, appId, date, id = windows) {
  const dest = target(provider, version, id)
  const data = manifest(dest.base, version, signature, notes, id)
  data.platforms[id].url = dest.url
  data.appId = appId
  if (date) data.pub_date = date
  if (Buffer.byteLength(JSON.stringify(data,null,2)) > 256 * 1024) throw Error('更新清单过大，请缩短更新说明')
  return data
}

export function combine(manifests, expected) {
  const [first] = manifests
  const platforms = {}
  for (const item of manifests) {
    const [id] = Object.keys(item.platforms)
    if (item.version !== first.version || item.appId !== first.appId || item.notes !== first.notes ||
        Object.keys(item.platforms).length !== 1 || platforms[id] || !expected.some(p => p.id === id)) {
      throw Error('各平台的发布信息不一致')
    }
    platforms[id] = item.platforms[id]
  }
  if (!first || manifests.length !== expected.length) throw Error('平台发布包不完整')
  const latest = { ...first, platforms }
  if (Buffer.byteLength(JSON.stringify(latest,null,2)) > 256 * 1024) throw Error('更新清单过大')
  return latest
}
