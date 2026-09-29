// Converts Bible files in common formats into the app's own format:
//   { abbreviation, name, books: { Genesis: [[verse 1, verse 2, …], …chapters] } }
// Supported: EasyWorship (.ewb), Zefania XML, OSIS XML, USFM, verse-per-line text, CSV/TSV, JSON, e-Sword (.bblx),
// MySword (.mybible) and MyBible (.SQLite3) modules.
const fs = require('node:fs')
const path = require('node:path')

const BOOKS = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
  '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
  'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew',
  'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians',
  'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter',
  '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation'
]

// Book codes used by the common formats, all in the order above.
const CODE_LISTS = [
  // USFM / Paratext
  'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV',
  // eBible.org verse-per-line
  'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SOL ISA JER LAM EZE DAN HOS JOE AMO OBA JON MIC NAH HAB ZEP HAG ZEC MAL MAT MAR LUK JOH ACT ROM 1CO 2CO GAL EPH PHI COL 1TH 2TH 1TI 2TI TIT PHM HEB JAM 1PE 2PE 1JO 2JO 3JO JUD REV',
  // OSIS
  'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'
].map(list => list.split(' '))

// MyBible numbers its books 10, 20, 30… with gaps for the Apocrypha.
const MYBIBLE_NUMBERS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 190, 220, 230, 240, 250, 260, 290, 300, 310, 330, 340,
  350, 360, 370, 380, 390, 400, 410, 420, 430, 440, 450, 460, 470, 480, 490, 500, 510, 520, 530, 540, 550, 560, 570, 580, 590, 600, 610, 620, 630, 640,
  650, 660, 670, 680, 690, 700, 710, 720, 730]

const NAME_VARIANTS = {
  psalm: 'Psalms', songofsongs: 'Song of Solomon', canticles: 'Song of Solomon', canticleofcanticles: 'Song of Solomon', songs: 'Song of Solomon',
  revelations: 'Revelation', revelationofjohn: 'Revelation', apocalypse: 'Revelation', qoheleth: 'Ecclesiastes', actsoftheapostles: 'Acts',
  '1kingdoms': '1 Samuel', '2kingdoms': '2 Samuel', '3kingdoms': '1 Kings', '4kingdoms': '2 Kings'
}

function normalizeName(value) {
  return String(value).toLowerCase().trim()
    .replace(/^(iii|3rd|third)\b\.?\s*/, '3').replace(/^(ii|2nd|second)\b\.?\s*/, '2').replace(/^(i|1st|first)\b\.?\s*/, '1')
    .replace(/[^a-z0-9]/g, '')
}

const NAME_LOOKUP = new Map()
BOOKS.forEach((book, index) => {
  NAME_LOOKUP.set(normalizeName(book), book)
  for (const list of CODE_LISTS) NAME_LOOKUP.set(normalizeName(list[index]), book)
})
for (const [variant, book] of Object.entries(NAME_VARIANTS)) NAME_LOOKUP.set(variant, book)

function resolveBook(value) {
  if (typeof value === 'number') return BOOKS[value - 1] || null
  if (/^\d+$/.test(String(value).trim())) return BOOKS[Number(value) - 1] || null
  return NAME_LOOKUP.get(normalizeName(value)) || null
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') return String.fromCodePoint(entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1)))
    return ENTITIES[entity.toLowerCase()] ?? match
  })
}

// Characters Windows-1252 uses for bytes 0x80–0x9F, so garbled text can be turned back into its bytes.
const CP1252_BYTES = new Map([
  ['€', 0x80], ['‚', 0x82], ['ƒ', 0x83], ['„', 0x84], ['…', 0x85], ['†', 0x86], ['‡', 0x87], ['ˆ', 0x88], ['‰', 0x89], ['Š', 0x8a],
  ['‹', 0x8b], ['Œ', 0x8c], ['Ž', 0x8e], ['‘', 0x91], ['’', 0x92], ['“', 0x93], ['”', 0x94], ['•', 0x95], ['–', 0x96], ['—', 0x97],
  ['˜', 0x98], ['™', 0x99], ['š', 0x9a], ['›', 0x9b], ['œ', 0x9c], ['ž', 0x9e], ['Ÿ', 0x9f]
])
const UTF8 = new TextDecoder('utf-8', { fatal: true })
// A letter from Latin-1 (0xC2-0xDF, or 0xE2) followed by a byte shown as Latin-1 or Windows-1252 punctuation:
// the usual sign of UTF-8 text decoded as Windows-1252.
const codeRange = (from, to) => String.fromCharCode(from) + '-' + String.fromCharCode(to)
const MOJIBAKE_HINT = new RegExp('[' + codeRange(0xc2, 0xdf) + String.fromCharCode(0xe2) + '][' + codeRange(0x80, 0xbf) + codeRange(0x2000, 0x2122) + codeRange(0x152, 0x192) + ']')

