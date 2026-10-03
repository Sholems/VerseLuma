// Lower thirds for the livestream: what the livestream window and the Browser-source overlay show, and the
// Lower thirds dialog — live preview, designs, themes, text, motion, logo, output, per-type designs, name titles,
// saved sets, and showing or hiding the lower third without touching the projector.
// Broadcast workflow: a rundown of graphics (names and messages) that are cued to Preview and taken to Program,
// and a caption that can either follow the live slide or wait in Preview until it is taken.
import { createLowerThird } from '../lower-third/render.js'
import {
  LOGO_POSITIONS, REFERENCE_STYLES, STREAM_ANIMATIONS, STREAM_EASINGS, STREAM_ITEM_TYPES, STREAM_KEY_COLORS, STREAM_TEMPLATES, STREAM_THEMES,
  applyStreamTheme, keyConflicts, normalizeStreamSettings, templateFor
} from '../lower-third/settings.js'
import { BUILT_IN_BACKGROUNDS, FONT_OPTIONS, fontStack } from '../look.js'
import { logoUrl } from '../branding.js'
import { escapeHtml } from '../html.js'
import { getChapter, isTranslationLoaded, listTranslations, loadTranslation, translationInfo } from '../bible.js'

const SETTINGS_KEY = 'spoken-word-stream'
const LIBRARY_KEY = 'spoken-word-lower-thirds'
const makeId = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

let app = null
let dialog = null
let preview = null
let nameTimer = null
let cueMonitor = null
// The rundown graphic taken most recently, so Next knows where it is.
let lastTakenId = null

export function register(context) {
  app = context
  Object.defineProperties(app, {
    lowerThirdMessage: { get: () => lowerThirdMessage, enumerable: true },
    isStreamOnlyLive: { get: () => isStreamOnlyLive, enumerable: true },
    toggleLowerThird: { get: () => toggleLowerThird, enumerable: true },
    openLowerThirds: { get: () => openLowerThirds, enumerable: true },
    setStreamSettings: { get: () => setStreamSettings, enumerable: true },
    setLowerThirdLibrary: { get: () => setLibrary, enumerable: true },
    lowerThirdAction: { get: () => lowerThirdAction, enumerable: true },
    lowerThirdStatus: { get: () => () => ({ captionWaiting: captionWaiting(), cued: cuedGraphic() }), enumerable: true }
  })
}

export function readStoredStreamSettings() {
  try { return normalizeStreamSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY))) } catch { return normalizeStreamSettings() }
}

export function normalizeLibrary(value) {
  const input = value && typeof value === 'object' ? value : {}
  const names = (Array.isArray(input.names) ? input.names : [])
    .filter(entry => entry && String(entry.name || '').trim())
    .slice(0, 100)
    .map(entry => ({ id: String(entry.id || makeId('name')), name: String(entry.name).trim().slice(0, 60), role: String(entry.role || '').trim().slice(0, 80) }))
  const sets = (Array.isArray(input.sets) ? input.sets : [])
    .filter(entry => entry && String(entry.name || '').trim())
    .slice(0, 50)
    .map(entry => ({ id: String(entry.id || makeId('set')), name: String(entry.name).trim().slice(0, 50), settings: normalizeStreamSettings(entry.settings) }))
  // The rundown: graphics in running order. A name ("Pastor Jane Doe" · "Senior Pastor") or a message
  // ("Welcome online" · "Say hello in the chat").
  const rundown = (Array.isArray(input.rundown) ? input.rundown : [])
    .filter(entry => entry && String(entry.name || '').trim())
    .slice(0, 100)
    .map(entry => ({ id: String(entry.id || makeId('cue')), kind: entry.kind === 'message' ? 'message' : 'name', name: String(entry.name).trim().slice(0, 60), role: String(entry.role || '').trim().slice(0, 120) }))
  // The sermon title, shown again every few minutes for viewers who join late (0 = only when asked).
  const sermon = input.sermon && typeof input.sermon === 'object' ? input.sermon : {}
  return {
    names, sets, rundown, nameSeconds: Math.min(120, Math.max(0, Number(input.nameSeconds ?? 8) || 0)),
    sermon: { title: String(sermon.title || '').trim().slice(0, 80), series: String(sermon.series || '').trim().slice(0, 80), every: Math.min(30, Math.max(0, Math.round(Number(sermon.every) || 0))) }
  }
}

export function readStoredLibrary() {
  try { return normalizeLibrary(JSON.parse(localStorage.getItem(LIBRARY_KEY))) } catch { return normalizeLibrary() }
}

// A slide marked "livestream only" goes to the stream while the projector keeps just the background.
function isStreamOnlyLive() {
  return app.show.mode === 'content' && Boolean(app.show.live?.entry?.streamOnly)
}

function activeNameTitle() {
  const title = app.state.nameTitle
  if (!title) return null
  if (title.until && title.until < Date.now()) return null
  return title
}

// The caption the live slide would show now, and its design.
function pendingCaption() {
  const live = app.show.live
  const hidden = app.isPrivateLive()
  const content = app.show.mode === 'content' && live && !hidden
  let slide = content ? app.payloadFor('content', app.show.liveSlide, live.translation, live).slide : null
  // The "Two versions" design can use its own second version of the passage.
  const second = app.state.stream.secondVersion
  if (slide?.kind === 'scripture' && second && second !== live.translation && isTranslationLoaded(second)) {
    const numbers = slide.verses.map(verse => verse.number)
    const verses = getChapter(live.parsed.book, live.parsed.chapter, second).filter(verse => numbers.includes(verse.number))
    if (verses.length) slide = { ...slide, parallel: { abbreviation: translationInfo(second).abbreviation, verses } }
  }
  return { mode: content ? 'content' : 'clear', slide, template: templateFor(app.state.stream, { entry: live?.entry, kind: live?.kind }) }
}

