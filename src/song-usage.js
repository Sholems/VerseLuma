// A record of every song shown on the projector, for the church's CCLI copy report: each song is counted
// once per day it is used, with its CCLI number, writers and copyright as they were at the time.
const MAX_ENTRIES = 20000

export function normalizeUsage(value) {
  const entries = Array.isArray(value?.entries) ? value.entries : []
  return {
    entries: entries
      .filter(entry => entry && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && entry.songId && entry.title)
      .slice(-MAX_ENTRIES)
      .map(entry => ({
        date: entry.date,
        songId: String(entry.songId),
        title: String(entry.title),
        author: String(entry.author || ''),
        ccli: String(entry.ccli || ''),
        copyright: String(entry.copyright || ''),
        service: String(entry.service || '')
      }))
  }
}

// Adds a use of a song on a day, unless it was already counted that day. Returns the same object if nothing changed.
export function logSongUse(usage, song, { date, service = '' }) {
  if (!song?.id || usage.entries.some(entry => entry.date === date && entry.songId === song.id)) return usage
  const entry = { date, songId: song.id, title: song.title, author: song.author || '', ccli: song.ccli || '', copyright: song.copyright || '', service }
  return { entries: [...usage.entries, entry].slice(-MAX_ENTRIES) }
}

// One row per song used between two dates (inclusive), most used first.
export function usageReport(usage, { from = '0000-01-01', to = '9999-12-31' } = {}) {
  const rows = new Map()
  for (const entry of usage.entries) {
    if (entry.date < from || entry.date > to) continue
    const key = entry.ccli ? `ccli:${entry.ccli}` : `song:${entry.songId}`
    const row = rows.get(key) || { title: entry.title, author: entry.author, ccli: entry.ccli, copyright: entry.copyright, times: 0, dates: [] }
    row.times++
    row.dates.push(entry.date)
    // The most recent details win, in case the song was corrected later.
    Object.assign(row, { title: entry.title, author: entry.author || row.author, copyright: entry.copyright || row.copyright })
    rows.set(key, row)
  }
  return [...rows.values()].sort((a, b) => b.times - a.times || a.title.localeCompare(b.title))
}

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function usageCsv(rows) {
  const lines = [['Title', 'CCLI song number', 'Writers', 'Copyright', 'Times used', 'Dates used']]
  for (const row of rows) lines.push([row.title, row.ccli, row.author, row.copyright, row.times, row.dates.join(' ')])
  return lines.map(line => line.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
