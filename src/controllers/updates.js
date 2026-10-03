import { escapeHtml } from '../html.js'

const LAST_CHECK_KEY = 'spoken-word-update-last-check'
const SNOOZE_KEY = 'spoken-word-update-snooze'
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000
const SNOOZE_MS = 24 * 60 * 60 * 1000
let prompt = null

let app = null

export function register(context) {
  app = context
  Object.defineProperties(app, {
    openUpdatesDialog: { get: () => openUpdatesDialog, enumerable: true },
    openUpdatePrompt: { get: () => openUpdatePrompt, enumerable: true },
    checkForUpdates: { get: () => checkForUpdates, enumerable: true }
  })
}

function setState(changes) {
  app.state.update = { ...(app.state.update || {}), ...changes }
  renderUpdatePanel()
  app.renderChips?.()
}

function updateUrl() {
  const result = app.state.update?.result
  return result?.url || app.state.update?.info?.storeUrl || ''
}

function statusText() {
  const update = app.state.update || {}
  if (update.checking) return 'Checking for updates...'
  if (update.error) return update.error
  if (update.result?.updateAvailable) return `Version ${update.result.latestVersion} is available.`
  if (update.result) return `You are up to date on ${update.info?.version || update.result.currentVersion}.`
  return 'Check when you have internet access, or use Microsoft Store > Library > Get updates.'
}

function renderUpdatePanel() {
  const dialog = app.ui.shortcutsDialog
  if (!dialog) return
  const update = app.state.update || {}
  const info = update.info || {}
  const result = update.result
  const version = dialog.querySelector('[data-app-version]')
  const status = dialog.querySelector('[data-update-status]')
  const notes = dialog.querySelector('[data-update-notes]')
  const check = dialog.querySelector('[data-check-updates]')
  const open = dialog.querySelector('[data-open-update]')
  if (version) version.textContent = info.version ? `Installed version ${info.version}` : 'Installed version unavailable'
  if (status) {
    status.textContent = statusText()
    status.classList.toggle('good', Boolean(result && !result.updateAvailable && !update.error))
    status.classList.toggle('warn', Boolean(result?.updateAvailable))
    status.classList.toggle('bad', Boolean(update.error))
  }
  if (notes) {
    notes.hidden = !result?.releaseNotes
    notes.textContent = result?.releaseNotes || ''
  }
  if (check) {
    check.disabled = update.checking || !app.desktop?.checkForUpdates
    check.textContent = update.checking ? 'Checking...' : 'Check for updates'
  }
  if (open) {
    const url = updateUrl()
    open.hidden = !url
    open.textContent = result?.storeUrl || info.storeUrl ? 'Open Microsoft Store' : 'Open download page'
  }
}

async function checkForUpdates({ silent = false } = {}) {
  if (!app.desktop?.checkForUpdates) {
    if (!silent) app.showToast('Update checks are available in the desktop app.')
    return null
  }
  setState({ checking: true, error: '' })
  try {
    const result = await app.desktop.checkForUpdates()
    try { localStorage.setItem(LAST_CHECK_KEY, String(Date.now())) } catch {}
    setState({ checking: false, result, available: result.updateAvailable })
    if (result.updateAvailable) {
      // Never interrupt a slide on the projector: the chip in the top bar waits, and the prompt opens from it.
      if (!silent || (!isOnAir() && !snoozed(result.latestVersion))) openUpdatePrompt()
      else app.showToast(`VerseLuma ${result.latestVersion} is available. Click "Update available" at the top when you have a moment.`, { duration: 6000 })
    } else if (!silent) app.showToast('VerseLuma is up to date.', { duration: 2500 })
    return result
  } catch (error) {
    const message = `Could not check for updates: ${app.cleanError?.(error) || error.message}`
    setState({ checking: false, error: message })
    if (!silent) app.showToast(message, { duration: 5000 })
    return null
  }
}

async function openAvailableUpdate() {
  const url = updateUrl()
  if (!url) return
  try {
    if (app.desktop?.openExternal) await app.desktop.openExternal(url)
    else window.open(url, '_blank', 'noopener')
  } catch (error) {
    app.showToast(`Could not open the update link: ${app.cleanError?.(error) || error.message}`)
  }
}

// ——— The update prompt ———
// A Store copy can download the update in the background and install it when the operator is ready (VerseLuma closes
// and Windows reopens the new version). Other copies open VerseLuma's page in the Microsoft Store.

function isOnAir() {
  return app.show?.mode === 'content' && Boolean(app.show.live)
}

function snoozed(version) {
  try {
    const snooze = JSON.parse(localStorage.getItem(SNOOZE_KEY) || 'null')
    return snooze?.version === version && Date.now() - snooze.at < SNOOZE_MS
  } catch { return false }
}

function snooze() {
  try { localStorage.setItem(SNOOZE_KEY, JSON.stringify({ version: app.state.update?.result?.latestVersion, at: Date.now() })) } catch {}
}

function storePage() {
  return app.state.update?.result?.storeUrl || app.state.update?.info?.storeUrl || updateUrl()
}

