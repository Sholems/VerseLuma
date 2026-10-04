import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILT_IN_BACKGROUNDS, normalizeStyle } from '../src/look.js'
import { normalizeStreamSettings } from '../src/lower-third/settings.js'

test('moving backgrounds and picture motion', () => {
  const moving = BUILT_IN_BACKGROUNDS.filter(background => background.motion)
  assert.deepEqual(moving.map(background => background.motion), ['particles', 'bokeh', 'rays', 'clouds', 'waves', 'shimmer',
    'cross', 'dove', 'stars', 'water', 'flame', 'ribbons', 'vortex', 'glass', 'sunrise', 'rain', 'tunnel', 'paper'])
  assert.equal(new Set(moving.map(background => background.id)).size, moving.length)
  assert.ok(moving.every(background => /^#[0-9a-f]{6}$/.test(background.glow)))
  assert.equal(normalizeStyle({}).pictureMotion, false)
  assert.equal(normalizeStyle({ pictureMotion: true }).pictureMotion, true)
})

test('the lower third can match the projector look', () => {
  assert.equal(normalizeStreamSettings({}).matchLook, false)
  assert.equal(normalizeStreamSettings({ matchLook: true }).matchLook, true)
})
