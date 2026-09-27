// Power-cut recovery: the live and preview state is saved as it changes, and restored if the app did not
// close normally last time.
export const RUNNING_KEY = 'spoken-word-running'
export const SESSION_KEY = 'spoken-word-session'
const MAX_AGE_MS = 12 * 60 * 60 * 1000

// A saved session is restored only after an unexpected shutdown, and only if it is recent.
export function shouldRecover({ wasRunning, session, now = Date.now() }) {
  return Boolean(wasRunning && session?.savedAt && now - session.savedAt < MAX_AGE_MS && (session.live || session.preview))
}

export function describeRecovery(session) {
  if (session.live && session.mode === 'content') return `${session.live.title} was on the projector`
  if (session.preview) return `${session.preview.title} was on preview`
  return 'Your last service was restored'
}
