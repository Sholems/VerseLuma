// Voice: listening for Bible references, judging how sure each detection is, handling spoken corrections, and
// keeping a log of what was heard and what VerseLuma did with it (and why).
import { createVoiceController } from '../voice-controller.js'
import { chapterCount, findPassage, loadTranslation, verseCount } from '../bible.js'
import { escapeHtml } from '../html.js'
import { IGNORE_BELOW, averageWordConfidence, resolveBook, scoreDetection } from '../voice-confidence.js'
import { findVoiceQuoteMatch } from '../voice-quote-matcher.js'
import { liveSlideForVerse } from '../voice-commands.js'
import { parseReference } from '../reference-parser.js'

let app = null
let voice
// The last detections (newest first), for the log and for spotting a reference heard twice.
const log = []
const LOG_LIMIT = 200
const REPEAT_MS = 30_000
// When a voice detection last went straight to the projector, so a quick correction can replace it there too.
let lastAutoLive = 0

export function register(context) {
  app = context
  Object.defineProperties(app, {
    voice: { get: () => voice, enumerable: true },
    voiceLog: { get: () => log, enumerable: true },
    voiceCommandHeard: { get: () => voiceCommandHeard, enumerable: true }
  })
}

// Books in use, most relevant first: the passage on screen, then recent detections, then today's scripture log.
function contextBooks() {
  const books = []
  const add = book => { if (book && !books.includes(book)) books.push(book) }
  add(app.show.preview?.parsed?.book)
  add(app.show.live?.parsed?.book)
  for (const entry of log) if (entry.outcome !== 'ignored') add(entry.book)
  const today = Object.values(app.state.history || {}).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]
  for (const item of [...(today?.items || [])].reverse()) add(item.parsed?.book)
  return books
}

// "Psalm one twenty one" is heard as Psalm 1:21, which does not exist; read it as Psalm 121.
function runTogetherChapter(reference) {
  const { book, chapter, startVerse, endVerse } = reference
  if (!startVerse || (endVerse && endVerse !== startVerse) || startVerse < 10) return reference
  const joined = Number(`${chapter}${startVerse}`)
  if (verseCount(book, chapter, app.state.translation) >= startVerse) return reference
  if (joined > (chapterCount(book, app.state.translation) || 0)) return reference
  return { ...reference, chapter: joined, startVerse: null, endVerse: null, reference: `${book} ${joined}` }
}

// Other likely meanings, for one-click correction on the Heard card: other books that sound the same, and the
// last different passages heard.
function alternativesFor(parsed, meta = {}) {
  const options = []
  const add = (label, value) => { if (label && label !== parsed.reference && !options.some(option => option.label === label)) options.push({ label, value }) }
  for (const candidate of meta.candidates || []) {
    const book = candidate.canonical || candidate.book || candidate
    if (typeof book === 'string' && book !== parsed.book) add(parsed.reference.replace(parsed.book, book), { ...parsed, book, reference: parsed.reference.replace(parsed.book, book) })
  }
  for (const entry of log) if (entry.parsed && entry.outcome !== 'rejected') add(entry.reference, entry.parsed)
  return options.slice(0, 3)
}

// The accuracy report: what voice detection did in this session.
export function voiceReport(entries = log) {
  const shown = entries.filter(entry => ['live', 'preview', 'held'].includes(entry.outcome))
  const corrected = entries.filter(entry => entry.corrected).length
  const ignored = entries.filter(entry => entry.outcome === 'ignored').length
  const paused = entries.filter(entry => entry.outcome === 'paused').length
  const timed = entries.filter(entry => typeof entry.latency === 'number')
  const latency = timed.length ? Math.round(10 * timed.reduce((sum, entry) => sum + entry.latency, 0) / timed.length) / 10 : null
  return { detected: shown.length, live: entries.filter(entry => entry.outcome === 'live').length, corrected, ignored, paused, latency, accuracy: shown.length ? Math.round(100 * (shown.length - corrected) / shown.length) : null }
}

function withBook(reference, book) {
  return { ...reference, book, reference: reference.reference.replace(reference.book, book) }
}

const OUTCOME_LABELS = { live: 'Sent live', preview: 'On preview', held: 'Preview only', ignored: 'Ignored', rejected: 'Not shown', waiting: 'Waiting', moved: 'Moved', suggested: 'Asked' }

