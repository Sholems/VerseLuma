// Backup and restore of everything the church has set up: songs, services, announcements, history, settings,
// imported Bibles, backgrounds and service media. A backup is one file in the standard TAR format (so any
// archive tool, including Windows' own tar.exe, can open it), written and read as a stream so large videos never
// have to fit in memory.
const fs = require('node:fs')
const path = require('node:path')
const { once } = require('node:events')

const MANIFEST = 'verseluma-backup.json'
const LOCAL_SETTINGS = 'local-settings.json'
const BACKUP_STORES = ['songs', 'services', 'announcements', 'history', 'settings', 'usage']
const BACKUP_FOLDERS = ['bibles', 'backgrounds', 'media']
const MEDIA_FOLDERS = new Set(['backgrounds', 'media'])
const SAFE_FILE = /^[\w][\w.-]{0,98}$/
const BLOCK = 512
const MAX_ENTRY_BYTES = 8 ** 11 - 1 // the largest size a plain TAR header can hold (about 8 GB)
const MAX_METADATA_BYTES = 1024 * 1024

// Only these names may come out of a backup, so a damaged or hostile file cannot write anywhere else.
function allowedEntry(name) {
  if (name === MANIFEST || name === LOCAL_SETTINGS) return true
  if (BACKUP_STORES.some(store => name === `${store}.json`)) return true
  const [folder, file, extra] = name.split('/')
  return extra === undefined && BACKUP_FOLDERS.includes(folder) && SAFE_FILE.test(file || '')
}

function octal(value, length) {
  return value.toString(8).padStart(length - 1, '0') + '\0'
}

function tarHeader(name, size, mtime = new Date()) {
  const header = Buffer.alloc(BLOCK)
  const nameBytes = Buffer.from(name, 'utf8')
  if (nameBytes.length > 100) throw new Error(`The file name ${name} is too long for a backup.`)
  if (size > MAX_ENTRY_BYTES) throw new Error(`${name} is too large to back up.`)
  nameBytes.copy(header, 0)
  header.write(octal(0o644, 8), 100, 'ascii')
  header.write(octal(0, 8), 108, 'ascii')
  header.write(octal(0, 8), 116, 'ascii')
  header.write(octal(size, 12), 124, 'ascii')
  header.write(octal(Math.floor(mtime.getTime() / 1000), 12), 136, 'ascii')
  header.write('        ', 148, 'ascii')
  header.write('0', 156, 'ascii')
  header.write('ustar\0', 257, 'ascii')
  header.write('00', 263, 'ascii')
  let sum = 0
  for (const byte of header) sum += byte
  header.write(octal(sum, 7) + ' ', 148, 'ascii')
  return header
}

function parseHeader(block) {
  if (block.every(byte => byte === 0)) return null
  const text = (start, length) => block.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '')
  let sum = 0
  for (let index = 0; index < BLOCK; index++) sum += index >= 148 && index < 156 ? 32 : block[index]
  if (parseInt(text(148, 8).trim(), 8) !== sum) throw new Error('This backup file is damaged.')
  const prefix = text(345, 155)
  const name = text(0, 100)
  const size = parseInt(text(124, 12).trim() || '0', 8)
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_ENTRY_BYTES) throw new Error('This backup file is damaged.')
  return { name: prefix ? `${prefix}/${name}` : name, size, type: text(156, 1) || '0' }
}

// Lists every file in a backup with where its contents start.
async function readEntries(file) {
  const handle = await fs.promises.open(file, 'r')
  try {
    const { size: total } = await handle.stat()
    const entries = []
    const names = new Set()
    const block = Buffer.alloc(BLOCK)
    let offset = 0
    while (offset + BLOCK <= total) {
      await handle.read(block, 0, BLOCK, offset)
      const header = parseHeader(block)
      if (!header) break
      const nextOffset = offset + BLOCK + Math.ceil(header.size / BLOCK) * BLOCK
      if (nextOffset > total || names.has(header.name)) throw new Error('This backup file is damaged.')
      names.add(header.name)
      entries.push({ ...header, offset: offset + BLOCK })
      offset = nextOffset
    }
    return entries
  } finally {
    await handle.close()
  }
}

