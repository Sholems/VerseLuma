export const DEEPGRAM_API_KEY_STORAGE_KEY = 'spoken-word-deepgram-key'
export const DEEPGRAM_MODEL_STORAGE_KEY = 'spoken-word-deepgram-model'
export const DEFAULT_DEEPGRAM_MODEL = 'nova-3'

export const DEEPGRAM_MODELS = [
  { value: 'nova-3', label: 'Nova 3 - best accuracy' },
  { value: 'nova-2', label: 'Nova 2 - stable' }
]

export function normalizeDeepgramModel(value) {
  return DEEPGRAM_MODELS.some(model => model.value === value) ? value : DEFAULT_DEEPGRAM_MODEL
}

export function createDeepgramUrl({ model = DEFAULT_DEEPGRAM_MODEL, sampleRate = 48_000 } = {}) {
  const params = new URLSearchParams({
    model: normalizeDeepgramModel(model),
    language: 'en-US',
    encoding: 'linear16',
    sample_rate: String(Math.round(sampleRate || 48_000)),
    channels: '1',
    interim_results: 'true',
    smart_format: 'true',
    numerals: 'true',
    endpointing: '700'
  })
  return `wss://api.deepgram.com/v1/listen?${params}`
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

export class DeepgramRecognitionController {
  constructor({
    apiKey,
    model = DEFAULT_DEEPGRAM_MODEL,
    WebSocketClass = globalThis.WebSocket,
    onTranscript = () => {},
    onPartial = () => {},
    onStatus = () => {},
    onError = () => {}
  } = {}) {
    this.apiKey = String(apiKey || '').trim()
    this.model = normalizeDeepgramModel(model)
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

  start(sampleRate = 48_000) {
    if (!this.apiKey) throw new Error('Add a Deepgram API key before using Enhanced Voice.')
    if (!this.WebSocketClass) throw new Error('Enhanced Voice needs WebSocket support.')
    if (this.socket) return
    this.sampleRate = sampleRate || 48_000
    this.stopped = false
    const socket = new this.WebSocketClass(createDeepgramUrl({ model: this.model, sampleRate: this.sampleRate }), ['token', this.apiKey])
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
        else this.onPartial(message.transcript)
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
    const chunk = encodeLinear16(samples)
    if (this.socket.readyState === 1) this.socket.send(chunk)
    else if (this.queue.length < 30) this.queue.push(chunk)
  }

  stop() {
    this.stopped = true
    this.queue = []
    if (this.socket && this.socket.readyState < 2) this.socket.close(1000, 'VerseLuma stopped listening')
    this.socket = null
  }
}
