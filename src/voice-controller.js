import {
  AUDIO_INPUT_STORAGE_KEY,
  AudioInputMonitor,
  chooseAudioInput,
  getAudioErrorMessage
} from './audio-input.js'
import { OfflineRecognitionController } from './offline-recognition.js'
import { TranscriptDetector, findCompleteDetection, findSettledDetection } from './transcript-detector.js'
import { VoskRecognitionController, loadVoskModel, voskModelUrl } from './vosk-recognition.js'

// The engines: Vosk alone (instant), Whisper alone (full transcript), or both — Vosk shows the passage at once and
// Whisper's more accurate hearing confirms or corrects it a moment later.
const ENGINES = ['vosk', 'both', 'whisper']

// A sound check: listen for a few seconds and judge the level, noise and clipping.
export function judgeSoundCheck(levels) {
  if (!levels.length) return { verdict: 'none', message: 'No sound reached VerseLuma. Check the input and the cable.' }
  const sorted = [...levels].sort((a, b) => a - b)
  const at = share => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]
  const floor = at(0.1)
  const speech = at(0.85)
  const peak = sorted.at(-1)
  if (peak < 0.04) return { verdict: 'silent', message: 'Almost no sound. Is the right input chosen, and is the mixer sending to it?' }
  if (peak > 0.97 && at(0.95) > 0.9) return { verdict: 'loud', message: 'Too loud — the sound is distorting. Turn the input or mixer send down a little.' }
  if (speech < 0.12) return { verdict: 'quiet', message: 'Too quiet. Move the microphone closer, raise the input level, or use the mixer\'s aux output.' }
  if (floor > speech * 0.6) return { verdict: 'noisy', message: 'Lots of background noise compared with the voice. A feed from the sound desk works far better than the laptop microphone.' }
  return { verdict: 'good', message: 'Good — a clear voice with little background noise.' }
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character])

// Recognition engines can report partial, settled and final forms almost together. Keep the asynchronous
// passage lookup ordered so each result sees the preview change made by the result before it.
export function createSerialDetectionHandler(handler) {
  let pending = Promise.resolve()
  return (...arguments_) => {
    const current = pending.then(() => handler(...arguments_))
    pending = current.catch(() => {})
    return current
  }
}

