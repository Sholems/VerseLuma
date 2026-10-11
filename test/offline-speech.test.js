import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { BIBLE_REFERENCE_PROMPT, MODELS, OfflineSpeechService } = require('../electron/offline-speech.cjs')
const packageJson = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'package.json'), 'utf8'))

function makeSpeechFiles(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-speech-'))
  const whisper = path.join(root, 'vendor', 'whisper')
  fs.mkdirSync(whisper, { recursive: true })
  for (const file of files) fs.writeFileSync(path.join(whisper, file), 'test')
  return root
}

test('declares only the bundled Whisper Base model for offline recognition', () => {
  assert.deepEqual(Object.keys(MODELS), ['base'])
  assert.equal(MODELS.base.file, 'ggml-base.en.bin')
  assert.match(BIBLE_REFERENCE_PROMPT, /Bible book/)
  assert.match(BIBLE_REFERENCE_PROMPT, /chapter and verse/)
})

test('reports bundled Whisper Base availability', async () => {
  const appPath = makeSpeechFiles(['whisper-server.exe', MODELS.base.file])
  const service = new OfflineSpeechService({ isPackaged: false, appPath, resourcesPath: '' })

  const base = await service.start()
  assert.equal(base.available, true)
  assert.equal(base.modelKey, 'base')
  assert.equal(base.downloadable, false)

  fs.rmSync(appPath, { recursive: true, force: true })
})

test('asks for reinstall when bundled Whisper Base is missing', async () => {
  const appPath = makeSpeechFiles(['whisper-server.exe'])
  const service = new OfflineSpeechService({ isPackaged: false, appPath, resourcesPath: '' })

  const base = await service.start()
  assert.equal(base.available, false)
  assert.match(base.error, /ggml-base\.en\.bin/)
  assert.match(base.error, /Reinstall/)

  fs.rmSync(appPath, { recursive: true, force: true })
})

test('the installer carries Whisper Base and no Vosk resource', () => {
  const whisperResource = packageJson.build.extraResources.find(resource => resource.to === 'whisper')
  assert.ok(whisperResource.filter.includes(MODELS.base.file))
  assert.ok(whisperResource.filter.includes('whisper-server.exe'))
  assert.ok(fs.existsSync(path.resolve(import.meta.dirname, '..', 'vendor', 'whisper', MODELS.base.file)))
  assert.ok(fs.existsSync(path.resolve(import.meta.dirname, '..', 'vendor', 'whisper', 'whisper-server.exe')))
  assert.equal(packageJson.build.extraResources.some(resource => resource.to === 'vosk'), false)
})
