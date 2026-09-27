const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { parseBibleFiles } = require('./bible-import.cjs')

const ID_PATTERN = /^imported-[0-9a-f]{8}$/
const RESERVED = new Set(['KJV', 'WEB', 'ASV'])

// Bibles the church imports from its own licensed copies, stored in the app's data folder.
class BibleLibrary {
  constructor(directory) {
    this.directory = directory
    this.indexPath = path.join(directory, 'library.json')
  }

  async list() {
    try {
      const entries = JSON.parse(await fs.promises.readFile(this.indexPath, 'utf8'))
      return Array.isArray(entries) ? entries.filter(entry => ID_PATTERN.test(entry?.id)) : []
    } catch {
      return []
    }
  }

  async writeIndex(entries) {
    await fs.promises.mkdir(this.directory, { recursive: true })
    await fs.promises.writeFile(this.indexPath, JSON.stringify(entries, null, 2))
  }

  async import(filePaths) {
    const bible = parseBibleFiles(filePaths)
    const entries = await this.list()
    let abbreviation = bible.abbreviation
    // Keep abbreviations unique so the version picker is never ambiguous.
    for (let suffix = 2; RESERVED.has(abbreviation) || entries.some(entry => entry.abbreviation === abbreviation); suffix++) {
      abbreviation = `${bible.abbreviation}${suffix}`
    }
    const entry = {
      id: `imported-${randomUUID().slice(0, 8)}`,
      abbreviation,
      name: bible.name,
      license: 'Imported — your church is responsible for holding a licence',
      verseCount: bible.verseCount,
      bookCount: bible.bookCount,
      importedFrom: path.basename(filePaths[0])
    }
    await fs.promises.mkdir(this.directory, { recursive: true })
    await fs.promises.writeFile(path.join(this.directory, `${entry.id}.json`), JSON.stringify({ ...entry, books: bible.books }))
    await this.writeIndex([...entries, entry])
    return entry
  }

  async load(id) {
    if (!ID_PATTERN.test(id)) throw new Error('Unknown Bible version.')
    return JSON.parse(await fs.promises.readFile(path.join(this.directory, `${id}.json`), 'utf8'))
  }

  async rename(id, { abbreviation, name }) {
    const entries = await this.list()
    const entry = entries.find(item => item.id === id)
    if (!entry) throw new Error('Unknown Bible version.')
    const cleanAbbreviation = String(abbreviation || '').replace(/[^\w-]/g, '').slice(0, 10).toUpperCase()
    if (cleanAbbreviation) {
      if (RESERVED.has(cleanAbbreviation) || entries.some(item => item.id !== id && item.abbreviation === cleanAbbreviation)) {
        throw new Error(`${cleanAbbreviation} is already used by another version.`)
      }
      entry.abbreviation = cleanAbbreviation
    }
    if (String(name || '').trim()) entry.name = String(name).trim().slice(0, 80)
    await this.writeIndex(entries)
    return this.list()
  }

  async remove(id) {
    const entries = await this.list()
    await this.writeIndex(entries.filter(entry => entry.id !== id))
    if (ID_PATTERN.test(id)) await fs.promises.rm(path.join(this.directory, `${id}.json`), { force: true })
    return this.list()
  }
}

module.exports = { BibleLibrary }
