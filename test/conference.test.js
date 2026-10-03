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
  assert.deepEqual(normalizeConferenceSettings(null), { enabled: false, name: '', handout: null })
})
