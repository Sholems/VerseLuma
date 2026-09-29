import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { handleRequest } = require('../electron/easyworship-worker.cjs')

function profileFixture() {
  const root = mkdtempSync(join(tmpdir(), 'easyworship-worker-'))
  const data = join(root, 'Default', 'Databases', 'Data')
  mkdirSync(data, { recursive: true })
  const songs = new DatabaseSync(join(data, 'Songs.db'))
  songs.exec('CREATE TABLE song (rowid INTEGER PRIMARY KEY, title TEXT, remote_id INTEGER)')
  songs.prepare('INSERT INTO song VALUES (?, ?, ?)').run(4184712903953704961n, 'Worker Song', 4184712903953704961n)
  songs.close()
  const words = new DatabaseSync(join(data, 'SongWords.db'))
  words.exec('CREATE TABLE word (song_id INTEGER, words TEXT)')
  words.prepare('INSERT INTO word VALUES (?, ?)').run(4184712903953704961n, 'Verse 1\nRead away from the operator')
  words.close()
  return { root, songsDb: join(data, 'Songs.db') }
}

test('worker scans and reads EasyWorship without unsafe integer conversion', () => {
  const fixture = profileFixture()
  try {
    const profiles = handleRequest({ action: 'scan', payload: { root: fixture.root } })
    assert.equal(profiles[0].songCount, 1)
    const songs = handleRequest({ action: 'songs', payload: { songsDb: fixture.songsDb } })
    assert.equal(songs[0].title, 'Worker Song')
  } finally {
    rmSync(fixture.root, { recursive: true, force: true })
  }
})

test('worker rejects unknown operations', () => {
  assert.throws(() => handleRequest({ action: 'delete-everything', payload: {} }), /Unknown EasyWorship worker action/)
})