function isManualCaption() {
  return app.state.stream.captionTake === 'manual'
}

// With "Match the projector look", the band takes its colours from the projector's built-in background.
export function lookColors(background) {
  if (!background?.css) return null
  const colors = background.css.match(/#[0-9a-f]{6}/gi) || []
  if (!colors.length) return null
  const light = background.text && /^#[0-3]/.test(background.text)
  return {
    bandColor: (colors[1] || colors[0]).toLowerCase(),
    bandColor2: colors[0].toLowerCase(),
    gradient: colors.length > 1,
    textColor: (background.text || '#ffffff').toLowerCase(),
    accentColor: (background.glow || background.flare || (light ? '#8a5a12' : '#f2cf78')).toLowerCase()
  }
}

function matchedStream() {
  const stream = app.state.stream
  if (!stream.matchLook) return stream
  const background = BUILT_IN_BACKGROUNDS.find(entry => entry.id === app.state.style.backgroundId)
  const colors = lookColors(background)
  return colors ? { ...stream, ...colors, theme: 'custom' } : stream
}

// What the livestream renderer needs. For the web overlay the logo is served by the web server.
// With manual captions, Program keeps the caption last taken until the operator takes the next one.
function lowerThirdMessage({ web = false } = {}) {
  const caption = isManualCaption() ? (app.state.captionProgram || { mode: 'clear', slide: null, template: app.state.stream.template }) : pendingCaption()
  const file = app.state.branding.logoFile
  return {
    mode: caption.mode,
    slide: caption.slide,
    stream: matchedStream(),
    font: fontStack(app.state.stream.matchLook ? app.state.style.headingFont : app.state.stream.font || app.state.style.font),
    logoUrl: web ? (file ? `/logo?v=${encodeURIComponent(file)}` : null) : logoUrl(app.state.branding),
    visible: app.state.lowerThirdVisible,
    template: caption.template,
    nameTitle: activeNameTitle()
  }
}

// ——— Rundown, Preview and Program ———

function cuedGraphic() {
  return app.state.lowerThirdLibrary.rundown.find(entry => entry.id === app.state.graphicCue) || null
}

function captionWaiting() {
  if (!isManualCaption()) return false
  const program = app.state.captionProgram
  const pending = pendingCaption()
  return JSON.stringify([pending.slide, pending.template]) !== JSON.stringify([program?.slide || null, program?.template || pending.template])
}

function cueGraphic(id) {
  app.state.graphicCue = app.state.lowerThirdLibrary.rundown.some(entry => entry.id === id) ? id : null
  refresh()
}

// Take: the cued graphic goes on air and the one after it is cued, ready for the next Take.
function takeGraphic() {
  const rundown = app.state.lowerThirdLibrary.rundown
  const cue = cuedGraphic()
  if (!cue) return false
  lastTakenId = cue.id
  const index = rundown.indexOf(cue)
  app.state.graphicCue = rundown[index + 1]?.id || null
  showNameTitle(cue)
  return true
}

// Next: takes the cued graphic, or the one after the last taken when nothing is cued.
function nextGraphic() {
  const rundown = app.state.lowerThirdLibrary.rundown
  if (!rundown.length) return app.showToast('The graphics rundown is empty. Add names or messages in Lower thirds.')
  if (!cuedGraphic()) {
    const index = rundown.findIndex(entry => entry.id === lastTakenId)
    app.state.graphicCue = (rundown[index + 1] || rundown[0]).id
  }
  takeGraphic()
}

function takeCaption() {
  app.state.captionProgram = pendingCaption()
  refresh()
}

// T: takes whatever is waiting in Preview (a cued graphic first, then a waiting caption).
function take() {
  if (takeGraphic()) return
  if (captionWaiting()) return takeCaption()
  app.showToast('Nothing is waiting in the lower-third Preview.', { duration: 2000 })
}

// Actions from the keyboard, the remote API, MIDI and Stream Deck.
function lowerThirdAction(action) {
  if (action === 'lower-third') return toggleLowerThird()
  if (action === 'lt-take') return take()
  if (action === 'lt-next') return nextGraphic()
  if (action === 'lt-clear') return showNameTitle(null)
  if (action === 'lt-take-caption') return takeCaption()
  if (action === 'lt-clear-caption') {
    app.state.captionProgram = null
    return refresh()
  }
  const cue = /^lt-cue-(\d{1,3})$/.exec(action)
  if (cue) {
    const entry = app.state.lowerThirdLibrary.rundown[Number(cue[1]) - 1]
    if (entry) cueGraphic(entry.id)
  }
}

function saveLocal() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(app.state.stream)) } catch {}
  try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(app.state.lowerThirdLibrary)) } catch {}
}

// rebuild: redraw the dialog's controls too (not while a slider or colour is being dragged).
function refresh({ rebuild = true } = {}) {
  app.refreshShow('live')
  app.renderChips()
  if (rebuild) renderDialog()
  else refreshLowerThirdPreview()
}

function setStreamSettings(next, { save = true, rebuild = true } = {}) {
  app.state.stream = normalizeStreamSettings(next)
  const second = app.state.stream.secondVersion
  if (second && !isTranslationLoaded(second)) loadTranslation(second).then(() => refresh()).catch(() => {})
  saveLocal()
  if (save) app.saveSettings()
  refresh({ rebuild })
}

function setLibrary(next, { save = true, render = true } = {}) {
  app.state.lowerThirdLibrary = normalizeLibrary(next)
  saveLocal()
  if (save) app.saveSettings()
  if (render) renderDialog()
}

