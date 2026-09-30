import test from 'node:test'
import assert from 'node:assert/strict'
import { linkText, linkUrl, normalizeConnect, normalizeLinks, resolveConnectLinks } from '../src/social-links.js'
import { normalizeBranding } from '../src/branding.js'
import { connectEntry } from '../src/service.js'
import { connectItem } from '../src/show-controller.js'
import { slideSummary } from '../src/stage-feed.js'
import { captionParts, normalizeStreamSettings } from '../src/lower-third/settings.js'

const saved = normalizeLinks([
  { id: 'a', platform: 'instagram', handle: '@gracechurch' },
  { id: 'b', platform: 'youtube', handle: 'https://www.youtube.com/@grace' },
  { id: 'c', platform: 'website', handle: 'grace.org/' },
  { id: 'd', platform: 'whatsapp', handle: '+234 801 234 5678', label: 'Chat with us' },
  { id: 'e', platform: 'facebook', handle: '   ' }
])

test('turns handles into addresses and tidy on-screen text', () => {
  assert.equal(saved.length, 4, 'links without a handle are not saved')
  assert.deepEqual(saved.map(linkUrl), ['https://www.instagram.com/gracechurch', 'https://www.youtube.com/@grace', 'https://grace.org', 'https://wa.me/2348012345678'])
  assert.deepEqual(saved.map(linkText), ['@gracechurch', 'youtube.com/@grace', 'grace.org', 'Chat with us'])
})

test('keeps links with the branding', () => {
  const branding = normalizeBranding({ name: 'Grace', links: saved })
  assert.equal(branding.links.length, 4)
  assert.deepEqual(normalizeBranding({}).links, [])
})

test('a Connect slide shows the chosen links, or all of them, and follows changes to the saved list', () => {
  const all = connectEntry({ layout: 'featured' })
  assert.equal(resolveConnectLinks(all, saved).length, 4)
  const some = connectEntry({ layout: 'grid', linkIds: ['c', 'a'], featuredId: 'c' })
  const links = resolveConnectLinks(some, saved)
  assert.deepEqual(links.map(link => link.id), ['a', 'c'], 'in the saved order')
  assert.equal(links.find(link => link.featured).id, 'c')
  const renamed = saved.map(link => link.id === 'a' ? { ...link, handle: 'newname' } : link)
  assert.equal(resolveConnectLinks(some, renamed)[0].text, '@newname')
  assert.equal(resolveConnectLinks(some, saved.filter(link => link.id !== 'c'))[0].featured, true, 'a deleted star falls back to the first link')
  assert.equal(normalizeConnect({ layout: 'spiral' }).layout, 'grid')
})

test('Connect slides read sensibly on the stage display and the lower third', () => {
  const item = connectItem(connectEntry({ title: 'Follow us', linkIds: ['a', 'c'] }), saved)
  const slide = item.slides[0]
  assert.equal(slide.kind, 'connect')
  assert.deepEqual(slideSummary(slide, item).lines, ['Instagram: @gracechurch', 'Website: grace.org'])
  assert.deepEqual(captionParts({ mode: 'content', slide }, normalizeStreamSettings()).lines, ['@gracechurch   ·   grace.org'])
})
