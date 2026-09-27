// The order of service: a saved list of songs, scripture passages and text slides, run in order during the service.
const makeId = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function newService(name = defaultServiceName()) {
  return { id: makeId('service'), name, items: [], updatedAt: new Date().toISOString() }
}

export function defaultServiceName(date = new Date()) {
  return `Service — ${date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`
}

export function scriptureEntry(parsed, translation) {
  return { id: makeId('item'), type: 'scripture', parsed, translation }
}

export function songEntry(song) {
  return { id: makeId('item'), type: 'song', songId: song.id, title: song.title }
}

export function textEntry({ title = '', body = '' } = {}) {
  return { id: makeId('item'), type: 'text', title: String(title).trim(), body: String(body).trim() }
}

export const ENTRY_TYPES = ['scripture', 'song', 'text', 'points', 'giving', 'media']

export function pointsEntry({ title = '', body = '' } = {}) {
  return { id: makeId('item'), type: 'points', title: String(title).trim(), body: String(body).trim() }
}

export function givingEntry({ title = 'Giving', body = '', qr = '' } = {}) {
  return { id: makeId('item'), type: 'giving', title: String(title).trim(), body: String(body).trim(), qr: String(qr).trim() }
}

export function moveItem(items, from, to) {
  if (from === to || from < 0 || from >= items.length) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(Math.min(Math.max(0, to), next.length), 0, item)
  return next
}

// Keeps a saved collection of services valid, always with at least one open.
export function normalizeServices(value) {
  const services = Array.isArray(value?.services)
    ? value.services.filter(service => service?.id && Array.isArray(service.items)).map(service => ({
      ...service,
      name: String(service.name || 'Service'),
      items: service.items.filter(item => ENTRY_TYPES.includes(item?.type) && item.id)
    }))
    : []
  if (!services.length) services.push(newService())
  const currentId = services.some(service => service.id === value?.currentId) ? value.currentId : services[0].id
  return { currentId, services }
}
