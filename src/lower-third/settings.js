// Lower-third settings: the design, theme, text, motion, logo and output options for the livestream caption,
// and the caption content for the live slide. Shared by the livestream window, the Browser-source overlay, the
// operator's preview and the tests.

export const STREAM_KEY_COLORS = { green: '#00b140', blue: '#0047bb', black: '#000000', magenta: '#ff00ff' }

export const STREAM_TEMPLATES = [
  ['classic', 'Classic band'],
  ['broadcast', 'Broadcast accent'],
  ['minimal', 'Minimal line'],
  ['glass', 'Soft glass'],
  ['split', 'Split label'],
  ['ribbon', 'Full-width ribbon'],
  ['corner', 'Corner card'],
  ['concert', 'Concert lyrics'],
  ['bilingual', 'Two versions'],
  ['branded', 'Church-branded']
]

export const STREAM_THEMES = {
  'navy-gold': { label: 'Navy & Gold', bandColor: '#0b1a33', bandColor2: '#16305c', textColor: '#ffffff', accentColor: '#f0bc55' },
  'charcoal-red': { label: 'Charcoal & Red', bandColor: '#1a1a1d', bandColor2: '#2c2c31', textColor: '#ffffff', accentColor: '#e0393e' },
  'white-blue': { label: 'White & Blue', bandColor: '#ffffff', bandColor2: '#e8eef8', textColor: '#10213f', accentColor: '#2463eb' },
  'purple-gold': { label: 'Purple & Gold', bandColor: '#2a1146', bandColor2: '#4b1f7a', textColor: '#ffffff', accentColor: '#f2c14e' },
  mono: { label: 'Black & White', bandColor: '#000000', bandColor2: '#1c1c1c', textColor: '#ffffff', accentColor: '#ffffff' }
}

export const STREAM_ANIMATIONS = [['fade-rise', 'Fade and rise'], ['slide-up', 'Slide in'], ['wipe', 'Wipe'], ['scale', 'Scale in'], ['cut', 'Cut (no animation)']]
// Easing curves: how the motion speeds up and settles. Exits play the same curve backwards.
export const STREAM_EASINGS = [
  ['broadcast', 'Broadcast (fast, then settles)', 'cubic-bezier(.16, 1, .3, 1)'],
  ['smooth', 'Smooth', 'cubic-bezier(.33, 1, .68, 1)'],
  ['spring', 'Spring (a little overshoot)', 'cubic-bezier(.34, 1.56, .64, 1)'],
  ['gentle', 'Gentle ease', 'ease']
]
export function easingCurve(id) {
  return (STREAM_EASINGS.find(([easing]) => easing === id) || STREAM_EASINGS[0])[2]
}
export const REFERENCE_STYLES = [['band', 'In the band'], ['tab', 'On a tab'], ['chip', 'As a small chip'], ['hidden', 'Hidden']]
export const LOGO_POSITIONS = [['none', 'No logo'], ['left', 'Left of the text'], ['right', 'Right of the text']]
export const STREAM_ITEM_TYPES = [['song', 'Songs'], ['scripture', 'Scripture'], ['points', 'Sermon points'], ['text', 'Text slides'], ['giving', 'Giving'], ['connect', 'Connect']]
const OLD_SIZES = { small: 3.4, medium: 4.3, large: 5.4 }

export const DEFAULT_STREAM_SETTINGS = {
  // Design
  template: 'classic', theme: 'navy-gold',
  bandColor: STREAM_THEMES['navy-gold'].bandColor, bandColor2: STREAM_THEMES['navy-gold'].bandColor2, gradient: false,
  textColor: '#ffffff', accentColor: '#f0bc55', bandOpacity: 86, stripeOpacity: 100, band: true,
  // Text
  font: '', textHeight: 4.3,
  // Take the band colours and font from the projector's background and style.
  matchLook: false, maxLines: 3, chunk: true, readingWpm: 170, referenceStyle: 'band',
  // Motion
  animation: 'fade-rise', animationMs: 450, easing: 'broadcast', stagger: true, staggerMs: 90, accentDraw: true, textOnly: true, autoHide: 0,
  // Logo
  logo: 'none', logoSize: 100,
  // Output
  key: 'green', position: 'bottom', aspect: '16:9', safeMargin: 120, softEdge: 0,
  // What it shows, and which design each kind of item uses ('' follows the main design)
  scripture: true, lyrics: true, text: true,
  // The second version for the "Two versions" design ('' uses the Design tab's second version)
  secondVersion: '',
  // 'auto': the caption follows the live slide. 'manual': a new slide waits in preview until the operator takes it.
  captionTake: 'auto',
  byType: { song: '', scripture: '', points: '', text: '', giving: '', connect: '' }
}

const pick = (value, options, fallback) => (options.includes(value) ? value : fallback)
const clamp = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback
const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(String(value)) ? String(value).toLowerCase() : fallback
const ids = list => list.map(([id]) => id)

