import test from 'node:test'
import assert from 'node:assert/strict'
import { createSerialDetectionHandler } from '../src/voice-controller.js'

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
