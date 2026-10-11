const { spawn } = require('node:child_process')
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')

const MODELS = {
  base: { file: 'ggml-base.en.bin', label: 'Base English', threads: 2, required: true }
}
const BIBLE_REFERENCE_PROMPT = 'Church sermon. Transcribe Bible book, chapter and verse exactly.'
const MAX_AUDIO_BYTES = 2 * 1024 * 1024
// Silero voice-activity detection (MIT, from the whisper.cpp project): Whisper only works on actual speech, so
// noise, music and silence come back empty in a tenth of a second instead of being "transcribed" for seconds.
const VAD_MODEL = 'ggml-silero-v5.1.2.bin'

function getWhisperDirectory({ isPackaged, resourcesPath, appPath }) {
  return isPackaged ? path.join(resourcesPath, 'whisper') : path.join(appPath, 'vendor', 'whisper')
}

function toAudioBuffer(value) {
  if (Buffer.isBuffer(value)) return value
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength)
  if (value instanceof ArrayBuffer) return Buffer.from(value)
  throw new TypeError('Audio payload must be an ArrayBuffer or typed array.')
}

function validatePcmWav(buffer) {
  if (buffer.length < 44 || buffer.length > MAX_AUDIO_BYTES) throw new RangeError('Audio segment has an invalid size.')
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new TypeError('Audio segment is not a WAV file.')
  }
}

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port
      server.close(error => error ? reject(error) : resolve(port))
    })
  })
}

function waitForServer(port, child, diagnostics, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs
    let timer = null
    let settled = false
    const finish = error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.off('error', failed)
      child.off('exit', exited)
      if (error) reject(error)
      else resolve()
    }
    const failed = error => finish(error)
    const exited = code => finish(new Error(`Offline speech engine stopped with code ${code}. ${diagnostics()}`.trim()))
    const probe = () => {
      if (settled) return
      const socket = net.createConnection({ host: '127.0.0.1', port })
      socket.unref()
      socket.once('connect', () => {
        socket.destroy()
        finish()
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() >= deadline) finish(new Error(`Offline speech engine did not start. ${diagnostics()}`.trim()))
        else timer = setTimeout(probe, 100)
      })
    }
    child.once('error', failed)
    child.once('exit', exited)
    probe()
  })
}

class OfflineSpeechService {
  constructor(options) {
    this.directory = getWhisperDirectory(options)
    this.executable = path.join(this.directory, 'whisper-server.exe')
    this.modelName = 'base'
    this.model = this.modelPath()
    this.queue = Promise.resolve()
    this.serverProcess = null
    this.serverPort = null
    this.serverPromise = null
    this.activeAbort = null
    this.stopping = false
    this.lastError = ''
    this.fetchImpl = options.fetchImpl || globalThis.fetch
    this.transcriptionTimeoutMs = options.transcriptionTimeoutMs || 20_000
  }

  modelPath() {
    return path.join(this.directory, MODELS.base.file)
  }

  async start() {
    const modelPath = this.modelPath()
    const executableAvailable = fs.existsSync(this.executable)
    const modelAvailable = fs.existsSync(modelPath)
    const available = executableAvailable && modelAvailable
    const missing = [
      executableAvailable ? null : 'whisper-server.exe',
      modelAvailable ? null : MODELS.base.file
    ].filter(Boolean)
    const error = available ? null : `Offline speech files are missing (${missing.join(', ')}). Reinstall VerseLuma.`
    if (!available) this.lastError = error
    return {
      available,
      engine: 'Whisper.cpp',
      model: MODELS.base.label,
      modelKey: 'base',
      modelFile: MODELS.base.file,
      downloadable: false,
      downloadMb: 0,
      error
    }
  }

  async warmup() {
    const status = await this.start()
    if (!status.available) throw new Error(status.error)
    await this.ensureServer()
    return status
  }

  async ensureServer() {
    if (this.serverProcess && this.serverPort) return this.serverPort
    if (this.serverPromise) return this.serverPromise
    this.stopping = false
    this.serverPromise = this.launchServer().catch(error => {
      this.lastError = error.message
      this.serverProcess = null
      this.serverPort = null
      this.serverPromise = null
      throw error
    })
    return this.serverPromise
  }

  async launchServer() {
    const port = await availablePort()
    let diagnostics = ''
    const child = spawn(this.executable, [
      '--host', '127.0.0.1',
      '--port', String(port),
      '--model', this.model,
      '--language', 'en',
      '--threads', String(MODELS[this.modelName].threads),
      '--audio-ctx', '256',
      '--best-of', '1',
      '--no-fallback',
      '--suppress-nst',
      ...(fs.existsSync(path.join(this.directory, VAD_MODEL)) ? ['--vad', '--vad-model', path.join(this.directory, VAD_MODEL)] : []),
      '--prompt', BIBLE_REFERENCE_PROMPT
    ], {
      cwd: this.directory,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe']
    })
    this.serverProcess = child
    child.stderr.on('data', chunk => { diagnostics = `${diagnostics}${chunk}`.slice(-8000) })
    child.once('exit', code => {
      if (this.serverProcess !== child) return
      this.serverProcess = null
      this.serverPort = null
      this.serverPromise = null
      if (!this.stopping && code !== 0) this.lastError = `Offline speech engine stopped with code ${code}. ${diagnostics}`.trim()
    })
    await waitForServer(port, child, () => diagnostics)
    this.serverPort = port
    this.lastError = ''
    return port
  }

  async transcribe(value) {
    const buffer = toAudioBuffer(value)
    validatePcmWav(buffer)
    const work = this.queue.catch(() => {}).then(() => this.transcribeSegment(buffer))
    this.queue = work
    return work
  }

  async transcribeSegment(buffer) {
    const status = await this.start()
    if (!status.available) throw new Error(status.error)
    const port = await this.ensureServer()
    const form = new FormData()
    form.append('file', new Blob([buffer], { type: 'audio/wav' }), 'speech.wav')
    form.append('response_format', 'json')
    const controller = new AbortController()
    this.activeAbort = controller
    let timedOut = false
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort(new Error('Offline transcription timed out.'))
    }, this.transcriptionTimeoutMs)
    try {
      const response = await this.fetchImpl(`http://127.0.0.1:${port}/inference`, {
        method: 'POST',
        body: form,
        signal: controller.signal
      })
      if (!response.ok) throw new Error(`Offline speech engine returned HTTP ${response.status}.`)
      const result = await response.json()
      return { text: String(result?.text || '').replace(/\s+/g, ' ').trim() }
    } catch (error) {
      if (timedOut) {
        this.restartServer()
        throw new Error('Offline transcription timed out. The speech engine was restarted; try a clearer or quieter audio feed.')
      }
      throw error
    } finally {
      clearTimeout(timeout)
      if (this.activeAbort === controller) this.activeAbort = null
    }
  }

  restartServer() {
    const child = this.serverProcess
    this.serverProcess = null
    this.serverPort = null
    this.serverPromise = null
    if (child && !child.killed) child.kill()
  }

  cancel() {
    if (!this.activeAbort) return false
    const controller = this.activeAbort
    this.activeAbort = null
    controller.abort(new Error('Offline transcription cancelled.'))
    this.restartServer()
    // A new listening session must not wait behind work from the old session.
    this.queue = Promise.resolve()
    return true
  }

  stop() {
    this.stopping = true
    this.cancel()
    this.restartServer()
  }
}

module.exports = {
  BIBLE_REFERENCE_PROMPT,
  MODEL_NAME: MODELS.base.file,
  MODELS,
  OfflineSpeechService,
  getWhisperDirectory,
  toAudioBuffer,
  validatePcmWav
}
