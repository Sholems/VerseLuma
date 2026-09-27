const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']
const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.m4v', '.mov']
const MEDIA_FILE_NAME = /^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/
const MAX_FILE_BYTES = 1024 * 1024 * 1024

function mediaKind(filePath) {
  const extension = path.extname(filePath).toLowerCase()
  if (IMAGE_EXTENSIONS.includes(extension)) return 'image'
  if (VIDEO_EXTENSIONS.includes(extension)) return 'video'
  return null
}

// Pictures and videos the operator imports as backgrounds, copied into the app's own data folder.
class BackgroundLibrary {
  constructor(directory) {
    this.directory = directory
    this.indexPath = path.join(directory, 'library.json')
  }

  async readIndex() {
    try {
      const entries = JSON.parse(await fs.promises.readFile(this.indexPath, 'utf8'))
      return Array.isArray(entries) ? entries.filter(entry => MEDIA_FILE_NAME.test(entry?.file)) : []
    } catch {
      return []
    }
  }

  async writeIndex(entries) {
    await fs.promises.mkdir(this.directory, { recursive: true })
    await fs.promises.writeFile(this.indexPath, JSON.stringify(entries, null, 2))
  }

  async list() {
    return (await this.readIndex()).map(entry => ({ ...entry, id: `media:${entry.file}` }))
  }

  async import(sourcePaths) {
    const entries = await this.readIndex()
    await fs.promises.mkdir(this.directory, { recursive: true })
    const skipped = []
    for (const sourcePath of sourcePaths) {
      const kind = mediaKind(sourcePath)
      const stats = await fs.promises.stat(sourcePath).catch(() => null)
      if (!kind || !stats?.isFile() || stats.size > MAX_FILE_BYTES) {
        skipped.push(path.basename(sourcePath))
        continue
      }
      const file = `${randomUUID()}${path.extname(sourcePath).toLowerCase()}`
      await fs.promises.copyFile(sourcePath, path.join(this.directory, file))
      entries.push({ file, kind, name: path.basename(sourcePath, path.extname(sourcePath)).slice(0, 60) })
    }
    await this.writeIndex(entries)
    return { backgrounds: await this.list(), skipped }
  }

  async remove(id) {
    const file = String(id).replace(/^media:/, '')
    const entries = await this.readIndex()
    if (!entries.some(entry => entry.file === file)) return this.list()
    await this.writeIndex(entries.filter(entry => entry.file !== file))
    await fs.promises.rm(path.join(this.directory, file), { force: true })
    return this.list()
  }

  // Resolves a requested file name to a path inside the library, or null if it is not a library file.
  resolve(fileName) {
    return MEDIA_FILE_NAME.test(fileName) ? path.join(this.directory, fileName) : null
  }
}

module.exports = { BackgroundLibrary, IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, mediaKind }
