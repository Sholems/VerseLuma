// Backup and restore, at the bottom of the Design tab: one file holds songs, services, announcements, imported
// Bibles, backgrounds, media and settings, for a USB drive or for setting up another computer.
import { flushStores, freezeStores } from './storage.js'

// Settings kept in the browser's storage that belong to the church, not to this computer's screens or microphone.
const MACHINE_KEYS = new Set(['spoken-word-current', 'spoken-word-running', 'spoken-word-session', 'spoken-word-audio-input', 'spoken-word-screens'])
const portableKey = key => key.startsWith('spoken-word-') && !key.startsWith('spoken-word-store-') && !MACHINE_KEYS.has(key)

export function readPortableSettings(storage = localStorage) {
  const settings = {}
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (portableKey(key)) settings[key] = storage.getItem(key)
  }
  return settings
}

export function applyPortableSettings(settings, storage = localStorage) {
  const existing = []
  for (let index = 0; index < storage.length; index++) existing.push(storage.key(index))
  for (const key of existing) if (portableKey(key)) storage.removeItem(key)
  for (const [key, value] of Object.entries(settings || {})) {
    if (portableKey(key) && typeof value === 'string') storage.setItem(key, value)
  }
}

export function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 ** 3) return `${Math.round(bytes / 1024 / 1024)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}

export function describeBackup(manifest) {
  const { songs = 0, services = 0, bibles = 0, backgrounds = 0, media = 0 } = manifest.contents || {}
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
  const parts = [plural(songs, 'song'), plural(services, 'service'), plural(bibles, 'imported Bible')]
  if (manifest.includesMedia) parts.push(plural(backgrounds, 'background'), plural(media, 'media file'))
  const made = new Date(manifest.createdAt)
  const when = Number.isNaN(made.getTime()) ? '' : made.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return `${parts.join(', ')}${manifest.includesMedia ? '' : ' (no pictures or videos)'}${when ? `, saved ${when}` : ''}`
}

const cleanError = error => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export function createBackupSection(container, { desktop, showToast }) {
  const section = document.createElement('section')
  section.className = 'group backup-group'
  section.innerHTML = `
    <h3>Backup &amp; restore</h3>
    <p class="hint first">Saves your songs, services, announcements, imported Bibles, backgrounds, media and settings in one file. Keep it on a USB drive, or use it to set up another computer.</p>
    <div class="switches"><label class="switch"><input type="checkbox" data-backup-media checked><span></span>Include pictures and videos <small class="backup-size" data-backup-size></small></label></div>
    <div class="panel-actions">
      <button type="button" class="button accent" data-backup-create>Save a backup…</button>
      <button type="button" class="button" data-backup-restore>Restore…</button>
    </div>
    <p class="hint" data-backup-status></p>`
  container.append(section)

  const media = section.querySelector('[data-backup-media]')
  const size = section.querySelector('[data-backup-size]')
  const status = section.querySelector('[data-backup-status]')
  const buttons = section.querySelectorAll('button')
  let busy = false

  async function showSize() {
    try {
      const plan = await desktop.planBackup({ includeMedia: media.checked })
      size.textContent = `· about ${formatBytes(plan.bytes)}`
    } catch {
      size.textContent = ''
    }
  }

  function setBusy(value, message = '') {
    busy = value
    for (const button of buttons) button.disabled = value
    status.textContent = message
  }

  desktop.onBackupProgress(percent => { if (busy) status.textContent = status.textContent.replace(/\d+%$/, `${percent}%`) })
  media.addEventListener('change', showSize)
  // The size is worked out when the Design tab is opened, so it is up to date without scanning at start-up.
  new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting) && !busy) showSize() }).observe(section)

  section.querySelector('[data-backup-create]').addEventListener('click', async () => {
    if (busy) return
    setBusy(true, 'Saving the backup… 0%')
    try {
      await flushStores()
      const result = await desktop.createBackup({ includeMedia: media.checked, localSettings: readPortableSettings() })
      setBusy(false, result ? `Saved “${result.file.split(/[\\/]/).pop()}”: ${describeBackup(result.manifest)}.` : '')
      if (result) showToast('Backup saved.')
    } catch (error) {
      setBusy(false, `The backup could not be saved: ${cleanError(error)}`)
    }
  })

  section.querySelector('[data-backup-restore]').addEventListener('click', async () => {
    if (busy) return
    let chosen
    try {
      chosen = await desktop.chooseBackupToRestore()
    } catch (error) {
      status.textContent = cleanError(error)
      return
    }
    if (!chosen) return
    const confirmed = window.confirm(`Restore “${chosen.name}”?\n\nIt contains ${describeBackup(chosen.manifest)}.\n\nThis replaces the songs, services, Bibles${chosen.manifest.includesMedia ? ', backgrounds, media' : ''} and settings on this computer. What is here now is kept in a “before-restore” folder in VerseLuma’s data folder, not deleted.\n\nVerseLuma will reload when the restore is finished.`)
    if (!confirmed) return
    setBusy(true, 'Restoring… 0%')
    try {
      // Anything still waiting to be saved is written first, then saving stops so the restored files stay.
      await flushStores()
      freezeStores()
      const result = await desktop.restoreBackup()
      applyPortableSettings(result.localSettings)
      status.textContent = 'Restored. Reloading…'
      setTimeout(() => location.reload(), 400)
    } catch (error) {
      setBusy(false, `The backup could not be restored: ${cleanError(error)}. Please restart VerseLuma before making other changes.`)
    }
  })

  return { refresh: showSize }
}
