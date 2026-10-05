// What is on the operator's preview, what is live on the projector, and which screen mode the projector shows.
// An item is a passage of scripture, a song or a text slide, each already split into slides.
import { buildSlides, findSlideForVerse } from './slides.js'
import { songSlides } from './songs.js'
import { plainText, textSlideParts } from './text-format.js'
import { fillPlaceholders } from './members.js'
import { pointsSlides } from './points.js'
import { resolveConnectLinks } from './social-links.js'

export const SCREEN_MODES = ['content', 'clear', 'black', 'logo', 'countdown']
// With two versions side by side each slide holds less text.
const PARALLEL_CHARACTER_LIMIT = 170

function scriptureKey(parsed, translation) {
  return `scripture|${translation}|${parsed.reference}`
}

// parallel(parsed, translation, verseNumbers) returns { abbreviation, verses } from a second version, or null.
function withParallel(slides, parsed, translation, parallel) {
  if (!parallel) return slides
  return slides.map(slide => {
    const second = parallel(parsed, translation, slide.verses.map(verse => verse.number))
    return second?.verses.length ? { ...slide, parallel: second } : slide
  })
}

// About how many characters fit on one projected line at the usual size, for "max lines per slide".
const CHARACTERS_PER_LINE = 42

export function scriptureItem(parsed, verses, translation, versesPerSlide = 'auto', parallel = null, { maxLines = 0 } = {}) {
  const sideBySide = Boolean(parallel?.(parsed, translation, []))
  const characterLimit = maxLines
    ? maxLines * CHARACTERS_PER_LINE / (sideBySide ? 2 : 1)
    : sideBySide ? PARALLEL_CHARACTER_LIMIT : undefined
  const slides = buildSlides(parsed, verses, { versesPerSlide, characterLimit }).map(slide => ({ ...slide, kind: 'scripture' }))
  return {
    kind: 'scripture', key: scriptureKey(parsed, translation), title: parsed.reference, parsed, verses, translation,
    slides: withParallel(slides, parsed, translation, parallel)
  }
}

export function songItem(song, { maxLines = 0 } = {}) {
  return { kind: 'song', key: `song|${song.id}|${song.updatedAt}|${maxLines}`, title: song.title, songId: song.id, slides: songSlides(song, maxLines ? { maxLines } : {}) }
}

// A text slide from the service: blank lines split the body into several slides, and a List reveals a line at a
// time. body is the plain words (for the stage display, phones and the livestream); rich keeps the formatting.
export function textItem(entry) {
  if (Array.isArray(entry.celebrants) && entry.celebrants.length) return celebrationItem(entry)
  const parts = textSlideParts(entry)
  const slides = parts.map((part, index) => {
    const lines = part.body.split('\n')
    const shownRich = part.shown ? lines.slice(0, part.shown).join('\n') : part.body
    return {
      kind: 'text', index, total: parts.length, title: entry.title || '', body: plainText(shownRich), rich: part.body,
      layout: part.layout, frame: entry.frame || 'none', ...(part.shown ? { shown: part.shown } : {}),
      ...(entry.qr ? { qr: entry.qr } : {}), ...(entry.picture ? { pictureUrl: `sw-media://media/${entry.picture}` } : {}),
      label: part.shown ? `${part.shown} of ${lines.length}` : parts.length > 1 ? `Part ${index + 1}` : (entry.title || 'Text')
    }
  })
  if (entry.advance) for (const slide of slides) slide.advance = entry.advance
  return { kind: 'text', key: `text|${entry.id}|${entry.title}|${entry.body}|${entry.layout || ''}|${entry.advance || 0}|${entry.qr || ''}|${entry.picture || ''}|${entry.frame || ''}`, title: entry.title || 'Text slide', slides }
}

// Birthdays and anniversaries: one slide per person, from the same words with {name}, {years}, {day} and {greeting}.
function celebrationItem(entry) {
  const total = entry.celebrants.length
  const slides = entry.celebrants.map((person, index) => {
    const rich = fillPlaceholders(entry.body || '# {name}\n{greeting}', person)
    const title = entry.title && !/^happy (birthday|anniversary)!?$/i.test(entry.title) ? fillPlaceholders(entry.title, person) : person.kind === 'anniversary' ? 'Happy Anniversary' : 'Happy Birthday'
    return {
      kind: 'text', index, total, title, body: plainText(rich), rich, layout: entry.layout || 'celebration', frame: entry.frame || 'none',
      ...(person.photo ? { pictureUrl: `sw-media://media/${person.photo}` } : {}),
      ...(person.milestone ? { badge: String(person.milestone) } : {}),
      ...(entry.advance ? { advance: entry.advance } : {}),
      label: person.name
    }
  })
  return { kind: 'text', key: `celebrate|${entry.id}|${entry.title}|${entry.body}|${entry.frame}|${entry.advance || 0}|${JSON.stringify(entry.celebrants)}`, title: entry.title || 'Celebrations', slides }
}

