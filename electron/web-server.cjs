// A small web server on the church network for phones and streaming software. It is off until the operator
// turns it on. Pages: / (follow along), /remote (PIN-protected remote), /overlay (livestream caption),
// /summary (today's scriptures). /events streams the live slide to every open page.
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const os = require('node:os')
const { followPage, overlayPage, remotePage, summaryPage } = require('./web-pages.cjs')

// The built livestream page and its scripts, served for the transparent Browser-source overlay.
const ASSET_TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const LOGO_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.bmp': 'image/bmp' }
const REMOTE_ACTIONS = new Set(['ping', 'next', 'previous', 'black', 'clear', 'logo', 'go-live', 'next-item', 'previous-item',
  // Lower thirds, for Stream Deck (Bitfocus Companion) and other controllers: show or hide the caption, take what is
  // in Preview, take the next graphic, hide the graphic, take or clear the caption.
  'lower-third', 'lt-take', 'lt-next', 'lt-clear', 'lt-take-caption', 'lt-clear-caption'])
// Cue graphic number N of the rundown to Preview: lt-cue-1, lt-cue-2 and so on.
const isRemoteAction = action => REMOTE_ACTIONS.has(action) || /^lt-cue-([1-9]\d{0,2})$/.test(action)
const MAX_ATTEMPTS = 5
const LOCK_MS = 60_000

// The computer's address on the local network (Wi-Fi or cable), preferring private ranges.
function lanAddress(interfaces = os.networkInterfaces()) {
  const candidates = Object.values(interfaces).flat().filter(entry => entry && entry.family === 'IPv4' && !entry.internal)
  const isPrivate = address => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)
  return (candidates.find(entry => isPrivate(entry.address)) || candidates[0])?.address || '127.0.0.1'
}

function randomPin() {
  return String(Math.floor(1000 + Math.random() * 9000))
}

class PresentationServer {
  // distPath: the app's built pages, so /overlay can use the same lower-third designs as the livestream window.
  // pinStore: { read(), write(pin) } keeps the PIN the same between sessions, so Stream Deck buttons keep working.
  constructor({ onControl, resolveLogo = () => null, distPath = null, pinStore = null }) {
    this.pinStore = pinStore
    this.onControl = onControl
    this.resolveLogo = resolveLogo
    this.distPath = distPath
    this.logoPath = null
    this.server = null
    this.clients = new Set()
    this.feed = {}
    this.summary = ''
    this.pin = randomPin()
    this.attempts = new Map()
  }

  get running() {
    return Boolean(this.server?.listening)
  }

  status() {
    const port = this.server?.address()?.port
    return { running: this.running, address: lanAddress(), port, pin: this.pin }
  }

  // The feed names the church logo by its file in the media store; pages load it from /logo.
  update(feed, summary) {
    const { logoFile, ...rest } = feed || {}
    this.logoPath = logoFile ? this.resolveLogo(logoFile) : null
    this.feed = { ...rest, logo: this.logoPath ? `/logo?v=${encodeURIComponent(logoFile)}` : null }
    if (summary !== undefined) this.summary = summary
    const message = `event: feed\ndata: ${JSON.stringify(this.feed)}\n\n`
    for (const client of this.clients) client.write(message)
  }

  checkPin(address, pin) {
    const record = this.attempts.get(address) || { count: 0, lockedUntil: 0 }
    if (record.lockedUntil > Date.now()) return 'locked'
    if (pin === this.pin) {
      this.attempts.delete(address)
      return 'ok'
    }
    record.count++
    if (record.count >= MAX_ATTEMPTS) {
      record.count = 0
      record.lockedUntil = Date.now() + LOCK_MS
    }
    this.attempts.set(address, record)
    return 'wrong'
  }

