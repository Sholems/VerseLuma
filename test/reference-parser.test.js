import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReference, parseRelativeVerse } from '../src/reference-parser.js'
import { getPassage } from '../src/bible.js'

test('parses a standard written reference', () => {
  assert.deepEqual(parseReference('John 3:16'), { book: 'John', chapter: 3, startVerse: 16, endVerse: 16, reference: 'John 3:16' })
})

test('parses spoken numbered books and a verse range', () => {
  assert.deepEqual(parseReference('First Corinthians chapter thirteen verse four to seven'), { book: '1 Corinthians', chapter: 13, startVerse: 4, endVerse: 7, reference: '1 Corinthians 13:4–7' })
})

test('parses cardinal words before numbered Bible books in speech', () => {
  assert.equal(parseReference('One John chapter four verse four')?.reference, '1 John 4:4')
  assert.equal(parseReference('Two Kings chapter five verse one')?.reference, '2 Kings 5:1')
  assert.equal(parseReference('Three John verse two')?.reference, '3 John 1:2')
  assert.equal(parseReference('One Corinthians thirteen four')?.reference, '1 Corinthians 13:4')
})

test('parses psalm wording', () => {
  assert.deepEqual(parseReference('Turn with me to Psalm twenty three verse one'), { book: 'Psalms', chapter: 23, startVerse: 1, endVerse: 1, reference: 'Psalms 23:1' })
})

test('parses a chapter without a verse', () => {
  assert.deepEqual(parseReference('Romans chapter eight'), { book: 'Romans', chapter: 8, startVerse: 1, endVerse: null, reference: 'Romans 8' })
})

test('parses relative verse instruction', () => {
  const current = { book: 'Romans', chapter: 8, startVerse: 31, endVerse: 31, reference: 'Romans 8:31' }
  assert.deepEqual(parseRelativeVerse('Go back to verse thirty three', current), { book: 'Romans', chapter: 8, startVerse: 33, endVerse: 33, reference: 'Romans 8:33' })
})

test('retrieves the correct KJV passage from the bundled Bible', () => {
  const parsed = parseReference('John 3:16')
  const passage = getPassage(parsed)
  assert.equal(passage.length, 1)
  assert.match(passage[0].text, /For God so loved the world/)
})

const spokenCases = [
  ['John chapter three verse sixteen', 'John 3:16'],
  ['John three sixteen', 'John 3:16'],
  ['John 3 16', 'John 3:16'],
  ['John 3.16', 'John 3:16'],
  ['1st Corinthians 13:4', '1 Corinthians 13:4'],
  ['2nd Timothy 3:16-17', '2 Timothy 3:16–17'],
  ['Romans 8:31–37', 'Romans 8:31–37'],
  ['Romans chapter eight verses twenty eight to thirty', 'Romans 8:28–30'],
  ['Genesis one twenty six', 'Genesis 1:26'],
  ['Psalm one hundred and nineteen verse one hundred and five', 'Psalms 119:105'],
  ['Psalm 23', 'Psalms 23'],
  ['Luke chapter fourteen verse seventeen', 'Luke 14:17'],
  ['Matthew eighteen nineteen', 'Matthew 18:19'],
  ['Hebrews eleven from verse six', 'Hebrews 11:6'],
  ['Twenty-third Psalm, Psalm twenty-three verse four', 'Psalms 23:4'],
  ['Song of Solomon 2:4', 'Song of Solomon 2:4'],
  ['Jude verse three', 'Jude 1:3'],
  ['Jude 24', 'Jude 1:24'],
  ['First John one nine', '1 John 1:9'],
  ['Philippians 4:13', 'Philippians 4:13']
]

for (const [spoken, expected] of spokenCases) {
  test(`parses "${spoken}"`, () => {
    assert.equal(parseReference(spoken)?.reference, expected)
  })
}

test('rejects chapters beyond the end of a book', () => {
  assert.equal(parseReference('John 22:1'), null)
  assert.equal(parseReference('Jude 2:1'), null)
})

test('ignores book names that are not followed by a reference', () => {
  assert.equal(parseReference('as John said to the disciples'), null)
  assert.equal(parseReference('as John said, turn to Romans 8:28')?.reference, 'Romans 8:28')
})

test('prefers the most recently spoken reference', () => {
  assert.equal(parseReference('from John 3:16 we go to Romans 5:8')?.reference, 'Romans 5:8')
})

test('parses relative verses with teen and tens numbers', () => {
  const current = { book: 'Romans', chapter: 8, startVerse: 1, endVerse: 1, reference: 'Romans 8:1' }
  assert.equal(parseRelativeVerse('look at verse sixteen', current)?.reference, 'Romans 8:16')
  assert.equal(parseRelativeVerse('verses thirty one to thirty seven', current)?.reference, 'Romans 8:31–37')
})

test('retrieves Song of Solomon from the bundled Bible', () => {
  const passage = getPassage(parseReference('Song of Solomon 2:4'))
  assert.equal(passage.length, 1)
  assert.match(passage[0].text, /banqueting house/)
})

test('reads "two" between verse numbers as a range when speech engines mishear "to"', () => {
  assert.equal(parseReference('first corinthians chapter thirteen verses four two seven')?.reference, '1 Corinthians 13:4–7')
  assert.equal(parseReference('first corinthians chapter thirteen verses four seven')?.reference, '1 Corinthians 13:4–7')
  assert.equal(parseReference('john chapter three verse sixteen seventeen')?.reference, 'John 3:16')
  assert.equal(parseReference('romans eight verse twenty eight two thirty')?.reference, 'Romans 8:28–30')
  assert.equal(parseReference('john one two')?.reference, 'John 1:2')
  assert.equal(parseReference('psalm twenty two')?.reference, 'Psalms 22')
})

test('parses compact book chapter verse tokens from speech transcripts', () => {
  assert.equal(parseReference('John316')?.reference, 'John 3:16')
  assert.equal(parseReference('Romans828')?.reference, 'Romans 8:28')
  assert.equal(parseReference('Psalm119105')?.reference, 'Psalms 119:105')
  assert.equal(parseReference('John 316')?.reference, 'John 3:16')
  assert.equal(parseReference('Romans 828')?.reference, 'Romans 8:28')
  assert.equal(parseReference('Psalm 119105')?.reference, 'Psalms 119:105')
})
