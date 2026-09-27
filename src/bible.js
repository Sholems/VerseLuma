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
  loaded.set(id, data.books)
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