  handle(request, response) {
    const url = new URL(request.url, 'http://localhost')
    const send = (status, type, body) => {
      response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      response.end(body)
    }
    if (request.method === 'GET' && url.pathname === '/') return send(200, 'text/html; charset=utf-8', followPage())
    if (request.method === 'GET' && url.pathname === '/remote') return send(200, 'text/html; charset=utf-8', remotePage())
    if (request.method === 'GET' && url.pathname === '/overlay') {
      const page = this.distPath && path.join(this.distPath, 'stream.html')
      if (!page || !fs.existsSync(page)) return send(200, 'text/html; charset=utf-8', overlayPage())
      return fs.readFile(page, (error, data) => error ? send(200, 'text/html; charset=utf-8', overlayPage()) : send(200, 'text/html; charset=utf-8', data))
    }
    if (request.method === 'GET' && url.pathname.startsWith('/assets/') && this.distPath) {
      // Only plain file names inside dist/assets, never anything outside it.
      const name = decodeURIComponent(url.pathname.slice('/assets/'.length))
      const type = ASSET_TYPES[path.extname(name).toLowerCase()]
      if (!type || !/^[\w.-]+$/.test(name)) return send(404, 'text/plain', 'Not found')
      return fs.readFile(path.join(this.distPath, 'assets', name), (error, data) => error ? send(404, 'text/plain', 'Not found') : send(200, type, data))
    }
    if (request.method === 'GET' && url.pathname === '/summary') return send(200, 'text/html; charset=utf-8', summaryPage(this.summary, this.feed.church, this.feed.logo))
    if (request.method === 'GET' && url.pathname === '/logo') {
      const type = this.logoPath && LOGO_TYPES[path.extname(this.logoPath).toLowerCase()]
      if (!type) return send(404, 'text/plain', 'Not found')
      return fs.readFile(this.logoPath, (error, data) => error ? send(404, 'text/plain', 'Not found') : send(200, type, data))
    }
    if (request.method === 'GET' && url.pathname === '/events') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' })
      response.write(`retry: 2000\nevent: feed\ndata: ${JSON.stringify(this.feed)}\n\n`)
      this.clients.add(response)
      const keepAlive = setInterval(() => response.write(': keep-alive\n\n'), 20_000)
      request.on('close', () => {
        clearInterval(keepAlive)
        this.clients.delete(response)
      })
      return
    }
    if (request.method === 'POST' && url.pathname === '/api/control') {
      let body = ''
      request.on('data', chunk => {
        body += chunk
        if (body.length > 1000) request.destroy()
      })
      request.on('end', () => {
        let message
        try { message = JSON.parse(body) } catch { return send(400, 'text/plain', 'Bad request') }
        const result = this.checkPin(request.socket.remoteAddress, String(message.pin || ''))
        if (result === 'locked') return send(429, 'text/plain', 'Too many attempts')
        if (result !== 'ok') return send(403, 'text/plain', 'Wrong PIN')
        if (!isRemoteAction(String(message.action))) return send(400, 'text/plain', 'Unknown action')
        if (message.action !== 'ping') this.onControl(message.action)
        send(200, 'application/json', '{"ok":true}')
      })
      return
    }
    send(404, 'text/plain', 'Not found')
  }

  // A fresh PIN: phones and controllers using the old one must be given the new one.
  newPin() {
    this.pin = randomPin()
    this.attempts.clear()
    this.pinStore?.write(this.pin)
    return this.status()
  }

  start(port = 8420) {
    if (this.running) return Promise.resolve(this.status())
    const kept = String(this.pinStore?.read() || '')
    this.pin = /^\d{4}$/.test(kept) ? kept : randomPin()
    this.pinStore?.write(this.pin)
    this.attempts.clear()
    return new Promise((resolve, reject) => {
      const tryPort = candidate => {
        const server = http.createServer((request, response) => this.handle(request, response))
        server.once('error', error => {
          // If the port is busy, try the next few.
          if (error.code === 'EADDRINUSE' && candidate < port + 10) tryPort(candidate + 1)
          else reject(error)
        })
        server.listen(candidate, '0.0.0.0', () => {
          this.server = server
          resolve(this.status())
        })
      }
      tryPort(port)
    })
  }

  stop() {
    for (const client of this.clients) client.end()
    this.clients.clear()
    return new Promise(resolve => {
      if (!this.server) return resolve()
      this.server.close(() => resolve())
      this.server = null
    })
  }
}

module.exports = { PresentationServer, lanAddress, REMOTE_ACTIONS }
