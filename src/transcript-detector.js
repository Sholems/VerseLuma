import { canExtendReference, findReferencesInTokens, findRelativeVersesInTokens, tokenizeSpeech } from './reference-parser.js'
import { isCorrection } from './voice-confidence.js'

// Words that can sit between a chapter and its verse ("John 3 from verse 16").
const VERSE_LEAD_WORDS = new Set(['verse', 'verses', 'v', 'vs', ':', 'from'])

// Joins two transcript chunks, dropping words repeated by the overlapping audio.
export function mergeTranscripts(previous, next, maxOverlap = 8) {
  for (let size = Math.min(maxOverlap, previous.length, next.length); size > 0; size--) {
    const tail = previous.slice(-size)
    if (tail.every((word, index) => word === next[index])) {
      return { tokens: previous.concat(next.slice(size)), newStart: previous.length }
    }
  }
  return { tokens: previous.concat(next), newStart: previous.length }
}

function withoutPosition({ start, end, meta, ...reference }) {
  return reference
}

// A detection with the details needed to judge it: how the book was heard, and whether it was a correction.
function detection(match, tokens, extra = {}) {
  return {
    reference: withoutPosition(match),
    meta: match.meta || {},
    heardReference: tokens.slice(match.start, match.end).join(' '),
    correction: isCorrection(tokens, match.start),
    ...extra
  }
}

// Finds a chapter-and-verse reference in speech that is still being recognised. It must be followed by a word
// that cannot extend it, so "verse twenty" or "verses four to" is not taken before the speaker finishes.
export function findCompleteReference(text) {
  return findCompleteDetection(text)?.reference ?? null
}

export function findCompleteDetection(text) {
  const tokens = tokenizeSpeech(text)
  const isComplete = found => {
    if (found.endVerse === null || found.end >= tokens.length || canExtendReference(tokens[found.end], tokens[found.end - 1])) return false
    // Do not flash only the first verse while a speaker is still saying a range such as
    // "verses four to seven". The final transcript can still accept "verses four".
    const pluralRange = tokens.slice(found.start, found.end).includes('verses')
    return !pluralRange || found.endVerse !== found.startVerse
  }
  const match = findReferencesInTokens(tokens).filter(isComplete).at(-1)
  return match ? detection(match, tokens) : null
}

// Once interim speech has stopped changing briefly, a reference may safely end with its verse number.
// Reuse the completion rules by adding a word that cannot extend the number.
export function findSettledReference(text) {
  return findSettledDetection(text)?.reference ?? null
}

export function findSettledDetection(text) {
  const lastWord = tokenizeSpeech(text).at(-1)
  if (lastWord === 'and' || lastWord === 'hundred' || /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(lastWord || '')) return null
  return findCompleteDetection(`${text} settled`)
}

// Detects references in a stream of transcript chunks, including ones split across chunks.
export class TranscriptDetector {
  constructor({ contextWords = 12 } = {}) {
    this.contextWords = contextWords
    this.previous = []
    this.pending = null
  }

  push(text, current = null) {
    return this.pushDetailed(text, current)?.reference ?? null
  }

  // Like push, with how the reference was heard. { waiting: true } means "John chapter 3" was heard and the
  // verse may follow in the next chunk.
  pushDetailed(text, current = null) {
    const { tokens, newStart } = mergeTranscripts(this.previous, tokenizeSpeech(text))
    this.previous = tokens.slice(-this.contextWords)

    // Only accept matches that reach into the new speech, so an old reference is not detected twice.
    const isNew = match => match.end > newStart
    let match = findReferencesInTokens(tokens).filter(isNew).at(-1)

    if (match?.endVerse === null) {
      const correction = isCorrection(tokens, match.start)
      // "John 3" repeated after "John 3:16" is the same passage, not a request for the whole chapter.
      if (!correction && current?.book === match.book && current?.chapter === match.chapter) match = null
      // "John chapter 3" at the end of a chunk may be followed by "verse 16" in the next one — but "No, Romans
      // chapter eight" is a correction, shown straight away.
      else if (!correction && tokens.slice(match.end).every(word => VERSE_LEAD_WORDS.has(word))) {
        this.pending = detection(match, tokens)
        return { reference: null, waiting: true, heard: this.pending.reference.reference }
      }
    }
    if (match) {
      this.pending = null
      return detection(match, tokens)
    }

    const relative = findRelativeVersesInTokens(tokens, current, { requireLead: true }).filter(isNew).at(-1)
    const pending = this.pending
    this.pending = null
    if (relative) return detection(relative, tokens, { relative: true })
    return pending
  }

  // A chapter heard on its own ("Psalm 23") is held in case a verse follows; when nothing more is said, it is
  // taken as the whole chapter.
  takePending() {
    const pending = this.pending
    this.pending = null
    return pending
  }

  reset() {
    this.previous = []
    this.pending = null
  }
}