function toggleLowerThird(visible = !app.state.lowerThirdVisible) {
  app.state.lowerThirdVisible = visible
  refresh()
  app.showToast(visible ? 'Lower third shown on the livestream.' : 'Lower third hidden on the livestream (G shows it again).', { duration: 2500 })
}

// The sermon title as a message graphic; it comes back every few minutes while a title is set.
let sermonShownAt = 0
function showSermonTitle() {
  const { title, series } = app.state.lowerThirdLibrary.sermon
  if (!title) return
  sermonShownAt = Date.now()
  showNameTitle({ id: 'sermon', kind: 'message', name: title, role: series }, Math.max(6, app.state.lowerThirdLibrary.nameSeconds || 8))
}

function sermonReminder() {
  const { title, every } = app.state.lowerThirdLibrary.sermon
  if (!title || !every || activeNameTitle() || !app.state.lowerThirdVisible) return
  if (!sermonShownAt) sermonShownAt = Date.now()
  else if (Date.now() - sermonShownAt >= every * 60_000) showSermonTitle()
}

function showNameTitle(entry, seconds = app.state.lowerThirdLibrary.nameSeconds) {
  clearTimeout(nameTimer)
  app.state.nameTitle = entry ? { id: `${entry.id}-${Date.now()}`, kind: entry.kind || 'name', name: entry.name, role: entry.role, until: seconds ? Date.now() + seconds * 1000 : 0 } : null
  if (entry && seconds) nameTimer = setTimeout(() => { app.state.nameTitle = null; refresh() }, seconds * 1000 + 50)
  refresh()
}

// ——— The dialog ———

const option = (value, label, current) => `<option value="${escapeHtml(value)}"${String(value) === String(current) ? ' selected' : ''}>${escapeHtml(label)}</option>`
const selectControl = (key, label, options, current) => `<label class="field"><span class="field-label">${label}</span><select data-lt="${key}">${options.map(([value, text]) => option(value, text, current)).join('')}</select></label>`
const rangeControl = (key, label, min, max, step, value, unit = '') => `<label class="field range-field"><span class="field-label">${label}</span><input type="range" data-lt="${key}" min="${min}" max="${max}" step="${step}" value="${value}"><output>${value}${unit}</output></label>`
const colorControl = (key, label, value) => `<label class="field effect-color-field"><span class="field-label">${label}</span><input type="color" data-lt="${key}" value="${value}"></label>`
const checkControl = (key, label, checked) => `<label class="switch"><input type="checkbox" data-lt="${key}"${checked ? ' checked' : ''}><span></span>${label}</label>`

const SAMPLE = {
  mode: 'content',
  slide: {
    kind: 'scripture', reference: 'John 3:16', translation: 'KJV',
    verses: [{ number: 16, text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.' }],
    parallel: { abbreviation: 'WEB', verses: [{ number: 16, text: 'For God so loved the world, that he gave his one and only Son, that whoever believes in him should not perish, but have eternal life.' }] }
  }
}
const SPEAKER_PRESETS = [
  ['Host', 'Conference Host'],
  ['Speaker', 'Guest Speaker'],
  ['Panelist', 'Panelist'],
  ['Interpreter', 'Interpreter'],
  ['Moderator', 'Moderator']
]

// Program: exactly what is on air (a sample verse when nothing is, so the design can still be judged).
function previewMessage() {
  const message = lowerThirdMessage()
  if (message.mode === 'content' && message.slide) return message
  if (message.nameTitle) return message
  return { ...message, ...SAMPLE, visible: true, template: app.state.stream.template }
}

// Preview: what the next Take would put on air: the cued graphic, and the caption waiting to be taken.
function cueMessage() {
  const message = lowerThirdMessage()
  const cue = cuedGraphic()
  const pending = isManualCaption() ? pendingCaption() : null
  return {
    ...message,
    ...(pending ? { mode: pending.mode, slide: pending.slide, template: pending.template } : {}),
    nameTitle: cue ? { id: `cue-${cue.id}`, kind: cue.kind, name: cue.name, role: cue.role } : null
  }
}

function rundownMarkup() {
  const library = app.state.lowerThirdLibrary
  const onAir = activeNameTitle()
  const rows = library.rundown.map((entry, index) => {
    const cued = entry.id === app.state.graphicCue
    const live = Boolean(onAir?.id.startsWith(`${entry.id}-`))
    return `<div class="lt-cue${cued ? ' cued' : ''}${live ? ' on-air' : ''}" data-cue-row="${escapeHtml(entry.id)}">
      <span class="lt-cue-number">${index + 1}</span>
      <span class="lt-cue-text"><small>${entry.kind === 'message' ? 'Message' : 'Name'}</small><strong>${escapeHtml(entry.name)}</strong>${entry.role ? ` · ${escapeHtml(entry.role)}` : ''}</span>
      ${live ? '<b class="lt-cue-state">ON AIR</b>' : cued ? '<b class="lt-cue-state">PREVIEW</b>' : ''}
      <button type="button" class="button" data-cue="${escapeHtml(entry.id)}">Cue</button>
      <button type="button" class="button" data-take-now="${escapeHtml(entry.id)}">Take</button>
      <span class="lt-cue-tools">
        <button type="button" class="icon-button small" data-cue-move="-1" aria-label="Move up"${index ? '' : ' disabled'}>↑</button>
        <button type="button" class="icon-button small" data-cue-move="1" aria-label="Move down"${index < library.rundown.length - 1 ? '' : ' disabled'}>↓</button>
        <button type="button" class="icon-button small" data-cue-edit aria-label="Edit">✎</button>
        <button type="button" class="icon-button small" data-cue-delete aria-label="Remove">×</button>
      </span>
    </div>`
  }).join('')
  return `<section class="lt-section"><h3 class="dialog-section">Graphics rundown</h3>
      <p class="hint first">Cue a graphic to Preview, then Take it to Program (on air). T takes, N takes the next one, H hides it. Phones, Stream Deck (HTTP) and MIDI can do the same.</p>
      <div class="lt-rundown">${rows || '<p class="hint">No graphics yet. Add names and messages below, in the order you will use them.</p>'}</div>
      <div class="row lt-name-add"><select data-cue-kind aria-label="Kind"><option value="name">Name</option><option value="message">Message</option></select><input data-cue-line1 placeholder="Name, or message heading" maxlength="60"><input data-cue-line2 placeholder="Role, or the message" maxlength="120"><button type="button" class="button" data-add-cue>Add</button></div>
      <div class="lt-grid">${selectControl('captionTake', 'Scripture and lyric captions', [['auto', 'Follow the live slide automatically'], ['manual', 'Wait in Preview until taken (T)']], app.state.stream.captionTake)}</div>
    </section>`
}

function speakerRowsFromNotes(notes) {
  return String(notes || '').split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const parts = line.split(/\s+[—-]\s+|\s+\|\s+|:\s+/).map(part => part.trim()).filter(Boolean)
      if (parts.length < 2 || parts[0].length > 60) return null
      return { id: makeId('name'), name: parts[0].slice(0, 60), role: parts.slice(1).join(' · ').slice(0, 80) }
    })
    .filter(Boolean)
}

