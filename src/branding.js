// The church's own branding: its name, a short line under it, its logo, and whether the logo sits in a corner of
// the projector, and its social media and other links. Saved in the browser's storage; the logo picture itself lives in the app's media folder.
import { normalizeLinks } from './social-links.js'

export const BRANDING_STORAGE_KEY = 'spoken-word-branding'

export const LOGO_LAYOUTS = [['logo-name', 'Logo and name'], ['logo', 'Logo only'], ['name', 'Name only']]
export const CORNER_POSITIONS = [['off', 'Off'], ['top-left', 'Top left'], ['top-center', 'Top centre'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-center', 'Bottom centre (an emblem under the words)'], ['bottom-right', 'Bottom right']]

const clamp = (value, low, high, fallback) => Number.isFinite(Number(value)) ? Math.min(high, Math.max(low, Number(value))) : fallback
const text = (value, max) => typeof value === 'string' ? value.slice(0, max) : ''

export function normalizeBranding(value = {}) {
  const source = value && typeof value === 'object' ? value : {}
  return {
    name: text(source.name, 60).trim(),
    line: typeof source.line === 'string' ? source.line.slice(0, 80) : 'Welcome',
    logoFile: typeof source.logoFile === 'string' && /^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.test(source.logoFile) ? source.logoFile : null,
    layout: LOGO_LAYOUTS.some(([id]) => id === source.layout) ? source.layout : 'logo-name',
    corner: CORNER_POSITIONS.some(([id]) => id === source.corner) ? source.corner : 'off',
    cornerSize: clamp(source.cornerSize, 4, 25, 9),
    cornerOpacity: clamp(source.cornerOpacity, 20, 100, 85),
    // A dark logo disappears on a dark background; a white card behind it keeps it visible.
    logoCard: source.logoCard === true,
    // The corner logo cut into a circle with a soft ring, like an emblem.
    logoBadge: source.logoBadge === true,
    // Social media, website and contact links, chosen on Connect slides.
    links: normalizeLinks(source.links)
  }
}

// Earlier versions kept only the church name, under its own key ("SPOKEN WORD" meant none was set).
export function readBranding(storage = localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(BRANDING_STORAGE_KEY))
    if (saved) return normalizeBranding(saved)
  } catch {}
  const oldName = storage.getItem('spoken-word-church')
  return normalizeBranding({ name: oldName && oldName !== 'SPOKEN WORD' ? oldName : '' })
}

export function saveBranding(branding, storage = localStorage) {
  try { storage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(branding)) } catch {}
}

export function logoUrl(branding) {
  return branding.logoFile ? `sw-media://media/${branding.logoFile}` : null
}

// What the projector needs: the logo's address rather than its file name.
export function brandingForScreen(branding) {
  return { ...branding, logoUrl: logoUrl(branding) }
}
