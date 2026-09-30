// Makes the Microsoft Store (MSIX) tile images in build/appx/ from the VerseLuma mark (brand/verseluma-mark.png).
// Run with Electron: node_modules/electron/dist/electron.exe scripts/build-store-assets.cjs
// Each tile is the mark centred on a transparent background; Windows fills the tile with the brand colour.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const SOURCE = path.join(ROOT, 'brand', 'verseluma-mark.png')
const OUTPUT = path.join(ROOT, 'build', 'appx')

// [file, width, height, share of the shorter side the mark fills]
const TILES = [
  ['StoreLogo.png', 50, 50, 0.9],
  ['Square44x44Logo.png', 44, 44, 0.92],
  ['SmallTile.png', 71, 71, 0.7],
  ['Square150x150Logo.png', 150, 150, 0.62],
  ['Wide310x150Logo.png', 310, 150, 0.62],
  ['LargeTile.png', 310, 310, 0.6],
  ['SplashScreen.png', 620, 300, 0.55]
]

const RENDERER = `(async (sourcePath, tiles) => {
  const fs = require('fs')
  const bitmap = await createImageBitmap(new Blob([fs.readFileSync(sourcePath)], { type: 'image/png' }))
  const results = []
  for (const [file, width, height, share] of tiles) {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    const scale = Math.min(width, height) * share / Math.max(bitmap.width, bitmap.height)
    const w = bitmap.width * scale
    const h = bitmap.height * scale
    context.drawImage(bitmap, (width - w) / 2, (height - h) / 2, w, h)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    results.push([file, Array.from(new Uint8Array(await blob.arrayBuffer()))])
  }
  return results
})`

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } })
  await window.loadURL('about:blank')
  const outputs = await window.webContents.executeJavaScript(`${RENDERER}(${JSON.stringify(SOURCE)}, ${JSON.stringify(TILES)})`)
  fs.mkdirSync(OUTPUT, { recursive: true })
  for (const [file, bytes] of outputs) {
    fs.writeFileSync(path.join(OUTPUT, file), Buffer.from(bytes))
    console.log('wrote build/appx/' + file)
  }
  app.quit()
})
