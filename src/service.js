import { normalizeTextFrame, normalizeTextLayout } from './text-format.js'
// The order of service: a saved list of songs, scripture passages and text slides, run in order during the service.
import { normalizeConnect } from './social-links.js'

const makeId = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export function newService(name = defaultServiceName(), details = {}) {
  return {
    id: makeId('service'),
    name,
    date: String(details.date || ''),
    startTime: String(details.startTime || ''),
    notes: String(details.notes || ''),
    items: [],
    updatedAt: new Date().toISOString()
  }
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

export function textEntry({ title = '', body = '', layout = 'standard', qr = '', picture = '', frame = 'none', advance = 0 } = {}) {
  return { id: makeId('item'), type: 'text', advance: [6, 8, 10, 15].includes(Number(advance)) ? Number(advance) : 0, title: String(title).trim(), body: String(body).trim(), layout: normalizeTextLayout(layout), frame: normalizeTextFrame(frame), qr: String(qr || '').trim().slice(0, 300), picture: String(picture || '').slice(0, 200) }
}

export function sectionEntry(title = 'Section') {
  return { id: makeId('item'), type: 'section', title: String(title).trim() || 'Section' }
}

export const ENTRY_TYPES = ['scripture', 'song', 'text', 'points', 'giving', 'connect', 'media', 'section']

export function pointsEntry({ title = '', body = '' } = {}) {
  return { id: makeId('item'), type: 'points', title: String(title).trim(), body: String(body).trim() }
}

export function givingEntry({ title = 'Giving', body = '', qr = '' } = {}) {
  return { id: makeId('item'), type: 'giving', title: String(title).trim(), body: String(body).trim(), qr: String(qr).trim() }
}

// A Connect slide: "Follow us" with the church's saved links, as QR codes or handles.
export function connectEntry({ title = 'Connect with us', body = '', layout, linkIds, featuredId } = {}) {
  return { id: makeId('item'), type: 'connect', title: String(title).trim(), body: String(body).trim(), ...normalizeConnect({ layout, linkIds, featuredId }) }
}

export function moveItem(items, from, to) {
  if (from === to || from < 0 || from >= items.length) return items
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(Math.min(Math.max(0, to), next.length), 0, item)
  return next
}

function cloneItems(items) {
  return items.map(item => ({ ...item, id: makeId('item'), parsed: item.parsed ? { ...item.parsed } : item.parsed, files: Array.isArray(item.files) ? [...item.files] : item.files }))
}

export function cloneService(service, name = `${service.name} Copy`) {
  return {
    ...service,
    id: makeId('service'),
    name,
    items: cloneItems(service.items || []),
    updatedAt: new Date().toISOString()
  }
}

export function serviceFromTemplate(template, details = {}) {
  const service = cloneService(template, details.name || template.name || defaultServiceName())
  service.date = String(details.date ?? '')
  service.startTime = String(details.startTime ?? template.startTime ?? '')
  service.notes = String(details.notes ?? template.notes ?? '')
  return service
}

export function saveServiceTemplate(templates, service, { id = '', name = service.name } = {}) {
  const template = cloneService(service, String(name).trim() || service.name)
  if (!id) return [template, ...templates]
  template.id = id
  return templates.map(entry => entry.id === id ? template : entry)
}

function normalizeService(service, fallbackName = 'Service') {
  return {
    ...service,
    name: String(service.name || fallbackName),
    date: String(service.date || ''),
    startTime: String(service.startTime || ''),
    notes: String(service.notes || ''),
    items: service.items.filter(item => ENTRY_TYPES.includes(item?.type) && item.id).map(item => ({
      ...item,
      plannedMinutes: Number.isFinite(Number(item.plannedMinutes)) ? Math.max(0, Math.min(600, Number(item.plannedMinutes))) : undefined
    }))
  }
}

// Keeps a saved collection of services valid, always with at least one open.
export function normalizeServices(value) {
  const services = Array.isArray(value?.services)
    ? value.services.filter(service => service?.id && Array.isArray(service.items)).map(service => normalizeService(service))
    : []
  if (!services.length) services.push(newService())
  const currentId = services.some(service => service.id === value?.currentId) ? value.currentId : services[0].id
  const templates = Array.isArray(value?.templates)
    ? value.templates.filter(service => service?.id && Array.isArray(service.items)).map(service => normalizeService(service, 'Service template'))
    : []
  return { currentId, services, templates }
}
