// Live tools: top-bar chips, alerts, the countdown screen, stage messages and the pre-service loop.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { ICONS } from '../operator-layout.js'
import { alertDuration, formatDuration, nextClockTime, remaining } from '../timers.js'
import { announcementEntry, saveAnnouncement } from '../announcements.js'
import { escapeHtml } from '../html.js'
import { loopItem } from '../show-controller.js'
import { writeStore } from '../storage.js'

let app = null
let alertTimer
let alertForm
let countdownForm
let loopForm

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    renderChips: { get: () => renderChips, enumerable: true },
    renderAnnouncementLibrary: { get: () => renderAnnouncementLibrary, enumerable: true },
    loadAnnouncement: { get: () => loadAnnouncement, enumerable: true },
    openLoopDialog: { get: () => openLoopDialog, enumerable: true },
    stopLoop: { get: () => stopLoop, enumerable: true }
  })
}

// Live chips in the top bar: runs where this section used to be in src/main.js.
export function setupLiveChips() {
  app.$('#liveChips').addEventListener('click', event => {
    const chip = event.target.closest('[data-chip]')?.dataset.chip
    if (chip === 'alert') stopAlert()
    if (chip === 'countdown') stopCountdownScreen()
    if (chip === 'timer') setStageTimer(null)
    if (chip === 'message') setStageMessage(null)
    if (chip === 'loop') stopLoop()
    if (chip === 'sharing') app.openPhoneDialog()
    if (chip === 'conference') app.ui.conferenceDialog.showModal()
    if (chip === 'update') app.openUpdatesDialog()
    if (chip === 'stream') app.openLowerThirds()
    if (chip === 'lower-third') app.toggleLowerThird(true)
    if (chip === 'lt-take') app.lowerThirdAction('lt-take')
    if (chip === 'name-title') {
      app.state.nameTitle = null
      app.refreshShow('live')
      renderChips()
    }
  })

  setInterval(renderChips, 1000)
}

// Alerts: runs where this section used to be in src/main.js.
export function setupAlerts() {
  alertTimer = null

  alertForm = app.ui.alertDialog.querySelector('form')

  app.$('#alertButton').addEventListener('click', () => {
    app.ui.alertDialog.querySelector('[data-stop-alert]').hidden = !app.state.alert
    renderAnnouncementLibrary()
    app.ui.alertDialog.showModal()
    alertForm.elements.text.focus()
  })

  app.ui.alertDialog.addEventListener('click', event => {
    const savedId = event.target.closest('[data-announcement]')?.dataset.announcement
    if (savedId) loadAnnouncement(savedId)
    if (event.target.closest('[data-save-announcement]')) {
      const value = currentAnnouncement()
      if (!value.text.trim()) return alertForm.elements.text.focus()
      app.state.announcements = saveAnnouncement(app.state.announcements, value)
      persistAnnouncements()
      loadAnnouncement(app.state.announcements.find(item => item.id === value.id)?.id || app.state.announcements[0].id)
      app.showToast('Announcement saved for future services.')
    }
    if (event.target.closest('[data-delete-announcement]')) {
      const id = alertForm.elements.announcementId.value
      app.state.announcements = app.state.announcements.filter(item => item.id !== id)
      persistAnnouncements()
      alertForm.reset()
      alertForm.elements.repeats.value = '2'
      app.ui.alertDialog.querySelector('[data-delete-announcement]').hidden = true
    }
    if (event.target.closest('[data-add-announcement-service]')) {
      const entry = announcementEntry(currentAnnouncement())
      if (!entry) return alertForm.elements.text.focus()
      app.addToService(entry)
      app.showToast('Announcement added to the service.')
    }
    if (event.target.closest('[data-stop-alert]')) {
      stopAlert()
      app.ui.alertDialog.close()
    }
  })

  alertForm.addEventListener('submit', event => {
    const text = alertForm.elements.text.value.replace(/\s+/g, ' ').trim()
    if (!text) return event.preventDefault()
    sendAlert(text, Number(alertForm.elements.repeats.value))
  })
}