// Some Bibles (often in Hausa, Yoruba or Igbo) were saved as UTF-8 read back as Windows-1252, so "ƙ" became "Æ™".
// Reversing that is kept only if the result is valid UTF-8, so genuine accented text (such as "SÃO") is left alone.
function repairMojibake(text) {
  if (!MOJIBAKE_HINT.test(text)) return text
  const bytes = []
  for (const character of text) {
    const code = character.codePointAt(0)
    if (code < 0x100) bytes.push(code)
    else if (CP1252_BYTES.has(character)) bytes.push(CP1252_BYTES.get(character))
    else return text
  }
  try {
    return UTF8.decode(Uint8Array.from(bytes))
  } catch {
    return text
  }
}

function cleanText(text) {
  return decodeEntities(repairMojibake(String(text)))
    .replace(/[¶]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

class BibleBuilder {
  constructor() {
    this.books = {}
    this.count = 0
  }

  add(bookValue, chapter, verse, text) {
    const book = resolveBook(bookValue)
    const chapterNumber = Number(chapter)
    const verseNumber = Number(verse)
    const clean = cleanText(text)
    if (!book || !(chapterNumber > 0) || !(verseNumber > 0) || !clean) return
    const chapters = this.books[book] || (this.books[book] = [])
    const verses = chapters[chapterNumber - 1] || (chapters[chapterNumber - 1] = [])
    if (!verses[verseNumber - 1]) this.count++
    verses[verseNumber - 1] = verses[verseNumber - 1] ? `${verses[verseNumber - 1]} ${clean}` : clean
  }

  result() {
    const books = {}
    for (const book of BOOKS) {
      if (!this.books[book]) continue
      books[book] = Array.from(this.books[book], chapter => Array.from(chapter || [], verse => verse ?? null))
    }
    return { books, verseCount: this.count }
  }
}

// ——— XML ———

function stripTags(xml) {
  return xml.replace(/<(note|NOTE|rf|RF)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, '')
}

function attribute(tag, name) {
  const match = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)
  return match ? match[1] : null
}

function parseZefania(xml, builder) {
  const bookPattern = /<BIBLEBOOK\b([^>]*)>([\s\S]*?)<\/BIBLEBOOK>/gi
  for (const [, bookAttributes, bookBody] of xml.matchAll(bookPattern)) {
    const book = attribute(bookAttributes, 'bnumber') || attribute(bookAttributes, 'bname')
    for (const [, chapterAttributes, chapterBody] of bookBody.matchAll(/<CHAPTER\b([^>]*)>([\s\S]*?)<\/CHAPTER>/gi)) {
      const chapter = attribute(chapterAttributes, 'cnumber')
      for (const [, verseAttributes, verseBody] of chapterBody.matchAll(/<VERS\b([^>]*)>([\s\S]*?)<\/VERS>/gi)) {
        builder.add(book, chapter, attribute(verseAttributes, 'vnumber'), stripTags(verseBody))
      }
    }
  }
  return {
    name: cleanText(stripTags(/<title>([\s\S]*?)<\/title>/i.exec(xml)?.[1] || '')),
    abbreviation: cleanText(stripTags(/<identifier>([\s\S]*?)<\/identifier>/i.exec(xml)?.[1] || ''))
  }
}

function parseOsis(xml, builder) {
  // Handles both <verse osisID="Gen.1.1">text</verse> and milestone <verse sID="Gen.1.1"/>text<verse eID="Gen.1.1"/>.
  const body = xml.replace(/<note\b[\s\S]*?<\/note>/gi, ' ')
  const markers = [...body.matchAll(/<verse\b([^>]*?)(\/?)>/gi)]
  for (let index = 0; index < markers.length; index++) {
    const marker = markers[index]
    const osisId = attribute(marker[1], 'osisID') || attribute(marker[1], 'sID')
    if (!osisId || attribute(marker[1], 'eID')) continue
    const start = marker.index + marker[0].length
    const next = markers[index + 1]
    let end = next ? next.index : body.length
    const closing = body.indexOf('</verse>', start)
    if (!marker[2] && closing !== -1 && closing < end) end = closing
    for (const id of osisId.split(/\s+/)) {
      const [book, chapter, verse] = id.split('.')
      builder.add(book, chapter, verse, stripTags(body.slice(start, end)))
      break
    }
  }
  return {
    name: cleanText(stripTags(/<title>([\s\S]*?)<\/title>/i.exec(xml)?.[1] || '')),
    abbreviation: attribute(/<osisText\b[^>]*>/i.exec(xml)?.[0] || '', 'osisIDWork') || ''
  }
}

// ——— USFM ———

function cleanUsfm(text) {
  return text
    .replace(/\\(f|fe|x|ef|ex)\s[\s\S]*?\\\1\*/g, ' ')
    .replace(/\\w\s+([^|\\]*)(\|[^\\]*)?\\w\*/g, '$1')
    .replace(/\\\+?[a-z0-9]+\*/gi, '')
    .replace(/\\\+?[a-z0-9]+\s?/gi, '')
}

function parseUsfm(text, builder) {
  let book = null
  let chapter = 0
  for (const chunk of text.split(/(?=\\(?:id|c|v)\s)/)) {
    let match
    if ((match = /^\\id\s+(\S+)/.exec(chunk))) { book = match[1]; chapter = 0 }
    else if ((match = /^\\c\s+(\d+)/.exec(chunk))) chapter = Number(match[1])
    else if ((match = /^\\v\s+(\d+)(?:-\d+)?\s*([\s\S]*)$/.exec(chunk)) && book && chapter) {
      builder.add(book, chapter, match[1], cleanUsfm(match[2].replace(/\\(s\d?|ms\d?|mr|r|d|sp)\s[^\n]*/g, ' ')))
    }
  }
  return { name: '', abbreviation: '' }
}

// ——— Plain text, CSV and JSON ———

function splitDelimited(line, delimiter) {
  if (delimiter !== ',') return line.split(delimiter)
  const fields = []
  let field = ''
  let quoted = false
  for (let index = 0; index < line.length; index++) {
    const character = line[index]
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') { field += '"'; index++ }
      else if (character === '"') quoted = false
      else field += character
    } else if (character === '"') quoted = true
    else if (character === ',') { fields.push(field); field = '' }
    else field += character
  }
  fields.push(field)
  return fields
}

