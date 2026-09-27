import test from 'node:test'
import assert from 'node:assert/strict'
import { moveItem, newService, normalizeServices, scriptureEntry, songEntry, textEntry } from '../src/service.js'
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
