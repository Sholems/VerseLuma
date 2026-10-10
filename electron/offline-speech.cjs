const { spawn } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const MODELS = {
  tiny: { file: 'ggml-tiny.en-q5_1.bin', label: 'Tiny English Q5', threads: 1, required: true },
  tinyFull: { file: 'ggml-tiny.en.bin', label: 'Tiny English', threads: 1, required: false },
  base: { file: 'ggml-base.en.bin', label: 'Base English', threads: 2, required: false },
  small: { file: 'ggml-small.en.bin', label: 'Small English', threads: 3, required: false },
  medium: { file: 'ggml-medium.en.bin', label: 'Medium English', threads: 4, required: false },
  largeTurbo: { file: 'ggml-large-v3-turbo.bin', label: 'Large v3 Turbo', threads: 4, required: false }
}
const MAX_AUDIO_BYTES = 2 * 1024 * 1024
// Only Tiny Q5 ships in the installer. The others are downloaded once, when the operator chooses them, from the
// official whisper.cpp model release, into the app's data folder; after that they work offline.
const MODEL_SOURCE = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/'
const DOWNLOAD_MB = { tinyFull: 75, base: 142, small: 466, medium: 1500, largeTurbo: 1600 }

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

function runProcess(executable, args, options, onSpawn) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, options)
    onSpawn?.(child)
    let output = ''
    let diagnostics = ''
    const timeout = setTimeout(() => {
      child.kill()
      reject(new Error('Offline transcription timed out.'))
    }, 30_000)

    child.stdout.on('data', chunk => { output = `${output}${chunk}`.slice(-8000) })
    child.stderr.on('data', chunk => { diagnostics = `${diagnostics}${chunk}`.slice(-8000) })
    child.once('error', error => {
      clearTimeout(timeout)
      reject(error)
    })
    child.once('exit', code => {
      clearTimeout(timeout)
      if (code === 0) resolve(output)
      else reject(new Error(`Offline speech engine stopped with code ${code}. ${diagnostics}`.trim()))
    })
  })
}

class OfflineSpeechService {
  constructor(options) {
    this.directory = getWhisperDirectory(options)
    this.downloadDirectory = options.downloadDirectory || path.join(os.tmpdir(), 'verseluma-models')
    this.downloads = new Map()
    this.executable = path.join(this.directory, 'whisper-cli.exe')
    this.setModel('tiny')
    this.tempDirectory = path.join(os.tmpdir(), 'verseluma')
    this.queue = Promise.resolve()
    this.activeProcess = null
    this.lastError = ''
  }

  // 'tiny' is quickest; 'base' is noticeably more accurate and needs a Core i5 or better.
  setModel(name) {
    const choice = MODELS[name] ? name : 'tiny'
    this.modelName = choice
    this.model = this.modelPath(choice)
    return choice
  }

  // A model shipped with VerseLuma, or one downloaded earlier.
  modelPath(name) {
    const file = MODELS[name].file
    const bundled = path.join(this.directory, file)
    if (fs.existsSync(bundled)) return bundled
    return path.join(this.downloadDirectory, file)
  }

  // Downloads a model once; onProgress({ received, total }). Resolves when it is ready to use.
  download(name, onProgress = () => {}) {
    if (!MODELS[name] || !DOWNLOAD_MB[name]) return Promise.reject(new Error('That speech model cannot be downloaded.'))
    if (this.downloads.has(name)) return this.downloads.get(name)
    const work = (async () => {
      const target = path.join(this.downloadDirectory, MODELS[name].file)
      if (fs.existsSync(target)) return { ready: true, file: target }
      await fs.promises.mkdir(this.downloadDirectory, { recursive: true })
      const partial = `${target}.part`
      const response = await fetch(MODEL_SOURCE + MODELS[name].file)
      if (!response.ok || !response.body) throw new Error(`The download failed (${response.status}). Check the internet connection and try again.`)
      const total = Number(response.headers.get('content-length')) || DOWNLOAD_MB[name] * 1024 * 1024
      const file = fs.createWriteStream(partial)
      let received = 0
      let lastReport = 0
      try {
        for await (const chunk of response.body) {
          received += chunk.length
          if (!file.write(chunk)) await new Promise(resolve => file.once('drain', resolve))
          if (Date.now() - lastReport > 400) { lastReport = Date.now(); onProgress({ received, total }) }
        }
        await new Promise((resolve, reject) => file.end(error => error ? reject(error) : resolve()))
      } catch (error) {
        file.destroy()
        await fs.promises.rm(partial, { force: true })
        throw new Error(`The download stopped: ${error.message}`)
      }
      // A whisper.cpp model starts with the bytes "lmgg".
      const handle = await fs.promises.open(partial, 'r')
      const head = Buffer.alloc(4)
      await handle.read(head, 0, 4, 0)
      await handle.close()
      if (received < 1024 * 1024 || head.toString('ascii') !== 'lmgg') {
        await fs.promises.rm(partial, { force: true })
        throw new Error('The downloaded file is not a speech model. Try again later.')
      }
      await fs.promises.rename(partial, target)
      onProgress({ received, total: received })
      if (name === this.modelName) this.model = target
      return { ready: true, file: target }
    })()
    this.downloads.set(name, work)
    work.finally(() => this.downloads.delete(name)).catch(() => {})
    return work
  }

