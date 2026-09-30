// What the stage display (the pastor's and singers' screen) shows: the live slide, what comes next,
// the clock, a sermon timer and messages from the operator.

export function slideSummary(slide, item) {
  if (!slide) return null
  if (slide.kind === 'lyrics') {
    return { kind: 'lyrics', heading: `${item.title} — ${slide.label}`, lines: slide.lines, chordLines: slide.chordLines, key: slide.key }
  }
  if (slide.kind === 'text') return { kind: 'text', heading: slide.title || item.title, lines: String(slide.body).split('\n') }
  if (slide.kind === 'giving') return { kind: 'text', heading: slide.title, lines: String(slide.body).split('\n') }
  if (slide.kind === 'connect') return { kind: 'text', heading: slide.title, lines: slide.links.map(link => `${link.name}: ${link.text}`) }
  if (slide.kind === 'points') {
    return { kind: 'text', heading: `${slide.title} — ${slide.label}`, lines: slide.points.map((point, index) => `${index + 1}. ${point.parts.map(part => part.text).join('')}`) }
  }
  if (slide.kind === 'image' || slide.kind === 'video') return { kind: 'text', heading: item.title, lines: [slide.kind === 'video' ? 'Video playing' : 'Picture on screen'] }
  return {
    kind: 'scripture',
    heading: `${slide.reference}${slide.translation ? ` · ${slide.translation}` : ''}`,
    verses: slide.verses.map(verse => ({ number: verse.number, text: verse.text }))
  }
}

export function buildStageFeed({ live, liveSlide, mode, translation, nextEntryTitle, message, timer, countdown, chords }) {
  const current = mode === 'content' ? slideSummary(liveSlide && { ...liveSlide, translation }, live) : null
  let next = null
  if (live && mode === 'content') {
    const following = live.slides[live.index + 1]
    if (following) next = slideSummary({ ...following, translation }, live)
    else if (live.kind === 'scripture') next = { kind: 'note', heading: 'Press → to read on to the next verse' }
    else if (nextEntryTitle) next = { kind: 'note', heading: `Next in the service: ${nextEntryTitle}` }
  } else if (nextEntryTitle) {
    next = { kind: 'note', heading: `Next in the service: ${nextEntryTitle}` }
  }
  const screenLabels = { black: 'Projector is black', clear: 'Projector shows the background', logo: 'Projector shows the logo', countdown: 'Projector shows the countdown' }
  const focus = message?.fullScreen ? { kind: 'message', text: message.text }
    : timer?.fullScreen ? { kind: 'timer', timer }
      : null
  return {
    current,
    next,
    screen: mode === 'content' ? null : screenLabels[mode],
    message: message || null,
    timer: timer || null,
    countdown: mode === 'countdown' ? countdown : null,
    chords: chords || null,
    focus
  }
}
