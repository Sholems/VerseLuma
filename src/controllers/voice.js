// Voice: listening for Bible references, judging how sure each detection is, handling spoken corrections, and
// keeping a log of what was heard and what VerseLuma did with it (and why).
import { createVoiceController } from '../voice-controller.js'
import { findPassage, loadTranslation } from '../bible.js'
import { escapeHtml } from '../html.js'
import { IGNORE_BELOW, averageWordConfidence, resolveBook, scoreDetection } from '../voice-confidence.js'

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
    voiceLog: { get: () => log, enumerable: true }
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

function withBook(reference, book) {
  return { ...reference, book, reference: reference.reference.replace(reference.book, book) }
}

const OUTCOME_LABELS = { live: 'Sent live', preview: 'On preview', held: 'Preview only', ignored: 'Ignored', rejected: 'Not shown', waiting: 'Waiting' }

function renderLog() {
  const list = app.$('#voiceLog')
  if (!list) return
  const recent = log.slice(0, 4)
  list.hidden = !recent.length
  list.innerHTML = recent.map((entry, index) => `
    <div class="voice-entry ${entry.outcome}">
      <span class="voice-ref">${escapeHtml(entry.reference || '—')}</span>
      ${entry.confidence ? `<span class="confidence ${entry.confidence.level}" title="${escapeHtml(entry.confidence.reasons.join('\n'))}">${entry.confidence.score}%</span>` : ''}
      <span class="voice-outcome" title="${escapeHtml(entry.why)}">${OUTCOME_LABELS[entry.outcome] || entry.outcome}</span>
      ${entry.outcome === 'ignored' && entry.parsed ? `<button type="button" class="link-button" data-voice-show="${index}" title="Put it on preview anyway">Show</button>` : ''}
    </div>`).join('') + '<button type="button" class="link-button voice-log-all" data-voice-log>Detection log…</button>'
}

function record(entry) {
  log.unshift({ time: new Date(), ...entry })
  if (log.length > LOG_LIMIT) log.length = LOG_LIMIT
  renderLog()
}

// A detection from the voice controller: judge it, then preview it, send it live, or hold it back.
async function handleDetection(found, { source, words = null, text = '' }) {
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
  const { parsed, passage } = findPassage(reference, app.state.translation)
  const key = parsed.reference
  // Partial speech repeats itself many times; only a finished phrase that repeats counts as "heard twice".
  const repeated = source === 'final' && log.some(entry => entry.key === key && entry.source === 'final' && Date.now() - entry.time < REPEAT_MS)
  if (!correction && key === app.previewReference()) return false
  const confidence = scoreDetection({ reference: parsed, meta, source, wordConfidence: averageWordConfidence(words, heardReference || meta.heard), context, correction, repeated, relative, resolvedBook })
  const base = { heard: text, reference: parsed.reference, parsed, key, book: parsed.book, confidence, source }

  if (!passage.length) {
    record({ ...base, outcome: 'rejected', why: `${parsed.reference} is not in ${translationName()}.` })
    return false
  }
  if (confidence.score < IGNORE_BELOW) {
    // Partial speech that is this unsure is not worth logging; it usually settles into something clearer.
    if (source !== 'partial') record({ ...base, outcome: 'ignored', why: `Too unsure to show (${confidence.score}%). ${confidence.reasons.filter(reason => reason.startsWith('-')).join('; ')}` })
    return false
  }
  const result = app.showVoiceDetection(parsed, { confidence, correction, sinceAutoLive: Date.now() - lastAutoLive })
  if (result.live && app.state.autoMode === 'automatic') lastAutoLive = Date.now()
  record({ ...base, outcome: result.live ? 'live' : result.held ? 'held' : 'preview', why: result.why })
  if (!result.live) showHeardCard(parsed.reference, confidence)
  return true
}

// The "Heard" card over the Preview monitor: what voice detection put on preview, waiting for the operator.
// It goes away by itself once that passage is live or something else is on preview.
let heardReference = ''
function showHeardCard(reference, confidence) {
  const card = app.$('#heardCard')
  if (!card) return
  heardReference = reference
  card.querySelector('[data-heard-ref]').textContent = reference
  const score = card.querySelector('[data-heard-score]')
  score.textContent = `${confidence.score}% sure`
  score.className = `confidence ${confidence.level}`
  const reason = card.querySelector('[data-heard-reason]')
  if (reason) {
    reason.textContent = confidence.reasons.slice(0, 2).join(' · ')
    reason.title = confidence.reasons.join('\n')
  }
  card.hidden = false
  card.classList.remove('arrive')
  void card.offsetWidth
  card.classList.add('arrive')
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
    if (event.target.closest('[data-heard-search]')) {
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

function openLogDialog() {
  const dialog = app.ui.voiceLogDialog
  dialog.querySelector('[data-voice-log-text]').textContent = logText() || 'Nothing has been detected yet. Start listening, then speak a Bible reference.'
  dialog.showModal()
}

export function setupVoice() {
  watchHeardCard()
  voice = createVoiceController({
    desktop: app.desktop,
    ui: app.ui,
    getCurrentPassage: () => app.show.preview?.parsed || app.show.live?.parsed,
    getPreviewReference: app.previewReference,
    normalizeReference: parsed => findPassage(parsed, app.state.translation).parsed.reference,
    onDetection: handleDetection,
    onListeningChange: () => {
      app.updateFollow()
      app.updateHealth?.()
    },
    onSamples: (samples, sampleRate) => app.followRecognizer.append(samples, sampleRate)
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