// Countdown screen: runs where this section used to be in src/main.js.
export function setupCountdownScreen() {
  countdownForm = app.ui.countdownDialog.querySelector('form')

  app.$('#countdownButton').addEventListener('click', () => {
    app.ui.countdownDialog.querySelector('[data-stop-countdown]').hidden = app.show.mode !== 'countdown'
    app.ui.countdownDialog.showModal()
  })

  countdownForm.addEventListener('submit', event => {
    const kind = countdownForm.elements.kind.value
    const endsAt = kind === 'until'
      ? nextClockTime(countdownForm.elements.until.value)
      : Date.now() + Math.max(1, Number(countdownForm.elements.minutes.value) || 5) * 60_000
    if (!endsAt) {
      event.preventDefault()
      return window.alert('Enter a time such as 10:30.')
    }
    app.state.screenCountdown = { endsAt, label: countdownForm.elements.label.value.trim() }
    app.show.showMode('countdown')
    renderChips()
  })

  app.ui.countdownDialog.querySelector('[data-stop-countdown]').addEventListener('click', () => {
    stopCountdownScreen()
    app.ui.countdownDialog.close()
  })
}

// Stage messages and the sermon timer: runs where this section used to be in src/main.js.
export function setupStageMessages() {
  app.$('#stageButton')?.addEventListener('click', () => app.ui.stageDialog.showModal())

  app.$('#stageStatusItem')?.addEventListener('click', () => app.ui.stageDialog.showModal())

  app.ui.stageDialog.addEventListener('click', async event => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.dataset.message) app.$('#stageMessageInput').value = target.dataset.message
    if (target.dataset.message || target.dataset.sendMessage !== undefined) {
      const text = app.$('#stageMessageInput').value.trim()
      if (text) setStageMessage(text)
    }
    if (target.dataset.clearMessage !== undefined) setStageMessage(null)
    if (target.dataset.timer) setStageTimer(target.dataset.timer === 'stop' ? null : target.dataset.timer)
    if (target.dataset.toggleStage !== undefined) {
      if (app.state.stageOpen) await app.desktop.closeStage()
      else await app.openStage()
    }
  })

  for (const control of [app.$('#stageChordsToggle'), app.$('#stageKey')]) {
    control.addEventListener('change', () => {
      app.state.stageChords = { show: app.$('#stageChordsToggle').checked, key: app.$('#stageKey').value }
      app.sendStage()
    })
  }

  app.$('#stageMessageInput').addEventListener('keydown', event => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const text = event.target.value.trim()
    if (text) setStageMessage(text)
  })
}

// Pre-service loop: runs where this section used to be in src/main.js.
export function setupLoop() {
  loopForm = app.ui.loopDialog.querySelector('form')

  loopForm.addEventListener('submit', async event => {
    const chosen = [...app.ui.loopDialog.querySelectorAll('[data-loop-items] input:checked')].map(input => input.value)
    const entries = app.currentService().items.filter(entry => chosen.includes(entry.id))
    if (!entries.length) {
      event.preventDefault()
      return window.alert('Choose at least one slide for the loop.')
    }
    const items = (await Promise.all(entries.map(app.itemForEntry))).filter(Boolean)
    const seconds = Math.min(120, Math.max(3, Number(loopForm.elements.seconds.value) || 8))
    const endsAt = loopForm.elements.corner.checked ? nextClockTime(loopForm.elements.until.value) : null
    startLoop(loopItem(items), seconds, endsAt ? { endsAt, label: loopForm.elements.cornerLabel.value.trim() } : null)
  })

  app.ui.loopDialog.querySelector('[data-stop-loop]').addEventListener('click', () => {
    stopLoop()
    app.ui.loopDialog.close()
  })
}

