class UtilityClient {
  constructor({ fork, modulePath, timeout = 120_000 }) {
    this.fork = fork
    this.modulePath = modulePath
    this.timeout = timeout
    this.nextId = 1
    this.pending = new Map()
    this.child = null
  }

  start() {
    if (this.child) return
    const child = this.fork(this.modulePath, [], { serviceName: 'VerseLuma EasyWorship importer' })
    this.child = child
    child.on('message', message => this.onMessage(message))
    child.on('exit', code => {
      const error = new Error(`EasyWorship importer stopped unexpectedly${code === 0 ? '.' : ` (${code}).`}`)
      for (const [id, request] of this.pending) {
        if (request.child !== child) continue
        clearTimeout(request.timer)
        request.reject(error)
        this.pending.delete(id)
      }
      if (this.child === child) this.child = null
    })
  }

  request(action, payload = {}) {
    this.start()
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('EasyWorship import took too long and was stopped.'))
        this.stop()
      }, this.timeout)
      const child = this.child
      this.pending.set(id, { resolve, reject, timer, child })
      child.postMessage({ id, action, payload })
    })
  }

  onMessage(message) {
    const request = this.pending.get(message?.id)
    if (!request) return
    clearTimeout(request.timer)
    this.pending.delete(message.id)
    if (message.error) {
      const error = new Error(message.error.message || 'EasyWorship import failed.')
      error.code = message.error.code
      request.reject(error)
    } else request.resolve(message.result)
  }

  stop() {
    if (!this.child) return
    const child = this.child
    this.child = null
    child.kill()
  }
}

module.exports = { UtilityClient }
