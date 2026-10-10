import { Model } from 'vosk-browser'
import { getSpokenVocabulary } from './reference-parser.js'

export const VOSK_MODEL_NAME = 'vosk-model-small-en-us-0.15'
export const VOSK_MODEL_URL = `vosk-model://models/${VOSK_MODEL_NAME}.tar.gz`
// Speech models by accent. Vosk does not ship a Nigerian-English small model; the India-English model is the
// closest bundled offline option for many African-English speakers, so the UI says that plainly.
export const VOSK_MODELS = {
  us: { label: 'American / general English', name: VOSK_MODEL_NAME },
  africa: { label: 'African English support (India-trained model)', name: 'vosk-model-small-en-in-0.4' }
}
export function voskModelUrl(accent) {
  return `vosk-model://models/${(VOSK_MODELS[accent] || VOSK_MODELS.us).name}.tar.gz`
}
const MODEL_LOAD_TIMEOUT_MS = 120_000

// Everyday sermon words give Vosk something to match ordinary speech to, so "went to" stays "went to"
// instead of being forced onto "one two". Words that sound like numbers (for, ate, then, won, fine, life, heaven) are left out.
const EVERYDAY_WORDS = `
  about after again all also am an are as at away be because been before being brethren but by call called can
  church come comes could day did do does down each even every everyone faith father glory god goes going good
  grace had has have he hear her here him his holy how i if in is it its jesus just know let like lord love
  made make man many market may me more most much must my name new no not now on only or other our out over
  people pray prayer praise read said say says see she should so some spirit still such take tell than thank that
  their them there these they thing things think this those time turn up upon us very want was we well went were
  what when where which who why will with word world would ye yes you your
`.trim().split(/\s+/)

// Words a speaker uses to correct themselves ("sorry, I mean Romans eight"), so corrections can be recognised.
const CORRECTION_WORDS = ['sorry', 'mean', 'meant', 'correction', 'rather', 'actually', 'instead', 'pardon', 'wrong', 'excuse']

// Vosk only chooses between these words; everything else is reported as [unk].
export function buildVoskGrammar() {
  const words = new Set([...getSpokenVocabulary(), ...EVERYDAY_WORDS, ...CORRECTION_WORDS])
  return JSON.stringify([...words, '[unk]'])
}

export function cleanVoskText(text) {
  return (text || '').replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim()
}

// Raises quiet inputs toward a steady speaking level without amplifying silence.
export class InputGain {
  constructor({ targetRms = 0.08, maxGain = 8, speechFloor = 0.002 } = {}) {
    this.targetRms = targetRms
    this.maxGain = maxGain
    this.speechFloor = speechFloor
    this.level = targetRms
  }

  process(samples) {
    let sum = 0
    for (const sample of samples) sum += sample * sample
    const rms = Math.sqrt(sum / (samples.length || 1))
    if (rms > this.speechFloor) this.level = this.level * 0.9 + rms * 0.1
    const gain = Math.max(1, Math.min(this.maxGain, this.targetRms / this.level))
    if (gain === 1) return samples
    const output = new Float32Array(samples.length)
    for (let index = 0; index < samples.length; index++) output[index] = Math.max(-1, Math.min(1, samples[index] * gain))
    return output
  }
}

const modelPromises = new Map()

export function loadVoskModel(url = VOSK_MODEL_URL, { ModelClass = Model, timeoutMs = MODEL_LOAD_TIMEOUT_MS } = {}) {
  if (modelPromises.has(url)) return modelPromises.get(url)
  const modelPromise = new Promise((resolve, reject) => {
    const model = new ModelClass(url, -1)
    const fail = error => {
      clearTimeout(timer)
      model.terminate?.()
      reject(error instanceof Error ? error : new Error(error || 'The speech model could not be loaded.'))
    }
    const timer = setTimeout(() => fail(new Error('The speech model took too long to load.')), timeoutMs)
    model.on('load', message => {
      if (!message.result) return fail(new Error('The speech model could not be loaded.'))
      clearTimeout(timer)
      resolve(model)
    })
    model.on('error', message => fail(message.error))
  })
  modelPromises.set(url, modelPromise)
  modelPromise.catch(() => { modelPromises.delete(url) })
  return modelPromise
}

export class FollowRecognizer {
  constructor({ onPhrase, loadModel = loadVoskModel, modelUrl = VOSK_MODEL_URL }) {
    this.onPhrase = onPhrase
    this.loadModel = loadModel
    this.modelUrl = modelUrl
    this.gain = new InputGain()
    this.recognizer = null
    this.vocabularyKey = ''
    this.sampleRate = 48_000
    this.version = 0
  }

  // A recogniser's word list cannot change, so a new one is made for each slide.
  async setVocabulary(words) {
    const key = words.join(' ')
    if (key === this.vocabularyKey) return
    this.vocabularyKey = key
    const version = ++this.version
    this.recognizer?.remove()
    this.recognizer = null
    if (!words.length) return
    const model = await this.loadModel(this.modelUrl)
    if (version !== this.version) return
    const recognizer = new model.KaldiRecognizer(this.sampleRate, JSON.stringify([...words, '[unk]']))
    recognizer.on('partialresult', message => this.onPhrase(cleanVoskText(message.result?.partial), false))
    recognizer.on('result', message => this.onPhrase(cleanVoskText(message.result?.text), true))
    this.recognizer = recognizer
  }

  append(samples, sampleRate) {
    this.sampleRate = sampleRate
    this.recognizer?.acceptWaveformFloat(this.gain.process(samples), sampleRate)
  }
}

export class VoskRecognitionController {
  constructor(options) {
    this.modelUrl = options.modelUrl || VOSK_MODEL_URL
    this.loadModel = options.loadModel || loadVoskModel
    this.onTranscript = options.onTranscript || (() => {})
    this.onPartial = options.onPartial || (() => {})
    this.onError = options.onError || (() => {})
    this.gain = new InputGain(options.gain)
    this.recognizer = null
    this.running = false
  }

  async start(sampleRate) {
    const model = await this.loadModel(this.modelUrl)
    this.recognizer = new model.KaldiRecognizer(sampleRate, buildVoskGrammar())
    // Word-by-word confidence, so VerseLuma can tell a clear reference from a guess.
    this.recognizer.setWords?.(true)
    this.recognizer.on('result', message => {
      const text = cleanVoskText(message.result?.text)
      this.onPartial('')
      const words = Array.isArray(message.result?.result) ? message.result.result.map(entry => ({ word: entry.word, conf: entry.conf })) : null
      if (this.running && text) this.onTranscript(text, words)
    })
    this.recognizer.on('partialresult', message => {
      if (this.running) this.onPartial(cleanVoskText(message.result?.partial))
    })
    this.recognizer.on('error', message => {
      if (this.running) this.onError(new Error(message.error))
    })
    this.running = true
  }

  append(samples, sampleRate) {
    if (!this.running || !this.recognizer) return
    this.recognizer.acceptWaveformFloat(this.gain.process(samples), sampleRate)
  }

  stop() {
    this.running = false
    this.recognizer?.remove()
    this.recognizer = null
  }
}
