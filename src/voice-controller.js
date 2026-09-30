import {
  AUDIO_INPUT_STORAGE_KEY,
  AudioInputMonitor,
  chooseAudioInput,
  getAudioErrorMessage
} from './audio-input.js'
import { OfflineRecognitionController } from './offline-recognition.js'
import { TranscriptDetector, findCompleteDetection, findSettledDetection } from './transcript-detector.js'
import { VoskRecognitionController, loadVoskModel } from './vosk-recognition.js'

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
    engine: storage.getItem('spoken-word-engine') === 'whisper' ? 'whisper' : 'vosk',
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
    if (found?.reference && normalizeReference(found.reference) !== getPreviewReference()) submitDetection(found, { source, text })
  }

  function detect(text, words = null) {
    const found = state.detector.pushDetailed(text, getCurrentPassage())
    if (!found) return false
    return submitDetection(found, { source: 'final', words, text })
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

  async function setupWhisperRecognition() {
    const status = await desktop.getSpeechEngineStatus()
    if (!status?.available) throw new Error(status?.error || 'Offline speech recognition is unavailable.')
    const controller = new OfflineRecognitionController({
      transcribe: audio => desktop.transcribeAudio(audio),
      onTranscript: text => {
        state.transcript = `${state.transcript} ${text}`.trim().slice(-700)
        ui.transcript.textContent = state.transcript
        detect(text)
      },
      onStatus: statusName => {
        if (state.listening) ui.listenBadge.textContent = statusName === 'processing' ? 'Transcribing' : 'Listening'
      },
      onError: stopWithError
    })
    controller.start()
    return controller
  }

  function setListening(active, message = '') {
    state.listening = active
    if (ui.engine) ui.engine.disabled = active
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
        state.speech = state.engine === 'vosk' ? await setupVoskRecognition() : await setupWhisperRecognition()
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
    const ready = state.engine === 'vosk'
      ? loadVoskModel().then(() => true)
      : desktop.getSpeechEngineStatus().then(status => status.available)
    label.textContent = 'Loading offline voice recognition…'
    ready.then(available => {
      label.textContent = available ? 'Offline voice recognition ready' : 'Offline voice recognition unavailable'
    }).catch(() => { label.textContent = 'Offline voice recognition unavailable' })
  }

  function initialize() {
    if (ui.engine) ui.engine.value = state.engine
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
    get listening() { return state.listening }
  }
}
