// The order of service: items, song orders for a service, and the text, points and giving editor.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { DEFAULT_TRANSLATION, findPassage, listTranslations, loadTranslation, translationInfo } from '../bible.js'
import { arrangementCodes, parseArrangement, songSectionLabels } from '../songs.js'
import { cloneService, connectEntry, givingEntry, moveItem, newService, pointsEntry, saveServiceTemplate, sectionEntry, serviceFromTemplate, songEntry, textEntry } from '../service.js'
import { createServicePanel } from '../service-panel.js'
import { escapeHtml } from '../html.js'
import { findLook } from '../looks.js'
import { connectItem, givingItem, pointsItem, scriptureItem, textItem } from '../show-controller.js'
import { STARTER_TEXT_TEMPLATES, TEXT_FRAMES, TEXT_LAYOUTS, normalizeTextTemplates, plainText } from '../text-format.js'
import { createStage } from '../stage.js'
import { greetingFor } from '../members.js'
import { writeStore } from '../storage.js'
import { platformIcon, platformInfo, linkText } from '../social-links.js'

let app = null
let arrangementIndex
let arrangementForm
let ENTRY_EDITORS
let ENTRY_BUILDERS
let editingEntry
let textForm

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    currentService: { get: () => currentService, enumerable: true },
    updateService: { get: () => updateService, enumerable: true },
    addToService: { get: () => addToService, enumerable: true },
    refreshCelebrations: { get: () => () => { for (const entry of currentService().items) if (entry.celebrants?.length) refreshServiceEntry(entry.id) }, enumerable: true },
    itemForEntry: { get: () => itemForEntry, enumerable: true },
    previewServiceItem: { get: () => previewServiceItem, enumerable: true },
    stepService: { get: () => stepService, enumerable: true },
    describeEntry: { get: () => describeEntry, enumerable: true },
    flashTab: { get: () => flashTab, enumerable: true },
    refreshServiceEntry: { get: () => refreshServiceEntry, enumerable: true }
  })
}

// Order of service: runs where this section used to be in src/main.js.
export function setupOrderOfService() {

}

// A song's order and key for one service: runs where this section used to be in src/main.js.
export function setupSongOrder() {
  arrangementIndex = null

  arrangementForm = app.$('#arrangementForm')

  app.$('#arrangementSections').addEventListener('click', event => {
    const label = event.target.closest('[data-add-section]')?.dataset.addSection
    if (!label) return
    const input = arrangementForm.elements.order
    input.value = `${input.value.trim()} ${arrangementCodes([label])}`.trim()
    renderArrangementPreview()
  })

  arrangementForm.elements.order.addEventListener('input', renderArrangementPreview)

  app.ui.arrangementDialog.querySelector('[data-arrangement-clear]').addEventListener('click', () => {
    arrangementForm.elements.order.value = ''
    renderArrangementPreview()
  })

  arrangementForm.addEventListener('submit', event => {
    event.preventDefault()
    const index = arrangementIndex
    const entry = currentService().items[index]
    if (!entry) return app.ui.arrangementDialog.close()
    const arrangement = parseArrangement(arrangementForm.elements.order.value)
    updateService(service => {
      service.items[index].arrangement = arrangement.length ? arrangement : undefined
      service.items[index].playKey = arrangementForm.elements.key.value || undefined
    })
    app.ui.arrangementDialog.close()
    refreshServiceEntry(entry.id)
  })
}

