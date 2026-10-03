// Suggestions for the scripture search box: books as you type ("jo" → Joshua, Job, Joel, John, Jonah, 1 John…),
// then chapters and verses with a preview of the text, and finally a search of the Bible's words.
import { BOOK_DATA, parseReference } from './reference-parser.js'
import { chapterCount, editDistance, formatReference, getChapter, listTranslations, isTranslationLoaded, searchVerses, translationInfo, verseCount } from './bible.js'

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
  pe: 'Peter', pet: 'Peter', jud: 'Jude', rv: 'Revelation', rev: 'Revelation', songs: 'Song of Solomon', canticles: 'Song of Solomon'
}
const ORDINALS = { first: '1', second: '2', third: '3', '1st': '1', '2nd': '2', '3rd': '3', i: '1', ii: '2', iii: '3' }
const BOOKS = BOOK_DATA.map(([name, chapters], order) => ({ name, chapters, order, key: name.toLowerCase().replace(/\s+/g, '') }))

function normalizeBookInput(text) {
  const words = text.toLowerCase().replace(/\./g, ' ').trim().split(/\s+/)
  if (words.length > 1 && ORDINALS[words[0]]) words[0] = ORDINALS[words[0]]
  return words.join('')
}

// Misspelt book names ("genisis", "mathew", "ezekial", "colosians"): one letter out for short names, two for long
// ones. A book typed without its number ("thesalonians") offers every numbered book of that name.
function closeBooks(key) {
  const digit = /^[1-3]/.test(key) ? key[0] : ''
  const rest = digit ? key.slice(1) : key
  if (rest.length < 4) return []
  const allowed = rest.length >= 7 ? 2 : 1
  return BOOKS.map(book => {
    const bookDigit = /^[1-3]/.test(book.key) ? book.key[0] : ''
    if (digit && bookDigit !== digit) return null
    const distance = editDistance(rest, bookDigit ? book.key.slice(1) : book.key)
    return distance <= allowed ? { book, distance } : null
  }).filter(Boolean).sort((a, b) => a.distance - b.distance || a.book.order - b.book.order).map(entry => entry.book)
}

