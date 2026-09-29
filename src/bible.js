import kjvVerses from 'kjv/json/verses-1769.json' with { type: 'json' }
import { BOOK_DATA } from './reference-parser.js'

// Every translation is held as { books: { Genesis: [[verse 1 text, verse 2 text, …], …chapters] } }.
export const DEFAULT_TRANSLATION = 'kjv'
export const BUNDLED_TRANSLATIONS = [
  { id: 'kjv', abbreviation: 'KJV', name: 'King James Version', license: 'Public domain', bundled: true },
  { id: 'web', abbreviation: 'WEB', name: 'World English Bible', license: 'Public domain', bundled: true },
  { id: 'asv', abbreviation: 'ASV', name: 'American Standard Version (1901)', license: 'Public domain', bundled: true }
]
const BUNDLED_LOADERS = {
  web: () => import('./bibles/web.js'),
  asv: () => import('./bibles/asv.js')
}
const KJV_BOOK_NAMES = { "Solomon's Song": 'Song of Solomon' }

const infos = new Map(BUNDLED_TRANSLATIONS.map(info => [info.id, info]))
const loaded = new Map()
const searchIndexes = new Map()
let importedLoader = null

function cleanKjvText(text) {
  return text.replace(/^#\s*/, '').replace(/\[([^\]]+)\]/g, '$1').trim()
}

function kjvBooks() {
  const books = {}
  for (const [key, text] of Object.entries(kjvVerses)) {
    const separator = key.lastIndexOf(' ')
    const dataBook = key.slice(0, separator)
    const [chapter, verse] = key.slice(separator + 1).split(':').map(Number)
    const book = KJV_BOOK_NAMES[dataBook] || dataBook
    const chapters = books[book] || (books[book] = [])
    const verses = chapters[chapter - 1] || (chapters[chapter - 1] = [])
    verses[verse - 1] = cleanKjvText(text)
  }
  return books
}

function booksFor(translationId = DEFAULT_TRANSLATION) {
  if (!loaded.has(DEFAULT_TRANSLATION)) loaded.set(DEFAULT_TRANSLATION, kjvBooks())
  return loaded.get(translationId) || null
}

// Imported Bibles are listed and loaded by the desktop app.
export function registerImportedTranslations(list, loader) {
  for (const [id, info] of infos) if (!info.bundled) infos.delete(id)
  for (const info of list) infos.set(info.id, { ...info, bundled: false })
  importedLoader = loader
}

export function listTranslations() {
  return [...infos.values()]
}

export function translationInfo(id) {
  return infos.get(id) || infos.get(DEFAULT_TRANSLATION)
}

export function isTranslationLoaded(id) {
  return id === DEFAULT_TRANSLATION || loaded.has(id)
}

export async function loadTranslation(id) {
  if (isTranslationLoaded(id)) return translationInfo(id)
  const info = infos.get(id)
  if (!info) throw new Error('That Bible version is not installed.')
  const data = info.bundled ? (await BUNDLED_LOADERS[id]()).default : await importedLoader?.(id)
  if (!data?.books) throw new Error(`${info.abbreviation} could not be loaded.`)
  // Imported copies made from damaged EasyWorship modules can carry the KJV glued to every verse; take it off.
  loaded.set(id, info.bundled ? data.books : repairAppendedKjv(data.books, booksFor(DEFAULT_TRANSLATION)).books)
  return info
}

export function forgetTranslation(id) {
  if (id === DEFAULT_TRANSLATION) return
  loaded.delete(id)
  searchIndexes.delete(id)
}

export function chapterCount(book, translationId = DEFAULT_TRANSLATION) {
  const chapters = booksFor(translationId)?.[book]
  return chapters ? chapters.length : 0
}

export function getChapter(book, chapter, translationId = DEFAULT_TRANSLATION) {
  const verses = booksFor(translationId)?.[book]?.[chapter - 1]
  if (!verses) return []
  const result = []
  verses.forEach((text, index) => { if (text) result.push({ number: index + 1, text }) })
  return result
}

export function verseCount(book, chapter, translationId = DEFAULT_TRANSLATION) {
  return getChapter(book, chapter, translationId).at(-1)?.number || 0
}

export function getPassage(parsed, translationId = DEFAULT_TRANSLATION) {
  if (!parsed) return []
  const chapterVerses = getChapter(parsed.book, parsed.chapter, translationId)
  if (!chapterVerses.length) return []
  const start = parsed.startVerse || 1
  const end = parsed.endVerse || chapterVerses.at(-1).number
  return chapterVerses.filter(verse => verse.number >= start && verse.number <= end)
}

// Speech engines often hear "thirteen" as "thirty". When a tens verse does not exist, try the matching teen.
function teenFor(verse) {
  return verse >= 30 && verse <= 90 && verse % 10 === 0 ? verse / 10 + 10 : null
}

export function formatReference(book, chapter, startVerse, endVerse) {
  if (endVerse === null || endVerse === undefined) return `${book} ${chapter}`
  return `${book} ${chapter}:${startVerse}${endVerse !== startVerse ? `–${endVerse}` : ''}`
}

function withVerses(parsed, startVerse, endVerse) {
  return { ...parsed, startVerse, endVerse, reference: formatReference(parsed.book, parsed.chapter, startVerse, endVerse) }
}

export function findPassage(parsed, translationId = DEFAULT_TRANSLATION) {
  const passage = getPassage(parsed, translationId)
  if (passage.length || !parsed || parsed.endVerse === null) return { parsed, passage }

  const start = teenFor(parsed.startVerse) ?? parsed.startVerse
  const end = parsed.endVerse === parsed.startVerse ? start : (teenFor(parsed.endVerse) ?? parsed.endVerse)
  if ((start === parsed.startVerse && end === parsed.endVerse) || end < start) return { parsed, passage }
  const repaired = withVerses(parsed, start, end)
  return { parsed: repaired, passage: getPassage(repaired, translationId) }
}

export function formatPassage(items) {
  return items.map(item => ({ ...item, display: `${item.number} ${item.text}` }))
}

// ——— Searching by words ———

export function normalizeWords(text) {
  return String(text).toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

function searchIndex(translationId) {
  if (searchIndexes.has(translationId)) return searchIndexes.get(translationId)
  const books = booksFor(translationId)
  if (!books) return []
  const index = []
  for (const [book] of BOOK_DATA) {
    books[book]?.forEach((verses, chapter) => verses?.forEach((text, verse) => {
      if (text) index.push({ book, chapter: chapter + 1, verse: verse + 1, text, words: ` ${normalizeWords(text)} ` })
    }))
  }
  searchIndexes.set(translationId, index)
  return index
}

// Finds verses containing every word typed (matching the start of words), best matches first.
export function searchVerses(query, translationId = DEFAULT_TRANSLATION, { limit = 30 } = {}) {
  const phrase = normalizeWords(query)
  const words = phrase.split(' ').filter(word => word.length > 1)
  if (!words.length) return { total: 0, results: [] }
  const matches = []
  for (const entry of searchIndex(translationId)) {
    if (!words.every(word => entry.words.includes(` ${word}`))) continue
    const score = entry.words.includes(` ${phrase} `) ? 3 : entry.words.includes(` ${phrase}`) ? 2 : 1
    matches.push({ entry, score })
  }
  matches.sort((a, b) => b.score - a.score)
  return {
    total: matches.length,
    words,
    results: matches.slice(0, limit).map(({ entry }) => ({
      book: entry.book,
      chapter: entry.chapter,
      verse: entry.verse,
      text: entry.text,
      parsed: withVerses({ book: entry.book, chapter: entry.chapter }, entry.verse, entry.verse)
    }))
  }
}

// Verses just outside a passage, for reading on past its end (or back before its start).
export function neighbouringVerses(parsed, direction, count = 1, translationId = DEFAULT_TRANSLATION) {
  const chapter = getChapter(parsed.book, parsed.chapter, translationId)
  const start = parsed.startVerse || 1
  const end = parsed.endVerse || chapter.at(-1)?.number || 0
  return direction > 0
    ? chapter.filter(verse => verse.number > end).slice(0, count)
    : chapter.filter(verse => verse.number < start).slice(-count)
}

const wordsOf = text => String(text || '').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(Boolean)

// How alike two word lists are: their longest common run of words, against the longer list (1 means identical).
function likeness(a, b) {
  if (!a.length || !b.length) return 0
  let previous = new Array(b.length + 1).fill(0)
  for (const word of a) {
    const current = [0]
    for (let index = 0; index < b.length; index++) current.push(word === b[index] ? previous[index] + 1 : Math.max(previous[index + 1], current[index]))
    previous = current
  }
  return previous[b.length] / Math.max(a.length, b.length)
}

// The verse without a KJV copy of itself stuck on the end, or null if there is none.
function withoutAppendedKjv(text, kjv) {
  if (String(text).length <= String(kjv).length) return null
  // A quick look first: an appended copy ends with the KJV verse's last three words.
  const ending = value => wordsOf(String(value).slice(-60)).slice(-3).join(' ')
  const kjvEnding = ending(kjv)
  if (!kjvEnding || ending(text) !== kjvEnding) return null
  const kjvWords = wordsOf(kjv)
  if (kjvWords.length < 3 || String(text).length <= String(kjv).length) return null
  for (const match of String(text).matchAll(/[.!?;:”’"]\s+/g)) {
    const head = text.slice(0, match.index + match[0].length).trim()
    const tail = text.slice(match.index + match[0].length)
    if (head && likeness(wordsOf(tail), kjvWords) >= 0.85) return head
  }
  return null
}

// Removes KJV text appended to an imported version's verses, but only when it happens throughout the version
// (at least minimumMatches verses and minimumRatio of the verses checked), so a verse that merely quotes the
// KJV is never touched. Returns the same books object when nothing needs repairing.
export function repairAppendedKjv(books, canonical, { minimumMatches = 200, minimumRatio = 0.3 } = {}) {
  const repairs = []
  let checked = 0
  for (const [book, chapters] of Object.entries(books || {})) {
    chapters?.forEach((verses, chapter) => verses?.forEach((text, verse) => {
      const kjv = canonical?.[book]?.[chapter]?.[verse]
      if (!text || !kjv) return
      checked++
      const repaired = withoutAppendedKjv(text, kjv)
      if (repaired) repairs.push([book, chapter, verse, repaired])
    }))
  }
  if (repairs.length < minimumMatches || repairs.length < checked * minimumRatio) return { books, repairedCount: 0 }
  const copy = Object.fromEntries(Object.entries(books).map(([book, chapters]) => [book, chapters.map(verses => verses ? [...verses] : verses)]))
  for (const [book, chapter, verse, text] of repairs) copy[book][chapter][verse] = text
  return { books: copy, repairedCount: repairs.length }
}
