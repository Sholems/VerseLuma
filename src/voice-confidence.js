// How sure VerseLuma is about a reference it heard, and why. Uncertain references go to preview only; corrections
// ("no, Romans chapter eight", "I mean verse seventeen") replace what was just shown.

export const HIGH_CONFIDENCE = 75
export const MEDIUM_CONFIDENCE = 55
// Below this a detection is logged but not even put on preview (it is most likely a mishearing).
export const IGNORE_BELOW = 35

// Words that, just before a reference, mean the speaker is correcting themselves.
const CORRECTION_WORDS = new Set(['no', 'not', 'sorry', 'correction', 'rather', 'mean', 'meant', 'actually', 'pardon', 'instead'])

export function isCorrection(tokens, start) {
  return tokens.slice(Math.max(0, start - 3), start).some(word => CORRECTION_WORDS.has(word))
}

export function confidenceLevel(score) {
  return score >= HIGH_CONFIDENCE ? 'high' : score >= MEDIUM_CONFIDENCE ? 'medium' : 'low'
}

// Chooses between "1 Corinthians" and "2 Corinthians" (and the like) from what the sermon has been using.
// context.books lists book names in use, most recent first (the passage on screen, recent detections, today's log).
export function resolveBook(candidates, context = {}) {
  const books = context.books || []
  for (const book of books) if (candidates.includes(book)) return { book, resolved: true }
  return { book: candidates[0], resolved: false }
}

// meta: from the parser (heard, soundAlike, saidChapter, saidVerse, candidates).
// source: 'final' (a finished phrase), 'settled' (speech paused) or 'partial' (still being spoken).
// wordConfidence: the speech engine's own confidence in those words (0–1), when it gives one.
export function scoreDetection({ reference, meta = {}, source = 'final', wordConfidence = null, context = {}, correction = false, repeated = false, relative = false, resolvedBook = null, engine = '' }) {
  let score = 62
  const reasons = []
  const add = (points, reason) => {
    score += points
    reasons.push(`${points > 0 ? '+' : ''}${points} ${reason}`)
  }
  if (relative) add(4, 'a verse in the passage already on screen')
  if (meta.quoteMatch) {
    if (meta.quote?.loose) add(-4, 'matched a paraphrased Bible quote')
    else add(6, 'matched quoted Bible words')
    if ((meta.quote?.margin || 0) >= 10) add(4, 'clear top Bible-text match')
    if ((meta.quote?.words || 0) >= 8) add(3, 'enough quoted words heard')
  }
  if (meta.saidChapter) add(8, 'said "chapter"')
  if (meta.saidVerse) add(10, 'said "verse"')
  if (meta.soundAlike) add(-14, `book name heard as "${meta.heard}"`)
  if (meta.candidates?.length > 1) {
    if (resolvedBook?.resolved) add(-4, `chose ${resolvedBook.book} from the sermon so far`)
    else add(-20, `could be ${meta.candidates.join(' or ')}`)
  }
  if (reference.endVerse === null) add(-8, 'no verse number')
  // Deepgram writes the numbers itself ("John 3:16"), so a full chapter and verse from it is rarely misheard.
  else if (engine === 'deepgram' && !meta.soundAlike && !meta.quoteMatch && !relative) add(10, 'exact chapter and verse from Deepgram')
  if (source === 'partial') add(-10, 'still being spoken')
  else if (source === 'settled') add(-4, 'speaker paused')
  if (wordConfidence !== null && Number.isFinite(wordConfidence)) {
    if (wordConfidence < 0.6) add(-Math.round((0.6 - wordConfidence) * 70), `speech engine unsure (${Math.round(wordConfidence * 100)}%)`)
    else if (wordConfidence > 0.9) add(5, 'speech engine sure')
  }
  const books = context.books || []
  if (books[0] === reference.book) add(10, 'same book as the passage on screen')
  else if (books.includes(reference.book)) add(5, 'book already used in this service')
  if (correction) add(15, 'speaker corrected themselves')
  if (repeated) add(15, 'heard twice')
  const clamped = Math.max(5, Math.min(99, Math.round(score)))
  return { score: clamped, level: confidenceLevel(clamped), reasons }
}

// Average engine confidence for the words of the reference (Deepgram gives [{ word, conf }]).
export function averageWordConfidence(words, heardText) {
  if (!Array.isArray(words) || !words.length) return null
  const wanted = new Set(String(heardText || '').split(/\s+/).filter(Boolean))
  const relevant = words.filter(entry => wanted.has(String(entry.word)))
  const pool = relevant.length ? relevant : words
  const values = pool.map(entry => Number(entry.conf)).filter(Number.isFinite)
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null
}
