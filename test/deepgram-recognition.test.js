import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEEPGRAM_ACCENT_PROFILES,
  DeepgramInterimSettler,
  DeepgramRecognitionController,
  createDeepgramUrl,
  encodeLinear16,
  normalizeDeepgramAccent,
  parseDeepgramMessage
} from '../src/deepgram-recognition.js'

class FakeWebSocket {
  static instances = []
  static OPEN = 1

  constructor(url, protocols) {
    this.url = url
    this.protocols = protocols
    this.readyState = 0
    this.sent = []
    FakeWebSocket.instances.push(this)
  }

  open() {
    this.readyState = 1
    this.onopen?.()
  }

  send(value) {
    this.sent.push(value)
  }

  message(value) {
    this.onmessage?.({ data: value })
  }

  close(code = 1000) {
    this.readyState = 3
    this.onclose?.({ code })
  }
}

test('builds a Deepgram live transcription URL for linear PCM', () => {
  const url = createDeepgramUrl({ model: 'nova-3', sampleRate: 48_000 })

  assert.match(url, /^wss:\/\/api\.deepgram\.com\/v1\/listen\?/)
  assert.match(url, /model=nova-3/)
  assert.match(url, /encoding=linear16/)
  assert.match(url, /sample_rate=48000/)
  assert.match(url, /interim_results=true/)
  assert.equal(new URL(url).searchParams.get('language'), 'en')
})

test('uses broad English for African accents and keeps explicit regional choices', () => {
  assert.equal(normalizeDeepgramAccent('african'), 'african')
  assert.equal(normalizeDeepgramAccent('unknown'), 'african')
  assert.equal(DEEPGRAM_ACCENT_PROFILES.find(profile => profile.value === 'african').language, 'en')
  assert.equal(new URL(createDeepgramUrl({ accent: 'british' })).searchParams.get('language'), 'en-GB')
  assert.equal(new URL(createDeepgramUrl({ accent: 'american' })).searchParams.get('language'), 'en-US')
})

test('encodes float audio as little-endian signed 16-bit PCM', () => {
  const encoded = encodeLinear16(new Float32Array([-1, 0, 1]))
  const view = new DataView(encoded.buffer)

  assert.equal(view.getInt16(0, true), -32768)
  assert.equal(view.getInt16(2, true), 0)
  assert.equal(view.getInt16(4, true), 32767)
})

test('parses Deepgram final transcripts and word confidence', () => {
  const parsed = parseDeepgramMessage(JSON.stringify({
    is_final: true,
    channel: {
      alternatives: [{
        transcript: 'John chapter three verse sixteen',
        words: [{ word: 'John', confidence: 0.98 }]
      }]
    }
  }))

  assert.equal(parsed.transcript, 'John chapter three verse sixteen')
  assert.equal(parsed.final, true)
  assert.deepEqual(parsed.words, [{ word: 'John', conf: 0.98 }])
})

test('surfaces Deepgram streaming error payloads instead of silently ignoring them', () => {
  assert.throws(
    () => parseDeepgramMessage(JSON.stringify({ type: 'Error', code: 'INVALID_QUERY', description: 'Unsupported option' })),
    /Unsupported option/
  )
})

test('streams queued audio and emits partial and final transcripts', () => {
  FakeWebSocket.instances = []
  const events = []
  const controller = new DeepgramRecognitionController({
    apiKey: 'dg_test',
    model: 'nova-3',
    WebSocketClass: FakeWebSocket,
    onPartial: text => events.push(`partial:${text}`),
    onTranscript: text => events.push(`final:${text}`)
  })

  controller.append(new Float32Array([0.1, -0.1]), 48_000)
  const socket = FakeWebSocket.instances[0]
  assert.deepEqual(socket.protocols, ['token', 'dg_test'])
  assert.equal(socket.sent.length, 0)
  socket.open()
  assert.equal(socket.sent.length, 1)
  socket.message(JSON.stringify({ is_final: false, channel: { alternatives: [{ transcript: 'John three' }] } }))
  socket.message(JSON.stringify({ is_final: true, channel: { alternatives: [{ transcript: 'John 3:16' }] } }))

  assert.deepEqual(events, ['partial:John three', 'final:John 3:16'])
})

