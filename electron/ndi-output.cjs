// NDI output: the livestream lower third as an NDI source with real transparency (alpha), for vMix, OBS (DistroAV),
// TriCaster, NDI-capable switchers and NDI Tools. The lower third is drawn in a hidden off-screen window, and each
// frame is sent over the network with the grandi add-on (the NDI SDK). No chroma or luma key is needed.
const { BrowserWindow } = require('electron')

const FRAME_RATE = 30
const SIZES = { '16:9': [1920, 1080], '9:16': [1080, 1920] }

// Chromium draws with the colour already multiplied by alpha; NDI's BGRA expects straight colour, so edges of
// see-through parts (soft shadows, a semi-transparent band) would look too dark without this.
function unpremultiply(data) {
  for (let index = 3; index < data.length; index += 4) {
    const alpha = data[index]
    if (alpha === 0 || alpha === 255) continue
    const scale = 255 / alpha
    data[index - 3] = Math.min(255, Math.round(data[index - 3] * scale))
    data[index - 2] = Math.min(255, Math.round(data[index - 2] * scale))
    data[index - 1] = Math.min(255, Math.round(data[index - 1] * scale))
  }
  return data
}

class NdiOutput {
  // createWindowOptions: the app's secure window settings; loadPage(window): loads the lower third into the window.
  constructor({ createWindowOptions, loadPage, logger = null, onState = () => {} }) {
    this.createWindowOptions = createWindowOptions
    this.loadPage = loadPage
    this.logger = logger
    this.onState = onState
    this.grandi = null
    this.sender = null
    this.window = null
    this.frame = null
    this.sending = false
    this.timer = null
    this.name = 'VerseLuma Lower Third'
    this.aspect = '16:9'
    this.error = ''
  }

  get running() {
    return Boolean(this.sender)
  }

  status() {
    let connections = 0
    try { connections = this.sender ? this.sender.connections() : 0 } catch {}
    return { running: this.running, name: this.name, source: this.sender ? this.safe(() => this.sender.sourceName(), this.name) : '', connections, error: this.error }
  }

  safe(read, fallback) {
    try { return read() } catch { return fallback }
  }

  async load() {
    if (this.grandi) return this.grandi
    const module = await import('grandi')
    const grandi = module.default || module
    if (!grandi.isSupportedCPU()) throw new Error('NDI does not support this computer’s processor.')
    if (!grandi.initialize()) throw new Error('NDI could not start. Check that the NDI Runtime is installed.')
    this.grandi = grandi
    return grandi
  }

  async start({ name, aspect } = {}) {
    if (this.running) await this.stop()
    this.name = String(name || '').trim().slice(0, 60) || 'VerseLuma Lower Third'
    this.aspect = SIZES[aspect] ? aspect : '16:9'
    this.error = ''
    try {
      const grandi = await this.load()
      this.sender = await grandi.send({ name: this.name, clockVideo: false, clockAudio: false })
      this.openWindow()
      // Receivers expect a steady stream of frames, even when nothing moves.
      this.timer = setInterval(() => this.sendFrame(), 1000 / FRAME_RATE)
      this.logger?.info('ndi.start', { name: this.name })
    } catch (error) {
      this.error = error.message
      this.logger?.error('ndi.start-failed', error)
      await this.stop()
      this.error = error.message
    }
    this.onState(this.status())
    return this.status()
  }

  openWindow() {
    const [width, height] = SIZES[this.aspect]
    const window = new BrowserWindow(this.createWindowOptions({
      width,
      height,
      show: false,
      frame: false,
      transparent: true,
      useContentSize: true,
      // The picture is always full HD, even on a smaller screen (the window is never shown).
      enableLargerThanScreen: true,
      backgroundColor: '#00000000',
      webPreferences: { ...this.createWindowOptions().webPreferences, offscreen: true, backgroundThrottling: false }
    }))
    this.window = window
    window.setContentSize(width, height)
    window.webContents.setFrameRate(FRAME_RATE)
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('paint', (_event, _dirty, image) => {
      const { width: xres, height: yres } = image.getSize()
      if (!xres || !yres) return
      this.frame = { xres, yres, data: unpremultiply(Buffer.from(image.toBitmap())) }
    })
    window.webContents.on('render-process-gone', (_event, details) => this.logger?.error('ndi.renderer-gone', details))
    window.on('closed', () => { if (this.window === window) this.window = null })
    this.loadPage(window)
  }

  // The picture shape follows the lower-third settings (landscape or vertical).
  setAspect(aspect) {
    if (!SIZES[aspect] || aspect === this.aspect) return
    this.aspect = aspect
    const [width, height] = SIZES[aspect]
    this.window?.setContentSize(width, height)
  }

  async sendFrame() {
    if (!this.sender || !this.frame || this.sending) return
    this.sending = true
    const { xres, yres, data } = this.frame
    try {
      await this.sender.video({
        xres,
        yres,
        frameRateN: FRAME_RATE,
        frameRateD: 1,
        pictureAspectRatio: xres / yres,
        fourCC: this.grandi.FourCC.BGRA,
        frameFormatType: 1,
        lineStrideBytes: xres * 4,
        data
      })
    } catch (error) {
      this.logger?.error('ndi.frame-failed', error)
    } finally {
      this.sending = false
    }
  }

  send(channel, payload) {
    if (this.window && !this.window.isDestroyed()) this.window.webContents.send(channel, payload)
  }

  async stop() {
    clearInterval(this.timer)
    this.timer = null
    if (this.window && !this.window.isDestroyed()) this.window.destroy()
    this.window = null
    try { this.sender?.destroy() } catch {}
    this.sender = null
    this.frame = null
    this.onState(this.status())
    return this.status()
  }
}

module.exports = { NdiOutput, unpremultiply }
