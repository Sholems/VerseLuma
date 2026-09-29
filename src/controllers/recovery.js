// Power-cut recovery: saving what is on screen and bringing it back after a crash.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { RUNNING_KEY, SESSION_KEY, describeRecovery } from '../session.js'
import { readStore, writeStore } from '../storage.js'
import { scriptureEntry } from '../service.js'

let app = null
let recoveryState

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    entryForItem: { get: () => entryForItem, enumerable: true },
    saveSession: { get: () => saveSession, enumerable: true },
    recoverSession: { get: () => recoverSession, enumerable: true },
    recoveryState: { get: () => recoveryState, set: value => { recoveryState = value }, enumerable: true }
  })
}

// Power-cut recovery: runs where this section used to be in src/main.js.
export function setupRecovery() {
  recoveryState = readRecoveryState().catch(() => ({ wasRunning: false, session: null }))
}

function entryForItem(item) {
  if (!item) return null
  if (item.entry) return item.entry
  if (item.kind === 'scripture') return scriptureEntry(item.parsed, item.translation)
  if (item.kind === 'song') return { id: 'recovered', type: 'song', songId: item.songId, title: item.title }
  return null
}

function saveSession() {
  if (app.state.restoring) return
  const describe = item => {
    const entry = entryForItem(item)
    return entry ? { title: app.itemHeading(item), entry, index: item.index } : null
  }
  const session = {
      savedAt: Date.now(),
      mode: app.show.mode,
      live: describe(app.show.live),
      preview: describe(app.show.preview),
      previewEntryId: app.state.previewEntryId,
      liveEntryId: app.state.liveEntryId,
      projectorOpen: app.state.projectorOpen,
      stageOpen: app.state.stageOpen
  }
  // Saved to disk straight away through the desktop app, so a sudden power cut loses at most a moment.
  if (app.desktop?.isDesktop) writeStore('session', session, 150)
  else try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)) } catch {}
}

async function recoverSession(session) {
  app.state.restoring = true
  try {
    if (session.live) {
      const item = await app.itemForEntry(session.live.entry)
      if (item) {
        app.previewItem(item, session.liveEntryId)
        app.goLive(session.live.index || 0)
      }
    }
    if (session.preview) {
      const item = await app.itemForEntry(session.preview.entry)
      if (item) {
        app.previewItem(item, session.previewEntryId)
        app.show.selectPreviewSlide(session.preview.index || 0)
      }
    }
    if (session.mode && session.mode !== 'content' && session.mode !== 'countdown') app.show.showMode(session.mode)
  } finally {
    app.state.restoring = false
  }
  if (session.projectorOpen) await app.openProjector()
  if (session.stageOpen && app.desktop?.isDesktop) await app.openStage().catch(() => {})
  saveSession()
  app.showToast(`Recovered after an unexpected shutdown — ${describeRecovery(session)}.`, { duration: 15000 })
}

// The desktop app knows whether it quit normally last time; the browser version uses a flag instead.
async function readRecoveryState() {
  if (app.desktop?.isDesktop) {
    const [status, session] = await Promise.all([app.desktop.sessionStatus(), readStore('session', null)])
    return { wasRunning: status.wasRunning, session }
  }
  const wasRunning = localStorage.getItem(RUNNING_KEY) === '1'
  let session = null
  try { session = JSON.parse(localStorage.getItem(SESSION_KEY)) } catch {}
  localStorage.setItem(RUNNING_KEY, '1')
  window.addEventListener('beforeunload', () => localStorage.removeItem(RUNNING_KEY))
  return { wasRunning, session }
}