  async start(name = this.modelName) {
    const modelName = MODELS[name] ? name : this.modelName
    const modelPath = this.modelPath(modelName)
    const executableAvailable = fs.existsSync(this.executable)
    const modelAvailable = fs.existsSync(modelPath)
    const available = executableAvailable && modelAvailable
    const missing = [
      executableAvailable ? null : 'whisper-cli.exe',
      modelAvailable ? null : MODELS[modelName].file
    ].filter(Boolean)
    let error = null
    if (!available) {
      const model = MODELS[modelName]
      error = !executableAvailable || model.required !== false
        ? `Offline speech files are missing (${missing.join(', ')}). Reinstall VerseLuma.`
        : `${model.label} needs a one-time download (about ${DOWNLOAD_MB[modelName] >= 1000 ? `${(DOWNLOAD_MB[modelName] / 1000).toFixed(1)} GB` : `${DOWNLOAD_MB[modelName]} MB`}).`
    }
    if (!available && modelName === this.modelName) this.lastError = error
    return {
      available,
      engine: 'Whisper.cpp',
      model: MODELS[modelName].label,
      modelKey: modelName,
      modelFile: MODELS[modelName].file,
      downloadable: !modelAvailable && executableAvailable && Boolean(DOWNLOAD_MB[modelName]),
      downloadMb: DOWNLOAD_MB[modelName] || 0,
      error
    }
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

    await fs.promises.mkdir(this.tempDirectory, { recursive: true })
    const id = randomBytes(12).toString('hex')
    const audioPath = path.join(this.tempDirectory, `${id}.wav`)
    const outputBase = path.join(this.tempDirectory, id)
    const transcriptPath = `${outputBase}.txt`
    await fs.promises.writeFile(audioPath, buffer)

    // Measured on a dual-core i5 laptop: 1 thread ~3s, 2 threads ~3-4s, 4 threads ~13-17s per segment.
    // Extra threads fight the operator window for CPU, so keep a single thread.
    const threads = MODELS[this.modelName].threads
    const args = [
      '--model', this.model,
      '--file', audioPath,
      '--language', 'en',
      '--no-timestamps',
      '--no-prints',
      '--threads', String(threads),
      '--audio-ctx', '256',
      '--output-txt',
      '--output-file', outputBase
    ]

    try {
      const output = await runProcess(this.executable, args, {
        cwd: this.directory,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      }, child => { this.activeProcess = child })
      const fileText = fs.existsSync(transcriptPath) ? await fs.promises.readFile(transcriptPath, 'utf8') : ''
      return { text: (fileText || output).replace(/\s+/g, ' ').trim() }
    } finally {
      this.activeProcess = null
      await Promise.allSettled([
        fs.promises.rm(audioPath, { force: true }),
        fs.promises.rm(transcriptPath, { force: true })
      ])
    }
  }

  stop() {
    if (this.activeProcess && !this.activeProcess.killed) this.activeProcess.kill()
    this.activeProcess = null
  }
}

module.exports = {
  MODEL_NAME: MODELS.tiny.file,
  MODELS,
  OfflineSpeechService,
  getWhisperDirectory,
  toAudioBuffer,
  validatePcmWav
}
