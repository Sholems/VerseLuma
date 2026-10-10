import test from 'node:test'
import assert from 'node:assert/strict'
import {
  OfflineRecognitionController,
  RecognitionSegmenter,
  encodePcmWav,
  resampleAudio
} from '../src/offline-recognition.js'

test('resamples captured audio to the 16 kHz Whisper rate', () => {
  const input = new Float32Array(48_000).fill(0.25)
  const output = resampleAudio(input, 48_000, 16_000)

  assert.equal(output.length, 16_000)
  assert.ok(Math.abs(output[500] - 0.25) < 0.001)
})

test('encodes mono float audio as a valid 16-bit PCM WAV file', () => {
  const wav = encodePcmWav(new Float32Array([0, 0.5, -0.5]), 16_000)
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)

  assert.equal(new TextDecoder().decode(wav.slice(0, 4)), 'RIFF')
  assert.equal(new TextDecoder().decode(wav.slice(8, 12)), 'WAVE')
  assert.equal(view.getUint16(22, true), 1)
  assert.equal(view.getUint32(24, true), 16_000)
  assert.equal(view.getUint16(34, true), 16)
  assert.equal(view.getUint32(40, true), 6)
})

test('segments speech and retains overlap for references near a boundary', () => {
  const segmenter = new RecognitionSegmenter({
    targetRate: 100,
    segmentSeconds: 1,
    overlapSeconds: 0.25,
    minimumRms: 0.01
  })
  segmenter.append(new Float32Array(100).fill(0.2), 100)

  assert.equal(segmenter.hasSegment(), true)
  assert.equal(segmenter.takeSegment().length, 100)
  assert.equal(segmenter.bufferedSamples, 25)
})

test('consumes silent segments without sending them for transcription', () => {
  const segmenter = new RecognitionSegmenter({
    targetRate: 100,
    segmentSeconds: 1,
    overlapSeconds: 0,
    minimumRms: 0.01
  })
  segmenter.append(new Float32Array(100), 100)

  assert.equal(segmenter.takeSegment(), null)
  assert.equal(segmenter.bufferedSamples, 0)
})

test('sends audible segments to the local engine and emits transcript text', async () => {
  const calls = []
  const transcripts = []
  const controller = new OfflineRecognitionController({
    transcribe: async wav => { calls.push(wav); return { text: 'John chapter three verse sixteen' } },
    onTranscript: text => transcripts.push(text),
    targetRate: 100,
    segmentSeconds: 0.1,
    overlapSeconds: 0,
    minimumRms: 0.01
  })

  controller.start()
  controller.append(new Float32Array(10).fill(0.2), 100)
  await new Promise(resolve => setTimeout(resolve, 0))

  assert.equal(calls.length, 1)
  assert.equal(new TextDecoder().decode(calls[0].slice(0, 4)), 'RIFF')
  assert.deepEqual(transcripts, ['John chapter three verse sixteen'])
})

test('drops old audio when transcription falls behind live speech', () => {
  const segmenter = new RecognitionSegmenter({
    targetRate: 100,
    segmentSeconds: 1,
    overlapSeconds: 0,
    maxBacklogSeconds: 1,
    minimumRms: 0.01
  })
  segmenter.append(new Float32Array(500).fill(0.1), 100)
  segmenter.append(new Float32Array(100).fill(0.9), 100)

  const segment = segmenter.takeSegment()
  assert.equal(segment.length, 100)
  assert.ok(Math.abs(segment[0] - 0.1) < 0.001)
  assert.equal(segmenter.bufferedSamples, 100)
  assert.ok(Math.abs(segmenter.takeSegment()[0] - 0.9) < 0.001)
})

test('ends a segment at the quietest moment instead of inside a word', () => {
  const segmenter = new RecognitionSegmenter({
    targetRate: 100,
    segmentSeconds: 4,
    overlapSeconds: 0.5,
    cutSearchSeconds: 1.5,
    minimumRms: 0.01
  })
  const audio = new Float32Array(500).fill(0.3)
  audio.fill(0.001, 300, 320) // a short pause between words at 3.0-3.2s
  segmenter.append(audio, 100)

  const segment = segmenter.takeSegment()
  assert.ok(segment.length >= 300 && segment.length <= 320, `cut at ${segment.length}`)
  assert.equal(segmenter.bufferedSamples, 500 - (segment.length - 50))
})

test('flushes a short final utterance that never fills a whole segment', async () => {
  const calls = []
  const transcripts = []
  const controller = new OfflineRecognitionController({
    transcribe: async wav => { calls.push(wav); return { text: 'Romans eight twenty eight' } },
    onTranscript: text => transcripts.push(text),
    targetRate: 100,
    segmentSeconds: 4,
    minimumFinalSeconds: 0.5,
    flushDelayMs: 5,
    minimumRms: 0.01
  })

  controller.start()
  controller.append(new Float32Array(60).fill(0.2), 100)
  await new Promise(resolve => setTimeout(resolve, 30))

  assert.equal(calls.length, 1)
  assert.deepEqual(transcripts, ['Romans eight twenty eight'])
})

test('does not let trailing silence postpone a short final utterance forever', async () => {
  const calls = []
  const controller = new OfflineRecognitionController({
    transcribe: async wav => { calls.push(wav); return { text: 'John three sixteen' } },
    targetRate: 100,
    segmentSeconds: 4,
    minimumFinalSeconds: 0.5,
    flushDelayMs: 10,
    minimumRms: 0.01
  })

  controller.start()
  controller.append(new Float32Array(60).fill(0.2), 100)
  for (let index = 0; index < 5; index++) controller.append(new Float32Array(20), 100)
  await new Promise(resolve => setTimeout(resolve, 40))

  assert.equal(calls.length, 1)
})
