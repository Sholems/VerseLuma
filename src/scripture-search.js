// Suggestions for the scripture search box: books as you type ("jo" → Joshua, Job, Joel, John, Jonah, 1 John…),
// then chapters and verses with a preview of the text, and finally a search of the Bible's words.
import { BOOK_DATA, parseReference } from './reference-parser.js'
import { chapterCount, formatReference, getChapter, searchVerses, verseCount } from './bible.js'

const ABBREVIATIONS = {
  gn: 'Genesis', ge: 'Genesis', ex: 'Exodus', exo: 'Exodus', lv: 'Leviticus', nu: 'Numbers', dt: 'Deuteronomy', jos: 'Joshua',
  jdg: 'Judges', jg: 'Judges', rth: 'Ruth', sa: 'Samuel', ki: 'Kings', ch: 'Chronicles', ne: 'Nehemiah', est: 'Esther',
  ps: 'Psalms', psa: 'Psalms', pss: 'Psalms', pr: 'Proverbs', prv: 'Proverbs', ec: 'Ecclesiastes', eccl: 'Ecclesiastes',
  sos: 'Song of Solomon', sng: 'Song of Solomon', so: 'Song of Solomon', is: 'Isaiah', jr: 'Jeremiah', la: 'Lamentations',
  ezk: 'Ezekiel', eze: 'Ezekiel', dn: 'Daniel', ho: 'Hosea', jl: 'Joel', am: 'Amos', ob: 'Obadiah', jnh: 'Jonah', mi: 'Micah',
  na: 'Nahum', hab: 'Habakkuk', zep: 'Zephaniah', hg: 'Haggai', zec: 'Zechariah', ml: 'Malachi', mt: 'Matthew', mk: 'Mark',
  mrk: 'Mark', lk: 'Luke', jn: 'John', jhn: 'John', ac: 'Acts', rm: 'Romans', co: 'Corinthians', cor: 'Corinthians',
  ga: 'Galatians', eph: 'Ephesians', php: 'Philippians', phil: 'Philippians', cl: 'Colossians', th: 'Thessalonians',
  thess: 'Thessalonians', ti: 'Timothy', tim: 'Timothy', tt: 'Titus', phm: 'Philemon', hb: 'Hebrews', jas: 'James', jm: 'James',
  pe: 'Peter', pet: 'Peter', jud: 'Jude', rv: 'Revelation', rev: 'Revelation'
}
const ORDINALS = { first: '1', second: '2', third: '3', '1st': '1', '2nd': '2', '3rd': '3', i: '1', ii: '2', iii: '3' }
const BOOKS = BOOK_DATA.map(([name, chapters], order) => ({ name, chapters, order, key: name.toLowerCase().replace(/\s+/g, '') }))

function normalizeBookInput(text) {
  const words = text.toLowerCase().replace(/\./g, ' ').trim().split(/\s+/)
  if (words.length > 1 && ORDINALS[words[0]]) words[0] = ORDINALS[words[0]]
  return words.join('')
}

// Books whose names start with what was typed, in Bible order; numbered books follow plain ones ("jo" → John before 1 John).
export function matchBooks(text) {
  const key = normalizeBookInput(text)
  if (!key) return []
  const digit = /^[1-3]/.test(key) ? key[0] : ''
  const rest = digit ? key.slice(1) : key
  const expanded = ABBREVIATIONS[rest]?.toLowerCase().replace(/\s+/g, '')
  const exact = BOOKS.filter(book => book.key === key || (expanded && book.key === `${digit}${expanded}`))
  const starts = BOOKS.filter(book => book.key.startsWith(key))
  const numbered = digit ? [] : BOOKS.filter(book => /^[1-3]/.test(book.key) && book.key.slice(1).startsWith(key))
  const seen = new Set()
  return [...exact, ...starts, ...numbered].filter(book => !seen.has(book.name) && seen.add(book.name))
}

