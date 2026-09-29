// Output windows: the projector, the stage display, screen choice and the livestream window.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { buildStageFeed } from '../stage-feed.js'
import { escapeHtml } from '../html.js'
import { normalizeStreamSettings } from '../stream-settings.js'
import { openOutput } from '../presenter.js'
import { translationInfo } from '../bible.js'

let app = null

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    readScreens: { get: () => readScreens, enumerable: true },
    openProjector: { get: () => openProjector, enumerable: true },
    openStage: { get: () => openStage, enumerable: true },
    sendStage: { get: () => sendStage, enumerable: true },
    openScreensDialog: { get: () => openScreensDialog, enumerable: true }
  })
}

// Projector, stage display and screens: runs where this section used to be in src/main.js.
export function setupOutputs() {
  app.$('#openOutput').addEventListener('click', openProjector)

  app.desktop?.onOutputState?.(setProjectorState)

  app.desktop?.onStageState?.(setStageState)
}

// Screens: runs where this section used to be in src/main.js.
export function setupScreens() {
  app.$('#screensButton')?.addEventListener('click', openScreensDialog)

  app.$('#projectorStatusItem').addEventListener('click', () => (app.desktop?.isDesktop ? openScreensDialog() : openProjector()))

  for (const select of [app.$('#projectorScreen'), app.$('#stageScreen')]) {
    select.addEventListener('change', async () => {
      saveScreens()
      // Move a window that is already open to its newly chosen screen.
      if (select.id === 'projectorScreen' && app.state.projectorOpen) await openProjector()
      if (select.id === 'stageScreen' && app.state.stageOpen) await openStage()
    })
  }

  app.ui.screensDialog.addEventListener('click', async event => {
    if (event.target.closest('[data-identify]')) app.desktop.identifyDisplays()
    if (event.target.closest('[data-open-projector-here]')) await openProjector()
    if (event.target.closest('[data-open-stage-here]')) await openStage()
  })

  for (const dialog of [app.ui.alertDialog, app.ui.countdownDialog, app.ui.stageDialog, app.ui.screensDialog, app.ui.loopDialog, app.ui.summaryDialog, app.ui.phoneDialog, app.ui.migrationDialog, app.ui.inputDialog]) {
    for (const button of dialog.querySelectorAll('[data-close]')) button.addEventListener('click', () => dialog.close())
  }

  app.ui.autoMode.addEventListener('change', event => {
    app.state.autoMode = event.target.value
    localStorage.setItem('spoken-word-auto', app.state.autoMode)
    app.cancelCountdown()
  })

  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => {
      for (const other of document.querySelectorAll('.tab')) {
        other.classList.toggle('active', other === tab)
        other.setAttribute('aria-selected', String(other === tab))
      }
      for (const panel of document.querySelectorAll('.tab-panel')) panel.hidden = panel.dataset.panel !== tab.dataset.tab
    })
  }
}

// Livestream window: runs where this section used to be in src/main.js.
export function setupLivestream() {
  if (app.desktop?.isDesktop) {
    app.$('#streamOptions').parentElement.addEventListener('change', event => {
      const setting = event.target.dataset?.stream
      if (!setting) return
      const value = event.target.type === 'checkbox' ? event.target.checked : event.target.type === 'range' ? Number(event.target.value) : event.target.value
      app.state.stream = normalizeStreamSettings({ ...app.state.stream, [setting]: value })
      try { localStorage.setItem('spoken-word-stream', JSON.stringify(app.state.stream)) } catch {}
      app.refreshShow('live')
    })
    app.ui.screensDialog.querySelector('[data-toggle-stream]').addEventListener('click', () => {
      if (app.state.streamOpen) app.desktop.closeStream()
      else app.desktop.openStream()
    })
    app.desktop.onStreamState(({ open }) => {
      app.state.streamOpen = open
      renderStreamOptions()
      app.renderChips()
    })
    renderStreamOptions()
  }
}

function readScreens() {
  try { return { projector: '', stage: '', ...JSON.parse(localStorage.getItem('spoken-word-screens')) } } catch { return { projector: '', stage: '' } }
}