async function readEntryText(file, entry) {
  if (entry.size > MAX_METADATA_BYTES) throw new Error('This backup file contains metadata that is too large.')
  const handle = await fs.promises.open(file, 'r')
  try {
    const buffer = Buffer.alloc(entry.size)
    await handle.read(buffer, 0, entry.size, entry.offset)
    return buffer.toString('utf8')
  } finally {
    await handle.close()
  }
}

function countItems(json) {
  try {
    const value = JSON.parse(json)
    if (Array.isArray(value)) return value.length
    if (Array.isArray(value?.services)) return value.services.length
    if (Array.isArray(value?.items)) return value.items.length
    return value && typeof value === 'object' ? Object.keys(value).length : 0
  } catch {
    return 0
  }
}

// What would go into a backup, and how big it would be.
async function planBackup(userData, { includeMedia = true } = {}) {
  const files = []
  for (const store of BACKUP_STORES) {
    const source = path.join(userData, `${store}.json`)
    const stats = await fs.promises.stat(source).catch(() => null)
    if (stats?.isFile()) files.push({ name: `${store}.json`, source, size: stats.size })
  }
  for (const folder of BACKUP_FOLDERS) {
    if (!includeMedia && MEDIA_FOLDERS.has(folder)) continue
    const directory = path.join(userData, folder)
    const names = await fs.promises.readdir(directory).catch(() => [])
    for (const name of names.sort()) {
      if (!SAFE_FILE.test(name)) continue
      const source = path.join(directory, name)
      const stats = await fs.promises.stat(source).catch(() => null)
      if (stats?.isFile()) files.push({ name: `${folder}/${name}`, source, size: stats.size })
    }
  }
  const mediaBytes = files.filter(file => MEDIA_FOLDERS.has(file.name.split('/')[0])).reduce((sum, file) => sum + file.size, 0)
  return { files, bytes: files.reduce((sum, file) => sum + file.size, 0), mediaBytes }
}

async function describeContents(userData, files) {
  const read = async name => fs.promises.readFile(path.join(userData, name), 'utf8').catch(() => '')
  const bibleIndex = files.some(file => file.name === 'bibles/library.json') ? countItems(await read('bibles/library.json')) : 0
  return {
    songs: countItems(await read('songs.json')),
    services: countItems(await read('services.json')),
    bibles: bibleIndex,
    backgrounds: files.filter(file => file.name.startsWith('backgrounds/') && file.name !== 'backgrounds/library.json').length,
    media: files.filter(file => file.name.startsWith('media/')).length
  }
}

async function createBackup(userData, target, { includeMedia = true, localSettings = {}, appVersion = '', onProgress = () => {} } = {}) {
  const plan = await planBackup(userData, { includeMedia })
  const manifest = {
    format: 1,
    app: 'VerseLuma',
    appVersion,
    createdAt: new Date().toISOString(),
    includesMedia: includeMedia,
    contents: await describeContents(userData, plan.files),
    bytes: plan.bytes
  }
  const partial = `${target}.part`
  const output = fs.createWriteStream(partial)
  const write = async chunk => { if (!output.write(chunk)) await once(output, 'drain') }
  const padding = size => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK)
  const writeBuffer = async (name, buffer) => {
    await write(tarHeader(name, buffer.length))
    await write(buffer)
    await write(padding(buffer.length))
  }
  try {
    await writeBuffer(MANIFEST, Buffer.from(JSON.stringify(manifest, null, 1)))
    await writeBuffer(LOCAL_SETTINGS, Buffer.from(JSON.stringify(localSettings || {})))
    let done = 0
    for (const file of plan.files) {
      // Files are read as they are written; a file that changed size in between is written as it is now.
      const stats = await fs.promises.stat(file.source)
      await write(tarHeader(file.name, stats.size, stats.mtime))
      let written = 0
      for await (const chunk of fs.createReadStream(file.source, { end: Math.max(0, stats.size - 1) })) {
        const piece = written + chunk.length > stats.size ? chunk.subarray(0, stats.size - written) : chunk
        await write(piece)
        written += piece.length
        done += piece.length
        onProgress(plan.bytes ? Math.min(99, Math.floor(done * 100 / plan.bytes)) : 99)
      }
      if (written < stats.size) await write(Buffer.alloc(stats.size - written))
      await write(padding(stats.size))
    }
    await write(Buffer.alloc(BLOCK * 2))
    output.end()
    await once(output, 'close')
    await fs.promises.rename(partial, target)
    onProgress(100)
    return manifest
  } catch (error) {
    output.destroy()
    await fs.promises.rm(partial, { force: true })
    throw error
  }
}