function renderChips() {
  const chips = []
  if (app.state.alert) chips.push(`<button type="button" class="chip alert" data-chip="alert" title="Stop the alert">${ICONS.bell}<span>Alert scrolling</span><b>Stop</b></button>`)
  if (app.show.mode === 'countdown' && app.state.screenCountdown) chips.push(`<button type="button" class="chip countdown" data-chip="countdown" title="Stop the countdown">${ICONS.timer}<span>${formatDuration(remaining(app.state.screenCountdown.endsAt))}</span><b>Stop</b></button>`)
  if (app.state.stageTimer) {
    const time = app.state.stageTimer.kind === 'countdown' ? formatDuration(app.state.stageTimer.endsAt - Date.now()) : formatDuration(Date.now() - app.state.stageTimer.startedAt)
    chips.push(`<button type="button" class="chip timer${app.state.stageTimer.kind === 'countdown' && Date.now() > app.state.stageTimer.endsAt ? ' over' : ''}" data-chip="timer" title="Stop the sermon timer">${ICONS.timer}<span>Sermon ${time}</span><b>Stop</b></button>`)
  }
  if (app.state.sharing) chips.push(`<button type="button" class="chip sharing" data-chip="sharing" title="Phones and livestream">${ICONS.phone}<span>Sharing on network</span><b>Open</b></button>`)
  if (app.state.conference?.enabled) {
    const name = app.state.conference.name ? ` · ${app.state.conference.name}` : ''
    chips.push(`<button type="button" class="chip conference" data-chip="conference" title="Conference readiness">${ICONS.screens}<span>Conference${escapeHtml(name)}</span><b>Health</b></button>`)
  }
  if (app.state.update?.available) chips.push(`<button type="button" class="chip update" data-chip="update" title="A newer VerseLuma version is available"><span>Update available</span><b>Open</b></button>`)
  if (!app.state.lowerThirdVisible) chips.push(`<button type="button" class="chip alert" data-chip="lower-third" title="Show the livestream lower third again (G)">${ICONS.message}<span>Lower third hidden</span><b>Show</b></button>`)
  if (app.state.nameTitle && (!app.state.nameTitle.until || app.state.nameTitle.until > Date.now())) chips.push(`<button type="button" class="chip message" data-chip="name-title" title="Hide the name title">${ICONS.message}<span>${escapeHtml(app.state.nameTitle.name)}</span><b>Hide</b></button>`)
  const lowerThird = app.lowerThirdStatus()
  if (lowerThird.captionWaiting) chips.push(`<button type="button" class="chip preview" data-chip="lt-take" title="Take the new caption to the livestream (T)">${ICONS.message}<span>Caption waiting</span><b>Take</b></button>`)
  else if (lowerThird.cued) chips.push(`<button type="button" class="chip preview" data-chip="lt-take" title="Take this graphic to the livestream (T)">${ICONS.message}<span>Next: ${escapeHtml(lowerThird.cued.name)}</span><b>Take</b></button>`)
  if (app.state.ndi?.running) chips.push(`<button type="button" class="chip sharing" data-chip="stream" title="NDI output settings">${ICONS.screens}<span>NDI · ${app.state.ndi.connections} watching</span><b>Settings</b></button>`)
  if (app.state.streamOpen) chips.push(`<button type="button" class="chip sharing" data-chip="stream" title="Livestream window settings">${ICONS.screens}<span>Livestream window</span><b>Settings</b></button>`)
  if (app.state.loop) chips.push(`<button type="button" class="chip loop" data-chip="loop" title="Stop the pre-service loop"><span>Pre-service loop</span><b>Stop</b></button>`)
  if (app.state.stageMessage) chips.push(`<button type="button" class="chip message" data-chip="message" title="Clear the message">${ICONS.message}<span>“${escapeHtml(app.state.stageMessage.text)}”</span><b>Clear</b></button>`)
  app.$('#liveChips').innerHTML = chips.join('')
}

function sendAlert(text, repeats) {
  clearTimeout(alertTimer)
  app.state.alert = { id: Date.now(), text, repeats }
  app.refreshShow('live')
  renderChips()
  // A limited alert clears itself once it has scrolled past the given number of times.
  if (repeats > 0) alertTimer = setTimeout(stopAlert, alertDuration(text, repeats) + 1000)
}

