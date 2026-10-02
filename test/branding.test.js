import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { brandingForScreen, normalizeBranding, readBranding } from '../src/branding.js'

const require = createRequire(import.meta.url)
const { PresentationServer } = require('../electron/web-server.cjs')

function memoryStorage(values = {}) {
  return { getItem: key => values[key] ?? null, setItem: (key, value) => { values[key] = value } }
}

test('fills in sensible branding defaults and rejects bad values', () => {
  assert.deepEqual(normalizeBranding(null), {
    name: '', line: 'Welcome', logoFile: null, layout: 'logo-name', corner: 'off', cornerSize: 9, cornerOpacity: 85, logoCard: false, logoBadge: false, links: []
  })
  const branding = normalizeBranding({ name: '  Grace Church  ', line: '', logoFile: '../../secret.png', layout: 'huge', corner: 'middle', cornerSize: 400, cornerOpacity: 'x' })
  assert.equal(branding.name, 'Grace Church')
  assert.equal(branding.line, '', 'an empty line is allowed, to show the name alone')
  assert.equal(branding.logoFile, null, 'only files from the media store are accepted')
  assert.equal(branding.layout, 'logo-name')
  assert.equal(branding.corner, 'off')
  assert.equal(branding.cornerSize, 25)
  assert.equal(branding.cornerOpacity, 85)
})

test('keeps the church name saved by earlier versions', () => {
  assert.equal(readBranding(memoryStorage({ 'spoken-word-church': 'New Covenant' })).name, 'New Covenant')
  assert.equal(readBranding(memoryStorage({ 'spoken-word-church': 'SPOKEN WORD' })).name, '', 'the old placeholder is not a name')
  const saved = memoryStorage({ 'spoken-word-branding': JSON.stringify({ name: 'Bethel', corner: 'top-left' }), 'spoken-word-church': 'Old' })
  assert.deepEqual([readBranding(saved).name, readBranding(saved).corner], ['Bethel', 'top-left'])
})

test('gives the projector the logo address', () => {
  const file = '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.png'
  assert.equal(brandingForScreen(normalizeBranding({ logoFile: file })).logoUrl, `sw-media://media/${file}`)
  assert.equal(brandingForScreen(normalizeBranding({})).logoUrl, null)
})

test('serves the church logo to phones without revealing where it is stored', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-logo-'))
  const file = '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0.png'
  fs.writeFileSync(path.join(folder, file), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  const server = new PresentationServer({ onControl() {}, resolveLogo: name => path.join(folder, name) })
  const { port } = await server.start(18460)
  const base = `http://127.0.0.1:${port}`
  try {
    assert.equal((await fetch(`${base}/logo`)).status, 404, 'no logo until the operator sets one')
    server.update({ church: 'Grace', logoFile: file })
    assert.equal(server.feed.logoFile, undefined)
    assert.equal(server.feed.logo, `/logo?v=${file}`)
    const response = await fetch(base + server.feed.logo)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'image/png')
    assert.match(await (await fetch(`${base}/summary`)).text(), /<img class="logo" src="\/logo\?v=/)
    server.update({ church: 'Grace' })
    assert.equal(server.feed.logo, null)
  } finally {
    await server.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
