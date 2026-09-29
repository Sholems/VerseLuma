const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { LibraryIndex, LIBRARY_STORES } = require('./library-index.cjs')

const STORE_NAMES = new Set(['songs', 'services', 'announcements', 'history', 'settings', 'session', 'usage'])
const DATABASE_NAME = 'verseluma.sqlite3'
const SCHEMA_VERSION = 1
const MAX_STORE_BYTES = 64 * 1024 * 1024

class SqliteStore {
  constructor(directory) {
    this.directory = directory
    fs.mkdirSync(directory, { recursive: true })
    this.databasePath = path.join(directory, DATABASE_NAME)
    try {
      this.openDatabase()
    } catch (error) {
      if (!this.isCorruptDatabase(error)) throw error
      try { this.database?.close() } catch {}
      const suffix = `.damaged-${Date.now()}`
      for (const file of [this.databasePath, `${this.databasePath}-wal`, `${this.databasePath}-shm`]) {
        if (fs.existsSync(file)) fs.renameSync(file, `${file}${suffix}`)
      }
      this.openDatabase()
    }
    this.importLegacySnapshots()
    this.index = new LibraryIndex(this.database)
    this.rebuildIndex()
  }

  // The library tables and search index are rebuilt from the stores at start-up and after a restore.
  rebuildIndex() {
    const read = this.database.prepare('SELECT value_json FROM app_store WHERE name = ?')
    this.database.exec('BEGIN IMMEDIATE')
    try {
      this.index.rebuild(name => {
        const row = read.get(name)
        try { return row ? JSON.parse(row.value_json) : null } catch { return null }
      })
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  search(query, options) {
    return this.index.search(query, options)
  }

  openDatabase() {
    this.database = new DatabaseSync(this.databasePath)
    this.database.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;')
    this.migrateSchema()
  }

  isCorruptDatabase(error) {
    return error?.code === 'ERR_SQLITE_ERROR' && /not a database|malformed|corrupt/i.test(error.message)
  }

  migrateSchema() {
    this.database.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS app_store (
        name TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL
      ) STRICT;
      INSERT OR IGNORE INTO schema_migrations (version, applied_at)
      VALUES (${SCHEMA_VERSION}, ${Date.now()});
      COMMIT;
    `)
  }

  filePath(name) {
    this.assertName(name)
    return path.join(this.directory, `${name}.json`)
  }

  assertName(name) {
    if (!STORE_NAMES.has(name)) throw new Error(`Unknown store: ${name}`)
  }

  serialize(data) {
    const value = JSON.stringify(data)
    if (value === undefined) throw new Error('Store data must be JSON serializable.')
    if (Buffer.byteLength(value) > MAX_STORE_BYTES) throw new Error('Store data is too large.')
    return value
  }

  importLegacySnapshots() {
    const current = this.database.prepare('SELECT updated_at FROM app_store WHERE name = ?')
    for (const name of STORE_NAMES) {
      const file = this.filePath(name)
      const stats = fs.statSync(file, { throwIfNoEntry: false })
      if (!stats?.isFile()) continue
      const row = current.get(name)
      if (row && stats.mtimeMs <= Number(row.updated_at) + 2) continue
      try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'))
        this.upsert(name, this.serialize(data), Math.ceil(stats.mtimeMs))
      } catch (error) {
        if (error instanceof SyntaxError) fs.renameSync(file, `${file}.damaged-${Date.now()}`)
      }
    }
  }

  upsert(name, value, updatedAt = Date.now()) {
    this.database.prepare(`
      INSERT INTO app_store (name, value_json, revision, updated_at)
      VALUES (?, ?, 1, ?)
      ON CONFLICT(name) DO UPDATE SET
        value_json = excluded.value_json,
        revision = app_store.revision + 1,
        updated_at = excluded.updated_at
    `).run(name, value, updatedAt)
    return updatedAt
  }

  async read(name) {
    this.assertName(name)
    const row = this.database.prepare('SELECT value_json FROM app_store WHERE name = ?').get(name)
    return row ? JSON.parse(row.value_json) : null
  }

  async write(name, data) {
    this.assertName(name)
    const value = this.serialize(data)
    const updatedAt = Date.now()
    this.database.exec('BEGIN IMMEDIATE')
    try {
      this.upsert(name, value, updatedAt)
      if (LIBRARY_STORES.has(name)) this.index.sync(name, data)
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }

    // Backups remain portable JSON archives and older VerseLuma releases can still read the data.
    await this.writeSnapshot(name, value, updatedAt)
    return true
  }

  async writeSnapshot(name, value, updatedAt) {
    const target = this.filePath(name)
    const temporary = `${target}.${process.pid}.tmp`
    await fs.promises.writeFile(temporary, JSON.stringify(JSON.parse(value), null, 1))
    await fs.promises.rename(temporary, target)
    const time = new Date(updatedAt)
    await fs.promises.utimes(target, time, time).catch(() => {})
  }

  async exportSnapshots() {
    const rows = this.database.prepare('SELECT name, value_json, updated_at FROM app_store ORDER BY name').all()
    await Promise.all(rows.map(row => this.writeSnapshot(row.name, row.value_json, Number(row.updated_at))))
  }

  async resetFromSnapshots() {
    this.database.exec('BEGIN IMMEDIATE')
    try {
      this.database.exec('DELETE FROM app_store')
      this.importLegacySnapshots()
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
    this.rebuildIndex()
  }

  info() {
    const version = this.database.prepare('SELECT MAX(version) AS version FROM schema_migrations').get()
    const rows = this.database.prepare('SELECT name, revision FROM app_store ORDER BY name').all()
    return {
      schemaVersion: Number(version.version || 0),
      stores: rows.length,
      revisions: Object.fromEntries(rows.map(row => [row.name, Number(row.revision)])),
      library: this.index.counts()
    }
  }

  close() {
    this.database.close()
  }
}

module.exports = { DATABASE_NAME, MAX_STORE_BYTES, SCHEMA_VERSION, STORE_NAMES, SqliteStore }