function renderLog() {
  const list = app.$('#voiceLog')
  if (!list) return
  const recent = log.slice(0, 4)
  list.hidden = !recent.length
  list.innerHTML = recent.map((entry, index) => `
    <div class="voice-entry ${entry.outcome}">
      <span class="voice-ref">${escapeHtml(entry.reference || '—')}</span>
      ${entry.confidence ? `<span class="confidence ${entry.confidence.level}" title="${escapeHtml(entry.confidence.reasons.join('\n'))}">${entry.confidence.score}%</span>` : ''}
      <span class="voice-outcome" title="${escapeHtml(entry.why)}">${OUTCOME_LABELS[entry.outcome] || entry.outcome}${typeof entry.latency === 'number' ? ` · ${entry.latency.toFixed(1)} s` : ''}</span>
      ${entry.outcome === 'ignored' && entry.parsed ? `<button type="button" class="link-button" data-voice-show="${index}" title="Put it on preview anyway">Show</button>` : ''}
    </div>`).join('') + '<button type="button" class="link-button voice-log-all" data-voice-log>Detection log…</button>'
}

function record(entry) {
  log.unshift({ time: new Date(), ...entry })
  if (log.length > LOG_LIMIT) log.length = LOG_LIMIT
  renderLog()
}

// A detection from the voice controller: judge it, then preview it, send it live, or hold it back.
async function handleDetection(found, { source, words = null, text = '', engine = 'whisper', mode = engine, heardAt = Date.now() }) {
  if (!found) return false
  if (found.waiting) {
    if (source === 'final') record({ heard: text, reference: found.heard, outcome: 'waiting', why: 'Heard a chapter; waiting to see if a verse follows.' })
    return false
  }
  let { reference } = found
  const { meta = {}, correction = false, relative = false, heardReference = '' } = found
  const context = { books: contextBooks() }
  let resolvedBook = null
  if (meta.candidates?.length > 1) {
    resolvedBook = resolveBook(meta.candidates, context)
    if (resolvedBook.book !== reference.book) reference = withBook(reference, resolvedBook.book)
  }
  await loadTranslation(app.state.translation).catch(() => {})
  reference = runTogetherChapter(reference)
  const { parsed, passage } = findPassage(reference, app.state.translation)
  const key = parsed.reference
  if (handleWithinLive(parsed, found, { source, text })) return true
  // Partial speech repeats itself many times; only a finished phrase that repeats counts as "heard twice".
  const confirmsPreview = ['whisper', 'deepgram'].includes(engine) && key === app.previewReference()
  const repeated = source === 'final' && (confirmsPreview || log.some(entry => entry.key === key && entry.source === 'final' && Date.now() - entry.time < REPEAT_MS))
  if (!correction && key === app.previewReference() && !confirmsPreview) return false
  const confidence = scoreDetection({ reference: parsed, meta, source, wordConfidence: averageWordConfidence(words, heardReference || meta.heard), context, correction, repeated, relative, resolvedBook, engine })
  const requiresConfirmation = Boolean(found.quote)
  const base = { heard: text, reference: parsed.reference, parsed, key, book: parsed.book, confidence, source, engine, mode, alternatives: alternativesFor(parsed, meta) }

  if (!passage.length) {
    record({ ...base, outcome: 'rejected', why: `${parsed.reference} is not in ${translationName()}.` })
    return false
  }
  if (confidence.score < IGNORE_BELOW) {
    // Partial speech that is this unsure is not worth logging; it usually settles into something clearer.
    if (source !== 'partial') record({ ...base, outcome: 'ignored', why: `Too unsure to show (${confidence.score}%). ${confidence.reasons.filter(reason => reason.startsWith('-')).join('; ')}` })
    return false
  }
  const result = app.showVoiceDetection(parsed, { confidence, correction, sinceAutoLive: Date.now() - lastAutoLive, requiresConfirmation })
  if (result.live && app.state.autoMode === 'automatic') lastAutoLive = Date.now()
  // Heard → on screen: now if it went live, or after the countdown.
  const latency = result.live ? (Date.now() - heardAt) / 1000 : result.seconds ? (Date.now() - heardAt) / 1000 + result.seconds : null
  record({ ...base, latency, outcome: result.live ? 'live' : result.held ? 'held' : 'preview', why: result.why + (latency !== null ? ` Heard → on screen ≈ ${latency.toFixed(1)} s.` : '') })
  if (!result.live) showHeardCard(parsed.reference, confidence, found.quote ? quoteAlternatives(meta) : base.alternatives, found.quote ? meta.quote : null)
  if (found.quote && !result.live) log[0].outcome = 'suggested'
  return true
}

