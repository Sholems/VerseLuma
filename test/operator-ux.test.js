import test from 'node:test'
import assert from 'node:assert/strict'
import { ShowController } from '../src/show-controller.js'
import { parseReference } from '../src/reference-parser.js'
import { getPassage } from '../src/bible.js'
import { shortcutAction } from '../src/shortcuts.js'

const passage = text => { const parsed = parseReference(text); return [parsed, getPassage(parsed)] }

test('Ctrl+Z puts back what was on the projector before the last Go live', () => {
  const show = new ShowController()
  assert.equal(show.undoLive(), false, 'nothing to undo at first')
  show.setScripture(...passage('John 3:16'), 'kjv')
  show.goLive()
  show.setScripture(...passage('Romans 8:28'), 'kjv')
  show.goLive()
  show.step(0)
  assert.equal(show.live.parsed.reference, 'Romans 8:28')
  assert.equal(show.undoLive(), true)
  assert.equal(show.live.parsed.reference, 'John 3:16')
  assert.equal(show.mode, 'content')
  assert.equal(show.undoLive(), true)
  assert.equal(show.live, null)
  assert.equal(show.mode, 'clear', 'back to the background when nothing was live before')
})

test('Ctrl+Z is the undo shortcut, but not while typing in a box', () => {
  const key = (key, extra = {}) => ({ key, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target: { tagName: 'DIV', ownerDocument: { activeElement: null } }, ...extra })
  assert.equal(shortcutAction(key('z')), 'undo-live')
  assert.equal(shortcutAction(key('Z', { shiftKey: true })), null)
  assert.equal(shortcutAction(key('z', { target: { tagName: 'INPUT', ownerDocument: { activeElement: null } } })), null)
})

test('the reference can sit just above the passage, with an adjustable gap', async () => {
  const { normalizeStyle } = await import('../src/look.js')
  const style = normalizeStyle({ referencePosition: 'above', referenceGap: 40 })
  assert.equal(style.referencePosition, 'above')
  assert.equal(style.referenceGap, 40)
  assert.equal(normalizeStyle({}).referenceGap, 90, 'the gap stays as before for existing designs')
  assert.equal(normalizeStyle({ referenceGap: 999 }).referenceGap, 300)
})