function renderPrompt() {
  if (!prompt) return
  const update = app.state.update || {}
  const result = update.result || {}
  const storeInstall = Boolean(update.info?.storeInstall)
  const step = update.storeStep || ''
  prompt.querySelector('[data-update-title]').textContent = step === 'ready' ? `VerseLuma ${result.latestVersion} is ready to install` : `VerseLuma ${result.latestVersion || ''} is available`
  prompt.querySelector('[data-update-version]').textContent = `You have ${update.info?.version || result.currentVersion || 'an older version'}.`
  const notes = prompt.querySelector('[data-update-prompt-notes]')
  notes.hidden = !result.releaseNotes
  notes.textContent = result.releaseNotes || ''
  const status = prompt.querySelector('[data-update-prompt-status]')
  status.textContent = {
    downloading: 'Downloading in the background. Keep working — VerseLuma will tell you when it is ready.',
    ready: 'Installing closes VerseLuma for a minute and Windows opens the new version. Do this between services, not while presenting.',
    installing: 'Installing… VerseLuma will close and reopen by itself.',
    failed: update.storeError || 'The background update did not work. Use the Microsoft Store instead.'
  }[step] || (storeInstall
    ? 'Download it now in the background while you keep working, or open the Microsoft Store.'
    : 'Get it from the Microsoft Store. Your songs, services and settings are kept.')
  status.classList.toggle('bad', step === 'failed')
  const show = (selector, visible, disabled = false) => {
    const button = prompt.querySelector(selector)
    button.hidden = !visible
    button.disabled = disabled
  }
  show('[data-update-download]', storeInstall && !['ready', 'installing'].includes(step), step === 'downloading')
  prompt.querySelector('[data-update-download]').textContent = step === 'downloading' ? 'Downloading…' : 'Download in background'
  show('[data-update-install]', step === 'ready', false)
  show('[data-update-store]', step !== 'installing', false)
  prompt.querySelector('[data-update-store]').classList.toggle('accent', !storeInstall || step === 'failed')
  show('[data-update-later]', step !== 'installing', false)
}

async function storeStep(step) {
  const next = step === 'install' ? 'installing' : 'downloading'
  setState({ storeStep: next, storeError: '' })
  renderPrompt()
  try {
    const outcome = await app.desktop.storeUpdate(step)
    if (step === 'download' && outcome === 'Completed') {
      setState({ storeStep: 'ready' })
      app.showToast('The VerseLuma update is downloaded. Install it when you are not presenting.', { duration: 6000 })
      if (!isOnAir()) openUpdatePrompt()
    } else if (step === 'download' && outcome === 'none') {
      setState({ storeStep: 'failed', storeError: 'The Microsoft Store has not released this update to your computer yet. Try again later, or open the Store.' })
    } else if (step === 'install' && outcome === 'Completed') {
      setState({ storeStep: 'installing' })
    } else {
      const reason = outcome === 'not-allowed' ? 'Windows only lets the Microsoft Store install this update.' : `The Microsoft Store answered “${outcome}”.`
      setState({ storeStep: 'failed', storeError: `${reason} Open the Store to update.` })
    }
  } catch (error) {
    setState({ storeStep: 'failed', storeError: `Background update is not available: ${app.cleanError?.(error) || error.message}. Open the Store to update.` })
  }
  renderPrompt()
}

async function openStorePage() {
  const url = storePage()
  if (!url) return
  try {
    if (app.desktop?.openExternal) await app.desktop.openExternal(url)
    else window.open(url, '_blank', 'noopener')
    prompt?.close()
  } catch (error) {
    app.showToast(`Could not open the Microsoft Store: ${app.cleanError?.(error) || error.message}`)
  }
}

function buildPrompt() {
  prompt = document.createElement('dialog')
  prompt.className = 'dialog update-prompt'
  prompt.innerHTML = `
    <header><h2 data-update-title>VerseLuma update available</h2><button type="button" class="icon-button" data-update-later-x aria-label="Close">×</button></header>
    <div class="update-prompt-body">
      <p class="update-prompt-version" data-update-version></p>
      <pre class="update-notes" data-update-prompt-notes hidden></pre>
      <p class="update-status" data-update-prompt-status></p>
      <div class="update-actions">
        <button type="button" class="button accent" data-update-download>Download in background</button>
        <button type="button" class="button accent" data-update-install hidden>Install now</button>
        <button type="button" class="button" data-update-store>Open Microsoft Store</button>
        <button type="button" class="button" data-update-later>Later</button>
      </div>
    </div>`
  document.body.append(prompt)
  prompt.addEventListener('click', event => {
    if (event.target.closest('[data-update-download]')) storeStep('download')
    if (event.target.closest('[data-update-install]')) {
      if (isOnAir() && !window.confirm('A slide is on the projector. Installing closes VerseLuma for a minute. Install anyway?')) return
      storeStep('install')
    }
    if (event.target.closest('[data-update-store]')) openStorePage()
    if (event.target.closest('[data-update-later], [data-update-later-x]')) {
      snooze()
      prompt.close()
    }
  })
}

function openUpdatePrompt() {
  if (!app.state.update?.result?.updateAvailable) return openUpdatesDialog()
  if (!prompt) buildPrompt()
  renderPrompt()
  if (!prompt.open) prompt.showModal()
}

function openUpdatesDialog() {
  renderUpdatePanel()
  app.ui.shortcutsDialog.showModal()
}

export function setupUpdates() {
  setState({ info: { version: '', packaged: false, updateManifestUrl: '', storeUrl: '' }, result: null, error: '', checking: false, available: false })
  app.desktop?.appInfo?.().then(info => {
    setState({ info })
    renderUpdatePanel()
    const last = Number(localStorage.getItem(LAST_CHECK_KEY) || 0)
    if (Date.now() - last > CHECK_INTERVAL_MS) setTimeout(() => checkForUpdates({ silent: true }), 4000)
  }).catch(() => renderUpdatePanel())

  app.ui.shortcutsDialog.addEventListener('click', event => {
    if (event.target.closest('[data-check-updates]')) checkForUpdates({ silent: false })
    if (event.target.closest('[data-open-update]')) openAvailableUpdate()
  })
  renderUpdatePanel()
}

export function updateSummary(update = {}) {
  const result = update.result
  if (!result?.updateAvailable) return ''
  return `VerseLuma ${escapeHtml(result.latestVersion)} available`
}
