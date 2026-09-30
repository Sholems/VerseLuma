import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { easingCurve, normalizeStreamSettings } from '../src/lower-third/settings.js'
import { describeSignal, midiSignal, normalizeMidiMap } from '../src/controllers/midi.js'

const require = createRequire(import.meta.url)
const { PresentationServer } = require('../electron/web-server.cjs')

test('motion: staggered entrances and easing curves, with safe defaults', () => {
  const settings = normalizeStreamSettings()
  assert.deepEqual([settings.stagger, settings.staggerMs, settings.easing, settings.captionTake], [true, 90, 'broadcast', 'auto'])
  const odd = normalizeStreamSettings({ stagger: false, staggerMs: 9999, easing: 'wobble', captionTake: 'sometimes' })
  assert.deepEqual([odd.stagger, odd.staggerMs, odd.easing, odd.captionTake], [false, 250, 'broadcast', 'auto'])
  assert.match(easingCurve('spring'), /cubic-bezier\(.34, 1.56/)
  assert.equal(easingCurve('nonsense'), easingCurve('broadcast'))
})

test('MIDI: notes and controller buttons become signals that can be learned', () => {
  assert.equal(midiSignal([0x90, 60, 100]), 'note:1:60')
  assert.equal(midiSignal([0x91, 60, 0]), null, 'a note-off (velocity 0) does nothing')
  assert.equal(midiSignal([0xb2, 20, 127]), 'cc:3:20')
  assert.equal(midiSignal([0xb2, 20, 0]), null, 'a button being released does nothing')
  assert.equal(describeSignal('cc:3:20'), 'Button CC 20 (channel 3)')
  assert.deepEqual(normalizeMidiMap({ 'lt-take': 'note:1:60', 'format-disk': 'note:1:61', next: 'bad' }), { 'lt-take': 'note:1:60' })
})

test('remote API: lower-third actions with a PIN that stays the same between sessions', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-pin-'))
  const file = path.join(folder, 'pin.json')
  const pinStore = { read: () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).pin } catch { return null } }, write: pin => fs.writeFileSync(file, JSON.stringify({ pin })) }
  const received = []
  let server = new PresentationServer({ onControl: action => received.push(action), pinStore })
  const first = await server.start(18520)
  await server.stop()
  server = new PresentationServer({ onControl: action => received.push(action), pinStore })
  const { port, pin } = await server.start(18520)
  const post = body => fetch(`http://127.0.0.1:${port}/api/control`, { method: 'POST', body: JSON.stringify(body) })
  try {
    assert.equal(pin, first.pin, 'the PIN is kept')
    assert.equal((await post({ action: 'lt-take', pin })).status, 200)
    assert.equal((await post({ action: 'lt-cue-3', pin })).status, 200)
    assert.equal((await post({ action: 'lt-cue-0', pin })).status, 400)
    assert.equal((await post({ action: 'shutdown', pin })).status, 400)
    assert.deepEqual(received, ['lt-take', 'lt-cue-3'])
    const fresh = server.newPin()
    assert.equal(pinStore.read(), fresh.pin)
  } finally {
    await server.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }
})

test('NDI: colours are un-premultiplied so see-through edges keep their true colour', () => {
  const { unpremultiply } = require('../electron/ndi-output.cjs')
  // A half-transparent white pixel as Chromium draws it (colour already halved), then a clear and a solid one.
  const pixels = unpremultiply(Buffer.from([128, 128, 128, 128, 0, 0, 0, 0, 10, 20, 30, 255]))
  assert.deepEqual([...pixels], [255, 255, 255, 128, 0, 0, 0, 0, 10, 20, 30, 255])
})