async function readBackupManifest(file) {
  const entries = await readEntries(file)
  const entry = entries.find(item => item.name === MANIFEST)
  if (!entry) throw new Error('This is not a VerseLuma backup file.')
  const manifest = JSON.parse(await readEntryText(file, entry))
  if (manifest.app !== 'VerseLuma' || manifest.format !== 1) throw new Error('This backup was made by a different program or a newer version of VerseLuma.')
  return manifest
}

// Restores a backup in place of the current data. What was there before is moved aside first (not deleted), so
// a restore can be undone by hand if it was a mistake.
async function restoreBackup(userData, file, { onProgress = () => {} } = {}) {
  const manifest = await readBackupManifest(file)
  const entries = (await readEntries(file)).filter(entry => entry.type === '0' || entry.type === '')
  for (const entry of entries) if (!allowedEntry(entry.name)) throw new Error(`This backup contains an unexpected file (${entry.name}), so it was not restored.`)

  const staging = await fs.promises.mkdtemp(path.join(userData, 'restore-'))
  const safety = await fs.promises.mkdtemp(path.join(userData, 'before-restore-'))
  let localSettings = {}
  const movedAside = []
  const installed = []
  try {
    const total = entries.reduce((sum, entry) => sum + entry.size, 0)
    let done = 0
    for (const entry of entries) {
      if (entry.name === MANIFEST) continue
      if (entry.name === LOCAL_SETTINGS) {
        try { localSettings = JSON.parse(await readEntryText(file, entry)) } catch {}
        continue
      }
      const target = path.join(staging, ...entry.name.split('/'))
      await fs.promises.mkdir(path.dirname(target), { recursive: true })
      const output = fs.createWriteStream(target)
      if (entry.size) {
        for await (const chunk of fs.createReadStream(file, { start: entry.offset, end: entry.offset + entry.size - 1 })) {
          if (!output.write(chunk)) await once(output, 'drain')
          done += chunk.length
          onProgress(total ? Math.min(99, Math.floor(done * 100 / total)) : 99)
        }
      }
      output.end()
      await once(output, 'close')
    }

    // Swap the restored data in. Media folders are only replaced when the backup included them.
    const replaced = [...BACKUP_STORES.map(store => `${store}.json`), ...BACKUP_FOLDERS.filter(folder => manifest.includesMedia || !MEDIA_FOLDERS.has(folder))]
    for (const name of replaced) {
      const current = path.join(userData, name)
      if (fs.existsSync(current)) {
        await fs.promises.rename(current, path.join(safety, name))
        movedAside.push(name)
      }
      const restored = path.join(staging, name)
      if (fs.existsSync(restored)) {
        await fs.promises.rename(restored, current)
        installed.push(name)
      }
    }
    // The session on screen belongs to this computer's last service, not the backup's.
    await fs.promises.rm(path.join(userData, 'session.json'), { force: true })
    onProgress(100)
    return { manifest, localSettings, safetyFolder: safety }
  } catch (error) {
    for (const name of installed.reverse()) await fs.promises.rm(path.join(userData, name), { recursive: true, force: true }).catch(() => {})
    for (const name of movedAside.reverse()) {
      const saved = path.join(safety, name)
      if (fs.existsSync(saved)) await fs.promises.rename(saved, path.join(userData, name)).catch(() => {})
    }
    await fs.promises.rm(safety, { recursive: true, force: true }).catch(() => {})
    throw error
  } finally {
    await fs.promises.rm(staging, { recursive: true, force: true })
  }
}

module.exports = { createBackup, readBackupManifest, restoreBackup, planBackup, readEntries, allowedEntry, tarHeader, BACKUP_STORES, BACKUP_FOLDERS }
