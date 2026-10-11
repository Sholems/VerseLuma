const fs = require('node:fs')
const path = require('node:path')

const DEFAULT_MAX_BYTES = 1024 * 1024

function detailsFor(value) {
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack }
  if (value && typeof value === 'object') return value
  return value === undefined ? {} : { value: String(value) }
}

class AppLogger {
  constructor(directory, { maxBytes = DEFAULT_MAX_BYTES } = {}) {
    fs.mkdirSync(directory, { recursive: true })
    this.file = path.join(directory, 'app.log')
    this.previousFile = path.join(directory, 'app.previous.log')
    try {
      if (fs.statSync(this.file).size >= maxBytes) {
        fs.rmSync(this.previousFile, { force: true })
        fs.renameSync(this.file, this.previousFile)
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }

  write(level, event, details) {
    const entry = { ...detailsFor(details), time: new Date().toISOString(), level, event }
    try { fs.appendFileSync(this.file, `${JSON.stringify(entry)}\n`, 'utf8') } catch {}
  }

  info(event, details) { this.write('info', event, details) }
  warn(event, details) { this.write('warn', event, details) }
  error(event, details) { this.write('error', event, details) }
}

module.exports = { AppLogger }
