// Normalized tables and full-text search over the church's library, kept in step with the stores the operator
// window saves (songs, services, announcements, scripture history, song usage). The stores remain the source of
// truth; these tables are rebuilt from them whenever needed, so they can never drift out of date for long.
const INDEX_VERSION = 1
const LIBRARY_STORES = new Set(['songs', 'services', 'announcements', 'history', 'usage'])
const KINDS = ['song', 'service', 'template', 'item', 'announcement', 'scripture']

const text = value => (value === undefined || value === null ? '' : String(value))
// Lyrics without chord marks or section labels, for searching.
const plainLyrics = lyrics => text(lyrics).replace(/\[[^\]\n]{1,16}\]/g, '').replace(/^\s*\[?(verse|chorus|refrain|bridge|pre-?chorus|tag|intro|outro|ending)[^\n]*$/gim, ' ')

class LibraryIndex {
  constructor(database) {
    this.database = database
    this.migrate()
  }

  migrate() {
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS library_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS songs (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, copyright TEXT NOT NULL, ccli TEXT NOT NULL,
        song_key TEXT NOT NULL, collection TEXT NOT NULL, lyrics TEXT NOT NULL, arrangement TEXT NOT NULL,
        look_id TEXT NOT NULL, built_in INTEGER NOT NULL, public_domain INTEGER NOT NULL, updated_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS services (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, service_date TEXT NOT NULL, start_time TEXT NOT NULL, notes TEXT NOT NULL,
        is_template INTEGER NOT NULL, is_current INTEGER NOT NULL, item_count INTEGER NOT NULL, updated_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS service_items (
        service_id TEXT NOT NULL, position INTEGER NOT NULL, id TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL,
        ref_id TEXT NOT NULL, planned_minutes INTEGER, PRIMARY KEY (service_id, position)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS announcements (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS scripture_history (
        day TEXT NOT NULL, position INTEGER NOT NULL, reference TEXT NOT NULL, translation TEXT NOT NULL, abbreviation TEXT NOT NULL,
        service_name TEXT NOT NULL, shown_at TEXT NOT NULL, PRIMARY KEY (day, position)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS song_usage (
        day TEXT NOT NULL, song_id TEXT NOT NULL, title TEXT NOT NULL, ccli TEXT NOT NULL, service_name TEXT NOT NULL,
        PRIMARY KEY (day, song_id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS song_usage_song ON song_usage (song_id);
      CREATE VIRTUAL TABLE IF NOT EXISTS library_search USING fts5(
        kind UNINDEXED, ref UNINDEXED, parent UNINDEXED, title, body,
        tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3'
      );
    `)
  }

  // Brings every table up to date from the stores; store(name) returns a store's saved value.
  rebuild(store) {
    for (const name of LIBRARY_STORES) this.sync(name, store(name))
    this.database.prepare('INSERT INTO library_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run('version', String(INDEX_VERSION))
  }

  needsRebuild() {
    const row = this.database.prepare("SELECT value FROM library_meta WHERE key = 'version'").get()
    return Number(row?.value) !== INDEX_VERSION
  }

  // Called inside the store's write transaction, so the tables and the store always change together.
  sync(name, data) {
    if (name === 'songs') this.syncSongs(Array.isArray(data) ? data : [])
    else if (name === 'services') this.syncServices(data && typeof data === 'object' ? data : {})
    else if (name === 'announcements') this.syncAnnouncements(Array.isArray(data) ? data : [])
    else if (name === 'history') this.syncHistory(data && typeof data === 'object' ? data : {})
    else if (name === 'usage') this.syncUsage(Array.isArray(data?.entries) ? data.entries : [])
  }

  clearSearch(kinds) {
    const remove = this.database.prepare('DELETE FROM library_search WHERE kind = ?')
    for (const kind of kinds) remove.run(kind)
  }

  // Songs change one at a time, so only the ones that changed are rewritten.
  syncSongs(songs) {
    const existing = new Map(this.database.prepare('SELECT id, updated_at FROM songs').all().map(row => [row.id, row.updated_at]))
    const upsert = this.database.prepare(`INSERT INTO songs (id, title, author, copyright, ccli, song_key, collection, lyrics, arrangement, look_id, built_in, public_domain, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, author = excluded.author, copyright = excluded.copyright, ccli = excluded.ccli,
        song_key = excluded.song_key, collection = excluded.collection, lyrics = excluded.lyrics, arrangement = excluded.arrangement,
        look_id = excluded.look_id, built_in = excluded.built_in, public_domain = excluded.public_domain, updated_at = excluded.updated_at`)
    const removeSong = this.database.prepare('DELETE FROM songs WHERE id = ?')
    const removeSearch = this.database.prepare("DELETE FROM library_search WHERE kind = 'song' AND ref = ?")
    const addSearch = this.database.prepare("INSERT INTO library_search (kind, ref, parent, title, body) VALUES ('song', ?, '', ?, ?)")
    const seen = new Set()
    for (const song of songs) {
      if (!song?.id || seen.has(song.id)) continue
      seen.add(song.id)
      const updatedAt = text(song.updatedAt)
      if (existing.get(song.id) === updatedAt) continue
      upsert.run(song.id, text(song.title), text(song.author), text(song.copyright), text(song.ccli), text(song.key), text(song.collection), text(song.lyrics),
        JSON.stringify(Array.isArray(song.arrangement) ? song.arrangement : []), text(song.lookId), song.builtIn ? 1 : 0, song.publicDomain ? 1 : 0, updatedAt)
      removeSearch.run(song.id)
      addSearch.run(song.id, text(song.title), `${text(song.author)} ${text(song.ccli)} ${text(song.collection)} ${plainLyrics(song.lyrics)}`)
    }
    for (const id of existing.keys()) {
      if (seen.has(id)) continue
      removeSong.run(id)
      removeSearch.run(id)
    }
  }

  syncServices(value) {
    this.database.exec('DELETE FROM services; DELETE FROM service_items;')
    this.clearSearch(['service', 'template', 'item'])
    const addService = this.database.prepare('INSERT OR REPLACE INTO services (id, name, service_date, start_time, notes, is_template, is_current, item_count, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const addItem = this.database.prepare('INSERT OR REPLACE INTO service_items (service_id, position, id, type, title, ref_id, planned_minutes) VALUES (?, ?, ?, ?, ?, ?, ?)')
    const addSearch = this.database.prepare('INSERT INTO library_search (kind, ref, parent, title, body) VALUES (?, ?, ?, ?, ?)')
    const groups = [[value.services, 0], [value.templates, 1]]
    for (const [list, isTemplate] of groups) {
      for (const service of Array.isArray(list) ? list : []) {
        if (!service?.id) continue
        const items = Array.isArray(service.items) ? service.items : []
        addService.run(service.id, text(service.name), text(service.date), text(service.startTime), text(service.notes), isTemplate, service.id === value.currentId ? 1 : 0, items.length, text(service.updatedAt))
        const titles = []
        items.forEach((item, position) => {
          const title = text(item.title || item.parsed?.reference)
          addItem.run(service.id, position, text(item.id), text(item.type), title, text(item.songId || item.files?.[0] || ''), Number.isFinite(Number(item.plannedMinutes)) ? Number(item.plannedMinutes) : null)
          titles.push(title)
          // Text slides, points, giving and media can be found on their own, and open in their service.
          if (!isTemplate && ['text', 'points', 'giving', 'connect', 'media'].includes(item.type) && item.id) {
            addSearch.run('item', item.id, service.id, title || text(item.type), `${text(item.body)} ${text(service.name)} ${item.type === 'media' ? 'media picture video' : ''}`)
          }
        })
        addSearch.run(isTemplate ? 'template' : 'service', service.id, '', text(service.name), `${text(service.notes)} ${text(service.date)} ${titles.join(' ')}`)
      }
    }
  }

  syncAnnouncements(list) {
    this.database.exec('DELETE FROM announcements')
    this.clearSearch(['announcement'])
    const add = this.database.prepare('INSERT OR REPLACE INTO announcements (id, title, body) VALUES (?, ?, ?)')
    const addSearch = this.database.prepare("INSERT INTO library_search (kind, ref, parent, title, body) VALUES ('announcement', ?, '', ?, ?)")
    for (const item of list) {
      if (!item?.id) continue
      add.run(item.id, text(item.title), text(item.text ?? item.body))
      addSearch.run(item.id, text(item.title) || text(item.text).slice(0, 60), text(item.text ?? item.body))
    }
  }

  syncHistory(days) {
    this.database.exec('DELETE FROM scripture_history')
    this.clearSearch(['scripture'])
    const add = this.database.prepare('INSERT OR REPLACE INTO scripture_history (day, position, reference, translation, abbreviation, service_name, shown_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    const addSearch = this.database.prepare("INSERT INTO library_search (kind, ref, parent, title, body) VALUES ('scripture', ?, ?, ?, ?)")
    for (const [day, entry] of Object.entries(days)) {
      const items = Array.isArray(entry?.items) ? entry.items : []
      items.forEach((item, position) => {
        add.run(day, position, text(item.reference), text(item.translation), text(item.abbreviation), text(entry.serviceName), text(item.time))
        addSearch.run(`${day}#${position}`, day, text(item.reference), `${text(item.abbreviation)} ${text(entry.serviceName)} ${day}`)
      })
    }
  }

  syncUsage(entries) {
    this.database.exec('DELETE FROM song_usage')
    const add = this.database.prepare('INSERT OR IGNORE INTO song_usage (day, song_id, title, ccli, service_name) VALUES (?, ?, ?, ?, ?)')
    for (const entry of entries) {
      if (!entry?.date || !entry.songId) continue
      add.run(entry.date, entry.songId, text(entry.title), text(entry.ccli), text(entry.service))
    }
  }

  // Search as you type: every word must match the start of a word somewhere, titles count most, and songs
  // the church sings often rank higher.
  search(query, { limit = 30, kinds = KINDS } = {}) {
    const words = text(query).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[\p{L}\p{N}]+/gu) || []
    if (!words.length) return []
    const match = words.slice(0, 8).map(word => `"${word}"*`).join(' AND ')
    const wanted = kinds.filter(kind => KINDS.includes(kind))
    if (!wanted.length) return []
    const rows = this.database.prepare(`
      SELECT s.kind, s.ref, s.parent, s.title, snippet(library_search, 4, '[', ']', '…', 10) AS snippet,
        bm25(library_search, 0, 0, 0, 6.0, 1.0) - COALESCE((SELECT COUNT(*) FROM song_usage u WHERE s.kind = 'song' AND u.song_id = s.ref), 0) * 0.35 AS score
      FROM library_search s
      WHERE library_search MATCH ? AND s.kind IN (${wanted.map(() => '?').join(', ')})
      ORDER BY score LIMIT ?
    `).all(match, ...wanted, Math.max(1, Math.min(200, Number(limit) || 30)))
    return rows.map(row => ({ kind: row.kind, id: row.ref, parent: row.parent || null, title: row.title, snippet: row.snippet }))
  }

  counts() {
    const count = table => Number(this.database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count)
    return { songs: count('songs'), services: count('services'), announcements: count('announcements'), scriptures: count('scripture_history'), songUses: count('song_usage') }
  }
}

module.exports = { LibraryIndex, LIBRARY_STORES, INDEX_VERSION }
