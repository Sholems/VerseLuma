const DEFAULT_UPDATE_MANIFEST_URL = process.env.VERSELUMA_UPDATE_MANIFEST_URL || 'https://verseluma.sholemsreal.workers.dev/releases/latest.json'

function versionParts(version) {
  return String(version || '').trim().replace(/^v/i, '').split(/[.-]/).map(part => {
    const number = Number.parseInt(part.replace(/\D.*/, ''), 10)
    return Number.isFinite(number) ? number : 0
  }).slice(0, 4)
}

function compareVersions(left, right) {
  const a = versionParts(left)
  const b = versionParts(right)
  const length = Math.max(a.length, b.length, 3)
  for (let index = 0; index < length; index++) {
    const delta = (a[index] || 0) - (b[index] || 0)
    if (delta) return delta < 0 ? -1 : 1
  }
  return 0
}

function text(value, limit = 500) {
  return String(value || '').trim().slice(0, limit)
}

function normalizeUpdateManifest(manifest, currentVersion) {
  const input = manifest && typeof manifest === 'object' ? manifest : {}
  const scoped = input.windows && typeof input.windows === 'object' ? { ...input, ...input.windows } : input
  const latestVersion = text(scoped.version || scoped.latestVersion, 40)
  const storeUrl = text(scoped.storeUrl || scoped.microsoftStoreUrl, 500)
  const downloadUrl = text(scoped.downloadUrl || scoped.url, 500)
  const releaseNotes = Array.isArray(scoped.notes) ? scoped.notes.map(item => text(item, 240)).filter(Boolean).join('\n') : text(scoped.notes || scoped.releaseNotes, 2000)
  const updateAvailable = Boolean(latestVersion) && compareVersions(currentVersion, latestVersion) < 0
  return {
    currentVersion,
    latestVersion,
    updateAvailable,
    mandatory: scoped.mandatory === true,
    releaseDate: text(scoped.releaseDate || scoped.publishedAt, 80),
    releaseNotes,
    storeUrl,
    downloadUrl,
    url: storeUrl || downloadUrl
  }
}

async function checkForUpdates({ currentVersion, manifestUrl = DEFAULT_UPDATE_MANIFEST_URL, fetchImpl = globalThis.fetch, timeoutMs = 8000 } = {}) {
  if (!currentVersion) throw new Error('The current app version is unknown.')
  if (!fetchImpl) throw new Error('This version of Windows cannot check for updates from the app.')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(manifestUrl, { headers: { Accept: 'application/json' }, signal: controller.signal })
    if (!response.ok) throw new Error(`Update check failed (${response.status}).`)
    const manifest = await response.json()
    return { ...normalizeUpdateManifest(manifest, currentVersion), manifestUrl, checkedAt: new Date().toISOString() }
  } finally {
    clearTimeout(timer)
  }
}

module.exports = { DEFAULT_UPDATE_MANIFEST_URL, compareVersions, normalizeUpdateManifest, checkForUpdates }
