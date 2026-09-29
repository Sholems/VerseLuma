// The Songs tab: search the song library, preview or send a song live, add it to the service, edit or import.
import { firstLine, searchSongs } from './songs.js'

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
}

export function createSongsPanel(container, api) {
  container.innerHTML = `
    <section class="group">
      <div class="finder-input song-search">
        <span class="finder-icon" aria-hidden="true"></span>
        <input id="songSearch" placeholder="Search songs by title or words…" autocomplete="off" spellcheck="false" aria-label="Search songs">
      </div>
      <div class="panel-actions">
        <button type="button" class="button accent" data-new-song>+ New song</button>
        ${api.canImportSongbook ? '<button type="button" class="button" data-import-songbook title="OpenLyrics (.xml), OpenLP songs.sqlite or text files">Import songs…</button><button type="button" class="button" data-import-songbook-folder title="Every song file in a folder, such as a downloaded hymnal">Import a folder…</button>' : '<button type="button" class="button" data-import-songs>Import text files…</button>'}
        <button type="button" class="button" data-usage-report title="Songs shown, for your CCLI copy report">Usage report…</button>
        ${api.canImportEasyWorship ? '<button type="button" class="button" data-migrate-easyworship>EasyWorship migration…</button>' : ''}
        <input type="file" data-song-files accept=".txt,text/plain" multiple hidden>
      </div>
    </section>
    <div class="song-list" role="list"></div>`

  const search = container.querySelector('#songSearch')
  const list = container.querySelector('.song-list')
  const fileInput = container.querySelector('[data-song-files]')
  let shown = []

  function render() {
    const songs = api.songs()
    shown = searchSongs(songs, search.value)
    const previewId = api.previewSongId()
    const liveId = api.liveSongId()
    if (!songs.length) {
      list.innerHTML = `<p class="empty-state">No songs yet.<br>Add your first song, or import SongSelect or plain text files.</p>`
      return
    }
    if (!shown.length) {
      list.innerHTML = `<p class="empty-state">No song matches “${escapeHtml(search.value)}”.</p>`
      return
    }
    list.innerHTML = shown.map(song => `
      <div class="song-row${song.id === previewId ? ' on-preview' : ''}${song.id === liveId ? ' on-air' : ''}" role="listitem" data-id="${escapeHtml(song.id)}">
        <button type="button" class="song-main" data-preview title="Click to preview · double-click to go live">
          <strong>${escapeHtml(song.title)}</strong>
          <small>${escapeHtml([song.author, song.publicDomain ? 'Public domain' : '', song.collection, firstLine(song)].filter(Boolean).join(' · ') || 'No lyrics yet')}</small>
        </button>
        <div class="row-actions">
          <button type="button" class="link-button" data-add title="Add to the service">+ Service</button>
          <button type="button" class="link-button" data-edit>Edit</button>
        </div>
      </div>`).join('')
  }

  search.addEventListener('input', render)
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter' && shown[0]) {
      event.preventDefault()
      api.preview(shown[0])
    }
  })
  list.addEventListener('click', event => {
    const row = event.target.closest('.song-row')
    const song = row && api.songs().find(entry => entry.id === row.dataset.id)
    if (!song) return
    if (event.target.closest('[data-add]')) api.addToService(song)
    else if (event.target.closest('[data-edit]')) api.edit(song)
    else if (event.target.closest('[data-preview]')) api.preview(song)
  })
  list.addEventListener('dblclick', event => {
    const row = event.target.closest('.song-row')
    const song = row && event.target.closest('[data-preview]') && api.songs().find(entry => entry.id === row.dataset.id)
    if (song) api.goLive(song)
  })
  container.querySelector('[data-new-song]').addEventListener('click', () => api.edit(null))
  container.querySelector('[data-import-songs]')?.addEventListener('click', () => fileInput.click())
  container.querySelector('[data-import-songbook]')?.addEventListener('click', () => api.importSongbook({ folder: false }))
  container.querySelector('[data-import-songbook-folder]')?.addEventListener('click', () => api.importSongbook({ folder: true }))
  container.querySelector('[data-usage-report]').addEventListener('click', () => api.openUsage())
  container.querySelector('[data-migrate-easyworship]')?.addEventListener('click', () => api.openMigration())
  fileInput.addEventListener('change', async () => {
    const files = [...fileInput.files]
    fileInput.value = ''
    if (files.length) api.importFiles(await Promise.all(files.map(async file => ({ name: file.name, text: await file.text() }))))
  })

  return {
    render,
    focusSearch() {
      search.focus()
      search.select()
    }
  }
}
