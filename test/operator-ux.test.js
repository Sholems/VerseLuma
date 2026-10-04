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

test('Scripture search forgives common misspellings, but not ordinary words', async () => {
  const { suggest } = await import('../src/scripture-search.js')
  const top = text => suggest(text, { translation: 'kjv' })[0]?.label
  assert.equal(top('jhon 3 16'), 'John 3:16')
  assert.equal(top('mathew 5 3'), 'Matthew 5:3')
  assert.equal(top('genisis 1 1'), 'Genesis 1:1')
  assert.equal(top('eclesiastes 3 1'), 'Ecclesiastes 3:1')
  assert.equal(top('ezekial 37'), 'Ezekiel 37')
  assert.equal(top('songs 2'), 'Song of Solomon 2')
  assert.deepEqual(suggest('thesalonians 2', { translation: 'kjv' }).slice(0, 2).map(item => item.label), ['1 Thessalonians 2', '2 Thessalonians 2'])
  // Words without a chapter number are a word search, never a guessed book.
  assert.equal(suggest('lord is my shepherd', { translation: 'kjv' })[0].kind, 'text')
  assert.equal(suggest('grace', { translation: 'kjv' })[0].kind, 'text')
})

test('ready-made styles set the whole design, using the included fonts and frame backgrounds', async () => {
  const { STYLE_PACKS, applyStylePack } = await import('../src/text-presets.js')
  const { normalizeStyle, FONT_OPTIONS, BUILT_IN_BACKGROUNDS } = await import('../src/look.js')
  for (const pack of STYLE_PACKS) {
    const style = applyStylePack(normalizeStyle(), pack.id)
    assert.equal(style.backgroundId, pack.changes.backgroundId, pack.id)
    assert.equal(style.font, pack.changes.font, `${pack.id} keeps its font`)
    assert.ok(FONT_OPTIONS.some(font => font.id === style.font))
    assert.ok(BUILT_IN_BACKGROUNDS.some(background => background.id === style.backgroundId))
    assert.equal(style.textEntrance, pack.changes.textEntrance)
  }
  const gold = applyStylePack(normalizeStyle(), 'broadcast-gold')
  assert.deepEqual([gold.font, gold.referenceColor, gold.referencePosition, gold.bold], ['poppins', '#f5c518', 'above', true])
  assert.equal(normalizeStyle({ textEntrance: 'spin' }).textEntrance, 'none')
})

test('the logo can sit in the bottom centre as a round badge', async () => {
  const { normalizeBranding } = await import('../src/branding.js')
  const branding = normalizeBranding({ corner: 'bottom-center', logoBadge: true })
  assert.deepEqual([branding.corner, branding.logoBadge], ['bottom-center', true])
})

test('song slides can carry a label like a Scripture reference, and the styles use it', async () => {
  const { normalizeStyle } = await import('../src/look.js')
  const { STYLE_PACKS, applyStylePack } = await import('../src/text-presets.js')
  assert.equal(normalizeStyle({}).songLabel, 'none', 'existing designs are unchanged')
  assert.equal(normalizeStyle({ songLabel: 'both' }).songLabel, 'both')
  assert.equal(normalizeStyle({ songLabel: 'everything' }).songLabel, 'none')
  assert.equal(STYLE_PACKS.length, 14)
  const hymnal = applyStylePack(normalizeStyle(), 'hymnal')
  assert.deepEqual([hymnal.backgroundId, hymnal.font, hymnal.textColor, hymnal.songLabel], ['parchment', 'playfair', 'ink', 'both'])
  for (const pack of STYLE_PACKS) assert.equal(applyStylePack(normalizeStyle(), pack.id).titleColor, pack.changes.titleColor, `${pack.id} colours headings`)
})
