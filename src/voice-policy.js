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
  return { action: 'countdown', held: false, why: 'Going live after the countdown.' }
}
