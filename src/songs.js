import { hasChords, stripChords } from './chords.js'

// Songs: lyrics are written as plain text. A line such as "Verse 1", "Chorus" or "[Bridge]" starts a section,
// blank lines split a section into slides, and a label on its own ("Chorus") repeats that section again.
const LABEL = /^\s*\[?\s*((?:verse|chorus|refrain|bridge|pre-?chorus|tag|intro|outro|ending|interlude|vamp|coda|hook)(?:\s*\d+)?)\s*\]?\s*:?\s*$/i
const SHORT_LABELS = { v: 'Verse', c: 'Chorus', b: 'Bridge', p: 'Pre-Chorus', t: 'Tag', e: 'Ending' }
const DEFAULT_MAX_LINES = 6

function titleCase(label) {
  return label.trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s-])([a-z])/g, (_match, space, letter) => space + letter.toUpperCase())
}

function labelOf(line) {
  const match = LABEL.exec(line)
  if (match) return titleCase(match[1]).replace(/([a-z])(\d)/i, '$1 $2').replace(/Pre Chorus/i, 'Pre-Chorus')
  // One-letter shorthands ("C", "V2") are not accepted in brackets, because "[C]" on its own is a chord.
  const short = /^\s*([vcbpte])(\d*)\s*$/i.exec(line)
  return short ? `${SHORT_LABELS[short[1].toLowerCase()]}${short[2] ? ` ${short[2]}` : ''}` : null
}

// Returns the song's sections in singing order: [{ label, blocks: [[line, line…], …] }].
export function parseLyrics(text) {
  const sections = []
  const byLabel = new Map()
  let current = null
  let block = []

  const endBlock = () => {
    if (!block.length) return
    // Without labels, each block of lines is its own verse.
    if (!current || (current.auto && current.blocks.length)) {
      current = { label: `Verse ${sections.filter(section => section.label.startsWith('Verse')).length + 1}`, blocks: [], auto: true }
      sections.push(current)
    }
    current.blocks.push(block)
    block = []
  }

  for (const rawLine of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim()
    const label = labelOf(line)
    if (label) {
      endBlock()
      if (current && !current.blocks.length) {
        // The previous label had no lyrics under it: it repeats an earlier section.
        sections.pop()
        const earlier = byLabel.get(current.label.toLowerCase())
        if (earlier) sections.push({ ...earlier, repeat: true })
      }
      current = { label, blocks: [] }
      sections.push(current)
      if (!byLabel.has(label.toLowerCase())) byLabel.set(label.toLowerCase(), current)
      continue
    }
    if (!line) {
      endBlock()
      continue
    }
    block.push(line)
  }
  endBlock()
  if (current && !current.blocks.length) {
    sections.pop()
    const earlier = byLabel.get(current.label.toLowerCase())
    if (earlier && earlier !== current) sections.push({ ...earlier, repeat: true })
  }
  return sections.filter(section => section.blocks.length)
}

function splitLines(lines, maxLines) {
  if (lines.length <= maxLines) return [lines]
  const parts = Math.ceil(lines.length / maxLines)
  const size = Math.ceil(lines.length / parts)
  return Array.from({ length: parts }, (_, index) => lines.slice(index * size, (index + 1) * size))
}

// ——— Arrangements: the order the sections are sung in, e.g. "V1 C V2 C B C C" ———

const ARRANGEMENT_CODES = [
  ['pre-chorus', 'Pre-Chorus', 'P'], ['prechorus', 'Pre-Chorus', 'P'], ['pc', 'Pre-Chorus', 'P'], ['verse', 'Verse', 'V'], ['chorus', 'Chorus', 'C'],
  ['refrain', 'Refrain', 'R'], ['bridge', 'Bridge', 'B'], ['tag', 'Tag', 'T'], ['intro', 'Intro', 'I'], ['outro', 'Outro', 'O'],
  ['ending', 'Ending', 'E'], ['interlude', 'Interlude', 'IL'], ['vamp', 'Vamp', 'VA'], ['coda', 'Coda', 'CO'], ['hook', 'Hook', 'H'],
  ['il', 'Interlude', 'IL'], ['va', 'Vamp', 'VA'], ['co', 'Coda', 'CO'],
  ['v', 'Verse', 'V'], ['c', 'Chorus', 'C'], ['r', 'Refrain', 'R'], ['b', 'Bridge', 'B'], ['p', 'Pre-Chorus', 'P'], ['t', 'Tag', 'T'],
  ['i', 'Intro', 'I'], ['o', 'Outro', 'O'], ['e', 'Ending', 'E'], ['h', 'Hook', 'H']
]
const ARRANGEMENT_TOKEN = new RegExp(`(${ARRANGEMENT_CODES.map(([word]) => word).join('|')})\\s*(\\d{0,2})(?![a-z])`, 'gi')