// Text, sermon points and giving slides: one editor for all three: runs where this section used to be in src/main.js.
export function setupEntryEditor() {
  ENTRY_EDITORS = {
    text: {
      heading: 'Text slide', titleLabel: 'Heading', titlePlaceholder: 'Announcements', bodyLabel: 'Text',
      bodyPlaceholder: 'Leave a blank line to start another slide.'
    },
    points: {
      heading: 'Sermon points', titleLabel: 'Title', titlePlaceholder: 'Three truths about grace', bodyLabel: 'Points — one per line',
      bodyPlaceholder: 'God loves you\nHe gave His [[only Son]]\nBelieve and live',
      help: 'Each line is a point, revealed one at a time as you press →. Put [[double brackets]] around words to show a blank first, then fill it in on the next press.'
    },
    giving: {
      heading: 'Giving slide', titleLabel: 'Heading', titlePlaceholder: 'Tithes & Offerings', bodyLabel: 'Account details',
      bodyPlaceholder: 'Bank: …\nAccount name: …\nAccount number: …',
      help: 'Shown with a large QR code if you add a payment link or details below.', qr: true
    },
    connect: {
      heading: 'Connect slide', titleLabel: 'Heading', titlePlaceholder: 'Connect with us', bodyLabel: 'Message under the heading — optional',
      bodyPlaceholder: 'Follow us for sermons, events and more.',
      help: 'Shows your church links as QR codes or handles. Links are saved once in Design → Church branding, so a changed handle updates every Connect slide.', connect: true
    }
  }

  ENTRY_BUILDERS = { text: textEntry, points: pointsEntry, giving: givingEntry, connect: connectEntry }

  editingEntry = { type: 'text', index: null }

  // The links manager changed the saved links while this editor is open: show them, keeping the choices made.
  document.addEventListener('verseluma:links', () => {
    if (app.ui.textDialog.open && editingEntry.type === 'connect') renderConnectPicks(connectValues())
  })
  app.ui.textDialog.addEventListener('change', event => {
    // Starring a link also puts it on the slide.
    if (event.target.name === 'featured') event.target.closest('.connect-pick').querySelector('[name=link]').checked = true
  })

  textForm = app.ui.textDialog.querySelector('form')

  setupTextEditor()

  textForm.addEventListener('submit', () => {
    const { type, index } = editingEntry
    const values = { title: textForm.elements.title.value, body: textForm.elements.body.value, qr: textForm.elements.qr.value, ...connectValues(), ...(type === 'text' ? { layout: textForm.elements.textLayout.value, frame: textForm.elements.textFrame.value, picture: textPicture, advance: Number(textForm.elements.textAdvance.value) || 0 } : {}) }
    const fresh = ENTRY_BUILDERS[type](values)
    if (index === null) return addToService(fresh)
    const id = currentService().items[index].id
    updateService(service => { service.items[index] = { ...service.items[index], ...fresh, id } })
    refreshServiceEntry(id)
  })

  app.servicePanel = createServicePanel(app.$('[data-panel="service"]'), {
    state: () => ({ service: currentService(), services: app.state.services.services, templates: app.state.services.templates }),
    previewEntryId: () => app.state.previewEntryId,
    liveEntryId: () => (app.show.mode === 'content' ? app.state.liveEntryId : null),
    describe: describeEntry,
    preview: index => previewServiceItem(index),
    goLive: async index => { if (await previewServiceItem(index)) app.goLive(0) },
    move: (from, to) => updateService(service => { service.items = moveItem(service.items, from, to) }),
    removeItem: index => updateService(service => { service.items.splice(index, 1) }),
    setDuration: async index => {
      const entry = currentService().items[index]
      const value = await app.askText({ title: 'Planned duration', label: 'Minutes', value: entry.plannedMinutes || '', hint: 'Leave this blank to clear the planned duration.', confirm: 'Set duration', type: 'number', min: 0, max: 600, required: false })
      if (value === null) return
      const minutes = value.trim() ? Math.max(0, Math.min(600, Number(value) || 0)) : undefined
      updateService(service => { service.items[index].plannedMinutes = minutes })
    },
    editEntry: index => openEntryEditor(currentService().items[index].type, index),
    chooseLook: index => app.openItemOptions(index),
    setArrangement: index => openArrangementDialog(index),
    renameSection: async index => {
      const entry = currentService().items[index]
      const title = await app.askText({ title: 'Rename section', label: 'Section name', value: entry.title, confirm: 'Rename' })
      if (title?.trim()) updateService(service => { service.items[index].title = title.trim() })
    },
    newEntry: type => openEntryEditor(type),
    birthdays: () => app.openMembers(),
    addSection: async () => {
      const title = await app.askText({ title: 'Add section', label: 'Section name', value: 'Worship', confirm: 'Add section' })
      if (title?.trim()) addToService(sectionEntry(title))
    },
    addMedia: () => app.openMediaImport(),
    openLoop: () => app.openLoopDialog(),
    openSummary: () => app.openSummary(),
    openPrint: () => {
      app.$('#printStatus').textContent = ''
      app.ui.printDialog.showModal()
    },
    addPreview: () => {
      const entry = entryForPreview()
      if (entry) addToService(entry)
      else window.alert('Put a passage, song or slide on Preview first.')
    },
    rename: name => {
      currentService().name = name.trim() || 'Service'
      saveServices()
    },
    updateDetails: details => updateService(service => Object.assign(service, details)),
    duplicateService: () => {
      const copy = cloneService(currentService())
      app.state.services.services.unshift(copy)
      app.state.services.currentId = copy.id
      saveServices()
      app.servicePanel.render()
    },
    saveTemplate: async () => {
      const service = currentService()
      const name = await app.askText({ title: 'Save service template', label: 'Template name', value: service.name, confirm: 'Save template' })
      if (!name?.trim()) return
      app.state.services.templates = saveServiceTemplate(app.state.services.templates, service, { name })
      saveServices()
      app.servicePanel.render()
      app.showToast('Service template saved.')
    },
    useTemplate: async id => {
      const template = app.state.services.templates.find(entry => entry.id === id)
      if (!template) return
      const name = await app.askText({ title: 'Create service from template', label: 'New service name', value: template.name, confirm: 'Create service' })
      if (!name?.trim()) return
      const service = serviceFromTemplate(template, { name: name.trim(), date: new Date().toISOString().slice(0, 10) })
      app.state.services.services.unshift(service)
      app.state.services.currentId = service.id
      saveServices()
      app.servicePanel.render()
    },
    renameTemplate: async id => {
      const template = app.state.services.templates.find(entry => entry.id === id)
      if (!template) return
      const name = await app.askText({ title: 'Rename service template', label: 'Template name', value: template.name, confirm: 'Rename' })
      if (!name?.trim()) return
      template.name = name.trim()
      template.updatedAt = new Date().toISOString()
      saveServices()
      app.servicePanel.render()
      app.showToast('Template renamed.')
    },
    updateTemplate: id => {
      const template = app.state.services.templates.find(entry => entry.id === id)
      if (!template || !window.confirm(`Replace “${template.name}” with the current service layout?`)) return
      app.state.services.templates = saveServiceTemplate(app.state.services.templates, currentService(), { id, name: template.name })
      saveServices()
      app.servicePanel.render()
      app.showToast('Template updated from the current service.')
    },
    removeTemplate: id => {
      const template = app.state.services.templates.find(entry => entry.id === id)
      if (!template || !window.confirm(`Delete the “${template.name}” template? Existing services will not change.`)) return
      app.state.services.templates = app.state.services.templates.filter(entry => entry.id !== id)
      saveServices()
      app.servicePanel.render()
      app.showToast('Template deleted.')
    },
    create: () => {
      const service = newService()
      app.state.services.services.unshift(service)
      app.state.services.currentId = service.id
      saveServices()
    },
    open: id => {
      app.state.services.currentId = id
      writeStore('services', app.state.services)
    },
    remove: () => {
      const service = currentService()
      if (!window.confirm(`Delete “${service.name}”? Its songs and passages stay in their libraries.`)) return
      app.state.services.services = app.state.services.services.filter(entry => entry.id !== service.id)
      app.state.services.currentId = app.state.services.services[0].id
      writeStore('services', app.state.services)
    }
  })

  app.ui.addToService.addEventListener('click', () => {
    const entry = entryForPreview()
    if (entry) addToService(entry)
  })
}

