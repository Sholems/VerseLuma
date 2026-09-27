import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePoints, pointParts, pointsSlides } from '../src/points.js'
import { formatDay, logPassage, summaryText } from '../src/sermon-log.js'
import { describeRecovery, shouldRecover } from '../src/session.js'
import { qrSvg } from '../src/qr.js'
import { ShowController, givingItem, loopItem, pointsItem, textItem } from '../src/show-controller.js'
import { getPassage } from '../src/bible.js'
import { parseReference } from '../src/reference-parser.js'

test('reveals sermon points one at a time, with blanks filled in on the next step', () => {
  const body = 'God loves you\nHe gave His [[only Son]]\n\nBelieve and live'
  assert.equal(parsePoints(body).length, 3)
  assert.deepEqual(pointParts('He gave His [[only Son]] freely'), [
    { text: 'He gave His ', blank: false }, { text: 'only Son', blank: true }, { text: ' freely', blank: false }
  ])
  const slides = pointsSlides({ title: 'Three truths', body })
  assert.deepEqual(slides.map(slide => slide.label), ['Point 1', 'Point 2 · blank', 'Point 2 · filled in', 'Point 3'])
  assert.equal(slides[1].points.length, 2)
  assert.equal(slides[1].points[1].revealed, false)
  assert.equal(slides[2].points[1].revealed, true)
  assert.equal(slides[3].points[1].current, false)
  assert.equal(slides[3].points[2].current, true)
  assert.equal(pointsSlides({ title: 'Empty', body: '' }).length, 1)
})

test('keeps a log of passages shown, updating it as the reader reads on', () => {
  const now = new Date(2026, 8, 27, 10, 15)
  const john = parseReference('John 3:16')
  let log = logPassage(null, { parsed: john, translation: 'kjv', abbreviation: 'KJV', origin: 'a', serviceName: 'Sunday' }, now)
  log = logPassage(log, { parsed: parseReference('John 3:16-17'), translation: 'kjv', abbreviation: 'KJV', origin: 'a' }, now)
  log = logPassage(log, { parsed: parseReference('Romans 8:28'), translation: 'kjv', abbreviation: 'KJV', origin: 'b' }, now)
  log = logPassage(log, { parsed: parseReference('Romans 8:28'), translation: 'kjv', abbreviation: 'KJV', origin: 'c' }, now)
  const day = log['2026-09-27']
  assert.deepEqual(day.items.map(item => item.reference), ['John 3:16–17', 'Romans 8:28'])
  assert.equal(day.serviceName, 'Sunday')
  assert.equal(formatDay('2026-09-27'), 'Sunday, 27 September 2026')

  const text = summaryText(day, { churchName: 'New Covenant Church', getVerses: parsed => getPassage(parsed), whatsapp: true })
  assert.match(text, /^\*Scriptures — Sunday, 27 September 2026\*\nNew Covenant Church\n\n\*John 3:16–17 \(KJV\)\*\n16 For God so loved/)
  assert.match(text, /\*Romans 8:28 \(KJV\)\*\n28 And we know/)
})

test('recovers only after an unexpected shutdown, and only a recent session', () => {
  const session = { savedAt: 1_000, live: { title: 'John 3:16' }, mode: 'content' }
  assert.equal(shouldRecover({ wasRunning: true, session, now: 5_000 }), true)
  assert.equal(shouldRecover({ wasRunning: false, session, now: 5_000 }), false, 'closed normally')
  assert.equal(shouldRecover({ wasRunning: true, session, now: 1_000 + 13 * 3600_000 }), false, 'too old')
  assert.equal(describeRecovery(session), 'John 3:16 was on the projector')
})

test('draws QR codes', () => {
  const svg = qrSvg('https://example.org/give')
  assert.match(svg, /^<svg[^>]+viewBox="0 0 (\d+) \1"/)
  assert.ok((svg.match(/h1v1h-1z/g) || []).length > 100)
})

test('points, giving slides and the pre-service loop work like any other item', () => {
  const show = new ShowController()
  const points = pointsItem({ id: 'p', title: 'Outline', body: 'One\nTwo' })
  const giving = givingItem({ id: 'g', title: 'Giving', body: 'Bank: Example Bank\nAccount: 0123456789', qr: 'https://example.org/give' })
  const welcome = textItem({ id: 't', title: 'Welcome', body: 'Welcome to church' })
  const loop = loopItem([welcome, giving])
  assert.deepEqual(loop.slides.map(slide => slide.kind), ['text', 'giving'])
  show.setPreview(loop)
  show.goLive()
  show.setLiveIndex(1)
  assert.equal(show.liveSlide.kind, 'giving')
  assert.equal(show.setLiveIndex(5), false)
  show.setPreview(points)
  assert.equal(show.preview.slides.length, 2)
  const scripture = parseReference('John 3:16')
  show.setScripture(scripture, getPassage(scripture), 'kjv')
  assert.equal(show.preview.kind, 'scripture')
})
