// Records: the scripture log, song usage, the scripture summary and printing.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { dayKey, formatDay, logPassage, summaryText } from '../sermon-log.js'
import { escapeHtml } from '../html.js'
import { findPassage, isTranslationLoaded, loadTranslation, translationInfo } from '../bible.js'
import { logSongUse, usageCsv, usageReport } from '../song-usage.js'
import { runSheetHtml, songSheetsHtml, usageReportHtml } from '../print-sheets.js'
import { writeStore } from '../storage.js'

let app = null
let lastLogged
let KIND_NAMES

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    logLiveScripture: { get: () => logLiveScripture, enumerable: true },
    logLiveSong: { get: () => logLiveSong, enumerable: true },
    openUsageDialog: { get: () => openUsageDialog, enumerable: true },
    summaryFor: { get: () => summaryFor, enumerable: true },
    openSummary: { get: () => openSummary, enumerable: true }
  })
}

// Scripture log and summary: runs where this section used to be in src/main.js.
export function setupScriptureLog() {
  lastLogged = ''
}

// Printing: run sheets, lyric sheets, chord charts and the usage report: runs where this section used to be in src/main.js.
export function setupPrinting() {
  KIND_NAMES = { scripture: 'Scripture', song: 'Song', text: 'Text', points: 'Sermon points', giving: 'Giving', connect: 'Connect', media: 'Media', section: 'Section' }

  app.ui.printDialog.addEventListener('click', event => {
    if (event.target.closest('[data-print-now]')) printHtml(printSheetHtml().html)
    if (event.target.closest('[data-print-pdf]')) {
      const { html, name } = printSheetHtml()
      savePdf(html, name, app.$('#printStatus'))
    }
  })

  for (const input of [app.$('#usageFrom'), app.$('#usageTo')]) input.addEventListener('change', renderUsage)

  app.ui.usageDialog.addEventListener('click', event => {
    const period = usagePeriod()
    const rows = usageReport(app.state.usage, period)
    const name = `Song usage ${period.from} to ${period.to}`
    if (event.target.closest('[data-usage-csv]')) {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([usageCsv(rows)], { type: 'text/csv' }))
      link.download = `${name}.csv`
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 5000)
    }
    const html = () => usageReportHtml(rows, { ...period, church: app.churchName() })
    if (event.target.closest('[data-usage-print]')) printHtml(html())
    if (event.target.closest('[data-usage-pdf]')) savePdf(html(), name, app.$('#usageStatus'))
  })

  app.$('#summaryDay').addEventListener('change', renderSummary)

  app.ui.summaryDialog.addEventListener('click', async event => {
    const key = app.$('#summaryDay').value
    if (!app.state.history[key]) return
    const copy = event.target.closest('[data-summary-copy]')?.dataset.summaryCopy
    if (copy) {
      await (app.desktop?.copyText ?? (text => navigator.clipboard.writeText(text)))(summaryFor(key, copy === 'whatsapp'))
      app.$('#summaryStatus').textContent = copy === 'whatsapp' ? 'Copied — paste it into WhatsApp' : 'Copied'
    }
    if (event.target.closest('[data-summary-save]')) {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([summaryFor(key)], { type: 'text/plain' }))
      link.download = `Scriptures ${key}.txt`
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 5000)
    }
    if (event.target.closest('[data-summary-print]')) {
      const frame = document.createElement('iframe')
      frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
      frame.srcdoc = `<!doctype html><html><head><title>Scriptures ${key}</title><style>body{font:14pt/1.5 Georgia,serif;margin:2cm;color:#111}h1{font:700 18pt 'Segoe UI',sans-serif}h2{font:700 13pt 'Segoe UI',sans-serif;margin:1.4em 0 .3em}p{margin:0 0 .3em}</style></head><body>${
        summaryFor(key).split('\n\n').map((block, index) => {
          const [first, ...rest] = block.split('\n')
          return index === 0 ? `<h1>${escapeHtml(first)}</h1>${rest.map(line => `<p>${escapeHtml(line)}</p>`).join('')}` : `<h2>${escapeHtml(first)}</h2>${rest.map(line => `<p>${escapeHtml(line)}</p>`).join('')}`
        }).join('')}</body></html>`
      frame.onload = () => {
        frame.contentWindow.print()
        setTimeout(() => frame.remove(), 60_000)
      }
      document.body.append(frame)
    }
  })
}

function logLiveScripture() {
  if (app.show.mode !== 'content' || app.show.live?.kind !== 'scripture') return
  const signature = `${app.state.liveOrigin}|${app.show.live.parsed.reference}|${app.show.live.translation}`
  if (signature === lastLogged) return
  lastLogged = signature
  app.state.history = logPassage(app.state.history, {
    parsed: app.show.live.parsed,
    translation: app.show.live.translation,
    abbreviation: translationInfo(app.show.live.translation).abbreviation,
    serviceName: app.currentService().name,
    origin: app.state.liveOrigin
  })
  writeStore('history', app.state.history)
}

