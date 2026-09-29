import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { allowedEntry, createBackup, planBackup, readBackupManifest, readEntries, restoreBackup, tarHeader } = require('../electron/backup.cjs')

function makeData(folder, { songs = ['Amazing Grace'], video = 'VIDEO' } = {}) {
  fs.mkdirSync(path.join(folder, 'bibles'), { recursive: true })
  fs.mkdirSync(path.join(folder, 'media'), { recursive: true })
  fs.writeFileSync(path.join(folder, 'songs.json'), JSON.stringify(songs.map(title => ({ title }))))
  fs.writeFileSync(path.join(folder, 'services.json'), JSON.stringify([{ name: 'Sunday' }]))
  fs.writeFileSync(path.join(folder, 'session.json'), '{"live":true}')
  fs.writeFileSync(path.join(folder, 'bibles', 'library.json'), JSON.stringify([{ id: 'imported-0b03b3de' }]))
  fs.writeFileSync(path.join(folder, 'bibles', 'imported-0b03b3de.json'), '{"books":[]}')
  fs.writeFileSync(path.join(folder, 'media', '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.mp4'), video)
}

test('backs up and restores songs, services, Bibles, media and settings', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-backup-'))
  const source = path.join(root, 'source')
  const target = path.join(root, 'target')
  const file = path.join(root, 'VerseLuma backup.verseluma')
  try {
    makeData(source, { songs: ['Amazing Grace', 'Holy, Holy, Holy'], video: 'x'.repeat(1300) })
    makeData(target, { songs: ['Old song'], video: 'old' })
    const progress = []
    const manifest = await createBackup(source, file, { localSettings: { 'spoken-word-style': '{"size":90}' }, appVersion: '0.8.0', onProgress: value => progress.push(value) })
    assert.deepEqual(manifest.contents, { songs: 2, services: 1, bibles: 1, backgrounds: 0, media: 1 })
    assert.equal(progress.at(-1), 100)
    assert.equal((await readBackupManifest(file)).appVersion, '0.8.0')
    assert.equal(fs.statSync(file).size % 512, 0)

    const result = await restoreBackup(target, file)
    assert.deepEqual(result.localSettings, { 'spoken-word-style': '{"size":90}' })
    assert.equal(JSON.parse(fs.readFileSync(path.join(target, 'songs.json'), 'utf8'))[1].title, 'Holy, Holy, Holy')
    assert.equal(fs.readFileSync(path.join(target, 'media', '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.mp4'), 'utf8'), 'x'.repeat(1300))
    assert.equal(fs.existsSync(path.join(target, 'session.json')), false, 'the old session is not recovered after a restore')
    // What was there before is kept aside, not deleted.
    assert.equal(JSON.parse(fs.readFileSync(path.join(result.safetyFolder, 'songs.json'), 'utf8'))[0].title, 'Old song')
    assert.equal(fs.readdirSync(target).some(name => name.startsWith('restore-')), false, 'the staging folder is cleaned up')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('can leave pictures and videos out, and then keeps the ones already on this computer', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-backup-'))
  try {
    makeData(path.join(root, 'source'))
    makeData(path.join(root, 'target'), { video: 'keep me' })
    const plan = await planBackup(path.join(root, 'source'), { includeMedia: false })
    assert.equal(plan.files.some(entry => entry.name.startsWith('media/')), false)
    assert.equal(plan.mediaBytes, 0)
    const file = path.join(root, 'small.verseluma')
    await createBackup(path.join(root, 'source'), file, { includeMedia: false })
    await restoreBackup(path.join(root, 'target'), file)
    assert.equal(fs.readFileSync(path.join(root, 'target', 'media', '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.mp4'), 'utf8'), 'keep me')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('writes a standard TAR file that other tools can open', { skip: process.platform !== 'win32' }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-backup-'))
  try {
    makeData(path.join(root, 'source'))
    const file = path.join(root, 'backup.verseluma')
    await createBackup(path.join(root, 'source'), file)
    const listing = execFileSync(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), ['-tf', file], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
    assert.deepEqual(listing.slice(0, 3), ['verseluma-backup.json', 'local-settings.json', 'songs.json'])
    assert.ok(listing.includes('media/0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.mp4'))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('refuses files that are not VerseLuma backups or that try to write elsewhere', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-backup-'))
  try {
    assert.equal(allowedEntry('media/0b1c.mp4'), true)
    for (const name of ['../evil.json', 'media/../../evil', 'media/sub/file.mp4', 'Local Storage/leveldb', 'session.json', 'C:/Windows/x']) assert.equal(allowedEntry(name), false, name)

    const notBackup = path.join(root, 'notes.txt')
    fs.writeFileSync(notBackup, 'hello')
    await assert.rejects(readBackupManifest(notBackup), /not a VerseLuma backup/)

    const hostile = path.join(root, 'hostile.verseluma')
    const manifest = Buffer.from(JSON.stringify({ app: 'VerseLuma', format: 1, includesMedia: true }))
    const pad = size => Buffer.alloc((512 - (size % 512)) % 512)
    fs.writeFileSync(hostile, Buffer.concat([tarHeader('verseluma-backup.json', manifest.length), manifest, pad(manifest.length), tarHeader('../escape.json', 2), Buffer.from('{}'), pad(2), Buffer.alloc(1024)]))
    assert.equal((await readEntries(hostile)).length, 2)
    fs.mkdirSync(path.join(root, 'target'))
    await assert.rejects(restoreBackup(path.join(root, 'target'), hostile), /unexpected file/)
    assert.equal(fs.existsSync(path.join(root, 'escape.json')), false)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('rejects truncated archives and oversized metadata before restoring anything', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-backup-'))
  try {
    const truncated = path.join(root, 'truncated.verseluma')
    fs.writeFileSync(truncated, Buffer.concat([tarHeader('verseluma-backup.json', 900), Buffer.from('{}')]))
    await assert.rejects(readBackupManifest(truncated), /damaged/)

    const oversized = path.join(root, 'oversized.verseluma')
    fs.writeFileSync(oversized, Buffer.concat([
      tarHeader('verseluma-backup.json', 1024 * 1024 + 1),
      Buffer.alloc(1024 * 1024 + 1),
      Buffer.alloc(1023)
    ]))
    await assert.rejects(readBackupManifest(oversized), /metadata that is too large/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
