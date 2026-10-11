const { app, BrowserWindow, clipboard, dialog, ipcMain, protocol, screen, session, shell, utilityProcess } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { fileURLToPath } = require('node:url')
const { BackgroundLibrary, IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, CONVERT_VIDEO_EXTENSIONS } = require('./background-library.cjs')
const { fileResponse } = require('./file-response.cjs')
const { BibleLibrary } = require('./bible-library.cjs')
const { SqliteStore } = require('./sqlite-store.cjs')
const { describeDisplays, pickDisplay } = require('./screens.cjs')
const { collectResourceFiles } = require('./easyworship-migration.cjs')
const { PresentationServer } = require('./web-server.cjs')
const { NdiOutput } = require('./ndi-output.cjs')
const { MediaStore, exportPowerPoint, importKind, IMAGE_EXTENSIONS: MEDIA_IMAGE_EXTENSIONS, VIDEO_EXTENSIONS: MEDIA_VIDEO_EXTENSIONS } = require('./media-store.cjs')
const { OfflineSpeechService } = require('./offline-speech.cjs')
const { DeepgramSpeechService } = require('./deepgram-speech.cjs')
const { AppLogger } = require('./app-logger.cjs')
const { readSongSources } = require('./song-import.cjs')
const { createBackup, planBackup, readBackupManifest, restoreBackup } = require('./backup.cjs')
const { UtilityClient } = require('./utility-client.cjs')
const { DEFAULT_UPDATE_MANIFEST_URL, checkForUpdates } = require('./update-check.cjs')
const { STORE_PAGE, isStorePackage, runStoreStep } = require('./store-update.cjs')

const MEDIA_SCHEME = 'sw-media'
const OUTPUT_CONTROL_ACTIONS = new Set(['next', 'previous', 'black', 'clear', 'logo'])

// Imported background pictures and videos are served from the app's data folder under sw-media://backgrounds/.
protocol.registerSchemesAsPrivileged([
  { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
])

// Copies a folder, skipping anything that cannot be read (such as files an older copy of the app has locked).
function copyFolder(source, target) {
  fs.mkdirSync(target, { recursive: true })
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (/^(Singleton|lockfile$|LOCK$|running\.flag$)/.test(entry.name)) continue
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)
    try {
      if (entry.isDirectory()) copyFolder(from, to)
      else fs.copyFileSync(from, to)
    } catch {}
  }
}

// Automated tests run the app against a throwaway data folder instead of the operator's real settings.
// VerseLuma used to be called Spoken Word Presenter: the first time it starts, it brings that data across
// (settings, songs, services, imported Bibles, backgrounds, media and the speech model cache).
if (process.env.SPOKEN_WORD_USER_DATA) {
  app.setPath('userData', process.env.SPOKEN_WORD_USER_DATA)
} else {
  const dataFolder = path.join(app.getPath('appData'), 'VerseLuma')
  const previousFolder = path.join(app.getPath('appData'), 'spoken-word-presenter')
  if (!fs.existsSync(dataFolder) && fs.existsSync(previousFolder)) {
    try { copyFolder(previousFolder, dataFolder) } catch {}
  }
  app.setPath('userData', dataFolder)
}
app.setName('VerseLuma')

// Two copies sharing one data folder would fight over the speech model and the projector, so opening the app
// again brings the running copy to the front instead.
const isFirstInstance = app.requestSingleInstanceLock()
if (!isFirstInstance) app.quit()
app.on('second-instance', () => {
  if (!operatorWindow) return
  if (operatorWindow.isMinimized()) operatorWindow.restore()
  operatorWindow.focus()
})

const PRELOAD_PATH = path.join(__dirname, 'preload.cjs')
const DIST_PATH = path.resolve(__dirname, '..', 'dist')
const APP_ICON_PATH = path.resolve(__dirname, '..', 'build', 'icon.png')
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

let operatorWindow = null
let outputWindow = null
let stageWindow = null
let streamWindow = null
// Key and fill: the lower third over black (fill) and its white-on-black matte (key), for hardware switchers.
const keyFillWindows = { fill: null, key: null }
let currentPayload = null
let stagePayload = null
let speechService = null
let deepgramService = null
let backgroundLibrary = null
let bibleLibrary = null
let dataStore = null
let easyWorshipWorker = null
let webServer = null
let mediaStore = null
let logger = { info() {}, error() {} }
let ndiOutput = null
// Set when the app did not quit normally last time (a power cut or crash), so the operator window can recover.
let wasRunning = false

function isTrustedRendererUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol === 'file:') {
      const requestedPath = path.resolve(fileURLToPath(url))
      return requestedPath === DIST_PATH || requestedPath.startsWith(`${DIST_PATH}${path.sep}`)
    }
    if (!DEV_SERVER_URL) return false
    return url.origin === new URL(DEV_SERVER_URL).origin
  } catch {
    return false
  }
}

function configurePermissions() {
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    const requestingUrl = details.requestingUrl || webContents?.getURL() || requestingOrigin
    // The microphone, and MIDI controllers (without system-exclusive messages) for running the service.
    if (permission === 'midi') return isTrustedRendererUrl(requestingUrl)
    return permission === 'media' && details.mediaType === 'audio' && isTrustedRendererUrl(requestingUrl)
  })

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details.requestingUrl || webContents.getURL()
    const audioOnly = details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio'
    if (permission === 'midi') return callback(isTrustedRendererUrl(requestingUrl))
    callback(permission === 'media' && audioOnly && isTrustedRendererUrl(requestingUrl))
  })
}

