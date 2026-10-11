import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const executable = resolve('release', 'win-unpacked', 'VerseLuma.exe')
const debugPort = 9333
const speechSample = resolve(tmpdir(), 'spoken-word-desktop-smoke.wav')
const userDataDirectory = mkdtempSync(join(tmpdir(), 'spoken-word-smoke-profile-'))
const synthesis = spawnSync('powershell.exe', ['-NoProfile', '-Command', [
  'Add-Type -AssemblyName System.Speech',
  '$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer',
  `$synth.SetOutputToWaveFile('${speechSample.replaceAll("'", "''")}')`,
  `$synth.SpeakSsml('<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US"><break time="800ms"/>John chapter three verse sixteen<break time="800ms"/></speak>')`,
  '$synth.Dispose()'
].join('; ')], { encoding: 'utf8', windowsHide: true })
if (synthesis.status !== 0) throw new Error(`Could not create offline speech sample: ${synthesis.stderr}`)
const speechSampleBase64 = readFileSync(speechSample).toString('base64')
const app = spawn(executable, [
  `--remote-debugging-port=${debugPort}`,
  '--disable-gpu',
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  `--use-file-for-fake-audio-capture=${speechSample}`
], {
  env: { ...process.env, SPOKEN_WORD_USER_DATA: userDataDirectory },
  stdio: 'ignore',
  windowsHide: true
})

