import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { SqliteStore } = require('../electron/sqlite-store.cjs')

function temporaryDirectory() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-sqlite-'))
}

test('imports 0.9 JSON stores into SQLite on first launch', async () => {
  const directory = temporaryDirectory()
  try {
    fs.writeFileSync(path.join(directory, 'songs.json'), JSON.stringify([{ title: 'Amazing Grace' }]))
    const store = new SqliteStore(directory)
    assert.deepEqual(await store.read('songs'), [{ title: 'Amazing Grace' }])
    assert.equal(store.info().schemaVersion, 1)
    assert.equal(store.info().stores, 1)
    store.close()

    fs.unlinkSync(path.join(directory, 'songs.json'))
    const reopened = new SqliteStore(directory)
    assert.deepEqual(await reopened.read('songs'), [{ title: 'Amazing Grace' }])
    reopened.close()
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('writes transactionally and maintains portable JSON snapshots', async () => {
  const directory = temporaryDirectory()
  try {
    const store = new SqliteStore(directory)
    await store.write('services', { services: [{ name: 'Sunday' }] })
    await store.write('services', { services: [{ name: 'Wednesday' }] })

    assert.deepEqual(await store.read('services'), { services: [{ name: 'Wednesday' }] })
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, 'services.json'), 'utf8')), { services: [{ name: 'Wednesday' }] })
    assert.equal(store.info().revisions.services, 2)
    store.close()
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('imports a newer restored JSON snapshot over stale SQLite data', async () => {
  const directory = temporaryDirectory()
  try {
    let store = new SqliteStore(directory)
    await store.write('songs', [{ title: 'Before restore' }])
    store.close()

    await new Promise(resolve => setTimeout(resolve, 20))
    fs.writeFileSync(path.join(directory, 'songs.json'), JSON.stringify([{ title: 'From backup' }]))

    store = new SqliteStore(directory)
    assert.deepEqual(await store.read('songs'), [{ title: 'From backup' }])
    store.close()
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('preserves malformed legacy JSON and refuses invalid writes', async () => {
  const directory = temporaryDirectory()
  try {
    fs.writeFileSync(path.join(directory, 'settings.json'), '{bad json')
    const store = new SqliteStore(directory)
    assert.equal(await store.read('settings'), null)
    assert.ok(fs.readdirSync(directory).some(name => name.startsWith('settings.json.damaged-')))
    await assert.rejects(store.write('unknown', {}), /Unknown store/)
    await assert.rejects(store.write('settings', undefined), /serializable/)
    store.close()
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('exports every SQLite row and resets absent stores during restore', async () => {
  const directory = temporaryDirectory()
  try {
    const store = new SqliteStore(directory)
    await store.write('songs', [{ title: 'In database' }])
    await store.write('session', { live: true })
    fs.unlinkSync(path.join(directory, 'songs.json'))

    await store.exportSnapshots()
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, 'songs.json'), 'utf8')), [{ title: 'In database' }])

    fs.writeFileSync(path.join(directory, 'songs.json'), JSON.stringify([{ title: 'Restored' }]))
    fs.unlinkSync(path.join(directory, 'session.json'))
    await store.resetFromSnapshots()
    assert.deepEqual(await store.read('songs'), [{ title: 'Restored' }])
    assert.equal(await store.read('session'), null)
    store.close()
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('recovers from a damaged database using portable snapshots', async () => {
  const directory = temporaryDirectory()
  try {
    fs.writeFileSync(path.join(directory, 'songs.json'), JSON.stringify([{ title: 'Recovery song' }]))
    fs.writeFileSync(path.join(directory, 'verseluma.sqlite3'), 'not a sqlite database')

    const store = new SqliteStore(directory)
    assert.deepEqual(await store.read('songs'), [{ title: 'Recovery song' }])
    assert.ok(fs.readdirSync(directory).some(name => name.startsWith('verseluma.sqlite3.damaged-')))
    store.close()
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})