export function normalizeStreamSettings(value = {}) {
  const input = value && typeof value === 'object' ? value : {}
  const d = DEFAULT_STREAM_SETTINGS
  const templates = ids(STREAM_TEMPLATES)
  const byType = {}
  for (const [type] of STREAM_ITEM_TYPES) byType[type] = pick(input.byType?.[type], ['', ...templates], '')
  return {
    template: pick(input.template, templates, d.template),
    theme: pick(input.theme, ['custom', ...Object.keys(STREAM_THEMES)], input.accentColor && !input.theme ? 'custom' : d.theme),
    bandColor: color(input.bandColor, d.bandColor),
    bandColor2: color(input.bandColor2, d.bandColor2),
    gradient: input.gradient === true,
    textColor: color(input.textColor, d.textColor),
    accentColor: color(input.accentColor, d.accentColor),
    bandOpacity: clamp(input.bandOpacity, 20, 100, d.bandOpacity),
    stripeOpacity: clamp(input.stripeOpacity, 0, 100, d.stripeOpacity),
    band: input.band !== false,
    font: typeof input.font === 'string' ? input.font.slice(0, 40) : '',
    matchLook: input.matchLook === true,
    // Earlier versions chose small, medium or large; text is now sized as a share of the frame height.
    textHeight: clamp(input.textHeight ?? OLD_SIZES[input.size], 2.5, 9, d.textHeight),
    maxLines: Math.round(clamp(input.maxLines, 1, 6, d.maxLines)),
    chunk: input.chunk !== false,
    readingWpm: clamp(input.readingWpm, 80, 320, d.readingWpm),
    referenceStyle: pick(input.referenceStyle, ids(REFERENCE_STYLES), d.referenceStyle),
    animation: pick(input.animation, ids(STREAM_ANIMATIONS), d.animation),
    animationMs: clamp(input.animationMs, 0, 1500, d.animationMs),
    easing: pick(input.easing, ids(STREAM_EASINGS), d.easing),
    // The band arrives first, then the reference, text and details one after another.
    stagger: input.stagger !== false,
    staggerMs: clamp(input.staggerMs, 20, 250, d.staggerMs),
    accentDraw: input.accentDraw !== false,
    textOnly: input.textOnly !== false,
    autoHide: clamp(input.autoHide, 0, 60, d.autoHide),
    logo: pick(input.logo, ids(LOGO_POSITIONS), d.logo),
    logoSize: clamp(input.logoSize, 60, 180, d.logoSize),
    key: pick(input.key, Object.keys(STREAM_KEY_COLORS), d.key),
    position: pick(input.position, ['bottom', 'top'], d.position),
    aspect: pick(input.aspect, ['16:9', '9:16'], d.aspect),
    safeMargin: clamp(input.safeMargin, 40, 200, d.safeMargin),
    softEdge: clamp(input.softEdge, 0, 8, d.softEdge),
    scripture: input.scripture !== false,
    lyrics: input.lyrics !== false,
    text: input.text !== false,
    secondVersion: typeof input.secondVersion === 'string' ? input.secondVersion.slice(0, 60) : '',
    captionTake: pick(input.captionTake, ['auto', 'manual'], d.captionTake),
    byType
  }
}

// Choosing a theme sets the band, text and accent colours together.
export function applyStreamTheme(settings, theme) {
  const colors = STREAM_THEMES[theme]
  if (!colors) return normalizeStreamSettings({ ...settings, theme: 'custom' })
  const { label, ...values } = colors
  return normalizeStreamSettings({ ...settings, ...values, theme })
}

