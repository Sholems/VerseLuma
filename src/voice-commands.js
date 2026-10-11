// Spoken navigation while a passage is on screen: "read on", "next verse", "previous verse", "go back to verse 16".
// Only phrases that are plainly about moving through the reading count, so ordinary preaching does not move slides.

const NEXT = /\b(?:next verse|read on|keep reading|continue reading|let(?:'| u)?s (?:read on|continue reading|keep reading))\b/
const PREVIOUS = /\b(?:previous verse|verse before (?:that|this)|go back (?:a|one) verse|back one verse)\b/

function clean(text) {
  return String(text || '').toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

// { action: 'next' | 'previous' } or null. Verse numbers ("back to verse 16") come through reference detection.
export function parseVoiceCommand(text) {
  const words = clean(text)
  if (!words) return null
  if (PREVIOUS.test(words)) return { action: 'previous' }
  if (NEXT.test(words)) return { action: 'next' }
  return null
}

// The slide of the live passage that holds `verse` of the same book and chapter, or -1.
export function liveSlideForVerse(live, reference) {
  if (!live || live.kind !== 'scripture' || !reference?.startVerse) return -1
  const parsed = live.parsed
  if (!parsed || parsed.book !== reference.book || parsed.chapter !== reference.chapter) return -1
  return live.slides.findIndex(slide => slide.verses?.some(verse => verse.number === reference.startVerse))
}

// Stops one spoken command from acting twice (interim and final text, or the engine repeating itself).
export class CommandGate {
  constructor({ quietMs = 2500, now = () => Date.now() } = {}) {
    this.quietMs = quietMs
    this.now = now
    this.last = -Infinity
  }

  allow() {
    const time = this.now()
    if (time - this.last < this.quietMs) return false
    this.last = time
    return true
  }
}
