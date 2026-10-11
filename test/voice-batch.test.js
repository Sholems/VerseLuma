import test from 'node:test'
import assert from 'node:assert/strict'
import { findReferencesInTokens, findRelativeVersesInTokens, tokenizeSpeech } from '../src/reference-parser.js'
import { judgeSoundCheck } from '../src/voice-controller.js'

const refs = text => findReferencesInTokens(tokenizeSpeech(text)).map(found => found.reference)
const relative = text => findRelativeVersesInTokens(tokenizeSpeech(text), { book: 'John', chapter: 3 }, { requireLead: true }).map(found => found.reference)

test('how preachers say it', () => {
  assert.deepEqual(refs('turn with me to first corinthians thirteen'), ['1 Corinthians 13'])
  assert.deepEqual(refs('the book of romans chapter eight verse twenty eight'), ['Romans 8:28'])
  assert.deepEqual(relative('same chapter verse twenty'), ['John 3:20'])
  assert.deepEqual(relative('and verse sixteen'), ['John 3:16'])
})

test('the sound check judges level, noise and clipping', () => {
  assert.equal(judgeSoundCheck([]).verdict, 'none')
  assert.equal(judgeSoundCheck(Array(80).fill(0.01)).verdict, 'silent')
  assert.equal(judgeSoundCheck([...Array(60).fill(0.02), ...Array(20).fill(0.08)]).verdict, 'quiet')
  assert.equal(judgeSoundCheck([...Array(60).fill(0.3), ...Array(20).fill(0.4)]).verdict, 'noisy')
  assert.equal(judgeSoundCheck([...Array(40).fill(0.02), ...Array(40).fill(0.45)]).verdict, 'good')
  assert.equal(judgeSoundCheck(Array(80).fill(0.99)).verdict, 'loud')
})
