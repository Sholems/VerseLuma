import { DEFAULT_TRANSLATION, findPassage, getChapter, isTranslationLoaded, listTranslations, loadTranslation, neighbouringVerses, translationInfo } from './bible.js'
import { sendToOutput, onOutputControl } from './presenter.js'
import { ShowController } from './show-controller.js'
import { normalizeServices } from './service.js'
import { shouldRecover } from './session.js'
import { readStore } from './storage.js'
import { createStage } from './stage.js'
import { sectionShortcut, shortcutAction } from './shortcuts.js'
import { normalizeStyle, resolveBackground } from './look.js'
import { brandingForScreen, logoUrl, normalizeBranding, readBranding, saveBranding } from './branding.js'
import { normalizeAnnouncements } from './announcements.js'
import { mergeStarterHymns } from './starter-hymns.js'
import { normalizeLooks, styleForLook } from './looks.js'
import { normalizeUsage } from './song-usage.js'
import topbarLogo from './assets/logo-topbar.png'
import { escapeHtml } from './html.js'
import { operatorLayout } from './operator-layout.js'
import * as songs from './controllers/songs.js'
import * as service from './controllers/service.js'
import * as scripture from './controllers/scripture.js'
import * as design from './controllers/design.js'
import * as outputs from './controllers/outputs.js'
import * as liveTools from './controllers/live-tools.js'
import * as toast from './controllers/toast.js'
import * as palette from './controllers/palette.js'
import * as records from './controllers/records.js'
import * as recovery from './controllers/recovery.js'
import * as sharing from './controllers/sharing.js'
import * as conference from './controllers/conference.js'
import * as links from './controllers/links.js'
import * as midi from './controllers/midi.js'
import * as follow from './controllers/follow.js'
import * as media from './controllers/media.js'
import * as updates from './controllers/updates.js'
import * as members from './controllers/members.js'
import * as voice from './controllers/voice.js'
import * as stageTools from './controllers/stage.js'
import * as lowerThirds from './controllers/lower-thirds.js'

// ——— The shared app: how the controllers in src/controllers/ reach each other and this file ———
// Every property is a live getter, so values created later in start-up are always current.
const app = {}
Object.defineProperties(app, {
  $: { get: () => $, enumerable: true },
  LOOKS_STORAGE_KEY: { get: () => LOOKS_STORAGE_KEY, enumerable: true },
  RECENT_STORAGE_KEY: { get: () => RECENT_STORAGE_KEY, enumerable: true },
  STYLE_STORAGE_KEY: { get: () => STYLE_STORAGE_KEY, enumerable: true },
  TRANSLATION_STORAGE_KEY: { get: () => TRANSLATION_STORAGE_KEY, enumerable: true },
  askChoice: { get: () => askChoice, enumerable: true },
  askText: { get: () => askText, enumerable: true },
  desktop: { get: () => desktop, enumerable: true },
  goLive: { get: () => goLive, enumerable: true },
  itemHeading: { get: () => itemHeading, enumerable: true },
  previewItem: { get: () => previewItem, enumerable: true },
  previewReference: { get: () => previewReference, enumerable: true },
  refreshShow: { get: () => refreshShow, enumerable: true },
  rememberVersion: { get: () => rememberVersion, enumerable: true },
  servicePanel: { get: () => servicePanel, set: value => { servicePanel = value }, enumerable: true },
  show: { get: () => show, enumerable: true },
  showDetected: { get: () => showDetected, enumerable: true },
  payloadFor: { get: () => payloadFor, enumerable: true },
  showVoiceDetection: { get: () => showVoiceDetection, enumerable: true },
  songsPanel: { get: () => songsPanel, set: value => { songsPanel = value }, enumerable: true },
  state: { get: () => state, enumerable: true },
  ui: { get: () => ui, enumerable: true }
})
songs.register(app)
service.register(app)
scripture.register(app)
design.register(app)
voice.register(app)
stageTools.register(app)
lowerThirds.register(app)
outputs.register(app)
liveTools.register(app)
toast.register(app)
palette.register(app)
records.register(app)
recovery.register(app)
sharing.register(app)
conference.register(app)
links.register(app)
midi.register(app)
follow.register(app)
media.register(app)
updates.register(app)
members.register(app)


