// Looks: named, saved designs (background, fonts, colours, text effects) that a song, passage or any service item
// can use instead of the Design tab's everyday look. Settings that decide how scripture is split into slides
// (verses per slide, a second version) always come from the Design tab, so slides stay the same whichever look.
import { normalizeStyle } from './look.js'

const MAX_LOOKS = 60
const SLIDE_SETTINGS = ['versesPerSlide', 'secondVersion', 'maxLines']
const makeId = () => `look-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function newLook(name, style) {
  return { id: makeId(), name: String(name || '').trim().slice(0, 60) || 'Look', style: normalizeStyle(style) }
}

export function normalizeLooks(value) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  return value
    .filter(look => look && typeof look.id === 'string' && look.id && !seen.has(look.id) && seen.add(look.id))
    .slice(0, MAX_LOOKS)
    .map(look => ({ id: look.id.slice(0, 60), name: String(look.name || '').trim().slice(0, 60) || 'Look', style: normalizeStyle(look.style) }))
}

export function findLook(looks, id) {
  return id ? looks.find(look => look.id === id) || null : null
}

// The style to show an item with: its look if it has one (and the look still exists), otherwise the Design tab's.
export function styleForLook(baseStyle, looks, lookId) {
  const look = findLook(looks, lookId)
  if (!look) return baseStyle
  const style = { ...look.style }
  for (const setting of SLIDE_SETTINGS) style[setting] = baseStyle[setting]
  return style
}

// Which look an item uses: one chosen for this place in the service wins over the song's own.
export function lookIdFor(entry, song) {
  return entry?.lookId || song?.lookId || ''
}
