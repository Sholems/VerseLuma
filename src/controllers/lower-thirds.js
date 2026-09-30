// Lower thirds for the livestream: what the livestream window and the Browser-source overlay show, and the
// Lower thirds dialog — live preview, designs, themes, text, motion, logo, output, per-type designs, name titles,
// saved sets, and showing or hiding the lower third without touching the projector.
import { createLowerThird } from '../lower-third/render.js'
import {
  LOGO_POSITIONS, REFERENCE_STYLES, STREAM_ANIMATIONS, STREAM_ITEM_TYPES, STREAM_KEY_COLORS, STREAM_TEMPLATES, STREAM_THEMES,
  applyStreamTheme, keyConflicts, normalizeStreamSettings, templateFor
} from '../lower-third/settings.js'
import { FONT_OPTIONS, fontStack } from '../look.js'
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

export function register(context) {
  app = context
  Object.defineProperties(app, {
    lowerThirdMessage: { get: () => lowerThirdMessage, enumerable: true },
    isStreamOnlyLive: { get: () => isStreamOnlyLive, enumerable: true },
    toggleLowerThird: { get: () => toggleLowerThird, enumerable: true },
    openLowerThirds: { get: () => openLowerThirds, enumerable: true },
    setStreamSettings: { get: () => setStreamSettings, enumerable: true },
    setLowerThirdLibrary: { get: () => setLibrary, enumerable: true }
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
  return { names, sets, nameSeconds: Math.min(120, Math.max(0, Number(input.nameSeconds ?? 8) || 0)) }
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

// What the livestream renderer needs. For the web overlay the logo is served by the web server.
function lowerThirdMessage({ web = false } = {}) {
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
  const file = app.state.branding.logoFile
  return {
    mode: content ? 'content' : 'clear',
    slide,
    stream: app.state.stream,
    font: fontStack(app.state.stream.font || app.state.style.font),
    logoUrl: web ? (file ? `/logo?v=${encodeURIComponent(file)}` : null) : logoUrl(app.state.branding),
    visible: app.state.lowerThirdVisible,
    template: templateFor(app.state.stream, { entry: live?.entry, kind: live?.kind }),
    nameTitle: activeNameTitle()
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

function setLibrary(next, { save = true } = {}) {
  app.state.lowerThirdLibrary = normalizeLibrary(next)
  saveLocal()
  if (save) app.saveSettings()
  renderDialog()
}

function toggleLowerThird(visible = !app.state.lowerThirdVisible) {
  app.state.lowerThirdVisible = visible
  refresh()
  app.showToast(visible ? 'Lower third shown on the livestream.' : 'Lower third hidden on the livestream (G shows it again).', { duration: 2500 })
}

function showNameTitle(entry, seconds = app.state.lowerThirdLibrary.nameSeconds) {
  clearTimeout(nameTimer)
  app.state.nameTitle = entry ? { id: `${entry.id}-${Date.now()}`, name: entry.name, role: entry.role, until: seconds ? Date.now() + seconds * 1000 : 0 } : null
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

function previewMessage() {
  const message = lowerThirdMessage()
  if (message.mode === 'content' && message.slide) return { ...message, visible: true }
  return { ...message, ...SAMPLE, visible: true, template: app.state.stream.template }
}

function renderDialog() {
  if (!dialog?.open) return
  const s = app.state.stream
  const library = app.state.lowerThirdLibrary
  const fonts = [['', 'Same as the projector'], ...FONT_OPTIONS.map(font => [font.id, font.label])]
  const body = dialog.querySelector('[data-lt-body]')
  const scroll = body.scrollTop
  body.innerHTML = `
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
      <div class="switches">${checkControl('band', 'Band behind the words', s.band)}${checkControl('gradient', 'Blend the two band colours', s.gradient)}</div>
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
        ${rangeControl('autoHide', 'Hide after (seconds, 0 = stay)', 0, 60, 1, s.autoHide, ' s')}
      </div>
      <div class="switches">${checkControl('accentDraw', 'Draw the accent in before the words', s.accentDraw)}${checkControl('textOnly', 'Between slides, change only the words', s.textOnly)}</div>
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
      <p class="hint" data-overlay-address>${app.state.sharing ? 'Browser source address: loading…' : 'For a transparent Browser source in OBS or vMix, switch on sharing in Phones; the address appears here.'}</p>
    </section>
    <section class="lt-section"><h3 class="dialog-section">Design for each kind of item</h3>
      <div class="lt-grid">${STREAM_ITEM_TYPES.map(([type, label]) => selectControl(`byType.${type}`, label, [['', 'The main design'], ...STREAM_TEMPLATES], s.byType[type])).join('')}</div>
      <p class="hint">A service item can also choose its own design in its options (◐ in the Service tab).</p>
    </section>
    <section class="lt-section"><h3 class="dialog-section">Name titles</h3>
      <div class="lt-names">${library.names.map(entry => `<div class="lt-name-row"><span><strong>${escapeHtml(entry.name)}</strong>${entry.role ? ` · ${escapeHtml(entry.role)}` : ''}</span><button type="button" class="button" data-show-name="${escapeHtml(entry.id)}">Show</button><button type="button" class="link-button" data-edit-name="${escapeHtml(entry.id)}">Edit</button><button type="button" class="link-button danger" data-delete-name="${escapeHtml(entry.id)}">Delete</button></div>`).join('') || '<p class="hint">No names saved yet.</p>'}</div>
      <div class="row lt-name-add"><input data-new-name placeholder="Name, e.g. Pastor Jane Doe" maxlength="60"><input data-new-role placeholder="Role, e.g. Senior Pastor" maxlength="80"><button type="button" class="button" data-add-name>Add</button></div>
      <div class="lt-grid">${rangeControl('nameSeconds', 'Show a name for (seconds, 0 = until hidden)', 0, 60, 1, library.nameSeconds, ' s')}</div>
      ${activeNameTitle() ? '<button type="button" class="link-button danger" data-hide-name>Hide the name title</button>' : ''}
    </section>
    <section class="lt-section"><h3 class="dialog-section">Saved sets</h3>
      <div class="lt-sets">${library.sets.map(set => `<span class="template-chip"><button type="button" class="template" data-apply-set="${escapeHtml(set.id)}">${escapeHtml(set.name)}</button><button type="button" class="template-remove" data-delete-set="${escapeHtml(set.id)}" aria-label="Delete ${escapeHtml(set.name)}">×</button></span>`).join('') || '<p class="hint">Save the current design, theme and settings to switch back to them later.</p>'}</div>
      <button type="button" class="button" data-save-set>Save current settings as a set…</button>
    </section>`
  body.scrollTop = scroll
  dialog.querySelector('[data-lt-visible]').textContent = app.state.lowerThirdVisible ? 'Hide lower third (G)' : 'Show lower third (G)'
  dialog.querySelector('[data-lt-window]').textContent = app.state.streamOpen ? 'Close livestream window' : 'Open livestream window'
  preview.render(previewMessage())
  if (app.state.sharing) {
    app.desktop.serverStatus().then(status => {
      const address = dialog.querySelector('[data-overlay-address]')
      if (address && status.running) address.innerHTML = `Browser source (transparent, 1920 × 1080): <code>http://${escapeHtml(status.address)}:${status.port}/overlay</code>`
    }).catch(() => {})
  }
}

function openLowerThirds() {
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
        <div class="lt-preview" data-lt-preview></div>
        <p class="hint">Preview of the livestream over a sample picture. It shows what is live, or a sample verse.</p>
        <div class="panel-actions compact"><button type="button" class="button accent" data-lt-visible></button><button type="button" class="button" data-lt-window></button></div>
      </div>
      <div class="lt-controls" data-lt-body></div>
    </div>`
  document.body.append(dialog)
  preview = createLowerThird(dialog.querySelector('[data-lt-preview]'), { transparent: true })

  dialog.addEventListener('input', event => {
    const key = event.target.dataset.lt
    if (!key) return
    const output = event.target.parentElement.querySelector('output')
    if (output) output.textContent = `${event.target.value}${output.textContent.replace(/^[-\d.]+/, '')}`
    if (key === 'nameSeconds') return setLibrary({ ...app.state.lowerThirdLibrary, nameSeconds: valueOf(event.target) })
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
    if (target.dataset.addName !== undefined) {
      const name = dialog.querySelector('[data-new-name]').value.trim()
      if (!name) return
      return setLibrary({ ...library, names: [...library.names, { id: makeId('name'), name, role: dialog.querySelector('[data-new-role]').value.trim() }] })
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
}

// The operator's preview follows what is live while the dialog is open.
export function refreshLowerThirdPreview() {
  if (dialog?.open) preview.render(previewMessage())
}