// The design for what is live: the item's own choice, then the choice for its kind, then the main design.
export function templateFor(settings, { entry = null, kind = null } = {}) {
  const templates = ids(STREAM_TEMPLATES)
  if (templates.includes(entry?.streamTemplate)) return entry.streamTemplate
  const type = entry?.type || (kind === 'song' ? 'song' : kind === 'scripture' ? 'scripture' : null)
  return (type && settings.byType[type]) || settings.template
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

// Keeps the last two words together, so no line ends with a single word on its own.
export function avoidOrphan(text) {
  const noBreakSpace = String.fromCharCode(160)
  return String(text).trim().replace(/\s+(\S+)$/, `${noBreakSpace}$1`)
}

// What the caption shows for the live slide, or null when it should be hidden (black, clear, logo and countdown
// screens, pictures and videos, or a kind of slide the operator switched off).
// Plain text parts (not HTML): { kind, title, lines: [...], verses: [{ number, text }], reference, second }.
export function captionParts(payload, settings = normalizeStreamSettings(payload?.stream)) {
  const slide = payload?.mode === 'content' ? payload.slide : null
  if (!slide) return null
  if (slide.kind === 'scripture') {
    if (!settings.scripture) return null
    const second = slide.parallel?.verses?.length
      ? { label: slide.parallel.abbreviation || '', text: slide.parallel.verses.map(verse => verse.text).join(' '), verses: slide.parallel.verses.map(verse => ({ number: verse.number, text: verse.text })) }
      : null
    return {
      kind: 'scripture',
      verses: (slide.verses || []).map(verse => ({ number: verse.number, text: verse.text })),
      reference: `${slide.reference}${slide.translation ? ` · ${slide.translation}` : ''}`,
      second
    }
  }
  if (slide.kind === 'lyrics') {
    if (!settings.lyrics) return null
    return { kind: 'lyrics', title: [slide.hymnNumber ? `Hymn ${slide.hymnNumber}` : '', slide.title || ''].filter(Boolean).join(' · '), lines: [...(slide.lines || [])] }
  }
  if (!settings.text) return null
  if (slide.kind === 'text' || slide.kind === 'giving') {
    const body = String(slide.body || '').trim()
    if (!body && !slide.title) return null
    return { kind: 'text', title: slide.title || '', lines: body ? body.split('\n') : [] }
  }
  if (slide.kind === 'connect') {
    return { kind: 'text', title: slide.title || '', lines: [(slide.links || []).map(link => link.text).join('   ·   ')].filter(Boolean) }
  }
  if (slide.kind === 'points') {
    const lines = (slide.points || []).map((point, index) => `${index + 1}. ${point.parts.map(part => part.blank && !point.revealed ? '_____' : part.text).join('')}`)
    return { kind: 'points', title: slide.title || '', lines }
  }
  return null
}

// The same content as HTML, for the simple caption (kept for older callers and tests).
export function captionFor(payload, settings = normalizeStreamSettings(payload?.stream)) {
  const parts = captionParts(payload, settings)
  if (!parts) return null
  if (parts.kind === 'scripture') {
    const verses = parts.verses
    return { html: verses.map(verse => `${verses.length > 1 ? `<sup>${verse.number}</sup>` : ''}${escapeHtml(verse.text)}`).join(' '), reference: parts.reference }
  }
  const result = { html: parts.lines.map(escapeHtml).join('<br>') }
  if (parts.kind !== 'lyrics' && parts.title) result.title = parts.title
  return result
}

// Splits long content into pieces of at most maxLines lines. Lyrics and slides split on their own lines; verses
// split on words using an estimate of how many characters fit on a line.
export function chunkParts(parts, { maxLines = 3, charsPerLine = 48, chunk = true } = {}) {
  if (!parts) return []
  if (!chunk) return [parts]
  if (parts.kind === 'scripture') {
    const words = parts.verses.flatMap(verse => [`\u0000${verse.number}`, ...verse.text.split(/\s+/)])
    const limit = Math.max(20, maxLines * charsPerLine)
    const pieces = []
    let current = []
    let length = 0
    for (const word of words) {
      const size = word.startsWith('\u0000') ? 3 : word.length + 1
      if (length + size > limit && current.some(entry => !entry.startsWith('\u0000'))) {
        pieces.push(current)
        current = []
        length = 0
      }
      current.push(word)
      length += size
    }
    if (current.length) pieces.push(current)
    // A piece that starts part-way through a verse keeps that verse's number, marked as continued.
    let lastNumber = null
    return pieces.map(piece => {
      const verses = []
      for (const word of piece) {
        if (word.startsWith('\u0000')) {
          lastNumber = Number(word.slice(1))
          verses.push({ number: lastNumber, text: '' })
        } else if (verses.length) verses.at(-1).text = `${verses.at(-1).text} ${word}`.trim()
        else verses.push({ number: lastNumber, continued: true, text: word })
      }
      return { ...parts, verses: verses.filter(verse => verse.text) }
    })
  }
  if (parts.lines.length <= maxLines) return [parts]
  const pieces = []
  for (let index = 0; index < parts.lines.length; index += maxLines) pieces.push({ ...parts, lines: parts.lines.slice(index, index + maxLines) })
  return pieces
}

// How long a piece stays up before the next one, at the chosen reading speed (at least three seconds).
export function readingTime(parts, wordsPerMinute = 170) {
  if (!parts) return 0
  const text = parts.kind === 'scripture' ? parts.verses.map(verse => verse.text).join(' ') : parts.lines.join(' ')
  const words = text.split(/\s+/).filter(Boolean).length
  return Math.max(3000, Math.round((words / wordsPerMinute) * 60_000) + 1200)
}

// Colours too close to the key colour are keyed out along with the background.
export function keyConflicts(settings) {
  const key = STREAM_KEY_COLORS[settings.key]
  const rgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16))
  const distance = (a, b) => Math.sqrt(rgb(a).reduce((total, value, index) => total + (value - rgb(b)[index]) ** 2, 0))
  const checks = [['Accent colour', settings.accentColor], ['Text colour', settings.textColor]]
  if (settings.band) checks.push(['Band colour', settings.bandColor])
  return checks.filter(([, value]) => distance(value, key) < 90).map(([label]) => `${label} is close to the ${settings.key} key colour and may disappear when keyed.`)
}