function setProjectorState({ open, externalDisplay }) {
  app.state.projectorOpen = open
  app.ui.outputStatus.textContent = open ? (externalDisplay ? 'Projector on its own screen' : 'Projector in a window') : 'Projector closed'
  app.$('#projectorStatusItem').title = app.ui.outputStatus.textContent
  app.ui.projectorDot.classList.toggle('on', open)
  app.$('#openOutput').textContent = open ? 'Show projector' : 'Open projector'
  app.saveSession()
}

function setStageState({ open, externalDisplay }) {
  app.state.stageOpen = open
  const text = open ? (externalDisplay ? 'Stage display on its own screen' : 'Stage display in a window') : 'Stage display off'
  if (app.$('#stageStatus')) app.$('#stageStatus').textContent = text
  if (app.$('#stageStatusItem')) app.$('#stageStatusItem').title = text
  app.$('#stageDot')?.classList.toggle('on', open)
  app.saveSession()
  app.$('#stageDialogStatus').textContent = open ? `${text}.` : 'The stage display is off.'
  app.ui.stageDialog.querySelector('[data-toggle-stage]').textContent = open ? 'Close stage display' : 'Open stage display'
  if (open) sendStage()
}

async function openProjector() {
  try {
    const result = await openOutput(app.state.screens.projector || undefined)
    setProjectorState({ open: true, externalDisplay: result?.externalDisplay })
    app.refreshShow('live')
  } catch {
    app.ui.outputStatus.textContent = 'Could not open the projector'
  }
}

async function openStage() {
  const result = await app.desktop.openStage(app.state.screens.stage || undefined)
  setStageState({ open: true, externalDisplay: result?.externalDisplay })
}

// The item after the live one in the order of service, for the stage display's "next" line.
function nextEntryTitle() {
  const items = app.currentService().items
  const index = items.findIndex(entry => entry.id === (app.state.liveEntryId || app.state.previewEntryId))
  const next = index === -1 ? null : items.slice(index + 1).find(entry => entry.type !== 'section')
  return next ? app.describeEntry(next).title : null
}

function sendStage() {
  if (!app.desktop?.isDesktop) return
  app.desktop.sendToStage({ ...buildStageFeed({
    live: app.show.live,
    liveSlide: app.show.liveSlide,
    mode: app.show.mode,
    translation: app.show.live?.kind === 'scripture' ? translationInfo(app.show.live.translation).abbreviation : undefined,
    nextEntryTitle: nextEntryTitle(),
    message: app.state.stageMessage,
    timer: app.state.stageTimer,
    countdown: app.state.screenCountdown,
    chords: app.state.stageChords.show ? { ...app.state.stageChords, key: app.show.live?.playKey || app.state.stageChords.key } : null
  }), ...app.stageFeedExtras() })
}

async function renderScreens() {
  const displays = await app.desktop.listDisplays()
  const options = selected => `<option value="">Automatic</option>` +
    displays.map(display => `<option value="${display.id}"${display.id === selected ? ' selected' : ''}>${escapeHtml(display.label)}</option>`).join('')
  app.$('#projectorScreen').innerHTML = options(app.state.screens.projector)
  app.$('#stageScreen').innerHTML = options(app.state.screens.stage)
  app.$('#screensSummary').textContent = displays.length > 1
    ? `${displays.length} screens are connected.`
    : 'Only this computer’s screen is connected, so the projector and stage display open as windows.'
}

function saveScreens() {
  app.state.screens = { projector: app.$('#projectorScreen').value, stage: app.$('#stageScreen').value }
  localStorage.setItem('spoken-word-screens', JSON.stringify(app.state.screens))
}

async function openScreensDialog() {
  await renderScreens()
  app.ui.screensDialog.showModal()
}

function renderStreamOptions() {
  for (const control of document.querySelectorAll('[data-stream]')) {
    if (control.type === 'checkbox') control.checked = Boolean(app.state.stream[control.dataset.stream])
    else control.value = app.state.stream[control.dataset.stream]
  }
  const toggle = app.ui.screensDialog.querySelector('[data-toggle-stream]')
  if (toggle) toggle.textContent = app.state.streamOpen ? 'Close livestream window' : 'Open livestream window'
}
