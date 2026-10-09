// The Scripture tab: finding passages, Bible versions, recent passages and the go-live countdown.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { DEFAULT_TRANSLATION, forgetTranslation, listTranslations, loadTranslation, registerImportedTranslations, translationInfo } from '../bible.js'
import { createGoLiveCountdown } from '../countdown-controller.js'
import { createScripturePanel } from '../scripture-panel.js'
import { escapeHtml } from '../html.js'
import { scriptureEntry } from '../service.js'

let app = null
let scripture
let goLiveCountdown

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    renderRecent: { get: () => renderRecent, enumerable: true },
    rememberRecent: { get: () => rememberRecent, enumerable: true },
    renderTranslations: { get: () => renderTranslations, enumerable: true },
    scripture: { get: () => scripture, set: value => { scripture = value }, enumerable: true },
    refreshImportedBibles: { get: () => refreshImportedBibles, enumerable: true },
    goLiveCountdown: { get: () => goLiveCountdown, set: value => { goLiveCountdown = value }, enumerable: true },
    startCountdown: { get: () => startCountdown, enumerable: true },
    cancelCountdown: { get: () => cancelCountdown, enumerable: true }
  })
}

// Scripture finder, versions and recent passages: runs where this section used to be in src/main.js.
export function setupScripture() {
  scripture = createScripturePanel(app.$('#scripturePanel'), {
    translation: () => app.state.translation,
    currentPassage: () => app.show.preview?.parsed || app.show.live?.parsed,
    pick: parsed => {
      const shown = app.showDetected(parsed)
      if (!shown) scripture.showInvalid()
      return shown
    },
    goLive: () => {
      if (app.show.preview) app.goLive()
      return true
    },
    addToService: passages => {
      app.updateService(service => service.items.push(...passages.map(parsed => scriptureEntry(parsed, app.state.translation))))
      app.flashTab('service')
      app.showToast(`Added ${passages.length} scripture${passages.length === 1 ? '' : 's'} to the service.`)
    },
    pickRecent: index => {
      const entry = app.state.recent[index]
      if (entry) loadTranslation(entry.translation).then(() => app.showDetected(entry.parsed, entry.translation)).catch(() => app.showDetected(entry.parsed))
    },
    clearRecent: () => {
      app.state.recent = []
      saveRecent()
      renderRecent()
    },
    changeTranslation,
    manageVersions: () => openVersionsDialog()
  })

  app.ui.versionsDialog.querySelector('[data-close]').addEventListener('click', () => app.ui.versionsDialog.close())

  app.ui.versionsDialog.addEventListener('click', async event => {
    const row = event.target.closest('.version-row')
    try {
      if (event.target.closest('[data-import-bible]')) {
        const entry = await app.desktop.importBible()
        if (!entry) return
        await refreshImportedBibles()
        window.alert(`${entry.name} was added as ${entry.abbreviation} (${entry.verseCount.toLocaleString()} verses in ${entry.bookCount} books).`)
      } else if (row && event.target.closest('[data-rename]')) {
        const info = translationInfo(row.dataset.id)
        const abbreviation = await app.askText({ title: 'Rename Bible version', label: 'Short name shown on screen', value: info.abbreviation, hint: 'For example: NKJV', confirm: 'Next' })
        if (abbreviation === null) return
        const name = await app.askText({ title: 'Rename Bible version', label: 'Full name', value: info.name, confirm: 'Rename' })
        if (name === null) return
        await app.desktop.renameBible(info.id, { abbreviation, name })
        await refreshImportedBibles()
        app.refreshShow('live')
      } else if (row && event.target.closest('[data-remove]')) {
        const info = translationInfo(row.dataset.id)
        if (!window.confirm(`Remove ${info.abbreviation} (${info.name}) from this computer?`)) return
        await app.desktop.removeBible(info.id)
        forgetTranslation(info.id)
        if (app.state.translation === info.id) await changeTranslation(DEFAULT_TRANSLATION)
        await refreshImportedBibles()
      }
    } catch (error) {
      window.alert(error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  })

  goLiveCountdown = createGoLiveCountdown({
    onTick: seconds => {
      app.ui.countdown.hidden = false
      app.ui.countdown.textContent = `Going live in ${seconds} · click or Esc to cancel`
    },
    onComplete: () => app.goLive()
  })
}

function saveRecent() {
  try { localStorage.setItem(app.RECENT_STORAGE_KEY, JSON.stringify(app.state.recent)) } catch {}
}

function renderRecent() {
  scripture.setRecent(app.state.recent.map(entry => ({ reference: entry.parsed.reference, abbreviation: translationInfo(entry.translation).abbreviation })))
}

function rememberRecent(parsed, translation) {
  app.state.recent = [{ parsed, translation }, ...app.state.recent.filter(entry => entry.parsed.reference !== parsed.reference || entry.translation !== translation)].slice(0, 12)
  saveRecent()
  renderRecent()
}

function renderTranslations() {
  scripture.setTranslations(listTranslations(), app.state.translation, { canManage: Boolean(app.desktop?.isDesktop) })
  app.design?.setVersions(listTranslations())
}

async function changeTranslation(id) {
  const previous = app.state.translation
  try {
    app.ui.detectedReference.textContent = `Loading ${translationInfo(id).abbreviation}…`
    await loadTranslation(id)
  } catch (error) {
    window.alert(error.message)
    app.state.translation = previous
    renderTranslations()
    app.refreshShow('preview')
    return
  }
  app.state.translation = id
  localStorage.setItem(app.TRANSLATION_STORAGE_KEY, id)
  app.rememberVersion(id)
  renderTranslations()
  scripture.refresh()
  // Show the passage on preview in the newly chosen version; what is live stays until it is sent again.
  if (app.show.preview) app.showDetected(app.show.preview.parsed, id)
  else app.refreshShow('preview')
}

function renderVersionsDialog() {
  app.ui.versionsDialog.querySelector('.versions-list').innerHTML = listTranslations().map(info => `
    <div class="version-row" data-id="${escapeHtml(info.id)}">
      <span class="version-abbreviation">${escapeHtml(info.abbreviation)}</span>
      <span class="version-name"><strong>${escapeHtml(info.name)}</strong><small>${escapeHtml(info.license)}${info.verseCount ? ` · ${info.verseCount.toLocaleString()} verses` : ''}</small></span>
      ${info.bundled ? '<span class="pill">Built in</span>' : '<span class="version-actions"><button type="button" class="link-button" data-rename>Rename</button><button type="button" class="link-button danger" data-remove>Remove</button></span>'}
    </div>`).join('')
}

async function refreshImportedBibles() {
  if (!app.desktop?.isDesktop) return
  const entries = await app.desktop.listBibles()
  registerImportedTranslations(entries, id => app.desktop.loadBible(id))
  if (!listTranslations().some(info => info.id === app.state.translation)) app.state.translation = DEFAULT_TRANSLATION
  renderTranslations()
  renderVersionsDialog()
  renderRecent()
}

function openVersionsDialog() {
  renderVersionsDialog()
  app.ui.versionsDialog.showModal()
}

function startCountdown(seconds) { goLiveCountdown.start(seconds) }

function cancelCountdown() {
  goLiveCountdown.cancel()
  app.ui.countdown.hidden = true
}
