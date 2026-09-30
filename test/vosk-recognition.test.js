import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { InputGain, VOSK_MODEL_NAME, VoskRecognitionController, buildVoskGrammar, cleanVoskText, loadVoskModel } from '../src/vosk-recognition.js'
import { parseReference } from '../src/reference-parser.js'

function modelHasWord(fst, word) {
  const needle = Buffer.alloc(4 + word.length)
  needle.writeInt32LE(word.length, 0)
  needle.write(word, 4, 'latin1')
  return fst.indexOf(needle) !== -1
}

test('every grammar word exists in the bundled speech model vocabulary', () => {
  const fst = readFileSync(new URL(`../vendor/vosk/${VOSK_MODEL_NAME}/graph/Gr.fst`, import.meta.url))
  const words = JSON.parse(buildVoskGrammar()).filter(word => word !== '[unk]')
  assert.deepEqual(words.filter(word => !modelHasWord(fst, word)), [])
})

test('sound-alike spellings from the speech model map back to book names', () => {
  assert.equal(parseReference('first tessa lonnie ans five sixteen')?.reference, '1 Thessalonians 5:16')
  assert.equal(parseReference('first this lonnie ins five verse seventeen')?.reference, '1 Thessalonians 5:17')
  assert.equal(parseReference('first thessaloniki ins five verse seventeen')?.reference, '1 Thessalonians 5:17')
  assert.equal(parseReference('first tessa lonnie ins five verse seventeen')?.reference, '1 Thessalonians 5:17')
  assert.equal(parseReference('first tess salon ions five verse seventeen')?.reference, '1 Thessalonians 5:17')
  assert.equal(parseReference('first the salon ions five verse seventeen')?.reference, '1 Thessalonians 5:17')
  assert.equal(parseReference('kalash ans three sixteen')?.reference, 'Colossians 3:16')
  assert.equal(parseReference('co lotions three sixteen')?.reference, 'Colossians 3:16')
  assert.equal(parseReference('ha back cook two four')?.reference, 'Habakkuk 2:4')
  assert.equal(parseReference('hagai two four')?.reference, 'Haggai 2:4')
  assert.equal(parseReference('zachariah four six')?.reference, 'Zechariah 4:6')
  assert.equal(parseReference('ga lay shuns five twenty two')?.reference, 'Galatians 5:22')
  assert.equal(parseReference('ga lotions five twenty two')?.reference, 'Galatians 5:22')
  assert.equal(parseReference('philippi ans four thirteen')?.reference, 'Philippians 4:13')
})

test('removes unknown-word markers from recognised text', () => {
  assert.equal(cleanVoskText('[unk] john chapter three [unk] verse sixteen [unk]'), 'john chapter three verse sixteen')
  assert.equal(cleanVoskText('[unk]'), '')
})

test('boosts quiet speech but leaves normal speech and silence alone', () => {
  const gain = new InputGain({ targetRms: 0.1, maxGain: 8 })
  let quiet
  for (let block = 0; block < 60; block++) quiet = gain.process(new Float32Array(1024).fill(0.02))
  assert.ok(quiet[0] > 0.09 && quiet[0] <= 0.11, `quiet speech raised to ${quiet[0]}`)

  const loud = new InputGain({ targetRms: 0.1 })
  const input = new Float32Array(1024).fill(0.3)
  assert.equal(loud.process(input), input)

  const silent = new InputGain({ targetRms: 0.1 })
  assert.ok(silent.process(new Float32Array(1024).fill(0.0005))[0] < 0.001)
})

class FakeRecognizer {
  constructor(sampleRate, grammar) {
    this.sampleRate = sampleRate
    this.grammar = grammar
    this.listeners = {}
    this.chunks = []
    FakeRecognizer.last = this
  }
  on(event, listener) { this.listeners[event] = listener }
  acceptWaveformFloat(samples, sampleRate) { this.chunks.push({ samples, sampleRate }) }
  remove() { this.removed = true }
}

test('streams audio to Vosk with the Bible grammar and reports cleaned results', async () => {
  const transcripts = []
  const partials = []
  const controller = new VoskRecognitionController({
    loadModel: async () => ({ KaldiRecognizer: FakeRecognizer }),
    onTranscript: text => transcripts.push(text),
    onPartial: text => partials.push(text)
  })
  await controller.start(48_000)
  const recognizer = FakeRecognizer.last
  assert.ok(JSON.parse(recognizer.grammar).includes('corinthians'))

  controller.append(new Float32Array(4).fill(0.2), 48_000)
  assert.equal(recognizer.chunks[0].sampleRate, 48_000)

  recognizer.listeners.partialresult({ result: { partial: 'john chapter [unk]' } })
  recognizer.listeners.result({ result: { text: '[unk] john chapter three verse sixteen' } })
  assert.deepEqual(partials, ['john chapter', ''])
  assert.deepEqual(transcripts, ['john chapter three verse sixteen'])

  controller.stop()
  assert.equal(recognizer.removed, true)
  controller.append(new Float32Array(4), 48_000)
  assert.equal(recognizer.chunks.length, 1)
})

class FakeModel {
  constructor(url) { this.url = url; this.listeners = {}; FakeModel.last = this }
  on(event, listener) { this.listeners[event] = listener }
  terminate() { this.terminated = true }
}

test('reports a model load failure instead of waiting forever', async () => {
  const loading = loadVoskModel('vosk-model://models/missing.tar.gz', { ModelClass: FakeModel })
  FakeModel.last.listeners.error({ error: 'HTTP error! status: 404' })
  await assert.rejects(loading, /404/)
  assert.equal(FakeModel.last.terminated, true)

  const timingOut = loadVoskModel('vosk-model://models/slow.tar.gz', { ModelClass: FakeModel, timeoutMs: 10 })
  await assert.rejects(timingOut, /too long/)
})

test('leaves filler words out of the grammar but still understands books that use them', () => {
  const words = JSON.parse(buildVoskGrammar())
  assert.ok(!words.includes('of') && !words.includes('the'))
  assert.equal(parseReference(cleanVoskText('song [unk] solomon two four'))?.reference, 'Song of Solomon 2:4')
  assert.equal(parseReference('acts two thirty eight')?.reference, 'Acts 2:38')
})
