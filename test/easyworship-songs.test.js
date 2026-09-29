import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { parseLyrics } from '../src/songs.js'

const require = createRequire(import.meta.url)
const { readEasyWorshipSongs, rtfToText } = require('../electron/easyworship-songs.cjs')

const U = String.fromCharCode(92) + "u"
const RTF = String.raw`{\rtf1\ansi\deff0\sdeasyworship2{\fonttbl{\f0 Tahoma;}}{\colortbl ;\red255\green255\blue255;}{\*\generator Riched20}
\pard\sdslidemarker\f0\fs56 Verse 1\par
Amazing grace how sweet the sound\par
That saved a wretch like me\par
\par
Chorus\par
My chains are gone, I\'92ve been set free\par
\par
Verse 2\par
${U}8220?Twas grace${U}8221? that taught my heart to fear\par
\par
Chorus\par
}`

test('turns EasyWorship RTF lyrics into plain text with sections and slide breaks', () => {
  const text = rtfToText(RTF)
  assert.equal(text.split('\n')[0], 'Verse 1')
  assert.match(text, /My chains are gone, I’ve been set free/)
  assert.match(text, /“Twas grace” that taught my heart to fear/)
  assert.deepEqual(parseLyrics(text).map(section => section.label), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
  assert.equal(rtfToText('Plain words\r\nsecond line'), 'Plain words\nsecond line')
})

test('reads the EasyWorship song library from Songs.db and SongWords.db', () => {
  const folder = mkdtempSync(join(tmpdir(), 'easyworship-'))
  try {
    const songs = new DatabaseSync(join(folder, 'Songs.db'))
    songs.exec('CREATE TABLE song (rowid INTEGER PRIMARY KEY, title TEXT, author TEXT, copyright TEXT, administrator TEXT, reference_number TEXT)')
    songs.prepare('INSERT INTO song VALUES (1, ?, ?, ?, ?, ?)').run('Amazing Grace (My Chains Are Gone)', 'Chris Tomlin, John Newton', '2006 worshiptogether.com songs', null, '4768151')
    songs.prepare('INSERT INTO song VALUES (2, ?, ?, ?, ?, ?)').run('Empty song', '', '', '', '')
    songs.close()
    const words = new DatabaseSync(join(folder, 'SongWords.db'))
    words.exec('CREATE TABLE word (rowid INTEGER PRIMARY KEY, song_id INTEGER, words TEXT)')
    words.prepare('INSERT INTO word VALUES (1, 1, ?)').run(RTF)
    words.close()

    const result = readEasyWorshipSongs(join(folder, 'Songs.db'))
    assert.equal(result.length, 1, 'songs without lyrics are skipped')
    assert.equal(result[0].title, 'Amazing Grace (My Chains Are Gone)')
    assert.equal(result[0].ccli, '4768151')
    assert.match(result[0].lyrics, /^Verse 1\nAmazing grace how sweet the sound/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('reads EasyWorship databases containing 64-bit identifiers', () => {
  const folder = mkdtempSync(join(tmpdir(), 'easyworship-bigint-'))
  try {
    const id = 4184712903953704961n
    const songs = new DatabaseSync(join(folder, 'Songs.db'))
    songs.exec('CREATE TABLE song (rowid INTEGER PRIMARY KEY, title TEXT, remote_id INTEGER)')
    songs.prepare('INSERT INTO song VALUES (?, ?, ?)').run(id, 'Great Is Thy Faithfulness', id)
    songs.close()
    const words = new DatabaseSync(join(folder, 'SongWords.db'))
    words.exec('CREATE TABLE word (rowid INTEGER PRIMARY KEY, song_id INTEGER, words TEXT, remote_id INTEGER)')
    words.prepare('INSERT INTO word VALUES (?, ?, ?, ?)').run(id, id, 'Verse 1\nGreat is Thy faithfulness', id)
    words.close()

    const result = readEasyWorshipSongs(join(folder, 'Songs.db'))
    assert.equal(result.length, 1)
    assert.equal(result[0].title, 'Great Is Thy Faithfulness')
    assert.match(result[0].lyrics, /Great is Thy faithfulness/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('explains when SongWords.db is missing', () => {
  const folder = mkdtempSync(join(tmpdir(), 'easyworship-'))
  try {
    const songs = new DatabaseSync(join(folder, 'Songs.db'))
    songs.exec('CREATE TABLE song (rowid INTEGER PRIMARY KEY, title TEXT)')
    songs.close()
    assert.throws(() => readEasyWorshipSongs(join(folder, 'Songs.db')), /SongWords\.db must be in the same folder/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
