import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync, existsSync, mkdtempSync, renameSync } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { parseArgs, isDeepStrictEqual } from 'node:util'
import { S3Client } from '@aws-sdk/client-s3'
import { source, file, manifest, publish, verifyPublic } from './r2.mjs'
import { versionPlan, versionFiles, withEdits, stable } from './version.mjs'

const cli = 'node_modules/@tauri-apps/cli/tauri.js'
const publicEnv = { ...process.env }
for (const key of Object.keys(publicEnv)) {
  if (/^(TAURI_SIGNING_PRIVATE_KEY|R2_|AWS_|CLOUDFLARE_)/i.test(key)) delete publicEnv[key]
}
const read = path => readFileSync(path, 'utf8')
const json = path => JSON.parse(read(path))
const writeJson = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n')

function required(name) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error('缺少环境变量 ' + name)
  return value
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', env: publicEnv, ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(command + ' ' + args[0] + ' 执行失败')
  return result.stdout
}

function project() {
  const metadata = JSON.parse(run('cargo', ['metadata', '--no-deps', '--format-version', '1'],
    { stdio: ['ignore', 'pipe', 'inherit'] }))
  const app = metadata.packages.find(p => resolve(p.manifest_path) === resolve('src-tauri/Cargo.toml'))
  const config = json('src-tauri/tauri.conf.json')
  if (!app || config.version != null || metadata.packages.some(p => p.version !== app.version)) {
    throw Error('请让应用和核心库沿用根 Cargo.toml 的工作区版本，不在 Tauri 配置中另设版本')
  }
  return { app: app.name, version: stable(app.version), target: metadata.target_directory, config }
}

function updateConfig() {
  const config = existsSync('release.json') ? json('release.json') : {}
  const base = source(process.env.UPDATE_BASE_URL || config.baseUrl || required('UPDATE_BASE_URL'))
  const pubkey = process.env.TAURI_SIGNING_PUBLIC_KEY?.trim() || config.pubkey || required('TAURI_SIGNING_PUBLIC_KEY')
  const lines = Buffer.from(pubkey, 'base64').toString().trim().split(/\r?\n/)
  if (lines.length !== 2 || !/^untrusted comment: .*public key/i.test(lines[0]) ||
      Buffer.from(lines[1], 'base64').length !== 42) {
    throw new Error('请提供 Tauri 生成的 .pub 文件内容')
  }
  const overlay = {
    bundle: { createUpdaterArtifacts: false },
    plugins: { updater: {
      endpoints: [new URL('latest.json', base).href], pubkey,
      requireSignedVersion: true, windows: { installMode: 'passive' },
    } },
  }
  return { base, overlay }
}

function storage() {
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

function checksums(dir) {
  return [file, file + '.sig', 'latest.json', 'updater.json', 'release-notes.md'].map(name =>
    createHash('sha256').update(readFileSync(join(dir, name))).digest('hex') + '  ' + name + '\n'
  ).join('')
}

function verify(ctx, dir) {
  const latest = json(join(dir, 'latest.json'))
  const expected = manifest(ctx.base, ctx.version, read(join(dir, file + '.sig')), read(join(dir, 'release-notes.md')).trim())
  expected.pub_date = latest.pub_date
  expected.appId = ctx.config.identifier
  if (!isDeepStrictEqual(expected, latest) || !isDeepStrictEqual(ctx.overlay, json(join(dir, 'updater.json'))) ||
      !Number.isFinite(Date.parse(latest.pub_date)) || read(join(dir, 'SHA256SUMS')) !== checksums(dir)) {
    throw Error('发布包与应用、版本、更新地址或校验记录不一致，已停止')
  }
  run('cargo', ['test', '--locked', '-p', ctx.app, '--test', 'release', '--', '--ignored'],
    { env: { ...publicEnv, STAGED_RELEASE: dir } })
  return latest
}

function checkBuild(ctx) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('目前仅支持 Windows x64 发布')
  if (existsSync(ctx.stage)) throw Error('已存在该版本的发布包，请使用 release:verify 或 release:publish，避免覆盖')
  return required('TAURI_SIGNING_PRIVATE_KEY')
}

