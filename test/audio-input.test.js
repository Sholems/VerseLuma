import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AudioInputMonitor,
  buildAudioConstraints,
  chooseAudioInput,
  formatAudioInputs,
  getAudioErrorMessage
} from '../src/audio-input.js'

test('streams microphone samples through an AudioWorklet and cleans it up', async () => {
  const track = {
    label: 'USB mixer',
    addEventListener: () => {},
    getSettings: () => ({ deviceId: 'mixer' }),
    stop: () => {}
  }
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  const modules = []
  let workletNode
  class WorkletNode {
    constructor(_context, name) {
      this.name = name
      this.port = { onmessage: null }
      workletNode = this
    }
    connect() {}
    disconnect() {}
  }
  class AudioContext {
    constructor() {
      this.sampleRate = 48_000
      this.state = 'running'
      this.destination = {}
      this.audioWorklet = { addModule: async url => modules.push(String(url)) }
    }
    async resume() {}
    createMediaStreamSource() { return { connect: () => {}, disconnect: () => {} } }
    createGain() { return { gain: { value: 1 }, connect: () => {}, disconnect: () => {} } }
    async close() { this.state = 'closed' }
  }
  const samples = []
  const monitor = new AudioInputMonitor({
    mediaDevices: { getUserMedia: async () => stream, enumerateDevices: async () => [] },
    AudioContextClass: AudioContext,
    AudioWorkletNodeClass: WorkletNode,
    storage: { setItem: () => {}, getItem: () => '' }
  })

  await monitor.connect('mixer', { onSamples: (chunk, rate) => samples.push([chunk, rate]) })
  workletNode.port.onmessage({ data: new Float32Array([0.25, -0.25]) })

  assert.equal(workletNode.name, 'spoken-word-audio-capture')
  assert.match(modules[0], /audio-capture-worklet\.js$/)
  assert.deepEqual([...samples[0][0]], [0.25, -0.25])
  assert.equal(samples[0][1], 48_000)

  await monitor.stop()
  assert.equal(workletNode.port.onmessage, null)
})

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