const desktop = window.spokenWordDesktop
const STYLE_STORAGE_KEY = 'spoken-word-style'
const RECENT_STORAGE_KEY = 'spoken-word-recent'
const TRANSLATION_STORAGE_KEY = 'spoken-word-translation'
const LOOKS_STORAGE_KEY = 'spoken-word-looks'


function readStoredLooks() {
  try { return normalizeLooks(JSON.parse(localStorage.getItem(LOOKS_STORAGE_KEY))) } catch { return [] }
}
const RECENT_VERSIONS_KEY = 'spoken-word-recent-versions'

// The versions used most recently are loaded in the background at start-up, so switching to them is instant.
function readRecentVersions() {
  try {
    const ids = JSON.parse(localStorage.getItem(RECENT_VERSIONS_KEY))
    return Array.isArray(ids) ? ids.filter(id => typeof id === 'string').slice(0, 4) : []
  } catch { return [] }
}

function rememberVersion(id) {
  const ids = [id, ...readRecentVersions().filter(other => other !== id)].slice(0, 4)
  try { localStorage.setItem(RECENT_VERSIONS_KEY, JSON.stringify(ids)) } catch {}
}

function readStoredRecent() {
  try {
    const entries = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY))
    return Array.isArray(entries) ? entries.filter(entry => entry?.parsed?.reference).slice(0, 12) : []
  } catch { return [] }
}

function readStoredStyle() {
  try { return JSON.parse(localStorage.getItem(STYLE_STORAGE_KEY)) } catch { return null }
}

const style = normalizeStyle(readStoredStyle(), { legacyTheme: localStorage.getItem('spoken-word-theme') })

const state = {
  style,
  translation: localStorage.getItem(TRANSLATION_STORAGE_KEY) || DEFAULT_TRANSLATION,
  recent: readStoredRecent(),
  songs: [],
  announcements: normalizeAnnouncements(null),
  services: normalizeServices(null),
  previewEntryId: null,
  liveEntryId: null,
  mediaBackgrounds: [],
  autoMode: localStorage.getItem('spoken-word-auto') || 'smart',
  branding: readBranding(),
  projectorOpen: false,
  alert: null,
  screenCountdown: null,
  stageOpen: false,
  stageMessage: null,
  stageTimer: null,
  screens: app.readScreens(),
  history: {},
  sharing: false,
  followEnabled: localStorage.getItem('spoken-word-follow') === '1',
  stageChords: { show: false, key: '' },
  looks: readStoredLooks(),
  stream: lowerThirds.readStoredStreamSettings(),
  lowerThirdVisible: true,
  nameTitle: null,
  lowerThirdLibrary: lowerThirds.readStoredLibrary(),
  stageSettings: stageTools.readStoredStageSettings(),
  conference: conference.readStoredConferenceSettings(),
  streamOpen: false,
  usage: normalizeUsage(null),
  videoKey: null,
  videoPlaying: false,
  videoCommand: null,
  loop: null,
  update: null,
  members: [],
  textTemplates: [],
  liveOrigin: 0,
  restoring: false
}

// The layout lives in operator-layout.js; behaviour is attached below.
document.querySelector('#app').innerHTML = operatorLayout({ desktop, topbarLogo })

const $ = selector => document.querySelector(selector)

// The operator screen fills the window and never scrolls as a whole (panels scroll inside it). If focusing a
// control ever scrolls the page, put it back straight away rather than leaving the layout shifted.
window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0) })

