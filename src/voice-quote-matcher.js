import { DEFAULT_TRANSLATION, normalizeWords, searchVerses } from './bible.js'

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'for', 'from', 'has', 'have', 'he', 'her', 'him', 'his',
  'i', 'if', 'in', 'into', 'is', 'it', 'its', 'let', 'me', 'my', 'of', 'on', 'or', 'our', 'please', 'read', 'shall',
  'she', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'this', 'those', 'to', 'turn', 'unto', 'us',
  'we', 'will', 'with', 'you', 'your'
])

const MIN_SIGNAL_WORDS = 4
const MIN_LOOSE_SIGNAL_WORDS = 6
const MIN_SCORE = 44
const MIN_LOOSE_SCORE = 42
const MIN_MARGIN = 2
const MIN_LOOSE_MARGIN = 4

export function voiceQuoteSignalWords(text) {
  return normalizeWords(text)
    .split(' ')
    .filter(word => word.length > 2 && !STOP_WORDS.has(word))
}

function passesQuoteGate({ words, top, second, loose }) {
  if (!top) return false
  if (words.length < MIN_SIGNAL_WORDS) return false
  const margin = top.score - (second?.score || 0)
  if (loose) return words.length >= MIN_LOOSE_SIGNAL_WORDS && top.score >= MIN_LOOSE_SCORE && margin >= MIN_LOOSE_MARGIN
  return top.score >= MIN_SCORE && margin >= MIN_MARGIN
}

export function findVoiceQuoteMatch(text, { translation = DEFAULT_TRANSLATION, limit = 5 } = {}) {
  const words = voiceQuoteSignalWords(text)
  if (words.length < MIN_SIGNAL_WORDS) return null
  const search = searchVerses(words.join(' '), translation, { limit })
  const [top, second] = search.results
  const loose = Boolean(search.loose || top?.complete === false)
  if (!passesQuoteGate({ words, top, second, loose })) return null
  const margin = Math.round((top.score - (second?.score || 0)) * 10) / 10
  return {
    reference: top.parsed,
    heardReference: top.parsed.reference,
    correction: false,
    relative: false,
    quote: true,
    meta: {
      heard: words.join(' '),
      quoteMatch: true,
      saidChapter: false,
      saidVerse: false,
      quote: {
        loose,
        score: top.score,
        margin,
        words: words.length,
        text: top.text,
        alternatives: search.results.slice(1, 4).map(result => result.parsed.reference)
      }
    }
  }
}