export function pointsItem(entry) {
  return { kind: 'points', key: `points|${entry.id}|${entry.title}|${entry.body}`, title: entry.title || 'Sermon points', slides: pointsSlides(entry) }
}

// A giving slide: heading, account details and an optional QR code (a payment link or account text).
export function givingItem(entry) {
  const slide = { kind: 'giving', index: 0, total: 1, title: entry.title || 'Giving', body: entry.body || '', qr: entry.qr || '', label: entry.title || 'Giving' }
  return { kind: 'giving', key: `giving|${entry.id}|${entry.title}|${entry.body}|${entry.qr}`, title: entry.title || 'Giving', slides: [slide] }
}

// A Connect slide: the chosen links, resolved from the church's saved list so a changed handle shows everywhere.
export function connectItem(entry, savedLinks = []) {
  const links = resolveConnectLinks(entry, savedLinks)
  const layout = entry.layout || 'grid'
  const slide = { kind: 'connect', index: 0, total: 1, title: entry.title || 'Connect with us', body: entry.body || '', layout, links, label: entry.title || 'Connect' }
  return { kind: 'connect', key: `connect|${entry.id}|${JSON.stringify([slide.title, slide.body, layout, links])}`, title: slide.title, slides: [slide] }
}

// The pre-service loop: the slides of several items shown in turn, round and round.
export function loopItem(items) {
  const slides = items.flatMap(item => item.slides.map(slide => ({ ...slide, label: slide.label || item.title, loopTitle: item.title })))
  return { kind: 'loop', key: `loop|${Date.now()}`, title: 'Pre-service loop', slides: slides.map((slide, index) => ({ ...slide, index, total: slides.length })) }
}

function rangeReference(parsed, verses) {
  const first = verses[0].number
  const last = verses.at(-1).number
  return { ...parsed, startVerse: first, endVerse: last, reference: `${parsed.book} ${parsed.chapter}:${first}${last !== first ? `–${last}` : ''}` }
}

function reindex(slides) {
  return slides.map((slide, index) => ({ ...slide, index, total: slides.length }))
}

export class ShowController {
  // readOn(item, direction) returns the verses just after (1) or before (-1) a passage, so stepping past
  // the end of a passage keeps reading through the chapter.
  constructor({ versesPerSlide = 'auto', maxLines = 0, onChange = () => {}, readOn = null, parallel = null } = {}) {
    this.versesPerSlide = versesPerSlide
    this.maxLines = maxLines
    this.parallel = parallel
    this.onChange = onChange
    this.readOn = readOn
    this.preview = null
    this.live = null
    this.mode = 'clear'
    // What was on the projector before each Go live, newest last, so a mistake can be undone (Ctrl+Z).
    this.history = []
  }

  setPreview(item, { index = 0 } = {}) {
    this.preview = { ...item, index: Math.min(Math.max(0, index), item.slides.length - 1) }
    this.onChange('preview')
    return this.preview
  }

  setScripture(parsed, verses, translation = null, { verse } = {}) {
    const item = scriptureItem(parsed, verses, translation, this.versesPerSlide, this.parallel, { maxLines: this.maxLines })
    return this.setPreview(item, { index: verse ? findSlideForVerse(item.slides, verse) : 0 })
  }

  selectPreviewSlide(index) {
    if (!this.preview || index < 0 || index >= this.preview.slides.length) return false
    this.preview.index = index
    this.onChange('preview')
    return true
  }

  goLive(index = this.preview?.index ?? 0) {
    if (!this.preview) return false
    this.preview.index = Math.min(Math.max(0, index), this.preview.slides.length - 1)
    this.history.push({ live: this.live, mode: this.mode })
    if (this.history.length > 20) this.history.shift()
    this.live = { ...this.preview }
    this.mode = 'content'
    this.onChange('live')
    return true
  }

