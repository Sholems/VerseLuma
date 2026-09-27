import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { AppLogger } = require('../electron/app-logger.cjs')

test('writes structured desktop diagnostics and rotates a full log', () => {
  const directory = mkdtempSync(join(tmpdir(), 'spoken-word-log-'))
  try {
    const fullLog = join(directory, 'app.log')
    writeFileSync(fullLog, 'old diagnostic data')
    const logger = new AppLogger(directory, { maxBytes: 10 })
    logger.info('app.start', { version: 'test', event: 'cannot-overwrite-event' })
    logger.error('speech.failure', new Error('model unavailable'))

    assert.equal(readFileSync(join(directory, 'app.previous.log'), 'utf8'), 'old diagnostic data')
    const entries = readFileSync(fullLog, 'utf8').trim().split('\n').map(JSON.parse)
    assert.equal(entries[0].event, 'app.start')
    assert.equal(entries[0].version, 'test')
    assert.equal(entries[1].level, 'error')
    assert.equal(entries[1].message, 'model unavailable')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
