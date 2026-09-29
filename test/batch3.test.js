import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { alertDuration, formatDuration, nextClockTime, remaining } from '../src/timers.js'
import { buildStageFeed } from '../src/stage-feed.js'
import { ShowController, songItem } from '../src/show-controller.js'
import { getPassage, loadTranslation, translationInfo } from '../src/bible.js'
import { parseReference } from '../src/reference-parser.js'

const require = createRequire(import.meta.url)
const { pickDisplay, describeDisplays } = require('../electron/screens.cjs')

test('formats countdowns and timers', () => {
  assert.equal(formatDuration(299_000), '4:59')
  assert.equal(formatDuration(0), '0:00')
  assert.equal(formatDuration(3_723_000), '1:02:03')
  assert.equal(formatDuration(-65_000), '−1:05')
  assert.equal(remaining(10_500, 10_000), 1000, 'the last second still shows 0:01')
  assert.equal(remaining(9_000, 10_000), 0)
})

test('counts down to a clock time, today or tomorrow', () => {
  const now = new Date(2026, 8, 27, 9, 15)
  assert.equal(new Date(nextClockTime('10:30', now)).getHours(), 10)
  assert.equal(new Date(nextClockTime('6pm', now)).getHours(), 18)
  assert.equal(new Date(nextClockTime('12:00 am', now)).getDate(), 28)
  assert.equal(new Date(nextClockTime('9.00', now)).getDate(), 28, 'a time already past means tomorrow')
  assert.equal(nextClockTime('25:00', now), null)
  assert.equal(nextClockTime('soon', now), null)
})

test('estimates how long an alert takes to scroll across', () => {
  assert.equal(alertDuration('', 1), Math.round(1920 / 220 * 1000))
  assert.ok(alertDuration('Parent of child 12, please come to the nursery', 2) > alertDuration('Parent of child 12', 2))
  assert.equal(alertDuration('Hi', 3), alertDuration('Hi', 1) * 3)
})

test('the stage display shows the live slide, the next one, and what is on the projector', () => {
  const show = new ShowController({ versesPerSlide: '1' })
  const parsed = parseReference('John 3:16-17')
  show.setScripture(parsed, getPassage(parsed), 'kjv')
  show.goLive()
  let feed = buildStageFeed({ live: show.live, liveSlide: show.liveSlide, mode: show.mode, translation: 'KJV', nextEntryTitle: 'Amazing Grace' })
  assert.equal(feed.current.heading, 'John 3:16 · KJV')
  assert.match(feed.current.verses[0].text, /For God so loved/)
  assert.equal(feed.next.heading, 'John 3:17 · KJV')
  assert.equal(feed.screen, null)

  show.step(1)
  feed = buildStageFeed({ live: show.live, liveSlide: show.liveSlide, mode: show.mode, translation: 'KJV', nextEntryTitle: 'Amazing Grace' })
  assert.equal(feed.next.heading, 'Press → to read on to the next verse')

  show.setPreview(songItem({ id: 's', title: 'Amazing Grace', updatedAt: '1', lyrics: 'Verse 1\nAmazing grace\n\nChorus\nMy chains are gone' }))
  show.goLive(1)
  feed = buildStageFeed({ live: show.live, liveSlide: show.liveSlide, mode: show.mode, nextEntryTitle: 'Psalms 23', message: { text: 'Wrap up', id: 1 } })
  assert.deepEqual(feed.current.lines, ['My chains are gone'])
  assert.equal(feed.next.heading, 'Next in the service: Psalms 23')
  assert.equal(feed.message.text, 'Wrap up')

  show.toggleMode('black')
  feed = buildStageFeed({ live: show.live, liveSlide: show.liveSlide, mode: show.mode, nextEntryTitle: null })
  assert.equal(feed.current, null)
  assert.equal(feed.screen, 'Projector is black')
})

test('stage messages and sermon timers can take over the full display', () => {
  const message = buildStageFeed({ mode: 'clear', message: { id: 1, text: 'Please wrap up', fullScreen: true } })
  assert.deepEqual(message.focus, { kind: 'message', text: 'Please wrap up' })

  const timer = { kind: 'countdown', endsAt: 100_000, label: 'Sermon', fullScreen: true }
  const timed = buildStageFeed({ mode: 'clear', timer })
  assert.deepEqual(timed.focus, { kind: 'timer', timer })

  const normal = buildStageFeed({ mode: 'clear', message: { id: 2, text: 'Speak up', fullScreen: false }, timer: { ...timer, fullScreen: false } })
  assert.equal(normal.focus, null)
})

test('countdown is a screen mode that toggles back like black, clear and logo', () => {
  const show = new ShowController()
  show.toggleMode('countdown')
  assert.equal(show.mode, 'countdown')
  show.toggleMode('countdown')
  assert.equal(show.mode, 'clear')
})

test('shows a second Bible version side by side, with smaller slides', async () => {
  await loadTranslation('web')
  const parallel = (parsed, translation, numbers) => ({
    abbreviation: translationInfo('web').abbreviation,
    verses: getPassage({ ...parsed, startVerse: 1, endVerse: null }, 'web').filter(verse => numbers.includes(verse.number))
  })
  const show = new ShowController({ parallel })
  const parsed = parseReference('Psalm 23')
  show.setScripture(parsed, getPassage(parsed), 'kjv')
  assert.ok(show.preview.slides.length >= 4, `${show.preview.slides.length} slides`)
  const first = show.preview.slides[0]
  assert.equal(first.parallel.abbreviation, 'WEB')
  assert.deepEqual(first.parallel.verses.map(verse => verse.number), first.verses.map(verse => verse.number))
  assert.match(first.parallel.verses[0].text, /Yahweh|LORD/)

  show.goLive(show.preview.slides.length - 1)
  show.setParallel(null)
  assert.equal(show.liveSlide.parallel, undefined)
  assert.equal(show.liveSlide.verses.at(-1).number, 6, 'the same verse stays on screen')
})

test('chooses screens for the projector and the stage display', () => {
  const laptop = { id: 1, size: { width: 1366, height: 768 } }
  const projector = { id: 2, size: { width: 1920, height: 1080 } }
  const monitor = { id: 3, size: { width: 1280, height: 720 } }
  assert.equal(pickDisplay([laptop, projector, monitor], 1, { role: 'output' }), projector)
  assert.equal(pickDisplay([laptop, projector, monitor], 1, { role: 'stage', avoidId: 2 }), monitor)
  assert.equal(pickDisplay([laptop, projector], 1, { role: 'stage', avoidId: 2 }), null, 'no free screen: the stage opens in a window')
  assert.equal(pickDisplay([laptop, projector, monitor], 1, { role: 'output', preferredId: '3' }), monitor)
  assert.equal(pickDisplay([laptop, projector], 1, { role: 'output', preferredId: '9' }), projector, 'a disconnected choice falls back')
  assert.deepEqual(describeDisplays([laptop, projector], 1).map(entry => entry.label), ['Screen 1 (this computer) — 1366×768', 'Screen 2 — 1920×1080'])
})

test('jumps straight to a screen mode, but never shows empty content', () => {
  const show = new ShowController()
  show.showMode('countdown')
  assert.equal(show.mode, 'countdown')
  show.showMode('content')
  assert.equal(show.mode, 'clear', 'nothing is live yet')
  assert.equal(show.showMode('fireworks'), false)
})
