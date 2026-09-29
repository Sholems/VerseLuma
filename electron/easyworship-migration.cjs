const fs = require('node:fs')
const path = require('node:path')
const { readEasyWorshipSongs } = require('./easyworship-songs.cjs')

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'])
const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.m4v', '.webm', '.ogv', '.mpeg', '.mpg', '.wmv', '.avi', '.mkv'])

function walk(directory, { maxDepth = 9, limit = 10_000 } = {}) {
  const files = []
  const visit = (current, depth) => {
    if (depth > maxDepth || files.length >= limit) return
    let entries = []
    try { entries = fs.readdirSync(current, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (files.length >= limit) break
      const target = path.join(current, entry.name)
      if (entry.isDirectory()) visit(target, depth + 1)
      else if (entry.isFile()) files.push(target)
    }
  }
  visit(directory, 0)
  return files
}

function profileRootFor(songsDb, boundary) {
  let current = path.dirname(songsDb)
  const resolvedBoundary = path.resolve(boundary)
  while (true) {
    const relative = path.relative(resolvedBoundary, current)
    if (relative.startsWith('..') || path.isAbsolute(relative)) break
    if (fs.existsSync(path.join(current, 'Resources'))) return current
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return resolvedBoundary
}

function resourceKind(filePath) {
  const extension = path.extname(filePath).toLowerCase()
  if (IMAGE_EXTENSIONS.has(extension)) return 'image'
  if (VIDEO_EXTENSIONS.has(extension)) return 'video'
  return null
}

function collectResourceFiles(profileRoot) {
  const resources = path.join(profileRoot, 'Resources')
  return walk(resources, { maxDepth: 8 }).map(filePath => ({ path: filePath, kind: resourceKind(filePath) })).filter(file => file.kind)
}

function findEasyWorshipProfiles(root) {
  if (!root || !fs.existsSync(root)) return []
  const songsDatabases = walk(root).filter(file => path.basename(file).toLowerCase() === 'songs.db' && fs.existsSync(path.join(path.dirname(file), 'SongWords.db')))
  return songsDatabases.map(songsDb => {
    const profileRoot = profileRootFor(songsDb, root)
    const resources = collectResourceFiles(profileRoot)
    let songCount = 0
    let error = ''
    try { songCount = readEasyWorshipSongs(songsDb).length } catch (caught) { error = caught.message }
    return {
      id: songsDb,
      name: path.basename(profileRoot) || 'EasyWorship profile',
      profileRoot,
      songsDb,
      songCount,
      resourceCount: resources.length,
      imageCount: resources.filter(file => file.kind === 'image').length,
      videoCount: resources.filter(file => file.kind === 'video').length,
      error
    }
  })
}

module.exports = { collectResourceFiles, findEasyWorshipProfiles, resourceKind }