function stopAlert() {
  clearTimeout(alertTimer)
  app.state.alert = null
  app.refreshShow('live')
  renderChips()
}

function renderAnnouncementLibrary() {
  app.$('#announcementLibrary').innerHTML = app.state.announcements.length
    ? app.state.announcements.map(item => `<button type="button" class="announcement-choice" data-announcement="${escapeHtml(item.id)}"><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.text)}</span></button>`).join('')
    : '<p class="hint">No saved announcements yet.</p>'
}

function loadAnnouncement(id) {
  const item = app.state.announcements.find(entry => entry.id === id)
  if (!item) return
  alertForm.elements.announcementId.value = item.id
  alertForm.elements.title.value = item.title
  alertForm.elements.text.value = item.text
  alertForm.elements.repeats.value = String(item.repeats)
  app.ui.alertDialog.querySelector('[data-delete-announcement]').hidden = false
  alertForm.elements.text.focus()
  const gap = item.text.indexOf('___')
  if (gap !== -1) alertForm.elements.text.setSelectionRange(gap, gap + 3)
}

function currentAnnouncement() {
  return {
    id: alertForm.elements.announcementId.value || undefined,
    title: alertForm.elements.title.value,
    text: alertForm.elements.text.value,
    repeats: Number(alertForm.elements.repeats.value),
    pinned: true
  }
}

function persistAnnouncements() {
  writeStore('announcements', app.state.announcements)
  renderAnnouncementLibrary()
}

function stopCountdownScreen() {
  if (app.show.mode === 'countdown') app.show.toggleMode('countdown')
  renderChips()
}

function setStageMessage(text) {
  app.state.stageMessage = text ? { id: Date.now(), text, fullScreen: app.$('#stageMessageFull').checked } : null
  if (text) app.rememberStageMessage(text)
  app.sendStage()
  renderChips()
}

function setStageTimer(kind) {
  const minutes = Math.max(1, Number(app.$('#sermonMinutes').value) || 30)
  const fullScreen = app.$('#stageTimerFull').checked
  app.state.stageTimer = kind === 'countdown' ? { kind, endsAt: Date.now() + minutes * 60_000, label: 'Sermon', fullScreen }
    : kind === 'elapsed' ? { kind, startedAt: Date.now(), label: 'Sermon', fullScreen }
      : null
  app.sendStage()
  renderChips()
}

async function openLoopDialog() {
  const candidates = app.currentService().items.filter(entry => ['text', 'giving', 'connect', 'points', 'media'].includes(entry.type))
  const list = app.ui.loopDialog.querySelector('[data-loop-items]')
  list.innerHTML = candidates.length
    ? candidates.map(entry => `<label class="radio"><input type="checkbox" value="${escapeHtml(entry.id)}" ${entry.type === 'points' ? '' : 'checked'}><span>${escapeHtml(app.describeEntry(entry).title)}</span><small>${escapeHtml(entry.type)}</small></label>`).join('')
    : '<p class="hint">Add announcements, a giving slide or pictures to the service first, then choose them here.</p>'
  app.ui.loopDialog.querySelector('[data-stop-loop]').hidden = !app.state.loop
  app.ui.loopDialog.showModal()
}

function startLoop(item, seconds, corner) {
  stopLoop()
  app.previewItem(item)
  app.goLive(0)
  app.state.loop = { key: app.show.live.key, corner, timer: setInterval(() => {
    if (app.show.live?.key !== app.state.loop?.key) return stopLoop()
    app.show.setLiveIndex((app.show.live.index + 1) % app.show.live.slides.length)
  }, seconds * 1000) }
  app.refreshShow('live')
  renderChips()
}

function stopLoop() {
  if (!app.state.loop) return
  clearInterval(app.state.loop.timer)
  app.state.loop = null
  app.refreshShow('live')
  renderChips()
}
