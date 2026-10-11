import { resampleAudio } from './offline-recognition.js'

export const DEEPGRAM_API_KEY_STORAGE_KEY = 'spoken-word-deepgram-key'
export const DEEPGRAM_MODEL_STORAGE_KEY = 'spoken-word-deepgram-model'
export const DEEPGRAM_ACCENT_STORAGE_KEY = 'spoken-word-deepgram-accent'
export const DEFAULT_DEEPGRAM_MODEL = 'nova-3'
export const DEFAULT_DEEPGRAM_ACCENT = 'african'

export const DEEPGRAM_MODELS = [
  { value: 'nova-3', label: 'Nova 3 - best accuracy' },
  { value: 'nova-2', label: 'Nova 2 - stable' }
]

// Deepgram has no Nigerian-English locale. Its broad `en` model is the correct
// all-accent hint; regional choices remain available for churches elsewhere.
export const DEEPGRAM_ACCENT_PROFILES = [
  { value: 'african', label: 'African / Global English (recommended)', language: 'en' },
  { value: 'british', label: 'British English', language: 'en-GB' },
  { value: 'american', label: 'American English', language: 'en-US' },
  { value: 'indian', label: 'Indian English', language: 'en-IN' }
]

export function normalizeDeepgramModel(value) {
  return DEEPGRAM_MODELS.some(model => model.value === value) ? value : DEFAULT_DEEPGRAM_MODEL
}

export function normalizeDeepgramAccent(value) {
  return DEEPGRAM_ACCENT_PROFILES.some(profile => profile.value === value) ? value : DEFAULT_DEEPGRAM_ACCENT
}

export function deepgramLanguageForAccent(value) {
  const accent = normalizeDeepgramAccent(value)
  return DEEPGRAM_ACCENT_PROFILES.find(profile => profile.value === accent).language
}

// Sent at 16 kHz: a third of the data of 48 kHz, so a slow church connection keeps up, with the same accuracy for speech.
export const DEEPGRAM_SAMPLE_RATE = 16_000
// Bible book names as Nova-3 keyterms, so "Philippians" or "Habakkuk" is heard right the first time.
export const DEEPGRAM_KEYTERMS = ['Genesis', 'Exodus', 'Leviticus', 'Deuteronomy', 'Joshua', 'Judges', 'Samuel', 'Chronicles', 'Nehemiah',
  'Esther', 'Psalm', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel',
  'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew',
  'Mark', 'Luke', 'John', 'Acts', 'Romans', 'Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', 'Thessalonians',
  'Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', 'Peter', 'Jude', 'Revelation', 'chapter', 'verse']

export function createDeepgramUrl({ model = DEFAULT_DEEPGRAM_MODEL, accent = DEFAULT_DEEPGRAM_ACCENT, sampleRate = DEEPGRAM_SAMPLE_RATE, keyterms = true } = {}) {
  const params = new URLSearchParams({
    model: normalizeDeepgramModel(model),
    language: deepgramLanguageForAccent(accent),
    encoding: 'linear16',
    sample_rate: String(Math.round(sampleRate || 48_000)),
    channels: '1',
    interim_results: 'true',
    smart_format: 'true',
    numerals: 'true',
    // The local interim settler covers server finalization latency. UtteranceEnd is not
    // requested because VerseLuma consumes Results and Deepgram rejects unsupported low values.
    endpointing: '300'
  })
  // Nova-3 takes keyterms; Nova-2 the older "keywords".
  if (keyterms) for (const term of DEEPGRAM_KEYTERMS) params.append(normalizeDeepgramModel(model) === 'nova-3' ? 'keyterm' : 'keywords', term)
  return `wss://api.deepgram.com/v1/listen?${params}`
}

// The same request over plain HTTPS. A refused WebSocket only says "failed"; this returns Deepgram's own reason
// (a wrong key, no credit, an option the account does not allow), used by Test key and when the stream fails.
export function createDeepgramCheckUrl(options = {}) {
  const url = new URL(createDeepgramUrl(options).replace('wss://', 'https://'))
  for (const name of ['encoding', 'sample_rate', 'channels', 'interim_results', 'endpointing']) url.searchParams.delete(name)
  return url.toString()
}

export function encodeLinear16(samples) {
  const bytes = new Uint8Array(samples.length * 2)
  const view = new DataView(bytes.buffer)
  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, Number(samples[index]) || 0))
    view.setInt16(index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
  }
  return bytes
}

export function parseDeepgramMessage(data) {
  const payload = typeof data === 'string' ? JSON.parse(data) : data
  if (payload?.type === 'Error') {
    throw new Error(String(payload.description || payload.message || payload.code || 'Deepgram returned a streaming error.'))
  }
  const alternative = payload?.channel?.alternatives?.[0]
  const transcript = String(alternative?.transcript || '').replace(/\s+/g, ' ').trim()
  if (!transcript) return null
  return {
    transcript,
    final: Boolean(payload.is_final || payload.speech_final),
    words: Array.isArray(alternative.words)
      ? alternative.words.map(item => ({ word: String(item.word || ''), conf: Number(item.confidence) })).filter(item => item.word && Number.isFinite(item.conf))
      : null
  }
}