  // Puts back what was on the projector before the last Go live. Returns false when there is nothing to undo.
  undoLive() {
    const previous = this.history.pop()
    if (!previous) return false
    this.live = previous.live
    this.mode = previous.live ? previous.mode : 'clear'
    this.onChange('live')
    return true
  }

  // Adds the next (or previous) verse of the chapter as a new slide at the end (or start) of a live passage.
  extendLive(direction) {
    if (this.live.kind !== 'scripture') return false
    const extra = this.readOn?.(this.live, direction) || []
    if (!extra.length) return false
    const live = this.live
    const wasPreview = this.previewIsLive()
    const verses = direction > 0 ? [...live.verses, ...extra] : [...extra, ...live.verses]
    const parsed = rangeReference(live.parsed, verses)
    const [slide] = withParallel(buildSlides(parsed, extra, { versesPerSlide: '3' }).map(entry => ({ ...entry, kind: 'scripture' })), parsed, live.translation, this.parallel)
    const slides = reindex(direction > 0 ? [...live.slides, slide] : [slide, ...live.slides])
    this.live = { ...live, key: scriptureKey(parsed, live.translation), title: parsed.reference, parsed, verses, slides, index: direction > 0 ? slides.length - 1 : 0 }
    if (wasPreview) this.preview = { ...this.live }
    return true
  }

  step(delta) {
    if (!this.live) return false
    const target = this.live.index + delta
    const clamped = Math.min(Math.max(0, target), this.live.slides.length - 1)
    if (clamped === this.live.index) {
      if (!this.extendLive(Math.sign(delta))) return false
    } else {
      this.live = { ...this.live, index: clamped }
      if (this.previewIsLive()) this.preview.index = clamped
    }
    this.onChange('live')
    return true
  }

  // Jumps the live item to a slide directly (the pre-service loop wraps from the last slide to the first).
  setLiveIndex(index) {
    if (!this.live || index < 0 || index >= this.live.slides.length) return false
    this.live = { ...this.live, index }
    if (this.previewIsLive()) this.preview.index = index
    this.onChange('live')
    return true
  }

  // Pressing the same mode again returns to the live slide, like the B/C/L keys in presentation software.
  toggleMode(mode) {
    if (!SCREEN_MODES.includes(mode) || mode === 'content') return false
    this.mode = this.mode === mode ? (this.live ? 'content' : 'clear') : mode
    this.onChange('live')
    return true
  }

  showMode(mode) {
    if (!SCREEN_MODES.includes(mode)) return false
    this.mode = mode === 'content' && !this.live ? 'clear' : mode
    this.onChange('live')
    return true
  }

  setVersesPerSlide(versesPerSlide) {
    if (versesPerSlide === this.versesPerSlide) return
    this.versesPerSlide = versesPerSlide
    this.rebuildScripture()
  }

  // Returns true when it changed, so the caller can rebuild songs too.
  setMaxLines(maxLines) {
    if (maxLines === this.maxLines) return false
    this.maxLines = maxLines
    this.rebuildScripture()
    return true
  }

  // Changing the second version rebuilds the scripture on preview and live, keeping the same verse on screen.
  setParallel(parallel) {
    this.parallel = parallel
    this.rebuildScripture()
  }

  rebuildScripture() {
    for (const key of ['preview', 'live']) {
      const item = this[key]
      if (item?.kind !== 'scripture') continue
      const rebuilt = { ...scriptureItem(item.parsed, item.verses, item.translation, this.versesPerSlide, this.parallel, { maxLines: this.maxLines }), ...(item.entry ? { entry: item.entry } : {}), ...(item.lookId ? { lookId: item.lookId } : {}) }
      const verse = item.slides[item.index]?.verses[0]?.number
      this[key] = { ...rebuilt, index: verse ? findSlideForVerse(rebuilt.slides, verse) : 0 }
    }
    this.onChange('live')
  }

  // Replaces a song on preview or live after it is edited, keeping the same slide where possible.
  refreshItem(key, rebuild) {
    for (const slot of ['preview', 'live']) {
      const item = this[slot]
      if (!item || !key(item)) continue
      const next = rebuild(item)
      if (next) this[slot] = { ...next, index: Math.min(item.index, next.slides.length - 1) }
    }
    this.onChange('live')
  }

  previewIsLive() {
    return Boolean(this.preview && this.live && this.preview.key === this.live.key)
  }

  get previewSlide() {
    return this.preview ? this.preview.slides[this.preview.index] : null
  }

  get liveSlide() {
    return this.live ? this.live.slides[this.live.index] : null
  }
}
