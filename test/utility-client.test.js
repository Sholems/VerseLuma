import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { UtilityClient } = require('../electron/utility-client.cjs')

class FakeChild extends EventEmitter {
  postMessage(message) { this.sent = message }
  kill() { this.killed = true }
}

test('utility client matches responses and forwards worker errors', async () => {
  const child = new FakeChild()
  const client = new UtilityClient({ fork: () => child, modulePath: 'worker.cjs', timeout: 1000 })
  const success = client.request('scan', { root: 'C:/Library' })
  child.emit('message', { id: child.sent.id, result: ['profile'] })
  assert.deepEqual(await success, ['profile'])

  const failure = client.request('songs')
  child.emit('message', { id: child.sent.id, error: { message: 'Database locked', code: 'LOCKED' } })
  await assert.rejects(failure, error => error.message === 'Database locked' && error.code === 'LOCKED')
  client.stop()
})

test('utility client rejects pending work when the process exits', async () => {
  const child = new FakeChild()
  const client = new UtilityClient({ fork: () => child, modulePath: 'worker.cjs', timeout: 1000 })
  const pending = client.request('scan')
  child.emit('exit', 9)
  await assert.rejects(pending, /stopped unexpectedly \(9\)/)
})

test('a late exit from an old process does not detach its replacement', async () => {
  const children = [new FakeChild(), new FakeChild()]
  const client = new UtilityClient({ fork: () => children.shift(), modulePath: 'worker.cjs', timeout: 1000 })
  client.start()
  const old = client.child
  client.stop()
  client.start()
  const replacement = client.child
  old.emit('exit', 0)
  assert.equal(client.child, replacement)
  client.stop()
})
