const fs = require('node:fs')
const path = require('node:path')
const { Readable } = require('node:stream')

const CONTENT_TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/webm', '.ogv': 'video/ogg'
}

// Parses a single HTTP byte range ("bytes=100-", "bytes=0-499", "bytes=-500") against a file size.
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim())
  if (!match || (!match[1] && !match[2])) return null
  let start
  let end
  if (!match[1]) {
    start = Math.max(0, size - Number(match[2]))
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  }
  if (start > end || start >= size) return { unsatisfiable: true }
  return { start, end }
}

// Streams a local file as a fetch Response, honouring Range requests so videos can play and seek.
async function fileResponse(request, filePath) {
  const { size } = await fs.promises.stat(filePath)
  const headers = {
    'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*'
  }
  const range = request.headers.get('range') ? parseRange(request.headers.get('range'), size) : null
  if (range?.unsatisfiable) {
    return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } })
  }
  if (range) {
    const body = Readable.toWeb(fs.createReadStream(filePath, { start: range.start, end: range.end }))
    return new Response(body, {
      status: 206,
      headers: { ...headers, 'Content-Length': String(range.end - range.start + 1), 'Content-Range': `bytes ${range.start}-${range.end}/${size}` }
    })
  }
  return new Response(Readable.toWeb(fs.createReadStream(filePath)), { status: 200, headers: { ...headers, 'Content-Length': String(size) } })
}

module.exports = { fileResponse, parseRange }
