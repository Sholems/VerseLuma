// Songbooks from other presentation programs and hymn collections:
//   OpenLyrics XML (.xml) — one song per file, used by OpenLP, many public-domain hymn collections and other tools
//   OpenLP song database (songs.sqlite)
// Songs come back in VerseLuma's lyrics format ("Verse 1", "Chorus"… labels, [G] chords), with their writers,
// copyright, CCLI number, key and singing order. Plain text files are read by the operator window itself.
const fs = require('node:fs')
const path = require('node:path')

const SECTION_NAMES = { v: 'Verse', c: 'Chorus', b: 'Bridge', p: 'Pre-Chorus', e: 'Ending', i: 'Intro', o: 'Outro', t: 'Tag', r: 'Refrain' }
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decodeEntities(text) {
  return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    if (name[0] === '#') return String.fromCodePoint(name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1)))
    return ENTITIES[name.toLowerCase()] ?? match
  })
}

function textOf(xml, tag) {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(xml)
  return match ? decodeEntities(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')).trim() : ''
}

function attribute(tag, name) {
  const match = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag)
  return match ? decodeEntities(match[2] ?? match[3]) : ''
}

// "v1" → "Verse 1", "c" → "Chorus", "c2" → "Chorus 2", "v" → "Verse 1". Unknown names are kept as they are.
function sectionLabel(name) {
  const match = /^([a-z])(\d*)([a-z]?)$/i.exec(String(name || '').trim())
  if (!match || !SECTION_NAMES[match[1].toLowerCase()]) return String(name || 'Verse').trim() || 'Verse'
  const base = SECTION_NAMES[match[1].toLowerCase()]
  const number = match[2] ? Number(match[2]) : base === 'Verse' ? 1 : 0
  return number ? `${base} ${number}${match[3] ? match[3] : ''}` : base
}

// A chord mark inside OpenLyrics lines: <chord name="G/B"/> (0.8) or <chord root="G" structure="min" bass="B"/> (0.9).
function chordName(tag) {
  const name = attribute(tag, 'name')
  if (name) return name
  const root = attribute(tag, 'root')
  if (!root) return ''
  const structure = attribute(tag, 'structure')
  const minor = /min|^m(?!aj)/i.test(structure) ? 'm' : ''
  const bass = attribute(tag, 'bass')
  return `${root}${minor}${bass ? `/${bass}` : ''}`
}