// Songs shown on the projector, counted once a day, for the CCLI copy report.
function logLiveSong() {
  if (app.show.mode !== 'content' || app.show.live?.kind !== 'song') return
  const song = app.state.songs.find(entry => entry.id === app.show.live.songId)
  const next = logSongUse(app.state.usage, song, { date: dayKey(), service: app.currentService().name })
  if (next === app.state.usage) return
  app.state.usage = next
  writeStore('usage', app.state.usage)
}

function printHtml(html) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  frame.srcdoc = html
  frame.onload = () => {
    frame.contentWindow.print()
    setTimeout(() => frame.remove(), 60_000)
  }
  document.body.append(frame)
}

async function savePdf(html, name, status) {
  status.textContent = 'Saving the PDF…'
  try {
    const file = await app.desktop.savePdf(html, name)
    status.textContent = file ? `Saved ${file.split(/[\\/]/).pop()}.` : ''
  } catch (error) {
    status.textContent = `The PDF could not be saved: ${app.cleanError(error)}`
  }
}

function serviceSongs(service) {
  return service.items
    .filter(entry => entry.type === 'song')
    .map(entry => ({ song: app.state.songs.find(song => song.id === entry.songId), arrangement: entry.arrangement, playKey: entry.playKey }))
    .filter(entry => entry.song)
}

function printSheetHtml() {
  const service = app.currentService()
  const sheet = app.ui.printDialog.querySelector('input[name="sheet"]:checked').value
  if (sheet === 'run') {
    const rows = service.items.map(entry => ({ type: entry.type, kind: KIND_NAMES[entry.type] || '', minutes: entry.plannedMinutes, ...app.describeEntry(entry) }))
    return { html: runSheetHtml(service, rows), name: `${service.name} - run sheet` }
  }
  const chords = sheet === 'chords'
  return { html: songSheetsHtml(`${service.name} — ${chords ? 'chord charts' : 'lyrics'}`, serviceSongs(service), { chords }), name: `${service.name} - ${chords ? 'chord charts' : 'lyrics'}` }
}

function usagePeriod() {
  return { from: app.$('#usageFrom').value || '0000-01-01', to: app.$('#usageTo').value || '9999-12-31' }
}

function renderUsage() {
  const rows = usageReport(app.state.usage, usagePeriod())
  app.$('#usageTable').innerHTML = rows.length
    ? `<table><thead><tr><th>Song</th><th>CCLI #</th><th>Times</th></tr></thead><tbody>${rows.map(row => `<tr class="${row.ccli ? '' : 'no-ccli'}"><td><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.author)}</small></td><td>${escapeHtml(row.ccli || '—')}</td><td>${row.times}</td></tr>`).join('')}</tbody></table>`
    : '<p class="empty-state">No songs were shown on the projector in this period.</p>'
  const missing = rows.filter(row => !row.ccli).length
  app.$('#usageStatus').textContent = rows.length ? `${rows.length} song${rows.length === 1 ? '' : 's'}${missing ? ` · ${missing} without a CCLI number (add it in the song editor)` : ''}` : ''
}

function openUsageDialog() {
  if (!app.$('#usageTo').value) {
    const today = new Date()
    const start = new Date(today.getFullYear(), today.getMonth() - 6, today.getDate())
    app.$('#usageFrom').value = dayKey(start)
    app.$('#usageTo').value = dayKey(today)
  }
  renderUsage()
  app.ui.usageDialog.showModal()
}

function summaryFor(key, whatsapp = false) {
  const day = app.state.history[key]
  if (!day) return ''
  return summaryText(day, { churchName: app.churchName(), whatsapp, getVerses: (parsed, translation) => getPassageFor(parsed, translation) })
}

function getPassageFor(parsed, translation) {
  return isTranslationLoaded(translation) ? findPassage(parsed, translation).passage : []
}

async function renderSummary() {
  const key = app.$('#summaryDay').value
  const day = app.state.history[key]
  // Load every version used that day, so each passage's words can be included.
  await Promise.all([...new Set(day?.items.map(item => item.translation) || [])].map(id => loadTranslation(id).catch(() => {})))
  app.$('#summaryText').textContent = day ? summaryFor(key) : 'No passages have been shown yet.'
  app.$('#summaryStatus').textContent = day ? `${day.items.length} passage${day.items.length === 1 ? '' : 's'}` : ''
}

async function openSummary() {
  const days = Object.keys(app.state.history).sort().reverse()
  app.$('#summaryDay').innerHTML = days.length
    ? days.map(key => `<option value="${key}">${escapeHtml(formatDay(key))}</option>`).join('')
    : '<option value="">No passages yet</option>'
  await renderSummary()
  app.ui.summaryDialog.showModal()
}
