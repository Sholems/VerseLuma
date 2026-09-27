// Sermon points: one point per line, revealed one at a time. [[words]] in a point are shown as a blank first,
// then filled in on the next step, for fill-in-the-blank outlines.
const BLANK = /\[\[([^\]]+)\]\]/g

export function parsePoints(text) {
  return String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => ({
    text: line,
    hasBlanks: /\[\[[^\]]+\]\]/.test(line)
  }))
}

// Splits a point into plain and blank parts: [{ text, blank: true|false }].
export function pointParts(text) {
  const parts = []
  let last = 0
  for (const match of text.matchAll(BLANK)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index), blank: false })
    parts.push({ text: match[1], blank: true })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), blank: false })
  return parts
}

// Each step shows the points so far; a point with blanks takes two steps (blank, then filled in).
export function pointsSlides(entry) {
  const points = parsePoints(entry.body)
  const slides = []
  points.forEach((point, index) => {
    const reveals = point.hasBlanks ? [false, true] : [true]
    for (const revealed of reveals) {
      slides.push({
        kind: 'points',
        title: entry.title || '',
        label: `Point ${index + 1}${point.hasBlanks ? (revealed ? ' · filled in' : ' · blank') : ''}`,
        points: points.slice(0, index + 1).map((shown, shownIndex) => ({
          parts: pointParts(shown.text),
          current: shownIndex === index,
          revealed: shownIndex < index || revealed
        }))
      })
    }
  })
  if (!slides.length) slides.push({ kind: 'points', title: entry.title || '', label: 'Title', points: [] })
  return slides.map((slide, index) => ({ ...slide, index, total: slides.length }))
}
