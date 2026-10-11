import test from 'node:test'
import assert from 'node:assert/strict'
import { checkRecognitionReadiness, createSerialDetectionHandler, deepgramFailureReason, resolveAvailableVoiceEngine, savedVoiceEngine } from '../src/voice-controller.js'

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

test('defaults new installations and legacy offline choices to Whisper', () => {
  assert.equal(savedVoiceEngine({ getItem: () => null }), 'whisper')
  assert.equal(savedVoiceEngine({ getItem: () => 'vosk' }), 'whisper')
  assert.equal(savedVoiceEngine({ getItem: () => 'both-base' }), 'whisper')
  assert.equal(savedVoiceEngine({ getItem: () => 'deepgram' }), 'deepgram')
})

test('checks the bundled Whisper Base model before reporting offline fallback as ready', async () => {
  const requestedSpeechModels = []
  const ready = await checkRecognitionReadiness({
    engine: 'whisper',
    desktop: {
      getSpeechEngineStatus: async model => {
        requestedSpeechModels.push(model)
        return { available: true, modelKey: model }
      }
    }
  })

  assert.equal(ready.available, true)
  assert.deepEqual(requestedSpeechModels, ['base'])
  assert.match(ready.message, /Whisper Base offline ready/)
})

test('does not call the offline fallback ready when Whisper Base is missing', async () => {
  const ready = await checkRecognitionReadiness({
    engine: 'whisper',
    desktop: {
      getSpeechEngineStatus: async () => ({ available: false, modelKey: 'base', error: 'ggml-base.en.bin is missing' })
    }
  })

  assert.equal(ready.available, false)
  assert.match(ready.message, /ggml-base\.en\.bin is missing/)
})

test('falls back from unavailable Deepgram to bundled Whisper without changing providers', async () => {
  const requestedSpeechModels = []
  const resolved = await resolveAvailableVoiceEngine({
    engine: 'deepgram',
    desktop: {
      getSpeechEngineStatus: async model => {
        requestedSpeechModels.push(model)
        return { available: true, modelKey: model }
      }
    },
    deepgramApiKey: ''
  })

  assert.equal(resolved.fallback, true)
  assert.equal(resolved.engine, 'whisper')
  assert.deepEqual(requestedSpeechModels, ['base'])
  assert.match(resolved.message, /Deepgram/)
  assert.match(resolved.message, /Whisper Base/)
})

test('requires a Deepgram API key for Enhanced Voice', async () => {
  const missing = await checkRecognitionReadiness({ engine: 'deepgram', accent: 'us', desktop: {}, deepgramApiKey: '' })
  assert.equal(missing.available, false)
  assert.match(missing.message, /Deepgram API key/)

  const ready = await checkRecognitionReadiness({ engine: 'deepgram', accent: 'us', desktop: {}, deepgramApiKey: 'dg_test' })
  assert.equal(ready.available, true)
  assert.match(ready.message, /Deepgram Enhanced Voice ready/)
})

test('does not replace a streaming failure with a successful key-check message', () => {
  const failure = new Error('Deepgram stream failed: socket reset')
  assert.equal(deepgramFailureReason(failure, { ok: true, status: 200 }), failure)
  assert.match(deepgramFailureReason(failure, { ok: false, status: 401 }).message, /rejected the API key/i)
})
