export function decideVoiceAction({ confidence, correction = false, sinceAutoLive = Infinity, autoMode = 'smart', requiresConfirmation = false, confirmationReason = 'fast' }) {
  if (correction && sinceAutoLive < 30_000 && autoMode !== 'confirm') {
    return { action: 'live', held: false, why: 'The speaker corrected themselves, so the projector was corrected too.' }
  }
  if (autoMode === 'confirm') return { action: 'preview', held: false, why: 'Waiting for you to send it live.' }
  if (requiresConfirmation) {
    const why = confirmationReason === 'quote'
      ? 'Matched quoted Bible text, so it is on Preview for you to confirm before going live.'
      : 'Fast recognition put this on Preview. Waiting for accurate confirmation before sending it live.'
    return { action: 'preview', held: true, why }
  }
  if (confidence.level !== 'high') {
    return { action: 'preview', held: true, why: `${confidence.level === 'medium' ? 'Fairly sure' : 'Unsure'} (${confidence.score}%), so it waits on preview for you to check.` }
  }
  if (autoMode === 'automatic') return { action: 'live', held: false, why: `Sure (${confidence.score}%), so it went straight to the projector.` }
  // Smart mode: a very sure detection goes live after 1 second; a sure one after 3.
  const seconds = autoMode === 'smart' ? (confidence.score >= 95 ? 1 : 3) : undefined
  return { action: 'countdown', held: false, seconds, why: `Going live after ${seconds || 5} second${seconds === 1 ? '' : 's'}.` }
}
