import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAudioConstraints,
  chooseAudioInput,
  formatAudioInputs,
  getAudioErrorMessage
} from '../src/audio-input.js'

test('formats audio inputs and supplies useful fallback labels', () => {
  const devices = formatAudioInputs([
    { kind: 'videoinput', deviceId: 'camera', label: 'Camera' },
    { kind: 'audioinput', deviceId: 'default', label: 'Default - USB Audio CODEC' },
    { kind: 'audioinput', deviceId: 'mixer', label: '' }
  ])

  assert.deepEqual(devices, [
    { deviceId: 'default', label: 'Default - USB Audio CODEC' },
    { deviceId: 'mixer', label: 'Audio input 2' }
  ])
})

test('uses the saved input when it is still connected', () => {
  const devices = [
    { deviceId: 'default', label: 'Default' },
    { deviceId: 'mixer', label: 'USB mixer' }
  ]

  assert.equal(chooseAudioInput(devices, 'mixer'), 'mixer')
})

test('falls back to the system default when the saved input is gone', () => {
  const devices = [
    { deviceId: 'default', label: 'Default' },
    { deviceId: 'laptop', label: 'Laptop microphone' }
  ]

  assert.equal(chooseAudioInput(devices, 'missing'), 'default')
  assert.equal(chooseAudioInput([], 'missing'), '')
})

test('builds exact low-processing constraints for a selected mixer input', () => {
  assert.deepEqual(buildAudioConstraints('mixer'), {
    audio: {
      deviceId: { exact: 'mixer' },
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    },
    video: false
  })
})

test('leaves device selection open for the system default', () => {
  assert.deepEqual(buildAudioConstraints('default'), {
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    },
    video: false
  })
})

test('converts common microphone failures into operator-friendly messages', () => {
  assert.equal(getAudioErrorMessage({ name: 'NotAllowedError' }), 'Microphone access was blocked. Allow microphone access in Windows, then try again.')
  assert.equal(getAudioErrorMessage({ name: 'NotFoundError' }), 'The selected audio input is no longer connected.')
  assert.equal(getAudioErrorMessage({ name: 'NotReadableError' }), 'The audio input is busy in another application or could not be opened.')
})
