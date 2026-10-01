// Turns the master backgrounds ZIP into the downloads for registered churches.
//   node build-packs.mjs "D:\VerseLuma Backgrounds.zip"
// Pictures go into a still pack and videos into motion packs, each ZIP under 24 MB (Cloudflare serves files up
// to 25 MB). Names are tidied ("Mountain_lake_at_dawn_20260927220545.jpg" → "Mountain lake at dawn.jpg").
// Small previews of the pictures go to public/img/previews/ (public), the packs to public/packs/ (members only),
// and the list of packs to packs.json, which build.mjs shows on the Downloads page. Then run: node build.mjs
// Windows only: uses PowerShell to unzip, zip and make previews.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const source = process.argv[2]
if (!source || !fs.existsSync(source)) {
  console.error('Usage: node build-packs.mjs "path\\to\\VerseLuma Backgrounds.zip"')
  process.exit(1)
}
const LIMIT = 24 * 1024 * 1024
const STILL = new Set(['.jpg', '.jpeg', '.png', '.webp'])
const MOTION = new Set(['.mp4', '.webm', '.mov', '.m4v'])
const PACKS = path.join(ROOT, 'public', 'packs')
const PREVIEWS = path.join(ROOT, 'public', 'img', 'previews')

const ps = command => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' })
const quote = value => `'${String(value).replaceAll("'", "''")}'`

function walk(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(folder, entry.name)
    return entry.isDirectory() ? walk(full) : [full]
  })
}

// "Sunbeams_filtering_through_fores…_20260927222922.mp4" → "Sunbeams filtering through forest.mp4"
function tidyName(file, used) {
  const extension = path.extname(file).toLowerCase()
  let name = path.basename(file, path.extname(file)).replace(/_\d{8,}$/, '') // the generator's timestamp
  // The generator cuts long names with "\u2026": drop the cut-off word.
  const cut = /\u2026|\.\.\.$/.test(name)
  let words = name.replace(/\u2026|\.\.\.$/g, '').split(/[_\s]+/).filter(Boolean)
  if (cut && words.length > 2) words.pop()
  // Never name another product, and do not end on a word like "on", "with" or "against".
  const product = words.findIndex(word => /^easyw/i.test(word))
  if (product > 0) words = words.slice(0, words[product - 1].toLowerCase() === 'for' ? product - 1 : product)
  while (words.length > 2 && /^(on|in|at|of|for|with|and|the|a|to|through|against|over|under|from|into)$/i.test(words.at(-1))) words.pop()
  name = words.join(' ') || 'Background'
  name = name[0].toUpperCase() + name.slice(1)
  let candidate = name + extension
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${name} ${n}${extension}`
  used.add(candidate.toLowerCase())
  return candidate
}

// Splits files into groups whose total size stays under the limit.
function groups(files) {
  const out = []
  let current = []
  let size = 0
  for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
    if (current.length && size + file.size > LIMIT) { out.push(current); current = []; size = 0 }
    if (file.size > LIMIT) console.warn(`  ${file.name} is larger than 24 MB on its own and cannot be served; make it smaller.`)
    current.push(file)
    size += file.size
  }
  if (current.length) out.push(current)
  return out
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'verseluma-packs-'))
try {
  console.log('Unzipping…')
  ps(`Expand-Archive -LiteralPath ${quote(path.resolve(source))} -DestinationPath ${quote(path.join(work, 'in'))} -Force`)
  const used = new Set()
  const files = walk(path.join(work, 'in')).map(file => {
    const extension = path.extname(file).toLowerCase()
    const kind = STILL.has(extension) ? 'still' : MOTION.has(extension) ? 'motion' : null
    return kind && { file, kind, name: tidyName(file, used), size: fs.statSync(file).size }
  }).filter(Boolean)
  const stills = files.filter(file => file.kind === 'still')
  const motion = files.filter(file => file.kind === 'motion')
  console.log(`Found ${stills.length} pictures and ${motion.length} videos.`)

  fs.rmSync(PACKS, { recursive: true, force: true })
  fs.mkdirSync(PACKS, { recursive: true })
  const manifest = []
  for (const [kind, list, title, text] of [
    ['still', stills, 'Still backgrounds', 'High-resolution pictures for Scripture, songs and announcements.'],
    ['motion', motion, 'Motion backgrounds', 'Looping videos that play silently behind the words.']
  ]) {
    const parts = groups(list)
    parts.forEach((part, index) => {
      const label = parts.length > 1 ? ` — part ${index + 1} of ${parts.length}` : ''
      const zipName = `verseluma-${kind}-backgrounds${parts.length > 1 ? `-${index + 1}` : ''}.zip`
      const folder = path.join(work, 'out', zipName.replace('.zip', ''))
      fs.mkdirSync(folder, { recursive: true })
      for (const file of part) fs.copyFileSync(file.file, path.join(folder, file.name))
      ps(`Compress-Archive -Path ${quote(path.join(folder, '*'))} -DestinationPath ${quote(path.join(PACKS, zipName))} -CompressionLevel Optimal -Force`)
      const size = fs.statSync(path.join(PACKS, zipName)).size
      manifest.push({ title: title + label, text: `${part.length} ${kind === 'still' ? 'pictures' : 'videos'}. ${text}`, file: zipName, size: `${(size / 1024 / 1024).toFixed(1)} MB` })
      console.log(`  ${zipName}: ${part.length} files, ${(size / 1024 / 1024).toFixed(1)} MB`)
    })
  }

  // Small previews of the pictures (public), for the Register and Downloads pages.
  fs.rmSync(PREVIEWS, { recursive: true, force: true })
  fs.mkdirSync(PREVIEWS, { recursive: true })
  const previews = stills.slice().sort((a, b) => a.name.localeCompare(b.name))
  const script = previews.map((file, index) => `
    $img = [System.Drawing.Image]::FromFile(${quote(file.file)})
    $w = 480; $h = [int]($img.Height * 480 / $img.Width)
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($img, 0, 0, $w, $h)
    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $params = New-Object System.Drawing.Imaging.EncoderParameters 1
    $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 78L
    $bmp.Save(${quote(path.join(PREVIEWS, `preview-${index + 1}.jpg`))}, $codec, $params)
    $g.Dispose(); $bmp.Dispose(); $img.Dispose()`).join('\n')
  ps('Add-Type -AssemblyName System.Drawing\n' + script)
  fs.writeFileSync(path.join(ROOT, 'packs.json'), JSON.stringify({
    updated: new Date().toISOString().slice(0, 10),
    counts: { still: stills.length, motion: motion.length },
    previews: previews.map((file, index) => ({ src: `img/previews/preview-${index + 1}.jpg`, name: path.basename(file.name, path.extname(file.name)) })),
    packs: manifest
  }, null, 2) + '\n')
  console.log(`Made ${previews.length} previews. Now run: node build.mjs`)
} finally {
  fs.rmSync(work, { recursive: true, force: true })
}
