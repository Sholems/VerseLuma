import { textEntry } from './service.js'

const makeId = () => `announcement-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export const DEFAULT_ANNOUNCEMENTS = [
  { id: 'built-in-nursery', title: 'Nursery / children', text: "Parent of child number ___, please come to the children's church.", repeats: 2, pinned: true },
  { id: 'built-in-vehicle', title: 'Vehicle', text: 'The owner of vehicle ___, please move it. It is blocking the entrance.', repeats: 2, pinned: true },
  { id: 'built-in-ushers', title: 'Ushers', text: 'Ushers, please come to the front.', repeats: 2, pinned: true },
  { id: 'built-in-phones', title: 'Phones', text: 'Welcome! Kindly switch your phones to silent.', repeats: 1, pinned: true }
]

function clean(value, maximum) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, maximum)
}

function normalizeAnnouncement(value) {
  if (!value || typeof value !== 'object') return null
  const text = clean(value.text, 200)
  if (!text) return null
  const repeats = Math.min(3, Math.max(0, Math.round(Number(value.repeats) || 0)))
  return {
    id: clean(value.id, 100) || makeId(),
    title: clean(value.title, 60) || text.slice(0, 40),
    text,
    repeats,
    pinned: value.pinned === true
  }
}

export function normalizeAnnouncements(value) {
  const input = Array.isArray(value) ? value : DEFAULT_ANNOUNCEMENTS
  const seen = new Set()
  return input.map(normalizeAnnouncement).filter(item => item && !seen.has(item.id) && seen.add(item.id))
}

export function saveAnnouncement(library, value) {
  const item = normalizeAnnouncement(value)
  if (!item) return normalizeAnnouncements(library)
  const normalized = normalizeAnnouncements(library)
  const index = normalized.findIndex(entry => entry.id === item.id)
  if (index === -1) return [item, ...normalized]
  return normalized.map(entry => entry.id === item.id ? item : entry)
}

export function announcementEntry(announcement) {
  const item = normalizeAnnouncement(announcement)
  if (!item) return null
  return { ...textEntry({ title: item.title, body: item.text }), sourceAnnouncementId: item.id }
}
