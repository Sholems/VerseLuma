// Plays spoken phrases into the desktop app through a fake microphone and reports what it detects.
//
//   node scripts/recognition-benchmark.mjs --engine all       compare every voice engine the app exposes
//   node scripts/recognition-benchmark.mjs --dev              use the development build (run `npm run build` first)
//   node scripts/recognition-benchmark.mjs --engine whisper   compare one engine
//   node scripts/recognition-benchmark.mjs --recordings DIR   use your own WAV recordings instead of synthetic speech
//   node scripts/recognition-benchmark.mjs --json FILE        save machine-readable results
//   node scripts/recognition-benchmark.mjs --limit 5          run a short smoke comparison
//
// Recordings are named after the reference they contain, e.g. "John 3.16.wav", "Romans 8.28-30.wav",
// "Psalms 23.wav" (whole chapter) or "none - announcements.wav" (should not detect anything).
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { VOICE_ENGINE_OPTIONS } from '../src/voice-engines.js'

const args = process.argv.slice(2)
const option = name => { const index = args.indexOf(name); return index === -1 ? null : args[index + 1] }
const requestedEngine = option('--engine') || 'all'
const recordingsDir = option('--recordings')
const useDev = args.includes('--dev')
const waitSeconds = Number(option('--wait') || 25)
const limit = Number(option('--limit') || 0)
const jsonPath = option('--json')
const debugPort = Number(option('--port') || 9334)
const allEngines = VOICE_ENGINE_OPTIONS.map(option => option.value)
const engines = requestedEngine === 'all' ? allEngines : [requestedEngine]
const engineLabels = new Map(VOICE_ENGINE_OPTIONS.map(option => [option.value, option.label]))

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

function normalizeDetected(value) {
  return value && !/^(No passage|Nothing on preview)/.test(value) ? value.replace(/ · [A-Z0-9-]+$/, '') : null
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
    try {
      value = await fn()
      if (predicate(value)) return value
    } catch {}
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

async function runCase(audioFile, engine) {
  const profileDirectory = mkdtempSync(join(workDir, 'profile-'))
  const executable = useDev
    ? resolve('node_modules', 'electron', 'dist', 'electron.exe')
    : resolve('release', 'win-unpacked', 'VerseLuma.exe')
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
    if (!operator) return { skipped: false, transcript: '(the app did not start)' }
    await poll(() => evaluate(operator, readState), value => value?.engine, 20_000)
    await evaluate(operator, `(() => {
      const select = document.querySelector('#engine')
      const value = ${JSON.stringify(engine)}
      if (select.value !== value) { select.value = value; select.dispatchEvent(new Event('change')) }
    })()`)
    const readyState = await poll(() => evaluate(operator, readState), value => /ready|unavailable/.test(value?.ready || ''), 120_000)
    if (/unavailable/i.test(readyState?.ready || '')) return { ...readyState, skipped: true }
    const started = Date.now()
    await evaluate(operator, "document.querySelector('#listenButton').click()")
    const state = await poll(() => evaluate(operator, readState), value => normalizeDetected(value?.reference), waitSeconds * 1000)
    return { ...state, skipped: false, seconds: Number(((Date.now() - started) / 1000).toFixed(1)) }
  } finally {
    spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
    await poll(() => listPages().then(() => false, () => true), Boolean, 15_000)
  }
}

async function runEngine(engine, cases) {
  console.log(`\nEngine: ${engine} - ${engineLabels.get(engine) || 'custom'}  ·  App: ${useDev ? 'development build' : 'packaged'}  ·  Cases: ${cases.length}`)
  let correct = 0
  let skipped = false
  const results = []
  for (const testCase of cases) {
    const state = await runCase(testCase.file, engine)
    if (state.skipped) {
      skipped = true
      console.log(`SKIP  ${engine}: ${state.ready || state.transcript || 'engine unavailable'}`)
      break
    }
    const detected = normalizeDetected(state?.reference)
    const ok = detected === testCase.expected
    if (ok) correct++
    const result = {
      label: testCase.label,
      expected: testCase.expected,
      detected,
      ok,
      seconds: state.seconds ?? null,
      transcript: state?.transcript ?? ''
    }
    results.push(result)
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${testCase.label}`)
    console.log(`      expected ${testCase.expected ?? 'nothing'}, got ${detected ?? 'nothing'}${detected ? ` after ${state.seconds}s` : ''}`)
    console.log(`      heard: ${state?.transcript ?? '(no response)'}`)
  }
  const accuracy = skipped ? 0 : correct / cases.length
  console.log(skipped ? 'Skipped: required local files are not installed.' : `${correct}/${cases.length} correct (${Math.round(accuracy * 100)}%)`)
  return { engine, label: engineLabels.get(engine) || engine, skipped, correct, total: cases.length, accuracy, results }
}

const workDir = mkdtempSync(join(tmpdir(), 'verseluma-benchmark-'))
try {
  for (const engine of engines) {
    if (!allEngines.includes(engine)) throw new Error(`Unknown engine "${engine}". Use one of: ${allEngines.join(', ')}, all`)
  }

  const cases = (recordingsDir
    ? readdirSync(recordingsDir).filter(file => file.toLowerCase().endsWith('.wav'))
      .map(file => ({ label: file, file: resolve(recordingsDir, file), expected: expectedFromFileName(file) }))
    : SYNTHETIC_CASES.map(([text, expected], index) => {
      const file = join(workDir, `case-${index}.wav`)
      synthesize(text, file)
      return { label: text, file, expected }
    })).slice(0, limit > 0 ? limit : undefined)

  const summaries = []
  for (const engine of engines) summaries.push(await runEngine(engine, cases))

  const ranked = summaries.filter(result => !result.skipped).sort((a, b) => b.accuracy - a.accuracy || a.engine.localeCompare(b.engine))
  if (ranked.length) {
    console.log('\nRecognition ranking:')
    for (const result of ranked) {
      console.log(`- ${result.engine}: ${result.correct}/${result.total} (${Math.round(result.accuracy * 100)}%)`)
    }
  }
  const skipped = summaries.filter(result => result.skipped)
  if (skipped.length) {
    console.log('\nSkipped engines:')
    for (const result of skipped) console.log(`- ${result.engine}: missing optional model/runtime files`)
  }

  if (jsonPath) {
    mkdirSync(dirname(resolve(jsonPath)), { recursive: true })
    writeFileSync(resolve(jsonPath), `${JSON.stringify({ createdAt: new Date().toISOString(), useDev, recordingsDir: recordingsDir || null, waitSeconds, summaries }, null, 2)}\n`)
  }
} finally {
  await new Promise(done => setTimeout(done, 1000))
  try { rmSync(workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }) } catch {}
}
