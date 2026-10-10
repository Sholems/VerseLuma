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
  vocabularies.delete(id)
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
      if (text) {
        const words = ` ${normalizeWords(text)} `
        index.push({ book, chapter: chapter + 1, verse: verse + 1, text, words, tokens: words.trim().split(' ') })
      }
    }))
  }
  searchIndexes.set(translationId, index)
  return index
}

// How many letters differ between two words: added, removed, changed, or two neighbours swapped ("jhon" → "john").
export function editDistance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) rows[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
    }
  }
  return rows[a.length][b.length]
}

// Verses people quote most, ranked a little higher when a search matches many verses equally well.
const FAMOUS = new Set([
  'Genesis 1:1', 'Joshua 1:9', 'Psalms 23:1', 'Psalms 23:4', 'Psalms 46:1', 'Psalms 46:10', 'Psalms 91:1', 'Psalms 118:24',
  'Psalms 119:105', 'Psalms 121:1', 'Psalms 121:2', 'Psalms 127:1', 'Psalms 133:1', 'Proverbs 3:5', 'Proverbs 3:6',
  'Proverbs 18:21', 'Proverbs 22:6', 'Isaiah 40:31', 'Isaiah 41:10', 'Isaiah 53:5', 'Isaiah 54:17', 'Isaiah 60:1',
  'Jeremiah 29:11', 'Jeremiah 33:3', 'Lamentations 3:22', 'Lamentations 3:23', 'Malachi 3:10', 'Matthew 5:14',
  'Matthew 6:33', 'Matthew 7:7', 'Matthew 11:28', 'Matthew 28:19', 'Matthew 28:20', 'Mark 11:24', 'Mark 16:15',
  'Luke 1:37', 'Luke 6:38', 'John 1:1', 'John 1:12', 'John 3:16', 'John 8:32', 'John 10:10', 'John 11:25', 'John 14:6',
  'John 14:27', 'John 15:5', 'Acts 1:8', 'Acts 2:38', 'Romans 3:23', 'Romans 6:23', 'Romans 8:1', 'Romans 8:28',
  'Romans 8:31', 'Romans 10:9', 'Romans 12:1', 'Romans 12:2', '1 Corinthians 13:4', '1 Corinthians 13:13',
  '2 Corinthians 5:17', '2 Corinthians 12:9', 'Galatians 2:20', 'Galatians 5:22', 'Ephesians 2:8', 'Ephesians 3:20',
  'Ephesians 6:11', 'Philippians 4:6', 'Philippians 4:7', 'Philippians 4:13', 'Philippians 4:19', '2 Timothy 1:7',
  '2 Timothy 3:16', 'Hebrews 11:1', 'Hebrews 11:6', 'Hebrews 13:8', 'James 1:5', 'James 4:7', '1 Peter 5:7',
  '1 John 1:9', '1 John 4:4', '1 John 4:8', '3 John 1:2', 'Revelation 3:20', 'Revelation 12:11', 'Revelation 21:4'
])

// The distinct words of a translation, for finding near spellings of a word typed in a hurry.
const vocabularies = new Map()
function vocabulary(translationId) {
  if (!vocabularies.has(translationId)) {
    const words = new Set()
    for (const entry of searchIndex(translationId)) for (const word of entry.tokens) words.add(word)
    vocabularies.set(translationId, [...words])
  }
  return vocabularies.get(translationId)
}

const vocabularyLookups = new Map()
function vocabularyLookup(translationId) {
  if (!vocabularyLookups.has(translationId)) {
    const words = vocabulary(translationId)
    const exact = new Set(words)
    const prefixes = new Set()
    const prefixWords = new Map()
    for (const word of words) {
      for (let length = 2; length <= word.length; length++) {
        const prefix = word.slice(0, length)
        prefixes.add(prefix)
        if (!prefixWords.has(prefix)) prefixWords.set(prefix, [])
        prefixWords.get(prefix).push(word)
      }
    }
    vocabularyLookups.set(translationId, { words, exact, prefixes, prefixWords })
  }
  return vocabularyLookups.get(translationId)
}

const nearSpellingCache = new Map()
const wordIndexes = new Map()

