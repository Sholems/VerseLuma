import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { SqliteStore } = require('../electron/sqlite-store.cjs')

const songs = [
  { id: 's1', title: 'Morning Test Hymn', author: 'Ann Writer', ccli: '111', lyrics: 'Verse 1\n[G]Light of the morning\nshine on the hill', updatedAt: '1' },
  { id: 's2', title: 'Evening Song', author: 'Ben Poet', lyrics: 'Chorus\nRest now, the evening falls', updatedAt: '1' }
]
const services = {
  currentId: 'sv1',
  services: [{ id: 'sv1', name: 'Harvest Sunday', date: '2026-10-04', notes: 'Bring produce', items: [
    { id: 'i1', type: 'song', songId: 's1', title: 'Morning Test Hymn' },
    { id: 'i2', type: 'text', title: 'Harvest Supper', body: 'Join us in the hall after the service' },
    { id: 'i3', type: 'scripture', parsed: { reference: 'Psalm 65:9' } }
  ] }],
  templates: [{ id: 't1', name: 'Communion Template', items: [] }]
}

function withStore(run) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-index-'))
  const store = new SqliteStore(folder)
  return Promise.resolve(run(store, folder)).finally(() => {
    store.close()
    fs.rmSync(folder, { recursive: true, force: true })
  })
}

test('keeps normalized library tables in step with every save', () => withStore(async store => {
  await store.write('songs', songs)
  await store.write('services', services)
  await store.write('announcements', [{ id: 'a1', title: 'Baptism class', text: 'Sign up at the welcome desk' }])
  await store.write('history', { '2026-10-04': { date: '2026-10-04', serviceName: 'Harvest Sunday', items: [{ reference: 'John 3:16', translation: 'kjv', abbreviation: 'KJV', time: 'x' }] } })
  await store.write('usage', { entries: [{ date: '2026-10-04', songId: 's2', title: 'Evening Song' }, { date: '2026-10-11', songId: 's2', title: 'Evening Song' }] })
  assert.deepEqual(store.info().library, { songs: 2, services: 2, announcements: 1, scriptures: 1, songUses: 2 })

  await store.write('songs', [songs[1]])
  assert.equal(store.info().library.songs, 1, 'a deleted song leaves the table')
  assert.deepEqual(store.search('morning').filter(result => result.kind === 'song'), [], 'and the search index')
}))

test('searches songs, services, templates, slides, announcements and scripture history', () => withStore(async store => {
  await store.write('songs', songs)
  await store.write('services', services)
  await store.write('announcements', [{ id: 'a1', title: 'Baptism class', text: 'Sign up at the welcome desk' }])
  await store.write('history', { '2026-10-04': { date: '2026-10-04', serviceName: 'Harvest Sunday', items: [{ reference: 'John 3:16', translation: 'kjv', abbreviation: 'KJV' }] } })

  assert.equal(store.search('mor')[0].id, 's1', 'matches the start of a word as you type')
  assert.equal(store.search('light hill')[0].id, 's1', 'searches lyrics, ignoring chords')
  assert.deepEqual(store.search('G'), [], 'chord marks are not searchable text')
  // A service is found by its name and by the songs and slides in it; history by the service it was read in.
  assert.deepEqual(store.search('harvest').map(result => result.kind).sort(), ['item', 'scripture', 'service'])
  assert.ok(store.search('morning').some(result => result.kind === 'service'))
  const item = store.search('supper')[0]
  assert.deepEqual([item.kind, item.id, item.parent], ['item', 'i2', 'sv1'])
  assert.equal(store.search('communion')[0].kind, 'template')
  assert.equal(store.search('welcome desk')[0].kind, 'announcement')
  assert.equal(store.search('john 3')[0].kind, 'scripture')
  assert.deepEqual(store.search('harvest', { kinds: ['service'] }).map(result => result.kind), ['service'])
  assert.deepEqual(store.search('   '), [])
  assert.deepEqual(store.search('"; DROP TABLE songs; --'), [], 'odd input is only ever searched for')
  assert.equal(store.info().library.songs, 2)
}))

test('ranks the songs a church sings most often first', () => withStore(async store => {
  await store.write('songs', [
    { id: 'a', title: 'Grace One', lyrics: 'grace', updatedAt: '1' },
    { id: 'b', title: 'Grace Two', lyrics: 'grace', updatedAt: '1' }
  ])
  assert.equal(store.search('grace')[0].id, 'a')
  await store.write('usage', { entries: [1, 2, 3].map(day => ({ date: `2026-10-0${day}`, songId: 'b', title: 'Grace Two' })) })
  assert.equal(store.search('grace')[0].id, 'b')
}))

test('rebuilds the index from saved data when the app starts', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-index-'))
  try {
    const first = new SqliteStore(folder)
    await first.write('songs', songs)
    first.database.exec('DELETE FROM library_search; DELETE FROM songs;')
    first.close()
    const second = new SqliteStore(folder)
    assert.equal(second.search('evening')[0].id, 's2')
    second.close()
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
