import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { PresentationServer, lanAddress } = require('../electron/web-server.cjs')

test('prefers the private network address', () => {
  assert.equal(lanAddress({
    loopback: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    vpn: [{ family: 'IPv4', address: '25.4.3.2', internal: false }],
    wifi: [{ family: 'IPv6', address: 'fe80::1', internal: false }, { family: 'IPv4', address: '192.168.1.24', internal: false }]
  }), '192.168.1.24')
  assert.equal(lanAddress({}), '127.0.0.1')
})

test('serves the pages, streams the live slide and checks the remote PIN', async () => {
  const actions = []
  const server = new PresentationServer({ onControl: action => actions.push(action) })
  const { port, pin } = await server.start(18420)
  const base = `http://127.0.0.1:${port}`
  try {
    for (const path of ['/', '/remote', '/overlay', '/summary']) {
      const response = await fetch(base + path)
      assert.equal(response.status, 200, path)
      assert.match(await response.text(), /<!doctype html>/)
    }
    assert.equal((await fetch(`${base}/nope`)).status, 404)

    // The live slide reaches pages that are already listening.
    const events = await fetch(`${base}/events`)
    const reader = events.body.getReader()
    const first = new TextDecoder().decode((await reader.read()).value)
    assert.match(first, /event: feed/)
    server.update({ church: 'New Covenant', current: { heading: 'John 3:16 · KJV', verses: [{ number: 16, text: 'For God so loved the world' }] } }, 'Scriptures — today')
    let received = ''
    while (!received.includes('John 3:16')) received += new TextDecoder().decode((await reader.read()).value)
    assert.match(received, /For God so loved the world/)
    await reader.cancel()
    assert.match(await (await fetch(`${base}/summary`)).text(), /Scriptures — today/)

    const control = (body, address) => fetch(`${base}/api/control`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    assert.equal((await control({ pin: 'nope', action: 'next' })).status, 403)
    assert.equal((await control({ pin, action: 'next' })).status, 200)
    assert.equal((await control({ pin, action: 'ping' })).status, 200)
    assert.equal((await control({ pin, action: 'shutdown' })).status, 400)
    assert.deepEqual(actions, ['next'], 'only real actions reach the operator')

    // Five wrong PINs lock the remote out for a minute, even with the right PIN.
    for (let attempt = 0; attempt < 5; attempt++) await control({ pin: '0000', action: 'next' })
    assert.equal((await control({ pin, action: 'next' })).status, 429)
    assert.deepEqual(actions, ['next'])
  } finally {
    await server.stop()
  }
  assert.equal(server.running, false)
})

test('moves to the next port when one is busy', async () => {
  const first = new PresentationServer({ onControl: () => {} })
  const second = new PresentationServer({ onControl: () => {} })
  try {
    const a = await first.start(18440)
    const b = await second.start(18440)
    assert.equal(b.port, a.port + 1)
    assert.notEqual(first.pin, '')
  } finally {
    await first.stop()
    await second.stop()
  }
})
