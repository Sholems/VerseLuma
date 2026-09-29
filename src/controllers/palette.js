// The command palette (Ctrl+K).
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { createCommandPalette } from '../command-palette.js'
import { firstLine, searchSongs } from '../songs.js'
import { parseReference } from '../reference-parser.js'
import { suggest } from '../scripture-search.js'
import { writeStore } from '../storage.js'

let app = null
let palette

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {})
}

// Command palette (Ctrl+K): runs where this section used to be in src/main.js.
export function setupPalette() {
  palette = createCommandPalette({
    search: searchEverything,
    choose: async (result, { live }) => {
      if (result.kind === 'passage' || result.kind === 'words') {
        if (app.showDetected(result.parsed) && live) app.goLive()
      } else if (result.kind === 'song') {
        const song = app.state.songs.find(entry => entry.id === result.id)
        if (!song) return
        app.previewItem(app.songItemFor(song))
        if (live) app.goLive(0)
      } else if (result.kind === 'service') {
        openServiceById(result.id)
      } else if (result.kind === 'template') {
        document.querySelector('.tab[data-tab="service"]').click()
        const select = app.$('#serviceTemplate')
        if (!select) return
        select.value = result.id
        document.querySelector('[data-use-template]')?.click()
      } else if (result.kind === 'item') {
        if (!openServiceById(result.parent)) return
        const index = app.currentService().items.findIndex(entry => entry.id === result.id)
        if (index !== -1 && (await app.previewServiceItem(index)) && live) app.goLive(0)
      } else if (result.kind === 'announcement') {
        app.$('#alertButton').click()
        app.loadAnnouncement(result.id)
      } else if (result.kind === 'scripture') {
        const found = parseReference(result.title)
        if (found && app.showDetected(found) && live) app.goLive()
      }
    }
  })

  app.$('#paletteButton').addEventListener('click', () => palette.open())

  // Ctrl+K works from anywhere, even while typing in a box.
  document.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 'k') return
    event.preventDefault()
    event.stopPropagation()
    if (!palette.isOpen() && !document.querySelector('dialog[open]')) palette.open()
  }, true)

  app.$('#shortcutsButton').addEventListener('click', () => app.ui.shortcutsDialog.showModal())

  app.ui.shortcutsDialog.querySelector('[data-close]').addEventListener('click', () => app.ui.shortcutsDialog.close())

  if (app.desktop?.isDesktop) {
    app.desktop.listBackgrounds().then(entries => {
      app.setMediaBackgrounds(entries)
      app.refreshShow('live')
    }).catch(() => {})
  }
}

async function searchEverything(query) {
  const passages = suggest(query, { translation: app.state.translation, limit: 4 })
    .filter(item => item.parsed)
    // A typed reference comes first; verses that merely contain the words come after songs and services.
    .map(item => ({ kind: item.kind === 'text' ? 'words' : 'passage', id: item.label, title: item.label, detail: item.detail, parsed: item.parsed }))
  let library = []
  if (app.desktop?.searchLibrary) {
    try { library = await app.desktop.searchLibrary(query, { limit: 24 }) } catch {}
  }
  // Built-in hymns and songs not saved yet are only in memory, so songs are also searched here.
  const found = new Set(library.filter(result => result.kind === 'song').map(result => result.id))
  const localSongs = searchSongs(app.state.songs, query)
    .filter(song => !found.has(song.id))
    .slice(0, Math.max(0, 8 - found.size))
    .map(song => ({ kind: 'song', id: song.id, title: song.title, detail: [song.author, firstLine(song)].filter(Boolean).join(' · ') }))
  const songs = library.filter(result => result.kind === 'song' && app.state.songs.some(song => song.id === result.id))
  return [...passages, ...songs, ...localSongs, ...library.filter(result => result.kind !== 'song')]
}

function openServiceById(id) {
  if (!app.state.services.services.some(service => service.id === id)) return false
  app.state.services.currentId = id
  writeStore('services', app.state.services)
  app.servicePanel.render()
  document.querySelector('.tab[data-tab="service"]').click()
  return true
}