// One <lines> element → lines of text, with chords as [G] before the word they sit on.
function linesOf(xml) {
  const body = xml
    .replace(/<comment\b[^>]*>[\s\S]*?<\/comment>/gi, '')
    .replace(/<chord\b[^>]*?\/>/gi, tag => {
      const chord = chordName(tag)
      return chord ? `[${chord}]` : ''
    })
    .replace(/<chord\b([^>]*)>/gi, (tag) => {
      const chord = chordName(tag)
      return chord ? `[${chord}]` : ''
    })
    .replace(/<\/chord>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
  return decodeEntities(body).split('\n').map(line => line.replace(/\s+/g, ' ').trim())
}

function trimBlank(lines) {
  const copy = [...lines]
  while (copy.length && !copy[0]) copy.shift()
  while (copy.length && !copy.at(-1)) copy.pop()
  return copy
}

// "Chorus 1" becomes plain "Chorus" when the song has only one chorus (the same for bridges, tags…; verses keep
// their numbers).
function simplifyLabels(sections) {
  const counts = new Map()
  for (const section of sections) {
    const base = section.label.replace(/\s+\d+[a-z]?$/i, '')
    counts.set(base, (counts.get(base) || 0) + 1)
  }
  for (const section of sections) {
    const match = /^(.*?)\s+1$/.exec(section.label)
    if (match && match[1] !== 'Verse' && counts.get(match[1]) === 1) section.label = match[1]
  }
}

// Builds VerseLuma lyrics from sections in written order: [{ label, blocks: [[line…]…] }].
function lyricsFrom(sections) {
  return sections.map(section => [section.label, ...section.blocks.map(block => block.join('\n')).join('\n\n').split('\n')].join('\n')).join('\n\n')
}

function parseOpenLyrics(xml, fileName = '') {
  const source = String(xml)
  if (!/<song\b/i.test(source) || !/<lyrics\b/i.test(source)) throw new Error(`${path.basename(fileName) || 'This file'} is not an OpenLyrics song.`)
  const properties = /<properties\b[^>]*>([\s\S]*?)<\/properties>/i.exec(source)?.[1] || ''
  const titles = [...properties.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)].map(match => decodeEntities(match[1].replace(/<[^>]+>/g, '')).trim()).filter(Boolean)
  const authors = [...properties.matchAll(/<author\b[^>]*>([\s\S]*?)<\/author>/gi)].map(match => decodeEntities(match[1].replace(/<[^>]+>/g, '')).trim()).filter(Boolean)
  const lyricsXml = /<lyrics\b[^>]*>([\s\S]*?)<\/lyrics>/i.exec(source)?.[1] || ''

  const sections = []
  const byName = new Map()
  for (const match of lyricsXml.matchAll(/<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi)) {
    const name = attribute(match[1], 'name') || `v${sections.length + 1}`
    // A song may carry the same verse in several languages; the first one is used.
    if (byName.has(name.toLowerCase())) continue
    const blocks = [...match[2].matchAll(/<lines\b[^>]*>([\s\S]*?)<\/lines>/gi)]
      .flatMap(lines => {
        // A blank line inside <lines> starts another slide, as in VerseLuma.
        const parts = []
        let current = []
        for (const line of linesOf(lines[1])) {
          if (line) current.push(line)
          else if (current.length) { parts.push(current); current = [] }
        }
        if (current.length) parts.push(current)
        return parts
      })
      .filter(block => block.length)
    if (!blocks.length) continue
    const section = { name, label: sectionLabel(name), blocks }
    byName.set(name.toLowerCase(), section)
    sections.push(section)
  }
  if (!sections.length) throw new Error(`${path.basename(fileName) || 'This song'} has no lyrics.`)
  simplifyLabels(sections)

  const order = textOf(properties, 'verseOrder').split(/\s+/).filter(Boolean)
  const arrangement = order.map(name => byName.get(name.toLowerCase())?.label).filter(Boolean)
  const copyright = textOf(properties, 'copyright')
  const released = textOf(properties, 'released')
  return {
    title: titles[0] || path.basename(fileName, path.extname(fileName)) || 'Untitled song',
    author: authors.join(', '),
    copyright,
    ccli: textOf(properties, 'ccliNo'),
    key: textOf(properties, 'key').replace(/\s+/g, '').slice(0, 6),
    year: /\d{4}/.exec(released)?.[0] || '',
    lyrics: lyricsFrom(sections),
    arrangement: arrangement.length && arrangement.join('|') !== sections.map(section => section.label).join('|') ? arrangement : [],
    publicDomain: /public\s*domain/i.test(copyright)
  }
}

