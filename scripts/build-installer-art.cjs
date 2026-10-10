// Draws the installer artwork with Electron: the sidebar (welcome and finish pages), the header strip and the
// installer icon. Run with: electron scripts/build-installer-art.cjs
const { app, BrowserWindow, nativeImage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '..')
const BUILD = path.join(ROOT, 'build')
const url = file => pathToFileURL(file).href
const FONT = file => url(path.join(ROOT, 'node_modules/@fontsource/poppins/files', file))
const MARK = url(path.join(ROOT, 'brand/verseluma-mark-dark.png'))
const LOGO = url(path.join(ROOT, 'brand/verseluma-logo.png'))

const BASE = `<meta charset="utf-8"><style>
@font-face { font-family: P; font-weight: 600; src: url(${FONT('poppins-latin-600-normal.woff2')}); }
@font-face { font-family: P; font-weight: 800; src: url(${FONT('poppins-latin-800-normal.woff2')}); }
* { margin: 0; box-sizing: border-box; } html, body { overflow: hidden; font-family: P, "Segoe UI", sans-serif; }
</style>`

// The welcome/finish sidebar is 164 × 314; drawn at 2× and scaled down for crisp edges.
const SIDEBAR = `${BASE}<body style="width:328px;height:628px;position:relative;color:#fff;
  background: radial-gradient(260px 220px at 85% 8%, rgba(150,90,255,.75), transparent 70%),
              radial-gradient(260px 260px at 10% 92%, rgba(255,170,70,.35), transparent 70%),
              linear-gradient(170deg, #241052 0%, #0f0a2c 55%, #170821 100%)">
  ${Array.from({ length: 14 }, (_, i) => `<i style="position:absolute;left:${(i * 53) % 96}%;top:${(i * 37) % 96}%;font-style:normal;color:#ffe6a3;opacity:${0.25 + (i % 3) * 0.2};font-size:${10 + (i * 5) % 14}px;text-shadow:0 0 8px #ffcc5c">✦</i>`).join('')}
  <div style="position:absolute;left:0;right:0;top:110px;display:flex;justify-content:center">
    <div style="width:170px;height:170px;border-radius:44px;display:grid;place-items:center;background:rgba(255,255,255,.08);border:2px solid rgba(255,255,255,.18);box-shadow:0 0 60px rgba(150,90,255,.6)">
      <img src="${MARK}" style="width:120px;height:120px;object-fit:contain">
    </div>
  </div>
  <div style="position:absolute;left:0;right:0;top:320px;text-align:center;font-weight:800;font-size:40px;letter-spacing:-.01em">VerseLuma</div>
  <div style="position:absolute;left:26px;right:26px;top:376px;text-align:center;font-weight:600;font-size:19px;line-height:1.45;color:#d9d3f5">Scripture, songs &amp; slides<br><span style="color:#ffcc5c">beautifully on screen</span></div>
  <div style="position:absolute;left:0;right:0;bottom:30px;text-align:center;font-weight:600;font-size:16px;color:#a8a1cf">verseluma.com</div>
</body>`

// The header strip at the top of the other pages is 150 × 57 (right-hand side of a white bar).
const HEADER = `${BASE}<body style="width:300px;height:114px;display:flex;align-items:center;justify-content:flex-end;padding-right:18px;background:#fff">
  <img src="${LOGO}" style="height:58px;filter:none">
</body>`

async function capture(html, width, height) {
  const file = path.join(app.getPath('temp'), `verseluma-art-${width}.html`)
  fs.writeFileSync(file, html)
  const win = new BrowserWindow({ show: false, width, height, useContentSize: true, enableLargerThanScreen: true, webPreferences: { offscreen: true } })
  win.setContentSize(width, height)
  await win.loadURL(url(file))
  await new Promise(resolve => setTimeout(resolve, 800))
  const image = await win.webContents.capturePage({ x: 0, y: 0, width, height })
  win.destroy()
  fs.rmSync(file, { force: true })
  return image
}

// A 24-bit BMP, as NSIS requires for its pictures.
function writeBmp(file, image, width, height) {
  const bitmap = image.resize({ width, height, quality: 'best' }).toBitmap() // BGRA
  const row = Math.ceil((width * 3) / 4) * 4
  const data = Buffer.alloc(54 + row * height)
  data.write('BM', 0)
  data.writeUInt32LE(data.length, 2)
  data.writeUInt32LE(54, 10)
  data.writeUInt32LE(40, 14)
  data.writeInt32LE(width, 18)
  data.writeInt32LE(height, 22)
  data.writeUInt16LE(1, 26)
  data.writeUInt16LE(24, 28)
  data.writeUInt32LE(row * height, 34)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const source = ((height - 1 - y) * width + x) * 4
      const target = 54 + y * row + x * 3
      data[target] = bitmap[source]
      data[target + 1] = bitmap[source + 1]
      data[target + 2] = bitmap[source + 2]
    }
  }
  fs.writeFileSync(file, data)
}

// A Windows icon with every common size: small sizes as 32-bit bitmaps, 256 as PNG.
function writeIco(file, source) {
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const entries = sizes.map(size => {
    const image = source.resize({ width: size, height: size, quality: 'best' })
    if (size === 256) return { size, data: image.toPNG() }
    const bgra = image.toBitmap()
    const mask = Math.ceil(size / 32) * 4 * size
    const data = Buffer.alloc(40 + size * size * 4 + mask)
    data.writeUInt32LE(40, 0)
    data.writeInt32LE(size, 4)
    data.writeInt32LE(size * 2, 8)
    data.writeUInt16LE(1, 12)
    data.writeUInt16LE(32, 14)
    data.writeUInt32LE(size * size * 4 + mask, 20)
    for (let y = 0; y < size; y++) bgra.copy(data, 40 + y * size * 4, (size - 1 - y) * size * 4, (size - y) * size * 4)
    return { size, data }
  })
  const header = Buffer.alloc(6 + entries.length * 16)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(entries.length, 4)
  let offset = header.length
  entries.forEach((entry, index) => {
    const at = 6 + index * 16
    header[at] = entry.size === 256 ? 0 : entry.size
    header[at + 1] = entry.size === 256 ? 0 : entry.size
    header.writeUInt16LE(1, at + 4)
    header.writeUInt16LE(32, at + 6)
    header.writeUInt32LE(entry.data.length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    offset += entry.data.length
  })
  fs.writeFileSync(file, Buffer.concat([header, ...entries.map(entry => entry.data)]))
}

// One picture per run (a second offscreen page in the same run does not always load); the script runs itself again
// for the header.
app.whenReady().then(async () => {
  if (process.env.VERSELUMA_ART === 'header') {
    writeBmp(path.join(BUILD, 'installerHeader.bmp'), await capture(HEADER, 300, 114), 150, 57)
    app.quit()
    return
  }
  const sidebar = await capture(SIDEBAR, 328, 628)
  writeBmp(path.join(BUILD, 'installerSidebar.bmp'), sidebar, 164, 314)
  writeBmp(path.join(BUILD, 'uninstallerSidebar.bmp'), sidebar, 164, 314)
  writeIco(path.join(BUILD, 'icon.ico'), nativeImage.createFromPath(path.join(BUILD, 'icon.png')))
  require('node:child_process').spawnSync(process.execPath, [__filename], { env: { ...process.env, VERSELUMA_ART: 'header' }, stdio: 'ignore' })
  console.log('Installer artwork written to build/.')
  app.quit()
})
