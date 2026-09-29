import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_STAGE_LAYOUTS, STAGE_REGIONS, layoutFor, newLayoutFrom, normalizeRegion, normalizeStageSettings, rememberMessage } from '../src/stage-layouts.js'
import { buildStageFeed } from '../src/stage-feed.js'

test('starts with worship, preaching, announcements and conference layouts', () => {
  const settings = normalizeStageSettings()
  assert.deepEqual(settings.layouts.map(layout => layout.name), ['Worship', 'Preaching', 'Announcements', 'Conference'])
  for (const layout of settings.layouts) {
    for (const [id] of STAGE_REGIONS) {
      const region = layout.regions[id]
      assert.ok(region.x + region.w <= 100 && region.y + region.h <= 100, `${layout.name} ${id} stays on screen`)
    }
  }
  assert.equal(settings.byType.song, 'worship')
  assert.equal(settings.timer.warnMinutes, 5)
})

test('keeps every box on the screen and a usable size', () => {
  const fallback = DEFAULT_STAGE_LAYOUTS[0].regions.current
  assert.deepEqual(normalizeRegion({ x: 90, y: -5, w: 30, h: 2, scale: 900 }, fallback), { x: 70, y: 0, w: 30, h: 5, visible: true, scale: 200 })
  assert.deepEqual(normalizeRegion(null, fallback), fallback)
})

test('chooses the layout from the item, then its kind, then the default', () => {
  const settings = normalizeStageSettings()
  assert.equal(layoutFor(settings, { entry: { type: 'song' } }).id, 'worship')
  assert.equal(layoutFor(settings, { entry: { type: 'points' } }).id, 'preaching')
  assert.equal(layoutFor(settings, { entry: { type: 'song', stageLayoutId: 'conference' } }).id, 'conference')
  assert.equal(layoutFor(settings, { kind: 'scripture' }).id, 'preaching', 'a passage found in the Scripture tab')
  assert.equal(layoutFor(settings, {}).id, 'worship')
  assert.equal(layoutFor({ ...settings, byType: { ...settings.byType, song: '' }, defaultId: 'announcements' }, { entry: { type: 'song' } }).id, 'announcements')
})

test('drops choices that point at a deleted layout', () => {
  const settings = normalizeStageSettings({ layouts: [DEFAULT_STAGE_LAYOUTS[1]], defaultId: 'worship', byType: { song: 'worship', points: 'preaching' } })
  assert.equal(settings.defaultId, 'preaching')
  assert.equal(settings.byType.song, '')
  assert.equal(settings.byType.points, 'preaching')
})

test('copies a layout under a new name', () => {
  const copy = newLayoutFrom(DEFAULT_STAGE_LAYOUTS[0], 'Youth night')
  assert.equal(copy.name, 'Youth night')
  assert.notEqual(copy.id, 'worship')
  assert.equal(copy.builtIn, false)
  assert.deepEqual(copy.regions.current, DEFAULT_STAGE_LAYOUTS[0].regions.current)
})

test('remembers recent messages, newest first and without repeats', () => {
  let settings = normalizeStageSettings()
  settings = rememberMessage(settings, 'Wrap up')
  settings = rememberMessage(settings, 'Speak up')
  settings = rememberMessage(settings, 'Wrap up')
  assert.deepEqual(settings.messageHistory, ['Wrap up', 'Speak up'])
  assert.equal(rememberMessage(settings, '   '), settings)
})

test('the stage feed still describes the live slide', () => {
  const live = { kind: 'song', title: 'Hymn', index: 0, slides: [{ kind: 'lyrics', label: 'Verse 1', lines: ['a'] }, { kind: 'lyrics', label: 'Chorus', lines: ['b'] }] }
  const feed = buildStageFeed({ live, liveSlide: live.slides[0], mode: 'content' })
  assert.equal(feed.current.heading, 'Hymn — Verse 1')
  assert.equal(feed.next.heading, 'Hymn — Chorus')
})
