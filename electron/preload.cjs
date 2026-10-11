const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('spokenWordDesktop', {
  isDesktop: true,
  appInfo: () => ipcRenderer.invoke('app:info'),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  storeUpdate: step => ipcRenderer.invoke('updates:store', step),
  openExternal: url => ipcRenderer.invoke('app:open-external', url),
  getSpeechEngineStatus: model => ipcRenderer.invoke('speech:status', model),
  transcribeAudio: audio => ipcRenderer.invoke('speech:transcribe', audio),
  cancelSpeechTranscription: () => ipcRenderer.send('speech:cancel'),
  logVoiceEvent: (name, details) => ipcRenderer.send('diagnostics:voice', name, details),
  checkDeepgram: options => ipcRenderer.invoke('deepgram:check', options),
  startDeepgram: options => ipcRenderer.invoke('deepgram:start', options),
  appendDeepgram: audio => ipcRenderer.send('deepgram:append', audio),
  stopDeepgram: () => ipcRenderer.send('deepgram:stop'),
  onDeepgramEvent: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('deepgram:event', listener)
    return () => ipcRenderer.removeListener('deepgram:event', listener)
  },
  openOutput: displayId => ipcRenderer.invoke('presenter:open-output', displayId),
  openStage: displayId => ipcRenderer.invoke('presenter:open-stage', displayId),
  closeStage: () => ipcRenderer.invoke('presenter:close-stage'),
  openStream: () => ipcRenderer.invoke('presenter:open-stream'),
  closeStream: () => ipcRenderer.invoke('presenter:close-stream'),
  openKeyFill: (role, displayId) => ipcRenderer.invoke('presenter:open-keyfill', role, displayId),
  closeKeyFill: role => ipcRenderer.invoke('presenter:close-keyfill', role),
  ndiStart: options => ipcRenderer.invoke('presenter:ndi-start', options),
  ndiStop: () => ipcRenderer.invoke('presenter:ndi-stop'),
  ndiStatus: () => ipcRenderer.invoke('presenter:ndi-status'),
  onNdiState: callback => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('presenter:ndi-state', listener)
    return () => ipcRenderer.removeListener('presenter:ndi-state', listener)
  },
  onKeyFillState: callback => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('presenter:keyfill-state', listener)
    return () => ipcRenderer.removeListener('presenter:keyfill-state', listener)
  },
  onStreamMessage: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('presenter:stream-message', listener)
    return () => ipcRenderer.removeListener('presenter:stream-message', listener)
  },
  onStreamState: callback => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('presenter:stream-state', listener)
    return () => ipcRenderer.removeListener('presenter:stream-state', listener)
  },
  sendToStage: payload => ipcRenderer.send('presenter:send-stage', payload),
  onStageMessage: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('presenter:stage-message', listener)
    return () => ipcRenderer.removeListener('presenter:stage-message', listener)
  },
  onStageState: callback => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('presenter:stage-state', listener)
    return () => ipcRenderer.removeListener('presenter:stage-state', listener)
  },
  listDisplays: () => ipcRenderer.invoke('displays:list'),
  identifyDisplays: () => ipcRenderer.invoke('displays:identify'),
  copyText: text => ipcRenderer.invoke('clipboard:write', text),
  sendToOutput: payload => ipcRenderer.send('presenter:send-output', payload),
  onOutputMessage: callback => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('presenter:output-message', listener)
    return () => ipcRenderer.removeListener('presenter:output-message', listener)
  },
  toggleFullscreen: () => ipcRenderer.invoke('presenter:toggle-fullscreen'),
  listBackgrounds: () => ipcRenderer.invoke('backgrounds:list'),
  importBackgrounds: () => ipcRenderer.invoke('backgrounds:import'),
  removeBackground: id => ipcRenderer.invoke('backgrounds:remove', id),
  sendControl: action => ipcRenderer.send('presenter:control', action),
  sessionStatus: () => ipcRenderer.invoke('session:status'),
  scanEasyWorship: root => ipcRenderer.invoke('easyworship:scan', root),
  chooseEasyWorshipFolder: () => ipcRenderer.invoke('easyworship:choose-folder'),
  importEasyWorshipProfile: (songsDb, options) => ipcRenderer.invoke('easyworship:import-profile', songsDb, options),
  serverStart: () => ipcRenderer.invoke('server:start'),
  serverStop: () => ipcRenderer.invoke('server:stop'),
  serverNewPin: () => ipcRenderer.invoke('server:new-pin'),
  serverStatus: () => ipcRenderer.invoke('server:status'),
  serverUpdate: (feed, summary) => ipcRenderer.send('server:update', feed, summary),
  importMedia: () => ipcRenderer.invoke('media:import'),
  chooseHandoutPdf: () => ipcRenderer.invoke('media:choose-handout'),
  saveMediaPages: pages => ipcRenderer.invoke('media:save-pages', pages),
  chooseLogo: () => ipcRenderer.invoke('branding:choose-logo'),
  choosePicture: () => ipcRenderer.invoke('media:choose-picture'),
  saveSlideImages: slides => ipcRenderer.invoke('slides:save-images', slides),
  savePdf: (html, name) => ipcRenderer.invoke('print:save-pdf', html, name),
  importSongbook: options => ipcRenderer.invoke('songs:import-songbook', options),
  planBackup: options => ipcRenderer.invoke('backup:plan', options),
  createBackup: options => ipcRenderer.invoke('backup:create', options),
  chooseBackupToRestore: () => ipcRenderer.invoke('backup:choose-restore'),
  restoreBackup: () => ipcRenderer.invoke('backup:restore'),
  onBackupProgress: callback => {
    const listener = (_event, percent) => callback(percent)
    ipcRenderer.on('backup:progress', listener)
    return () => ipcRenderer.removeListener('backup:progress', listener)
  },
  convertMedia: (file, title) => ipcRenderer.invoke('media:convert', file, title),
  onMediaProgress: callback => {
    const listener = (_event, progress) => callback(progress)
    ipcRenderer.on('media:progress', listener)
    return () => ipcRenderer.removeListener('media:progress', listener)
  },
  readStore: name => ipcRenderer.invoke('store:read', name),
  writeStore: (name, data) => ipcRenderer.invoke('store:write', name, data),
  searchLibrary: (query, options) => ipcRenderer.invoke('library:search', query, options),
  storeInfo: () => ipcRenderer.invoke('store:info'),
  listBibles: () => ipcRenderer.invoke('bibles:list'),
  loadBible: id => ipcRenderer.invoke('bibles:load', id),
  importBible: () => ipcRenderer.invoke('bibles:import'),
  renameBible: (id, details) => ipcRenderer.invoke('bibles:rename', id, details),
  removeBible: id => ipcRenderer.invoke('bibles:remove', id),
  onOutputState: callback => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('presenter:output-state', listener)
    return () => ipcRenderer.removeListener('presenter:output-state', listener)
  },
  onControl: callback => {
    const listener = (_event, action) => callback(action)
    ipcRenderer.on('presenter:control', listener)
    return () => ipcRenderer.removeListener('presenter:control', listener)
  }
})