function prepare(ctx, notes, privateKey) {
  const signingEnv = { ...publicEnv, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '' }
  if (existsSync(privateKey)) signingEnv.TAURI_SIGNING_PRIVATE_KEY_PATH = resolve(privateKey)
  else signingEnv.TAURI_SIGNING_PRIVATE_KEY = privateKey

  mkdirSync(dirname(ctx.stage), { recursive: true })
  const dir = mkdtempSync(ctx.stage + '.building-')
  const overlay = join(dir, 'updater.json')
  writeJson(overlay, ctx.overlay)
  console.log('构建 Windows x64 安装包', ctx.version)
  const started = Date.now()
  run(process.execPath, [cli, 'build', '--ci', '--bundles', 'nsis', '--config', overlay, '--', '--locked'])
  const installer = join(ctx.target, 'release', 'bundle', 'nsis',
    ctx.config.productName + '_' + ctx.version + '_x64-setup.exe')
  if (statSync(installer).mtimeMs < started - 2000) throw Error('未找到本次构建的安装包')
  const staged = join(dir, file)
  copyFileSync(installer, staged)
  // Only the official signer process needs access to the updater private key.
  run(process.execPath, [cli, 'signer', 'sign', '--app-version', ctx.version, staged],
    { env: signingEnv, stdio: ['ignore', 'ignore', 'inherit'] })
  const latest = manifest(ctx.base, ctx.version, read(staged + '.sig'), notes)
  latest.appId = ctx.config.identifier
  writeJson(join(dir, 'latest.json'), latest)
  writeFileSync(join(dir, 'release-notes.md'), notes + '\n')
  writeFileSync(join(dir, 'SHA256SUMS'), checksums(dir))
  verify(ctx, dir)
  renameSync(dir, ctx.stage)
  console.log('已完成签名、校验和本地下载测试', ctx.stage)
  return latest
}

async function main() {
  const action = process.argv[2]
  const { values: flags, positionals } = parseArgs({
    args: process.argv.slice(3), allowPositionals: true,
    options: { notes: { type: 'string' }, tag: { type: 'string' }, publish: { type: 'boolean' },
      'dry-run': { type: 'boolean' }, remote: { type: 'boolean' } },
  })
  const requested = positionals[0]
  if (!['plan', 'version', 'prepare', 'release', 'verify', 'publish'].includes(action) ||
      positionals.length > 1 || (requested && !['plan', 'version', 'release'].includes(action)) ||
      (action === 'version' && !requested) || (flags.publish && action !== 'release') ||
      (flags.remote && action !== 'verify') ||
      (flags['dry-run'] && action !== 'release') || (flags.notes !== undefined && ['verify', 'publish'].includes(action))) {
    throw Error('命令参数无效，请查看 docs/RELEASE.md')
  }
  const current = project()
  const consuming = ['verify', 'publish'].includes(action)
  const plan = versionPlan(current.version, requested, read('CHANGELOG.md'),
    consuming ? '使用已验签的更新说明' : (flags.notes ?? process.env.RELEASE_NOTES), flags.tag)
  const stage = join(current.target, 'updates', plan.version)
  console.log('应用', current.config.productName, current.config.identifier)
  console.log('版本', current.version, '→', plan.version)
  console.log('说明', plan.notes)
  const edits = requested ? versionFiles(current.app, current.version, plan) : {}
  if (action === 'plan' || flags['dry-run']) {
    console.log('预览完成，未改动文件、构建或上传。目标目录', stage)
    return
  }
  if (action === 'version') {
    withEdits(edits, () => run('cargo', ['tree', '--locked', '--workspace', '--depth', '0']))
    console.log('版本和更新日志已同步，尚未打包或上传。')
    return
  }

  const ctx = { ...current, ...updateConfig(), version: plan.version, stage }
  const privateKey = consuming ? null : checkBuild(ctx)
  const remote = action === 'publish' || flags.publish ? storage() : null
  try {
    const latest = consuming ? verify(ctx, stage) : withEdits(edits, () => {
      if (action === 'release') {
        run(process.execPath, ['--test', 'scripts/release.test.mjs', 'scripts/version.test.mjs'])
        run('cargo', ['fmt', '--all', '--check'])
        run('cargo', ['clippy', '--workspace', '--all-targets', '--locked', '--', '-D', 'warnings'])
        run('cargo', ['test', '--workspace', '--locked'])
      }
      return prepare(ctx, plan.notes, privateKey)
    })
    if (flags.remote) {
      await verifyPublic(ctx.overlay.plugins.updater.endpoints[0], Buffer.from(JSON.stringify(latest, null, 2)))
      await verifyPublic(latest.platforms['windows-x86_64'].url, readFileSync(join(stage, file)))
      console.log('公网清单和安装包与本地签名版本一致。')
      return
    }
    if (!remote) {
      console.log('本地验证通过，未上传。', stage)
      return
    }
    await publish(remote.client, remote.bucket, ctx.base, latest, readFileSync(join(stage, file)))
    console.log('更新已发布', ctx.overlay.plugins.updater.endpoints[0])
  } finally {
    remote?.client.destroy()
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