function currentService() {
  return app.state.services.services.find(service => service.id === app.state.services.currentId)
}

function saveServices() {
  currentService().updatedAt = new Date().toISOString()
  writeStore('services', app.state.services)
}

function updateService(change) {
  const service = currentService()
  change(service)
  saveServices()
  app.servicePanel.render()
}

function addToService(entry) {
  updateService(service => service.items.push(entry))
  flashTab('service')
}

function entryForPreview() {
  const item = app.show.preview
  if (!item || item.kind === 'loop') return null
  if (item.kind === 'song') {
    const song = app.state.songs.find(entry => entry.id === item.songId)
    return song ? songEntry(song) : null
  }
  const entry = app.entryForItem(item)
  return entry ? { ...entry, id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` } : null
}

async function itemForEntry(entry) {
  const item = await baseItemForEntry(entry)
  return item && entry.type !== 'song' ? { ...item, lookId: entry.lookId || '' } : item
}

async function baseItemForEntry(entry) {
  if (entry.type === 'section') return null
  if (entry.type === 'song') {
    const song = app.state.songs.find(item => item.id === entry.songId)
    return song ? app.songItemFor(song, entry) : null
  }
  if (entry.type === 'text' && entry.celebrants?.length) {
    const members = new Map((app.state.members || []).map(member => [member.id, member]))
    const celebrants = entry.celebrants.map(person => ({ ...person, greeting: greetingFor(person, members.get(person.memberId), entry.everyone) }))
    return { ...textItem({ ...entry, celebrants }), entry }
  }
  if (entry.type === 'text') return { ...textItem(entry), entry }
  if (entry.type === 'points') return { ...pointsItem(entry), entry }
  if (entry.type === 'giving') return { ...givingItem(entry), entry }
  if (entry.type === 'connect') return { ...connectItem(entry, app.state.branding.links), entry }
  if (entry.type === 'media') return app.mediaItemForEntry(entry)
  await loadTranslation(entry.translation).catch(() => {})
  const translation = listTranslations().some(info => info.id === entry.translation) ? entry.translation : DEFAULT_TRANSLATION
  const { parsed, passage } = findPassage(entry.parsed, translation)
  if (!passage.length) return null
  return { ...scriptureItem(parsed, passage, translation, app.show.versesPerSlide), entry }
}

async function previewServiceItem(index) {
  const entry = currentService().items[index]
  if (!entry) return false
  const item = await itemForEntry(entry)
  if (!item) {
    window.alert(entry.type === 'song' ? 'This song is no longer in the song library.' : 'This passage could not be found.')
    return false
  }
  app.previewItem(item, entry.id)
  return true
}

function stepService(direction) {
  const items = currentService().items
  if (!items.length) return
  const current = items.findIndex(entry => entry.id === app.state.previewEntryId)
  let next = current === -1 ? (direction > 0 ? 0 : items.length - 1) : current + direction
  while (next >= 0 && next < items.length && items[next].type === 'section') next += direction
  if (next >= 0 && next < items.length) previewServiceItem(next)
}

function renderArrangementPreview() {
  const entry = currentService().items[arrangementIndex]
  const song = app.state.songs.find(item => item.id === entry?.songId)
  if (!song) return
  const order = parseArrangement(arrangementForm.elements.order.value)
  const available = songSectionLabels(song).map(label => label.toLowerCase())
  const missing = order.filter(label => !available.includes(label.toLowerCase()))
  app.$('#arrangementPreview').textContent = order.length
    ? `${order.join(' → ')}${missing.length ? ` (not in this song: ${[...new Set(missing)].join(', ')})` : ''}`
    : `As written: ${arrangementCodes(song.arrangement?.length ? song.arrangement : songSectionLabels(song)) || 'no sections yet'}`
}

function openArrangementDialog(index) {
  const entry = currentService().items[index]
  const song = app.state.songs.find(item => item.id === entry?.songId)
  if (!song) return window.alert('This song is no longer in the song library.')
  arrangementIndex = index
  app.$('#arrangementTitle').textContent = `${song.title} — order and key`
  app.$('#arrangementSections').innerHTML = songSectionLabels(song).map(label => `<button type="button" class="section-jump" data-add-section="${escapeHtml(label)}" title="${escapeHtml(label)}">${escapeHtml(arrangementCodes([label]))}</button>`).join('')
  arrangementForm.elements.order.value = arrangementCodes(entry.arrangement || [])
  arrangementForm.elements.key.value = entry.playKey || ''
  renderArrangementPreview()
  app.ui.arrangementDialog.showModal()
  arrangementForm.elements.order.focus()
}

// After an entry changes, rebuild it wherever it is on preview or live.
async function refreshServiceEntry(entryId) {
  const entry = currentService().items.find(item => item.id === entryId)
  if (!entry) return
  const fresh = await itemForEntry(entry)
  if (fresh) app.show.refreshItem(item => item.entry?.id === entryId, () => fresh)
}

// ——— The text slide editor: templates, layouts, a picture and a live preview ———

let textPicture = ''
let editingCelebrants = null
let textPreview = null

function textTemplates() {
  return [...STARTER_TEXT_TEMPLATES, ...normalizeTextTemplates(app.state.textTemplates)]
}

function renderTemplateChoices() {
  const own = normalizeTextTemplates(app.state.textTemplates)
  textForm.elements.template.innerHTML = '<option value="">Blank — keep what is here</option>'
    + `<optgroup label="Ready-made">${STARTER_TEXT_TEMPLATES.map(entry => `<option value="${entry.id}">${escapeHtml(entry.name)}</option>`).join('')}</optgroup>`
    + (own.length ? `<optgroup label="Your templates">${own.map(entry => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.name)}</option>`).join('')}</optgroup>` : '')
}

