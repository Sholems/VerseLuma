import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { BackgroundLibrary } = require('../electron/background-library.cjs')

test('imports pictures and videos, skips other files, and removes them again', async () => {
  const root = mkdtempSync(join(tmpdir(), 'spoken-word-backgrounds-'))
  try {
    const source = join(root, 'source')
    const library = new BackgroundLibrary(join(root, 'library'))
    writeFileSync(join(root, 'Sunrise Cross.JPG'), 'picture')
    writeFileSync(join(root, 'Worship Loop.mp4'), 'video')
    writeFileSync(join(root, 'notes.txt'), 'text')

    const { backgrounds, skipped } = await library.import([
      join(root, 'Sunrise Cross.JPG'), join(root, 'Worship Loop.mp4'), join(root, 'notes.txt'), join(source, 'missing.png')
    ])
    assert.deepEqual(backgrounds.map(entry => [entry.name, entry.kind]), [['Sunrise Cross', 'image'], ['Worship Loop', 'video']])
    assert.deepEqual(skipped, ['notes.txt', 'missing.png'])
    assert.match(backgrounds[0].id, /^media:[0-9a-f-]{36}\.jpg$/)
    assert.ok(existsSync(library.resolve(backgrounds[0].file)))

    const remaining = await library.remove(backgrounds[0].id)
    assert.deepEqual(remaining.map(entry => entry.name), ['Worship Loop'])
    assert.equal(readdirSync(join(root, 'library')).length, 2, 'the video and the index remain')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('only resolves files that belong to the library', () => {
  const library = new BackgroundLibrary('C:/library')
  assert.equal(library.resolve('../secrets.txt'), null)
  assert.equal(library.resolve('library.json'), null)
  assert.ok(library.resolve('0f8fad5b-d9cb-469f-a165-70867728950e.png'))
})

test('parses byte ranges that video players request', () => {
  const { parseRange } = require('../electron/file-response.cjs')
  assert.deepEqual(parseRange('bytes=0-', 1000), { start: 0, end: 999 })
  assert.deepEqual(parseRange('bytes=100-199', 1000), { start: 100, end: 199 })
  assert.deepEqual(parseRange('bytes=900-5000', 1000), { start: 900, end: 999 })
  assert.deepEqual(parseRange('bytes=-200', 1000), { start: 800, end: 999 })
  assert.deepEqual(parseRange('bytes=1000-', 1000), { unsatisfiable: true })
  assert.equal(parseRange('items=0-1', 1000), null)
})