// Books whose names start with what was typed, in Bible order; numbered books follow plain ones ("jo" → John before 1 John).
// fuzzy: also accept misspelt names (used when a chapter number follows, so ordinary words are not taken for books).
export function matchBooks(text, { fuzzy = false } = {}) {
  const key = normalizeBookInput(text)
  if (!key) return []
  const digit = /^[1-3]/.test(key) ? key[0] : ''
  const rest = digit ? key.slice(1) : key
  const expanded = ABBREVIATIONS[rest]?.toLowerCase().replace(/\s+/g, '')
  const exact = BOOKS.filter(book => book.key === key || (expanded && book.key === `${digit}${expanded}`))
  const starts = BOOKS.filter(book => book.key.startsWith(key))
  const numbered = digit ? [] : BOOKS.filter(book => /^[1-3]/.test(book.key) && book.key.slice(1).startsWith(key))
  const seen = new Set()
  const found = [...exact, ...starts, ...numbered].filter(book => !seen.has(book.name) && seen.add(book.name))
  return found.length || !fuzzy ? found : closeBooks(key)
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

function currentChapterItems(text, currentPassage, translation) {
  if (!currentPassage?.book || !currentPassage.chapter) return []
  const match = /^(?:(?:v|vs|verse|verses)\s*)?(\d{1,3})(?:\s*(?:-|–|to)\s*(\d{1,3}))?$/i.exec(String(text || '').trim())
  if (!match) return []
  const book = BOOKS.find(entry => entry.name === currentPassage.book)
  if (!book) return []
  const start = Number(match[1])
  const end = match[2] ? Number(match[2]) : null
  const item = verseItem(book, currentPassage.chapter, start, end, translation)
  return item ? [{ ...item, group: 'Current chapter', context: currentPassage.reference }] : []
}

// "jn316" or "ps119105": numbers typed without a separator, split wherever the chapter and verse both exist.
function splitNumbers(book, digits, translation) {
  const items = []
  for (let cut = 1; cut < digits.length; cut++) {
    if (digits[cut] === '0') continue
    const chapter = Number(digits.slice(0, cut))
    const verse = Number(digits.slice(cut))
    if (chapter > (chapterCount(book.name, translation) || 0) || verse > verseCount(book.name, chapter, translation)) continue
    const item = verseItem(book, chapter, verse, null, translation)
    if (item) items.push(item)
  }
  return items
}

function numbersStartingWith(typed, max) {
  const result = []
  for (let value = 1; value <= max && result.length < 8; value++) if (String(value).startsWith(typed)) result.push(value)
  return result
}

export function suggest(input, { translation = 'kjv', limit = 8, currentPassage = null, includeTextSearch = true } = {}) {
  const text = String(input || '').trim()
  if (!text) return []
  const items = []
  items.push(...currentChapterItems(text, currentPassage, translation))
  const shape = REFERENCE_SHAPE.exec(text)
  const books = shape ? matchBooks(shape[1], { fuzzy: Boolean(shape[2]) }) : []

  if (books.length) {
    const [, , chapterText, verseText, endText] = shape
    if (!chapterText) {
      for (const book of books.slice(0, limit)) {
        const chapters = chapterCount(book.name, translation) || book.chapters
        items.push({ kind: 'book', group: 'Books', label: book.name, detail: `${chapters} chapter${chapters === 1 ? '' : 's'}`, completion: `${book.name} ` })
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
        if (chapterText.length >= 3 || !items.some(Boolean)) items.push(...splitNumbers(book, chapterText, translation))
      }
    } else {
      // Several books match ("jo 3"): offer the same chapter or verse in each of them.
      for (const book of books) {
        const item = verseText
          ? verseItem(book, Number(chapterText), Number(verseText), endText ? Number(endText) : null, translation)
          : chapterItem(book, Number(chapterText), translation)
        if (item) items.push(item)
        else if (!verseText) items.push(...splitNumbers(book, chapterText, translation))
      }
    }
  }

  // Spoken-style input such as "first corinthians thirteen four to seven".
  const spoken = parseReference(text)
  if (spoken && !items.some(item => item?.label === spoken.reference)) {
    const book = BOOKS.find(entry => entry.name === spoken.book)
    const item = spoken.endVerse === null ? chapterItem(book, spoken.chapter, translation) : verseItem(book, spoken.chapter, spoken.startVerse, spoken.endVerse, translation)
    if (item) items.unshift({ ...item, group: 'Spoken reference' })
  }

  const seen = new Set()
  const references = items.filter(item => item && !seen.has(item.label) && seen.add(item.label)).slice(0, limit)
    .map(item => ({ group: item.group || (item.kind === 'book' ? 'Books' : 'Reference'), ...item }))
  if (references.length || text.length < 3 || !includeTextSearch) return references

  let search = searchVerses(text, translation, { limit })
  let foundIn = null
  // The preacher may be quoting another version ("whosoever believeth" while NKJV is chosen): try the other Bibles
  // already open, and say which one held the words. The verse still goes up in the chosen version.
  if (!search.results.length || search.loose) {
    for (const other of listTranslations()) {
      if (other.id === translation || !isTranslationLoaded(other.id)) continue
      const found = searchVerses(text, other.id, { limit })
      if (found.results.length && !found.loose) {
        search = found
        foundIn = other.abbreviation
        break
      }
    }
  }
  const { total, words, results, loose } = search
  return results.map((result, index) => ({
    kind: 'text',
    group: loose ? 'Closest verse matches' : 'Quote and word matches',
    label: result.parsed.reference,
    detail: preview(result.text, 140),
    words,
    total: index === 0 ? total : undefined,
    loose,
    foundIn,
    parsed: result.parsed
  }))
}

// Every Bible reference written in a block of text, such as a preacher's sermon notes: "John 10:11-18",
// "Ps 23", "1 Cor. 13:4–7", "Isaiah 53 verse 5". Short abbreviations only count when a verse is given, so ordinary
// words ("it is 5 minutes") are not mistaken for books.
const WRITTEN_REFERENCE = /(?<![A-Za-z0-9])([1-3]\s*|(?:I{1,3}|[1-3](?:st|nd|rd)|[Ff]irst|[Ss]econd|[Tt]hird)\s+)?(Song\s+of\s+(?:Solomon|Songs)|[A-Za-z]{2,}\.?)\s*(\d{1,3})(?:\s*[:.]\s*(\d{1,3})|\s*,?\s+(?:verses?|vv?\.?)\s*(\d{1,3}))?(?:\s*[-–—]\s*(\d{1,3}))?/g

function writtenBook(prefix, word, hasVerse) {
  const name = word.replace(/\.$/, '')
  if (/^song\s+of\s+songs$/i.test(name)) return BOOKS.find(book => book.name === 'Song of Solomon')
  const typed = `${prefix ? `${ORDINALS[prefix.trim().toLowerCase()] || prefix.trim()} ` : ''}${name}`
  const key = normalizeBookInput(typed)
  const matches = matchBooks(typed)
  const digit = /^[1-3]/.test(key) ? key[0] : ''
  const expanded = ABBREVIATIONS[digit ? key.slice(1) : key]?.toLowerCase().replace(/\s+/g, '')
  const exact = matches.find(book => book.key === key || book.key === `${key}s` || (expanded && book.key === `${digit}${expanded}`))
  if (exact) return name.length >= 3 || hasVerse ? exact : null
  // A clear start of one book's name, such as "Rom" or "Matt".
  return name.length >= 3 && matches.length === 1 && matches[0].key.startsWith(key) ? matches[0] : null
}

export function findWrittenReferences(text, { translation = 'kjv', limit = 100 } = {}) {
  const found = []
  const seen = new Set()
  const source = String(text || '')
  const pattern = new RegExp(WRITTEN_REFERENCE.source, 'g')
  let match
  while ((match = pattern.exec(source))) {
    const [, prefix, word, chapterText, verseText, spokenVerse, endText] = match
    const start = verseText || spokenVerse
    const book = writtenBook(prefix, word, Boolean(start))
    if (!book) {
      // "and 2 Cor 5:17": the number after an ordinary word may begin the next reference.
      pattern.lastIndex = match.index + (prefix?.length || 0) + word.length
      continue
    }
    const chapter = Number(chapterText)
    const item = start
      ? verseItem(book, chapter, Number(start), endText ? Number(endText) : null, translation)
      : chapterItem(book, chapter, translation)
    if (!item || seen.has(item.label)) continue
    seen.add(item.label)
    found.push(item)
    if (found.length >= limit) break
  }
  return found
}
