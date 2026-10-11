import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

class FakeSocket extends EventEmitter {
  static OPEN = 1
  static instances = []

  constructor(url, options) {
    super()
    this.url = url
    this.options = options
    this.readyState = 0
    this.sent = []
    FakeSocket.instances.push(this)
  }

  open() {
    this.readyState = FakeSocket.OPEN
    this.emit('open')
  }

  send(value) { this.sent.push(value) }
  close(code = 1000) {
    this.readyState = 3
    this.emit('close', code, Buffer.alloc(0))
  }
  terminate() { this.readyState = 3 }
}

test('desktop Deepgram transport authenticates in the main process and streams events', async () => {
  const { DeepgramSpeechService } = require('../electron/deepgram-speech.cjs')
  FakeSocket.instances = []
  const events = []
  const service = new DeepgramSpeechService({ WebSocketClass: FakeSocket, onEvent: event => events.push(event) })
  const connected = service.start({ key: 'dg_secret', url: 'wss://api.deepgram.com/v1/listen?model=nova-3' })
  const socket = FakeSocket.instances[0]

  assert.equal(socket.options.headers.Authorization, 'Token dg_secret')
  socket.open()
  assert.deepEqual(await connected, { connected: true })
  socket.emit('message', Buffer.from('{"type":"Results"}'), false)

  assert.deepEqual(events.slice(0, 2), [
    { type: 'status', status: 'connected' },
    { type: 'message', data: '{"type":"Results"}' }
  ])
  service.stop()
})

test('desktop Deepgram transport reports one useful close failure', async () => {
  const { DeepgramSpeechService } = require('../electron/deepgram-speech.cjs')
  FakeSocket.instances = []
  const events = []
  const service = new DeepgramSpeechService({ WebSocketClass: FakeSocket, onEvent: event => events.push(event) })
  const connected = service.start({ key: 'dg_secret', url: 'wss://api.deepgram.com/v1/listen?model=nova-3' })
  const socket = FakeSocket.instances[0]
  socket.open()
  await connected
  socket.emit('error', new Error('socket reset'))
  socket.emit('close', 1011, Buffer.from('internal error'))

  assert.equal(events.filter(event => event.type === 'error').length, 1)
  assert.match(events.find(event => event.type === 'error').message, /socket reset/)
})

test('desktop Deepgram transport rejects untrusted streaming addresses', async () => {
  const { DeepgramSpeechService } = require('../electron/deepgram-speech.cjs')
  const service = new DeepgramSpeechService({ WebSocketClass: FakeSocket })
  await assert.rejects(
    service.start({ key: 'dg_secret', url: 'wss://example.com/v1/listen' }),
    /Unexpected Deepgram address/
  )
})