// Reads an arrangement typed as codes ("V1 C V2 C B") or names ("Verse 1, Chorus, Bridge"), or a saved list of
// section names, and returns the section names in order.
export function parseArrangement(value) {
  if (Array.isArray(value)) return value.map(label => String(label).trim()).filter(Boolean).slice(0, 60)
  const labels = []
  for (const match of String(value || '').matchAll(ARRANGEMENT_TOKEN)) {
    const [, word, number] = match
    const [, name] = ARRANGEMENT_CODES.find(([code]) => code === word.toLowerCase())
    labels.push(name === 'Verse' ? `Verse ${number || 1}` : number ? `${name} ${number}` : name)
    if (labels.length >= 60) break
  }
  return labels
}

// "Verse 1, Chorus, Bridge" → "V1 C B", for showing and editing an arrangement compactly.
export function arrangementCodes(labels) {
  return parseArrangement(labels).map(label => {
    const [, name, number] = /^(.*?)(?:\s+(\d+))?$/.exec(label)
    const code = ARRANGEMENT_CODES.find(([, full]) => full.toLowerCase() === name.toLowerCase())?.[2]
    if (!code) return label.replace(/\s+/g, '')
    return code === 'V' ? `V${number || 1}` : `${code}${number || ''}`
  }).join(' ')
}

// The distinct sections a song has, in the order they are written.
export function songSectionLabels(song) {
  const labels = []
  for (const section of parseLyrics(song.lyrics)) if (!labels.includes(section.label)) labels.push(section.label)
  return labels
}

// The sections in singing order: as written, or in the order an arrangement gives. Names the song does not have
// are skipped; if none match, the song is sung as written.
function arrangedSections(song, arrangement) {
  const written = parseLyrics(song.lyrics)
  const order = parseArrangement(arrangement)
  if (!order.length) return song.repeatChorus ? withChorusAfterVerses(written) : written
  const byLabel = new Map()
  for (const section of written) if (!byLabel.has(section.label.toLowerCase())) byLabel.set(section.label.toLowerCase(), section)
  const arranged = order.map(label => byLabel.get(label.toLowerCase())).filter(Boolean)
  return arranged.length ? arranged : written
}

// Hymns written with the refrain once: sing it after every verse (unless it is already there).
function isChorusLabel(label) {
  return /^(chorus|refrain)\b/i.test(label || '')
}
function withChorusAfterVerses(sections) {
  const chorus = sections.find(section => isChorusLabel(section.label))
  if (!chorus) return sections
  const result = []
  sections.forEach((section, index) => {
    if (section === chorus && result.some(entry => isChorusLabel(entry.label))) return
    result.push(section)
    const next = sections[index + 1]
    if (/^verse\b/i.test(section.label) && !isChorusLabel(next?.label)) result.push({ ...chorus, repeat: true })
  })
  // The written chorus is now sung after the first verse; drop a leading copy if the song started with it.
  return result
}

export function songSlides(song, { maxLines = DEFAULT_MAX_LINES, arrangement = song.arrangement } = {}) {
  const slides = []
  for (const section of arrangedSections(song, arrangement)) {
    // Blocks with only chords (an instrumental) have nothing to show on the projector.
    const blocks = section.blocks.filter(lines => lines.some(line => stripChords(line))).flatMap(lines => splitLines(lines, maxLines))
    blocks.forEach((lines, part) => slides.push({
      kind: 'lyrics',
      label: blocks.length > 1 ? `${section.label} (${part + 1}/${blocks.length})` : section.label,
      section: section.label,
      // The projector shows the words only; the stage display can show the chords for the band.
      lines: lines.map(stripChords).filter(Boolean),
      ...(lines.some(hasChords) ? { chordLines: lines } : {})
    }))
  }
  return slides.map((slide, index) => ({
    ...slide, index, total: slides.length, title: song.title, footer: songFooter(song), key: song.key || '',
    // For formatting: choruses, the hymn number and tune, the first line of the next slide and the last slide.
    chorus: isChorusLabel(slide.section),
    ...(song.number ? { hymnNumber: song.number } : {}),
    ...(song.tune ? { tune: song.tune } : {}),
    ...(song.author ? { author: song.author } : {}),
    ...(slides[index + 1] ? { next: slides[index + 1].lines[0] || '' } : { last: true })
  }))
}