function setTextPicture(file) {
  textPicture = file || ''
  app.ui.textDialog.querySelector('[data-picture-name]').textContent = textPicture ? 'Picture chosen' : 'None'
  app.ui.textDialog.querySelector('[data-clear-picture]').hidden = !textPicture
}

function renderTextPreview() {
  if (editingEntry.type !== 'text' || !textPreview) return
  const entry = { id: 'preview', celebrants: editingCelebrants, title: textForm.elements.title.value, body: textForm.elements.body.value, layout: textForm.elements.textLayout.value, frame: textForm.elements.textFrame.value, qr: textForm.elements.qr.value.trim(), picture: textPicture }
  const item = textItem(entry)
  // A List shows every line in the preview; on the projector they arrive one press at a time.
  const slide = item.slides.at(-1)
  try { textPreview.render(app.payloadFor('content', slide, null, item)) } catch {}
}

function setupTextEditor() {
  textForm.elements.textLayout.innerHTML = TEXT_LAYOUTS.map(layout => `<option value="${layout.id}" title="${escapeHtml(layout.hint)}">${escapeHtml(layout.label)}</option>`).join('')
  textPreview = createStage(app.ui.textDialog.querySelector('[data-text-preview]'), { playVideo: false })
  for (const name of ['title', 'body', 'qr']) textForm.elements[name].addEventListener('input', renderTextPreview)
  textForm.elements.textLayout.addEventListener('change', renderTextPreview)
  textForm.elements.textFrame.innerHTML = TEXT_FRAMES.map(frame => `<option value="${frame.id}">${escapeHtml(frame.label)}</option>`).join('')
  textForm.elements.textFrame.addEventListener('change', renderTextPreview)
  textForm.elements.template.addEventListener('change', () => {
    const template = textTemplates().find(entry => entry.id === textForm.elements.template.value)
    if (!template) return
    textForm.elements.title.value = template.title
    textForm.elements.body.value = template.body
    textForm.elements.textLayout.value = template.layout
    textForm.elements.textFrame.value = template.frame || 'none'
    textForm.elements.qr.value = template.qr || ''
    setTextPicture(template.picture || '')
    renderTextPreview()
  })
  app.ui.textDialog.addEventListener('click', async event => {
    if (event.target.closest('[data-choose-picture]')) {
      if (!app.desktop?.choosePicture) return app.showToast('Pictures can be added in the desktop app.')
      try {
        const file = await app.desktop.choosePicture()
        if (file) {
          setTextPicture(file)
          if (textForm.elements.textLayout.value === 'standard') textForm.elements.textLayout.value = 'picture'
          renderTextPreview()
        }
      } catch (error) { app.showToast(app.cleanError(error)) }
    }
    if (event.target.closest('[data-clear-picture]')) {
      setTextPicture('')
      renderTextPreview()
    }
    if (event.target.closest('[data-save-text-pictures]')) {
      const entry = { id: 'picture', celebrants: editingCelebrants, title: textForm.elements.title.value, body: textForm.elements.body.value, layout: textForm.elements.textLayout.value, frame: textForm.elements.textFrame.value, qr: textForm.elements.qr.value.trim(), picture: textPicture }
      const item = textItem(entry)
      const slides = item.slides.filter(slide => !slide.shown || slide.shown === slide.total).map(slide => ({ name: slide.label && slide.label !== 'Text' ? slide.label : item.title, payload: app.payloadFor('content', slide, null, item) }))
      app.showToast(slides.length > 1 ? `Saving ${slides.length} pictures…` : 'Saving the picture…', { duration: 0 })
      try {
        const result = await app.desktop.saveSlideImages(slides)
        app.showToast(result ? `${result.count} picture${result.count === 1 ? '' : 's'} saved in ${result.folder}. Share them on WhatsApp or social media.` : 'Not saved.')
      } catch (error) { app.showToast(`Could not save: ${app.cleanError(error)}`) }
      return
    }
    if (event.target.closest('[data-save-text-template]')) {
      const name = await app.askText({ title: 'Save as template', label: 'Template name', value: textForm.elements.title.value || 'My slide', confirm: 'Save template' })
      if (!name?.trim()) return
      const template = { id: `tpl-${Date.now().toString(36)}`, name: name.trim(), layout: textForm.elements.textLayout.value, frame: textForm.elements.textFrame.value, title: textForm.elements.title.value, body: textForm.elements.body.value, qr: textForm.elements.qr.value, picture: textPicture }
      app.state.textTemplates = normalizeTextTemplates([...normalizeTextTemplates(app.state.textTemplates).filter(entry => entry.name.toLowerCase() !== template.name.toLowerCase()), template])
      app.saveSettings()
      renderTemplateChoices()
      app.showToast(`Template “${template.name}” saved. Find it under “Start from”.`)
    }
  })
}

