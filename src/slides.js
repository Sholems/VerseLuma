// Splits a Bible passage into projector slides, the way a presenter shows one or two verses at a time.
export const VERSES_PER_SLIDE_OPTIONS = ['auto', '1', '2', '3']
const AUTO_CHARACTER_LIMIT = 300

function slideReference(parsed, verses) {
  const first = verses[0].number
  const last = verses.at(-1).number
  return `${parsed.book} ${parsed.chapter}:${first}${last !== first ? `–${last}` : ''}`
}

export function buildSlides(parsed, verses, { versesPerSlide = 'auto', characterLimit = AUTO_CHARACTER_LIMIT } = {}) {
  const perSlide = versesPerSlide === 'auto' ? null : Math.max(1, Number(versesPerSlide) || 1)
  const groups = []
  let group = []
  let length = 0
  for (const verse of verses) {
    const full = perSlide ? group.length >= perSlide : group.length > 0 && length + verse.text.length > characterLimit
    if (full) {
      groups.push(group)
      group = []
      length = 0
    }
    group.push({ number: verse.number, text: verse.text })
    length += verse.text.length
  }
  if (group.length) groups.push(group)

  return groups.map((slideVerses, index) => ({
    index,
    total: groups.length,
    reference: slideReference(parsed, slideVerses),
    verses: slideVerses
  }))
}

export function findSlideForVerse(slides, verseNumber) {
  const index = slides.findIndex(slide => slide.verses.some(verse => verse.number === verseNumber))
  return index === -1 ? 0 : index
}
