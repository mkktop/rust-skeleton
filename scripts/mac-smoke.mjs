import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

// Disposable signing material and a separate staging root. Never contact a publisher.
if (process.platform !== 'darwin') throw Error('macOS required')
const temp = mkdtempSync(join(tmpdir(),'mac-updater-'))
try {
  const key = join(temp,'updater.key')
  const password = randomUUID()
  execFileSync(process.execPath,['node_modules/@tauri-apps/cli/tauri.js','signer','generate','--ci',
    '--password',password,'-w',key],{stdio:'pipe'})
  const env = { ...process.env, RELEASE_OUTPUT_ROOT:temp, TAURI_SIGNING_PUBLIC_KEY:readFileSync(key+'.pub','utf8').trim(),
    TAURI_SIGNING_PRIVATE_KEY:key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD:password,
    UPDATE_GITHUB_REPOSITORY:'example/test-app', UPDATE_PRIMARY:'github' }
  execFileSync(process.execPath,['scripts/release.mjs','prepare','--test-signing','--notes','CI updater verification'],
    { env, stdio:'inherit' })
} finally {
  rmSync(temp,{ recursive:true, force:true })
}