function openEntryEditor(type, index = null) {
  const config = ENTRY_EDITORS[type]
  const entry = index === null ? null : currentService().items[index]
  editingEntry = { type, index }
  app.ui.textDialog.querySelector('[data-entry-heading]').textContent = config.heading
  app.ui.textDialog.querySelector('[data-title-label]').textContent = config.titleLabel
  app.ui.textDialog.querySelector('[data-body-label]').textContent = config.bodyLabel
  const help = app.ui.textDialog.querySelector('[data-entry-help]')
  help.hidden = !config.help
  help.textContent = config.help || ''
  app.ui.textDialog.querySelector('[data-qr-field]').hidden = !config.qr && type !== 'text'
  for (const node of app.ui.textDialog.querySelectorAll('[data-text-fields]')) node.hidden = type !== 'text'
  app.ui.textDialog.querySelector('[data-save-text-template]').hidden = type !== 'text'
  app.ui.textDialog.querySelector('[data-save-text-pictures]').hidden = type !== 'text' || !app.desktop?.saveSlideImages
  app.ui.textDialog.classList.toggle('wide', type === 'text')
  app.ui.textDialog.querySelector('[data-connect-fields]').hidden = !config.connect
  textForm.elements.body.rows = config.connect ? 3 : 8
  if (config.connect) {
    textForm.elements.layout.value = entry?.layout || 'grid'
    renderConnectPicks(entry || {})
  }
  textForm.elements.title.placeholder = config.titlePlaceholder
  textForm.elements.body.placeholder = config.bodyPlaceholder
  textForm.elements.title.value = entry?.title || (type === 'giving' ? 'Tithes & Offerings' : type === 'connect' ? 'Connect with us' : '')
  textForm.elements.body.value = entry?.body || ''
  textForm.elements.qr.value = entry?.qr || ''
  if (type === 'text') {
    editingCelebrants = null
    renderTemplateChoices()
    textForm.elements.template.value = ''
    textForm.elements.textLayout.value = entry?.layout || 'standard'
    textForm.elements.textFrame.value = entry?.frame || 'none'
    textForm.elements.textAdvance.value = String(entry?.advance || 0)
    editingCelebrants = entry?.celebrants || null
    setTextPicture(entry?.picture || '')
  }
  app.ui.textDialog.showModal()
  if (type === 'text') renderTextPreview()
  textForm.elements.title.focus()
}

