import { givingItem } from '../show-controller.js'
import { qrSvg } from '../qr.js'
import { escapeHtml } from '../html.js'

const STORAGE_KEY = 'spoken-word-conference'
// Which outputs this church actually uses: only these turn the health light amber when they are off.
export const HEALTH_CHECKS = ['projector', 'voice', 'stage', 'sharing', 'stream']
const DEFAULT_REQUIRED = ['projector']

let app = null

export function normalizeConferenceSettings(value) {
  const input = value && typeof value === 'object' ? value : {}
  const handout = input.handout && typeof input.handout === 'object' && input.handout.file
    ? { title: String(input.handout.title || 'Conference handout').trim().slice(0, 80) || 'Conference handout', file: String(input.handout.file) }
    : null
  const required = Array.isArray(input.required) ? HEALTH_CHECKS.filter(key => input.required.includes(key)) : DEFAULT_REQUIRED
  return {
    enabled: input.enabled === true,
    required,
    name: String(input.name || '').trim().slice(0, 80),
    handout
  }
}

export function readStoredConferenceSettings() {
  try { return normalizeConferenceSettings(JSON.parse(localStorage.getItem(STORAGE_KEY))) } catch { return normalizeConferenceSettings() }
}

export function register(context) {
  app = context
  Object.defineProperties(app, {
    setConferenceSettings: { get: () => setConferenceSettings, enumerable: true },
    updateHealth: { get: () => updateHealth, enumerable: true },
    chooseHandoutPdf: { get: () => chooseHandoutPdf, enumerable: true },
    renderPhoneHandout: { get: () => renderPhoneHandout, enumerable: true }
  })
}

function saveLocal(settings) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)) } catch {}
}

function setConferenceSettings(next, { save = true } = {}) {
  app.state.conference = normalizeConferenceSettings(next)
  saveLocal(app.state.conference)
  if (save) app.saveSettings()
  app.renderChips()
  updateHealth()
  renderConferenceDialog()
  renderHandoutInPhoneDialog()
  app.sendWeb()
}

function healthItems() {
  const lowerThirdReady = app.state.streamOpen || app.state.ndi?.running
  return [
    { key: 'projector', label: 'Projector', ok: app.state.projectorOpen, text: app.state.projectorOpen ? 'Open' : 'Closed' },
    { key: 'voice', label: 'Voice', ok: app.voice?.listening, text: app.voice?.listening ? 'Listening' : 'Stopped' },
    { key: 'stage', label: 'Stage', ok: app.state.stageOpen, text: app.state.stageOpen ? 'Open' : 'Off' },
    { key: 'sharing', label: 'Phones', ok: app.state.sharing, text: app.state.sharing ? 'Sharing' : 'Off' },
    { key: 'stream', label: 'Stream', ok: lowerThirdReady, text: app.state.ndi?.running ? 'NDI' : app.state.streamOpen ? 'Window' : 'Off' }
  ]
}

function updateHealth() {
  const item = app.$('#healthStatusItem')
  if (!item) return
  const checks = healthItems()
  const ready = checks.filter(check => check.ok).length
  const required = checks.filter(check => app.state.conference.required.includes(check.key))
  const warning = required.some(check => !check.ok)
  const label = app.state.conference.enabled ? 'Conference' : 'Health'
  app.$('#healthStatus').textContent = required.length ? `${label} ${required.filter(check => check.ok).length}/${required.length}` : `${label} ${ready}/${checks.length}`
  app.$('#healthDot').classList.toggle('on', !warning)
  app.$('#healthDot').classList.toggle('warn', warning)
  item.title = checks.map(check => `${check.label}: ${check.text}${app.state.conference.required.includes(check.key) ? ' (needed)' : ''}`).join('\n')
  renderConferenceDialog()
}

function handoutUrl(status) {
  return status?.running ? `http://${status.address}:${status.port}/handout` : ''
}

function renderHandoutInPhoneDialog(status = null) {
  const handout = app.state.conference.handout
  const card = app.$('#handoutShareCard')
  const statusLine = app.$('#handoutStatus')
  if (statusLine) statusLine.textContent = handout ? `${handout.title} is ready to share.` : 'Choose a PowerPoint-exported PDF to share with the congregation.'
  if (!card) return
  card.hidden = !handout || !app.state.sharing
  if (!handout) return
  if (!status?.running) {
    app.ui.phoneDialog.querySelector('[data-url="handout"]').textContent = 'Start sharing to make the QR code.'
    app.ui.phoneDialog.querySelector('[data-qr="handout"]').innerHTML = ''
    return
  }
  const url = handoutUrl(status)
  app.ui.phoneDialog.querySelector('[data-url="handout"]').textContent = url
  app.ui.phoneDialog.querySelector('[data-qr="handout"]').innerHTML = qrSvg(url, { size: 150 })
}

