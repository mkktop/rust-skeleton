import { readFileSync, writeFileSync, renameSync, unlinkSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import semver from 'semver'

export function versionNumber(version) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-beta\.[1-9]\d*)?$/.test(version) ||
      !semver.valid(version) || !semver.gt(version, '0.0.0') || version.replace('-beta.', '.').split('.').some(n => +n > 65535)) {
    throw Error('请输入 Windows 可用的版本号，例如 1.2.3 或 1.2.3-beta.1')
  }
  return version
}

export function nextVersion(current, requested) {
  versionNumber(current)
  if (!requested) return current
  const next = versionNumber(requested === 'beta' ? semver.inc(current, 'prerelease', 'beta', '1') : ['patch', 'minor', 'major'].includes(requested)
    ? semver.inc(current, requested) : requested)
  if (!semver.gt(next, current)) throw Error('新版本必须高于当前版本 ' + current)
  return next
}

function section(text, label) {
  const headings = [...text.matchAll(/^##[ \t]+\[([^\]\r\n]+)\][^\r\n]*$/gm)]
  const matches = headings.filter(h => h[1] === label)
  if (matches.length > 1) throw Error('更新日志包含重复版本 ' + label)
  if (!matches.length) return null
  const start = matches[0].index
  const body = start + matches[0][0].length
  const end = headings[headings.indexOf(matches[0]) + 1]?.index ?? text.length
  return { start, end, notes: text.slice(body, end).trim() }
}

export function versionPlan(current, requested, changelog, explicit, tag, date = new Date()) {
  const version = nextVersion(current, requested)
  if (tag !== undefined && tag !== 'v' + version) throw Error('Git 标签必须与项目版本一致，应为 v' + version)
  const entry = section(changelog, version)
  const pending = section(changelog, '未发布')
  const extra = explicit?.trim()
  if (extra && /^##[ \t]+\[/m.test(extra)) throw Error('更新说明不能包含版本标题')
  if (!requested) {
    const notes = extra || entry?.notes
    if (!notes) throw Error('当前版本缺少更新说明，请补充 CHANGELOG.md 或传入 --notes')
    return { version, notes, changelog }
  }
  if (entry) throw Error('更新日志已存在该版本 ' + version)
  if (!pending) throw Error('CHANGELOG.md 缺少 ## [未发布]')
  const notes = [pending.notes, extra].filter(Boolean).join('\n\n')
  if (!notes) throw Error('请填写 CHANGELOG.md 未发布段，或使用 --notes 提供更新说明')
  const eol = changelog.includes('\r\n') ? '\r\n' : '\n'
  const entryText = [
    '## [未发布]', '', '## [' + version + '] - ' + date.toISOString().slice(0, 10),
    '', notes.replace(/\r?\n/g, eol), '',
  ].join(eol)
  return {
    version, notes,
    changelog: changelog.slice(0, pending.start) + entryText + eol + changelog.slice(pending.end),
  }
}

export function versionFiles(app, current, plan) {
  const read = file => readFileSync(file, 'utf8')
  const toml = read('Cargo.toml')
  const updated = toml.replace(/^\[workspace\.package\][^\n]*\n(?:[^\[\n][^\n]*\n)*?version\s*=\s*"([^"]+)"/m,
    (match, v) => {
      if (v !== current) throw Error('Cargo.toml 与工作区版本不一致')
      return match.replace('"' + v + '"', '"' + plan.version + '"')
    })
  if (toml === updated) throw Error('无法定位工作区版本')
  const pending = new Set(['app-core', app])
  const lock = read('Cargo.lock').replace(/^\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = "([^"]+)"(?!\r?\nsource = )/gm,
    (match, name, version) => {
      if (!pending.has(name) || current !== version) return match
      pending.delete(name)
      return match.replace('version = "' + version + '"', 'version = "' + plan.version + '"')
    })
  if (pending.size) throw Error('Cargo.lock 缺少对应的本地包，请先运行 cargo check')
  return { 'Cargo.toml': updated, 'Cargo.lock': lock, 'CHANGELOG.md': plan.changelog }
}

function replace(path, contents) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(tmp, contents, { flag: 'wx' })
    renameSync(tmp, path)
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp)
  }
}

// Roll back local edits only until the signed release has been verified.
export function withEdits(edits, build) {
  const saved = new Map()
  try {
    for (const [path, contents] of Object.entries(edits)) {
      saved.set(path, readFileSync(path))
      replace(path, contents)
    }
    return build()
  } catch (error) {
    for (const [path, original] of saved) {
      if (readFileSync(path, 'utf8') === edits[path]) replace(path, original)
    }
    throw error
  }
}