function addNames(library, names) {
  const existing = new Set(library.names.map(item => `${item.name.toLowerCase()}|${item.role.toLowerCase()}`))
  const next = names.filter(item => !existing.has(`${item.name.toLowerCase()}|${item.role.toLowerCase()}`))
  return next.length ? { ...library, names: [...library.names, ...next] } : library
}

function renderDialog() {
  if (!dialog?.open) return
  const s = app.state.stream
  const library = app.state.lowerThirdLibrary
  const fonts = [['', 'Same as the projector'], ...FONT_OPTIONS.map(font => [font.id, font.label])]
  const body = dialog.querySelector('[data-lt-body]')
  const scroll = body.scrollTop
  body.innerHTML = `
    ${rundownMarkup()}
    <section class="lt-section"><h3 class="dialog-section">Design</h3>
      <div class="lt-tiles">${STREAM_TEMPLATES.map(([id, label]) => `<button type="button" class="lt-tile${s.template === id ? ' active' : ''}" data-template="${id}"><span class="lt-tile-art tile-${id}"><i></i></span>${escapeHtml(label)}</button>`).join('')}</div>
      <h3 class="dialog-section">Theme</h3>
      <div class="lt-themes">${Object.entries(STREAM_THEMES).map(([id, theme]) => `<button type="button" class="lt-theme${s.theme === id ? ' active' : ''}" data-theme="${id}" style="--a:${theme.bandColor};--b:${theme.accentColor};--c:${theme.textColor}"><i></i>${escapeHtml(theme.label)}</button>`).join('')}<span class="lt-theme${s.theme === 'custom' ? ' active' : ''} custom">Custom</span></div>
      <div class="lt-grid">
        ${colorControl('bandColor', 'Band colour', s.bandColor)}
        ${colorControl('bandColor2', 'Second band colour', s.bandColor2)}
        ${colorControl('accentColor', 'Accent colour', s.accentColor)}
        ${colorControl('textColor', 'Text colour', s.textColor)}
        ${rangeControl('bandOpacity', 'Band strength (Browser source; the keyed window is always solid)', 20, 100, 5, s.bandOpacity, '%')}
        ${rangeControl('stripeOpacity', 'Accent stripe strength', 0, 100, 5, s.stripeOpacity, '%')}
      </div>
      <div class="switches">${checkControl('matchLook', 'Match the projector look (colours and font follow the Design tab)', s.matchLook)}${checkControl('band', 'Band behind the words', s.band)}${checkControl('gradient', 'Blend the two band colours', s.gradient)}</div>
    </section>
    <section class="lt-section"><h3 class="dialog-section">Text</h3>
      <div class="lt-grid">
        ${selectControl('font', 'Font on the stream', fonts, s.font)}
        ${selectControl('referenceStyle', 'Reference and titles', REFERENCE_STYLES, s.referenceStyle)}
        ${selectControl('secondVersion', 'Second version (Two versions design)', [['', 'As in the Design tab'], ...listTranslations().map(info => [info.id, `${info.abbreviation} — ${info.name}`])], s.secondVersion)}
        ${rangeControl('textHeight', 'Text size (share of the picture height)', 2.5, 9, 0.1, s.textHeight, '%')}
        ${rangeControl('maxLines', 'Most lines at once', 1, 6, 1, s.maxLines)}
        ${rangeControl('readingWpm', 'Reading speed for long passages (words a minute)', 80, 320, 10, s.readingWpm)}
      </div>
      <div class="switches">${checkControl('chunk', 'Split long passages into pieces that move on by themselves', s.chunk)}</div>
    </section>
    <section class="lt-section"><h3 class="dialog-section">Motion</h3>
      <div class="lt-grid">
        ${selectControl('animation', 'Entrance and exit', STREAM_ANIMATIONS, s.animation)}
        ${rangeControl('animationMs', 'Speed', 0, 1500, 50, s.animationMs, ' ms')}
        ${selectControl('easing', 'Motion curve', STREAM_EASINGS.map(([id, label]) => [id, label]), s.easing)}
        ${rangeControl('staggerMs', 'Gap between parts arriving', 20, 250, 10, s.staggerMs, ' ms')}
        ${rangeControl('autoHide', 'Hide after (seconds, 0 = stay)', 0, 60, 1, s.autoHide, ' s')}
      </div>
      <div class="switches">${checkControl('stagger', 'Staggered entrance (band, then title, words and reference)', s.stagger)}${checkControl('accentDraw', 'Draw the accent in before the words', s.accentDraw)}${checkControl('textOnly', 'Between slides, change only the words', s.textOnly)}</div>
    </section>
    <section class="lt-section"><h3 class="dialog-section">Logo</h3>
      <div class="lt-grid">
        ${selectControl('logo', 'Church logo', LOGO_POSITIONS, s.logo)}
        ${rangeControl('logoSize', 'Logo size', 60, 180, 5, s.logoSize, '%')}
      </div>
      ${app.state.branding.logoFile ? '' : '<p class="hint">Upload your logo in Design → Church branding to use it here.</p>'}
    </section>
    <section class="lt-section"><h3 class="dialog-section">Output</h3>
      <div class="lt-grid">
        ${selectControl('key', 'Key colour (livestream window)', Object.keys(STREAM_KEY_COLORS).map(id => [id, id === 'black' ? 'Black (luma key)' : id[0].toUpperCase() + id.slice(1)]), s.key)}
        ${selectControl('position', 'Caption at the', [['bottom', 'Bottom'], ['top', 'Top']], s.position)}
        ${selectControl('aspect', 'Picture shape', [['16:9', 'Landscape 16:9'], ['9:16', 'Vertical 9:16 (phone streams)']], s.aspect)}
        ${rangeControl('safeMargin', 'Side margin', 40, 200, 10, s.safeMargin, ' px')}
        ${rangeControl('softEdge', 'Soft side edges (best with the Browser source)', 0, 8, 1, s.softEdge)}
      </div>
      <div class="lt-warnings">${keyConflicts(s).map(text => `<p class="lt-warning">${escapeHtml(text)}</p>`).join('')}</div>
      <div class="switches">${checkControl('scripture', 'Scripture', s.scripture)}${checkControl('lyrics', 'Song lyrics', s.lyrics)}${checkControl('text', 'Text, points and giving slides', s.text)}</div>
      <h3 class="dialog-section">NDI (network video with transparency)</h3>
      <p class="hint first">Sends the lower third as an NDI source with a see-through background: add it in vMix, OBS (with DistroAV), TriCaster or NDI Studio Monitor. No key colour needed. The computer receiving it must be on the same network. NDI® is a registered trademark of Vizrt NDI AB (ndi.video).</p>
      <div class="row lt-ndi"><input data-ndi-name value="${escapeHtml(app.state.ndiName || 'VerseLuma Lower Third')}" maxlength="60" aria-label="NDI source name"${app.state.ndi?.running ? ' disabled' : ''}><button type="button" class="button${app.state.ndi?.running ? '' : ' accent'}" data-ndi-toggle>${app.state.ndi?.running ? 'Stop NDI' : 'Start NDI'}</button></div>
      <p class="hint" data-ndi-status>${escapeHtml(ndiStatusText())}</p>
      <h3 class="dialog-section">Key and fill (hardware switchers)</h3>
      <p class="hint first">For an ATEM, Roland or similar: the fill (the graphic over black) and the key (its white matte) each go full screen on an output of this computer, into two switcher inputs. On an ATEM, use a downstream key with the key input as its key source, and turn on "Pre multiplied key".</p>
      <div class="lt-keyfill">${['fill', 'key'].map(role => `<label class="field"><span class="field-label">${role === 'fill' ? 'Fill' : 'Key'} output</span><span class="row"><select data-keyfill-screen="${role}"><option value="">A window</option></select><button type="button" class="button" data-keyfill="${role}">${app.state.keyFill?.[role] ? 'Close' : 'Open'}</button></span></label>`).join('')}</div>
      <p class="hint" data-overlay-address>${app.state.sharing ? 'Browser source address: loading…' : 'For a transparent Browser source in OBS or vMix, switch on sharing in Phones; the address appears here.'}</p>
    </section>
    <section class="lt-section"><h3 class="dialog-section">Design for each kind of item</h3>
      <div class="lt-grid">${STREAM_ITEM_TYPES.map(([type, label]) => selectControl(`byType.${type}`, label, [['', 'The main design'], ...STREAM_TEMPLATES], s.byType[type])).join('')}</div>
      <p class="hint">A service item can also choose its own design in its options (◐ in the Service tab).</p>
    </section>
    <section class="lt-section"><h3 class="dialog-section">Name titles</h3>
      <div class="lt-names">${library.names.map(entry => `<div class="lt-name-row"><span><strong>${escapeHtml(entry.name)}</strong>${entry.role ? ` · ${escapeHtml(entry.role)}` : ''}</span><button type="button" class="button" data-show-name="${escapeHtml(entry.id)}">Show now</button><button type="button" class="link-button" data-add-to-rundown="${escapeHtml(entry.id)}">+ Rundown</button><button type="button" class="link-button" data-edit-name="${escapeHtml(entry.id)}">Edit</button><button type="button" class="link-button danger" data-delete-name="${escapeHtml(entry.id)}">Delete</button></div>`).join('') || '<p class="hint">No names saved yet.</p>'}</div>
      <div class="row lt-name-add"><input data-new-name placeholder="Name, e.g. Pastor Jane Doe" maxlength="60"><input data-new-role placeholder="Role, e.g. Senior Pastor" maxlength="80"><button type="button" class="button" data-add-name>Add</button></div>
      <div class="template-list speaker-presets">${SPEAKER_PRESETS.map(([role, label]) => `<button type="button" class="template" data-speaker-preset="${escapeHtml(role)}">+ ${escapeHtml(label)}</button>`).join('')}<button type="button" class="template" data-import-speakers>Import from service notes</button></div>
      <div class="lt-grid">${rangeControl('nameSeconds', 'Show a name for (seconds, 0 = until hidden)', 0, 60, 1, library.nameSeconds, ' s')}</div>
      ${activeNameTitle() ? '<button type="button" class="link-button danger" data-hide-name>Hide the name title</button>' : ''}
    </section>
    <section class="lt-section"><h3 class="dialog-section">Sermon title</h3>
      <p class="hint first">Shows the sermon title for a few seconds, and again every few minutes for viewers who join late.</p>
      <div class="row lt-name-add"><input data-sermon="title" value="${escapeHtml(library.sermon.title)}" placeholder="Sermon title, e.g. Walking in Faith" maxlength="80"><input data-sermon="series" value="${escapeHtml(library.sermon.series)}" placeholder="Series or preacher (optional)" maxlength="80"><button type="button" class="button" data-show-sermon${library.sermon.title ? '' : ' disabled'}>Show now</button></div>
      <div class="lt-grid">${rangeControl('sermonEvery', 'Show again every (minutes, 0 = only when asked)', 0, 30, 1, library.sermon.every, ' min')}</div>
    </section>
    <section class="lt-section"><h3 class="dialog-section">Saved sets</h3>
      <div class="lt-sets">${library.sets.map(set => `<span class="template-chip"><button type="button" class="template" data-apply-set="${escapeHtml(set.id)}">${escapeHtml(set.name)}</button><button type="button" class="template-remove" data-delete-set="${escapeHtml(set.id)}" aria-label="Delete ${escapeHtml(set.name)}">×</button></span>`).join('') || '<p class="hint">Save the current design, theme and settings to switch back to them later.</p>'}</div>
      <button type="button" class="button" data-save-set>Save current settings as a set…</button>
    </section>
    ${app.midiSection()}`
  body.scrollTop = scroll
  dialog.querySelector('[data-lt-visible]').textContent = app.state.lowerThirdVisible ? 'Hide caption (G)' : 'Show caption (G)'
  dialog.querySelector('[data-lt-take-caption]').hidden = !isManualCaption()
  dialog.querySelector('[data-lt-take-caption]').disabled = !captionWaiting()
  dialog.querySelector('[data-lt-hide-graphic]').disabled = !activeNameTitle()
  cueMonitor.render(cueMessage())
  fillScreenChoices()
  dialog.querySelector('[data-lt-window]').textContent = app.state.streamOpen ? 'Close livestream window' : 'Open livestream window'
  preview.render(previewMessage())
  if (app.state.sharing) {
    app.desktop.serverStatus().then(status => {
      const address = dialog.querySelector('[data-overlay-address]')
      if (address && status.running) address.innerHTML = `Browser source (transparent, 1920 × 1080): <code>http://${escapeHtml(status.address)}:${status.port}/overlay</code>`
    }).catch(() => {})
  }
}