const ui = {
  listenButton: $('#listenButton'), listenBadge: $('#listenBadge'), transcript: $('#transcript'),
  detectedReference: $('#detectedReference'), liveReference: $('#liveReference'),
  previewMeta: $('#previewMeta'), liveMeta: $('#liveMeta'), liveTally: $('#liveTally'),
  displayButton: $('#displayButton'), countdown: $('#countdown'), autoMode: $('#autoMode'),
  audioInput: $('#audioInput'), audioStatus: $('#audioStatus'), audioLevel: $('#audioLevel'), audioLevelMini: $('#audioLevelMini'),
  audioMeter: $('#audioMeter'), testAudio: $('#testAudio'), refreshAudio: $('#refreshAudio'),
  slideStrip: $('#slideStrip'), outputStatus: $('#outputStatus'), projectorDot: $('#projectorDot'),
  engine: $('#engine'), accent: $('#accent'), soundCheck: $('#soundCheck'), shortcutsDialog: $('#shortcutsDialog'), versionsDialog: $('#versionsDialog'), alertDialog: $('#alertDialog'), countdownDialog: $('#countdownDialog'), loopDialog: $('#loopDialog'), summaryDialog: $('#summaryDialog'), phoneDialog: $('#phoneDialog'),
  choiceDialog: $('#choiceDialog'), arrangementDialog: $('#arrangementDialog'), printDialog: $('#printDialog'), usageDialog: $('#usageDialog'),
  stageDialog: $('#stageDialog'), screensDialog: $('#screensDialog'), songDialog: $('#songDialog'), textDialog: $('#textDialog'), migrationDialog: $('#migrationDialog'), inputDialog: $('#inputDialog'), conferenceDialog: $('#conferenceDialog'), voiceLogDialog: $('#voiceLogDialog'), itemOptionsDialog: $('#itemOptionsDialog'), addToService: $('#addToService')
}
ui.autoMode.value = state.autoMode

let inputDialogResolve = null

function askText({ title, label, value = '', hint = '', confirm = 'Save', type = 'text', min, max, required = true }) {
  const input = $('#inputDialogValue')
  $('#inputDialogTitle').textContent = title
  $('#inputDialogLabel').textContent = label
  $('#inputDialogSubmit').textContent = confirm
  $('#inputDialogHint').textContent = hint
  $('#inputDialogHint').hidden = !hint
  input.type = type
  input.required = required
  input.value = String(value)
  for (const attribute of ['min', 'max']) input.removeAttribute(attribute)
  if (min !== undefined) input.min = String(min)
  if (max !== undefined) input.max = String(max)
  const result = new Promise(resolve => { inputDialogResolve = resolve })
  ui.inputDialog.showModal()
  input.focus({ preventScroll: true })
  input.select()
  return result
}

$('#inputDialogForm').addEventListener('submit', event => {
  event.preventDefault()
  const resolve = inputDialogResolve
  inputDialogResolve = null
  const value = $('#inputDialogValue').value
  ui.inputDialog.close()
  resolve?.(value)
})
ui.inputDialog.addEventListener('close', () => {
  const resolve = inputDialogResolve
  inputDialogResolve = null
  resolve?.(null)
})

let choiceDialogResolve = null

