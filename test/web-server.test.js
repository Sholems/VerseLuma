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

test('the network projector gets the full slide and its pictures, nothing outside the media folders', async () => {
  const fs = require('node:fs')
  const os = require('node:os')
  const path = require('node:path')
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-projector-'))
  fs.writeFileSync(path.join(folder, 'output.html'), '<!doctype html><main id="output"></main>')
  fs.writeFileSync(path.join(folder, 'sunrise.jpg'), Buffer.from('0123456789'))
  const server = new PresentationServer({ onControl() {}, distPath: folder, resolveMedia: (kind, file) => kind === 'backgrounds' && file === 'sunrise.jpg' ? path.join(folder, file) : null })
  const { port } = await server.start(18440)
  const base = `http://127.0.0.1:${port}`
  try {
    assert.match(await (await fetch(`${base}/projector`)).text(), /id="output"/)
    server.updateProjector({ mode: 'content', background: { kind: 'image', url: 'sw-media://backgrounds/sunrise.jpg' } })
    assert.equal(server.projector.background.url, '/sw-media/backgrounds/sunrise.jpg')
    const events = await fetch(`${base}/events`)
    const reader = events.body.getReader()
    let received = ''
    while (!received.includes('event: projector')) received += new TextDecoder().decode((await reader.read()).value)
    await reader.cancel()
    const picture = await fetch(`${base}/sw-media/backgrounds/sunrise.jpg`)
    assert.equal(picture.headers.get('content-type'), 'image/jpeg')
    assert.equal(await picture.text(), '0123456789')
    const part = await fetch(`${base}/sw-media/backgrounds/sunrise.jpg`, { headers: { Range: 'bytes=2-4' } })
    assert.equal(part.status, 206)
    assert.equal(await part.text(), '234')
    for (const bad of ['/sw-media/backgrounds/..%2Foutput.html', '/sw-media/media/sunrise.jpg', '/sw-media/other/sunrise.jpg']) {
      assert.equal((await fetch(base + bad)).status, 404, bad)
    }
  } finally {
    await server.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }
})

test('serves the active PDF handout from the media store', async () => {
  const fs = require('node:fs')
  const os = require('node:os')
  const path = require('node:path')
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-handout-'))
  const file = '11111111-1111-4111-8111-111111111111.pdf'
  fs.writeFileSync(path.join(folder, file), Buffer.from('%PDF-1.4\n% VerseLuma test\n'))
  const server = new PresentationServer({
    onControl() {},
    resolveMedia: (kind, name) => kind === 'media' && name === file ? path.join(folder, file) : null
  })
  const { port } = await server.start(18450)
  const base = `http://127.0.0.1:${port}`
  try {
    assert.equal((await fetch(`${base}/handout`)).status, 404)
    server.update({ church: 'New Covenant', handoutFile: file, handoutTitle: 'Conference Notes' })
    const response = await fetch(`${base}/handout`)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'application/pdf')
    assert.match(response.headers.get('content-disposition'), /Conference Notes\.pdf/)
    assert.match(await response.text(), /%PDF-1.4/)
    // Names with dashes, accents and curly quotes used to stop the server: headers cannot carry them directly.
    server.update({ church: 'New Covenant', handoutFile: file, handoutTitle: 'Day 1 — “Fé” Notes' })
    const named = await fetch(`${base}/handout`)
    assert.equal(named.status, 200)
    assert.match(named.headers.get('content-disposition'), /filename="Day 1  Fe Notes\.pdf"|filename="Day 1 Fe Notes\.pdf"/)
    assert.match(named.headers.get('content-disposition'), /filename\*=UTF-8''Day%201%20%E2%80%94/)
    assert.match(await named.text(), /%PDF-1.4/)
  } finally {
    await server.stop()
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
