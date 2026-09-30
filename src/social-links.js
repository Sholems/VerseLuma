// The church's links: social media, website, giving page and contact details. Saved once with the church
// branding, then chosen on "Connect" slides, so changing a handle here changes it on every slide.

// [id, name, colour, how a handle becomes an address, what to type]
export const PLATFORMS = [
  ['youtube', 'YouTube', '#ff0033', handle => `https://www.youtube.com/@${handle}`, '@yourchurch'],
  ['facebook', 'Facebook', '#1877f2', handle => `https://www.facebook.com/${handle}`, 'yourchurch'],
  ['instagram', 'Instagram', '#e1306c', handle => `https://www.instagram.com/${handle}`, '@yourchurch'],
  ['tiktok', 'TikTok', '#111111', handle => `https://www.tiktok.com/@${handle}`, '@yourchurch'],
  ['x', 'X', '#000000', handle => `https://x.com/${handle}`, '@yourchurch'],
  ['whatsapp', 'WhatsApp', '#25d366', handle => `https://wa.me/${handle.replace(/\D/g, '')}`, 'Phone number with country code'],
  ['telegram', 'Telegram', '#229ed9', handle => `https://t.me/${handle}`, '@yourchurch'],
  ['spotify', 'Spotify', '#1db954', handle => `https://open.spotify.com/show/${handle}`, 'Podcast link'],
  ['website', 'Website', '#3b5bdb', handle => `https://${handle}`, 'yourchurch.org'],
  ['email', 'Email', '#6b7280', handle => `mailto:${handle}`, 'hello@yourchurch.org'],
  ['phone', 'Phone', '#0f9d58', handle => `tel:${handle.replace(/[^\d+]/g, '')}`, '+234 800 000 0000'],
  ['custom', 'Other link', '#7c3aed', handle => (/^[a-z]+:/i.test(handle) ? handle : `https://${handle}`), 'https://…']
]
const PLATFORM_IDS = PLATFORMS.map(([id]) => id)

export const CONNECT_LAYOUTS = [
  ['grid', 'QR codes for every link'],
  ['featured', 'One big QR code, the rest as handles'],
  ['handles', 'Handles only (no QR codes)'],
  ['rotate', 'One link at a time, rotating']
]
const LAYOUT_IDS = CONNECT_LAYOUTS.map(([id]) => id)
export const MAX_LINKS = 12

// Simple line icons drawn for VerseLuma (white on the platform colour).
const ICONS = {
  youtube: '<path d="M10 8.5v7l6-3.5z" fill="currentColor" stroke="none"/><rect x="3" y="5.5" width="18" height="13" rx="4"/>',
  facebook: '<path d="M14.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H9.2v3h2.5V21"/>',
  instagram: '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="17" cy="7" r=".6" fill="currentColor"/>',
  tiktok: '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.4 2.4 2 4 4.5 4.2"/>',
  x: '<path d="M5 4.5l14 15M19 4.5l-14 15"/>',
  whatsapp: '<path d="M4.5 19.5l1.2-3.6a7.8 7.8 0 1 1 2.6 2.5z"/><path d="M9.5 9.5c.3 2 2 3.8 4.2 4.4l1-1.1 1.6.8-.4 1.3c-3.3.4-6.9-3-6.8-6.1l1.3-.4.8 1.5z" fill="currentColor" stroke="none"/>',
  telegram: '<path d="M20.5 4.5L3.5 11l5.5 2 2 6 3-4 4.5 3.5z"/><path d="M9 13l8-5.5"/>',
  spotify: '<circle cx="12" cy="12" r="8.5"/><path d="M7.5 9.5c3-1 6.5-.7 9 .8M8 12.6c2.5-.7 5.2-.4 7.3.8M8.6 15.4c2-.5 4-.3 5.6.6"/>',
  website: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
  email: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>',
  phone: '<path d="M6.5 3.5h3l1.5 4-2 1.5a10 10 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>',
  custom: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
}

export function platformInfo(id) {
  const found = PLATFORMS.find(([platform]) => platform === id) || PLATFORMS.at(-1)
  const [platform, name, color, toUrl, placeholder] = found
  return { id: platform, name, color, toUrl, placeholder }
}

export function platformIcon(id) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[id] || ICONS.custom}</svg>`
}

const makeId = () => `link-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

// What the operator typed, tidied: "@name", "name", or a full address all work.
function cleanHandle(platform, value) {
  let handle = String(value || '').trim().slice(0, 200)
  if (platform === 'custom' || platform === 'email' || platform === 'phone' || platform === 'whatsapp') return handle
  if (/^https?:\/\//i.test(handle)) return handle
  if (platform === 'website') return handle.replace(/\/+$/, '')
  return handle.replace(/^@+/, '')
}

export function normalizeLink(value = {}) {
  const source = value && typeof value === 'object' ? value : {}
  const platform = PLATFORM_IDS.includes(source.platform) ? source.platform : 'custom'
  return {
    id: typeof source.id === 'string' && source.id ? source.id.slice(0, 60) : makeId(),
    platform,
    handle: cleanHandle(platform, source.handle),
    label: typeof source.label === 'string' ? source.label.trim().slice(0, 40) : ''
  }
}

export function normalizeLinks(value) {
  if (!Array.isArray(value)) return []
  return value.map(normalizeLink).filter(link => link.handle).slice(0, MAX_LINKS)
}

// The address the QR code opens.
export function linkUrl(link) {
  const handle = link.handle
  if (!handle) return ''
  if (/^https?:\/\//i.test(handle)) return handle
  return platformInfo(link.platform).toUrl(handle)
}

// What people read on screen: "@gracechurch", "gracechurch.org", or the operator's own label.
export function linkText(link) {
  if (link.label) return link.label
  const handle = link.handle.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '')
  if (['youtube', 'instagram', 'tiktok', 'x', 'telegram'].includes(link.platform) && !/^https?:/i.test(link.handle) && !handle.includes('/')) return `@${handle}`
  return handle
}

export function normalizeConnect(value = {}) {
  const source = value && typeof value === 'object' ? value : {}
  return {
    layout: LAYOUT_IDS.includes(source.layout) ? source.layout : 'grid',
    linkIds: Array.isArray(source.linkIds) ? source.linkIds.filter(id => typeof id === 'string').slice(0, MAX_LINKS) : [],
    featuredId: typeof source.featuredId === 'string' ? source.featuredId : ''
  }
}

// The links a Connect slide shows: the ones it chose (in the saved order), or every saved link if it chose none.
// Links deleted from the saved list simply drop off the slide.
export function resolveConnectLinks(entry, saved) {
  const links = normalizeLinks(saved)
  const chosen = entry.linkIds?.length ? links.filter(link => entry.linkIds.includes(link.id)) : links
  const featured = chosen.find(link => link.id === entry.featuredId) || chosen[0]
  return chosen.map(link => {
    const info = platformInfo(link.platform)
    return { id: link.id, platform: link.platform, name: info.name, color: info.color, text: linkText(link), url: linkUrl(link), featured: link === featured }
  })
}
