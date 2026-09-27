// Pictures, videos and slide images used in services, kept in the app's data folder.
const { randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { convertVideo, CONVERT_VIDEO_EXTENSIONS, PLAYABLE_VIDEO_EXTENSIONS } = require('./video-convert.cjs')

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']
const VIDEO_EXTENSIONS = PLAYABLE_VIDEO_EXTENSIONS
const MEDIA_FILE_NAME = /^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/
const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024

function importKind(filePath) {
  const extension = path.extname(filePath).toLowerCase()
  if (IMAGE_EXTENSIONS.includes(extension)) return 'image'
  if (VIDEO_EXTENSIONS.includes(extension)) return 'video'
  if (CONVERT_VIDEO_EXTENSIONS.includes(extension)) return 'convert'
  if (extension === '.pdf') return 'pdf'
  if (['.pptx', '.ppt', '.ppsx', '.pps', '.odp'].includes(extension)) return 'powerpoint'
  return null
}

class MediaStore {
  constructor(directory) {
    this.directory = directory
  }

  async copyIn(sourcePath) {
    const stats = await fs.promises.stat(sourcePath)
    if (!stats.isFile() || stats.size > MAX_FILE_BYTES) throw new Error(`${path.basename(sourcePath)} is too large or not a file.`)
    await fs.promises.mkdir(this.directory, { recursive: true })
    const file = `${randomUUID()}${path.extname(sourcePath).toLowerCase()}`
    await fs.promises.copyFile(sourcePath, path.join(this.directory, file))
    return file
  }

  async saveBuffer(buffer, extension) {
    await fs.promises.mkdir(this.directory, { recursive: true })
    const file = `${randomUUID()}${extension}`
    await fs.promises.writeFile(path.join(this.directory, file), Buffer.from(buffer))
    return file
  }

  // Converts a video the projector cannot play into an MP4 kept in the store.
  async convertIn(sourcePath, onProgress) {
    const stats = await fs.promises.stat(sourcePath)
    if (!stats.isFile() || stats.size > MAX_FILE_BYTES) throw new Error(`${path.basename(sourcePath)} is too large or not a file.`)
    await fs.promises.mkdir(this.directory, { recursive: true })
    const file = `${randomUUID()}.mp4`
    await convertVideo(sourcePath, path.join(this.directory, file), { onProgress })
    return file
  }

  resolve(fileName) {
    return MEDIA_FILE_NAME.test(fileName) ? path.join(this.directory, fileName) : null
  }
}

// Uses the installed Microsoft PowerPoint to export every slide as a picture, so layouts, fonts and images look
// exactly as designed. Paths travel in environment variables, so no file name can break the script.
const EXPORT_SCRIPT = `
$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject PowerPoint.Application
$presentation = $app.Presentations.Open($env:SW_SOURCE, -1, 0, 0)
try {
  $width = 1920
  $height = [int][Math]::Round($width * $presentation.PageSetup.SlideHeight / $presentation.PageSetup.SlideWidth)
  foreach ($slide in $presentation.Slides) {
    if ($slide.SlideShowTransition.Hidden) { continue }
    $slide.Export((Join-Path $env:SW_OUTPUT ('slide{0:D4}.png' -f $slide.SlideIndex)), 'PNG', $width, $height)
  }
} finally {
  $presentation.Close()
  if ($app.Presentations.Count -eq 0) { $app.Quit() }
}
`

function exportPowerPoint(sourcePath, { timeoutMs = 300_000 } = {}) {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'spoken-word-slides-'))
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', EXPORT_SCRIPT], {
      env: { ...process.env, SW_SOURCE: path.resolve(sourcePath), SW_OUTPUT: output },
      timeout: timeoutMs,
      windowsHide: true
    }, error => {
      const slides = fs.existsSync(output) ? fs.readdirSync(output).filter(name => name.endsWith('.png')).sort().map(name => path.join(output, name)) : []
      if (slides.length) return resolve({ slides, output })
      fs.rmSync(output, { recursive: true, force: true })
      reject(new Error(/PowerPoint\.Application|80040154|ComObject/i.test(String(error?.message))
        ? 'Microsoft PowerPoint is needed to add PowerPoint files. Save the presentation as a PDF instead, then add the PDF.'
        : `The presentation could not be opened: ${String(error?.message || 'no slides were exported').split('\n')[0]}`))
    })
  })
}

module.exports = { MediaStore, exportPowerPoint, importKind, IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, CONVERT_VIDEO_EXTENSIONS }
