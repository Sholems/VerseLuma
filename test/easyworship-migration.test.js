import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { collectResourceFiles, findEasyWorshipProfiles } = require('../electron/easyworship-migration.cjs')

test('detects EasyWorship profiles and inventories supported resources', () => {
  const root = mkdtempSync(join(tmpdir(), 'easyworship-profiles-'))
  try {
    const profile = join(root, 'Default')
    const data = join(profile, 'v6.1', 'Databases', 'Data')
    const resources = join(profile, 'Resources')
    mkdirSync(join(resources, 'Videos'), { recursive: true })
    mkdirSync(data, { recursive: true })

    const songs = new DatabaseSync(join(data, 'Songs.db'))
    songs.exec('CREATE TABLE song (rowid INTEGER PRIMARY KEY, title TEXT)')
    songs.close()
    const words = new DatabaseSync(join(data, 'SongWords.db'))
    words.exec('CREATE TABLE word (rowid INTEGER PRIMARY KEY, song_id INTEGER, words TEXT)')
    words.close()
    writeFileSync(join(resources, 'welcome.jpg'), 'image')
    writeFileSync(join(resources, 'Videos', 'opening.mp4'), 'video')
    writeFileSync(join(resources, 'ignore.docx'), 'other')

    const found = findEasyWorshipProfiles(root)
    assert.equal(found.length, 1)
    assert.equal(found[0].name, 'Default')
    assert.equal(found[0].resourceCount, 2)
    assert.deepEqual(collectResourceFiles(profile).map(file => file.kind).sort(), ['image', 'video'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('returns an empty migration inventory when EasyWorship is not installed', () => {
  const root = mkdtempSync(join(tmpdir(), 'easyworship-empty-'))
  try { assert.deepEqual(findEasyWorshipProfiles(root), []) } finally { rmSync(root, { recursive: true, force: true }) }
})

test('keeps profile discovery inside the selected folder boundary', () => {
  const parent = mkdtempSync(join(tmpdir(), 'easyworship-boundary-'))
  const root = join(parent, 'Profiles')
  const neighbor = join(parent, 'Profiles-old', 'Default', 'v6.1', 'Databases', 'Data')
  try {
    mkdirSync(root, { recursive: true })
    mkdirSync(neighbor, { recursive: true })
    writeFileSync(join(neighbor, 'Songs.db'), '')
    writeFileSync(join(neighbor, 'SongWords.db'), '')
    assert.deepEqual(findEasyWorshipProfiles(root), [])
  } finally {
    rmSync(parent, { recursive: true, force: true })
  }
})

test('uses the selected folder as the profile boundary when Resources is not present', () => {
  const root = mkdtempSync(join(tmpdir(), 'easyworship-profile-root-'))
  try {
    const data = join(root, 'Data')
    mkdirSync(data, { recursive: true })
    const songs = new DatabaseSync(join(data, 'Songs.db'))
    songs.exec('CREATE TABLE song (rowid INTEGER PRIMARY KEY, title TEXT)')
    songs.close()
    const words = new DatabaseSync(join(data, 'SongWords.db'))
    words.exec('CREATE TABLE word (rowid INTEGER PRIMARY KEY, song_id INTEGER, words TEXT)')
    words.close()

    const [profile] = findEasyWorshipProfiles(root)
    assert.equal(profile.profileRoot, root)
    assert.equal(profile.resourceCount, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
