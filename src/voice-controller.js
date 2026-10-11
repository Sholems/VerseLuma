import {
  AUDIO_INPUT_STORAGE_KEY,
  AudioInputMonitor,
  chooseAudioInput,
  getAudioErrorMessage
} from './audio-input.js'
import {
  DEEPGRAM_ACCENT_STORAGE_KEY,
  DEEPGRAM_API_KEY_STORAGE_KEY,
  createDeepgramCheckUrl,
  createDeepgramUrl,
  DEEPGRAM_MODEL_STORAGE_KEY,
  DeepgramInterimSettler,
  DeepgramRecognitionController,
  encodeLinear16,
  normalizeDeepgramAccent,
  normalizeDeepgramModel,
  parseDeepgramMessage
} from './deepgram-recognition.js'
import { OfflineRecognitionController, resampleAudio } from './offline-recognition.js'
import { TranscriptDetector, findCompleteDetection, findSettledDetection } from './transcript-detector.js'
import { DEFAULT_VOICE_ENGINE, normalizeVoiceEngine, voiceEngineOption } from './voice-engines.js'

// Deepgram is the preferred online engine; bundled Whisper Base is the single offline path and automatic fallback.
export function savedVoiceEngine(storage) {
  const saved = storage?.getItem?.('spoken-word-engine')
  return normalizeVoiceEngine(saved || DEFAULT_VOICE_ENGINE)
}

function engineUsesDeepgram(engine) {
  return voiceEngineOption(engine)?.provider === 'deepgram'
}

export function explainDeepgram(result) {
  if (!result) return ''
  if (result.ok) return 'Deepgram accepted the key.'
  if (result.status === 401 || result.status === 403) return 'Deepgram rejected the API key. Copy it again from console.deepgram.com (API Keys).'
  if (result.status === 402) return 'The Deepgram account has no credit left. Add credit at console.deepgram.com.'
  if (result.status === 429) return 'Deepgram is limiting requests from this account. Try again in a minute.'
  if (result.status === 0) return result.message || 'No internet connection to Deepgram.'
  return `Deepgram refused the request (${result.status})${result.message ? `: ${result.message}` : ''}.`
}

export function deepgramFailureReason(streamError, checkResult) {
  if (!checkResult || checkResult.ok) return streamError
  const explained = explainDeepgram(checkResult)
  return explained ? new Error(explained) : streamError
}

export async function checkRecognitionReadiness({ engine, desktop, deepgramApiKey = '' }) {
  const checks = []
  const option = voiceEngineOption(normalizeVoiceEngine(engine)) || voiceEngineOption(DEFAULT_VOICE_ENGINE)
  if (option.provider === 'deepgram') {
    const available = Boolean(String(deepgramApiKey || '').trim())
    return {
      available,
      checks: [{ name: 'Deepgram', available, error: available ? null : 'Deepgram API key is missing.' }],
      message: available ? option.readiness : 'Add a Deepgram API key before using Enhanced Voice.'
    }
  }
  const whisperModel = option.whisperModel
  if (whisperModel) {
    checks.push(desktop?.getSpeechEngineStatus
      ? desktop.getSpeechEngineStatus(whisperModel)
        .then(status => ({ name: 'Whisper', model: whisperModel, available: Boolean(status?.available), error: status?.error || null, downloadable: Boolean(status?.downloadable), downloadMb: status?.downloadMb || 0, label: status?.model }))
        .catch(error => ({ name: 'Whisper', model: whisperModel, available: false, error: error.message || 'The accurate speech model is unavailable.' }))
      : Promise.resolve({ name: 'Whisper', model: whisperModel, available: false, error: 'Offline transcription is unavailable.' }))
  }
  const results = await Promise.all(checks)
  const failed = results.filter(result => !result.available)
  return {
    available: failed.length === 0,
    checks: results,
    message: failed.length
      ? failed.map(result => result.error || `${result.name} is unavailable.`).join(' ')
      : option.readiness || 'Offline voice recognition ready'
  }
}

