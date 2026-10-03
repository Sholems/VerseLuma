import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeConferenceSettings } from '../src/controllers/conference.js'

test('normalizes conference settings and handout details', () => {
  const settings = normalizeConferenceSettings({
    enabled: true,
    name: ` ${'Conference '.repeat(12)} `,
    handout: { title: '', file: 'handout.pdf' }
  })

  assert.equal(settings.enabled, true)
  assert.equal(settings.name.length, 80)
  assert.deepEqual(settings.handout, { title: 'Conference handout', file: 'handout.pdf' })
})

test('drops invalid handout state', () => {
  assert.deepEqual(normalizeConferenceSettings({ handout: { title: 'Missing file' } }).handout, null)
  assert.deepEqual(normalizeConferenceSettings(null), { enabled: false, required: ['projector'], name: '', handout: null })
})

test('only the outputs a church marks as needed count for the health light', () => {
  assert.deepEqual(normalizeConferenceSettings({ required: ['voice', 'stream', 'nonsense'] }).required, ['voice', 'stream'])
  assert.deepEqual(normalizeConferenceSettings({ required: [] }).required, [])
})