function parseText(text, builder) {
  const lines = text.split(/\r?\n/)
  const sample = lines.slice(0, 50).join('\n')
  const delimiter = ['\t', '|', ','].find(candidate => sample.split('\n').filter(line => line.split(candidate).length >= 4).length > 10)
  for (const line of lines) {
    if (!line.trim()) continue
    if (delimiter) {
      const fields = splitDelimited(line, delimiter)
      if (fields.length >= 4 && /^\d+$/.test(fields[1].trim()) && /^\d+$/.test(fields[2].trim())) {
        builder.add(fields[0].trim(), fields[1], fields[2], fields.slice(3).join(delimiter === ',' ? ', ' : ' '))
        continue
      }
    }
    const match = /^(.+?)\s+(\d+):(\d+)\s+(.+)$/.exec(line.trim())
    if (match) builder.add(match[1], match[2], match[3], match[4])
  }
  return { name: '', abbreviation: '' }
}

function parseJson(data, builder) {
  if (data?.books && !Array.isArray(data.books)) {
    // The app's own format.
    for (const [book, chapters] of Object.entries(data.books)) {
      chapters.forEach((verses, chapter) => (verses || []).forEach((text, verse) => text && builder.add(book, chapter + 1, verse + 1, text)))
    }
    return { name: data.name || '', abbreviation: data.abbreviation || '' }
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.books) ? data.books : Array.isArray(data?.verses) ? data.verses : null
  if (list?.length && ('chapters' in list[0])) {
    list.forEach((entry, index) => {
      const book = entry.name || entry.book || entry.abbrev || index + 1
      entry.chapters.forEach((verses, chapter) => verses.forEach((text, verse) => builder.add(book, chapter + 1, verse + 1, typeof text === 'string' ? text : text?.text)))
    })
  } else if (list?.length && ('verse' in list[0])) {
    for (const entry of list) builder.add(entry.book_name || entry.book, entry.chapter, entry.verse, entry.text)
  } else if (data && typeof data === 'object') {
    for (const [book, chapters] of Object.entries(data)) {
      if (!chapters || typeof chapters !== 'object') continue
      for (const [chapter, verses] of Object.entries(chapters)) {
        if (verses && typeof verses === 'object') for (const [verse, text] of Object.entries(verses)) builder.add(book, chapter, verse, text)
      }
    }
  }
  return { name: data?.name || data?.metadata?.name || '', abbreviation: data?.abbreviation || data?.metadata?.shortname || '' }
}