// A verse of the passage already live: "go back to verse 16" moves to its slide instead of starting a new
// passage, and a live passage being read aloud is not mistaken for a quotation of something new.
function handleWithinLive(parsed, found, { source, text }) {
  const live = app.show.live
  if (!live || live.kind !== 'scripture' || app.show.mode !== 'content') return false
  const single = parsed.startVerse && (!parsed.endVerse || parsed.endVerse === parsed.startVerse)
  const index = single ? liveSlideForVerse(live, parsed) : -1
  if (found.quote) {
    // Reading the passage on screen (or the verse that reading on adds) is Auto-follow's job.
    const last = live.slides.at(-1)?.verses?.at(-1)?.number
    const sameChapter = live.parsed?.book === parsed.book && live.parsed?.chapter === parsed.chapter
    return index >= 0 || (sameChapter && parsed.startVerse === last + 1)
  }
  if (index < 0 || source === 'partial') return false
  if (index !== live.index) app.show.setLiveIndex(index)
  record({ heard: text, reference: parsed.reference, parsed, key: parsed.reference, book: parsed.book, source, outcome: 'moved', why: `${parsed.reference} is in the passage on screen, so the live slide moved to it.` })
  return true
}

// Other verses the quotation could be, for one-click correction.
function quoteAlternatives(meta) {
  return (meta.quote?.alternatives || []).map(label => ({ label, value: parseReference(label) })).filter(option => option.value)
}

// Spoken navigation ("read on", "previous verse"), for the log.
function voiceCommandHeard(text, command, moved) {
  const live = app.show.live
  const reference = live?.slides?.[live.index]?.reference || live?.title || ''
  record({ heard: text, reference, outcome: 'moved', why: moved ? `Heard "${command.action === 'next' ? 'next verse' : 'previous verse'}".` : 'Heard a command, but there was nowhere to move.' })
}

// The "Heard" card over the Preview monitor: what voice detection put on preview, waiting for the operator.
// It goes away by itself once that passage is live or something else is on preview.
let heardReference = ''
let heardAlternatives = []
function showHeardCard(reference, confidence, alternatives = [], quote = null) {
  const card = app.$('#heardCard')
  if (!card) return
  heardReference = reference
  // A quotation without a reference is offered as a question: "Is this John 3:16?" with the verse to compare.
  card.classList.toggle('quote', Boolean(quote))
  card.querySelector('.heard-text small').textContent = quote ? 'Sounds like a quotation' : 'Heard'
  card.querySelector('[data-heard-ref]').textContent = quote ? `Is this ${reference}?` : reference
  card.querySelector('[data-heard-live]').firstChild.textContent = quote ? 'Yes, show it ' : 'Go live '
  card.querySelector('[data-heard-dismiss]').setAttribute('aria-label', quote ? 'No, hide' : 'Hide')
  const score = card.querySelector('[data-heard-score]')
  score.textContent = `${confidence.score}% sure`
  score.className = `confidence ${confidence.level}`
  const reason = card.querySelector('[data-heard-reason]')
  if (reason) {
    reason.textContent = quote ? `“${shorten(quote.text, 90)}”` : confidence.reasons.slice(0, 2).join(' · ')
    reason.title = confidence.reasons.join('\n')
  }
  heardAlternatives = alternatives
  const box = card.querySelector('[data-heard-alternatives]')
  if (box) box.innerHTML = alternatives.length ? `<small>Or:</small>${alternatives.map((option, index) => `<button type="button" class="link-button" data-heard-alt="${index}">${escapeHtml(option.label)}</button>`).join('')}` : ''
  card.hidden = false
  card.classList.remove('arrive')
  void card.offsetWidth
  card.classList.add('arrive')
}

function shorten(text, length) {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  return value.length > length ? `${value.slice(0, length).replace(/\s+\S*$/, '')}…` : value
}

function hideHeardCard() {
  const card = app.$('#heardCard')
  if (card) card.hidden = true
  heardReference = ''
}

