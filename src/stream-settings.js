// Settings and caption text for the livestream window (see stream.js), kept apart so they can be tested.
export const STREAM_KEY_COLORS = { green: '#00b140', blue: '#0047bb', black: '#000000', magenta: '#ff00ff' }
export const STREAM_SIZES = { small: 36, medium: 46, large: 58 }
export const DEFAULT_STREAM_SETTINGS = { key: 'green', position: 'bottom', size: 'medium', band: true, scripture: true, lyrics: true, text: true }

const pick = (value, options, fallback) => (options.includes(value) ? value : fallback)

export function normalizeStreamSettings(value = {}) {
  const input = value && typeof value === 'object' ? value : {}
  return {
    key: pick(input.key, Object.keys(STREAM_KEY_COLORS), DEFAULT_STREAM_SETTINGS.key),
    position: pick(input.position, ['bottom', 'top'], DEFAULT_STREAM_SETTINGS.position),
    size: pick(input.size, Object.keys(STREAM_SIZES), DEFAULT_STREAM_SETTINGS.size),
    band: input.band !== false,
    scripture: input.scripture !== false,
    lyrics: input.lyrics !== false,
    text: input.text !== false
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

// What the caption shows for the live slide, or null when it should be hidden (black, clear, logo and countdown
// screens, pictures and videos, or a kind of slide the operator switched off).
export function captionFor(payload, settings = normalizeStreamSettings(payload?.stream)) {
  const slide = payload?.mode === 'content' ? payload.slide : null
  if (!slide) return null
  if (slide.kind === 'scripture') {
    if (!settings.scripture) return null
    const verses = slide.verses || []
    return {
      html: verses.map(verse => `${verses.length > 1 ? `<sup>${verse.number}</sup>` : ''}${escapeHtml(verse.text)}`).join(' '),
      reference: `${slide.reference}${slide.translation ? ` · ${slide.translation}` : ''}`
    }
  }
  if (slide.kind === 'lyrics') {
    if (!settings.lyrics) return null
    return { html: (slide.lines || []).map(escapeHtml).join('<br>') }
  }
  if (!settings.text) return null
  if (slide.kind === 'text' || slide.kind === 'giving') {
    const body = String(slide.body || '').trim()
    if (!body && !slide.title) return null
    return { title: slide.title || '', html: escapeHtml(body).replace(/\n/g, '<br>') }
  }
  if (slide.kind === 'points') {
    const points = (slide.points || []).map((point, index) => `${index + 1}. ${point.parts.map(part => part.blank && !point.revealed ? '_____' : escapeHtml(part.text)).join('')}`)
    return { title: slide.title || '', html: points.join('<br>') }
  }
  return null
}
