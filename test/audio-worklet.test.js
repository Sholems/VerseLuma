import assert from 'node:assert/strict'
import test from 'node:test'

test('batches audio render frames before posting them to the renderer', async () => {
  let Processor
  globalThis.AudioWorkletProcessor = class {
    constructor() {
      this.messages = []
      this.port = { postMessage: samples => this.messages.push(samples) }
    }
  }
  globalThis.registerProcessor = (_name, ProcessorClass) => { Processor = ProcessorClass }
  try {
    await import(`../src/audio-capture-worklet.js?test=${Date.now()}`)
    const processor = new Processor()
    const frame = new Float32Array(128).fill(0.25)
    for (let index = 0; index < 31; index++) processor.process([[frame]])
    assert.equal(processor.messages.length, 0)
    processor.process([[frame]])
    assert.equal(processor.messages.length, 1)
    assert.equal(processor.messages[0].length, 4096)
    assert.equal(processor.messages[0][0], 0.25)
  } finally {
    delete globalThis.AudioWorkletProcessor
    delete globalThis.registerProcessor
  }
})
