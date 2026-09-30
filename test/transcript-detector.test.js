import test from 'node:test'
import assert from 'node:assert/strict'
import { TranscriptDetector, mergeTranscripts } from '../src/transcript-detector.js'

test('merges overlapping chunk text without repeating words', () => {
  const merged = mergeTranscripts(['john', 'chapter', 'three'], ['three', 'verse', 'sixteen'])
  assert.deepEqual(merged.tokens, ['john', 'chapter', 'three', 'verse', 'sixteen'])
  assert.equal(merged.newStart, 3)
})

test('detects a reference split across two audio chunks', () => {
  const detector = new TranscriptDetector()
  assert.equal(detector.push('Please turn with me to John chapter'), null)
  assert.equal(detector.push('three verse sixteen.')?.reference, 'John 3:16')
})

test('keeps the complete heard phrase for speech confidence scoring', () => {
  const found = new TranscriptDetector().pushDetailed('Please read John chapter three verse sixteen today')
  assert.equal(found.heardReference, 'john chapter three verse sixteen')
})

test('waits for the verse when a chunk ends after the chapter', () => {
  const detector = new TranscriptDetector()
  assert.equal(detector.push('Romans chapter eight'), null)
  assert.equal(detector.push('eight verse twenty eight')?.reference, 'Romans 8:28')
})

test('shows a held chapter reference once the next chunk continues without a verse', () => {
  const detector = new TranscriptDetector()
  assert.equal(detector.push('Let us read Psalm twenty three'), null)
  assert.equal(detector.push('The Lord is my shepherd')?.reference, 'Psalms 23')
})

test('detects a chapter reference immediately when speech continues in the same chunk', () => {
  const detector = new TranscriptDetector()
  assert.equal(detector.push('Romans chapter eight is about life in the Spirit')?.reference, 'Romans 8')
})

test('does not replace a detected verse with its whole chapter when the reference is repeated', () => {
  const detector = new TranscriptDetector()
  const current = detector.push('John chapter 3 verse 16')
  assert.equal(current?.reference, 'John 3:16')
  assert.equal(detector.push('John chapter 3 verse', current), null)
  assert.equal(detector.push('John chapter 3 is where Jesus meets Nicodemus', current), null)
})

test('does not re-detect a reference from the previous chunk', () => {
  const detector = new TranscriptDetector()
  assert.equal(detector.push('John 3:16')?.reference, 'John 3:16')
  assert.equal(detector.push('for God so loved the world'), null)
})

test('detects relative verse commands against the current passage', () => {
  const detector = new TranscriptDetector()
  const current = { book: 'Romans', chapter: 8, startVerse: 31, endVerse: 31, reference: 'Romans 8:31' }
  assert.equal(detector.push('now go back to verse', current), null)
  assert.equal(detector.push('thirty three', current)?.reference, 'Romans 8:33')
})

test('finds a reference in unfinished speech only once another word follows it', async () => {
  const { findCompleteReference, findSettledReference } = await import('../src/transcript-detector.js')
  assert.equal(findCompleteReference('romans eight verse twenty'), null)
  assert.equal(findCompleteReference('romans eight verse twenty eight'), null)
  assert.equal(findCompleteReference('romans eight verse twenty eight and we know')?.reference, 'Romans 8:28')
  assert.equal(findCompleteReference('one hebrews eleven verse one hebrews')?.reference, 'Hebrews 11:1')
  assert.equal(findCompleteReference('psalm twenty three the lord'), null)
  assert.equal(findCompleteReference('first corinthians thirteen verses four two'), null)
  assert.equal(findCompleteReference('first corinthians thirteen verses four to'), null)
  assert.equal(findCompleteReference('first corinthians thirteen verses four first corinthians'), null)
  assert.equal(findCompleteReference('first corinthians thirteen verse four love')?.reference, '1 Corinthians 13:4')
  assert.equal(findCompleteReference('psalm one nineteen verse one hundred and'), null)
  assert.equal(findCompleteReference('psalm one hundred nineteen verse one hundred and five thy word')?.reference, 'Psalms 119:105')
  assert.equal(findCompleteReference('first corinthians thirteen verses four two seven love')?.reference, '1 Corinthians 13:4–7')
  assert.equal(findCompleteReference('first corinthians thirteen verses four seven love')?.reference, '1 Corinthians 13:4–7')
  assert.equal(findSettledReference('revelation twenty one verse four')?.reference, 'Revelation 21:4')
  assert.equal(findSettledReference('romans eight verse twenty'), null)
  assert.equal(findSettledReference('psalm one hundred nineteen verse one hundred and'), null)
  assert.equal(findSettledReference('first corinthians thirteen verses four'), null)
  assert.equal(findSettledReference('first corinthians thirteen verses four seven')?.reference, '1 Corinthians 13:4–7')
})

test('ignores a bare "verse four" in speech but follows "go back to verse four"', () => {
  const detector = new TranscriptDetector()
  const current = { book: 'Romans', chapter: 8, startVerse: 1, endVerse: 1, reference: 'Romans 8:1' }
  assert.equal(detector.push('god is faith will and his verse four over so', current), null)
  assert.equal(detector.push('now go back to verse four', current)?.reference, 'Romans 8:4')
  assert.equal(detector.push('let us read verse six', current)?.reference, 'Romans 8:6')
})

test('normalizes common speech-engine number substitutions before triggering scripture', () => {
  assert.equal(new TranscriptDetector().push('John chapter tree verse sixteen')?.reference, 'John 3:16')
  assert.equal(new TranscriptDetector().push('John tree sixteen')?.reference, 'John 3:16')
  assert.equal(new TranscriptDetector().push('Romans chapter ate verse twenty ate')?.reference, 'Romans 8:28')
  assert.equal(new TranscriptDetector().push('First Corinthians chapter thirteen versus four to seven')?.reference, '1 Corinthians 13:4–7')
  assert.equal(new TranscriptDetector().push('Matthew chapter eighteen verse number nineteen')?.reference, 'Matthew 18:19')
})
