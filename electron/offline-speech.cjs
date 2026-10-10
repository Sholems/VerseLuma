const { spawn } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const MODELS = {
  tiny: { file: 'ggml-tiny.en-q5_1.bin', label: 'Tiny English Q5', threads: 1, required: true },
  tinyFull: { file: 'ggml-tiny.en.bin', label: 'Tiny English', threads: 1, required: false },
  base: { file: 'ggml-base.en.bin', label: 'Base English', threads: 2, required: true },
  small: { file: 'ggml-small.en.bin', label: 'Small English', threads: 3, required: false },
  medium: { file: 'ggml-medium.en.bin', label: 'Medium English', threads: 4, required: false },
  largeTurbo: { file: 'ggml-large-v3-turbo.bin', label: 'Large v3 Turbo', threads: 4, required: false }
}
const MAX_AUDIO_BYTES = 2 * 1024 * 1024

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
    this.model = path.join(this.directory, MODELS[choice].file)
    return choice
  }

  async start(name = this.modelName) {
    const modelName = MODELS[name] ? name : this.modelName
    const modelPath = path.join(this.directory, MODELS[modelName].file)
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
        : `${model.label} is not installed (${model.file}). Choose the recommended Balanced voice engine, or install that optional model.`
    }
    if (!available && modelName === this.modelName) this.lastError = error
    return {
      available,
      engine: 'Whisper.cpp',
      model: MODELS[modelName].label,
      modelKey: modelName,
      modelFile: MODELS[modelName].file,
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