function ndiStatusText() {
  const state = app.state.ndi
  if (state?.error) return `NDI could not start: ${state.error}`
  if (!state?.running) return 'NDI is off.'
  const receivers = state.connections === 1 ? '1 receiver connected' : `${state.connections} receivers connected`
  return `Sending as "${state.source || state.name}". ${receivers}.`
}

let screenList = null
async function fillScreenChoices() {
  if (!app.desktop?.listDisplays) return
  screenList ||= await app.desktop.listDisplays().catch(() => [])
  for (const select of dialog.querySelectorAll('[data-keyfill-screen]')) {
    const chosen = app.state.keyFillScreens?.[select.dataset.keyfillScreen] || ''
    select.innerHTML = '<option value="">A window</option>' + screenList.map(display => option(String(display.id), display.label, chosen)).join('')
  }
}

function openLowerThirds() {
  screenList = null
  dialog.showModal()
  renderDialog()
}

function valueOf(input) {
  if (input.type === 'checkbox') return input.checked
  if (input.type === 'range') return Number(input.value)
  return input.value
}

export function setupLowerThirds() {
  dialog = document.createElement('dialog')
  dialog.className = 'dialog lower-thirds-dialog'
  dialog.innerHTML = `
    <header><h2>Lower thirds</h2><button type="button" class="icon-button" data-close aria-label="Close">×</button></header>
    <div class="lt-layout">
      <div class="lt-preview-column">
        <div class="lt-monitors">
          <div><p class="lt-monitor-label preview">Preview <small>what T takes next</small></p><div class="lt-preview" data-lt-cue></div></div>
          <div><p class="lt-monitor-label program">Program <small>on air</small></p><div class="lt-preview" data-lt-preview></div></div>
        </div>
        <div class="panel-actions compact lt-take-row"><button type="button" class="button accent" data-lt-take>Take (T)</button><button type="button" class="button" data-lt-next>Next (N)</button><button type="button" class="button" data-lt-hide-graphic>Hide graphic (H)</button><button type="button" class="button" data-lt-take-caption>Take caption</button></div>
        <p class="hint">Program shows a sample verse when nothing is on air, so the design can still be judged.</p>
        <div class="panel-actions compact"><button type="button" class="button" data-lt-visible></button><button type="button" class="button" data-lt-window></button></div>
      </div>
      <div class="lt-controls" data-lt-body></div>
    </div>`
  document.body.append(dialog)
  preview = createLowerThird(dialog.querySelector('[data-lt-preview]'), { transparent: true })
  setInterval(sermonReminder, 15_000)
  cueMonitor = createLowerThird(dialog.querySelector('[data-lt-cue]'), { transparent: true })
  app.bindMidiSection(dialog, () => renderDialog())
  // T, N, H and G work while this dialog is open too (not while typing).
  dialog.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, select, textarea')) return
    const action = { t: 'lt-take', n: 'lt-next', h: 'lt-clear', g: 'lower-third' }[event.key.toLowerCase()]
    if (!action) return
    event.preventDefault()
    lowerThirdAction(action)
  })
  dialog.addEventListener('change', event => {
    const role = event.target.dataset.keyfillScreen
    if (!role) return
    app.state.keyFillScreens = { ...app.state.keyFillScreens, [role]: event.target.value }
    try { localStorage.setItem('spoken-word-keyfill', JSON.stringify(app.state.keyFillScreens)) } catch {}
    if (app.state.keyFill?.[role]) app.desktop.openKeyFill(role, event.target.value || null)
  })

  dialog.addEventListener('input', event => {
    const field = event.target.dataset.sermon
    if (field) {
      setLibrary({ ...app.state.lowerThirdLibrary, sermon: { ...app.state.lowerThirdLibrary.sermon, [field]: event.target.value } }, { render: false })
      const show = dialog.querySelector('[data-show-sermon]')
      if (show) show.disabled = !app.state.lowerThirdLibrary.sermon.title
      return
    }
    const key = event.target.dataset.lt
    if (!key) return
    const output = event.target.parentElement.querySelector('output')
    if (output) output.textContent = `${event.target.value}${output.textContent.replace(/^[-\d.]+/, '')}`
    if (key === 'nameSeconds') return setLibrary({ ...app.state.lowerThirdLibrary, nameSeconds: valueOf(event.target) })
    if (key === 'sermonEvery') return setLibrary({ ...app.state.lowerThirdLibrary, sermon: { ...app.state.lowerThirdLibrary.sermon, every: valueOf(event.target) } }, { render: false })
    const value = valueOf(event.target)
    const current = app.state.stream
    if (key.startsWith('byType.')) return setStreamSettings({ ...current, byType: { ...current.byType, [key.slice(7)]: value } })
    // Changing a colour by hand makes the theme "Custom".
    const theme = ['bandColor', 'bandColor2', 'accentColor', 'textColor'].includes(key) ? 'custom' : current.theme
    const dragging = event.target.type === 'range' || event.target.type === 'color'
    setStreamSettings({ ...current, [key]: value, theme }, { rebuild: !dragging })
  })
  // After a slider or colour is let go, redraw (the theme and key warnings may have changed).
  dialog.addEventListener('change', event => {
    if (event.target.dataset.lt && (event.target.type === 'range' || event.target.type === 'color')) renderDialog()
  })

  dialog.addEventListener('click', async event => {
    const target = event.target.closest('button')
    if (!target) return
    const library = app.state.lowerThirdLibrary
    if (target.dataset.close !== undefined) return dialog.close()
    if (target.dataset.template) return setStreamSettings({ ...app.state.stream, template: target.dataset.template })
    if (target.dataset.theme) return setStreamSettings(applyStreamTheme(app.state.stream, target.dataset.theme))
    if (target.dataset.ltVisible !== undefined) return toggleLowerThird()
    if (target.dataset.ltWindow !== undefined) {
      if (app.state.streamOpen) await app.desktop.closeStream()
      else await app.desktop.openStream()
      return
    }
    if (target.dataset.ltTake !== undefined) return take()
    if (target.dataset.ltNext !== undefined) return nextGraphic()
    if (target.dataset.ltHideGraphic !== undefined) return showNameTitle(null)
    if (target.dataset.showSermon !== undefined) return showSermonTitle()
    if (target.dataset.ltTakeCaption !== undefined) return takeCaption()
    if (target.dataset.ndiToggle !== undefined) {
      target.disabled = true
      if (app.state.ndi?.running) app.state.ndi = await app.desktop.ndiStop()
      else {
        app.state.ndiName = dialog.querySelector('[data-ndi-name]').value.trim() || 'VerseLuma Lower Third'
        try { localStorage.setItem('spoken-word-ndi-name', app.state.ndiName) } catch {}
        app.state.ndi = await app.desktop.ndiStart({ name: app.state.ndiName })
        // The new window needs the current lower third straight away.
        app.refreshShow('live')
      }
      return renderDialog()
    }
    if (target.dataset.keyfill) {
      const role = target.dataset.keyfill
      app.state.keyFill = app.state.keyFill?.[role] ? await app.desktop.closeKeyFill(role) : await app.desktop.openKeyFill(role, app.state.keyFillScreens?.[role] || null)
      return renderDialog()
    }
    if (target.dataset.addCue !== undefined) {
      const name = dialog.querySelector('[data-cue-line1]').value.trim()
      if (!name) return
      const kind = dialog.querySelector('[data-cue-kind]').value
      return setLibrary({ ...library, rundown: [...library.rundown, { id: makeId('cue'), kind, name, role: dialog.querySelector('[data-cue-line2]').value.trim() }] })
    }
    if (target.dataset.cue) return cueGraphic(target.dataset.cue)
    if (target.dataset.takeNow) {
      app.state.graphicCue = target.dataset.takeNow
      return takeGraphic()
    }
    if (target.dataset.addToRundown) {
      const person = library.names.find(item => item.id === target.dataset.addToRundown)
      if (person) setLibrary({ ...library, rundown: [...library.rundown, { id: makeId('cue'), kind: 'name', name: person.name, role: person.role }] })
      return
    }
    const cueRow = target.closest('[data-cue-row]')
    if (cueRow) {
      const rundown = [...library.rundown]
      const index = rundown.findIndex(item => item.id === cueRow.dataset.cueRow)
      if (target.dataset.cueMove) {
        const to = index + Number(target.dataset.cueMove)
        if (to < 0 || to >= rundown.length) return
        ;[rundown[index], rundown[to]] = [rundown[to], rundown[index]]
        return setLibrary({ ...library, rundown })
      }
      if (target.dataset.cueDelete !== undefined) {
        if (app.state.graphicCue === rundown[index].id) app.state.graphicCue = null
        rundown.splice(index, 1)
        return setLibrary({ ...library, rundown })
      }
      if (target.dataset.cueEdit !== undefined) {
        const current = rundown[index]
        const name = await app.askText({ title: 'Edit graphic', label: current.kind === 'message' ? 'Heading' : 'Name', value: current.name, confirm: 'Next' })
        if (!name?.trim()) return
        const role = await app.askText({ title: 'Edit graphic', label: current.kind === 'message' ? 'Message' : 'Role (optional)', value: current.role, confirm: 'Save', required: false })
        if (role === null) return
        rundown[index] = { ...current, name: name.trim(), role: role.trim() }
        return setLibrary({ ...library, rundown })
      }
    }
    if (target.dataset.addName !== undefined) {
      const name = dialog.querySelector('[data-new-name]').value.trim()
      if (!name) return
      return setLibrary({ ...library, names: [...library.names, { id: makeId('name'), name, role: dialog.querySelector('[data-new-role]').value.trim() }] })
    }
    if (target.dataset.speakerPreset) {
      const role = target.dataset.speakerPreset
      const name = await app.askText({ title: 'Add speaker title', label: 'Speaker name', value: '', confirm: 'Next' })
      if (!name?.trim()) return
      const customRole = await app.askText({ title: 'Add speaker title', label: 'Role or title', value: role, confirm: 'Add', required: false })
      if (customRole === null) return
      return setLibrary({ ...library, names: [...library.names, { id: makeId('name'), name: name.trim().slice(0, 60), role: customRole.trim().slice(0, 80) }] })
    }
    if (target.dataset.importSpeakers !== undefined) {
      const imported = speakerRowsFromNotes(app.currentService().notes)
      if (!imported.length) return app.showToast('No speaker lines found. Use “Name | Role” or “Name — Role” in service notes.')
      const next = addNames(library, imported)
      if (next === library) return app.showToast('Those service-note speakers are already saved.')
      return setLibrary(next)
    }
    const entry = id => library.names.find(item => item.id === id)
    if (target.dataset.showName) return showNameTitle(entry(target.dataset.showName))
    if (target.dataset.hideName !== undefined) return showNameTitle(null)
    if (target.dataset.deleteName) return setLibrary({ ...library, names: library.names.filter(item => item.id !== target.dataset.deleteName) })
    if (target.dataset.editName) {
      const current = entry(target.dataset.editName)
      const name = await app.askText({ title: 'Edit name title', label: 'Name', value: current.name, confirm: 'Next' })
      if (!name?.trim()) return
      const role = await app.askText({ title: 'Edit name title', label: 'Role (optional)', value: current.role, confirm: 'Save', required: false })
      if (role === null) return
      return setLibrary({ ...library, names: library.names.map(item => item.id === current.id ? { ...item, name: name.trim(), role: role.trim() } : item) })
    }
    if (target.dataset.saveSet !== undefined) {
      const name = await app.askText({ title: 'Save lower-third set', label: 'Set name', value: `Set ${library.sets.length + 1}`, confirm: 'Save set' })
      if (!name?.trim()) return
      return setLibrary({ ...library, sets: [...library.sets, { id: makeId('set'), name: name.trim(), settings: app.state.stream }] })
    }
    if (target.dataset.applySet) {
      const set = library.sets.find(item => item.id === target.dataset.applySet)
      if (set) setStreamSettings(set.settings)
      return
    }
    if (target.dataset.deleteSet) return setLibrary({ ...library, sets: library.sets.filter(item => item.id !== target.dataset.deleteSet) })
  })

  app.$('#lowerThirdsButton')?.addEventListener('click', openLowerThirds)
  app.$('[data-open-lower-thirds]')?.addEventListener('click', openLowerThirds)
  app.desktop?.onStreamState?.(() => renderDialog())
  app.desktop?.onKeyFillState?.(state => {
    app.state.keyFill = state
    renderDialog()
  })
  try { app.state.keyFillScreens = JSON.parse(localStorage.getItem('spoken-word-keyfill')) || {} } catch { app.state.keyFillScreens = {} }
  try { app.state.ndiName = localStorage.getItem('spoken-word-ndi-name') || '' } catch {}
  app.desktop?.onNdiState?.(state => {
    app.state.ndi = state
    app.renderChips()
    renderDialog()
  })
  // How many receivers are watching changes by itself; check every few seconds while NDI runs.
  setInterval(async () => {
    if (!app.state.ndi?.running) return
    const state = await app.desktop.ndiStatus().catch(() => null)
    if (!state || state.connections === app.state.ndi.connections) return
    app.state.ndi = state
    const text = dialog.querySelector('[data-ndi-status]')
    if (text) text.textContent = ndiStatusText()
    app.renderChips()
  }, 3000)
}

// The operator's preview follows what is live while the dialog is open.
export function refreshLowerThirdPreview() {
  if (!dialog?.open) return
  preview.render(previewMessage())
  cueMonitor.render(cueMessage())
  const waiting = dialog.querySelector('[data-lt-take-caption]')
  if (waiting) waiting.disabled = !captionWaiting()
}
