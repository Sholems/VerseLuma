const fs = require('node:fs')
const path = require('node:path')
const { MODELS } = require('../electron/offline-speech.cjs')

const ROOT = path.resolve(__dirname, '..')
const required = [
  ...['whisper-cli.exe', 'whisper-server.exe', 'LICENSES.txt', 'ggml-silero-v5.1.2.bin', ...Object.values(MODELS).map(model => model.file)]
    .map(file => path.join(ROOT, 'vendor', 'whisper', file))
]

const missing = required.filter(file => !fs.existsSync(file))
if (missing.length) {
  console.error('Missing offline speech resources:')
  for (const file of missing) console.error(`- ${path.relative(ROOT, file)}`)
  process.exit(1)
}

console.log('Offline speech resources are present.')