function watchHeardCard() {
  const card = app.$('#heardCard')
  if (!card) return
  card.addEventListener('click', event => {
    const alt = event.target.closest('[data-heard-alt]')
    if (alt) {
      const option = heardAlternatives[Number(alt.dataset.heardAlt)]
      // The operator chose another passage: count the detection as corrected, for the accuracy report.
      const entry = log.find(item => item.reference === heardReference)
      if (entry) entry.corrected = true
      if (option?.value) app.showDetected(option.value)
      hideHeardCard()
      return
    }
    if (event.target.closest('[data-heard-search]')) {
      const entry = log.find(item => item.reference === heardReference)
      if (entry) entry.corrected = true
      app.scripture?.focusSearch?.(heardReference)
      hideHeardCard()
      return
    }
    if (event.target.closest('[data-heard-live]')) app.goLive()
    if (event.target.closest('[data-heard-live], [data-heard-dismiss]')) hideHeardCard()
  })
  // Watch the monitor headings: the card stays only while its passage is on preview and not yet live.
  const check = () => {
    if (!heardReference) return
    const preview = app.$('#detectedReference').textContent
    const live = app.$('#liveReference').textContent
    if (!preview.startsWith(heardReference) || live.startsWith(heardReference)) hideHeardCard()
  }
  const observer = new MutationObserver(check)
  for (const id of ['#detectedReference', '#liveReference']) observer.observe(app.$(id), { childList: true, characterData: true, subtree: true })
}

function translationName() {
  return app.state.translation ? app.state.translation.toUpperCase() : 'this Bible'
}

function logText() {
  return log.map(entry => [
    entry.time.toLocaleTimeString(),
    entry.reference || '—',
    entry.confidence ? `${entry.confidence.score}% (${entry.confidence.level})` : '',
    OUTCOME_LABELS[entry.outcome] || entry.outcome,
    entry.why,
    entry.heard ? `heard: "${entry.heard}"` : '',
    entry.confidence?.reasons.length ? `why: ${entry.confidence.reasons.join(', ')}` : ''
  ].filter(Boolean).join(' · ')).join('\n')
}

function reportText() {
  const report = voiceReport()
  if (!report.detected && !report.ignored) return ''
  return `This session: ${report.detected} passage${report.detected === 1 ? '' : 's'} detected · ${report.live} sent live · ${report.corrected} corrected by you · ${report.ignored} ignored as unsure${report.paused ? ` · ${report.paused} skipped during songs` : ''}${report.accuracy !== null ? ` · about ${report.accuracy}% right first time` : ''}${report.latency !== null ? ` · heard → on screen ≈ ${report.latency} s on average` : ''}`
}

function openLogDialog() {
  const dialog = app.ui.voiceLogDialog
  const summary = reportText()
  dialog.querySelector('[data-voice-log-text]').textContent = (summary ? `${summary}

` : '') + (logText() || 'Nothing has been detected yet. Start listening, then speak a Bible reference.')
  dialog.showModal()
}

export function setupVoice() {
  watchHeardCard()
  voice = createVoiceController({
    desktop: app.desktop,
    ui: app.ui,
    // "Verse 31" belongs to the passage being read (live), not to a suggestion waiting on preview.
    getCurrentPassage: () => (app.show.live?.kind === 'scripture' && app.show.mode === 'content' ? app.show.live.parsed : null) || app.show.preview?.parsed || app.show.live?.parsed,
    getPreviewReference: app.previewReference,
    normalizeReference: parsed => findPassage(parsed, app.state.translation).parsed.reference,
    findQuoteMatch: text => findVoiceQuoteMatch(text, { translation: app.state.translation }),
    onDetection: handleDetection,
    onListeningChange: () => {
      app.updateFollow()
      app.updateHealth?.()
    },
    onTranscript: (text, final) => app.hearFollowTranscript(text, final)
  })

  app.$('#voiceLog').addEventListener('click', event => {
    if (event.target.closest('[data-voice-log]')) return openLogDialog()
    const index = event.target.closest('[data-voice-show]')?.dataset.voiceShow
    const entry = index !== undefined ? log[Number(index)] : null
    if (entry?.parsed) app.showDetected(entry.parsed)
  })
  app.ui.voiceLogDialog.addEventListener('click', event => {
    if (event.target.closest('[data-close]')) app.ui.voiceLogDialog.close()
    if (event.target.closest('[data-voice-log-copy]')) navigator.clipboard?.writeText(logText()).then(() => app.showToast('Detection log copied.')).catch(() => {})
  })
}
