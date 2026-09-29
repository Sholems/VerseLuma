const fs = require('node:fs')
const path = require('node:path')

// Songs and services live in the app's data folder, so they survive reinstalls and can be backed up.
const STORE_NAMES = new Set(['songs', 'services', 'announcements', 'history', 'settings', 'session', 'usage'])

class JsonStore {
  constructor(directory) {
    this.directory = directory
  }

  filePath(name) {
    if (!STORE_NAMES.has(name)) throw new Error(`Unknown store: ${name}`)
    return path.join(this.directory, `${name}.json`)
  }

  async read(name) {
    try {
      return JSON.parse(await fs.promises.readFile(this.filePath(name), 'utf8'))
    } catch (error) {
      if (error.code === 'ENOENT') return null
      // A damaged file is kept aside rather than overwritten, so nothing is silently lost.
      if (error instanceof SyntaxError) await fs.promises.rename(this.filePath(name), `${this.filePath(name)}.damaged-${Date.now()}`).catch(() => {})
      return null
    }
  }

  // Writes to a temporary file first so a power cut mid-save cannot corrupt the store.
  async write(name, data) {
    const target = this.filePath(name)
    await fs.promises.mkdir(this.directory, { recursive: true })
    const temporary = `${target}.${process.pid}.tmp`
    await fs.promises.writeFile(temporary, JSON.stringify(data, null, 1))
    await fs.promises.rename(temporary, target)
    return true
  }
}

module.exports = { JsonStore, STORE_NAMES }
