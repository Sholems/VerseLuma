// The stage display, operator side: layouts (and their editor), what goes to the stage display besides the
// slide (the layout, private notes, timer warnings), saved and recent messages, and each service item's options
// (look, stage layout, stage notes, and "stage display only").
import { createStageLayoutEditor } from '../stage-layout-editor.js'
import { layoutFor, normalizeStageSettings, rememberMessage } from '../stage-layouts.js'
import { findLook } from '../looks.js'
import { escapeHtml } from '../html.js'
import { STREAM_TEMPLATES, templateFor } from '../lower-third/settings.js'

const STORAGE_KEY = 'spoken-word-stage'
let app = null
let editor = null
let optionsIndex = null

export function register(context) {
  app = context
  Object.defineProperties(app, {
    stageFeedExtras: { get: () => stageFeedExtras, enumerable: true },
    rememberStageMessage: { get: () => rememberStageMessage, enumerable: true },
    setStageSettings: { get: () => setStageSettings, enumerable: true },
    openItemOptions: { get: () => openItemOptions, enumerable: true },
    isPrivateLive: { get: () => isPrivateLive, enumerable: true }
  })
}

export function readStoredStageSettings() {
  try { return normalizeStageSettings(JSON.parse(localStorage.getItem(STORAGE_KEY))) } catch { return normalizeStageSettings() }
}

function setStageSettings(next, { save = true } = {}) {
  app.state.stageSettings = normalizeStageSettings(next)
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(app.state.stageSettings)) } catch {}
  if (save) app.saveSettings()
  renderStageDialog()
  app.sendStage()
}

// The service entry on the projector (or, with nothing live, the one on preview).
function liveEntry() {
  const id = app.show.live ? app.state.liveEntryId : app.state.previewEntryId
  return app.show.live?.entry || app.currentService().items.find(entry => entry.id === id) || null
}

// A private slide is shown on the stage display only; the projector keeps just the background.
function isPrivateLive() {
  return app.show.mode === 'content' && Boolean(app.show.live?.entry?.stageOnly)
}

function stageFeedExtras() {
  const settings = app.state.stageSettings
  const entry = liveEntry()
  return {
    layout: layoutFor(settings, { entry, kind: app.show.live?.kind }),
    timerWarnings: settings.timer,
    notes: { item: entry?.stageNotes || '', itemTitle: entry ? app.describeEntry(entry).title : '', general: settings.notes },
    privateSlide: isPrivateLive()
  }
}

function rememberStageMessage(text) {
  setStageSettings(rememberMessage(app.state.stageSettings, text))
}

// ——— The Stage dialog: layout, saved and recent messages, and notes for every item ———

function renderStageDialog() {
  const settings = app.state.stageSettings
  const dialog = app.ui.stageDialog
  const layouts = dialog.querySelector('#stageLayoutDefault')
  if (!layouts) return
  layouts.innerHTML = settings.layouts.map(layout => `<option value="${escapeHtml(layout.id)}">${escapeHtml(layout.name)}</option>`).join('')
  layouts.value = settings.defaultId
  dialog.querySelector('#stageMessageTemplates').innerHTML = settings.savedMessages.map((text, index) =>
    `<span class="template-chip"><button type="button" class="template" data-message="${escapeHtml(text)}">${escapeHtml(text)}</button><button type="button" class="template-remove" data-remove-message="${index}" aria-label="Remove “${escapeHtml(text)}”">×</button></span>`).join('')
  const history = settings.messageHistory.filter(text => !settings.savedMessages.includes(text))
  dialog.querySelector('#stageMessageHistory').innerHTML = history.length
    ? `<span class="field-label">Sent recently</span>${history.map(text => `<button type="button" class="template recent" data-message="${escapeHtml(text)}">${escapeHtml(text)}</button>`).join('')}`
    : ''
  const notes = dialog.querySelector('#stageGeneralNotes')
  if (document.activeElement !== notes) notes.value = settings.notes
}

// ——— Item options: look, stage layout, stage notes, stage only ———