function askChoice({ title, label, options, value = '', hint = '', confirm = 'Save' }) {
  const select = $('#choiceDialogValue')
  $('#choiceDialogTitle').textContent = title
  $('#choiceDialogLabel').textContent = label
  $('#choiceDialogSubmit').textContent = confirm
  $('#choiceDialogHint').textContent = hint
  $('#choiceDialogHint').hidden = !hint
  select.innerHTML = options.map(([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join('')
  select.value = value
  const result = new Promise(resolve => { choiceDialogResolve = resolve })
  ui.choiceDialog.showModal()
  select.focus({ preventScroll: true })
  return result
}

$('#choiceDialogForm').addEventListener('submit', event => {
  event.preventDefault()
  const resolve = choiceDialogResolve
  choiceDialogResolve = null
  const value = $('#choiceDialogValue').value
  ui.choiceDialog.close()
  resolve?.(value)
})
ui.choiceDialog.addEventListener('close', () => {
  const resolve = choiceDialogResolve
  choiceDialogResolve = null
  resolve?.(null)
})
for (const dialog of [ui.choiceDialog, ui.arrangementDialog, ui.printDialog, ui.usageDialog]) {
  for (const button of dialog.querySelectorAll('[data-close]')) button.addEventListener('click', () => dialog.close())
}

// Adaptive Readability reports how readable each monitor's slide is.
const READABILITY_LABELS = { good: 'Easy to read', fair: 'Readable', poor: 'Hard to read' }

function showReadability(badge, report) {
  badge.hidden = !report
  if (!report) return
  badge.className = `readability-badge ${report.level}`
  badge.textContent = `${READABILITY_LABELS[report.level]}${report.overflow ? ' · too long' : ''}`
  badge.title = [`Contrast ${report.contrast.toFixed(1)}:1 (projectors need about 7:1)${report.adjusted ? ' — Adaptive Readability adjusted the colour, outline or dimming.' : ''}`, ...report.warnings].join('\n')
}

const previewStage = createStage($('#previewScreen'), {
  aspect: 16 / 9,
  playVideo: false,
  onReadability: report => {
    showReadability($('#previewReadability'), report)
    // The Design panel is created further down; the first report can arrive before it exists.
    try { app.design.setReadability(report) } catch {}
  }
})
const liveStage = createStage($('#liveScreen'), { aspect: 16 / 9, playVideo: false, onReadability: report => showReadability($('#liveReadability'), report) })

$('#projectorSim').addEventListener('click', event => {
  const on = !$('#previewScreen').classList.contains('projector-sim')
  for (const screen of [$('#previewScreen'), $('#liveScreen')]) screen.classList.toggle('projector-sim', on)
  event.currentTarget.setAttribute('aria-pressed', String(on))
  event.currentTarget.classList.toggle('active', on)
})

// ——— Preview and live ———

const show = new ShowController({
  versesPerSlide: state.style.versesPerSlide,
  maxLines: state.style.maxLines,
  onChange: change => refreshShow(change),
  readOn: (item, direction) => neighbouringVerses(item.parsed, direction, 1, item.translation),
  parallel: (parsed, translation, numbers) => parallelVerses(parsed, translation, numbers)
})

// The second version shown beside scripture, when one is chosen in Design and it differs from the passage's own.
function parallelVerses(parsed, translation, numbers) {
  const second = state.style.secondVersion
  if (!second || second === translation || !isTranslationLoaded(second)) return null
  const verses = getChapter(parsed.book, parsed.chapter, second).filter(verse => numbers.includes(verse.number))
  return { abbreviation: translationInfo(second).abbreviation, verses }
}

// The design an item is shown with: its own look if it has one, otherwise the Design tab's.
function styleFor(item) {
  return styleForLook(state.style, state.looks, item?.lookId)
}

function payloadFor(mode, slide, translation, item = null) {
  const style = mode === 'content' ? styleFor(item) : state.style
  return {
    mode,
    slide: slide ? { ...slide, translation: slide.kind === 'scripture' ? translationInfo(translation).abbreviation : undefined } : null,
    style,
    background: resolveBackground(style.backgroundId, state.mediaBackgrounds),
    branding: brandingForScreen(state.branding),
    alert: state.alert,
    countdown: state.screenCountdown,
    corner: state.loop?.corner && show.live?.key === state.loop.key ? state.loop.corner : null,
    stream: state.stream,
    video: state.videoCommand
  }
}

function previewReference() {
  return show.preview?.parsed.reference
}

function slideCountLabel(item) {
  return item && item.slides.length > 1 ? `Slide ${item.index + 1} of ${item.slides.length}` : ''
}

// The Songs and Service panels are created further down; refreshShow may run before then.
let songsPanel = null
let servicePanel = null

function slideTitle(slide) {
  return slide.kind === 'scripture' ? slide.reference : slide.label
}

function slideText(slide) {
  if (slide.kind === 'lyrics') return slide.lines.map(escapeHtml).join('<br>')
  if (slide.kind === 'text' || slide.kind === 'giving') return escapeHtml(slide.body).replace(/\n/g, '<br>')
  if (slide.kind === 'connect') return slide.links.map(link => `${escapeHtml(link.name)}: ${escapeHtml(link.text)}`).join('<br>') || 'No links yet'
  if (slide.kind === 'points') {
    return slide.points.map((point, index) => `${index + 1}. ${point.parts.map(part => part.blank && !point.revealed ? '_____' : escapeHtml(part.text)).join('')}`).join('<br>')
  }
  if (slide.kind === 'image' || slide.kind === 'video') return `<img class="slide-thumb" src="${slide.url}" alt="" onerror="this.remove()">${slide.kind === 'video' ? '<em>Video</em>' : ''}`
  return slide.verses.map(verse => `<sup>${verse.number}</sup>${escapeHtml(verse.text)}`).join(' ')
}

function itemHeading(item) {
  if (!item) return ''
  return item.kind === 'scripture' ? `${item.parsed.reference} · ${translationInfo(item.translation).abbreviation}` : item.title
}

function renderSlideStrip() {
  const item = show.preview
  if (!item) return
  const liveIndex = show.previewIsLive() && show.mode === 'content' ? show.live.index : -1
  ui.slideStrip.innerHTML = item.slides.map(slide => {
    const classes = ['slide-card', `kind-${slide.kind}`, slide.index === item.index ? 'selected' : '', slide.index === liveIndex ? 'on-air' : ''].filter(Boolean).join(' ')
    return `<button type="button" class="${classes}" data-slide="${slide.index}" aria-label="${escapeHtml(slideTitle(slide))}">
      <span class="slide-card-head"><b>${slide.index + 1}</b><span>${escapeHtml(slideTitle(slide))}</span>${slide.index === liveIndex ? '<i>Live</i>' : ''}</span>
      <span class="slide-card-text">${slideText(slide)}</span>
    </button>`
  }).join('')
  ui.slideStrip.querySelector('.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

let advanceTimer = null
function refreshShow(change) {
  if (change === 'preview' || change === 'live') {
    const slide = show.previewSlide
    previewStage.render({ ...payloadFor(slide ? 'content' : 'clear', slide, show.preview?.translation, show.preview), alert: null })
    app.renderSectionJumps()
    renderVoiceConfidence()
    ui.detectedReference.textContent = show.preview ? itemHeading(show.preview) : 'Nothing on preview'
    ui.previewMeta.textContent = slideCountLabel(show.preview)
    ui.displayButton.disabled = !show.preview
    ui.addToService.disabled = !show.preview
    renderSlideStrip()
    servicePanel?.render()
    songsPanel?.render()
    app.saveSession()
  }
  if (change === 'live') {
    app.updateVideoControls()
    app.updateFollow()
    // Private (stage only) and livestream-only slides leave the projector on the background.
    const payload = app.isPrivateLive() || app.isStreamOnlyLive()
      ? payloadFor('clear', null, null, null)
      : payloadFor(show.mode, show.mode === 'content' ? show.liveSlide : null, show.live?.translation, show.live)
    liveStage.render(payload)
    payload.lowerThird = app.lowerThirdMessage()
    sendToOutput(payload)
    lowerThirds.refreshLowerThirdPreview()
    app.sendStage()
    const labels = { black: 'Black screen', clear: 'Background only', logo: 'Logo screen', countdown: 'Countdown' }
    const liveSlide = show.liveSlide
    ui.liveReference.textContent = show.mode !== 'content' ? labels[show.mode]
      : liveSlide.kind === 'scripture' ? liveSlide.reference
        : liveSlide.label && liveSlide.label !== show.live.title ? `${show.live.title} — ${liveSlide.label}` : show.live.title
    if (app.isPrivateLive()) ui.liveReference.textContent += ' · stage display only'
    ui.liveMeta.textContent = show.mode === 'content' ? slideCountLabel(show.live) : ''
    ui.liveTally.classList.toggle('on-air', show.mode === 'content')
    for (const button of document.querySelectorAll('.mode-button')) button.classList.toggle('active', button.dataset.mode === show.mode)
    $('#previousSlide').disabled = !show.live || show.live.index === 0
    $('#nextSlide').disabled = !show.live || (show.live.kind !== 'scripture' && show.live.index >= show.live.slides.length - 1)
    // Voice detection rests while a song is on the projector (Design option, on by default).
    app.voice?.setPaused?.(show.mode === 'content' && show.live?.kind === 'song' && $('#pauseDuringSongs')?.checked !== false)
    // Slides that move on by themselves (celebrations): after their time, the next one; the last one stays.
    clearTimeout(advanceTimer)
    if (show.mode === 'content' && liveSlide?.advance && show.live.index < show.live.slides.length - 1) {
      const key = `${show.live.key}|${show.live.index}`
      advanceTimer = setTimeout(() => { if (`${show.live?.key}|${show.live?.index}` === key && show.mode === 'content') show.step(1) }, liveSlide.advance * 1000)
    }
    // Sending anything else live ends the pre-service loop.
    if (state.loop && show.live?.key !== state.loop.key) app.stopLoop()
    app.logLiveScripture()
    app.logLiveSong()
    app.saveSession()
    app.sendWeb()
  }
}

function showDetected(found, translation = state.translation) {
  if (!found) return false
  const { parsed, passage } = findPassage(found, translation)
  if (!passage.length) return false
  app.cancelCountdown()
  state.previewEntryId = null
  state.previewVoice = null
  show.setScripture(parsed, passage, translation)
  if (state.autoMode === 'automatic') goLive()
  if (state.autoMode === 'countdown') app.startCountdown()
  if (state.autoMode === 'smart') app.startCountdown(3)
  return true
}

// A reference heard by voice, already judged (see controllers/voice.js). Only a confident detection follows the
// "send live" setting; anything less goes to preview for the operator to check. A correction spoken soon after
// a detection went live replaces it on the projector too.
function showVoiceDetection(found, { confidence, correction = false, sinceAutoLive = Infinity }) {
  const { parsed, passage } = findPassage(found, state.translation)
  if (!passage.length) return { live: false, held: false, why: 'That verse is not in this version.' }
  app.cancelCountdown()
  state.previewEntryId = null
  show.setScripture(parsed, passage, state.translation)
  state.previewVoice = { key: show.preview.key, confidence, correction }
  refreshShow('preview')
  if (correction && sinceAutoLive < 30_000 && state.autoMode !== 'confirm') {
    goLive()
    return { live: true, held: false, why: 'The speaker corrected themselves, so the projector was corrected too.' }
  }
  if (state.autoMode === 'confirm') return { live: false, held: false, why: 'Waiting for you to send it live.' }
  if (confidence.level !== 'high') return { live: false, held: true, why: `${confidence.level === 'medium' ? 'Fairly sure' : 'Unsure'} (${confidence.score}%), so it waits on preview for you to check.` }
  if (state.autoMode === 'automatic') {
    goLive()
    return { live: true, held: false, why: `Sure (${confidence.score}%), so it went straight to the projector.` }
  }
  app.startCountdown(state.autoMode === 'smart' ? 3 : undefined)
  return { live: false, held: false, why: 'Going live after the countdown.' }
}

// The confidence of a voice detection on the preview monitor.
function renderVoiceConfidence() {
  const badge = $('#voiceConfidence')
  const voiceItem = state.previewVoice && state.previewVoice.key === show.preview?.key ? state.previewVoice : null
  badge.hidden = !voiceItem
  if (!voiceItem) return
  const { confidence, correction } = voiceItem
  badge.className = `confidence-badge ${confidence.level}`
  badge.textContent = `${correction ? 'Corrected · ' : 'Heard · '}${confidence.score}%`
  badge.title = [`How sure VerseLuma is that this is what was said: ${confidence.score}% (${confidence.level}).`, ...confidence.reasons].join('\n')
}

// A short pulse around the Live monitor, so the operator sees at a glance that the projector changed.
function flashLive() {
  const screen = $('#liveScreen')
  screen.classList.remove('just-live')
  void screen.offsetWidth
  screen.classList.add('just-live')
}

function goLive(index) {
  app.cancelCountdown()
  state.liveOrigin = Date.now()
  // Record which service item is going live before the screens refresh, so "next" is worked out from it.
  const previousEntryId = state.liveEntryId
  state.liveEntryId = state.previewEntryId
  if (!show.goLive(index)) {
    state.liveEntryId = previousEntryId
    return
  }
  if (show.live.kind === 'scripture') app.rememberRecent(show.live.parsed, show.live.translation)
  flashLive()
  servicePanel.render()
  songsPanel.render()
}

function previewItem(item, entryId = null) {
  app.cancelCountdown()
  state.previewEntryId = entryId
  show.setPreview(item)
}

// ——— Songs ——— (src/controllers/songs.js)

songs.setupSongs()

// ——— Order of service ——— (src/controllers/service.js)

service.setupOrderOfService()

// ——— A song's order and key for one service ——— (src/controllers/service.js)

service.setupSongOrder()

// ——— Text, sermon points and giving slides: one editor for all three ——— (src/controllers/service.js)

service.setupEntryEditor()

// ——— Scripture finder, versions and recent passages ——— (src/controllers/scripture.js)

scripture.setupScripture()

// ——— Design ——— (src/controllers/design.js)

design.setupDesign()
voice.setupVoice()

// ——— Console controls ———

ui.displayButton.addEventListener('click', () => goLive())
$('#previousSlide').addEventListener('click', () => show.step(-1))
$('#nextSlide').addEventListener('click', () => show.step(1))
for (const button of document.querySelectorAll('.mode-button')) {
  button.addEventListener('click', () => show.toggleMode(button.dataset.mode))
}
ui.countdown.addEventListener('click', app.cancelCountdown)

$('#sectionJumps').addEventListener('click', event => {
  const section = event.target.closest('[data-section]')?.dataset.section
  if (section) app.jumpToSection(section)
})
ui.slideStrip.addEventListener('click', event => {
  const card = event.target.closest('[data-slide]')
  if (card) show.selectPreviewSlide(Number(card.dataset.slide))
})
ui.slideStrip.addEventListener('dblclick', event => {
  const card = event.target.closest('[data-slide]')
  if (card) goLive(Number(card.dataset.slide))
})

// ——— Projector, stage display and screens ——— (src/controllers/outputs.js)

outputs.setupOutputs()

// ——— Live chips in the top bar ——— (src/controllers/live-tools.js)

liveTools.setupLiveChips()

// ——— Alerts ——— (src/controllers/live-tools.js)

liveTools.setupAlerts()

// ——— Countdown screen ——— (src/controllers/live-tools.js)

liveTools.setupCountdownScreen()

// ——— Stage messages and the sermon timer ——— (src/controllers/live-tools.js)

liveTools.setupStageMessages()
stageTools.setupStage()

// ——— Screens ——— (src/controllers/outputs.js)

outputs.setupScreens()

// ——— Livestream window ——— (src/controllers/outputs.js)

outputs.setupLivestream()
lowerThirds.setupLowerThirds()

// ——— Keyboard ———

function runAction(action) {
  switch (action) {
    case 'go-live': if (show.preview) goLive(); break
    case 'next-item': app.stepService(1); break
    case 'previous-item': app.stepService(-1); break
    case 'undo-live':
      if (show.undoLive()) {
        state.liveEntryId = show.live?.entry?.id ?? null
        flashLive()
        servicePanel.render()
        songsPanel.render()
        app.showToast(show.live ? `Back to ${itemHeading(show.live)}` : 'Back to the background', { duration: 2000 })
      } else app.showToast('Nothing to undo.', { duration: 1500 })
      break
    case 'next': show.step(1); break
    case 'previous': show.step(-1); break
    case 'black': case 'clear': case 'logo': show.toggleMode(action); break
    case 'search':
      document.querySelector('.tab[data-tab="scripture"]').click()
      app.scripture.focusSearch()
      break
    case 'cancel':
      if (document.querySelector('dialog[open]')) document.querySelector('dialog[open]').close()
      else if (app.goLiveCountdown.active) app.cancelCountdown()
      else document.activeElement?.blur?.()
      break
    case 'help': ui.shortcutsDialog.showModal(); break
    case 'lower-third': case 'lt-take': case 'lt-next': case 'lt-clear': case 'lt-take-caption': case 'lt-clear-caption': app.lowerThirdAction(action); break
    default: if (/^lt-cue-\d+$/.test(action)) app.lowerThirdAction(action)
  }
}

document.addEventListener('keydown', event => {
  if (document.querySelector('dialog[open]') && event.key !== 'Escape') return
  // Buttons react to Enter and Space themselves; let them.
  if ((event.key === 'Enter' || event.key === ' ') && event.target.closest?.('button, summary')) return
  const section = (show.live?.kind === 'song' || show.preview?.kind === 'song') ? sectionShortcut(event) : null
  if (section && app.jumpToSection(section)) {
    event.preventDefault()
    return
  }
  const action = shortcutAction(event)
  if (!action) return
  event.preventDefault()
  runAction(action)
})
onOutputControl(runAction)
app.runAction = runAction

// ——— Command palette (Ctrl+K) ——— (src/controllers/palette.js)

palette.setupPalette()
updates.setupUpdates()
members.setupMembers()

// ——— Toast notifications ——— (src/controllers/toast.js)

toast.setupToast()

// ——— Pre-service loop ——— (src/controllers/live-tools.js)

liveTools.setupLoop()

// ——— Scripture log and summary ——— (src/controllers/records.js)

records.setupScriptureLog()

// ——— Printing: run sheets, lyric sheets, chord charts and the usage report ——— (src/controllers/records.js)

records.setupPrinting()

// ——— Power-cut recovery ——— (src/controllers/recovery.js)

recovery.setupRecovery()

// ——— Phones and livestream (the built-in web server) ——— (src/controllers/sharing.js)

sharing.setupSharing()
conference.setupConference()
links.setupLinks()
midi.setupMidi()

// ——— Auto-follow: move on as the reader reads or the congregation sings ——— (src/controllers/follow.js)

follow.setupFollow()

// ——— Media (pictures, videos, PDF and PowerPoint) ——— (src/controllers/media.js)

media.setupMedia()

// ——— Start-up: saved data, Bibles, and any session to recover ———

const storesReady = Promise.all([readStore('songs', []), readStore('services', null), readStore('announcements', null), readStore('history', {}), readStore('settings', null), readStore('usage', null)]).then(([songs, services, announcements, history, settings, usage]) => {
  state.usage = normalizeUsage(usage)
  let changed = false
  if (settings?.branding && JSON.stringify(normalizeBranding(settings.branding)) !== JSON.stringify(state.branding)) {
    changed = true
    state.branding = normalizeBranding(settings.branding)
    saveBranding(state.branding)
    app.design.setBranding(state.branding, logoUrl(state.branding))
  }
  if (settings?.style && JSON.stringify(normalizeStyle(settings.style)) !== JSON.stringify(state.style)) {
    changed = true
    state.style = normalizeStyle(settings.style)
    try { localStorage.setItem(STYLE_STORAGE_KEY, JSON.stringify(state.style)) } catch {}
    app.applySlideSettings()
    app.design.update({ style: state.style })
  }
  if (settings?.stage) app.setStageSettings(settings.stage, { save: false })
  if (settings?.stream) app.setStreamSettings(settings.stream, { save: false })
  if (settings?.lowerThirds) app.setLowerThirdLibrary(settings.lowerThirds, { save: false })
  if (settings?.conference) app.setConferenceSettings(settings.conference, { save: false })
  if (Array.isArray(settings?.textTemplates)) state.textTemplates = settings.textTemplates
  if (Array.isArray(settings?.members)) app.setMembers(settings.members, { save: false })
  setTimeout(() => members.remindBirthdays(), 5000)
  if (Array.isArray(settings?.looks) && JSON.stringify(normalizeLooks(settings.looks)) !== JSON.stringify(state.looks)) {
    changed = true
    state.looks = normalizeLooks(settings.looks)
    try { localStorage.setItem(LOOKS_STORAGE_KEY, JSON.stringify(state.looks)) } catch {}
    app.looksSection?.render()
  }
  if (changed) {
    refreshShow('live')
    refreshShow('preview')
  }
  state.songs = mergeStarterHymns(songs)
  state.services = normalizeServices(services)
  state.announcements = normalizeAnnouncements(announcements)
  state.history = history && typeof history === 'object' ? history : {}
  songsPanel.render()
  servicePanel.render()
  app.renderAnnouncementLibrary()
})

refreshShow('live')
app.renderTranslations()
app.renderRecent()
const biblesReady = app.refreshImportedBibles()
  .catch(() => {})
  .then(() => loadTranslation(state.translation))
  .catch(() => { state.translation = DEFAULT_TRANSLATION })
  .then(() => state.style.secondVersion && loadTranslation(state.style.secondVersion))
  .catch(() => {})
  .finally(() => {
    app.renderTranslations()
    app.scripture.refresh()
    show.rebuildScripture()
    preloadRecentVersions()
  })

function preloadRecentVersions() {
  const waiting = readRecentVersions().filter(id => id !== state.translation && listTranslations().some(info => info.id === id) && !isTranslationLoaded(id))
  const next = () => {
    const id = waiting.shift()
    if (!id) return
    loadTranslation(id).catch(() => {}).finally(() => (window.requestIdleCallback || setTimeout)(next))
  }
  ;(window.requestIdleCallback || setTimeout)(next)
}

// After a power cut or crash, bring back what was on preview and live, and reopen the projector.
Promise.all([storesReady, biblesReady, app.recoveryState]).then(([, , { wasRunning, session }]) => {
  if (shouldRecover({ wasRunning, session })) return app.recoverSession(session)
}).catch(() => {})

