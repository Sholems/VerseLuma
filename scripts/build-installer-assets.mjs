import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')

function rgb(hex) {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function mix(a, b, amount) {
  return a.map((channel, index) => Math.round(channel * (1 - amount) + b[index] * amount))
}

function setPixel(pixels, width, height, x, y, color) {
  if (x < 0 || y < 0 || x >= width || y >= height) return
  const offset = (y * width + x) * 3
  pixels[offset] = color[0]
  pixels[offset + 1] = color[1]
  pixels[offset + 2] = color[2]
}

function fillRect(pixels, width, height, left, top, rectWidth, rectHeight, color) {
  for (let y = top; y < top + rectHeight; y++) {
    for (let x = left; x < left + rectWidth; x++) setPixel(pixels, width, height, x, y, color)
  }
}

function drawLine(pixels, width, height, x1, y1, x2, y2, thickness, color) {
  const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))
  for (let step = 0; step <= steps; step++) {
    const x = Math.round(x1 + ((x2 - x1) * step) / Math.max(1, steps))
    const y = Math.round(y1 + ((y2 - y1) * step) / Math.max(1, steps))
    fillRect(pixels, width, height, x - Math.floor(thickness / 2), y - Math.floor(thickness / 2), thickness, thickness, color)
  }
}

function writeBmp(file, width, height, paint) {
  const pixels = new Uint8Array(width * height * 3)
  paint(pixels, width, height)

  const rowStride = Math.ceil((width * 3) / 4) * 4
  const pixelBytes = rowStride * height
  const headerBytes = 54
  const output = Buffer.alloc(headerBytes + pixelBytes)

  output.write('BM', 0, 'ascii')
  output.writeUInt32LE(output.length, 2)
  output.writeUInt32LE(headerBytes, 10)
  output.writeUInt32LE(40, 14)
  output.writeInt32LE(width, 18)
  output.writeInt32LE(height, 22)
  output.writeUInt16LE(1, 26)
  output.writeUInt16LE(24, 28)
  output.writeUInt32LE(pixelBytes, 34)

  for (let y = 0; y < height; y++) {
    const sourceY = height - 1 - y
    for (let x = 0; x < width; x++) {
      const source = (sourceY * width + x) * 3
      const target = headerBytes + y * rowStride + x * 3
      output[target] = pixels[source + 2]
      output[target + 1] = pixels[source + 1]
      output[target + 2] = pixels[source]
    }
  }

  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, output)
}

function paintSidebar(pixels, width, height) {
  const top = rgb('#07101f')
  const bottom = rgb('#111827')
  const indigo = rgb('#4f46e5')
  const gold = rgb('#f5b82e')
  const white = rgb('#f8fafc')

  for (let y = 0; y < height; y++) {
    const base = mix(top, bottom, y / Math.max(1, height - 1))
    for (let x = 0; x < width; x++) {
      const glow = Math.max(0, 1 - Math.hypot(x - width * 0.2, y - height * 0.22) / 150)
      setPixel(pixels, width, height, x, y, mix(base, indigo, glow * 0.36))
    }
  }

  fillRect(pixels, width, height, 0, height - 12, width, 12, gold)
  drawLine(pixels, width, height, 34, 56, 57, 126, 9, white)
  drawLine(pixels, width, height, 57, 126, 86, 42, 9, indigo)
  drawLine(pixels, width, height, 96, 42, 96, 126, 10, white)
  drawLine(pixels, width, height, 96, 126, 132, 126, 10, indigo)
  drawLine(pixels, width, height, 32, 194, 132, 194, 2, mix(white, indigo, 0.45))
  drawLine(pixels, width, height, 32, 210, 110, 210, 2, mix(white, gold, 0.35))
  drawLine(pixels, width, height, 32, 226, 124, 226, 2, mix(white, indigo, 0.45))
}

function paintHeader(pixels, width, height) {
  const left = rgb('#ffffff')
  const right = rgb('#eef2ff')
  const indigo = rgb('#4f46e5')
  const gold = rgb('#f5b82e')
  const ink = rgb('#0f172a')

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) setPixel(pixels, width, height, x, y, mix(left, right, x / Math.max(1, width - 1)))
  }

  fillRect(pixels, width, height, 0, height - 3, width, 3, gold)
  drawLine(pixels, width, height, 12, 12, 25, 43, 5, ink)
  drawLine(pixels, width, height, 25, 43, 39, 8, 5, indigo)
  drawLine(pixels, width, height, 46, 9, 46, 43, 6, ink)
  drawLine(pixels, width, height, 46, 43, 65, 43, 6, indigo)
  fillRect(pixels, width, height, 76, 18, 58, 4, ink)
  fillRect(pixels, width, height, 76, 29, 44, 4, indigo)
  fillRect(pixels, width, height, 76, 40, 28, 4, gold)
}

writeBmp(resolve(root, 'build', 'installerSidebar.bmp'), 164, 314, paintSidebar)
writeBmp(resolve(root, 'build', 'installerHeader.bmp'), 150, 57, paintHeader)
console.log('wrote build/installerSidebar.bmp and build/installerHeader.bmp')
