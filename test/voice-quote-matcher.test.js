import test from 'node:test'
import assert from 'node:assert/strict'
import { searchVerses } from '../src/bible.js'
import { findVoiceQuoteMatch, voiceQuoteSignalWords } from '../src/voice-quote-matcher.js'

test('exposes word-search scoring for voice confidence gates', () => {
  const found = searchVerses('god loved world much gave son', 'kjv', { limit: 2 })
  assert.equal(found.results[0].parsed.reference, 'John 3:16')
  assert.equal(typeof found.results[0].score, 'number')
  assert.equal(typeof found.results[0].complete, 'boolean')
})

test('matches quoted and paraphrased scripture from completed transcripts', () => {
  assert.equal(findVoiceQuoteMatch('for God loved the world so much he gave his son')?.reference.reference, 'John 3:16')
  assert.equal(findVoiceQuoteMatch('I can do all things through Christ who strengthens me')?.reference.reference, 'Philippians 4:13')
  assert.equal(findVoiceQuoteMatch('all things work together for good to them that love God')?.reference.reference, 'Romans 8:28')
})

test('rejects short or ordinary speech that is not a scripture quote', () => {
  assert.equal(findVoiceQuoteMatch('God is good'), null)
  assert.equal(findVoiceQuoteMatch('please greet your neighbour and sit down'), null)
  assert.deepEqual(voiceQuoteSignalWords('please turn with me to the book'), ['book'])
})