const REFERENCE_SHAPE = /^\s*((?:[1-3]|i{1,3}|first|second|third|1st|2nd|3rd)?\s*[a-z][a-z .]*?)\s*(?:(\d+)\s*(?:[:.\s]\s*(\d+)?)?\s*(?:[-–]\s*(\d+))?)?\s*$/i

function preview(text, length = 90) {
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text
}

function chapterItem(book, chapter, translation) {
  const verses = verseCount(book.name, chapter, translation)
  if (!verses) return null
  return {
    kind: 'chapter',
    label: `${book.name} ${chapter}`,
    detail: `Whole chapter · ${verses} verses`,
    parsed: { book: book.name, chapter, startVerse: 1, endVerse: null, reference: `${book.name} ${chapter}` }
  }
}

function verseItem(book, chapter, start, end, translation) {
  const verses = getChapter(book.name, chapter, translation).filter(verse => verse.number >= start && verse.number <= (end || start))
  if (!verses.length || (end && end < start)) return null
  const last = end ? verses.at(-1).number : start
  return {
    kind: 'verse',
    label: formatReference(book.name, chapter, start, last),
    detail: preview(verses.map(verse => verse.text).join(' ')),
    parsed: { book: book.name, chapter, startVerse: start, endVerse: last, reference: formatReference(book.name, chapter, start, last) }
  }
}

function numbersStartingWith(typed, max) {
  const result = []
  for (let value = 1; value <= max && result.length < 8; value++) if (String(value).startsWith(typed)) result.push(value)
  return result
}

export function suggest(input, { translation = 'kjv', limit = 8 } = {}) {
  const text = String(input || '').trim()
  if (!text) return []
  const items = []
  const shape = REFERENCE_SHAPE.exec(text)
  const books = shape ? matchBooks(shape[1]) : []

  if (books.length) {
    const [, , chapterText, verseText, endText] = shape
    if (!chapterText) {
      for (const book of books.slice(0, limit)) {
        const chapters = chapterCount(book.name, translation) || book.chapters
        items.push({ kind: 'book', label: book.name, detail: `${chapters} chapter${chapters === 1 ? '' : 's'}`, completion: `${book.name} ` })
      }
      return items
    }
    if (books.length === 1 || books[0].key === normalizeBookInput(shape[1])) {
      // One book: list the chapters or verses that start with the numbers typed so far.
      const [book] = books
      const chapter = Number(chapterText)
      if (verseText) {
        if (endText) items.push(verseItem(book, chapter, Number(verseText), Number(endText), translation))
        else for (const verse of numbersStartingWith(verseText, verseCount(book.name, chapter, translation))) items.push(verseItem(book, chapter, verse, null, translation))
      } else {
        for (const number of numbersStartingWith(chapterText, chapterCount(book.name, translation) || book.chapters)) items.push(chapterItem(book, number, translation))
      }
    } else {
      // Several books match ("jo 3"): offer the same chapter or verse in each of them.
      for (const book of books) {
        const item = verseText
          ? verseItem(book, Number(chapterText), Number(verseText), endText ? Number(endText) : null, translation)
          : chapterItem(book, Number(chapterText), translation)
        if (item) items.push(item)
      }
    }
  }

  // Spoken-style input such as "first corinthians thirteen four to seven".
  const spoken = parseReference(text)
  if (spoken && !items.some(item => item?.label === spoken.reference)) {
    const book = BOOKS.find(entry => entry.name === spoken.book)
    const item = spoken.endVerse === null ? chapterItem(book, spoken.chapter, translation) : verseItem(book, spoken.chapter, spoken.startVerse, spoken.endVerse, translation)
    if (item) items.unshift(item)
  }

  const references = items.filter(Boolean).slice(0, limit)
  if (references.length || text.length < 3) return references

  const { total, words, results } = searchVerses(text, translation, { limit })
  return results.map((result, index) => ({
    kind: 'text',
    label: result.parsed.reference,
    detail: preview(result.text, 140),
    words,
    total: index === 0 ? total : undefined,
    parsed: result.parsed
  }))
}
