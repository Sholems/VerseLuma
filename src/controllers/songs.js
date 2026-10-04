// Songs: the song library, song editor and EasyWorship migration.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { arrangementCodes, firstLine, normalizeSong, songFromText, songSlides } from '../songs.js'
import { createSongsPanel } from '../songs-panel.js'
import { escapeHtml } from '../html.js'
import { findLook, lookIdFor } from '../looks.js'
import { sectionEntry, songEntry } from '../service.js'
import { songItem } from '../show-controller.js'
import { writeStore } from '../storage.js'

let app = null
let migrationProfiles
let editingSongId
let songForm

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    songItemFor: { get: () => songItemFor, enumerable: true },
    renderSectionJumps: { get: () => renderSectionJumps, enumerable: true },
    jumpToSection: { get: () => jumpToSection, enumerable: true }
  })
}

// Songs: runs where this section used to be in src/main.js.
export function setupSongs() {
  app.songsPanel = createSongsPanel(app.$('[data-panel="songs"]'), {
    songs: () => app.state.songs,
    previewSongId: () => (app.show.preview?.kind === 'song' ? app.show.preview.songId : null),
    liveSongId: () => (app.show.mode === 'content' && app.show.live?.kind === 'song' ? app.show.live.songId : null),
    preview: song => app.previewItem(songItemFor(song)),
    goLive: song => {
      app.previewItem(songItemFor(song))
      app.goLive(0)
    },
    addToService: song => app.addToService(songEntry(song)),
    edit: song => openSongEditor(song),
    canImportEasyWorship: Boolean(app.desktop?.isDesktop),
    openMigration: () => openMigrationDialog(),
    openUsage: () => app.openUsageDialog(),
    canImportSongbook: Boolean(app.desktop?.isDesktop),
    importSongbook: async options => {
      let found
      try {
        app.showToast(options.folder ? 'Choose a folder of songs…' : 'Choose song files…', { duration: 3000 })
        found = await app.desktop.importSongbook(options)
      } catch (error) {
        return window.alert(`The songs could not be imported: ${app.cleanError(error)}`)
      }
      if (!found) return
      const songs = [...found.songs.map(song => normalizeSong(song)), ...found.texts.map(({ name, text }) => songFromText(text, name)).filter(song => song.lyrics)]
      const { added, duplicates } = addImportedSongs(songs)
      const summary = `Imported ${added} song${added === 1 ? '' : 's'}${duplicates ? ` (${duplicates} already in the library)` : ''}.`
      if (found.errors.length) {
        const more = found.errors.length > 20 ? `\n…and ${found.errors.length - 20} more` : ''
        window.alert(`${summary}\n\nSome files could not be read:\n${found.errors.slice(0, 20).join('\n')}${more}`)
      }
      else app.showToast(summary)
    },
    importFiles: files => {
      const imported = files.map(({ name, text }) => songFromText(text, name)).filter(song => song.lyrics)
      app.state.songs = [...app.state.songs, ...imported]
      saveSongs()
      app.songsPanel.render()
      const skipped = files.length - imported.length
      window.alert(`Imported ${imported.length} song${imported.length === 1 ? '' : 's'}.${skipped ? ` ${skipped} file${skipped === 1 ? ' had' : 's had'} no lyrics.` : ''}`)
    }
  })

  migrationProfiles = []

  app.ui.migrationDialog.addEventListener('click', async event => {
    if (event.target.closest('[data-browse-easyworship]')) {
      const chosen = await app.desktop.chooseEasyWorshipFolder()
      if (chosen) renderMigrationProfiles(chosen.profiles)
    }
    if (!event.target.closest('[data-run-migration]')) return
    const button = event.target.closest('[data-run-migration]')
    const selected = migrationProfiles.find(profile => profile.songsDb === app.$('#migrationProfile').value)
    if (!selected) return
    button.disabled = true
    app.$('#migrationStatus').textContent = `Importing “${selected.name}”…`
    try {
      const result = await app.desktop.importEasyWorshipProfile(selected.songsDb, {
        songs: app.$('#migrationSongs').checked,
        backgrounds: app.$('#migrationBackgrounds').checked,
        media: app.$('#migrationMedia').checked
      })
      const songResult = addImportedSongs(result.songs || [])
      if (result.backgrounds) app.setMediaBackgrounds(result.backgrounds)
      if (result.mediaEntries?.length) {
        const entries = result.mediaEntries.map(entry => ({ ...entry, type: 'media', id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` }))
        app.updateService(service => service.items.push(sectionEntry('EasyWorship media'), ...entries))
        app.flashTab('service')
      }
      const report = [
        `${songResult.added} songs imported`,
        `${songResult.duplicates} duplicate songs skipped`,
        `${result.backgrounds?.length || 0} backgrounds now available`,
        `${result.mediaEntries?.length || 0} media files added to this service`,
        ...(result.errors || []).map(error => `Warning: ${error}`)
      ]
      app.$('#migrationReport').textContent = report.join('\n')
      app.$('#migrationReport').hidden = false
      app.$('#migrationStatus').textContent = 'Migration complete. Your EasyWorship files were not changed.'
    } catch (error) {
      app.$('#migrationStatus').textContent = `Migration stopped: ${app.cleanError(error)}`
    } finally {
      button.disabled = false
    }
  })

  editingSongId = null

  songForm = app.ui.songDialog.querySelector('form')

  songForm.elements.lyrics.addEventListener('input', updateSlideCount)
  songForm.elements.repeatChorus.addEventListener('change', updateSlideCount)

  songForm.addEventListener('submit', () => {
    const values = Object.fromEntries(['title', 'author', 'copyright', 'ccli', 'key', 'number', 'tune', 'lyrics', 'arrangement', 'lookId'].map(field => [field, songForm.elements[field].value]))
    values.repeatChorus = songForm.elements.repeatChorus.checked
    const song = normalizeSong({ ...values, id: editingSongId || undefined, updatedAt: new Date().toISOString() })
    app.state.songs = editingSongId ? app.state.songs.map(entry => (entry.id === song.id ? song : entry)) : [...app.state.songs, song]
    saveSongs()
    app.show.refreshItem(item => item.kind === 'song' && item.songId === song.id, item => songItemFor(song, item.entry))
    if (!editingSongId) app.previewItem(songItemFor(song))
    app.songsPanel.render()
    app.servicePanel.render()
  })

  app.ui.songDialog.querySelector('[data-delete-song]').addEventListener('click', () => {
    const song = app.state.songs.find(entry => entry.id === editingSongId)
    if (!song || !window.confirm(`Delete “${song.title}”? It will also disappear from any service that uses it.`)) return
    app.state.songs = app.state.songs.filter(entry => entry.id !== song.id)
    saveSongs()
    app.ui.songDialog.close()
    app.songsPanel.render()
    app.servicePanel.render()
  })

  for (const dialog of [app.ui.songDialog, app.ui.textDialog]) {
    for (const button of dialog.querySelectorAll('[data-close]')) button.addEventListener('click', () => dialog.close())
  }
}

// A song as it is sung here: its usual order, or this service's order, look and key.
function songItemFor(song, entry = null) {
  const arrangement = entry?.arrangement?.length ? entry.arrangement : song.arrangement
  const item = songItem({ ...song, arrangement }, { maxLines: app.show.maxLines })
  return {
    ...item,
    key: `${item.key}|${arrangementCodes(arrangement)}|${entry?.id || ''}`,
    lookId: lookIdFor(entry, song),
    playKey: entry?.playKey || '',
    ...(entry ? { entry } : {})
  }
}

// Buttons above the slides for each section of the song on preview, in the order it is sung.
function renderSectionJumps() {
  const bar = app.$('#sectionJumps')
  const item = app.show.preview
  const sections = item?.kind === 'song' ? [...new Set(item.slides.map(slide => slide.section).filter(Boolean))] : []
  bar.hidden = sections.length < 2
  bar.innerHTML = sections.map(section => `<button type="button" class="section-jump" data-section="${escapeHtml(section)}" title="${escapeHtml(section)}">${escapeHtml(arrangementCodes([section]) || section)}</button>`).join('')
}

// Jumps to the first slide of a section: live, if the song is live; otherwise on preview.
function jumpToSection(section) {
  const target = app.show.mode === 'content' && app.show.live?.kind === 'song' ? app.show.live : app.show.preview?.kind === 'song' ? app.show.preview : null
  if (!target) return false
  const slide = target.slides.find(entry => entry.section?.toLowerCase() === section.toLowerCase())
  if (!slide) return false
  if (target === app.show.live) {
    if (app.show.previewIsLive()) app.goLive(slide.index)
    else {
      app.show.live.index = slide.index
      app.refreshShow('live')
    }
  } else app.show.selectPreviewSlide(slide.index)
  return true
}

function saveSongs() {
  writeStore('songs', app.state.songs)
}

function addImportedSongs(found) {
  const signature = song => `${song.title.toLowerCase()}|${firstLine(song).toLowerCase()}`
  const existing = new Set(app.state.songs.map(signature))
  const added = found.map(normalizeSong).filter(song => !existing.has(signature(song)) && existing.add(signature(song)))
  app.state.songs = [...app.state.songs, ...added]
  if (added.length) saveSongs()
  app.songsPanel.render()
  return { added: added.length, duplicates: found.length - added.length }
}

function renderMigrationProfiles(profiles) {
  migrationProfiles = profiles
  const select = app.$('#migrationProfile')
  const run = app.ui.migrationDialog.querySelector('[data-run-migration]')
  select.disabled = !profiles.length
  run.disabled = !profiles.length
  select.innerHTML = profiles.length
    ? profiles.map(profile => `<option value="${escapeHtml(profile.songsDb)}">${escapeHtml(profile.name)} — ${profile.songCount} songs, ${profile.resourceCount} media files</option>`).join('')
    : '<option>No profiles found</option>'
  app.$('#migrationStatus').textContent = profiles.length
    ? `${profiles.length} EasyWorship profile${profiles.length === 1 ? '' : 's'} found. Choose what VerseLuma should copy.`
    : 'No EasyWorship profile was found automatically. Choose its profile folder.'
}

async function openMigrationDialog() {
  app.ui.migrationDialog.showModal()
  app.$('#migrationReport').hidden = true
  app.$('#migrationStatus').textContent = 'Looking for EasyWorship profiles…'
  try { renderMigrationProfiles(await app.desktop.scanEasyWorship()) } catch (error) { app.$('#migrationStatus').textContent = app.cleanError(error) }
}

function updateSlideCount() {
  const count = songSlides({ lyrics: songForm.elements.lyrics.value, repeatChorus: songForm.elements.repeatChorus.checked }).length
  app.ui.songDialog.querySelector('[data-slide-count]').textContent = count ? `${count} slide${count === 1 ? '' : 's'}` : 'No slides yet'
}

function openSongEditor(song) {
  editingSongId = song?.builtIn ? null : (song?.id || null)
  app.ui.songDialog.querySelector('[data-song-heading]').textContent = song?.builtIn ? 'Copy hymn' : song ? 'Edit song' : 'New song'
  app.ui.songDialog.querySelector('[data-delete-song]').hidden = !editingSongId
  for (const field of ['title', 'author', 'copyright', 'ccli', 'key', 'number', 'tune', 'lyrics']) songForm.elements[field].value = song?.[field] || ''
  songForm.elements.repeatChorus.checked = Boolean(song?.repeatChorus)
  songForm.elements.arrangement.value = arrangementCodes(song?.arrangement || [])
  songForm.elements.lookId.innerHTML = app.lookOptions().map(([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join('')
  songForm.elements.lookId.value = findLook(app.state.looks, song?.lookId) ? song.lookId : ''
  updateSlideCount()
  app.ui.songDialog.showModal()
  songForm.elements.title.focus()
}
