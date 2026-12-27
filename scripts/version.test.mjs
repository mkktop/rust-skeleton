import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { versionPlan, versionFiles, nextVersion, withEdits } from './version.mjs'

const log = '# 更新日志\n\n## [未发布]\n\n- 修复日志\n\n## [1.2.3]\n\n- 上一版\n'

test('bump stable and numbered beta versions', () => {
  for (const [bump, expected] of [['patch', '1.2.4'], ['minor', '1.3.0'], ['major', '2.0.0'], ['2.7.8', '2.7.8'], ['beta', '1.2.4-beta.1']]) {
    assert.equal(nextVersion('1.2.3', bump), expected)
  }
  for (const invalid of ['1.2.3', '1.0.0', '1.2.4-beta.0', '1.2.4-rc.1', '1.2.4-beta.65536', '99999.0.0', 'v1.2.4', '1.2.04', 'next']) {
    assert.throws(() => nextVersion('1.2.3', invalid))
  }
})

test('archive unreleased notes with date and retain history and line endings', () => {
  const plan = versionPlan('1.2.3', 'minor', log.replaceAll('\n', '\r\n'), '- 新增通知', undefined, new Date('2026-02-05T01:00:00Z'))
  assert.equal(plan.notes, '- 修复日志\n\n- 新增通知')
  assert.match(plan.changelog, /## \[未发布\]\r\n\r\n## \[1.3.0\] - 2026-02-05/)
  const previous = versionPlan('1.2.3', undefined, plan.changelog, undefined, 'v1.2.3')
  assert.equal(previous.notes, '- 上一版')
  assert.equal(versionPlan('1.3.0', undefined, plan.changelog).notes.replaceAll('\r\n', '\n'), plan.notes)
})

test('reject tag mismatch, ambiguous or empty release notes', () => {
  assert.throws(() => versionPlan('1.2.3', undefined, log, undefined, 'v1.2.4'))
  assert.throws(() => versionPlan('1.2.3', 'patch', '## [未发布]\n'))
  assert.throws(() => versionPlan('1.2.3', 'patch', log + '\n## [1.2.4]\n'))
  assert.throws(() => versionPlan('1.2.3', undefined, log + log))
  assert.throws(() => versionPlan('1.2.3', undefined, log, '## [1.3.0]'))
})

test('only workspace package versions change, failure restores exact bytes', () => {
  const cwd = process.cwd()
  const dir = mkdtempSync(join(tmpdir(), 'desktop-version-'))
  try {
    process.chdir(dir)
    const dependency = '[[package]]\nname = "other"\nversion = "1.2.3"\nsource = "registry+https://example.org"\n'
    const files = {
      'Cargo.toml': '[workspace.package]\nversion = "1.2.3"\n',
      'Cargo.lock': ['app-core', 'demo'].map(name => '[[package]]\nname = "' + name + '"\nversion = "1.2.3"\n').join('') + dependency,
      'CHANGELOG.md': log,
    }
    for (const [file, contents] of Object.entries(files)) writeFileSync(file, contents)
    const edits = versionFiles('demo', '1.2.3', versionPlan('1.2.3', 'patch', log))
    assert.ok(edits['Cargo.lock'].endsWith(dependency))
    assert.equal(edits['Cargo.lock'].match(/1\.2\.4/g).length, 2)
    assert.throws(() => withEdits(edits, () => {
      assert.equal(readFileSync('Cargo.toml', 'utf8'), edits['Cargo.toml'])
      throw Error('failed build')
    }), /failed build/)
    for (const [file, contents] of Object.entries(files)) assert.equal(readFileSync(file, 'utf8'), contents)
  } finally {
    process.chdir(cwd)
    rmSync(dir, { recursive: true })
  }
})

test('increment beta iterations and graduate to stable, reject mixed tags', () => {
  assert.equal(nextVersion('1.2.4-beta.1','beta'),'1.2.4-beta.2')
  assert.equal(nextVersion('1.2.4-beta.2','patch'),'1.2.4')
  assert.throws(() => nextVersion('1.2.4-beta.2','1.2.4-beta.1'))
  assert.throws(() => versionPlan('1.2.3','beta',log,undefined,'v1.2.4'))
})
