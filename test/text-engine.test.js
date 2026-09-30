import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_STYLE, normalizeStyle, textEffectVariables } from '../src/look.js'
import { TEXT_PRESETS, applyTextPreset, presetStillApplies } from '../src/text-presets.js'
import { contrastBetween, coverRegion, cssColors, luminance, measureColors, measurePixels, readabilityPlan } from '../src/readability.js'
import { ShowController, scriptureItem, songItem } from '../src/show-controller.js'
import { normalizeSong } from '../src/songs.js'

const style = (changes = {}) => normalizeStyle({ ...DEFAULT_STYLE, ...changes })

test('bounds the new text controls and keeps old "panel" designs working', () => {
  const clamped = normalizeStyle({ lineSpacing: 999, letterSpacing: -20, maxLines: 7.6, minTextSize: 5, boxWidth: 10, verticalPosition: 'sideways', safeMargin: 50, lyricsFont: 'comic', referenceFont: 'georgia', textPreset: 'fancy' })
  assert.equal(clamped.lineSpacing, 200)
  assert.equal(clamped.letterSpacing, -2)
  assert.equal(clamped.maxLines, 8)
  assert.equal(clamped.minTextSize, 24)
  assert.equal(clamped.boxWidth, 50)
  assert.equal(clamped.verticalPosition, 'middle')
  assert.equal(clamped.safeMargin, 15)
  assert.equal(clamped.lyricsFont, '')
  assert.equal(clamped.referenceFont, 'georgia')
  assert.equal(clamped.textPreset, '')
  assert.equal(clamped.adaptive, true)
  const old = normalizeStyle({ effect: 'panel' })
  assert.equal(old.effect, 'shadow')
  assert.equal(old.textPanel, true)
})

test('expresses projector text effects relative to the fitted font size', () => {
  const effects = textEffectVariables(style({ outlineSize: 6, shadowBlur: 24, shadowDistance: 8, shadowAngle: 0 }), 80)
  assert.deepEqual(effects, {
    outlineSize: '0.075em',
    shadowBlur: '0.3em',
    shadowX: '0.1em',
    shadowY: '0em'
  })
})

test('applies Quick presets without touching fonts, colours or the background', () => {
  const base = style({ font: 'georgia', backgroundId: 'royal', textColor: 'gold' })
  const cinematic = applyTextPreset(base, 'cinematic')
  assert.equal(cinematic.font, 'georgia')
  assert.equal(cinematic.backgroundId, 'royal')
  assert.equal(cinematic.textColor, 'gold')
  assert.equal(cinematic.shadowBlur, 32)
  assert.equal(cinematic.backgroundBlur, 6)
  assert.equal(presetStillApplies(cinematic), true)
  assert.equal(presetStillApplies({ ...cinematic, shadowBlur: 5 }), false, 'changing a setting by hand leaves the preset')
  const lower = applyTextPreset(base, 'lower-third')
  assert.equal(lower.verticalPosition, 'bottom')
  assert.equal(lower.textPanel, true)
  assert.equal(applyTextPreset(base, 'nonsense'), base)
  assert.equal(TEXT_PRESETS.length, 6)
})

test('measures brightness and busyness of what is behind the text', () => {
  assert.equal(luminance([255, 255, 255]), 1)
  assert.equal(luminance([0, 0, 0]), 0)
  assert.equal(Math.round(contrastBetween(1, 0)), 21)
  assert.deepEqual(cssColors('radial-gradient(#1f4f88 0%, #fff 50%, rgba(10, 20, 30, .5))'), [[31, 79, 136], [255, 255, 255], [10, 20, 30]])
  const flat = new Uint8ClampedArray(4 * 100).fill(128)
  const noisy = Uint8ClampedArray.from({ length: 400 }, (_, index) => (index % 8 < 4 ? 255 : 0))
  assert.ok(measurePixels(flat).detail < 0.05)
  assert.ok(measurePixels(noisy).detail > 0.5)
  assert.equal(measureColors([]).luminance, 0)
})

test('keeps white text on a dark calm background as it is', () => {
  const plan = readabilityPlan({ measure: { luminance: 0.02, detail: 0.02 }, style: style(), textColor: '#ffffff' })
  assert.equal(plan.level, 'good')
  assert.equal(plan.scrim, 0)
  assert.equal(plan.extraOutline, 0)
  assert.equal(plan.adjusted, false)
})

test('chooses dark text on a bright picture when the colour follows the background', () => {
  const plan = readabilityPlan({ measure: { luminance: 0.85, detail: 0.05 }, style: style({ dim: 0 }), textColor: null, isMedia: true })
  assert.equal(plan.color, '#141414')
  assert.equal(plan.adjusted, true)
})

test('dims only behind the text, and strengthens the outline, on a bright busy video', () => {
  const plan = readabilityPlan({ measure: { luminance: 0.6, detail: 0.3 }, style: style({ dim: 0, effect: 'shadow' }), textColor: '#ffffff', isMedia: true })
  assert.ok(plan.scrim > 0.3, `scrim ${plan.scrim}`)
  assert.equal(plan.extraOutline, 4)
  assert.ok(plan.finalContrast >= 4.5)
  assert.ok(plan.contrast < 4.5)
})

test('warns instead of adjusting when Adaptive Readability is off', () => {
  const plan = readabilityPlan({ measure: { luminance: 0.7, detail: 0.1 }, style: style({ adaptive: false, dim: 0, effect: 'none' }), textColor: '#ffffff', isMedia: true })
  assert.equal(plan.scrim, 0)
  assert.equal(plan.level, 'poor')
  assert.match(plan.warnings[0], /hard to read/)
})

test('a translucent panel counts towards readability', () => {
  const bare = readabilityPlan({ measure: { luminance: 0.5, detail: 0.1 }, style: style({ adaptive: false, dim: 0, effect: 'none' }), textColor: '#ffffff', isMedia: true })
  const panel = readabilityPlan({ measure: { luminance: 0.5, detail: 0.1 }, style: style({ adaptive: false, dim: 0, effect: 'none', textPanel: true, panelOpacity: 80 }), textColor: '#ffffff', isMedia: true })
  assert.ok(panel.contrast > bare.contrast * 2)
})

test('finds the text box on a background scaled to cover the screen', () => {
  const region = coverRegion({ mediaWidth: 1000, mediaHeight: 1000, stageWidth: 1920, stageHeight: 1080, box: { x: 960, y: 0, width: 960, height: 1080 } })
  assert.equal(Math.round(region.x), 500)
  assert.equal(Math.round(region.y), 219)
  assert.equal(Math.round(region.width), 500)
})

test('limits lines per slide for songs and scripture', () => {
  const song = normalizeSong({ id: 's', title: 'T', lyrics: 'Verse 1\n1\n2\n3\n4\n5\n6' })
  assert.equal(songItem(song).slides.length, 1)
  assert.equal(songItem(song, { maxLines: 3 }).slides.length, 2)
  const verses = Array.from({ length: 6 }, (_, index) => ({ number: index + 1, text: 'word '.repeat(16).trim() }))
  const parsed = { book: 'John', chapter: 1, startVerse: 1, endVerse: 6, reference: 'John 1:1–6' }
  const normal = scriptureItem(parsed, verses, 'kjv')
  const short = scriptureItem(parsed, verses, 'kjv', 'auto', null, { maxLines: 2 })
  assert.ok(short.slides.length > normal.slides.length)
  const show = new ShowController({ maxLines: 0 })
  assert.equal(show.setMaxLines(4), true)
  assert.equal(show.setMaxLines(4), false)
})