export function songFooter(song) {
  return [song.author, song.copyright ? `© ${song.copyright.replace(/^©\s*/, '')}` : '', song.ccli ? `CCLI ${song.ccli}` : ''].filter(Boolean).join(' · ')
}

export function firstLine(song) {
  return stripChords(parseLyrics(song.lyrics)[0]?.blocks[0]?.[0] || '')
}

export function normalizeSong(input = {}) {
  return {
    id: String(input.id || `song-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`),
    title: String(input.title || '').trim().slice(0, 120) || 'Untitled song',
    author: String(input.author || '').trim().slice(0, 120),
    copyright: String(input.copyright || '').trim().slice(0, 160),
    ccli: String(input.ccli || '').replace(/\D/g, '').slice(0, 12),
    key: String(input.key || '').trim().slice(0, 6),
    // Hymn-book details: its number in the church's hymn book, and the tune name.
    number: String(input.number || '').trim().slice(0, 10),
    tune: String(input.tune || '').trim().slice(0, 60),
    repeatChorus: input.repeatChorus === true,
    lyrics: String(input.lyrics || '').replace(/\r\n?/g, '\n').trim(),
    collection: String(input.collection || '').trim().slice(0, 100),
    source: String(input.source || '').trim().slice(0, 200),
    year: String(input.year || '').replace(/[^0-9]/g, '').slice(0, 4),
    publicDomain: input.publicDomain === true,
    builtIn: input.builtIn === true,
    arrangement: parseArrangement(input.arrangement),
    lookId: String(input.lookId || '').slice(0, 60),
    updatedAt: input.updatedAt || new Date().toISOString()
  }
}

function words(text) {
  return String(text).toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
}

// Titles that start with the search come first, then titles containing it, then matching lyrics.
export function searchSongs(songs, query) {
  const phrase = words(query)
  const sorted = [...songs].sort((a, b) => a.title.localeCompare(b.title))
  if (!phrase) return sorted
  const terms = phrase.split(' ')
  const scored = []
  for (const song of sorted) {
    const title = ` ${words(song.title)} `
    const everything = `${title}${words(song.author)} ${words(song.collection)} ${words(song.lyrics.split('\n').map(stripChords).join(' '))} `
    if (!terms.every(term => everything.includes(` ${term}`))) continue
    const score = title.startsWith(` ${phrase}`) ? 3 : terms.every(term => title.includes(` ${term}`)) ? 2 : 1
    scored.push({ song, score })
  }
  return scored.sort((a, b) => b.score - a.score).map(entry => entry.song)
}

// Reads a song from a text file, including SongSelect's download format (title first, CCLI details at the end).
export function songFromText(text, fileName = '') {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
  const details = { title: '', author: '', copyright: '', ccli: '' }
  const body = []
  for (const line of lines) {
    const trimmed = line.trim()
    let match
    if ((match = /^CCLI\s*(?:Song)?\s*#?\s*(\d+)/i.exec(trimmed))) details.ccli = match[1]
    else if ((match = /^(?:©|\(c\)|copyright)\s*(.+)/i.exec(trimmed))) details.copyright = match[1].trim()
    else if (/^(CCLI License|For use solely with the SongSelect|Note: Reproduction)/i.test(trimmed)) continue
    else body.push(line)
  }
  while (body.length && !body[0].trim()) body.shift()
  const first = body[0]?.trim() || ''
  const firstIsTitle = first && !labelOf(first) && (body[1] === undefined || !body[1].trim())
  details.title = firstIsTitle ? first : String(fileName).replace(/\.[^.]+$/, '')
  if (firstIsTitle) body.shift()
  // SongSelect puts the writers on the last lyric line before the CCLI details.
  while (body.length && !body.at(-1).trim()) body.pop()
  const last = body.at(-1)?.trim() || ''
  if (last && details.ccli && body.length > 2 && !body.at(-2).trim()) {
    details.author = last
    body.pop()
  }
  return normalizeSong({ ...details, lyrics: body.join('\n') })
}
