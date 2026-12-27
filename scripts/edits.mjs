import { readFileSync, writeFileSync, renameSync, unlinkSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

function replace(path, contents) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(tmp, contents, { flag: 'wx' })
    renameSync(tmp, path)
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp)
  }
}

// Roll back local edits if validation fails.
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
