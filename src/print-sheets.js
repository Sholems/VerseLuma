// Printable pages for the team: the service run sheet, lyric sheets and chord charts (in the key the band plays),
// and the song usage report. Each is a complete HTML document, printed or saved as a PDF.
import { chordSegments, semitonesBetween, stripChords, transposeChord } from './chords.js'
import { arrangementCodes, parseLyrics } from './songs.js'

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

const PAGE_STYLE = `
  @page { size: A4; margin: 16mm 15mm; }
  body { margin: 0; color: #111; font: 11pt/1.45 "Segoe UI", Arial, sans-serif; }
  h1 { margin: 0 0 2mm; font-size: 19pt; }
  h2 { margin: 0 0 1mm; font-size: 15pt; }
  .meta { margin: 0 0 5mm; color: #555; }
  .notes { margin: 0 0 5mm; padding: 3mm 4mm; border-left: 3px solid #d59a1c; background: #fbf6ea; white-space: pre-wrap; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 2mm 2.5mm; border-bottom: 1px solid #ddd; text-align: left; vertical-align: top; }
  th { font-size: 9pt; color: #666; text-transform: uppercase; letter-spacing: .05em; }
  .num { width: 8mm; color: #888; }
  .mins { width: 16mm; text-align: right; white-space: nowrap; }
  .section-row td { padding-top: 4mm; font-weight: 700; color: #a06d00; border-bottom: 2px solid #e8c77a; }
  .kind { color: #888; font-size: 9pt; }
  .song { page-break-before: always; }
  .song:first-of-type { page-break-before: auto; }
  .order { margin: 0 0 4mm; font-weight: 700; }
  .section { margin: 0 0 4mm; break-inside: avoid; }
  .section h3 { margin: 0 0 1mm; font-size: 10pt; color: #a06d00; text-transform: uppercase; letter-spacing: .06em; }
  .lyrics p { margin: 0; font-size: 12pt; }
  .chart .line { display: flex; flex-wrap: wrap; align-items: flex-end; margin: 0 0 1mm; font-size: 12pt; }
  .chart .segment { display: inline-flex; flex-direction: column; white-space: pre; }
  .chart .segment b { min-height: 1.1em; color: #b2560b; font-size: 10.5pt; }
  .footer { margin-top: 6mm; color: #777; font-size: 8.5pt; }
`

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${PAGE_STYLE}</style></head><body>${body}</body></html>`
}

function formatDate(date) {
  if (!date) return ''
  const parsed = new Date(`${date}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

// rows: [{ type, title, detail, kind, minutes }] as the service tab describes them.
export function runSheetHtml(service, rows) {
  const total = rows.reduce((sum, row) => sum + (Number(row.minutes) || 0), 0)
  let number = 0
  const body = rows.map(row => {
    if (row.type === 'section') return `<tr class="section-row"><td colspan="4">${escapeHtml(row.title)}</td></tr>`
    number++
    return `<tr><td class="num">${number}</td><td><strong>${escapeHtml(row.title)}</strong>${row.detail ? `<br><span class="kind">${escapeHtml(row.detail)}</span>` : ''}</td><td class="kind">${escapeHtml(row.kind)}</td><td class="mins">${row.minutes ? `${row.minutes} min` : ''}</td></tr>`
  }).join('')
  const meta = [formatDate(service.date), service.startTime ? `starts ${service.startTime}` : '', total ? `${total} minutes planned` : ''].filter(Boolean).join(' · ')
  return page(`${service.name} — run sheet`, `
    <h1>${escapeHtml(service.name)}</h1>
    ${meta ? `<p class="meta">${escapeHtml(meta)}</p>` : ''}
    ${service.notes ? `<div class="notes">${escapeHtml(service.notes)}</div>` : ''}
    <table><thead><tr><th></th><th>Item</th><th>Type</th><th class="mins">Time</th></tr></thead><tbody>${body || '<tr><td colspan="4">This service is empty.</td></tr>'}</tbody></table>`)
}

function chartLine(line, semitones, flats) {
  const segments = chordSegments(line)
  if (!segments.some(segment => segment.chord)) return `<div class="line">${escapeHtml(line) || '&nbsp;'}</div>`
  return `<div class="line">${segments.map(segment => `<span class="segment"><b>${escapeHtml(segment.chord ? transposeChord(segment.chord, semitones, { flats }) : '')}</b>${escapeHtml(segment.text) || '&nbsp;'}</span>`).join('')}</div>`
}

// entries: [{ song, arrangement, playKey }]. With chords: a chord chart in the key the band plays; without: words only.
export function songSheetsHtml(title, entries, { chords = false } = {}) {
  const songs = entries.map(({ song, arrangement, playKey }) => {
    const semitones = chords && playKey && song.key ? semitonesBetween(song.key, playKey) : 0
    const key = chords ? (playKey || song.key) : ''
    const flats = /b/.test(key || '')
    const order = arrangement?.length ? arrangement : song.arrangement
    const sections = []
    for (const section of parseLyrics(song.lyrics)) if (!section.repeat && !sections.some(entry => entry.label === section.label)) sections.push(section)
    const sectionHtml = sections.map(section => `<div class="section"><h3>${escapeHtml(section.label)}</h3>${
      chords
        ? section.blocks.map(block => block.map(line => chartLine(line, semitones, flats)).join('')).join('<div class="line">&nbsp;</div>')
        : `<div class="lyrics">${section.blocks.map(block => block.map(line => `<p>${escapeHtml(stripChords(line))}</p>`).join('')).join('<p>&nbsp;</p>')}</div>`
    }</div>`).join('')
    const details = [song.author, key ? `Key: ${key}${semitones && song.key ? ` (written in ${song.key})` : ''}` : '', song.ccli ? `CCLI ${song.ccli}` : ''].filter(Boolean).join(' · ')
    return `<section class="song${chords ? ' chart' : ''}">
      <h2>${escapeHtml(song.title)}</h2>
      ${details ? `<p class="meta">${escapeHtml(details)}</p>` : ''}
      ${order?.length ? `<p class="order">Order: ${escapeHtml(arrangementCodes(order))}</p>` : ''}
      ${sectionHtml}
      ${song.copyright ? `<p class="footer">© ${escapeHtml(song.copyright.replace(/^©\s*/, ''))}</p>` : ''}
    </section>`
  }).join('')
  return page(title, songs || '<p>There are no songs in this service.</p>')
}

export function usageReportHtml(rows, { from, to, church = '' }) {
  const body = rows.map(row => `<tr><td><strong>${escapeHtml(row.title)}</strong><br><span class="kind">${escapeHtml(row.author)}</span></td><td>${escapeHtml(row.ccli)}</td><td class="kind">${escapeHtml(row.copyright)}</td><td class="mins">${row.times}</td></tr>`).join('')
  return page('Song usage report', `
    <h1>Song usage report</h1>
    <p class="meta">${escapeHtml([church, `${formatDate(from)} to ${formatDate(to)}`].filter(Boolean).join(' · '))}</p>
    <table><thead><tr><th>Song</th><th>CCLI #</th><th>Copyright</th><th class="mins">Times</th></tr></thead><tbody>${body || '<tr><td colspan="4">No songs were shown in this period.</td></tr>'}</tbody></table>`)
}