// The saved links as ticks (on this slide or not) and stars (the big QR code).
// An entry with no chosen links shows them all, including links added later.
function renderConnectPicks({ linkIds = [], featuredId = '' }) {
  const links = app.state.branding.links
  const box = app.ui.textDialog.querySelector('[data-connect-picks]')
  const featured = links.some(link => link.id === featuredId) ? featuredId : links[0]?.id
  box.innerHTML = links.length
    ? links.map(link => {
      const info = platformInfo(link.platform)
      const on = !linkIds.length || linkIds.includes(link.id)
      return `<div class="connect-pick">
        <label><input type="checkbox" name="link" value="${escapeHtml(link.id)}"${on ? ' checked' : ''}><span class="link-row-icon" style="--platform:${info.color}">${platformIcon(link.platform)}</span><span>${escapeHtml(info.name)} <small>${escapeHtml(linkText(link))}</small></span></label>
        <label class="connect-star" title="The big QR code"><input type="radio" name="featured" value="${escapeHtml(link.id)}"${link.id === featured ? ' checked' : ''}><span>★</span></label>
      </div>`
    }).join('')
    : '<p class="hint">No links saved yet. Add your social media and website with the button below.</p>'
}

function connectValues() {
  if (editingEntry.type !== 'connect') return {}
  const boxes = [...textForm.querySelectorAll('[data-connect-picks] [name=link]')]
  const chosen = boxes.filter(box => box.checked).map(box => box.value)
  return {
    layout: textForm.elements.layout.value,
    // Every link ticked is stored as "all", so links added later join the slide too.
    linkIds: chosen.length === boxes.length ? [] : chosen.length ? chosen : ['none'],
    featuredId: textForm.querySelector('[data-connect-picks] [name=featured]:checked')?.value || ''
  }
}