function openItemOptions(index) {
  const entry = app.currentService().items[index]
  if (!entry) return
  optionsIndex = index
  const form = app.ui.itemOptionsDialog.querySelector('form')
  const song = entry.type === 'song' ? app.state.songs.find(item => item.id === entry.songId) : null
  const songLook = findLook(app.state.looks, song?.lookId)
  form.elements.lookId.innerHTML = [['', songLook ? `The song's look (${songLook.name})` : 'The everyday design'], ...app.state.looks.map(look => [look.id, look.name])]
    .map(([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join('')
  form.elements.lookId.value = findLook(app.state.looks, entry.lookId) ? entry.lookId : ''
  const settings = app.state.stageSettings
  const automatic = layoutFor(settings, { entry: { ...entry, stageLayoutId: '' } })
  form.elements.stageLayoutId.innerHTML = [['', `Automatic (${automatic.name})`], ...settings.layouts.map(layout => [layout.id, layout.name])]
    .map(([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join('')
  form.elements.stageLayoutId.value = settings.layouts.some(layout => layout.id === entry.stageLayoutId) ? entry.stageLayoutId : ''
  form.elements.stageNotes.value = entry.stageNotes || ''
  form.elements.stageOnly.checked = Boolean(entry.stageOnly)
  form.elements.stageOnly.closest('label').hidden = entry.type === 'song' || entry.type === 'scripture'
  form.elements.streamOnly.checked = Boolean(entry.streamOnly)
  form.elements.streamOnly.closest('label').hidden = entry.type === 'song' || entry.type === 'scripture'
  const automaticDesign = STREAM_TEMPLATES.find(([id]) => id === templateFor(app.state.stream, { entry: { ...entry, streamTemplate: '' } }))?.[1] || 'main design'
  form.elements.streamTemplate.innerHTML = [['', `Automatic (${automaticDesign})`], ...STREAM_TEMPLATES].map(([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join('')
  form.elements.streamTemplate.value = STREAM_TEMPLATES.some(([id]) => id === entry.streamTemplate) ? entry.streamTemplate : ''
  app.ui.itemOptionsDialog.querySelector('[data-item-title]').textContent = app.describeEntry(entry).title
  app.ui.itemOptionsDialog.showModal()
}

export function setupStage() {
  editor = createStageLayoutEditor({
    getSettings: () => app.state.stageSettings,
    onChange: next => setStageSettings(next),
    askText: app.askText
  })

  const dialog = app.ui.stageDialog
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-edit-layouts]')) editor.open()
    const remove = event.target.closest('[data-remove-message]')
    if (remove) {
      const settings = app.state.stageSettings
      setStageSettings({ ...settings, savedMessages: settings.savedMessages.filter((_, index) => index !== Number(remove.dataset.removeMessage)) })
    }
    if (event.target.closest('[data-save-message]')) {
      const text = app.$('#stageMessageInput').value.trim()
      const settings = app.state.stageSettings
      if (text && !settings.savedMessages.includes(text)) setStageSettings({ ...settings, savedMessages: [...settings.savedMessages, text] })
    }
  })
  dialog.querySelector('#stageLayoutDefault').addEventListener('change', event => setStageSettings({ ...app.state.stageSettings, defaultId: event.target.value }))
  dialog.querySelector('#stageGeneralNotes').addEventListener('input', event => setStageSettings({ ...app.state.stageSettings, notes: event.target.value }))
  renderStageDialog()

  const form = app.ui.itemOptionsDialog.querySelector('form')
  form.addEventListener('submit', event => {
    event.preventDefault()
    const index = optionsIndex
    const entry = app.currentService().items[index]
    if (!entry) return app.ui.itemOptionsDialog.close()
    app.updateService(service => {
      const item = service.items[index]
      item.lookId = form.elements.lookId.value || undefined
      item.stageLayoutId = form.elements.stageLayoutId.value || undefined
      item.stageNotes = form.elements.stageNotes.value.trim() || undefined
      item.stageOnly = form.elements.stageOnly.checked && !form.elements.stageOnly.closest('label').hidden ? true : undefined
      item.streamOnly = form.elements.streamOnly.checked && !form.elements.streamOnly.closest('label').hidden && !item.stageOnly ? true : undefined
      item.streamTemplate = form.elements.streamTemplate.value || undefined
    })
    app.ui.itemOptionsDialog.close()
    app.refreshServiceEntry(entry.id)
    app.sendStage()
  })
  for (const button of app.ui.itemOptionsDialog.querySelectorAll('[data-close]')) button.addEventListener('click', () => app.ui.itemOptionsDialog.close())
}
