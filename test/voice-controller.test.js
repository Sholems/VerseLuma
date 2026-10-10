import test from 'node:test'
import assert from 'node:assert/strict'
import { checkRecognitionReadiness, createSerialDetectionHandler, requiredWhisperModel, resolveAvailableVoiceEngine, savedVoiceEngine } from '../src/voice-controller.js'

test('processes overlapping recognition callbacks in arrival order', async () => {
  const events = []
  let releasePartial
  const partialFinished = new Promise(resolve => { releasePartial = resolve })
  const handle = createSerialDetectionHandler(async label => {
    events.push(`start:${label}`)
    if (label === 'partial') await partialFinished
    events.push(`finish:${label}`)
    return label
  })

  const partial = handle('partial')
  const final = handle('final')
  await Promise.resolve()
  assert.deepEqual(events, ['start:partial'])
  releasePartial()
  assert.deepEqual(await Promise.all([partial, final]), ['partial', 'final'])
  assert.deepEqual(events, ['start:partial', 'finish:partial', 'start:final', 'finish:final'])
})

test('continues processing after one recognition callback fails', async () => {
  const handle = createSerialDetectionHandler(async label => {
    if (label === 'bad') throw new Error('lookup failed')
    return label
  })

  await assert.rejects(handle('bad'), /lookup failed/)
  assert.equal(await handle('good'), 'good')
})

test('knows which Whisper model each recognition engine needs', () => {
  assert.equal(requiredWhisperModel('vosk'), null)
  assert.equal(requiredWhisperModel('whisper'), 'tiny')
  assert.equal(requiredWhisperModel('both'), 'tiny')
  assert.equal(requiredWhisperModel('both-base'), 'base')
  assert.equal(requiredWhisperModel('whisper-tiny-full'), 'tinyFull')
  assert.equal(requiredWhisperModel('whisper-base'), 'base')
  assert.equal(requiredWhisperModel('whisper-small'), 'small')
  assert.equal(requiredWhisperModel('whisper-medium'), 'medium')
  assert.equal(requiredWhisperModel('whisper-turbo'), 'largeTurbo')
})

test('defaults new installations to fast plus accurate recognition', () => {
  assert.equal(savedVoiceEngine({ getItem: () => null }), 'both')
  assert.equal(savedVoiceEngine({ getItem: () => 'vosk' }), 'vosk')
})

test('checks Vosk and Whisper before reporting fast plus stable as ready', async () => {
  const loadedModels = []
  const requestedSpeechModels = []
  const ready = await checkRecognitionReadiness({
    engine: 'both',
    accent: 'africa',
    desktop: {
      getSpeechEngineStatus: async model => {
        requestedSpeechModels.push(model)
        return { available: true, modelKey: model }
      }
    },
    loadVosk: async url => loadedModels.push(url)
  })

  assert.equal(ready.available, true)
  assert.deepEqual(requestedSpeechModels, ['tiny'])
  assert.equal(loadedModels.length, 1)
  assert.match(loadedModels[0], /en-in/)
})

test('does not call fast plus accurate ready when Whisper Base is missing', async () => {
  const ready = await checkRecognitionReadiness({
    engine: 'both-base',
    accent: 'us',
    desktop: {
      getSpeechEngineStatus: async () => ({ available: false, modelKey: 'base', error: 'ggml-base.en.bin is missing' })
    },
    loadVosk: async () => true
  })

  assert.equal(ready.available, false)
  assert.match(ready.message, /ggml-base\.en\.bin is missing/)
})

test('falls back from unavailable optional engines to the bundled recommended engine', async () => {
  const requestedSpeechModels = []
  const resolved = await resolveAvailableVoiceEngine({
    engine: 'whisper-medium',
    accent: 'us',
    desktop: {
      getSpeechEngineStatus: async model => {
        requestedSpeechModels.push(model)
        return model === 'medium'
          ? { available: false, modelKey: 'medium', error: 'Medium English is not installed (ggml-medium.en.bin).' }
          : { available: true, modelKey: model }
      }
    },
    loadVosk: async () => true
  })

  assert.equal(resolved.fallback, true)
  assert.equal(resolved.engine, 'both')
  assert.deepEqual(requestedSpeechModels, ['medium', 'tiny'])
  assert.match(resolved.message, /Whisper Medium/)
  assert.match(resolved.message, /Balanced/)
})

test('requires a Deepgram API key for Enhanced Voice', async () => {
  const missing = await checkRecognitionReadiness({ engine: 'deepgram', accent: 'us', desktop: {}, deepgramApiKey: '' })
  assert.equal(missing.available, false)
  assert.match(missing.message, /Deepgram API key/)

  const ready = await checkRecognitionReadiness({ engine: 'deepgram', accent: 'us', desktop: {}, deepgramApiKey: 'dg_test' })
  assert.equal(ready.available, true)
  assert.match(ready.message, /Deepgram Enhanced Voice ready/)
})
