import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPortableSettings, describeBackup, formatBytes, readPortableSettings } from '../src/backup-panel.js'

function memoryStorage(values = {}) {
  const data = new Map(Object.entries(values))
  return {
    get length() { return data.size },
    key: index => [...data.keys()][index] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
    data
  }
}

test('backs up the church settings but not this computer’s screens, microphone or session', () => {
  const storage = memoryStorage({
    'spoken-word-style': '{"size":90}',
    'spoken-word-branding': '{"name":"Grace"}',
    'spoken-word-screens': '{"output":2}',
    'spoken-word-audio-input': 'mixer',
    'spoken-word-session': '{}',
    'spoken-word-store-songs': '[]',
    'other-app': 'x'
  })
  assert.deepEqual(readPortableSettings(storage), { 'spoken-word-style': '{"size":90}', 'spoken-word-branding': '{"name":"Grace"}' })
})

test('restoring settings replaces the church settings and keeps this computer’s own', () => {
  const storage = memoryStorage({ 'spoken-word-style': 'old', 'spoken-word-follow': '1', 'spoken-word-screens': 'mine', 'other-app': 'x' })
  applyPortableSettings({ 'spoken-word-style': 'new', 'spoken-word-screens': 'theirs', 'evil-key': 'x', 'spoken-word-auto': 42 }, storage)
  assert.deepEqual(Object.fromEntries(storage.data), { 'spoken-word-screens': 'mine', 'other-app': 'x', 'spoken-word-style': 'new' })
})

test('describes backups in plain words', () => {
  assert.equal(formatBytes(2048), '2 KB')
  assert.equal(formatBytes(98 * 1024 * 1024), '98 MB')
  assert.equal(formatBytes(3.2 * 1024 ** 3), '3.2 GB')
  const text = describeBackup({ includesMedia: false, contents: { songs: 1, services: 3, bibles: 2 }, createdAt: 'nonsense' })
  assert.equal(text, '1 song, 3 services, 2 imported Bibles (no pictures or videos)')
})