function registerMediaProtocol() {
  protocol.handle(MEDIA_SCHEME, async request => {
    const url = new URL(request.url)
    const fileName = decodeURIComponent(url.pathname.slice(1))
    const filePath = url.hostname === 'backgrounds' ? backgroundLibrary.resolve(fileName)
      : url.hostname === 'media' ? mediaStore.resolve(fileName)
        : null
    if (!filePath) return new Response('Not found', { status: 404 })
    try {
      return await fileResponse(request, filePath)
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

function fromOperator(event) {
  return event.sender === operatorWindow?.webContents
}

function registerBackgroundHandlers() {
  const easyWorshipProfiles = new Map()
  const rememberEasyWorshipProfiles = profiles => {
    easyWorshipProfiles.clear()
    for (const profile of profiles) easyWorshipProfiles.set(path.resolve(profile.songsDb), profile)
    return profiles
  }

  ipcMain.handle('backgrounds:list', event => {
    if (!fromOperator(event)) throw new Error('Backgrounds are managed from the operator window.')
    return backgroundLibrary.list()
  })
  ipcMain.handle('backgrounds:import', async event => {
    if (!fromOperator(event)) throw new Error('Backgrounds are managed from the operator window.')
    const result = await dialog.showOpenDialog(operatorWindow, {
      title: 'Add background pictures or videos',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Pictures and videos', extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS, ...CONVERT_VIDEO_EXTENSIONS].map(extension => extension.slice(1)) }
      ]
    })
    if (result.canceled) return { backgrounds: await backgroundLibrary.list(), skipped: [], errors: [] }
    return backgroundLibrary.import(result.filePaths, { onProgress: progress => event.sender.send('media:progress', progress) })
  })
  ipcMain.handle('backgrounds:remove', (event, id) => {
    if (!fromOperator(event)) throw new Error('Backgrounds are managed from the operator window.')
    return backgroundLibrary.remove(id)
  })
  ipcMain.handle('bibles:list', event => {
    if (!fromOperator(event)) throw new Error('Bibles are managed from the operator window.')
    return bibleLibrary.list()
  })
  ipcMain.handle('bibles:load', (event, id) => {
    if (!fromOperator(event)) throw new Error('Bibles are managed from the operator window.')
    return bibleLibrary.load(id)
  })
  ipcMain.handle('bibles:import', async event => {
    if (!fromOperator(event)) throw new Error('Bibles are managed from the operator window.')
    const result = await dialog.showOpenDialog(operatorWindow, {
      title: 'Import a Bible version',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Bible files', extensions: ['ewb', 'xml', 'osis', 'usfm', 'sfm', 'txt', 'csv', 'tsv', 'json', 'bblx', 'mybible', 'sqlite3', 'sqlite'] },
        { name: 'All files', extensions: ['*'] }
      ]
    })
    if (result.canceled) return null
    return bibleLibrary.import(result.filePaths)
  })
  ipcMain.handle('bibles:rename', (event, id, details) => {
    if (!fromOperator(event)) throw new Error('Bibles are managed from the operator window.')
    return bibleLibrary.rename(id, details)
  })
  ipcMain.handle('bibles:remove', (event, id) => {
    if (!fromOperator(event)) throw new Error('Bibles are managed from the operator window.')
    return bibleLibrary.remove(id)
  })
  ipcMain.handle('easyworship:scan', async (event, requestedRoot) => {
    if (!fromOperator(event)) throw new Error('EasyWorship migration is managed from the operator window.')
    const root = requestedRoot || path.join(process.env.PUBLIC || path.parse(app.getPath('userData')).root, 'Documents', 'Softouch', 'Easyworship')
    return rememberEasyWorshipProfiles(await easyWorshipWorker.request('scan', { root }))
  })
  ipcMain.handle('easyworship:choose-folder', async event => {
    if (!fromOperator(event)) throw new Error('EasyWorship migration is managed from the operator window.')
    const result = await dialog.showOpenDialog(operatorWindow, { title: 'Choose the EasyWorship profile folder', properties: ['openDirectory'] })
    if (result.canceled) return null
    return { root: result.filePaths[0], profiles: rememberEasyWorshipProfiles(await easyWorshipWorker.request('scan', { root: result.filePaths[0] })) }
  })
  ipcMain.handle('easyworship:import-profile', async (event, songsDb, options = {}) => {
    if (!fromOperator(event)) throw new Error('EasyWorship migration is managed from the operator window.')
    const source = path.resolve(String(songsDb || ''))
    const profile = easyWorshipProfiles.get(source)
    if (!profile || path.basename(source).toLowerCase() !== 'songs.db' || !fs.existsSync(path.join(path.dirname(source), 'SongWords.db'))) throw new Error('Scan and choose a valid EasyWorship profile first.')
    const profileRoot = profile.profileRoot
    const result = { songs: [], mediaEntries: [], backgrounds: null, errors: [], resourceCount: 0 }
    if (options.songs !== false) result.songs = await easyWorshipWorker.request('songs', { songsDb: source })
    const resources = collectResourceFiles(profileRoot).slice(0, 2000)
    result.resourceCount = resources.length
    if (options.backgrounds) {
      const imported = await backgroundLibrary.import(resources.map(file => file.path), { onProgress: progress => event.sender.send('media:progress', progress) })
      result.backgrounds = imported.backgrounds
      result.errors.push(...imported.errors)
    }
    if (options.media) {
      for (const resource of resources) {
        const title = path.basename(resource.path, path.extname(resource.path)).slice(0, 80)
        try {
          const kind = importKind(resource.path)
          if (kind === 'image' || kind === 'video') result.mediaEntries.push({ kind, title, files: [await mediaStore.copyIn(resource.path)] })
          else if (kind === 'convert') result.mediaEntries.push({ kind: 'video', title, files: [await mediaStore.convertIn(resource.path, percent => event.sender.send('media:progress', { title, percent }))] })
        } catch (error) {
          result.errors.push(`${path.basename(resource.path)}: ${error.message}`)
        }
      }
    }
    return result
  })
  // Phones and streaming software. Remote buttons arrive in the operator window as keyboard actions.
  webServer = new PresentationServer({
    onControl: action => operatorWindow?.webContents.send('presenter:control', action),
    resolveLogo: file => mediaStore.resolve(file),
    resolveMedia: (kind, file) => kind === 'backgrounds' ? backgroundLibrary.resolve(file) : mediaStore.resolve(file),
    distPath: DIST_PATH,
    pinStore: {
      read: () => { try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'remote-pin.json'), 'utf8')).pin } catch { return null } },
      write: pin => { try { fs.writeFileSync(path.join(app.getPath('userData'), 'remote-pin.json'), JSON.stringify({ pin })) } catch {} }
    }
  })
  // NDI: the lower third with transparency as a network source (see ndi-output.cjs).
  ndiOutput = new NdiOutput({
    createWindowOptions: secureWindowOptions,
    loadPage: window => {
      window.webContents.on('did-finish-load', () => { if (currentPayload) window.webContents.send('presenter:stream-message', currentPayload) })
      loadPage(window, 'stream.html', { output: 'ndi' })
    },
    logger,
    onState: state => operatorWindow?.webContents.send('presenter:ndi-state', state)
  })
  app.on('before-quit', () => ndiOutput.stop())
  ipcMain.handle('presenter:ndi-start', (event, options) => {
    if (!fromOperator(event)) throw new Error('NDI output is managed from the operator window.')
    return ndiOutput.start({ ...options, aspect: currentPayload?.lowerThird?.stream?.aspect })
  })
  ipcMain.handle('presenter:ndi-stop', event => {
    if (!fromOperator(event)) throw new Error('NDI output is managed from the operator window.')
    return ndiOutput.stop()
  })
  ipcMain.handle('presenter:ndi-status', event => {
    if (!fromOperator(event)) throw new Error('NDI output is managed from the operator window.')
    return ndiOutput.status()
  })
  // Copying from the operator window; the browser clipboard API is refused when the window is not focused.
  ipcMain.handle('clipboard:write', (event, text) => {
    if (fromOperator(event)) clipboard.writeText(String(text ?? ''))
  })
  ipcMain.handle('server:new-pin', event => {
    if (!fromOperator(event)) throw new Error('Sharing is managed from the operator window.')
    return webServer.newPin()
  })
  app.on('before-quit', () => webServer.stop())
  ipcMain.handle('server:start', event => {
    if (!fromOperator(event)) throw new Error('Sharing is managed from the operator window.')
    return webServer.start()
  })
  ipcMain.handle('server:stop', async event => {
    if (!fromOperator(event)) throw new Error('Sharing is managed from the operator window.')
    await webServer.stop()
    return webServer.status()
  })
  ipcMain.handle('server:status', event => {
    if (!fromOperator(event)) throw new Error('Sharing is managed from the operator window.')
    return webServer.status()
  })
  ipcMain.on('server:update', (event, feed, summary) => {
    if (fromOperator(event)) webServer.update(feed, summary)
  })
  // Pictures and videos are copied in; PowerPoint slides are exported as pictures by PowerPoint itself; PDFs are
  // copied in and their pages drawn by the operator window, which sends them back through media:save-pages.
  ipcMain.handle('media:import', async event => {
    if (!fromOperator(event)) throw new Error('Media is managed from the operator window.')
    const extensions = [...MEDIA_IMAGE_EXTENSIONS, ...MEDIA_VIDEO_EXTENSIONS, ...CONVERT_VIDEO_EXTENSIONS, '.pdf', '.pptx', '.ppt', '.ppsx', '.pps'].map(extension => extension.slice(1))
    // Automated tests pass files in SPOKEN_WORD_TEST_FILES (separated by |) instead of using the file picker.
    const result = process.env.SPOKEN_WORD_TEST_FILES ? { canceled: false, filePaths: process.env.SPOKEN_WORD_TEST_FILES.split('|') } : await dialog.showOpenDialog(operatorWindow, {
      title: 'Add pictures, videos, PowerPoint or PDF',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Pictures, videos, presentations and PDFs', extensions }]
    })
    const found = { entries: [], pdfs: [], errors: [] }
    if (result.canceled) return found
    for (const filePath of result.filePaths) {
      const title = path.basename(filePath, path.extname(filePath)).slice(0, 80)
      try {
        const kind = importKind(filePath)
        if (kind === 'image' || kind === 'video') found.entries.push({ kind, title, files: [await mediaStore.copyIn(filePath)] })
        else if (kind === 'convert') {
          event.sender.send('media:progress', { title, percent: 0 })
          found.entries.push({ kind: 'video', title, files: [await mediaStore.convertIn(filePath, percent => event.sender.send('media:progress', { title, percent }))] })
        }
        else if (kind === 'pdf') found.pdfs.push({ title, file: await mediaStore.copyIn(filePath) })
        else if (kind === 'powerpoint') {
          const { slides, output } = await exportPowerPoint(filePath)
          const files = []
          for (const slide of slides) files.push(await mediaStore.copyIn(slide))
          fs.rmSync(output, { recursive: true, force: true })
          found.entries.push({ kind: 'slides', title, files })
        } else found.errors.push(`${path.basename(filePath)} is not a picture, video, PowerPoint or PDF.`)
      } catch (error) {
        const name = path.basename(filePath)
        found.errors.push(error.message.includes(name) ? error.message : `${name}: ${error.message}`)
      }
    }
    return found
  })
  ipcMain.handle('media:choose-handout', async event => {
    if (!fromOperator(event)) throw new Error('Media is managed from the operator window.')
    const result = process.env.SPOKEN_WORD_TEST_FILES ? { canceled: false, filePaths: process.env.SPOKEN_WORD_TEST_FILES.split('|') } : await dialog.showOpenDialog(operatorWindow, {
      title: 'Choose a PDF handout',
      message: 'Choose the PDF you want people to open after scanning the QR code.',
      properties: ['openFile'],
      filters: [{ name: 'PDF documents', extensions: ['pdf'] }]
    })
    if (result.canceled || !result.filePaths.length) return null
    const filePath = result.filePaths[0]
    if (path.extname(filePath).toLowerCase() !== '.pdf') throw new Error(`${path.basename(filePath)} is not a PDF.`)
    return { title: path.basename(filePath, path.extname(filePath)).slice(0, 80), file: await mediaStore.copyIn(filePath) }
  })
  // The church's own logo, for the logo screen, the corner of the projector and the phone pages.
  ipcMain.handle('media:choose-picture', async event => {
    if (!fromOperator(event)) throw new Error('Media is managed from the operator window.')
    const result = process.env.SPOKEN_WORD_TEST_FILES ? { canceled: false, filePaths: process.env.SPOKEN_WORD_TEST_FILES.split('|') } : await dialog.showOpenDialog(operatorWindow, {
      title: 'Choose a picture for this slide',
      properties: ['openFile'],
      filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
    })
    if (result.canceled || !result.filePaths.length) return null
    const filePath = result.filePaths[0]
    if (!/[.](png|jpe?g|webp|gif|bmp)$/i.test(filePath)) throw new Error(`${path.basename(filePath)} is not a picture.`)
    return mediaStore.copyIn(filePath)
  })
  ipcMain.handle('branding:choose-logo', async event => {
    if (!fromOperator(event)) throw new Error('Branding is managed from the operator window.')
    const result = process.env.SPOKEN_WORD_TEST_FILES ? { canceled: false, filePaths: process.env.SPOKEN_WORD_TEST_FILES.split('|') } : await dialog.showOpenDialog(operatorWindow, {
      title: 'Choose your church logo',
      message: 'A PNG with a transparent background looks best on every background.',
      properties: ['openFile'],
      filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'bmp'] }]
    })
    if (result.canceled) return null
    const filePath = result.filePaths[0]
    if (!/[.](png|jpe?g|webp|svg|gif|bmp)$/i.test(filePath)) throw new Error(`${path.basename(filePath)} is not a picture.`)
    return mediaStore.copyIn(filePath)
  })
  // A video that was copied in but turns out not to play (an MKV or MOV with an unusual codec) is converted to MP4.
  ipcMain.handle('media:convert', async (event, file, title) => {
    if (!fromOperator(event)) throw new Error('Media is managed from the operator window.')
    const source = mediaStore.resolve(String(file))
    if (!source || !fs.existsSync(source)) throw new Error('The video could not be found.')
    const converted = await mediaStore.convertIn(source, percent => event.sender.send('media:progress', { title, percent }))
    fs.rmSync(source, { force: true })
    return converted
  })
  // Backup and restore. The file to restore is remembered here once the operator has chosen it, so the
  // operator window can only restore a file picked in the dialog.
  let pendingRestore = null
  ipcMain.handle('backup:plan', (event, options = {}) => {
    if (!fromOperator(event)) throw new Error('Backups are managed from the operator window.')
    return dataStore.exportSnapshots()
      .then(() => planBackup(app.getPath('userData'), { includeMedia: options.includeMedia !== false }))
      .then(({ bytes, mediaBytes }) => ({ bytes, mediaBytes }))
  })
  ipcMain.handle('backup:create', async (event, options = {}) => {
    if (!fromOperator(event)) throw new Error('Backups are managed from the operator window.')
    const day = new Date().toISOString().slice(0, 10)
    const result = process.env.SPOKEN_WORD_TEST_SAVE ? { canceled: false, filePath: process.env.SPOKEN_WORD_TEST_SAVE } : await dialog.showSaveDialog(operatorWindow, {
      title: 'Save a VerseLuma backup',
      defaultPath: path.join(app.getPath('documents'), `VerseLuma backup ${day}.verseluma`),
      filters: [{ name: 'VerseLuma backup', extensions: ['verseluma'] }]
    })
    if (result.canceled || !result.filePath) return null
    const localSettings = options.localSettings && typeof options.localSettings === 'object' ? options.localSettings : {}
    await dataStore.exportSnapshots()
    const manifest = await createBackup(app.getPath('userData'), result.filePath, {
      includeMedia: options.includeMedia !== false,
      localSettings,
      appVersion: app.getVersion(),
      onProgress: percent => event.sender.send('backup:progress', percent)
    })
    logger.info('backup.created', { bytes: manifest.bytes, includesMedia: manifest.includesMedia })
    return { file: result.filePath, manifest }
  })
  ipcMain.handle('backup:choose-restore', async event => {
    if (!fromOperator(event)) throw new Error('Backups are managed from the operator window.')
    const result = process.env.SPOKEN_WORD_TEST_FILES ? { canceled: false, filePaths: process.env.SPOKEN_WORD_TEST_FILES.split('|') } : await dialog.showOpenDialog(operatorWindow, {
      title: 'Choose a VerseLuma backup to restore',
      properties: ['openFile'],
      filters: [{ name: 'VerseLuma backup', extensions: ['verseluma'] }, { name: 'All files', extensions: ['*'] }]
    })
    if (result.canceled) return null
    const file = result.filePaths[0]
    const manifest = await readBackupManifest(file)
    pendingRestore = file
    return { name: path.basename(file), manifest }
  })
  ipcMain.handle('backup:restore', async event => {
    if (!fromOperator(event)) throw new Error('Backups are managed from the operator window.')
    if (!pendingRestore) throw new Error('Choose a backup first.')
    const file = pendingRestore
    pendingRestore = null
    const result = await restoreBackup(app.getPath('userData'), file, { onProgress: percent => event.sender.send('backup:progress', percent) })
    await dataStore.resetFromSnapshots()
    logger.info('backup.restored', { from: path.basename(file) })
    return { localSettings: result.localSettings, safetyFolder: result.safetyFolder, manifest: result.manifest }
  })
  // Run sheets, lyric sheets, chord charts and reports: the operator window sends a finished HTML page, which is
  // drawn in a hidden window (with scripts off) and saved as a PDF where the operator chooses.
  // Songbooks: OpenLyrics files, OpenLP song databases and text files, chosen one by one or as a whole folder.
  ipcMain.handle('songs:import-songbook', async (event, options = {}) => {
    if (!fromOperator(event)) throw new Error('Songs are managed from the operator window.')
    const result = process.env.SPOKEN_WORD_TEST_FILES ? { canceled: false, filePaths: process.env.SPOKEN_WORD_TEST_FILES.split('|') } : await dialog.showOpenDialog(operatorWindow, options.folder
      ? { title: 'Choose a folder of songs', properties: ['openDirectory'] }
      : {
        title: 'Import songs',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Songs (OpenLyrics, OpenLP, text)', extensions: ['xml', 'sqlite', 'db', 'txt'] },
          { name: 'All files', extensions: ['*'] }
        ]
      })
    if (result.canceled || !result.filePaths.length) return null
    return readSongSources(result.filePaths)
  })
  // Slides as JPG pictures (birthday greetings for WhatsApp and social media): each one is drawn by a hidden
  // projector window at 1920 × 1080 and captured once its entrance has played.
  ipcMain.handle('slides:save-images', async (event, slides) => {
    if (!fromOperator(event)) throw new Error('Pictures are saved from the operator window.')
    const list = (Array.isArray(slides) ? slides : []).slice(0, 60)
    if (!list.length) return null
    const safe = name => String(name || 'VerseLuma slide').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'VerseLuma slide'
    let folder = null
    let single = null
    if (list.length === 1) {
      single = process.env.SPOKEN_WORD_TEST_SAVE || (await dialog.showSaveDialog(operatorWindow, {
        title: 'Save slide as picture',
        defaultPath: path.join(app.getPath('pictures'), `${safe(list[0].name)}.jpg`),
        filters: [{ name: 'JPEG picture', extensions: ['jpg'] }]
      })).filePath
      if (!single) return null
    } else {
      const result = process.env.SPOKEN_WORD_TEST_SAVE ? { canceled: false, filePaths: [process.env.SPOKEN_WORD_TEST_SAVE] } : await dialog.showOpenDialog(operatorWindow, {
        title: 'Choose a folder for the pictures', defaultPath: app.getPath('pictures'), properties: ['openDirectory', 'createDirectory']
      })
      if (result.canceled || !result.filePaths.length) return null
      folder = result.filePaths[0]
    }
    const window = new BrowserWindow(secureWindowOptions({ show: false, width: 1920, height: 1080, useContentSize: true, enableLargerThanScreen: true, backgroundColor: '#000000',
      webPreferences: { ...secureWindowOptions().webPreferences, offscreen: true, backgroundThrottling: false } }))
    const saved = []
    try {
      window.setContentSize(1920, 1080)
      await loadPage(window, 'output.html')
      for (const [index, entry] of list.entries()) {
        window.webContents.send('presenter:output-message', entry.payload)
        await new Promise(resolve => setTimeout(resolve, 2600))
        const image = await window.webContents.capturePage({ x: 0, y: 0, width: 1920, height: 1080 })
        const target = single || path.join(folder, `${String(index + 1).padStart(2, '0')} ${safe(entry.name)}.jpg`)
        await fs.promises.writeFile(target, image.toJPEG(92))
        saved.push(target)
      }
    } finally {
      window.destroy()
    }
    return { count: saved.length, folder: folder || path.dirname(single) }
  })
  ipcMain.handle('print:save-pdf', async (event, html, suggestedName) => {
    if (!fromOperator(event)) throw new Error('Printing is managed from the operator window.')
    if (typeof html !== 'string' || html.length > 20_000_000) throw new Error('This page is too large to save.')
    const name = String(suggestedName || 'VerseLuma').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 100) || 'VerseLuma'
    const target = process.env.SPOKEN_WORD_TEST_SAVE || (await dialog.showSaveDialog(operatorWindow, {
      title: 'Save as PDF',
      defaultPath: path.join(app.getPath('documents'), `${name}.pdf`),
      filters: [{ name: 'PDF document', extensions: ['pdf'] }]
    })).filePath
    if (!target) return null
    const page = path.join(app.getPath('temp'), `verseluma-print-${process.pid}-${Date.now()}.html`)
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
    try {
      await fs.promises.writeFile(page, html, 'utf8')
      await window.loadFile(page)
      const pdf = await window.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
      await fs.promises.writeFile(target, pdf)
      return target
    } finally {
      window.destroy()
      fs.rmSync(page, { force: true })
    }
  })
  ipcMain.handle('media:save-pages', async (event, pages) => {
    if (!fromOperator(event)) throw new Error('Media is managed from the operator window.')
    if (!Array.isArray(pages) || pages.length > 500) throw new Error('Too many pages.')
    const files = []
    for (const page of pages) files.push(await mediaStore.saveBuffer(page, '.png'))
    return files
  })
  ipcMain.handle('store:read', (event, name) => {
    if (!fromOperator(event)) throw new Error('Only the operator window can read saved data.')
    return dataStore.read(name)
  })
  ipcMain.handle('store:write', (event, name, data) => {
    if (!fromOperator(event)) throw new Error('Only the operator window can save data.')
    return dataStore.write(name, data)
  })
  // Full-text search across songs, services, templates, service items, announcements and scripture history.
  ipcMain.handle('library:search', (event, query, options = {}) => {
    if (!fromOperator(event)) throw new Error('Only the operator window can search the library.')
    return dataStore.search(String(query || '').slice(0, 200), { limit: options.limit, kinds: Array.isArray(options.kinds) ? options.kinds : undefined })
  })
  ipcMain.handle('store:info', event => {
    if (!fromOperator(event)) throw new Error('Only the operator window can inspect saved data.')
    return dataStore.info()
  })
  // Lets the operator keep control with the keyboard even when the projector or stage window has focus.
  ipcMain.on('presenter:control', (event, action) => {
    const fromDisplay = event.sender === outputWindow?.webContents || event.sender === stageWindow?.webContents || event.sender === streamWindow?.webContents ||
      Object.values(keyFillWindows).some(window => window && !window.isDestroyed() && event.sender === window.webContents)
    if (!fromDisplay || !OUTPUT_CONTROL_ACTIONS.has(action)) return
    operatorWindow?.webContents.send('presenter:control', action)
  })
  ipcMain.handle('displays:list', event => {
    if (!fromOperator(event)) throw new Error('Screens are managed from the operator window.')
    return describeDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay().id)
  })
  ipcMain.handle('displays:identify', event => {
    if (!fromOperator(event)) throw new Error('Screens are managed from the operator window.')
    identifyDisplays()
    return true
  })
}

