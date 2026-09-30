import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import {
  STREAM_TEMPLATES, applyStreamTheme, avoidOrphan, captionParts, chunkParts, keyConflicts, normalizeStreamSettings, readingTime, templateFor
} from '../src/lower-third/settings.js'

const require = createRequire(import.meta.url)
const { PresentationServer } = require('../electron/web-server.cjs')

test('offers ten designs and keeps old settings working', () => {
  assert.equal(STREAM_TEMPLATES.length, 10)
  const old = normalizeStreamSettings({ size: 'small', accentColor: '#123456' })
  assert.equal(old.textHeight, 3.4)
  assert.equal(old.theme, 'custom', 'a hand-picked accent from before counts as a custom theme')
  const clamped = normalizeStreamSettings({ template: 'fancy', animation: 'spin', maxLines: 99, autoHide: -4, aspect: '4:3' })
  assert.deepEqual([clamped.template, clamped.animation, clamped.maxLines, clamped.autoHide, clamped.aspect], ['classic', 'fade-rise', 6, 0, '16:9'])
})

test('applies a theme to the band, text and accent together', () => {
  const themed = applyStreamTheme(normalizeStreamSettings(), 'white-blue')
  assert.deepEqual([themed.theme, themed.bandColor, themed.textColor, themed.accentColor], ['white-blue', '#ffffff', '#10213f', '#2463eb'])
})

test('chooses the design from the item, then its kind, then the main design', () => {
  const settings = normalizeStreamSettings({ template: 'classic', byType: { song: 'concert' } })
  assert.equal(templateFor(settings, { entry: { type: 'song' } }), 'concert')
  assert.equal(templateFor(settings, { entry: { type: 'song', streamTemplate: 'corner' } }), 'corner')
  assert.equal(templateFor(settings, { kind: 'scripture' }), 'classic')
})

test('keeps the last two words of a line together', () => {
  assert.equal(avoidOrphan('God so loved the world'), `God so loved the${String.fromCharCode(160)}world`)
})

test('splits long passages into readable pieces that keep their verse numbers', () => {
  const parts = captionParts({
    mode: 'content',
    slide: { kind: 'scripture', reference: 'John 3:16', translation: 'KJV', verses: [{ number: 16, text: 'word '.repeat(40).trim() }, { number: 17, text: 'more '.repeat(10).trim() }], parallel: { abbreviation: 'WEB', verses: [{ number: 16, text: 'second' }] } }
  }, normalizeStreamSettings())
  assert.equal(parts.second.verses[0].text, 'second')
  const pieces = chunkParts(parts, { maxLines: 2, charsPerLine: 30 })
  assert.ok(pieces.length > 1)
  assert.equal(pieces[1].verses[0].number, 16)
  assert.equal(pieces[1].verses[0].continued, true)
  assert.ok(readingTime(pieces[0]) >= 3000)
  const lyrics = chunkParts({ kind: 'lyrics', lines: ['a', 'b', 'c', 'd', 'e'] }, { maxLines: 2 })
  assert.deepEqual(lyrics.map(piece => piece.lines), [['a', 'b'], ['c', 'd'], ['e']])
  assert.equal(chunkParts(parts, { chunk: false }).length, 1)
})

test('warns when a colour would be keyed out', () => {
  assert.equal(keyConflicts(normalizeStreamSettings({ accentColor: '#00b140' })).length, 1)
  assert.deepEqual(keyConflicts(normalizeStreamSettings()), [])
})

test('serves the built livestream page as a transparent Browser-source overlay', async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-dist-'))
  fs.mkdirSync(path.join(dist, 'assets'))
  fs.writeFileSync(path.join(dist, 'stream.html'), '<div id="root"></div><script src="./assets/stream.js"></script>')
  fs.writeFileSync(path.join(dist, 'assets', 'stream.js'), 'console.log(1)')
  const server = new PresentationServer({ onControl() {}, distPath: dist })
  const { port } = await server.start(18480)
  const base = `http://127.0.0.1:${port}`
  try {
    assert.match(await (await fetch(`${base}/overlay`)).text(), /id="root"/)
    const script = await fetch(`${base}/assets/stream.js`)
    assert.equal(script.status, 200)
    assert.match(script.headers.get('content-type'), /javascript/)
    assert.equal((await fetch(`${base}/assets/..%2Fstream.html`)).status, 404, 'nothing outside the assets folder')
    server.update({ lowerThird: { mode: 'content' } })
    assert.deepEqual(server.feed.lowerThird, { mode: 'content' })
  } finally {
    await server.stop()
    fs.rmSync(dist, { recursive: true, force: true })
  }
})
