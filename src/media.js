// Media in the service: pictures, videos, and slides from PowerPoint or PDF (each page a picture).
export function mediaUrl(file) {
  return `sw-media://media/${file}`
}

export function mediaItem(entry) {
  const files = entry.files || []
  const slides = entry.kind === 'video'
    ? [{ kind: 'video', url: mediaUrl(files[0]), label: entry.title }]
    : files.map((file, index) => ({ kind: 'image', url: mediaUrl(file), label: files.length > 1 ? `Slide ${index + 1}` : entry.title }))
  return {
    kind: 'media',
    key: `media|${entry.id}|${files.join(',')}`,
    title: entry.title,
    entry,
    slides: slides.map((slide, index) => ({ ...slide, index, total: slides.length }))
  }
}

// Whether this computer can show a video. Some MKV and MOV files use codecs the projector cannot decode; the
// sound may still play, so a missing picture counts as not playable too.
export function videoPlays(url, { timeoutMs = 8000 } = {}) {
  return new Promise(resolve => {
    const video = document.createElement('video')
    const finish = result => {
      clearTimeout(timer)
      video.onloadeddata = video.onerror = null
      video.removeAttribute('src')
      video.load()
      resolve(result)
    }
    // A slow disk is not a reason to convert; only a clear failure is.
    const timer = setTimeout(() => finish(true), timeoutMs)
    video.muted = true
    video.preload = 'auto'
    video.onloadeddata = () => finish(video.videoWidth > 0)
    video.onerror = () => finish(false)
    video.src = url
  })
}

export function describeMedia(entry) {
  const count = entry.files?.length || 0
  if (entry.kind === 'video') return 'Video'
  if (entry.kind === 'image') return 'Picture'
  return `${count} slide${count === 1 ? '' : 's'}${entry.kind === 'pdf' ? ' · PDF' : ' · PowerPoint'}`
}

// Draws each PDF page as a 1920-pixel-wide PNG. The PDF library is loaded only when a PDF is added.
export async function renderPdfPages(url, { width = 1920, onProgress = () => {} } = {}) {
  const pdfjs = await import('pdfjs-dist')
  // Runs the PDF reader on this page rather than in a separate worker, which file:// pages cannot always start.
  globalThis.pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.min.mjs')
  const data = new Uint8Array(await (await fetch(url)).arrayBuffer())
  const loading = pdfjs.getDocument({ data })
  const pdf = await loading.promise
  const pages = []
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number)
    const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const context = canvas.getContext('2d')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: context, canvas, viewport }).promise
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    pages.push(new Uint8Array(await blob.arrayBuffer()))
    onProgress(number, pdf.numPages)
  }
  await loading.destroy()
  return pages
}
