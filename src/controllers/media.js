// Media: pictures, videos, PDF and PowerPoint in the service.
// Split out of src/main.js; names from other parts of the operator window are reached through `app`.
import { describeMedia, mediaItem, mediaUrl, renderPdfPages, videoPlays } from '../media.js'

let app = null

// Called once, before anything runs, so every module can reach this one through app.
export function register(context) {
  app = context
  Object.defineProperties(app, {
    cleanError: { get: () => cleanError, enumerable: true },
    mediaDetail: { get: () => mediaDetail, enumerable: true },
    mediaItemForEntry: { get: () => mediaItemForEntry, enumerable: true },
    openMediaImport: { get: () => openMediaImport, enumerable: true },
    updateVideoControls: { get: () => updateVideoControls, enumerable: true }
  })
}

// Media (pictures, videos, PDF and PowerPoint): runs where this section used to be in src/main.js.
export function setupMedia() {
  // Converting a WMV or AVI video can take a while, so its progress is shown as it goes.
  app.desktop?.onMediaProgress?.(({ title, percent }) => {
    app.showToast(percent >= 100 ? `“${title}” is ready.` : `Converting “${title}” to MP4 so it plays smoothly… ${percent}%`, { duration: percent >= 100 ? 3000 : 0 })
  })

  app.$('#videoToggle').addEventListener('click', () => videoCommand(app.state.videoPlaying ? 'pause' : 'play'))

  app.$('#videoRestart').addEventListener('click', () => videoCommand('restart'))
}

// Errors from the desktop app arrive wrapped in Electron's own wording.
function cleanError(error) {
  return String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

function mediaDetail(entry) {
  return describeMedia(entry)
}

async function mediaItemForEntry(entry) {
  return mediaItem(entry)
}

async function openMediaImport() {
  if (!app.desktop?.isDesktop) return window.alert('Pictures, videos, PowerPoint and PDF can be added in the desktop app.')
  app.showToast('Choose pictures, videos, PowerPoint or PDF files…', { duration: 4000 })
  const found = await app.desktop.importMedia()
  const entries = []
  for (const entry of found.entries) {
    // Videos that were copied in as they are, but that this computer cannot show, are converted to MP4.
    if (entry.kind === 'video' && !(await videoPlays(mediaUrl(entry.files[0])))) {
      try {
        entry.files = [await app.desktop.convertMedia(entry.files[0], entry.title)]
      } catch (error) {
        found.errors.push(cleanError(error))
        continue
      }
    }
    entries.push({ ...entry, type: 'media', id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` })
  }
  for (const pdf of found.pdfs) {
    try {
      const pages = await renderPdfPages(mediaUrl(pdf.file), { onProgress: (number, total) => app.showToast(`Preparing “${pdf.title}”: page ${number} of ${total}…`, { duration: 0 }) })
      const files = await app.desktop.saveMediaPages(pages)
      entries.push({ type: 'media', kind: 'pdf', title: pdf.title, files, id: `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` })
    } catch (error) {
      found.errors.push(`${pdf.title}: ${error.message}`)
    }
  }
  if (entries.length) {
    app.updateService(service => service.items.push(...entries))
    app.flashTab('service')
  }
  const added = entries.length ? `Added ${entries.map(entry => `“${entry.title}”`).join(', ')} to the service.` : ''
  if (found.errors.length) window.alert(`${added}\n\nSome files could not be added:\n${found.errors.join('\n')}`.trim())
  else if (added) app.showToast(added)
}

// Videos start by themselves when they go live; the Live monitor then offers pause and restart.
function updateVideoControls() {
  const slide = app.show.mode === 'content' ? app.show.liveSlide : null
  const isVideo = slide?.kind === 'video'
  const key = isVideo ? `${app.show.live.key}|${slide.index}` : null
  if (key && key !== app.state.videoKey) {
    app.state.videoKey = key
    app.state.videoPlaying = true
    app.state.videoCommand = { action: 'play', id: Date.now() }
  }
  if (!isVideo) app.state.videoKey = null
  app.$('#videoControls').hidden = !isVideo
  app.$('#videoToggle').textContent = app.state.videoPlaying ? '❚❚ Pause' : '▶ Play'
}

function videoCommand(action) {
  app.state.videoPlaying = action !== 'pause'
  app.state.videoCommand = { action, id: Date.now() }
  app.refreshShow('live')
}