// OpenLP keeps its own lyrics XML: <song><lyrics><verse type="v" label="1"><![CDATA[…]]></verse>…
function parseOpenLpLyrics(xml) {
  const sections = []
  const byName = new Map()
  for (const match of String(xml || '').matchAll(/<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi)) {
    const type = attribute(match[1], 'type') || 'v'
    const label = attribute(match[1], 'label') || '1'
    const name = `${type}${label}`.toLowerCase()
    if (byName.has(name)) continue
    const text = decodeEntities(match[2].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'))
      .replace(/\{\/?[a-z]+\}/gi, '')
      .replace(/\[---\]/g, '\n\n')
      .replace(/\r\n?/g, '\n')
    const blocks = text.split(/\n\s*\n/).map(block => trimBlank(block.split('\n').map(line => line.trim()))).filter(block => block.length)
    if (!blocks.length) continue
    const section = { name, label: sectionLabel(`${type}${label}`), blocks }
    byName.set(name, section)
    sections.push(section)
  }
  simplifyLabels(sections)
  return { sections, byName }
}

function readOpenLpDatabase(filePath) {
  const { DatabaseSync } = require('node:sqlite')
  const database = new DatabaseSync(filePath, { readOnly: true })
  try {
    const tables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name))
    if (!tables.has('songs')) throw new Error(`${path.basename(filePath)} is not an OpenLP song database.`)
    const columns = new Set(database.prepare('PRAGMA table_info(songs)').all().map(row => row.name))
    const pick = name => (columns.has(name) ? name : 'NULL')
    const rows = database.prepare(`SELECT id, title, lyrics, ${pick('verse_order')} AS verse_order, ${pick('copyright')} AS copyright, ${pick('ccli_number')} AS ccli FROM songs`).all()
    const authorsBySong = new Map()
    if (tables.has('authors') && tables.has('authors_songs')) {
      const nameColumn = database.prepare('PRAGMA table_info(authors)').all().some(row => row.name === 'display_name') ? 'display_name' : 'first_name'
      for (const row of database.prepare(`SELECT authors_songs.song_id AS song, authors.${nameColumn} AS name FROM authors_songs JOIN authors ON authors.id = authors_songs.author_id`).all()) {
        if (!row.name) continue
        const list = authorsBySong.get(row.song) || []
        list.push(String(row.name).trim())
        authorsBySong.set(row.song, list)
      }
    }
    const songs = []
    for (const row of rows) {
      const { sections, byName } = parseOpenLpLyrics(row.lyrics)
      if (!sections.length) continue
      const arrangement = String(row.verse_order || '').split(/\s+/).filter(Boolean).map(name => byName.get(name.toLowerCase())?.label).filter(Boolean)
      const copyright = String(row.copyright || '').trim()
      songs.push({
        title: String(row.title || '').trim() || 'Untitled song',
        author: (authorsBySong.get(row.id) || []).join(', '),
        copyright,
        ccli: String(row.ccli || '').replace(/\D/g, ''),
        lyrics: lyricsFrom(sections),
        arrangement: arrangement.length && arrangement.join('|') !== sections.map(section => section.label).join('|') ? arrangement : [],
        publicDomain: /public\s*domain/i.test(copyright)
      })
    }
    return songs
  } finally {
    database.close()
  }
}

const SONG_EXTENSIONS = ['.xml', '.sqlite', '.db', '.txt']

// Reads the chosen files and folders (folders are searched, a few levels deep). Songs from OpenLyrics and OpenLP
// come back ready; plain text files come back as text for the operator window to read.
function readSongSources(paths, { limit = 5000 } = {}) {
  const result = { songs: [], texts: [], errors: [] }
  const files = []
  const visit = (target, depth) => {
    if (files.length >= limit) return
    let stats
    try { stats = fs.statSync(target) } catch { return result.errors.push(`${path.basename(target)} could not be opened.`) }
    if (stats.isDirectory()) {
      if (depth > 4) return
      for (const name of fs.readdirSync(target).sort()) visit(path.join(target, name), depth + 1)
    } else if (SONG_EXTENSIONS.includes(path.extname(target).toLowerCase()) || depth === 0) files.push(target)
  }
  for (const target of paths) visit(target, 0)
  for (const file of files) {
    const extension = path.extname(file).toLowerCase()
    try {
      if (extension === '.sqlite' || extension === '.db') result.songs.push(...readOpenLpDatabase(file))
      else if (extension === '.txt') result.texts.push({ name: path.basename(file), text: fs.readFileSync(file, 'utf8') })
      else if (extension === '.xml') result.songs.push(parseOpenLyrics(fs.readFileSync(file, 'utf8'), file))
      else result.errors.push(`${path.basename(file)} is not a song file VerseLuma can read.`)
    } catch (error) {
      result.errors.push(error.message)
    }
  }
  return result
}

module.exports = { parseOpenLyrics, readOpenLpDatabase, readSongSources, sectionLabel }
