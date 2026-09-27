import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { describeFailure, CONVERT_VIDEO_EXTENSIONS, PLAYABLE_VIDEO_EXTENSIONS } = require('../electron/video-convert.cjs')
const { importKind } = require('../electron/media-store.cjs')
const { BackgroundLibrary } = require('../electron/background-library.cjs')

test('plays common videos directly and converts older formats', () => {
  for (const name of ['a.mp4', 'b.MOV', 'c.webm', 'd.mkv', 'e.ogv', 'f.m4v']) assert.equal(importKind(name), 'video', name)
  for (const name of ['sermon.wmv', 'choir.AVI', 'intro.mpg', 'clip.mpeg', 'phone.3gp', 'camera.mts', 'camera.m2ts', 'tv.ts', 'old.asf']) assert.equal(importKind(name), 'convert', name)
  assert.equal(PLAYABLE_VIDEO_EXTENSIONS.some(extension => CONVERT_VIDEO_EXTENSIONS.includes(extension)), false)
})

test('explains conversion failures in plain words', () => {
  assert.match(describeFailure('FAILED CodecNotFound', 'old.avi'), /Windows cannot read old\.avi.*HandBrake/)
  assert.match(describeFailure('FAILED Unknown', 'broken.wmv'), /Windows cannot read broken\.wmv/)
  assert.match(describeFailure('ERROR 0x80070002 The system cannot find the file specified.', 'gone.wmv'), /gone\.wmv could not be found/)
  assert.equal(describeFailure('ERROR 0x80004005 Unspecified error\r\n', 'x.wmv'), 'x.wmv could not be converted: Unspecified error')
  assert.equal(describeFailure('', 'x.wmv'), 'x.wmv could not be converted.')
})

test('converts WMV backgrounds to MP4 as they are added, and reports ones that fail', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-backgrounds-'))
  const source = path.join(folder, 'source')
  fs.mkdirSync(source)
  fs.writeFileSync(path.join(source, 'Worship Loop.wmv'), 'wmv')
  fs.writeFileSync(path.join(source, 'Broken.avi'), 'avi')
  const library = new BackgroundLibrary(path.join(folder, 'library'))
  const progress = []
  const convert = async (from, to, { onProgress }) => {
    if (from.endsWith('.avi')) throw new Error('Windows cannot read Broken.avi.')
    onProgress(50)
    fs.writeFileSync(to, 'mp4')
  }
  try {
    const result = await library.import([path.join(source, 'Worship Loop.wmv'), path.join(source, 'Broken.avi')], { convert, onProgress: update => progress.push(update) })
    assert.equal(result.backgrounds.length, 1)
    assert.equal(result.backgrounds[0].kind, 'video')
    assert.equal(result.backgrounds[0].name, 'Worship Loop')
    assert.match(result.backgrounds[0].file, /\.mp4$/)
    assert.deepEqual(progress, [{ title: 'Worship Loop', percent: 50 }])
    assert.deepEqual(result.errors, ['Windows cannot read Broken.avi.'])
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
})
