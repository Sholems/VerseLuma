import test from 'node:test'
import assert from 'node:assert/strict'
import { CommandGate, liveSlideForVerse, parseVoiceCommand } from '../src/voice-commands.js'

test('recognises spoken navigation', () => {
  assert.deepEqual(parseVoiceCommand('Next verse.'), { action: 'next' })
  assert.deepEqual(parseVoiceCommand("Let's read on."), { action: 'next' })
  assert.deepEqual(parseVoiceCommand('Keep reading with me'), { action: 'next' })
  assert.deepEqual(parseVoiceCommand('Go back one verse'), { action: 'previous' })
  assert.deepEqual(parseVoiceCommand('the previous verse said'), { action: 'previous' })
})

test('ordinary preaching is not a command', () => {
  for (const text of ['God is good', 'we read in the book of Romans', 'go back to your seats', 'on the next day']) {
    assert.equal(parseVoiceCommand(text), null, text)
  }
})

test('finds the slide of a verse in the live passage', () => {
  const live = {
    kind: 'scripture',
    parsed: { book: 'Romans', chapter: 8 },
    slides: [{ verses: [{ number: 28 }, { number: 29 }] }, { verses: [{ number: 30 }] }]
  }
  assert.equal(liveSlideForVerse(live, { book: 'Romans', chapter: 8, startVerse: 30 }), 1)
  assert.equal(liveSlideForVerse(live, { book: 'Romans', chapter: 8, startVerse: 31 }), -1)
  assert.equal(liveSlideForVerse(live, { book: 'Romans', chapter: 9, startVerse: 28 }), -1)
  assert.equal(liveSlideForVerse({ ...live, kind: 'lyrics' }, { book: 'Romans', chapter: 8, startVerse: 28 }), -1)
})

test('one spoken command acts once', () => {
  const clock = { time: 0 }
  const gate = new CommandGate({ now: () => clock.time })
  assert.equal(gate.allow(), true)
  clock.time = 1000
  assert.equal(gate.allow(), false)
  clock.time = 4000
  assert.equal(gate.allow(), true)
})
