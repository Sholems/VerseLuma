import test from 'node:test'
import assert from 'node:assert/strict'
import { announcementEntry, normalizeAnnouncements, saveAnnouncement } from '../src/announcements.js'

test('starts with reusable church alert templates', () => {
  const library = normalizeAnnouncements(null)
  assert.ok(library.length >= 4)
  assert.ok(library.some(item => item.title === 'Nursery / children'))
  assert.ok(library.every(item => item.id && item.text && Number.isInteger(item.repeats)))
})

test('normalizes saved announcements and drops unusable records', () => {
  const library = normalizeAnnouncements([
    { id: 'welcome', title: ' Welcome ', text: '  Welcome   to church  ', repeats: 99, pinned: true },
    { id: 'empty', title: 'Empty', text: '   ' },
    null
  ])
  assert.deepEqual(library, [{ id: 'welcome', title: 'Welcome', text: 'Welcome to church', repeats: 3, pinned: true }])
})

test('saves new announcements and updates an existing one without duplicates', () => {
  let library = []
  library = saveAnnouncement(library, { title: 'Offering', text: 'Giving details are on screen', repeats: 2 })
  const id = library[0].id
  library = saveAnnouncement(library, { id, title: 'Weekly offering', text: 'Giving details are on screen', repeats: 1, pinned: true })
  assert.equal(library.length, 1)
  assert.deepEqual(library[0], { id, title: 'Weekly offering', text: 'Giving details are on screen', repeats: 1, pinned: true })
})

test('turns a saved announcement into a service text item', () => {
  const entry = announcementEntry({ id: 'welcome', title: 'Welcome', text: 'Welcome to church', repeats: 2 })
  assert.equal(entry.type, 'text')
  assert.equal(entry.title, 'Welcome')
  assert.equal(entry.body, 'Welcome to church')
  assert.equal(entry.sourceAnnouncementId, 'welcome')
})
