import test from 'node:test'
import assert from 'node:assert/strict'
import { BOOK_DATA } from '../src/reference-parser.js'
import { getPassage, repairAppendedKjv } from '../src/bible.js'

test('every book and chapter count in the parser matches the bundled KJV', () => {
  for (const [book, chapters] of BOOK_DATA) {
    assert.ok(getPassage({ book, chapter: chapters, startVerse: 1, endVerse: null }).length > 0, `${book} ${chapters} missing`)
    assert.equal(getPassage({ book, chapter: chapters + 1, startVerse: 1, endVerse: null }).length, 0, `${book} has more than ${chapters} chapters`)
  }
})

test('returns a whole chapter when no verse is given', () => {
  assert.equal(getPassage({ book: 'Psalms', chapter: 23, startVerse: 1, endVerse: null }).length, 6)
})

test('repairs a verse misheard as thirty when the chapter has no verse thirty', async () => {
  const { findPassage } = await import('../src/bible.js')
  const { parsed, passage } = findPassage({ book: 'Philippians', chapter: 4, startVerse: 30, endVerse: 30, reference: 'Philippians 4:30' })
  assert.equal(parsed.reference, 'Philippians 4:13')
  assert.match(passage[0].text, /I can do all things/)
})

test('keeps a real verse thirty unchanged', async () => {
  const { findPassage } = await import('../src/bible.js')
  const { parsed, passage } = findPassage({ book: 'Genesis', chapter: 1, startVerse: 30, endVerse: 30, reference: 'Genesis 1:30' })
  assert.equal(parsed.reference, 'Genesis 1:30')
  assert.equal(passage.length, 1)
})

test('does not invent a passage when the repaired verse is also missing', async () => {
  const { findPassage } = await import('../src/bible.js')
  assert.equal(findPassage({ book: 'Psalms', chapter: 117, startVerse: 30, endVerse: 30, reference: 'Psalms 117:30' }).passage.length, 0)
})

test('repairs an imported version that has KJV fallback text appended throughout', () => {
  const canonical = { Genesis: [[
    'In the beginning God created the heaven and the earth.',
    'And the earth was without form, and void; and darkness was upon the face of the deep.'
  ]] }
  const imported = { Genesis: [[
    'In the beginning God created the heavens and the earth. In the beginning God created the heaven and the earth.',
    'Now the earth was formless and empty. And the earth was without form and void; darkness was upon the face of the deep.'
  ]] }
  const repaired = repairAppendedKjv(imported, canonical, { minimumMatches: 2, minimumRatio: 0.5 })

  assert.equal(repaired.repairedCount, 2)
  assert.equal(repaired.books.Genesis[0][0], 'In the beginning God created the heavens and the earth.')
  assert.equal(repaired.books.Genesis[0][1], 'Now the earth was formless and empty.')
})

test('does not alter an imported version for an isolated phrase that resembles KJV', () => {
  const canonical = { John: [[null, 'Jesus wept.']] }
  const imported = { John: [[null, 'Then Jesus wept.']] }
  const repaired = repairAppendedKjv(imported, canonical, { minimumMatches: 2, minimumRatio: 0.5 })

  assert.equal(repaired.repairedCount, 0)
  assert.equal(repaired.books, imported)
})
