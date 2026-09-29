const { findEasyWorshipProfiles } = require('./easyworship-migration.cjs')
const { readEasyWorshipSongs } = require('./easyworship-songs.cjs')

function handleRequest({ action, payload = {} } = {}) {
  if (action === 'scan') return findEasyWorshipProfiles(payload.root)
  if (action === 'songs') return readEasyWorshipSongs(payload.songsDb)
  throw new Error(`Unknown EasyWorship worker action: ${action || 'missing'}`)
}

if (process.parentPort) {
  process.parentPort.on('message', ({ data }) => {
    const { id } = data || {}
    try {
      process.parentPort.postMessage({ id, result: handleRequest(data) })
    } catch (error) {
      process.parentPort.postMessage({ id, error: { message: error.message, code: error.code || '' } })
    }
  })
}

module.exports = { handleRequest }
