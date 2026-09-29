import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { parseLyrics, songSlides, normalizeSong } from '../src/songs.js'

const require = createRequire(import.meta.url)
const { parseOpenLyrics, readSongSources, sectionLabel } = require('../electron/song-import.cjs')
const { DatabaseSync } = require('node:sqlite')

const OPENLYRICS = `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.9">
  <properties>
    <titles><title>Morning Test Hymn</title><title lang="fr">Hymne du matin</title></titles>
    <authors><author type="words">Ann Writer</author><author type="music">Ben Tune</author></authors>
    <copyright>Public Domain</copyright>
    <ccliNo>1234</ccliNo>
    <released>1901</released>
    <key>G</key>
    <verseOrder>v1 c v2 c</verseOrder>
  </properties>
  <lyrics>
    <verse name="v1"><lines><chord root="G"/>Light of the <chord name="C"/>morning,<br/>shine on the hill &amp; plain</lines></verse>
    <verse name="c"><lines>Sing, sing, sing<br/><comment>repeat</comment>all the day</lines></verse>
    <verse name="v2"><lines>Second verse, first slide<br/><br/>second verse, second slide</lines></verse>
    <verse name="v1" lang="fr"><lines>Lumière du matin</lines></verse>
  </lyrics>
</song>`

test('names OpenLyrics sections the way VerseLuma does', () => {
  assert.equal(sectionLabel('v1'), 'Verse 1')
  assert.equal(sectionLabel('v'), 'Verse 1')
  assert.equal(sectionLabel('c'), 'Chorus')
  assert.equal(sectionLabel('c2'), 'Chorus 2')
  assert.equal(sectionLabel('b'), 'Bridge')
  assert.equal(sectionLabel('p1'), 'Pre-Chorus 1')
})

test('reads an OpenLyrics song with its writers, chords, slides and singing order', () => {
  const song = normalizeSong(parseOpenLyrics(OPENLYRICS, 'morning.xml'))
  assert.equal(song.title, 'Morning Test Hymn')
  assert.equal(song.author, 'Ann Writer, Ben Tune')
  assert.equal(song.copyright, 'Public Domain')
  assert.equal(song.ccli, '1234')
  assert.equal(song.key, 'G')
  assert.equal(song.year, '1901')
  assert.equal(song.publicDomain, true)
  assert.deepEqual(parseLyrics(song.lyrics).map(section => section.label), ['Verse 1', 'Chorus', 'Verse 2'])
  assert.match(song.lyrics, /\[G\]Light of the \[C\]morning,\nshine on the hill & plain/)
  assert.doesNotMatch(song.lyrics, /repeat|Lumière/)
  assert.deepEqual(song.arrangement, ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
  assert.deepEqual(songSlides(song).map(slide => slide.label), ['Verse 1', 'Chorus', 'Verse 2 (1/2)', 'Verse 2 (2/2)', 'Chorus'])
  assert.throws(() => parseOpenLyrics('<html></html>', 'page.xml'), /not an OpenLyrics song/)
})

test('reads a folder of songbook files, including an OpenLP database', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-songbook-'))
  try {
    fs.mkdirSync(path.join(folder, 'more'))
    fs.writeFileSync(path.join(folder, 'morning.xml'), OPENLYRICS)
    fs.writeFileSync(path.join(folder, 'more', 'plain.txt'), 'Plain Song\n\nVerse 1\nWords here')
    fs.writeFileSync(path.join(folder, 'broken.xml'), '<song><lyrics></lyrics></song>')
    fs.writeFileSync(path.join(folder, 'picture.png'), 'not a song')

    const database = new DatabaseSync(path.join(folder, 'songs.db'))
    database.exec(`CREATE TABLE songs (id INTEGER PRIMARY KEY, title TEXT, lyrics TEXT, verse_order TEXT, copyright TEXT, ccli_number TEXT);
      CREATE TABLE authors (id INTEGER PRIMARY KEY, display_name TEXT);
      CREATE TABLE authors_songs (author_id INTEGER, song_id INTEGER);`)
    database.prepare('INSERT INTO songs VALUES (1, ?, ?, ?, ?, ?)').run('Evening Test Hymn',
      '<?xml version="1.0"?><song version="1.0"><lyrics><verse type="v" label="1"><![CDATA[[D]Evening falls\nquiet and still]]></verse><verse type="c" label="1"><![CDATA[Rest now]]></verse><verse type="v" label="2"><![CDATA[Second evening verse[---]next slide]]></verse></lyrics></song>',
      'v1 c1 v2 c1', 'Public domain', '')
    database.prepare('INSERT INTO authors VALUES (1, ?)').run('Cara Poet')
    database.prepare('INSERT INTO authors_songs VALUES (1, 1)').run()
    database.close()

    const result = readSongSources([folder])
    assert.deepEqual(result.songs.map(song => song.title).sort(), ['Evening Test Hymn', 'Morning Test Hymn'])
    const evening = normalizeSong(result.songs.find(song => song.title === 'Evening Test Hymn'))
    assert.equal(evening.author, 'Cara Poet')
    assert.match(evening.lyrics, /^Verse 1\n\[D\]Evening falls\nquiet and still\n\nChorus\nRest now/)
    assert.deepEqual(evening.arrangement, ['Verse 1', 'Chorus', 'Verse 2', 'Chorus'])
    assert.equal(songSlides(evening).length, 5)
    assert.deepEqual(result.texts.map(entry => entry.name), ['plain.txt'])
    assert.equal(result.errors.length, 1, 'the broken file is reported; the picture in the folder is ignored')
    assert.match(result.errors[0], /broken\.xml has no lyrics/)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
