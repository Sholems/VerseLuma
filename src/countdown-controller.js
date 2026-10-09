export function createGoLiveCountdown({
  seconds = 5,
  onTick,
  onComplete,
  setIntervalFn = globalThis.setInterval,
  clearIntervalFn = globalThis.clearInterval
}) {
  let timer = null
  let remaining = 0

  const cancel = () => {
    if (timer !== null) clearIntervalFn(timer)
    timer = null
    remaining = 0
  }

  const start = (length = seconds) => {
    cancel()
    remaining = length
    onTick(remaining)
    timer = setIntervalFn(() => {
      if (timer === null) return
      remaining--
      if (remaining > 0) return onTick(remaining)
      cancel()
      onComplete()
    }, 1000)
  }

  return {
    start,
    cancel,
    get active() { return timer !== null },
    get remaining() { return remaining }
  }
}