export async function resolveAvailableVoiceEngine({ engine, desktop, fallbackEngine = DEFAULT_VOICE_ENGINE, deepgramApiKey = '' }) {
  const selectedEngine = normalizeVoiceEngine(engine)
  const status = await checkRecognitionReadiness({ engine: selectedEngine, desktop, deepgramApiKey })
  if (status.available || selectedEngine === fallbackEngine) return { engine: selectedEngine, status, fallback: false, message: status.message }
  const fallbackStatus = await checkRecognitionReadiness({ engine: fallbackEngine, desktop })
  if (!fallbackStatus.available) return { engine: selectedEngine, status, fallback: false, message: status.message }
  const selected = voiceEngineOption(selectedEngine)
  const fallback = voiceEngineOption(fallbackEngine)
  return {
    engine: fallbackEngine,
    status: fallbackStatus,
    fallback: true,
    message: `${selected?.label || 'The selected voice engine'} is unavailable: ${status.message} Using ${fallback?.label || 'the recommended voice engine'} instead.`
  }
}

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
  findQuoteMatch = () => null,
  // onDetection(detection, { source, words, text }) judges a detection and shows it (see controllers/voice.js).
  onDetection,
  onListeningChange = () => {},
  onTranscript = () => {},
  storage = globalThis.localStorage,
  mediaDevices = globalThis.navigator?.mediaDevices
}) {
  const submitDetection = createSerialDetectionHandler(onDetection)
  const state = {
    listening: false,
    starting: false,
    recognition: null,
    speech: null,
    engine: savedVoiceEngine(storage),
    activeEngine: null,
    session: 0,
    deepgramKey: storage.getItem(DEEPGRAM_API_KEY_STORAGE_KEY) || '',
    deepgramModel: normalizeDeepgramModel(storage.getItem(DEEPGRAM_MODEL_STORAGE_KEY)),
    deepgramAccent: normalizeDeepgramAccent(storage.getItem(DEEPGRAM_ACCENT_STORAGE_KEY)),
    paused: false,
    deepgramKeyterms: true,
    lastDeepgramDetection: null,
    heardWords: new Map(),
    detector: new TranscriptDetector(),
    transcript: '',
    audio: new AudioInputMonitor({ mediaDevices, storage }),
    audioDevices: [],
    audioConnected: false,
    audioPurpose: null
  }

  function submitDeepgramDetection(found, details) {
    if (!found?.reference || state.paused) return false
    const key = normalizeReference(found.reference)
    const now = Date.now()
    const previous = state.lastDeepgramDetection
    const duplicate = previous?.key === key && now - previous.at < 5000
    if (duplicate && (details.local || previous.trusted)) return false
    const confidences = (details.words || []).map(word => Number(word.conf)).filter(Number.isFinite)
    const trusted = confidences.length > 0 && confidences.reduce((sum, value) => sum + value, 0) / confidences.length >= 0.75
    state.lastDeepgramDetection = { key, at: now, trusted: trusted || previous?.trusted }
    const submission = { ...details }
    delete submission.local
    return submitDetection(found, { ...submission, engine: 'deepgram', mode: state.engine, heardAt: heardTime(found) })
  }

  function detect(text, words = null, engine = 'browser') {
    if (state.paused) return false
    const found = state.detector.pushDetailed(text, getCurrentPassage())
    clearTimeout(state.pendingTimer)
    if (found?.waiting) {
      state.pendingTimer = setTimeout(() => {
        const pending = state.detector.takePending()
        if (!pending || state.paused) return
        const details = { source: 'settled', words, text, engine, mode: state.engine }
        if (engine === 'deepgram') submitDeepgramDetection(pending, details)
        else submitDetection(pending, details)
      }, 1500)
    }
    if (found) {
      const details = { source: 'final', words, text, engine, mode: state.engine }
      return engine === 'deepgram' ? submitDeepgramDetection(found, details) : submitDetection(found, details)
    }
    if (!['whisper', 'deepgram'].includes(engine)) return false
    const quote = findQuoteMatch(text, { current: getCurrentPassage(), engine, mode: state.engine })
    if (!quote) return false
    const details = { source: 'quote', words, text, engine, mode: state.engine }
    return engine === 'deepgram' ? submitDeepgramDetection(quote, details) : submitDetection(quote, details)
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
      if (interim) onTranscript(interim, false)
      if (finalText) {
        onTranscript(finalText, true)
        detect(finalText)
      }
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
    const provider = state.activeEngine === 'deepgram' ? 'Enhanced Voice' : 'Offline recognition'
    desktop?.logVoiceEvent?.(state.activeEngine === 'deepgram' ? 'deepgram-error' : 'whisper-error', { message: error.message, engine: state.activeEngine })
    state.session += 1
    state.speech?.stop()
    state.speech = null
    state.activeEngine = null
    setListening(false, `${provider} error: ${error.message}`)
    await stopAudioInput()
  }

  async function setupWhisperRecognition() {
    const modelName = 'base'
    const status = await desktop.getSpeechEngineStatus(modelName)
    if (!status?.available) throw new Error(status?.error || 'Offline speech recognition is unavailable.')
    const controller = new OfflineRecognitionController({
      transcribe: audio => desktop.transcribeAudio(audio),
      // Keep a complete spoken reference together when there is no pause between its book, chapter and verse.
      segmentSeconds: 3.5,
      overlapSeconds: 1,
      flushDelayMs: 550,
      onTranscript: text => {
        state.transcript = `${state.transcript} ${text}`.trim().slice(-700)
        ui.transcript.textContent = state.transcript
        onTranscript(text, true)
        detect(text, null, 'whisper')
      },
      onStatus: statusName => {
        if (state.listening) ui.listenBadge.textContent = statusName === 'processing' ? 'Transcribing' : 'Offline'
      },
      onError: stopWithError
    })
    controller.start()
    return {
      append: (samples, rate) => controller.append(samples, rate),
      stop: () => {
        controller.stop()
        desktop.cancelSpeechTranscription?.()
      }
    }
  }

  async function checkDeepgram(keyterms = state.deepgramKeyterms) {
    if (!desktop?.checkDeepgram) return null
    return desktop.checkDeepgram({ key: state.deepgramKey, url: createDeepgramCheckUrl({ model: state.deepgramModel, accent: state.deepgramAccent, keyterms }) })
  }

  // When the stream fails: ask Deepgram why. If only the Bible keyterms are refused, carry on without them;
  // otherwise switch to Whisper offline and say why.
  let deepgramRetried = false
  async function handleDeepgramFailure(error, controller, session) {
    controller?.stop()
    let reason = error
    try {
      const withTerms = await checkDeepgram(state.deepgramKeyterms)
      if (withTerms && !withTerms.ok && withTerms.status === 400 && state.deepgramKeyterms) {
        const without = await checkDeepgram(false)
        if (without?.ok && !deepgramRetried && session === state.session && state.listening) {
          deepgramRetried = true
          state.deepgramKeyterms = false
          desktop?.logVoiceEvent?.('deepgram-error', { message: `Keyterms refused, continuing without them: ${withTerms.message}`, engine: 'deepgram' })
          state.speech = await setupDeepgramRecognition(session)
          ui.listenBadge.textContent = 'Enhanced'
          return state.speech
        }
      }
      if (withTerms?.ok && !deepgramRetried && session === state.session && state.listening) {
        // The account is fine: a passing network problem. Reconnect once before giving up on Deepgram.
        deepgramRetried = true
        state.speech = await setupDeepgramRecognition(session)
        return state.speech
      }
      // A successful account check only proves the key and options are valid. Keep the
      // original streaming error after the one reconnect has already been used.
      reason = deepgramFailureReason(reason, withTerms)
    } catch {}
    return switchToWhisperFallback(reason, null, session)
  }

  let fallbackPromise = null
  async function switchToWhisperFallback(error, failedController = null, session = state.session) {
    if (fallbackPromise || state.activeEngine === 'whisper') return fallbackPromise
    desktop?.logVoiceEvent?.('deepgram-error', { message: error.message, engine: 'deepgram' })
    fallbackPromise = (async () => {
      failedController?.stop()
      state.speech?.stop()
      try {
        const status = await checkRecognitionReadiness({ engine: 'whisper', desktop })
        if (!status.available) throw new Error(status.message)
        if (session !== state.session || (!state.listening && !state.starting)) return null
        state.activeEngine = 'whisper'
        const fallback = await setupWhisperRecognition()
        if (session !== state.session || (!state.listening && !state.starting)) {
          fallback.stop()
          return null
        }
        state.speech = fallback
        desktop?.logVoiceEvent?.('fallback-started', { message: error.message, engine: 'whisper' })
        ui.listenBadge.textContent = 'Offline'
        ui.transcript.textContent = `Internet voice unavailable (${error.message}). Continuing with Whisper offline.`
        ui.audioStatus.textContent = 'Whisper offline is receiving the selected audio input.'
        return state.speech
      } catch (fallbackError) {
        await stopWithError(new Error(`Deepgram stopped and Whisper could not start: ${fallbackError.message}`))
        return null
      } finally {
        fallbackPromise = null
      }
    })()
    return fallbackPromise
  }

  async function setupDeepgramRecognition(session) {
    const settler = new DeepgramInterimSettler({
      onSettled: (text, words) => {
        const found = findSettledDetection(text)
        if (found?.reference) submitDeepgramDetection(found, { source: 'final', words, text, local: true })
      }
    })
    const handleMessage = data => {
      const message = parseDeepgramMessage(data)
      if (!message) return
      if (message.final) handleTranscript(message.transcript, message.words)
      else handlePartial(message.transcript, message.words)
    }
    const handleTranscript = (text, words) => {
      settler.clear()
      state.transcript = `${state.transcript} ${text}`.trim().slice(-700)
      ui.transcript.textContent = state.transcript
      noteHeard(text)
      onTranscript(text, true)
      detect(text, words, 'deepgram')
    }
    const handlePartial = (text, words) => {
      showTranscript(text)
      noteHeard(text)
      onTranscript(text, false)
      const found = findCompleteDetection(text)
      if (found?.reference) {
        settler.clear()
        submitDeepgramDetection(found, { source: 'final', words, text, local: true })
      } else settler.push(text, words)
    }

    if (desktop?.startDeepgram && desktop?.onDeepgramEvent) {
      let unsubscribe = () => {}
      let stopped = false
      const controller = {
        append(samples, rate) {
          if (stopped) return
          const resampled = rate && rate !== 16_000 ? resampleAudio(samples, rate, 16_000) : samples
          desktop.appendDeepgram(encodeLinear16(resampled))
        },
        stop() {
          if (stopped) return
          stopped = true
          settler.clear()
          unsubscribe()
          desktop.stopDeepgram()
        }
      }
      unsubscribe = desktop.onDeepgramEvent(event => {
        if (stopped || session !== state.session) return
        try {
          if (event?.type === 'message') handleMessage(event.data)
          else if (event?.type === 'status' && state.listening) ui.listenBadge.textContent = event.status === 'connected' ? 'Enhanced' : 'Listening'
          else if (event?.type === 'error') void handleDeepgramFailure(new Error(event.message), controller, session)
        } catch (error) {
          void handleDeepgramFailure(error, controller, session)
        }
      })
      try {
        await desktop.startDeepgram({
          key: state.deepgramKey,
          url: createDeepgramUrl({ model: state.deepgramModel, accent: state.deepgramAccent, keyterms: state.deepgramKeyterms })
        })
        return controller
      } catch (error) {
        controller.stop()
        return switchToWhisperFallback(error, null, session)
      }
    }

    const controller = new DeepgramRecognitionController({
      apiKey: state.deepgramKey,
      model: state.deepgramModel,
      accent: state.deepgramAccent,
      keyterms: state.deepgramKeyterms,
      onTranscript: handleTranscript,
      onPartial: handlePartial,
      onStatus: statusName => {
        if (state.listening) ui.listenBadge.textContent = statusName === 'connected' ? 'Enhanced' : 'Listening'
      },
      onError: error => { void handleDeepgramFailure(error, controller, session) }
    })
    // Connect now rather than when the first sound arrives, so the first reference is not slowed by the handshake.
    controller.start()
    return {
      append: (samples, rate) => controller.append(samples, rate),
      stop: () => {
        settler.clear()
        controller.stop()
      }
    }
  }

  // When each book name was first heard, so the time from speech to screen can be shown.
  function noteHeard(text) {
    const now = Date.now()
    for (const word of String(text).toLowerCase().split(/\s+/)) if (word && !state.heardWords.has(word)) state.heardWords.set(word, now)
    if (state.heardWords.size > 400) state.heardWords = new Map([...state.heardWords].slice(-200))
  }
  function heardTime(found) {
    const book = String(found?.reference?.book || '').toLowerCase().split(' ').pop()
    // The book's first mention, unless that was long ago (a later reference to a verse in the same book).
    const at = state.heardWords.get(book)
    return at && Date.now() - at < 8000 ? at : Date.now()
  }

  function setListening(active, message = '') {
    state.listening = active
    if (ui.engine) ui.engine.disabled = active
    if (ui.deepgramKey) ui.deepgramKey.disabled = active
    if (ui.deepgramModel) ui.deepgramModel.disabled = active
    if (ui.deepgramAccent) ui.deepgramAccent.disabled = active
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
        onSamples: purpose === 'listening' ? (samples, sampleRate) => state.speech?.append(samples, sampleRate) : null,
        onDisconnected: () => {
          state.session += 1
          state.audioConnected = false
          state.audioPurpose = null
          if (state.listening) {
            setListening(false, 'The selected audio input was disconnected.')
            state.speech?.stop()
            state.speech = null
            state.activeEngine = null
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
        ? `${state.activeEngine === 'deepgram' ? 'Enhanced Voice' : 'Whisper offline'} is receiving ${connection.label}.`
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
      state.session += 1
      setListening(false)
      state.speech?.stop()
      state.speech = null
      state.activeEngine = null
      state.recognition?.stop()
      await stopAudioInput()
      ui.audioStatus.textContent = 'Audio input stopped.'
      return
    }
    if (state.starting) return
    state.starting = true
    const session = ++state.session
    deepgramRetried = false
    state.deepgramKeyterms = true
    ui.listenButton.disabled = true
    try {
      if (state.audioPurpose === 'test') await stopAudioInput()
      let startNotice = ''
      if (desktop?.isDesktop) {
        if (ui.deepgramKey) state.deepgramKey = String(ui.deepgramKey.value || '').trim()
        if (ui.deepgramModel) state.deepgramModel = normalizeDeepgramModel(ui.deepgramModel.value)
        if (ui.deepgramAccent) state.deepgramAccent = normalizeDeepgramAccent(ui.deepgramAccent.value)
        if (state.deepgramKey) storage.setItem(DEEPGRAM_API_KEY_STORAGE_KEY, state.deepgramKey)
        else storage.removeItem(DEEPGRAM_API_KEY_STORAGE_KEY)
        storage.setItem(DEEPGRAM_MODEL_STORAGE_KEY, state.deepgramModel)
        storage.setItem(DEEPGRAM_ACCENT_STORAGE_KEY, state.deepgramAccent)
        const ready = await resolveAvailableVoiceEngine({ engine: state.engine, desktop, deepgramApiKey: state.deepgramKey })
        if (!ready.status.available) throw new Error(ready.message)
        state.activeEngine = ready.engine
        if (ready.fallback) startNotice = ready.message
        state.speech = state.activeEngine === 'deepgram' ? await setupDeepgramRecognition(session) : await setupWhisperRecognition()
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
      state.lastDeepgramDetection = null
      setListening(true, startNotice || (desktop?.isDesktop
        ? `${state.activeEngine === 'deepgram' ? 'Enhanced Voice is online' : 'Whisper is listening offline'}. Speak a Bible reference clearly.`
        : 'Listening. Speak a Bible reference clearly.'))
      if (!desktop?.isDesktop) {
        try { state.recognition.start() } catch (error) {
          setListening(false, `Voice recognition could not start: ${error.message}`)
          await stopAudioInput()
        }
      }
    } catch (error) {
      ui.transcript.textContent = `${engineUsesDeepgram(state.engine) ? 'Enhanced Voice' : 'Offline recognition'} could not start: ${error.message}`
      state.speech?.stop()
      state.speech = null
      state.activeEngine = null
    } finally {
      state.starting = false
      ui.listenButton.disabled = false
    }
  }

  function checkSpeechEngine() {
    if (!desktop?.isDesktop) return
    const label = ui.listenButton.querySelector('small')
    label.textContent = engineUsesDeepgram(state.engine) ? 'Checking Enhanced Voice…' : 'Loading offline voice recognition…'
    checkRecognitionReadiness({ engine: state.engine, desktop, deepgramApiKey: state.deepgramKey }).then(status => {
      label.textContent = status.available ? status.message : `${engineUsesDeepgram(state.engine) ? 'Enhanced Voice' : 'Offline voice recognition'} unavailable: ${status.message}`
    }).catch(() => { label.textContent = engineUsesDeepgram(state.engine) ? 'Enhanced Voice unavailable' : 'Offline voice recognition unavailable' })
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
    if (state.listening) {
      ui.listenBadge.textContent = paused ? 'Paused (song)' : 'Listening'
      ui.listenBadge.classList.toggle('paused', paused)
    }
  }

  async function testDeepgramKey() {
    state.deepgramKey = String(ui.deepgramKey?.value || '').trim()
    state.deepgramModel = normalizeDeepgramModel(ui.deepgramModel?.value)
    state.deepgramAccent = normalizeDeepgramAccent(ui.deepgramAccent?.value)
    if (!state.deepgramKey) { ui.deepgramStatus.textContent = 'Paste your Deepgram API key first.'; return }
    storage.setItem(DEEPGRAM_API_KEY_STORAGE_KEY, state.deepgramKey)
    ui.deepgramTest.disabled = true
    ui.deepgramStatus.textContent = 'Checking with Deepgram…'
    let result = await checkDeepgram(true)
    if (result && !result.ok && result.status === 400) {
      const without = await checkDeepgram(false)
      if (without?.ok) result = { ok: true, note: 'Accepted (Bible keyterms are not available on this account, so they will be left out).' }
    }
    ui.deepgramStatus.textContent = result?.note || explainDeepgram(result) || 'Could not check the key.'
    ui.deepgramStatus.dataset.verdict = result?.ok ? 'good' : 'bad'
    ui.deepgramTest.disabled = false
  }

  function initialize() {
    if (ui.engine) ui.engine.value = state.engine
    if (ui.deepgramKey) ui.deepgramKey.value = state.deepgramKey
    if (ui.deepgramModel) ui.deepgramModel.value = state.deepgramModel
    if (ui.deepgramAccent) ui.deepgramAccent.value = state.deepgramAccent
    const renderProviderSettings = () => {
      if (ui.deepgramSettings) ui.deepgramSettings.hidden = !engineUsesDeepgram(state.engine)
    }
    renderProviderSettings()
    ui.soundCheck?.addEventListener('click', soundCheck)
    ui.deepgramTest?.addEventListener('click', testDeepgramKey)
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
      state.engine = normalizeVoiceEngine(event.target.value)
      storage.setItem('spoken-word-engine', state.engine)
      renderProviderSettings()
      checkSpeechEngine()
    })
    ui.deepgramKey?.addEventListener('change', event => {
      state.deepgramKey = String(event.target.value || '').trim()
      if (state.deepgramKey) storage.setItem(DEEPGRAM_API_KEY_STORAGE_KEY, state.deepgramKey)
      else storage.removeItem(DEEPGRAM_API_KEY_STORAGE_KEY)
      checkSpeechEngine()
    })
    ui.deepgramModel?.addEventListener('change', event => {
      state.deepgramModel = normalizeDeepgramModel(event.target.value)
      storage.setItem(DEEPGRAM_MODEL_STORAGE_KEY, state.deepgramModel)
      checkSpeechEngine()
    })
    ui.deepgramAccent?.addEventListener('change', event => {
      state.deepgramAccent = normalizeDeepgramAccent(event.target.value)
      storage.setItem(DEEPGRAM_ACCENT_STORAGE_KEY, state.deepgramAccent)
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