// ——— SQLite modules (e-Sword, MySword, MyBible) ———

function cleanRtf(text) {
  return String(text)
    .replace(/\{\\\*[^{}]*\}/g, ' ')
    .replace(/\\'([0-9a-f]{2})/gi, (_match, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_match, code) => String.fromCharCode(Number(code) < 0 ? Number(code) + 65536 : Number(code)))
    .replace(/\\[a-z]+-?\d* ?/gi, ' ')
    .replace(/[{}]/g, '')
}

function cleanGbf(text) {
  return String(text)
    .replace(/<(RF|RX)>[\s\S]*?<(Rf|Rx)>/g, ' ')
    .replace(/<W[GH]\d+[a-z]*>/g, '')
    .replace(/<[^>]*>/g, '')
}

// EasyWorship 7 (.ewb): each book's text is one zlib-compressed stream, and books.verse_info holds an 8-byte
// record per verse: a 32-bit value with the verse's length (low 10 bits) and position (the rest), counted in
// characters after the stream's one-character header, then a 32-bit key with the book, chapter and verse.
// Each verse's text starts with one separator character.
function parseEasyWorship(database, builder) {
  const zlib = require('node:zlib')
  const texts = new Map(database.prepare('SELECT rowid, stream FROM streams').all()
    .map(row => [row.rowid, zlib.inflateSync(Buffer.from(row.stream)).toString('utf8')]))
  for (const book of database.prepare('SELECT rowid, verse_info FROM books ORDER BY rowid').all()) {
    const text = texts.get(book.rowid)
    if (!text || !book.verse_info) continue
    const info = Buffer.from(book.verse_info)
    // Some modules list every verse twice: their own text, then a KJV fallback. The first one is the version's own.
    const seen = new Set()
    for (let index = 0; index + 8 <= info.length; index += 8) {
      const position = info.readUInt32LE(index)
      const key = info.readUInt32LE(index + 4)
      if (seen.has(key)) continue
      seen.add(key)
      const start = 1 + (position >>> 10)
      const verse = text.slice(start, start + (position & 0x3ff)).slice(1)
      // Some versions glue a verse number to the text after a psalm title ("A psalm of David. 1The LORD…").
      builder.add((key >>> 18) & 0x7f, (key >>> 10) & 0xff, (key >>> 2) & 0xff, verse.replace(/([.!?”"’]\s)\d{1,3}(?=[A-Z“‘"'])/g, '$1'))
    }
  }
  const header = database.prepare('SELECT name, abbrev_name FROM header LIMIT 1').get() || {}
  return { name: header.name || '', abbreviation: header.abbrev_name || '' }
}

function parseSqlite(filePath, builder) {
  const { DatabaseSync } = require('node:sqlite')
  const database = new DatabaseSync(filePath, { readOnly: true })
  try {
    const tables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name.toLowerCase()))
    if (tables.has('streams') && tables.has('books')) return parseEasyWorship(database, builder)
    if (tables.has('verses')) {
      for (const row of database.prepare('SELECT book_number, chapter, verse, text FROM verses').iterate()) {
        const bookIndex = MYBIBLE_NUMBERS.indexOf(Number(row.book_number))
        if (bookIndex !== -1) builder.add(bookIndex + 1, row.chapter, row.verse, cleanGbf(row.text).replace(/<[^>]+>/g, ''))
      }
      const info = tables.has('info') ? Object.fromEntries(database.prepare('SELECT name, value FROM info').all().map(row => [row.name, row.value])) : {}
      return { name: info.description || '', abbreviation: '' }
    }
    if (!tables.has('bible')) throw new Error('This file is not a Bible module.')
    let unreadable = 0
    for (const row of database.prepare('SELECT Book, Chapter, Verse, Scripture FROM Bible').iterate()) {
      if (typeof row.Scripture !== 'string') { unreadable++; continue }
      const text = /\\[a-z]+/i.test(row.Scripture) ? cleanRtf(row.Scripture) : cleanGbf(row.Scripture)
      builder.add(row.Book, row.Chapter, row.Verse, text)
    }
    if (unreadable && !builder.count) throw new Error('This Bible module is locked or encrypted, so its text cannot be read.')
    let details = {}
    if (tables.has('details')) details = database.prepare('SELECT * FROM Details LIMIT 1').get() || {}
    return { name: details.Title || details.Description || '', abbreviation: details.Abbreviation || '' }
  } finally {
    database.close()
  }
}

// ——— Entry point ———

// "NKJV.bblx" → NKJV; "New King James Version" → NKJV; otherwise the first ten letters of the name.
function defaultAbbreviation(fromFile, name, fileName) {
  const clean = value => String(value || '').replace(/[^\w-]/g, '').toUpperCase()
  if (clean(fromFile)) return clean(fromFile).slice(0, 10)
  if (!/\s/.test(fileName.trim()) && clean(fileName).length <= 8) return clean(fileName) || 'BIBLE'
  const words = String(name || fileName).split(/[\s_-]+/).filter(word => /^[a-z0-9]/i.test(word) && !/^(the|of|and)$/i.test(word))
  if (words.length > 1) return words.map(word => word[0]).join('').toUpperCase().slice(0, 10)
  return clean(name || fileName).slice(0, 10) || 'BIBLE'
}

const SQLITE_EXTENSIONS = ['.ewb', '.bblx', '.bbl', '.mybible', '.sqlite3', '.sqlite', '.db']

function parseBibleFiles(filePaths) {
  if (!filePaths.length) throw new Error('No file was chosen.')
  const builder = new BibleBuilder()
  let meta = { name: '', abbreviation: '' }
  for (const filePath of filePaths) {
    const extension = path.extname(filePath).toLowerCase()
    let found
    if (SQLITE_EXTENSIONS.includes(extension) || fs.readFileSync(filePath).subarray(0, 16).toString('latin1').startsWith('SQLite format 3')) {
      found = parseSqlite(filePath, builder)
    } else {
      const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
      if (/<XMLBIBLE\b/i.test(text)) found = parseZefania(text, builder)
      else if (/<osis\b/i.test(text)) found = parseOsis(text, builder)
      else if (/^\s*\\id\s/m.test(text)) found = parseUsfm(text, builder)
      else if (/^\s*[[{]/.test(text)) found = parseJson(JSON.parse(text), builder)
      else found = parseText(text, builder)
    }
    meta = { name: meta.name || found.name, abbreviation: meta.abbreviation || found.abbreviation }
  }
  const { books, verseCount } = builder.result()
  if (verseCount < 20) throw new Error('No Bible verses were found in this file. Check that it is a Bible in a supported format.')
  const fileName = path.basename(filePaths[0]).replace(/\.[^.]+$/, '').replace(/\.bbl$/i, '')
  return {
    name: meta.name || fileName,
    abbreviation: defaultAbbreviation(meta.abbreviation, meta.name, fileName),
    books,
    verseCount,
    bookCount: Object.keys(books).length
  }
}

module.exports = { BOOKS, parseBibleFiles, resolveBook, cleanRtf, cleanGbf }
