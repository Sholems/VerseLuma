import { canExtendReference, findReferencesInTokens, findRelativeVersesInTokens, tokenizeSpeech } from './reference-parser.js'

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

function withoutPosition({ start, end, ...reference }) {
  return reference
}

// Finds a chapter-and-verse reference in speech that is still being recognised. It must be followed by a word
// that cannot extend it, so "verse twenty" or "verses four to" is not taken before the speaker finishes.
export function findCompleteReference(text) {
  const tokens = tokenizeSpeech(text)
  const isComplete = found => {
    if (found.endVerse === null || found.end >= tokens.length || canExtendReference(tokens[found.end], tokens[found.end - 1])) return false
    // Do not flash only the first verse while a speaker is still saying a range such as
    // "verses four to seven". The final transcript can still accept "verses four".
    const pluralRange = tokens.slice(found.start, found.end).includes('verses')
    return !pluralRange || found.endVerse !== found.startVerse
  }
  const match = findReferencesInTokens(tokens).filter(isComplete).at(-1)
  return match ? withoutPosition(match) : null
}

// Once interim speech has stopped changing briefly, a reference may safely end with its verse number.
// Reuse the completion rules by adding a word that cannot extend the number.
export function findSettledReference(text) {
  const lastWord = tokenizeSpeech(text).at(-1)
  if (lastWord === 'and' || lastWord === 'hundred' || /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(lastWord || '')) return null
  return findCompleteReference(`${text} settled`)
}

// Detects references in a stream of transcript chunks, including ones split across chunks.
export class TranscriptDetector {
  constructor({ contextWords = 12 } = {}) {
    this.contextWords = contextWords
    this.previous = []
    this.pending = null
  }

  push(text, current = null) {
    const { tokens, newStart } = mergeTranscripts(this.previous, tokenizeSpeech(text))
    this.previous = tokens.slice(-this.contextWords)

    // Only accept matches that reach into the new speech, so an old reference is not detected twice.
    const isNew = match => match.end > newStart
    let reference = findReferencesInTokens(tokens).filter(isNew).at(-1)

    if (reference?.endVerse === null) {
      // "John 3" repeated after "John 3:16" is the same passage, not a request for the whole chapter.
      if (current?.book === reference.book && current?.chapter === reference.chapter) reference = null
      // "John chapter 3" at the end of a chunk may be followed by "verse 16" in the next one.
      else if (tokens.slice(reference.end).every(word => VERSE_LEAD_WORDS.has(word))) {
        this.pending = withoutPosition(reference)
        return null
      }
    }
    if (reference) {
      this.pending = null
      return withoutPosition(reference)
    }

    const relative = findRelativeVersesInTokens(tokens, current, { requireLead: true }).filter(isNew).at(-1)
    const pending = this.pending
    this.pending = null
    if (relative) return withoutPosition(relative)
    return pending
  }

  reset() {
    this.previous = []
    this.pending = null
  }
}
