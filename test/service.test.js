import test from 'node:test'
import assert from 'node:assert/strict'
import { cloneService, moveItem, newService, normalizeServices, saveServiceTemplate, sectionEntry, serviceFromTemplate, scriptureEntry, songEntry, textEntry } from '../src/service.js'
import { parseReference } from '../src/reference-parser.js'

test('builds an order of service and reorders it', () => {
  const service = newService('Sunday')
  service.items.push(songEntry({ id: 'song-1', title: 'Amazing Grace' }))
  service.items.push(scriptureEntry(parseReference('John 3:16'), 'kjv'))
  service.items.push(textEntry({ title: 'Announcements', body: 'Welcome' }))
  assert.deepEqual(service.items.map(item => item.type), ['song', 'scripture', 'text'])
  assert.deepEqual(moveItem(service.items, 2, 0).map(item => item.type), ['text', 'song', 'scripture'])
  assert.deepEqual(moveItem(service.items, 0, 99).map(item => item.type), ['scripture', 'text', 'song'])
  assert.equal(moveItem(service.items, 5, 0), service.items)
  assert.notEqual(service.items[0].id, service.items[1].id)
})

test('recovers a usable set of services from missing or damaged data', () => {
  const fresh = normalizeServices(null)
  assert.equal(fresh.services.length, 1)
  assert.equal(fresh.currentId, fresh.services[0].id)
  assert.match(fresh.services[0].name, /^Service — /)

  const kept = normalizeServices({
    currentId: 'missing',
    services: [{ id: 'a', name: 'Sunday', items: [{ id: 'x', type: 'song', songId: 's' }, { id: 'y', type: 'video' }, null] }, { name: 'no id' }]
  })
  assert.equal(kept.currentId, 'a')
  assert.deepEqual(kept.services[0].items.map(item => item.id), ['x'])
})

test('supports service details, section headings and reusable templates', () => {
  const service = newService('Sunday Celebration', { date: '2026-10-04', startTime: '09:00' })
  service.items.push(sectionEntry('Worship'))
  service.items.push(textEntry({ title: 'Welcome', body: 'Good morning' }))
  service.items[1].plannedMinutes = 3

  const copy = cloneService(service, 'Sunday Celebration Copy')
  assert.equal(copy.name, 'Sunday Celebration Copy')
  assert.equal(copy.date, '2026-10-04')
  assert.notEqual(copy.id, service.id)
  assert.notEqual(copy.items[0].id, service.items[0].id)

  const next = serviceFromTemplate(service, { name: 'Next Sunday', date: '2026-10-11' })
  assert.equal(next.name, 'Next Sunday')
  assert.equal(next.date, '2026-10-11')
  assert.equal(next.items[0].type, 'section')
  assert.equal(next.items[1].plannedMinutes, 3)
})

test('normalizes service templates and new planning fields', () => {
  const saved = normalizeServices({
    currentId: 'service-a',
    services: [{ id: 'service-a', name: 'Sunday', date: '2026-10-04', startTime: '09:00', notes: 'Communion', items: [{ id: 'section-a', type: 'section', title: 'Word' }] }],
    templates: [{ id: 'template-a', name: 'Sunday template', items: [{ id: 'section-t', type: 'section', title: 'Worship' }] }]
  })
  assert.equal(saved.services[0].notes, 'Communion')
  assert.equal(saved.services[0].items[0].type, 'section')
  assert.equal(saved.templates.length, 1)
})

test('creates and updates reusable service templates without changing their identity', () => {
  const service = newService('Sunday')
  service.items.push(sectionEntry('Worship'), textEntry({ title: 'Welcome', body: 'Good morning' }))

  const created = saveServiceTemplate([], service, { name: 'Sunday pattern' })
  assert.equal(created.length, 1)
  assert.equal(created[0].name, 'Sunday pattern')
  assert.notEqual(created[0].items[0].id, service.items[0].id)

  service.items.push(textEntry({ title: 'Offering', body: 'Thank you' }))
  const updated = saveServiceTemplate(created, service, { id: created[0].id, name: 'Sunday pattern updated' })
  assert.equal(updated.length, 1)
  assert.equal(updated[0].id, created[0].id)
  assert.equal(updated[0].name, 'Sunday pattern updated')
  assert.equal(updated[0].items.length, 3)
})