function describeEntry(entry) {
  const described = describeEntryText(entry)
  const extras = []
  if (entry.type === 'song' && entry.arrangement?.length) extras.push(arrangementCodes(entry.arrangement))
  if (entry.type === 'song' && entry.playKey) extras.push(`in ${entry.playKey}`)
  const look = findLook(app.state.looks, entry.lookId)
  if (look) extras.push(`◐ ${look.name}`)
  if (entry.stageOnly) extras.push('stage only')
  if (entry.streamOnly) extras.push('livestream only')
  if (entry.stageNotes) extras.push('stage notes')
  return extras.length ? { ...described, detail: [described.detail, ...extras].filter(Boolean).join(' · ') } : described
}

function describeEntryText(entry) {
  if (entry.type === 'section') return { title: entry.title || 'Section', detail: '' }
  if (entry.type === 'song') {
    const song = app.state.songs.find(item => item.id === entry.songId)
    return song ? { title: song.title, detail: song.author } : { title: entry.title || 'Missing song', detail: 'Not in the song library', missing: true }
  }
  if (entry.type === 'text' && entry.celebrants?.length) return { title: `🎉 ${entry.title || 'Celebrations'}`, detail: entry.celebrants.map(person => person.name).join(', ') }
  if (entry.type === 'text') return { title: entry.title || 'Text slide', detail: plainText(entry.body).split('\n')[0] }
  if (entry.type === 'points') return { title: entry.title || 'Sermon points', detail: `${entry.body.split('\n').filter(Boolean).length} points` }
  if (entry.type === 'giving') return { title: entry.title || 'Giving', detail: entry.qr ? 'With QR code' : entry.body.split('\n')[0] }
  if (entry.type === 'connect') {
    const count = entry.linkIds?.length ? entry.linkIds.filter(id => app.state.branding.links.some(link => link.id === id)).length : app.state.branding.links.length
    return { title: entry.title || 'Connect', detail: count ? `${count} link${count === 1 ? '' : 's'}` : 'No links yet' }
  }
  if (entry.type === 'media') return { title: entry.title, detail: app.mediaDetail(entry) }
  return { title: entry.parsed.reference, detail: translationInfo(entry.translation).abbreviation }
}

function flashTab(name) {
  const tab = document.querySelector(`.tab[data-tab="${name}"]`)
  tab.classList.remove('flash')
  requestAnimationFrame(() => tab.classList.add('flash'))
}
