// Imports the song library of EasyWorship 6 and 7: Songs.db holds each song's details and SongWords.db its lyrics,
// stored as RTF. Blank lines separate slides and lines such as "Verse 1" or "Chorus" name the sections.
const fs = require('node:fs')
const path = require('node:path')

// Windows-1252 characters that differ from Latin-1 (curly quotes, dashes, ellipsis…), as RTF writes them.
const CP1252 = { 0x80: '€', 0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x96: '–', 0x97: '—', 0x99: '™', 0x8a: 'Š', 0x9a: 'š', 0x8c: 'Œ', 0x9c: 'œ' }

const BREAK = String.fromCharCode(1)

// Converts RTF to plain text, keeping line and paragraph breaks.
function rtfToText(rtf) {
  let text = String(rtf || '')
  if (!text.trim().startsWith('{\\rtf')) return text.replace(/\r\n?/g, '\n')
  // Drop header groups (fonts, colours, styles) and ignorable destinations such as {\*\generator …}.
  for (const group of ['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict']) {
    let start
    while ((start = text.indexOf(`{\\${group}`)) !== -1) {
      let depth = 0
      let end = start
      for (; end < text.length; end++) {
        if (text[end] === '{' && text[end - 1] !== '\\') depth++
        if (text[end] === '}' && text[end - 1] !== '\\' && --depth === 0) break
      }
      text = text.slice(0, start) + text.slice(end + 1)
    }
  }
  text = text.replace(/\{\\\*[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '')
  return text
    .replace(/\\'([0-9a-f]{2})/gi, (_match, hex) => CP1252[parseInt(hex, 16)] || String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_match, code) => String.fromCharCode(Number(code) < 0 ? Number(code) + 65536 : Number(code)))
    // A control word ends at a space or line break, which belongs to it. Other line breaks in RTF source mean
    // nothing, so breaks are marked first, control words removed, and only then the leftover line breaks dropped.
    .replace(/\\(par|line)(?![a-z])[ \t]?(\r?\n)?/g, BREAK)
    .replace(/\\tab(?![a-z])[ \t]?(\r?\n)?/g, ' ')
    .replace(/\\[a-z]+-?\d*[ \t]?(\r?\n)?/gi, '')
    .replace(/\r?\n/g, '')
    .replace(/\\([{}\\])/g, '$1')
    .replace(/[{}]/g, '')
    .split(BREAK).map(line => line.trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function column(row, ...names) {
  for (const name of names) {
    const key = Object.keys(row).find(candidate => candidate.toLowerCase() === name)
    if (key && row[key] !== null && row[key] !== undefined && String(row[key]).trim()) return String(row[key]).trim()
  }
  return ''
}

function allRows(database, sql) {
  const statement = database.prepare(sql)
  statement.setReadBigInts(true)
  return statement.all()
}

function identifier(value) {
  return value === null || value === undefined ? '' : String(value)
}

// songsDbPath is Songs.db; SongWords.db is expected beside it.
function readEasyWorshipSongs(songsDbPath) {
  const { DatabaseSync } = require('node:sqlite')
  const wordsDbPath = path.join(path.dirname(songsDbPath), 'SongWords.db')
  if (!fs.existsSync(wordsDbPath)) throw new Error('SongWords.db must be in the same folder as Songs.db. Copy the whole EasyWorship Databases\\Data folder.')
  const songsDb = new DatabaseSync(songsDbPath, { readOnly: true })
  const wordsDb = new DatabaseSync(wordsDbPath, { readOnly: true })
  try {
    const wordsBySong = new Map()
    for (const row of allRows(wordsDb, 'SELECT * FROM word')) {
      const songId = identifier(row[Object.keys(row).find(key => key.toLowerCase() === 'song_id')])
      if (songId) wordsBySong.set(songId, rtfToText(column(row, 'words')))
    }
    const songs = []
    for (const row of allRows(songsDb, 'SELECT rowid AS id, * FROM song')) {
      const lyrics = wordsBySong.get(identifier(row.id)) || ''
      if (!lyrics) continue
      songs.push({
        title: column(row, 'title') || 'Untitled song',
        author: column(row, 'author'),
        copyright: column(row, 'copyright', 'administrator'),
        ccli: column(row, 'reference_number', 'ccli', 'ccli_number').replace(/\D/g, ''),
        lyrics
      })
    }
    return songs
  } finally {
    songsDb.close()
    wordsDb.close()
  }
}

module.exports = { readEasyWorshipSongs, rtfToText }