// Deepgram can show a correct terminal interim reference before its server-side endpoint event arrives.
// This short local quiet window lets VerseLuma act on that text without waiting several more seconds.
export class DeepgramInterimSettler {
  constructor({
    delayMs = 320,
    onSettled = () => {},
    // Wrapped: browsers throw "Illegal invocation" if setTimeout is called as a method of another object.
    setTimer = (callback, ms) => globalThis.setTimeout(callback, ms),
    clearTimer = timer => globalThis.clearTimeout(timer)
  } = {}) {
    this.delayMs = delayMs
    this.onSettled = onSettled
    this.setTimer = setTimer
    this.clearTimer = clearTimer
    this.timer = null
    this.version = 0
  }

  push(text, words = null) {
    this.clear()
    const transcript = String(text || '').trim()
    if (!transcript) return
    const version = this.version
    this.timer = this.setTimer(() => {
      if (version !== this.version) return
      this.timer = null
      this.onSettled(transcript, words)
    }, this.delayMs)
  }

  clear() {
    this.version += 1
    if (this.timer !== null) this.clearTimer(this.timer)
    this.timer = null
  }
}

export class DeepgramRecognitionController {
  constructor({
    apiKey,
    model = DEFAULT_DEEPGRAM_MODEL,
    accent = DEFAULT_DEEPGRAM_ACCENT,
    keyterms = true,
    WebSocketClass = globalThis.WebSocket,
    onTranscript = () => {},
    onPartial = () => {},
    onStatus = () => {},
    onError = () => {}
  } = {}) {
    this.apiKey = String(apiKey || '').trim()
    this.model = normalizeDeepgramModel(model)
    this.accent = normalizeDeepgramAccent(accent)
    this.keyterms = keyterms
    this.WebSocketClass = WebSocketClass
    this.onTranscript = onTranscript
    this.onPartial = onPartial
    this.onStatus = onStatus
    this.onError = onError
    this.socket = null
    this.stopped = false
    this.queue = []
    this.sampleRate = 48_000
  }

  start() {
    if (!this.apiKey) throw new Error('Add a Deepgram API key before using Enhanced Voice.')
    if (!this.WebSocketClass) throw new Error('Enhanced Voice needs WebSocket support.')
    if (this.socket) return
    this.sampleRate = DEEPGRAM_SAMPLE_RATE
    this.lastSent = Date.now()
    // Deepgram closes a quiet connection after about 10 seconds; a keep-alive stops a long silence ending it.
    clearInterval(this.keepAlive)
    this.keepAlive = setInterval(() => {
      if (this.socket?.readyState === 1 && Date.now() - this.lastSent > 5000) this.socket.send(JSON.stringify({ type: 'KeepAlive' }))
    }, 4000)
    // The timer alone must not keep a process (or a test) running.
    this.keepAlive.unref?.()
    this.stopped = false
    const socket = new this.WebSocketClass(createDeepgramUrl({ model: this.model, accent: this.accent, sampleRate: this.sampleRate, keyterms: this.keyterms }), ['token', this.apiKey])
    socket.binaryType = 'arraybuffer'
    this.socket = socket
    socket.onopen = () => {
      this.onStatus('connected')
      const pending = this.queue.splice(0)
      for (const chunk of pending) socket.send(chunk)
    }
    socket.onmessage = event => {
      try {
        const message = parseDeepgramMessage(event.data)
        if (!message) return
        if (message.final) this.onTranscript(message.transcript, message.words)
        else this.onPartial(message.transcript, message.words)
      } catch (error) {
        this.onError(error)
      }
    }
    socket.onerror = () => this.onError(new Error('Deepgram connection failed. Check the API key and internet connection.'))
    socket.onclose = event => {
      if (!this.stopped && event?.code && event.code !== 1000) this.onError(new Error(`Deepgram connection closed (${event.code}).`))
      this.onStatus('closed')
    }
  }

  append(samples, sampleRate) {
    if (this.stopped) return
    if (!this.socket) this.start(sampleRate)
    const chunk = encodeLinear16(sampleRate && sampleRate !== DEEPGRAM_SAMPLE_RATE ? resampleAudio(samples, sampleRate, DEEPGRAM_SAMPLE_RATE) : samples)
    this.lastSent = Date.now()
    if (this.socket.readyState === 1) this.socket.send(chunk)
    else if (this.queue.length < 30) this.queue.push(chunk)
  }

  stop() {
    clearInterval(this.keepAlive)
    this.stopped = true
    this.queue = []
    if (this.socket && this.socket.readyState < 2) this.socket.close(1000, 'VerseLuma stopped listening')
    this.socket = null
  }
}
