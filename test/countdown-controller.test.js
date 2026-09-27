import test from 'node:test'
import assert from 'node:assert/strict'
import { createGoLiveCountdown } from '../src/countdown-controller.js'

test('counts down to going live without sharing projector countdown state', () => {
  const ticks = []
  let complete = 0
  let intervalCallback
  const countdown = createGoLiveCountdown({
    seconds: 3,
    onTick: seconds => ticks.push(seconds),
    onComplete: () => { complete++ },
    setIntervalFn: callback => { intervalCallback = callback; return 17 },
    clearIntervalFn: () => {}
  })

  countdown.start()
  intervalCallback()
  intervalCallback()
  intervalCallback()

  assert.deepEqual(ticks, [3, 2, 1])
  assert.equal(complete, 1)
  assert.equal(countdown.active, false)
})

test('cancels a pending go-live countdown and clears its timer', () => {
  const cleared = []
  let intervalCallback
  const countdown = createGoLiveCountdown({
    onTick: () => {},
    onComplete: () => assert.fail('cancelled countdown must not complete'),
    setIntervalFn: callback => { intervalCallback = callback; return 23 },
    clearIntervalFn: timer => cleared.push(timer)
  })

  countdown.start()
  countdown.cancel()
  intervalCallback()

  assert.deepEqual(cleared, [23])
  assert.equal(countdown.active, false)
  assert.equal(countdown.remaining, 0)
})
