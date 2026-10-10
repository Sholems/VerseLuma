import test from 'node:test'
import assert from 'node:assert/strict'
import { findReferencesInTokens, parseReference, tokenizeSpeech } from '../src/reference-parser.js'
import { TranscriptDetector, findCompleteDetection } from '../src/transcript-detector.js'
import { averageWordConfidence, confidenceLevel, isCorrection, resolveBook, scoreDetection } from '../src/voice-confidence.js'

const first = text => findReferencesInTokens(tokenizeSpeech(text))[0]

test('records how a reference was heard, without changing the plain result', () => {
  const clear = first('john chapter three verse sixteen')
  assert.deepEqual(clear.meta, { heard: 'john', soundAlike: false, saidChapter: true, saidVerse: true })
  assert.equal(first('john three sixteen').meta.saidVerse, false)
  assert.equal(first('ga lotions two twenty').meta.soundAlike, true)
  assert.deepEqual(parseReference('John 3:16'), { book: 'John', chapter: 3, startVerse: 16, endVerse: 16, reference: 'John 3:16' })
})

test('understands numbered books said without "first" or "second"', () => {
  const fifteen = first('corinthians fifteen verse three')
  assert.equal(fifteen.book, '1 Corinthians', 'only 1 Corinthians has a chapter 15')
  assert.equal(fifteen.meta.candidates, undefined)
  const thirteen = first('corinthians thirteen verse four')
  assert.equal(thirteen.book, '1 Corinthians')
  assert.deepEqual(thirteen.meta.candidates, ['1 Corinthians', '2 Corinthians'])
  assert.equal(first('second corinthians five seventeen').book, '2 Corinthians')
  assert.equal(first('first peter two nine').meta.candidates, undefined)
  assert.equal(first('peter four ten').book, '1 Peter', 'only 1 Peter has a chapter 4')
  assert.equal(first('peter three nine').meta.candidates.length, 2)
  assert.equal(first('the peter said'), undefined, 'a name without numbers is not a reference')
})

test('chooses the numbered book the sermon is already using', () => {
  assert.deepEqual(resolveBook(['1 Corinthians', '2 Corinthians'], { books: ['Romans', '2 Corinthians'] }), { book: '2 Corinthians', resolved: true })
  assert.deepEqual(resolveBook(['1 Corinthians', '2 Corinthians'], { books: ['Romans'] }), { book: '1 Corinthians', resolved: false })
})

test('scores clear references high and guesses low, with the reasons', () => {
  const john = { book: 'John', chapter: 3, startVerse: 16, endVerse: 16 }
  const sure = scoreDetection({ reference: john, meta: { saidChapter: true, saidVerse: true }, wordConfidence: 0.95 })
  assert.equal(sure.level, 'high')
  assert.ok(sure.reasons.includes('+5 speech engine sure'))
  const guess = scoreDetection({ reference: john, meta: { soundAlike: true, heard: 'jon' }, source: 'partial', wordConfidence: 0.4 })
  assert.equal(guess.level, 'low')
  assert.ok(guess.score < 40)
  const ambiguous = scoreDetection({ reference: { book: '1 Corinthians', endVerse: 4 }, meta: { candidates: ['1 Corinthians', '2 Corinthians'] } })
  assert.ok(ambiguous.reasons.some(reason => reason.includes('could be 1 Corinthians or 2 Corinthians')))
  const inContext = scoreDetection({ reference: john, meta: {}, context: { books: ['John'] } })
  const outOfContext = scoreDetection({ reference: john, meta: {}, context: { books: ['Romans'] } })
  assert.ok(inContext.score > outOfContext.score)
  assert.ok(scoreDetection({ reference: john, meta: {}, correction: true }).score > scoreDetection({ reference: john, meta: {} }).score)
  assert.equal(confidenceLevel(80), 'high')
  assert.equal(confidenceLevel(60), 'medium')
  assert.equal(confidenceLevel(30), 'low')
})

test('scores Bible text quote matches as confirmable detections', () => {
  const john = { book: 'John', chapter: 3, startVerse: 16, endVerse: 16 }
  const quote = scoreDetection({ reference: john, source: 'quote', meta: { quoteMatch: true, quote: { loose: false, words: 8, margin: 12 } } })
  assert.equal(quote.level, 'high')
  assert.ok(quote.reasons.includes('+6 matched quoted Bible words'))
  assert.ok(quote.reasons.includes('+4 clear top Bible-text match'))
  const paraphrase = scoreDetection({ reference: john, source: 'quote', meta: { quoteMatch: true, quote: { loose: true, words: 6, margin: 5 } } })
  assert.ok(paraphrase.score < quote.score)
})

test('averages the speech engine confidence for the words of the reference', () => {
  const words = [{ word: 'john', conf: 1 }, { word: 'three', conf: 0.5 }, { word: 'um', conf: 0.1 }]
  assert.equal(averageWordConfidence(words, 'john'), 1)
  assert.ok(Math.abs(averageWordConfidence(words, '') - 0.5333) < 0.001)
  assert.equal(averageWordConfidence(null, 'john'), null)
})

test('spots spoken corrections', () => {
  const tokens = tokenizeSpeech('no romans chapter eight')
  assert.equal(isCorrection(tokens, 1), true)
  assert.equal(isCorrection(tokenizeSpeech('turn to romans eight'), 2), false)
  assert.equal(findCompleteDetection('sorry i mean john three seventeen and').correction, true)
})

test('shows a corrected chapter straight away instead of waiting for a verse', () => {
  const detector = new TranscriptDetector()
  const waiting = detector.pushDetailed('turn to romans chapter eight')
  assert.equal(waiting.waiting, true)
  const corrected = new TranscriptDetector().pushDetailed('no romans chapter eight')
  assert.equal(corrected.reference.reference, 'Romans 8')
  assert.equal(corrected.correction, true)
  const plain = new TranscriptDetector().push('john chapter three verse sixteen and')
  assert.equal(plain.reference, 'John 3:16')
})
