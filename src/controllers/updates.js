import { escapeHtml } from '../html.js'

const LAST_CHECK_KEY = 'spoken-word-update-last-check'
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000

let app = null

export function register(context) {
  app = context
  Object.defineProperties(app, {
    openUpdatesDialog: { get: () => openUpdatesDialog, enumerable: true },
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
    if (result.updateAvailable) app.showToast(`VerseLuma ${result.latestVersion} is available. Open Help & updates to get it.`, { duration: 6000 })
    else if (!silent) app.showToast('VerseLuma is up to date.', { duration: 2500 })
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