function loadPage(window, page, query = {}) {
  if (DEV_SERVER_URL) {
    const base = DEV_SERVER_URL.endsWith('/') ? DEV_SERVER_URL : `${DEV_SERVER_URL}/`
    const url = new URL(page, base)
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
    return window.loadURL(url.toString())
  }

  return window.loadFile(path.join(__dirname, '..', 'dist', page), { query })
}

function secureWindowOptions(overrides = {}) {
  return {
    show: false,
    icon: APP_ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#07111f',
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    },
    ...overrides
  }
}

function monitorWindow(window, kind) {
  window.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (isMainFrame) logger.error('window.load-failed', { kind, code, description, url })
  })
  window.webContents.on('render-process-gone', (_event, details) => logger.error('window.renderer-gone', { kind, ...details }))
  window.on('unresponsive', () => logger.error('window.unresponsive', { kind }))
}

function createOperatorWindow() {
  operatorWindow = new BrowserWindow(secureWindowOptions({
    title: 'VerseLuma',
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700
  }))

  operatorWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  monitorWindow(operatorWindow, 'operator')
  operatorWindow.once('ready-to-show', () => operatorWindow.show())
  operatorWindow.on('closed', () => {
    operatorWindow = null
    app.quit()
  })
  loadPage(operatorWindow, 'index.html')
}

