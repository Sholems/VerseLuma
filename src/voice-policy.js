export function decideVoiceAction({ confidence, correction = false, sinceAutoLive = Infinity, autoMode = 'smart', requiresConfirmation = false }) {
  if (correction && sinceAutoLive < 30_000 && autoMode !== 'confirm') {
    return { action: 'live', held: false, why: 'The speaker corrected themselves, so the projector was corrected too.' }
  }
  if (autoMode === 'confirm') return { action: 'preview', held: false, why: 'Waiting for you to send it live.' }
  if (requiresConfirmation) {
    return { action: 'preview', held: true, why: 'Matched quoted Bible text, so it is on Preview for you to confirm before going live.' }
  }
  if (confidence.level !== 'high') {
    return { action: 'preview', held: true, why: `${confidence.level === 'medium' ? 'Fairly sure' : 'Unsure'} (${confidence.score}%), so it waits on preview for you to check.` }
  }
  if (autoMode === 'automatic') return { action: 'live', held: false, why: `Sure (${confidence.score}%), so it went straight to the projector.` }
  // Smart mode keeps one short safety beat without making the operator wait through a multi-second countdown.
  const seconds = autoMode === 'smart' ? 1 : undefined
  return { action: 'countdown', held: false, seconds, why: `Going live after ${seconds || 5} second${seconds === 1 ? '' : 's'}.` }
}