async function chooseHandoutPdf() {
  if (!app.desktop?.isDesktop) return window.alert('PDF handouts can be shared from the desktop app.')
  const handout = await app.desktop.chooseHandoutPdf()
  if (!handout) return null
  setConferenceSettings({ ...app.state.conference, handout })
  if (app.state.sharing) renderHandoutInPhoneDialog(await app.desktop.serverStatus().catch(() => null))
  if (!app.state.sharing) app.showToast('Handout added. Start sharing in Phones to show its QR code.')
  else app.showToast('Handout QR code is ready in Phones.')
  return handout
}

async function showHandoutQr() {
  const handout = app.state.conference.handout
  if (!handout) return chooseHandoutPdf()
  const status = await app.desktop.serverStatus()
  if (!status.running) return app.showToast('Start sharing first so phones can open the handout.')
  app.previewItem({ ...givingItem({ id: 'handout-qr', title: handout.title, body: 'Scan the code to open the conference handout.\nConnect to the church Wi-Fi first.', qr: handoutUrl(status) }) })
  app.ui.phoneDialog.close()
}

async function copyHandoutLink() {
  const status = await app.desktop.serverStatus()
  const url = handoutUrl(status)
  if (!url) return app.showToast('Start sharing first so the handout has a network address.')
  await (app.desktop?.copyText ?? (text => navigator.clipboard.writeText(text)))(url)
  app.showToast('Handout address copied.')
}

function renderConferenceDialog() {
  const dialog = app.ui.conferenceDialog
  if (!dialog?.open) return
  dialog.querySelector('[data-conference-enabled]').checked = app.state.conference.enabled
  dialog.querySelector('[data-conference-name]').value = app.state.conference.name
  dialog.querySelector('[data-conference-handout]').textContent = app.state.conference.handout ? app.state.conference.handout.title : 'No handout selected.'
  dialog.querySelector('[data-health-list]').innerHTML = healthItems().map(item => `
    <div class="health-row ${item.ok ? 'ok' : app.state.conference.required.includes(item.key) ? 'warn' : ''}">
      <span class="status-dot ${item.ok ? 'on' : app.state.conference.required.includes(item.key) ? 'warn' : ''}"></span>
      <strong>${escapeHtml(item.label)}</strong>
      <span>${escapeHtml(item.text)}</span>
      <label class="health-needed"><input type="checkbox" data-health-required="${item.key}"${app.state.conference.required.includes(item.key) ? ' checked' : ''}> Needed</label>
    </div>`).join('')
}

export function setupConference() {
  app.$('#conferenceButton')?.addEventListener('click', () => setConferenceSettings({ ...app.state.conference, enabled: !app.state.conference.enabled }))
  app.$('#healthStatusItem')?.addEventListener('click', () => {
    renderConferenceDialog()
    app.ui.conferenceDialog.showModal()
  })
  app.ui.conferenceDialog.addEventListener('input', event => {
    if (event.target.dataset.conferenceName !== undefined) setConferenceSettings({ ...app.state.conference, name: event.target.value }, { save: false })
  })
  app.ui.conferenceDialog.addEventListener('change', event => {
    if (event.target.dataset.conferenceEnabled !== undefined) setConferenceSettings({ ...app.state.conference, enabled: event.target.checked })
    const key = event.target.dataset.healthRequired
    if (key) {
      const required = new Set(app.state.conference.required)
      if (event.target.checked) required.add(key)
      else required.delete(key)
      setConferenceSettings({ ...app.state.conference, required: [...required] })
    }
    if (event.target.dataset.conferenceName !== undefined) setConferenceSettings({ ...app.state.conference, name: event.target.value })
  })
  app.ui.conferenceDialog.addEventListener('click', event => {
    if (event.target.closest('[data-close]')) app.ui.conferenceDialog.close()
    if (event.target.closest('[data-choose-handout]')) chooseHandoutPdf()
    if (event.target.closest('[data-clear-handout]')) setConferenceSettings({ ...app.state.conference, handout: null })
  })
  app.ui.phoneDialog.addEventListener('click', event => {
    if (event.target.closest('[data-choose-handout]')) chooseHandoutPdf()
    if (event.target.closest('[data-clear-handout]')) setConferenceSettings({ ...app.state.conference, handout: null })
    if (event.target.closest('[data-show-handout-qr]')) showHandoutQr()
    if (event.target.closest('[data-copy-handout]')) copyHandoutLink()
  })
  app.ui.phoneDialog.addEventListener('close', () => renderHandoutInPhoneDialog())
  setInterval(updateHealth, 2000)
  updateHealth()
}

export function renderPhoneHandout(status) {
  renderHandoutInPhoneDialog(status)
}
