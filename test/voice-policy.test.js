import test from 'node:test'
import assert from 'node:assert/strict'
import { decideVoiceAction } from '../src/voice-policy.js'

const high = { level: 'high', score: 91 }
const medium = { level: 'medium', score: 68 }

test('holds fast recognition in combined mode until accurate confirmation arrives', () => {
  const decision = decideVoiceAction({ confidence: high, autoMode: 'automatic', requiresConfirmation: true })

  assert.deepEqual(decision, {
    action: 'preview',
    held: true,
    why: 'Fast recognition put this on Preview. Waiting for accurate confirmation before sending it live.'
  })
})

test('explains why quoted Bible text waits for confirmation', () => {
  const decision = decideVoiceAction({ confidence: high, autoMode: 'automatic', requiresConfirmation: true, confirmationReason: 'quote' })

  assert.deepEqual(decision, {
    action: 'preview',
    held: true,
    why: 'Matched quoted Bible text, so it is on Preview for you to confirm before going live.'
  })
})

test('lets an accurate high-confidence detection follow the live mode', () => {
  assert.equal(decideVoiceAction({ confidence: high, autoMode: 'automatic' }).action, 'live')
  assert.equal(decideVoiceAction({ confidence: high, autoMode: 'smart' }).action, 'countdown')
})

test('keeps weaker detections on preview', () => {
  const decision = decideVoiceAction({ confidence: medium, autoMode: 'automatic' })

  assert.equal(decision.action, 'preview')
  assert.equal(decision.held, true)
})

test('smart mode: very sure detections go live after 1 second, sure ones after 3', async () => {
  const { decideVoiceAction } = await import('../src/voice-policy.js')
  assert.equal(decideVoiceAction({ confidence: { level: 'high', score: 97 }, autoMode: 'smart' }).seconds, 1)
  assert.equal(decideVoiceAction({ confidence: { level: 'high', score: 88 }, autoMode: 'smart' }).seconds, 3)
  assert.equal(decideVoiceAction({ confidence: { level: 'high', score: 97 }, autoMode: 'countdown' }).seconds, undefined)
})