async function waitForPages(predicate, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`)
      const pages = await response.json()
      if (predicate(pages)) return pages
    } catch {}
    await new Promise(resolvePromise => setTimeout(resolvePromise, 250))
  }
  throw new Error('Timed out waiting for the desktop application')
}

async function protocolCall(page, method, params = {}) {
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolvePromise, reject) => {
    socket.addEventListener('open', resolvePromise, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })

  const id = 1
  const result = await new Promise((resolvePromise, reject) => {
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data)
      if (message.id !== id) return
      if (message.error) reject(new Error(message.error.message))
      else if (message.result.exceptionDetails) reject(new Error(message.result.exceptionDetails.text))
      else resolvePromise(message.result.result)
    })
    socket.send(JSON.stringify({
      id,
      method,
      params
    }))
  })
  socket.close()
  return result
}

async function evaluate(page, expression) {
  const result = await protocolCall(page, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  return result.value
}

async function waitForEvaluation(page, expression, predicate, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  let value
  while (Date.now() < deadline) {
    try {
      value = await evaluate(page, expression)
      if (predicate(value)) return value
    } catch {}
    await new Promise(resolvePromise => setTimeout(resolvePromise, 250))
  }
  return value
}

try {
  const pages = await waitForPages(items => items.some(page => page.url.endsWith('/index.html')))
  const operator = pages.find(page => page.url.endsWith('/index.html'))
  const operatorState = await waitForEvaluation(operator, `({
    bridgeReady: window.spokenWordDesktop?.isDesktop === true,
    appReady: Boolean(document.querySelector('#app')?.children.length),
    audioSettingsReady: Boolean(document.querySelector('#audioInput') && document.querySelector('#testAudio') && document.querySelector('#audioMeter')),
    title: document.title
  })`, value => value?.bridgeReady && value?.appReady && value?.audioSettingsReady)
  if (!operatorState.bridgeReady || !operatorState.appReady || !operatorState.audioSettingsReady) {
    throw new Error(`Operator window did not initialize: ${JSON.stringify(operatorState)}`)
  }

  const speechStatus = await evaluate(operator, 'window.spokenWordDesktop.getSpeechEngineStatus()')
  if (!speechStatus?.available) throw new Error(`Offline speech engine did not start: ${JSON.stringify(speechStatus)}`)
  const transcript = await evaluate(operator, `(async () => {
    const binary = atob('${speechSampleBase64}')
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
    return window.spokenWordDesktop.transcribeAudio(bytes)
  })()`)
  if (!/john.*(?:three|3).*verse.*(?:sixteen|16)/i.test(transcript?.text || '')) {
    throw new Error(`Offline speech result was not recognised: ${JSON.stringify(transcript)}`)
  }

  await evaluate(operator, "document.querySelector('#listenButton').click()")
  const liveRecognition = await waitForEvaluation(operator, `({
    transcript: document.querySelector('#transcript')?.textContent,
    reference: document.querySelector('#detectedReference')?.textContent,
    status: document.querySelector('#audioStatus')?.textContent,
    badge: document.querySelector('#listenBadge')?.textContent,
    level: document.querySelector('#audioMeter')?.getAttribute('aria-valuenow')
  })`, value => value?.reference?.startsWith('John 3:16 ·'), 45000)
  if (!liveRecognition?.reference?.startsWith('John 3:16 ·')) {
    throw new Error(`Live microphone recognition did not detect Scripture: ${JSON.stringify(liveRecognition)}`)
  }
  // The fake microphone repeats "John 3:16" forever; stop listening so it does not keep replacing the preview
  // while the keyboard, projector and stage steps below run.
  await evaluate(operator, "document.querySelector('#listenButton').click()")
  const stopped = await waitForEvaluation(operator, "document.querySelector('#listenButton strong')?.textContent", value => value === 'Start listening')
  if (stopped !== 'Start listening') throw new Error(`Listening did not stop: ${stopped}`)

  await evaluate(operator, `(() => {
    document.querySelector('.tab[data-tab="scripture"]').click()
    const input = document.querySelector('#referenceInput')
    input.value = ''
    input.focus()
  })()`)
  await protocolCall(operator, 'Input.insertText', { text: 'Romans 8:28' })
  const typedReference = await evaluate(operator, "document.querySelector('#referenceInput').value")
  if (typedReference !== 'Romans 8:28') throw new Error(`Physical Scripture input was lost: ${typedReference}`)
  await evaluate(operator, `document.querySelector('#referenceInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`)
  const searchPreview = await waitForEvaluation(operator, "document.querySelector('#detectedReference')?.textContent", value => value?.startsWith('Romans 8:28 ·'))
  if (!searchPreview?.startsWith('Romans 8:28 ·')) throw new Error(`Keyboard search did not preview Scripture: ${searchPreview}`)
  await evaluate(operator, `document.querySelector('#referenceInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))`)
  const searchLive = await waitForEvaluation(operator, "document.querySelector('#liveReference')?.textContent", value => value?.startsWith('Romans 8:28'))
  if (!searchLive?.startsWith('Romans 8:28')) throw new Error(`Shift+Enter did not send the preview live: ${searchLive}`)

  const templateDialog = await evaluate(operator, `(() => {
    document.querySelector('.tab[data-tab="service"]').click()
    document.querySelector('[data-save-template]').click()
    return { open: document.querySelector('#inputDialog').open, active: document.activeElement?.id }
  })()`)
  if (!templateDialog.open || templateDialog.active !== 'inputDialogValue') {
    throw new Error(`Service template input was not focused immediately: ${JSON.stringify(templateDialog)}`)
  }
  await protocolCall(operator, 'Input.insertText', { text: 'Desktop smoke template' })
  await evaluate(operator, "document.querySelector('#inputDialogForm').requestSubmit()")
  const templateSaved = await waitForEvaluation(operator, "[...document.querySelectorAll('#serviceTemplate option')].some(option => option.textContent === 'Desktop smoke template')", Boolean)
  if (!templateSaved) throw new Error('Typing and saving a service template did not work')

  await evaluate(operator, 'window.spokenWordDesktop.openOutput()')
  const outputPages = await waitForPages(items => items.some(page => page.url.endsWith('/output.html')))
  const output = outputPages.find(page => page.url.endsWith('/output.html'))

  await evaluate(operator, `window.spokenWordDesktop.sendToOutput({
    mode: 'content',
    slide: { reference: 'John 1:1', translation: 'KJV', verses: [{ number: 1, text: 'In the beginning was the Word.' }] },
    style: { backgroundId: 'midnight', font: 'sitka', size: 100, bold: false, effect: 'shadow', align: 'center', referencePosition: 'below', verseNumbers: true, versesPerSlide: 'auto', textColor: 'auto', dim: 35 },
    background: { id: 'midnight', kind: 'gradient', text: '#ffffff', css: '#0b2344' },
    branding: { name: 'VerseLuma test', line: 'Welcome', logoUrl: null, layout: 'name', corner: 'off', cornerSize: 9, cornerOpacity: 85, logoCard: false }
  })`)
  const outputReady = await waitForEvaluation(
    output,
    "[...document.querySelectorAll('.stage-content')].some(node => node.querySelector('.stage-reference')?.textContent.startsWith('John 1:1') && node.textContent.includes('In the beginning'))",
    Boolean
  )
  if (!outputReady) throw new Error('Projector window did not receive the Scripture payload')

  await evaluate(operator, `(() => {
    document.querySelector('#displayButton').click()
    document.querySelector('#stageMessageInput').value = 'Two minutes left'
    document.querySelector('[data-send-message]').click()
  })()`)
  await evaluate(operator, 'window.spokenWordDesktop.openStage()')
  const stagePages = await waitForPages(items => items.some(page => page.url.endsWith('/stage.html')))
  const stage = stagePages.find(page => page.url.endsWith('/stage.html'))
  const stageReady = await waitForEvaluation(stage, `({
    heading: document.querySelector('#currentHeading')?.textContent,
    current: document.querySelector('#currentText')?.textContent,
    message: document.querySelector('#message')?.textContent
  })`, value => value?.heading?.startsWith('Romans 8:28') && value?.current && !value.current.includes('Nothing on the projector') && value?.message === 'Two minutes left')
  if (!stageReady?.heading?.startsWith('Romans 8:28')) throw new Error(`Stage display did not receive its feed: ${JSON.stringify(stageReady)}`)

  const easyWorshipProfiles = await evaluate(operator, `window.spokenWordDesktop.scanEasyWorship(${JSON.stringify(userDataDirectory)})`)
  if (!Array.isArray(easyWorshipProfiles) || easyWorshipProfiles.length) throw new Error('Packaged EasyWorship worker did not return an empty profile scan')
  if (!existsSync(join(userDataDirectory, 'verseluma.sqlite3'))) throw new Error('Desktop data was not migrated to SQLite')
  console.log('Desktop smoke test passed: SQLite persistence, EasyWorship worker, live microphone recognition, offline speech, operator, projector, stage display, and Scripture handoff are working.')
} finally {
  rmSync(speechSample, { force: true })
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
  } else {
    app.kill('SIGTERM')
  }
  await new Promise(resolvePromise => setTimeout(resolvePromise, 1000))
  try { rmSync(userDataDirectory, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }) } catch {}
}
