import test from 'node:test'
import assert from 'node:assert/strict'
import { Follower, slideWords, textWords } from '../src/follow.js'
import { getPassage } from '../src/bible.js'
import { parseReference } from '../src/reference-parser.js'
import { buildSlides } from '../src/slides.js'

const passage = parseReference('John 3:16-17')
const [v16, v17] = buildSlides(passage, getPassage(passage), { versesPerSlide: '1' }).map(slide => ({ ...slide, kind: 'scripture' }))

function followerOn(current, next, clock = { time: 0 }) {
  const follower = new Follower({ now: () => clock.time })
  follower.setTargets({ current: slideWords(current), next: slideWords(next) })
  clock.time = 5000
  return follower
}

test('moves on when the reader starts the next verse', () => {
  const follower = followerOn(v16, v17)
  assert.equal(follower.hear('for god so loved the world that he gave'), false)
  assert.equal(follower.hear('whosoever believeth in him should not perish', { final: true }), false)
  assert.equal(follower.hear('for god sent not'), true)
})

test('also moves on when the current verse is finished', () => {
  const follower = followerOn(v16, v17)
  assert.equal(follower.hear('but have everlasting life', { final: true }), true)
})

test('tolerates a misheard word, but not unrelated speech', () => {
  const follower = followerOn(v16, v17)
  assert.equal(follower.hear('amen praise the lord hallelujah'), false)
  assert.equal(follower.hear('god sends not his son'), true, '"sends" for "sent", with a word missed')
})

test('waits a moment on each slide and never advances past the last', () => {
  const clock = { time: 0 }
  const follower = new Follower({ now: () => clock.time })
  follower.setTargets({ current: slideWords(v16), next: slideWords(v17) })
  clock.time = 800
  assert.equal(follower.hear('for god sent not his son'), false, 'too soon after the slide appeared')
  follower.setTargets({ current: slideWords(v17), next: [] })
  clock.time = 10_000
  assert.equal(follower.hear('the world through him might be saved'), false)
})

test('follows sung lyrics, ignoring chords', () => {
  const verse = { kind: 'lyrics', lines: ['[G]Amazing [C]grace how sweet the sound', 'That saved a wretch like me'] }
  const next = { kind: 'lyrics', lines: ['I once was lost but now am found'] }
  assert.deepEqual(slideWords(verse).slice(0, 3), ['amazing', 'grace', 'how'])
  const follower = followerOn(verse, next)
  assert.equal(follower.hear('i once was lost'), true)
  assert.deepEqual(textWords("God’s LOVE, forever!"), ['gods', 'love', 'forever'])
  assert.ok(follower.vocabulary().includes('wretch'))
})
