import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { compareVersions, normalizeUpdateManifest, checkForUpdates } = require('../electron/update-check.cjs')

test('compares semantic app versions', () => {
  assert.equal(compareVersions('0.11.8', '0.12.0'), -1)
  assert.equal(compareVersions('v1.2.0', '1.2'), 0)
  assert.equal(compareVersions('1.2.1', '1.2.0'), 1)
})

test('normalizes update manifests for Microsoft Store and direct downloads', () => {
  const result = normalizeUpdateManifest({
    version: '0.12.0',
    releaseDate: '2026-10-03',
    notes: ['Conference mode', 'PDF handout QR'],
    storeUrl: 'ms-windows-store://pdp/?productid=example'
  }, '0.11.8')

  assert.equal(result.updateAvailable, true)
  assert.equal(result.latestVersion, '0.12.0')
  assert.equal(result.url, 'ms-windows-store://pdp/?productid=example')
  assert.match(result.releaseNotes, /Conference mode/)
})

test('lets Windows-specific manifest fields override shared fields', () => {
  const result = normalizeUpdateManifest({
    version: '0.12.0',
    downloadUrl: 'https://example.com/generic.zip',
    windows: {
      version: '0.13.0',
      microsoftStoreUrl: 'ms-windows-store://pdp/?productid=windows'
    }
  }, '0.12.5')

  assert.equal(result.updateAvailable, true)
  assert.equal(result.latestVersion, '0.13.0')
  assert.equal(result.url, 'ms-windows-store://pdp/?productid=windows')
})

test('checks updates through an injected fetch implementation', async () => {
  const response = {
    ok: true,
    json: async () => ({ version: '0.11.8', notes: 'Maintenance release' })
  }
  const result = await checkForUpdates({ currentVersion: '0.11.8', manifestUrl: 'https://example.com/latest.json', fetchImpl: async () => response })

  assert.equal(result.updateAvailable, false)
  assert.equal(result.manifestUrl, 'https://example.com/latest.json')
  assert.equal(result.releaseNotes, 'Maintenance release')
})