export function createVoiceController({
  desktop,
  ui,
  getCurrentPassage,
  getPreviewReference,
  normalizeReference,
  // onDetection(detection, { source, words, text }) judges a detection and shows it (see controllers/voice.js).
  onDetection,
  onListeningChange = () => {},
  onSamples = () => {},
  storage = globalThis.localStorage,
  mediaDevices = globalThis.navigator?.mediaDevices
}) {
  const submitDetection = createSerialDetectionHandler(onDetection)
  const state = {
    listening: false,
    starting: false,
    recognition: null,
    speech: null,
    engine: ENGINES.includes(storage.getItem('spoken-word-engine')) ? storage.getItem('spoken-word-engine') : 'vosk',
    accent: storage.getItem('spoken-word-accent') === 'africa' ? 'africa' : 'us',
    paused: false,
    detector: new TranscriptDetector(),
    transcript: '',
    audio: new AudioInputMonitor({ mediaDevices, storage }),
    audioDevices: [],
    audioConnected: false,
    audioPurpose: null,
    partialTimer: null,
    partialText: ''
  }

  function clearPartialTimer() {
    if (state.partialTimer !== null) globalThis.clearTimeout(state.partialTimer)
    state.partialTimer = null
  }

  function showPartialReference(found, text, source) {
    if (state.paused) return
    if (found?.reference && normalizeReference(found.reference) !== getPreviewReference()) submitDetection(found, { source, text })
  }

  function detect(text, words = null, engine = 'vosk') {
    if (state.paused) return false
    const found = state.detector.pushDetailed(text, getCurrentPassage())
    if (!found) return false
    return submitDetection(found, { source: 'final', words, text, engine })
  }

  function setupBrowserRecognition() {
    const SpeechRecognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition
    if (!SpeechRecognition) return null
    const recognition = new SpeechRecognition()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-NG'
    recognition.onresult = event => {
      let interim = ''
      let finalText = ''
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const words = event.results[index][0].transcript
        if (event.results[index].isFinal) finalText += words
        else interim += words
      }
      state.transcript = `${state.transcript} ${finalText}`.trim().slice(-700)
      ui.transcript.textContent = `${state.transcript} ${interim}`.trim()
      if (finalText) detect(finalText)
    }
    recognition.onerror = event => {
      if (event.error === 'no-speech') return
      setListening(false, `Microphone error: ${event.error}`)
      stopAudioInput()
    }
    recognition.onend = () => { if (state.listening) recognition.start() }
    return recognition
  }

  function showTranscript(partial = '') {
    ui.transcript.textContent = `${state.transcript} ${partial}`.trim() || 'Listening for Bible references…'
  }

  async function stopWithError(error) {
    state.speech?.stop()
    state.speech = null
    setListening(false, `Offline recognition error: ${error.message}`)
    await stopAudioInput()
  }

  async function setupVoskRecognition() {
    ui.transcript.textContent = 'Loading the offline speech model…'
    const controller = new VoskRecognitionController({
      modelUrl: voskModelUrl(state.accent),
      onTranscript: (text, words) => {
        clearPartialTimer()
        state.partialText = ''
        state.transcript = `${state.transcript} ${text}`.trim().slice(-700)
        showTranscript()
        detect(text, words)
      },
      onPartial: text => {
        const changed = text !== state.partialText
        state.partialText = text
        if (changed) clearPartialTimer()
        showTranscript(text)
        showPartialReference(findCompleteDetection(text), text, 'partial')
        if (text && changed) {
          state.partialTimer = globalThis.setTimeout(() => {
            state.partialTimer = null
            showPartialReference(findSettledDetection(text), text, 'settled')
          }, 900)
        }
      },
      onError: stopWithError
    })
    await controller.start(48_000)
    return controller
  }

  async function setupWhisperRecognition({ confirming = false } = {}) {
    // Alongside Vosk, Whisper uses its more accurate base model and does not write over Vosk's transcript.
    await desktop.setSpeechModel?.(confirming ? 'base' : 'tiny').catch(() => {})
    const status = await desktop.getSpeechEngineStatus()
    if (!status?.available) throw new Error(status?.error || 'Offline speech recognition is unavailable.')
    const controller = new OfflineRecognitionController({
      transcribe: audio => desktop.transcribeAudio(audio),
      ...(confirming ? { segmentSeconds: 5, overlapSeconds: 1.5 } : {}),
      onTranscript: text => {
        if (!confirming) {
          state.transcript = `${state.transcript} ${text}`.trim().slice(-700)
          ui.transcript.textContent = state.transcript
        }
        detect(text, null, 'whisper')
      },
      onStatus: statusName => {
        if (state.listening && !confirming) ui.listenBadge.textContent = statusName === 'processing' ? 'Transcribing' : 'Listening'
      },
      onError: stopWithError
    })
    controller.start()
    return controller
  }

  function setListening(active, message = '') {
    state.listening = active
    if (ui.engine) ui.engine.disabled = active
    if (ui.accent) ui.accent.disabled = active
    ui.listenButton.classList.toggle('active', active)
    ui.listenBadge.textContent = active ? 'Listening' : 'Stopped'
    ui.listenBadge.classList.toggle('on', active)
    ui.listenButton.querySelector('strong').textContent = active ? 'Stop listening' : 'Start listening'
    onListeningChange(active)
    if (message) ui.transcript.textContent = message
  }

  function setAudioLevel(level) {
    const percent = Math.round(level * 100)
    ui.audioLevel.style.width = `${percent}%`
    ui.audioLevelMini.style.width = `${percent}%`
    ui.audioLevel.classList.toggle('hot', percent > 88)
    ui.audioMeter.setAttribute('aria-valuenow', String(percent))
  }

  function renderAudioDevices(selectedDeviceId) {
    if (!state.audioDevices.length) {
      ui.audioInput.innerHTML = '<option value="">No audio inputs found</option>'
      ui.audioInput.disabled = true
      ui.testAudio.disabled = true
      return
    }
    ui.audioInput.innerHTML = state.audioDevices
      .map(device => `<option value="${escapeHtml(device.deviceId)}">${escapeHtml(device.label)}</option>`)
      .join('')
    ui.audioInput.value = selectedDeviceId
    ui.audioInput.disabled = false
    ui.testAudio.disabled = false
  }

  async function refreshAudioDevices({ requestPermission = false, quiet = false } = {}) {
    if (!state.audio.supported) {
      ui.audioStatus.textContent = 'Audio input selection is unavailable on this computer.'
      renderAudioDevices('')
      return false
    }
    ui.refreshAudio.disabled = true
    try {
      const previous = ui.audioInput.value || state.audio.savedDeviceId
      state.audioDevices = await state.audio.listDevices({ requestPermission })
      const selected = chooseAudioInput(state.audioDevices, previous)
      renderAudioDevices(selected)
      if (selected) storage.setItem(AUDIO_INPUT_STORAGE_KEY, selected)
      if (!quiet) ui.audioStatus.textContent = state.audioDevices.length === 1
        ? 'One audio input is available.'
        : `${state.audioDevices.length} audio inputs are available.`
      return Boolean(selected)
    } catch (error) {
      ui.audioStatus.textContent = getAudioErrorMessage(error)
      renderAudioDevices('')
      return false
    } finally {
      ui.refreshAudio.disabled = false
    }
  }

  async function stopAudioInput() {
    clearPartialTimer()
    state.partialText = ''
    await state.audio.stop()
    state.audioConnected = false
    state.audioPurpose = null
    setAudioLevel(0)
    ui.testAudio.textContent = 'Test'
    ui.audioInput.disabled = !state.audioDevices.length
    ui.testAudio.disabled = !state.audioDevices.length
  }

  async function connectAudioInput(purpose) {
    if (!ui.audioInput.value && !await refreshAudioDevices({ requestPermission: true })) return false
    ui.audioInput.disabled = true
    ui.testAudio.disabled = true
    ui.audioStatus.textContent = 'Opening audio input...'
    try {
      const selectedId = ui.audioInput.value
      const connection = await state.audio.connect(selectedId, {
        onLevel: setAudioLevel,
        onSamples: purpose === 'listening' ? (samples, sampleRate) => {
          state.speech?.append(samples, sampleRate)
          onSamples(samples, sampleRate)
        } : null,
        onDisconnected: () => {
          clearPartialTimer()
          state.partialText = ''
          state.audioConnected = false
          state.audioPurpose = null
          if (state.listening) {
            setListening(false, 'The selected audio input was disconnected.')
            state.speech?.stop()
            state.speech = null
            state.recognition?.stop()
          }
          setAudioLevel(0)
          ui.audioStatus.textContent = 'Audio input disconnected. Reconnect it, then refresh the list.'
          ui.testAudio.textContent = 'Test'
        }
      })
      state.audioConnected = true
      state.audioPurpose = purpose
      ui.testAudio.textContent = purpose === 'test' ? 'Stop' : 'In use'
      ui.audioStatus.textContent = purpose === 'listening'
        ? `Offline recognition is receiving ${connection.label}.`
        : `Ready: ${connection.label}`
      await refreshAudioDevices({ quiet: true })
      return true
    } catch (error) {
      await stopAudioInput()
      ui.audioStatus.textContent = getAudioErrorMessage(error)
      return false
    } finally {
      ui.audioInput.disabled = !state.audioDevices.length || state.audioConnected
      ui.testAudio.disabled = state.audioPurpose === 'listening'
    }
  }

  async function toggleListening() {
    if (state.listening) {
      setListening(false)
      state.speech?.stop()
      state.speech = null
      state.recognition?.stop()
      await stopAudioInput()
      ui.audioStatus.textContent = 'Audio input stopped.'
      return
    }
    if (state.starting) return
    state.starting = true
    ui.listenButton.disabled = true
    try {
      if (state.audioPurpose === 'test') await stopAudioInput()
      if (desktop?.isDesktop) {
        if (state.engine === 'both') {
          const engines = [await setupVoskRecognition()]
          try { engines.push(await setupWhisperRecognition({ confirming: true })) } catch {}
          state.speech = { append: (samples, rate) => engines.forEach(engine => engine.append(samples, rate)), stop: () => engines.forEach(engine => engine.stop()) }
        } else state.speech = state.engine === 'vosk' ? await setupVoskRecognition() : await setupWhisperRecognition()
      } else {
        if (!state.recognition) state.recognition = setupBrowserRecognition()
        if (!state.recognition) {
          ui.transcript.textContent = 'Voice recognition is unavailable in this browser. Manual Scripture search remains available.'
          return
        }
      }
      if (!await connectAudioInput('listening')) {
        state.speech?.stop()
        state.speech = null
        return
      }
      state.transcript = ''
      state.detector.reset()
      setListening(true, desktop?.isDesktop
        ? 'Listening offline. Speak a Bible reference clearly.'
        : 'Listening. Speak a Bible reference clearly.')
      if (!desktop?.isDesktop) {
        try { state.recognition.start() } catch (error) {
          setListening(false, `Voice recognition could not start: ${error.message}`)
          await stopAudioInput()
        }
      }
    } catch (error) {
      ui.transcript.textContent = `Offline recognition could not start: ${error.message}`
      state.speech?.stop()
      state.speech = null
    } finally {
      state.starting = false
      ui.listenButton.disabled = false
    }
  }

  function checkSpeechEngine() {
    if (!desktop?.isDesktop) return
    const label = ui.listenButton.querySelector('small')
    const ready = state.engine !== 'whisper'
      ? loadVoskModel(voskModelUrl(state.accent)).then(() => true)
      : desktop.getSpeechEngineStatus().then(status => status.available)
    label.textContent = 'Loading offline voice recognition…'
    ready.then(available => {
      label.textContent = available ? 'Offline voice recognition ready' : 'Offline voice recognition unavailable'
    }).catch(() => { label.textContent = 'Offline voice recognition unavailable' })
  }

  // Sound check: eight seconds of the chosen input, then a verdict and a tip.
  async function soundCheck() {
    if (state.listening || state.audioPurpose === 'test') return
    const levels = []
    const original = setAudioLevel
    if (!await connectAudioInput('test')) return
    ui.audioStatus.textContent = 'Sound check: ask the preacher to speak normally for 8 seconds…'
    if (ui.soundCheck) ui.soundCheck.disabled = true
    const timer = setInterval(() => levels.push(Number(ui.audioMeter.getAttribute('aria-valuenow')) / 100), 100)
    await new Promise(resolve => setTimeout(resolve, 8000))
    clearInterval(timer)
    await stopAudioInput()
    const result = judgeSoundCheck(levels)
    ui.audioStatus.textContent = result.message
    ui.audioStatus.dataset.verdict = result.verdict
    if (ui.soundCheck) ui.soundCheck.disabled = false
    void original
    return result
  }

  // While a song is on the projector, words are not taken for references.
  function setPaused(paused) {
    if (state.paused === paused) return
    state.paused = paused
    clearPartialTimer()
    if (state.listening) {
      ui.listenBadge.textContent = paused ? 'Paused (song)' : 'Listening'
      ui.listenBadge.classList.toggle('paused', paused)
    }
  }

  function initialize() {
    if (ui.engine) ui.engine.value = state.engine
    if (ui.accent) {
      ui.accent.value = state.accent
      ui.accent.addEventListener('change', event => {
        state.accent = event.target.value === 'africa' ? 'africa' : 'us'
        storage.setItem('spoken-word-accent', state.accent)
        checkSpeechEngine()
      })
    }
    ui.soundCheck?.addEventListener('click', soundCheck)
    ui.listenButton.addEventListener('click', toggleListening)
    ui.testAudio.addEventListener('click', async () => {
      if (state.listening) return
      if (state.audioPurpose === 'test') {
        await stopAudioInput()
        ui.audioStatus.textContent = 'Input test stopped.'
        return
      }
      await connectAudioInput('test')
    })
    ui.refreshAudio.addEventListener('click', async () => {
      if (state.audioConnected) await stopAudioInput()
      await refreshAudioDevices({ requestPermission: true })
    })
    ui.audioInput.addEventListener('change', async event => {
      storage.setItem(AUDIO_INPUT_STORAGE_KEY, event.target.value)
      if (state.audioConnected) await connectAudioInput(state.audioPurpose)
      else ui.audioStatus.textContent = 'Input selected. Use Test input to check its signal.'
    })
    mediaDevices?.addEventListener?.('devicechange', async () => {
      const selectedBefore = ui.audioInput.value
      await refreshAudioDevices({ quiet: true })
      if (selectedBefore && !state.audioDevices.some(device => device.deviceId === selectedBefore)) {
        if (state.audioConnected) await stopAudioInput()
        ui.audioStatus.textContent = 'The selected input was disconnected. Choose another input.'
      }
    })
    globalThis.addEventListener?.('beforeunload', () => { state.audio.stop() })
    refreshAudioDevices({ quiet: true })
    ui.engine?.addEventListener('change', event => {
      state.engine = event.target.value
      storage.setItem('spoken-word-engine', state.engine)
      checkSpeechEngine()
    })
    checkSpeechEngine()
  }

  return {
    initialize,
    setPaused,
    soundCheck,
    get paused() { return state.paused },
    get listening() { return state.listening }
  }
}
