import { readFileSync } from 'node:fs'

export const windows = 'windows-x86_64'
const builds = [
  { id:windows, runner:'windows-latest', file:'windows-x86_64-setup.exe' },
  { id:'darwin-aarch64', runner:'macos-latest', file:'darwin-aarch64.app.tar.gz', dmg:'darwin-aarch64.dmg', arch:'aarch64' },
  { id:'darwin-x86_64', runner:'macos-15-intel', file:'darwin-x86_64.app.tar.gz', dmg:'darwin-x86_64.dmg', arch:'x64' },
]

export function platforms(choice = JSON.parse(readFileSync('desktop-targets.json','utf8')).platform) {
  if (!['windows','macos','both'].includes(choice)) throw Error('请选择 windows、macos 或 both')
  return builds.filter(p => choice === 'both' || (choice === 'macos') === !!p.dmg)
}

export function nativePlatform() {
  if (process.platform === 'win32' && process.arch === 'x64') return windows
  if (process.platform === 'darwin' && process.arch === 'arm64') return 'darwin-aarch64'
  if (process.platform === 'darwin' && process.arch === 'x64') return 'darwin-x86_64'
  throw Error('请在 Windows x64 或 macOS arm64/x64 上打包')
}

export function platform(id) {
  const item = builds.find(p => p.id === id)
  if (!item) throw Error('未知的更新平台')
  return item
}

// Only trusted filenames may become object keys, local paths or GitHub asset names.
export function artifacts(latest, files, directory) {
  const entries = []
  for (const [id, item] of Object.entries(latest.platforms)) {
    const { file, dmg } = platform(id)
    if (item.url !== new URL(file, directory).href || !item.signature) throw Error('安装包地址或签名不匹配')
    for (const name of dmg ? [file, dmg] : [file]) {
      const bytes = files.get(name)
      if (!Buffer.isBuffer(bytes) || !bytes.length) throw Error('缺少发布文件 ' + name)
      entries.push({ name, bytes, url:new URL(name,directory).href, signature:name === file ? item.signature : undefined })
    }
  }
  if (!entries.length || files.size !== entries.length) throw Error('发布文件与清单不匹配')
  return entries
}
