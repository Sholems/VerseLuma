import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { MODELS, OfflineSpeechService } = require('../electron/offline-speech.cjs')
const packageJson = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'package.json'), 'utf8'))

function makeSpeechFiles(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-speech-'))
  const whisper = path.join(root, 'vendor', 'whisper')
  fs.mkdirSync(whisper, { recursive: true })
  for (const file of files) fs.writeFileSync(path.join(whisper, file), 'test')
  return root
}

test('declares tiny and base Whisper models for offline recognition', () => {
  assert.equal(MODELS.tiny.file, 'ggml-tiny.en-q5_1.bin')
  assert.equal(MODELS.tinyFull.file, 'ggml-tiny.en.bin')
  assert.equal(MODELS.base.file, 'ggml-base.en.bin')
  assert.equal(MODELS.small.file, 'ggml-small.en.bin')
  assert.equal(MODELS.medium.file, 'ggml-medium.en.bin')
  assert.equal(MODELS.largeTurbo.file, 'ggml-large-v3-turbo.bin')
})

test('reports requested model availability without mutating the selected model', async () => {
  const appPath = makeSpeechFiles(['whisper-cli.exe', MODELS.tiny.file])
  const service = new OfflineSpeechService({ isPackaged: false, appPath, resourcesPath: '' })

  assert.equal((await service.start('tiny')).available, true)
  const base = await service.start('base')
  assert.equal(base.available, false)
  assert.equal(base.modelKey, 'base')
  assert.match(base.error, /Base English needs a one-time download/)
  assert.equal(base.downloadable, true)
  assert.equal((await service.start()).modelKey, 'tiny')

  fs.rmSync(appPath, { recursive: true, force: true })
})

test('explains missing optional Whisper models without asking for reinstall', async () => {
  const appPath = makeSpeechFiles(['whisper-cli.exe', MODELS.tiny.file])
  const service = new OfflineSpeechService({ isPackaged: false, appPath, resourcesPath: '' })

  const medium = await service.start('medium')
  assert.equal(medium.available, false)
  assert.equal(medium.modelKey, 'medium')
  assert.match(medium.error, /Medium English needs a one-time download \(about 1\.5 GB\)/)
  assert.doesNotMatch(medium.error, /Reinstall/)

  fs.rmSync(appPath, { recursive: true, force: true })
})

test('the installer carries the required model; the others are downloaded on demand', () => {
  const whisperResource = packageJson.build.extraResources.find(resource => resource.to === 'whisper')
  for (const model of Object.values(MODELS)) {
    if (model.required !== false) {
      assert.ok(whisperResource.filter.includes(model.file), `${model.file} should be copied into packaged builds`)
      assert.ok(fs.existsSync(path.resolve(import.meta.dirname, '..', 'vendor', 'whisper', model.file)), `${model.file} should exist in vendor/whisper`)
    } else {
      assert.ok(!whisperResource.filter.includes(model.file), `${model.file} is downloaded on demand, not shipped`)
    }
  }
})

test('a downloaded model is found in the download folder', async () => {
  const appPath = makeSpeechFiles(['whisper-cli.exe', MODELS.tiny.file])
  const downloadDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-dl-'))
  fs.writeFileSync(path.join(downloadDirectory, MODELS.base.file), 'lmgg')
  const service = new OfflineSpeechService({ isPackaged: false, appPath, resourcesPath: '', downloadDirectory })
  assert.equal((await service.start('base')).available, true)
  fs.rmSync(appPath, { recursive: true, force: true })
  fs.rmSync(downloadDirectory, { recursive: true, force: true })
})