const PRESENTATION_WINDOWS = {
  output: { title: 'VerseLuma Projector', page: 'output.html', message: 'presenter:output-message', state: 'presenter:output-state' },
  stage: { title: 'VerseLuma Stage Display', page: 'stage.html', message: 'presenter:stage-message', state: 'presenter:stage-state' }
}

function presentationWindow(kind) {
  const window = kind === 'stage' ? stageWindow : outputWindow
  return window && !window.isDestroyed() ? window : null
}

function displayFor(kind, preferredId) {
  const displays = screen.getAllDisplays()
  const primaryId = screen.getPrimaryDisplay().id
  const other = presentationWindow(kind === 'stage' ? 'output' : 'stage')
  const avoidId = other ? screen.getDisplayMatching(other.getBounds()).id : null
  return pickDisplay(displays, primaryId, { role: kind, preferredId, avoidId })
}

// Opens the projector or stage display full screen on its screen, or moves it there if it is already open.
function openPresentationWindow(kind, preferredId) {
  const config = PRESENTATION_WINDOWS[kind]
  const display = displayFor(kind, preferredId)
  const existing = presentationWindow(kind)
  if (existing) {
    if (display) {
      existing.setFullScreen(false)
      existing.setBounds(display.bounds)
      existing.setFullScreen(true)
    }
    existing.show()
    existing.focus()
    operatorWindow?.webContents.send(config.state, { open: true, externalDisplay: Boolean(display) })
    return { opened: true, externalDisplay: Boolean(display) }
  }

  const bounds = display?.bounds
  const window = new BrowserWindow(secureWindowOptions({
    title: config.title,
    x: bounds?.x,
    y: bounds?.y,
    width: bounds?.width || 1280,
    height: bounds?.height || 720,
    minWidth: 640,
    minHeight: 360,
    fullscreen: Boolean(display),
    backgroundColor: '#000000',
    webPreferences: { ...secureWindowOptions().webPreferences, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
  }))
  if (kind === 'stage') stageWindow = window
  else outputWindow = window

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  monitorWindow(window, kind)
  window.once('ready-to-show', () => window.show())
  window.webContents.on('did-finish-load', () => {
    const payload = kind === 'stage' ? stagePayload : currentPayload
    if (payload) window.webContents.send(config.message, payload)
    operatorWindow?.webContents.send(config.state, { open: true, externalDisplay: Boolean(display) })
  })
  window.on('closed', () => {
    if (kind === 'stage') stageWindow = null
    else outputWindow = null
    operatorWindow?.webContents.send(config.state, { open: false })
  })
  loadPage(window, config.page)
  return { opened: true, externalDisplay: Boolean(display) }
}

// The livestream window: the live slide as a caption over a key colour, sized 1920 × 1080 inside, for OBS or vMix
// to capture as a window. It is an ordinary window (not full screen) so it can sit anywhere, even behind others.
function openStreamWindow() {
  if (streamWindow && !streamWindow.isDestroyed()) {
    streamWindow.show()
    streamWindow.focus()
    return { opened: true }
  }
  const window = new BrowserWindow(secureWindowOptions({
    title: 'VerseLuma Livestream',
    width: 960,
    height: 540,
    useContentSize: true,
    minWidth: 480,
    minHeight: 270,
    backgroundColor: '#00b140',
    webPreferences: { ...secureWindowOptions().webPreferences, backgroundThrottling: false }
  }))
  streamWindow = window
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  monitorWindow(window, 'stream')
  window.once('ready-to-show', () => window.show())
  window.webContents.on('did-finish-load', () => {
    if (currentPayload) window.webContents.send('presenter:stream-message', currentPayload)
    operatorWindow?.webContents.send('presenter:stream-state', { open: true })
  })
  window.on('closed', () => {
    streamWindow = null
    operatorWindow?.webContents.send('presenter:stream-state', { open: false })
  })
  loadPage(window, 'stream.html')
  return { opened: true }
}

function keyFillState() {
  const open = role => Boolean(keyFillWindows[role] && !keyFillWindows[role].isDestroyed())
  return { fill: open('fill'), key: open('key') }
}

// The fill or key output: full screen on the chosen screen (a switcher input through HDMI or SDI), or a window.
function openKeyFillWindow(role, displayId) {
  if (role !== 'fill' && role !== 'key') throw new Error('Unknown key and fill output.')
  const display = displayId ? screen.getAllDisplays().find(item => String(item.id) === String(displayId)) : null
  const existing = keyFillWindows[role]
  if (existing && !existing.isDestroyed()) {
    if (display) {
      existing.setFullScreen(false)
      existing.setBounds(display.bounds)
      existing.setFullScreen(true)
    }
    existing.show()
    return keyFillState()
  }
  const bounds = display?.bounds
  const window = new BrowserWindow(secureWindowOptions({
    title: role === 'fill' ? 'VerseLuma Fill' : 'VerseLuma Key',
    x: bounds?.x,
    y: bounds?.y,
    width: bounds?.width || 960,
    height: bounds?.height || 540,
    useContentSize: !display,
    minWidth: 480,
    minHeight: 270,
    fullscreen: Boolean(display),
    backgroundColor: '#000000',
    webPreferences: { ...secureWindowOptions().webPreferences, backgroundThrottling: false }
  }))
  keyFillWindows[role] = window
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  monitorWindow(window, role)
  window.once('ready-to-show', () => window.show())
  window.webContents.on('did-finish-load', () => {
    if (currentPayload) window.webContents.send('presenter:stream-message', currentPayload)
    operatorWindow?.webContents.send('presenter:keyfill-state', keyFillState())
  })
  window.on('closed', () => {
    keyFillWindows[role] = null
    operatorWindow?.webContents.send('presenter:keyfill-state', keyFillState())
  })
  loadPage(window, 'stream.html', { output: role })
  return keyFillState()
}

// Flashes each screen's number on it for a few seconds, so the operator can tell which is which.
function identifyDisplays() {
  screen.getAllDisplays().forEach((display, index) => {
    const { x, y, width, height } = display.bounds
    const size = Math.round(Math.min(width, height) * 0.35)
    const badge = new BrowserWindow({
      x: x + Math.round((width - size) / 2),
      y: y + Math.round((height - size) / 2),
      width: size,
      height: size,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    const html = `<body style="margin:0;display:grid;place-items:center;height:100vh;background:rgba(10,12,16,.88);border-radius:28px;color:#f0bc55;font:700 ${Math.round(size * 0.55)}px 'Segoe UI',sans-serif">${index + 1}</body>`
    badge.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    setTimeout(() => { if (!badge.isDestroyed()) badge.close() }, 3000)
  })
}

app.whenReady().then(() => {
  if (!isFirstInstance) return
  app.setAppUserModelId('org.verseluma.desktop')
  try { logger = new AppLogger(path.join(app.getPath('userData'), 'logs')) } catch {}
  logger.info('app.start', { version: app.getVersion(), packaged: app.isPackaged })
  configurePermissions()
  backgroundLibrary = new BackgroundLibrary(path.join(app.getPath('userData'), 'backgrounds'))
  mediaStore = new MediaStore(path.join(app.getPath('userData'), 'media'))
  bibleLibrary = new BibleLibrary(path.join(app.getPath('userData'), 'bibles'))
  dataStore = new SqliteStore(app.getPath('userData'))
  easyWorshipWorker = new UtilityClient({ fork: (...arguments_) => utilityProcess.fork(...arguments_), modulePath: path.join(__dirname, 'easyworship-worker.cjs') })
  const runningMarker = path.join(app.getPath('userData'), 'running.flag')
  wasRunning = fs.existsSync(runningMarker)
  fs.writeFileSync(runningMarker, String(Date.now()))
  app.on('will-quit', () => {
    fs.rmSync(runningMarker, { force: true })
    try { dataStore?.close() } catch {}
    easyWorshipWorker?.stop()
  })
  ipcMain.handle('session:status', event => {
    if (!fromOperator(event)) throw new Error('Only the operator window can recover the session.')
    return { wasRunning }
  })
  ipcMain.handle('app:info', event => {
    if (!fromOperator(event)) throw new Error('Only the operator window can read app information.')
    return {
      version: app.getVersion(),
      packaged: app.isPackaged,
      updateManifestUrl: DEFAULT_UPDATE_MANIFEST_URL,
      storeUrl: process.env.VERSELUMA_STORE_URL || STORE_PAGE,
      // A Store copy can download updates quietly in the background; other copies open the Store page.
      storeInstall: isStorePackage()
    }
  })
  // Store updates: 'download' fetches the update while VerseLuma keeps running; 'install' installs it, which closes
  // VerseLuma and Windows opens the new version.
  ipcMain.handle('updates:store', (event, step) => {
    if (!fromOperator(event)) throw new Error('Only the operator window can update VerseLuma.')
    if (!['check', 'download', 'install'].includes(step)) throw new Error('Unknown update step.')
    logger.info('update.store', { step })
    return runStoreStep(step)
  })
  ipcMain.handle('updates:check', event => {
    if (!fromOperator(event)) throw new Error('Only the operator window can check for updates.')
    return checkForUpdates({ currentVersion: app.getVersion() })
  })
  ipcMain.handle('app:open-external', async (event, url) => {
    if (!fromOperator(event)) throw new Error('Only the operator window can open external links.')
    const target = String(url || '').trim()
    if (!/^(https:\/\/|ms-windows-store:\/\/)/i.test(target)) throw new Error('VerseLuma can only open secure web or Microsoft Store links.')
    await shell.openExternal(target)
    return true
  })
  registerMediaProtocol()
  registerBackgroundHandlers()
  speechService = new OfflineSpeechService({
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    appPath: app.getAppPath()
  })
  ipcMain.handle('speech:status', event => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Speech status is only available to the operator window.')
    return speechService.start()
  })
  ipcMain.handle('speech:transcribe', (event, audio) => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Transcription is only available to the operator window.')
    return speechService.transcribe(audio)
  })
  ipcMain.on('speech:cancel', event => {
    if (event.sender === operatorWindow?.webContents) speechService.cancel()
  })
  deepgramService = new DeepgramSpeechService({
    onEvent: payload => {
      if (operatorWindow && !operatorWindow.isDestroyed()) operatorWindow.webContents.send('deepgram:event', payload)
    }
  })
  ipcMain.handle('deepgram:start', (event, options) => {
    if (!fromOperator(event)) throw new Error('Voice streaming is only available to the operator window.')
    return deepgramService.start(options)
  })
  ipcMain.on('deepgram:append', (event, audio) => {
    if (fromOperator(event)) deepgramService.append(audio)
  })
  ipcMain.on('deepgram:stop', event => {
    if (fromOperator(event)) deepgramService.stop()
  })
  // Asks Deepgram, over HTTPS with a third of a second of silence, whether this key and these options are accepted,
  // and returns its own reason when they are not.
  ipcMain.handle('deepgram:check', async (event, { key = '', url = '' } = {}) => {
    if (!fromOperator(event)) throw new Error('Voice settings are managed from the operator window.')
    const target = String(url)
    if (!target.startsWith('https://api.deepgram.com/v1/listen?')) throw new Error('Unexpected Deepgram address.')
    const samples = 5333
    const wav = Buffer.alloc(44 + samples * 2)
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVE', 8); wav.write('fmt ', 12)
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24)
    wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40)
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 12_000)
      const response = await fetch(target, { method: 'POST', headers: { Authorization: `Token ${String(key).trim()}`, 'Content-Type': 'audio/wav' }, body: wav, signal: controller.signal })
      clearTimeout(timer)
      if (response.ok) return { ok: true, status: response.status }
      let message = ''
      try { const body = await response.json(); message = body.err_msg || body.message || body.reason || '' } catch {}
      return { ok: false, status: response.status, message: String(message).slice(0, 300) }
    } catch (error) {
      return { ok: false, status: 0, message: error.name === 'AbortError' ? 'Deepgram did not answer in time.' : 'No internet connection to Deepgram.' }
    }
  })
  ipcMain.on('diagnostics:voice', (event, name, details = {}) => {
    if (!fromOperator(event)) return
    const eventName = ['deepgram-error', 'whisper-error', 'fallback-started'].includes(name) ? name : 'unknown'
    logger.warn(`voice.${eventName}`, {
      message: String(details?.message || '').slice(0, 500),
      engine: String(details?.engine || '').slice(0, 40)
    })
  })
  ipcMain.handle('presenter:open-output', (event, displayId) => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Only the operator window can open the projector.')
    return openPresentationWindow('output', displayId)
  })
  ipcMain.handle('presenter:open-stage', (event, displayId) => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Only the operator window can open the stage display.')
    return openPresentationWindow('stage', displayId)
  })
  ipcMain.handle('presenter:close-stage', event => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Only the operator window can close the stage display.')
    presentationWindow('stage')?.close()
    return true
  })
  ipcMain.handle('presenter:open-stream', event => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Only the operator window can open the livestream window.')
    return openStreamWindow()
  })
  ipcMain.handle('presenter:close-stream', event => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Only the operator window can close the livestream window.')
    if (streamWindow && !streamWindow.isDestroyed()) streamWindow.close()
    return true
  })
  ipcMain.on('presenter:send-stage', (event, payload) => {
    if (event.sender !== operatorWindow?.webContents) return
    stagePayload = payload
    presentationWindow('stage')?.webContents.send('presenter:stage-message', payload)
  })
  ipcMain.on('presenter:send-output', (event, payload) => {
    if (event.sender !== operatorWindow?.webContents) return
    currentPayload = payload
    webServer?.updateProjector(payload)
    if (outputWindow && !outputWindow.isDestroyed()) {
      outputWindow.webContents.send('presenter:output-message', payload)
    }
    if (streamWindow && !streamWindow.isDestroyed()) streamWindow.webContents.send('presenter:stream-message', payload)
    for (const window of Object.values(keyFillWindows)) if (window && !window.isDestroyed()) window.webContents.send('presenter:stream-message', payload)
    if (ndiOutput?.running) {
      ndiOutput.setAspect(payload?.lowerThird?.stream?.aspect)
      ndiOutput.send('presenter:stream-message', payload)
    }
  })
  ipcMain.handle('presenter:open-keyfill', (event, role, displayId) => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Only the operator window can open key and fill outputs.')
    return openKeyFillWindow(role, displayId)
  })
  ipcMain.handle('presenter:close-keyfill', (event, role) => {
    if (event.sender !== operatorWindow?.webContents) throw new Error('Only the operator window can close key and fill outputs.')
    const window = keyFillWindows[role]
    if (window && !window.isDestroyed()) window.close()
    return keyFillState()
  })
  ipcMain.handle('presenter:toggle-fullscreen', event => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return false
    window.setFullScreen(!window.isFullScreen())
    return window.isFullScreen()
  })

  createOperatorWindow()
  speechService.warmup().catch(error => logger.error('speech.start-failed', error))
})

process.on('uncaughtExceptionMonitor', error => logger.error('process.uncaught-exception', error))
process.on('unhandledRejection', error => logger.error('process.unhandled-rejection', error))
app.on('before-quit', () => {
  logger.info('app.stop')
  deepgramService?.stop()
  speechService?.stop()
})
app.on('window-all-closed', () => app.quit())
