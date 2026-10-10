const fs = require('node:fs')
const path = require('node:path')
const { MODELS } = require('../electron/offline-speech.cjs')

const ROOT = path.resolve(__dirname, '..')
const requiredWhisperModels = Object.values(MODELS).filter(model => model.required !== false)

const required = [
  ...['whisper-cli.exe', 'LICENSES.txt', ...requiredWhisperModels.map(model => model.file)]
    .map(file => path.join(ROOT, 'vendor', 'whisper', file)),
  ...['vosk-model-small-en-us-0.15.tar.gz', 'vosk-model-small-en-in-0.4.tar.gz', 'LICENSE.txt']
    .map(file => path.join(ROOT, 'vendor', 'vosk', file))
]

const missing = required.filter(file => !fs.existsSync(file))
if (missing.length) {
  console.error('Missing offline speech resources:')
  for (const file of missing) console.error(`- ${path.relative(ROOT, file)}`)
  process.exit(1)
}

console.log('Offline speech resources are present.')
