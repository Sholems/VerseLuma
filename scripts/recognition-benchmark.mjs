// Plays spoken phrases into the desktop app through a fake microphone and reports what it detects.
//
//   node scripts/recognition-benchmark.mjs                     synthetic phrases, packaged app, Vosk engine
//   node scripts/recognition-benchmark.mjs --dev               use the development build (run `npm run build` first)
//   node scripts/recognition-benchmark.mjs --engine whisper    compare with the Whisper engine
//   node scripts/recognition-benchmark.mjs --recordings DIR    use your own WAV recordings instead of synthetic speech
//
// Recordings are named after the reference they contain, e.g. "John 3.16.wav", "Romans 8.28-30.wav",
// "Psalms 23.wav" (whole chapter) or "none - announcements.wav" (should not detect anything).
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'

const args = process.argv.slice(2)
const option = name => { const index = args.indexOf(name); return index === -1 ? null : args[index + 1] }
const engine = option('--engine') || 'vosk'
const recordingsDir = option('--recordings')
const useDev = args.includes('--dev')
const waitSeconds = Number(option('--wait') || 20)
const debugPort = 9334

const SYNTHETIC_CASES = [
  ['Please turn with me to John chapter three verse sixteen', 'John 3:16'],
  ['Romans eight twenty eight', 'Romans 8:28'],
  ['First Corinthians chapter thirteen verses four to seven', '1 Corinthians 13:4–7'],
  ['Philippians four verse thirteen', 'Philippians 4:13'],
  ['Hebrews eleven verse one', 'Hebrews 11:1'],
  ['Galatians five twenty two', 'Galatians 5:22'],
  ['Second Timothy three sixteen', '2 Timothy 3:16'],
  ['Isaiah fifty three verse five', 'Isaiah 53:5'],
  ['Genesis one verse one', 'Genesis 1:1'],
  ['Matthew twenty eight nineteen', 'Matthew 28:19'],
  ['First Thessalonians five verse seventeen', '1 Thessalonians 5:17'],
  ['Revelation twenty one verse four', 'Revelation 21:4'],
  ['Let us read Psalm twenty three', 'Psalms 23'],
  ['God is faithful and his mercy endures forever, so lift up your hands and praise him', null],
  ['John and Mark went to the market with three friends', null]
]

function expectedFromFileName(file) {
  const name = basename(file, '.wav').trim()
  if (/^none\b/i.test(name)) return null
  return name.replace(/(\d+)\.(\d+)/, '$1:$2').replace(/-/, '–')
}

function synthesize(text, file) {
  const escape = value => value.replaceAll("'", "''")
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', [
    'Add-Type -AssemblyName System.Speech',
    '$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer',
    `$synth.SetOutputToWaveFile('${escape(file)}')`,
    `$synth.Speak('${escape(text)}')`,
    '$synth.Dispose()'
  ].join('; ')], { encoding: 'utf8', windowsHide: true })
  if (result.status !== 0) throw new Error(`Could not synthesize speech: ${result.stderr}`)
}

async function listPages() {
  const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`)
  return response.json()
}

async function evaluate(page, expression) {
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolvePromise, reject) => {
    socket.addEventListener('open', resolvePromise, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  const result = await new Promise((resolvePromise, reject) => {
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data)
      if (message.id !== 1) return
      if (message.error || message.result.exceptionDetails) reject(new Error(JSON.stringify(message.error || message.result.exceptionDetails)))
      else resolvePromise(message.result.result.value)
    })
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
  })
  socket.close()
  return result
}

async function poll(fn, predicate, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  let value
  while (Date.now() < deadline) {
    try { value = await fn(); if (predicate(value)) return value } catch {}
    await new Promise(done => setTimeout(done, 250))
  }
  return value
}

const readState = `({
  engine: document.querySelector('#engine')?.value,
  ready: document.querySelector('#listenButton small')?.textContent,
  reference: document.querySelector('#detectedReference')?.textContent,
  transcript: document.querySelector('#transcript')?.textContent
})`

async function runCase(audioFile) {
  const profileDirectory = mkdtempSync(join(workDir, 'profile-'))
  const executable = useDev
    ? resolve('node_modules', 'electron', 'dist', 'electron.exe')
    : resolve('release', 'win-unpacked', 'Spoken Word Presenter.exe')
  const app = spawn(executable, [
    ...(useDev ? ['.'] : []),
    `--remote-debugging-port=${debugPort}`,
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-audio-capture=${audioFile}`
  ], {
    env: { ...process.env, SPOKEN_WORD_USER_DATA: profileDirectory },
    stdio: 'ignore',
    windowsHide: true
  })

  try {
    const pages = await poll(listPages, items => items?.some(page => page.url.endsWith('/index.html')), 45_000)
    const operator = pages?.find(page => page.url.endsWith('/index.html'))
    if (!operator) return { transcript: '(the app did not start)' }
    await poll(() => evaluate(operator, readState), value => value?.engine, 20_000)
    await evaluate(operator, `(() => {
      const select = document.querySelector('#engine')
      if (select.value !== '${engine}') { select.value = '${engine}'; select.dispatchEvent(new Event('change')) }
    })()`)
    await poll(() => evaluate(operator, readState), value => /ready|unavailable/.test(value?.ready || ''), 120_000)
    const started = Date.now()
    await evaluate(operator, "document.querySelector('#listenButton').click()")
    const state = await poll(() => evaluate(operator, readState), value => value?.reference && !/^(No passage|Nothing on preview)/.test(value.reference), waitSeconds * 1000)
    return { ...state, seconds: ((Date.now() - started) / 1000).toFixed(1) }
  } finally {
    spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
    // Wait until the old instance has released the debugging port before the next case starts.
    await poll(() => listPages().then(() => false, () => true), Boolean, 15_000)
  }
}

const workDir = mkdtempSync(join(tmpdir(), 'spoken-word-benchmark-'))
try {
  const cases = recordingsDir
    ? readdirSync(recordingsDir).filter(file => file.toLowerCase().endsWith('.wav'))
      .map(file => ({ label: file, file: resolve(recordingsDir, file), expected: expectedFromFileName(file) }))
    : SYNTHETIC_CASES.map(([text, expected], index) => {
      const file = join(workDir, `case-${index}.wav`)
      synthesize(text, file)
      return { label: text, file, expected }
    })

  console.log(`Engine: ${engine}  ·  App: ${useDev ? 'development build' : 'packaged'}  ·  Cases: ${cases.length}\n`)
  let correct = 0
  for (const testCase of cases) {
    const state = await runCase(testCase.file)
    const detected = state?.reference && !/^(No passage|Nothing on preview)/.test(state.reference) ? state.reference.replace(/ · [A-Z0-9-]+$/, '') : null
    const ok = detected === testCase.expected
    if (ok) correct++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${testCase.label}`)
    console.log(`      expected ${testCase.expected ?? 'nothing'}, got ${detected ?? 'nothing'}${detected ? ` after ${state.seconds}s` : ''}`)
    console.log(`      heard: ${state?.transcript ?? '(no response)'}`)
  }
  console.log(`\n${correct}/${cases.length} correct`)
} finally {
  await new Promise(done => setTimeout(done, 1000))
  try { rmSync(workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }) } catch {}
}