function wordPositionIndex(translationId) {
  if (!wordIndexes.has(translationId)) {
    const tokenPositions = new Map()
    searchIndex(translationId).forEach((entry, entryIndex) => {
      const seenInVerse = new Set()
      entry.tokens.forEach((token, position) => {
        if (seenInVerse.has(token)) return
        seenInVerse.add(token)
        if (!tokenPositions.has(token)) tokenPositions.set(token, [])
        tokenPositions.get(token).push([entryIndex, position])
      })
    })
    wordIndexes.set(translationId, { tokenPositions })
  }
  return wordIndexes.get(translationId)
}

// Real words close to a misspelt one ("rightousness" → "righteousness"): one letter out for short words, two for long.
function nearSpellings(word, translationId) {
  if (word.length < 4) return []
  const cacheKey = `${translationId}:${word}`
  if (nearSpellingCache.has(cacheKey)) return nearSpellingCache.get(cacheKey)
  const allowed = word.length >= 7 ? 2 : 1
  const near = vocabulary(translationId).filter(candidate => Math.abs(candidate.length - word.length) <= allowed
    && candidate[0] === word[0] && candidate !== word && editDistance(word, candidate) <= allowed)
  nearSpellingCache.set(cacheKey, near)
  return near
}

function matchingEntries(word, near, vocabularyWords, wordIndex) {
  const matches = new Map()
  const add = (postings, weight) => {
    for (const [entryIndex, index] of postings || []) {
      const current = matches.get(entryIndex)
      if (!current || weight > current.weight || (weight === current.weight && index < current.index)) matches.set(entryIndex, { index, weight })
    }
  }
  for (const token of vocabularyWords.prefixWords.get(word) || []) add(wordIndex.tokenPositions.get(token), 1)
  for (const token of near) add(wordIndex.tokenPositions.get(token), 0.8)
  return matches
}

// Finds verses containing the words typed (matching the start of words, or a near spelling), best matches first.
// When no verse holds every word, as when a preacher paraphrases, the verses holding the most of them are offered,
// with loose set to true.
export function searchVerses(query, translationId = DEFAULT_TRANSLATION, { limit = 30 } = {}) {
  const phrase = normalizeWords(query)
  const words = phrase.split(' ').filter(word => word.length > 1)
  if (!words.length) return { total: 0, words, results: [], loose: false }
  const index = searchIndex(translationId)
  const vocabularyWords = vocabularyLookup(translationId)
  const wordIndex = wordPositionIndex(translationId)
  // Only words that are not already real words (or the start of one) are looked up as misspellings.
  const nearFor = words.map(word => vocabularyWords.exact.has(word) || vocabularyWords.prefixes.has(word) ? [] : nearSpellings(word, translationId))
  const needed = words.length <= 2 ? words.length : Math.max(2, Math.ceil(words.length * 0.6))
  const candidateMatches = new Map()
  words.forEach((word, wordIndexNumber) => {
    for (const [entryIndex, match] of matchingEntries(word, nearFor[wordIndexNumber], vocabularyWords, wordIndex)) {
      if (!candidateMatches.has(entryIndex)) candidateMatches.set(entryIndex, [])
      candidateMatches.get(entryIndex).push(match)
    }
  })
  const matches = []
  for (const [entryIndex, found] of candidateMatches) {
    if (found.length < needed) continue
    const positions = found.map(match => match.index)
    const entry = index[entryIndex]
    const tokens = entry.tokens
    const spread = Math.max(...positions) - Math.min(...positions)
    const reference = `${entry.book} ${entry.chapter}:${entry.verse}`
    const score = found.reduce((sum, match) => sum + match.weight, 0) * 10
      + (entry.words.includes(` ${phrase} `) ? 8 : entry.words.includes(` ${phrase}`) ? 6 : 0)
      + Math.max(0, 4 - spread / Math.max(1, found.length))
      + (FAMOUS.has(reference) ? 3 : 0)
      - tokens.length / 100
    matches.push({ entry, score, complete: found.length === words.length })
  }
  const complete = matches.filter(match => match.complete)
  const chosen = complete.length ? complete : matches
  chosen.sort((a, b) => b.score - a.score)
  return {
    total: chosen.length,
    words,
    loose: !complete.length && chosen.length > 0,
    results: chosen.slice(0, limit).map(({ entry, score, complete }) => ({
      book: entry.book,
      chapter: entry.chapter,
      verse: entry.verse,
      text: entry.text,
      score: Math.round(score * 10) / 10,
      complete,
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