test('lower latency: 16 kHz audio, short endpointing and Bible keyterms', async () => {
  const { createDeepgramUrl, DEEPGRAM_SAMPLE_RATE } = await import('../src/deepgram-recognition.js')
  const nova3 = new URL(createDeepgramUrl({ model: 'nova-3' }))
  assert.equal(nova3.searchParams.get('sample_rate'), String(DEEPGRAM_SAMPLE_RATE))
  assert.equal(nova3.searchParams.get('endpointing'), '300')
  assert.equal(nova3.searchParams.has('utterance_end_ms'), false)
  assert.ok(nova3.searchParams.getAll('keyterm').includes('Philippians'))
  assert.ok(new URL(createDeepgramUrl({ model: 'nova-2' })).searchParams.getAll('keywords').includes('Habakkuk'))
})

test('settles a terminal interim reference locally without waiting for Deepgram finalization', () => {
  let scheduled = null
  let scheduledAfter = null
  const settled = []
  const controller = new DeepgramInterimSettler({
    delayMs: 320,
    setTimer: (callback, delay) => {
      scheduled = callback
      scheduledAfter = delay
      return 1
    },
    clearTimer: () => {},
    onSettled: (text, words) => settled.push({ text, words })
  })
  const words = [{ word: 'John', conf: 0.97 }]

  controller.push('John 3:16', words)
  assert.equal(scheduledAfter, 320)
  assert.deepEqual(settled, [])
  scheduled()
  assert.deepEqual(settled, [{ text: 'John 3:16', words }])
})

test('new interim speech replaces the pending local settlement', () => {
  const scheduled = []
  const cancelled = []
  const settled = []
  const controller = new DeepgramInterimSettler({
    setTimer: callback => {
      scheduled.push(callback)
      return scheduled.length
    },
    clearTimer: id => cancelled.push(id),
    onSettled: text => settled.push(text)
  })

  controller.push('John 3', null)
  controller.push('John 3:16', null)
  scheduled[0]()
  scheduled[1]()

  assert.deepEqual(cancelled, [1])
  assert.deepEqual(settled, ['John 3:16'])
})

test('the key check asks the same question over HTTPS, with or without keyterms', async () => {
  const { createDeepgramCheckUrl, createDeepgramUrl } = await import('../src/deepgram-recognition.js')
  const check = new URL(createDeepgramCheckUrl({ model: 'nova-3' }))
  assert.equal(check.origin + check.pathname, 'https://api.deepgram.com/v1/listen')
  assert.equal(check.searchParams.get('model'), 'nova-3')
  assert.equal(check.searchParams.get('encoding'), null)
  assert.ok(check.searchParams.getAll('keyterm').length > 10)
  assert.equal(new URL(createDeepgramUrl({ keyterms: false }).replace('wss:', 'https:')).searchParams.getAll('keyterm').length, 0)
})

test('the app log has a warn level (a missing one crashed the main process)', async () => {
  const { createRequire } = await import('node:module')
  const { AppLogger } = createRequire(import.meta.url)('../electron/app-logger.cjs')
  assert.equal(typeof AppLogger.prototype.warn, 'function')
})

test('interim settling works with browser-strict timers (the "Illegal invocation" bug)', async () => {
  const { DeepgramInterimSettler } = await import('../src/deepgram-recognition.js')
  const original = globalThis.setTimeout
  const originalClear = globalThis.clearTimeout
  // Like Chromium: calling the timer as a method of another object throws.
  globalThis.setTimeout = function (callback, ms) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation')
    return original(callback, ms)
  }
  globalThis.clearTimeout = function (timer) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation')
    return originalClear(timer)
  }
  try {
    const settled = await new Promise((resolve, reject) => {
      try {
        const settler = new DeepgramInterimSettler({ delayMs: 10, onSettled: text => resolve(text) })
        settler.push('Romans 8 28')
        settler.push('Romans 8:28')
      } catch (error) { reject(error) }
    })
    assert.equal(settled, 'Romans 8:28')
  } finally {
    globalThis.setTimeout = original
    globalThis.clearTimeout = originalClear
  }
})
