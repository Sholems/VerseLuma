// Makes every VerseLuma brand image from brand/verseluma-logo-source.webp (transparent background).
// Run with Electron, which can read WebP: node_modules/electron/dist/electron.exe scripts/build-brand.cjs
//
//   brand/verseluma-logo.png        full logo for light backgrounds
//   brand/verseluma-logo-dark.png   full logo for dark backgrounds (navy becomes near-white)
//   brand/verseluma-mark.png        the "VL" book mark on its own
//   brand/verseluma-mark-dark.png   the mark for dark backgrounds
//   build/icon.png                  1024×1024 app icon: the mark on a white rounded square
//   src/assets/logo-topbar.png      small light-on-dark logo for the operator window's top bar
//   src/assets/favicon.png          64×64 icon for the app's pages
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const SOURCE = path.join(ROOT, 'brand', 'verseluma-logo-source.webp')
const MARK_RIGHT_EDGE = 616 // the mark ends before the "V" of VerseLuma begins (measured on the 2000px source)

const RENDERER = `(async (sourcePath, markRightEdge) => {
  const fs = require('fs')
  const bitmap = await createImageBitmap(new Blob([fs.readFileSync(sourcePath)], { type: 'image/webp' }))
  const full = new OffscreenCanvas(bitmap.width, bitmap.height)
  full.getContext('2d').drawImage(bitmap, 0, 0)

  // Crops a region to the pixels that are actually drawn, plus a small margin.
  function trimmed(sourceCanvas, left, right, margin = 8) {
    const context = sourceCanvas.getContext('2d')
    const { data } = context.getImageData(left, 0, right - left, sourceCanvas.height)
    // Rows and columns with only a few drawn pixels are stray specks in the source, not part of the logo.
    const width = right - left
    const columns = new Array(width).fill(0)
    const rows = new Array(sourceCanvas.height).fill(0)
    for (let y = 0; y < sourceCanvas.height; y++) for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) { columns[x]++; rows[y]++ }
    }
    const minX = columns.findIndex(count => count > 3), maxX = columns.findLastIndex(count => count > 3)
    const top = rows.findIndex(count => count > 3), bottom = rows.findLastIndex(count => count > 3)
    const x0 = Math.max(0, left + minX - margin), y0 = Math.max(0, top - margin)
    const w = Math.min(sourceCanvas.width, left + maxX + margin + 1) - x0, h = Math.min(sourceCanvas.height, bottom + margin + 1) - y0
    const canvas = new OffscreenCanvas(w, h)
    const output = canvas.getContext('2d')
    output.drawImage(sourceCanvas, x0, y0, w, h, 0, 0, w, h)
    // The margin stays empty, so specks next to the logo are left out.
    const coreLeft = left + minX - x0, coreRight = left + maxX - x0 + 1, coreTop = top - y0, coreBottom = bottom - y0 + 1
    output.clearRect(0, 0, coreLeft, h)
    output.clearRect(coreRight, 0, w - coreRight, h)
    output.clearRect(0, 0, w, coreTop)
    output.clearRect(0, coreBottom, w, h - coreBottom)
    return canvas
  }

  // For dark backgrounds the navy parts become near-white; purple and gold stay as they are.
  function forDarkBackgrounds(canvas) {
    const copy = new OffscreenCanvas(canvas.width, canvas.height)
    const context = copy.getContext('2d')
    context.drawImage(canvas, 0, 0)
    const image = context.getImageData(0, 0, copy.width, copy.height)
    const pixels = image.data
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] && Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < 120) { pixels[i] = 0xf1; pixels[i + 1] = 0xf2; pixels[i + 2] = 0xff }
    }
    context.putImageData(image, 0, 0)
    return copy
  }

  function icon(mark, size = 1024) {
    const canvas = new OffscreenCanvas(size, size)
    const context = canvas.getContext('2d')
    const radius = size * 0.22
    context.fillStyle = '#ffffff'
    context.beginPath()
    context.roundRect(0, 0, size, size, radius)
    context.fill()
    const scale = Math.min((size * 0.74) / mark.width, (size * 0.74) / mark.height)
    const w = mark.width * scale, h = mark.height * scale
    context.imageSmoothingQuality = 'high'
    context.drawImage(mark, (size - w) / 2, (size - h) / 2 + size * 0.01, w, h)
    return canvas
  }

  const logo = trimmed(full, 0, full.width, 12)
  const mark = trimmed(full, 0, markRightEdge, 8)
  function scaled(canvas, height) {
    const width = Math.round(canvas.width * height / canvas.height)
    const small = new OffscreenCanvas(width, height)
    const context = small.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.drawImage(canvas, 0, 0, width, height)
    return small
  }
  const png = async canvas => Array.from(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()))
  return {
    'brand/verseluma-logo.png': await png(logo),
    'brand/verseluma-logo-dark.png': await png(forDarkBackgrounds(logo)),
    'brand/verseluma-mark.png': await png(mark),
    'brand/verseluma-mark-dark.png': await png(forDarkBackgrounds(mark)),
    'build/icon.png': await png(icon(mark)),
    'src/assets/logo-topbar.png': await png(scaled(forDarkBackgrounds(logo), 72)),
    'src/assets/favicon.png': await png(icon(mark, 64))
  }
})`

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } })
  await window.loadURL('about:blank')
  const outputs = await window.webContents.executeJavaScript(`${RENDERER}(${JSON.stringify(SOURCE)}, ${MARK_RIGHT_EDGE})`)
  fs.mkdirSync(path.join(ROOT, 'src', 'assets'), { recursive: true })
  for (const [relative, bytes] of Object.entries(outputs)) {
    fs.writeFileSync(path.join(ROOT, relative), Buffer.from(bytes))
    console.log(`wrote ${relative} (${Math.round(bytes.length / 1024)} KB)`)
  }
  app.quit()
})
