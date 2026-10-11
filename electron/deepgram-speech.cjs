const WebSocket = require('ws')

const CONNECT_TIMEOUT_MS = 12_000
const MAX_AUDIO_CHUNK_BYTES = 512 * 1024

function deepgramUrl(value) {
  const target = new URL(String(value || ''))
  // Automated tests only: a local stand-in for Deepgram (never set in a release).
  const testHost = process.env.VERSELUMA_DEEPGRAM_TEST_HOST
  if (testHost && /^127\.0\.0\.1:\d+$/.test(testHost) && target.hostname === 'api.deepgram.com') return `ws://${testHost}${target.pathname}${target.search}`
  if (target.protocol !== 'wss:' || target.hostname !== 'api.deepgram.com' || target.pathname !== '/v1/listen') {
    throw new Error('Unexpected Deepgram address.')
  }
  return target.toString()
}

function audioBuffer(value) {
  if (Buffer.isBuffer(value)) return value
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  if (value instanceof ArrayBuffer) return Buffer.from(value)
  throw new TypeError('Deepgram audio must be an ArrayBuffer or typed array.')
}

class DeepgramSpeechService {
  constructor({
    WebSocketClass = WebSocket,
    onEvent = () => {},
    connectTimeoutMs = CONNECT_TIMEOUT_MS
  } = {}) {
    this.WebSocketClass = WebSocketClass
    this.onEvent = onEvent
    this.connectTimeoutMs = connectTimeoutMs
    this.socket = null
    this.keepAlive = null
    this.connectTimer = null
    this.stopped = true
    this.failureReported = false
    this.generation = 0
  }

  emit(event) {
    this.onEvent(event)
  }

  start({ key = '', url = '' } = {}) {
    this.stop()
    const generation = this.generation
    const apiKey = String(key || '').trim()
    if (!apiKey) return Promise.reject(new Error('Add a Deepgram API key before using Enhanced Voice.'))

    let target
    try { target = deepgramUrl(url) } catch (error) { return Promise.reject(error) }
    this.stopped = false
    this.failureReported = false

    return new Promise((resolve, reject) => {
      let connected = false
      let settled = false
      const socket = new this.WebSocketClass(target, {
        headers: { Authorization: `Token ${apiKey}` },
        handshakeTimeout: this.connectTimeoutMs,
        perMessageDeflate: false
      })
      this.socket = socket

      const fail = error => {
        if (generation !== this.generation || this.stopped || this.failureReported) return
        this.failureReported = true
        const message = String(error?.message || error || 'Deepgram connection failed.').slice(0, 500)
        if (!settled) {
          settled = true
          reject(new Error(message))
        } else this.emit({ type: 'error', message })
      }

      this.connectTimer = setTimeout(() => {
        fail(new Error('Deepgram did not connect within 12 seconds.'))
        socket.terminate?.()
      }, this.connectTimeoutMs)
      this.connectTimer.unref?.()

      socket.on('open', () => {
        if (generation !== this.generation || this.stopped) return
        connected = true
        settled = true
        clearTimeout(this.connectTimer)
        this.connectTimer = null
        this.emit({ type: 'status', status: 'connected' })
        this.keepAlive = setInterval(() => {
          if (socket.readyState === this.WebSocketClass.OPEN) socket.send(JSON.stringify({ type: 'KeepAlive' }))
        }, 5000)
        this.keepAlive.unref?.()
        resolve({ connected: true })
      })
      socket.on('message', data => {
        if (generation === this.generation && !this.stopped) this.emit({ type: 'message', data: data.toString('utf8') })
      })
      socket.on('error', error => fail(new Error(`Deepgram stream failed: ${error.message}`)))
      socket.on('unexpected-response', (_request, response) => {
        fail(new Error(`Deepgram rejected the stream (HTTP ${response?.statusCode || 'unknown'}).`))
      })
      socket.on('close', (code, reasonBuffer) => {
        clearTimeout(this.connectTimer)
        clearInterval(this.keepAlive)
        this.connectTimer = null
        this.keepAlive = null
        if (this.socket === socket) this.socket = null
        if (generation !== this.generation) return
        if (!this.stopped && code !== 1000) {
          const reason = Buffer.from(reasonBuffer || '').toString('utf8').trim()
          fail(new Error(`Deepgram connection closed (${code})${reason ? `: ${reason}` : ''}.`))
        }
        if (connected && !this.stopped) this.emit({ type: 'status', status: 'closed' })
      })
    })
  }

  append(value) {
    const chunk = audioBuffer(value)
    if (!chunk.length || chunk.length > MAX_AUDIO_CHUNK_BYTES) return false
    if (!this.socket || this.socket.readyState !== this.WebSocketClass.OPEN) return false
    this.socket.send(chunk, { binary: true })
    return true
  }

  stop() {
    this.generation += 1
    this.stopped = true
    clearTimeout(this.connectTimer)
    clearInterval(this.keepAlive)
    this.connectTimer = null
    this.keepAlive = null
    const socket = this.socket
    this.socket = null
    if (socket && socket.readyState < 2) socket.close(1000, 'VerseLuma stopped listening')
  }
}

module.exports = { DeepgramSpeechService, audioBuffer, deepgramUrl }
