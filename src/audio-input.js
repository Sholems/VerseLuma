export const AUDIO_INPUT_STORAGE_KEY = 'spoken-word-audio-input'

export function formatAudioInputs(devices) {
  return devices
    .filter(device => device.kind === 'audioinput')
    .map((device, index) => ({
      deviceId: device.deviceId,
      label: device.label || `Audio input ${index + 1}`
    }))
}

export function chooseAudioInput(devices, savedDeviceId = '') {
  if (!devices.length) return ''
  if (savedDeviceId && devices.some(device => device.deviceId === savedDeviceId)) return savedDeviceId
  return devices.find(device => device.deviceId === 'default')?.deviceId || devices[0].deviceId
}

export function buildAudioConstraints(deviceId = 'default') {
  const audio = {
    channelCount: 1,
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false
  }

  if (deviceId && deviceId !== 'default') audio.deviceId = { exact: deviceId }
  return { audio, video: false }
}

export function getAudioErrorMessage(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Microphone access was blocked. Allow microphone access in Windows, then try again.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'The selected audio input is no longer connected.'
    case 'NotReadableError':
    case 'AbortError':
      return 'The audio input is busy in another application or could not be opened.'
    default:
      return 'The audio input could not be opened. Check the cable and Windows sound settings.'
  }
}

export class AudioInputMonitor {
  constructor(options = {}) {
    this.mediaDevices = options.mediaDevices || globalThis.navigator?.mediaDevices
    this.AudioContextClass = options.AudioContextClass || globalThis.AudioContext || globalThis.webkitAudioContext
    this.AudioWorkletNodeClass = options.AudioWorkletNodeClass || globalThis.AudioWorkletNode
    this.workletUrl = options.workletUrl || new URL('./audio-capture-worklet.js', import.meta.url)
    this.requestFrame = options.requestFrame || globalThis.requestAnimationFrame?.bind(globalThis)
    this.cancelFrame = options.cancelFrame || globalThis.cancelAnimationFrame?.bind(globalThis)
    this.storage = options.storage || globalThis.localStorage
    this.stream = null
    this.context = null
    this.source = null
    this.analyser = null
    this.workletNode = null
    this.silentGain = null
    this.frameId = null
    this.onDisconnected = null
  }

  get supported() {
    return Boolean(this.mediaDevices?.enumerateDevices && this.mediaDevices?.getUserMedia)
  }

  get savedDeviceId() {
    return this.storage?.getItem(AUDIO_INPUT_STORAGE_KEY) || ''
  }

  async listDevices({ requestPermission = false } = {}) {
    if (!this.supported) throw new Error('MediaDevicesUnavailable')

    if (requestPermission) {
      const permissionStream = await this.mediaDevices.getUserMedia({ audio: true, video: false })
      permissionStream.getTracks().forEach(track => track.stop())
    }

    return formatAudioInputs(await this.mediaDevices.enumerateDevices())
  }

  async connect(deviceId, { onLevel, onSamples, onDisconnected } = {}) {
    if (!this.supported) throw new Error('MediaDevicesUnavailable')
    await this.stop()

    this.stream = await this.mediaDevices.getUserMedia(buildAudioConstraints(deviceId))
    this.onDisconnected = onDisconnected || null

    const [track] = this.stream.getAudioTracks()
    const activeDeviceId = track?.getSettings?.().deviceId || deviceId || 'default'
    this.storage?.setItem(AUDIO_INPUT_STORAGE_KEY, deviceId || activeDeviceId)

    if (track) {
      track.addEventListener('ended', () => {
        this.stop()
        this.onDisconnected?.()
      }, { once: true })
    }

    if (this.AudioContextClass && (onLevel || onSamples)) {
      this.context = new this.AudioContextClass()
      await this.context.resume?.()
      this.source = this.context.createMediaStreamSource(this.stream)
      if (onLevel && this.requestFrame) {
        this.analyser = this.context.createAnalyser()
        this.analyser.fftSize = 1024
        this.analyser.smoothingTimeConstant = 0.72
        this.source.connect(this.analyser)
        this.startMeter(onLevel)
      }
      if (onSamples) {
        if (!this.context.audioWorklet || !this.AudioWorkletNodeClass) throw new Error('AudioWorkletUnavailable')
        await this.context.audioWorklet.addModule(this.workletUrl)
        this.workletNode = new this.AudioWorkletNodeClass(this.context, 'spoken-word-audio-capture')
        this.silentGain = this.context.createGain()
        this.silentGain.gain.value = 0
        this.workletNode.port.onmessage = event => {
          const samples = event.data instanceof Float32Array ? event.data : new Float32Array(event.data)
          onSamples(samples, this.context.sampleRate)
        }
        this.source.connect(this.workletNode)
        this.workletNode.connect(this.silentGain)
        this.silentGain.connect(this.context.destination)
      }
    }

    return {
      deviceId: activeDeviceId,
      label: track?.label || 'Audio input',
      metering: Boolean(this.analyser)
    }
  }

  startMeter(onLevel) {
    const samples = new Float32Array(this.analyser.fftSize)
    const update = () => {
      if (!this.analyser) return
      this.analyser.getFloatTimeDomainData(samples)
      let sum = 0
      for (const sample of samples) sum += sample * sample
      const rms = Math.sqrt(sum / samples.length)
      onLevel(Math.min(1, rms * 4.5))
      this.frameId = this.requestFrame(update)
    }
    update()
  }

  async stop() {
    if (this.frameId !== null && this.cancelFrame) this.cancelFrame(this.frameId)
    this.frameId = null
    this.analyser = null
    if (this.workletNode) this.workletNode.port.onmessage = null
    this.workletNode?.disconnect?.()
    this.workletNode = null
    this.silentGain?.disconnect?.()
    this.silentGain = null
    this.source?.disconnect?.()
    this.source = null
    this.stream?.getTracks().forEach(track => track.stop())
    this.stream = null
    if (this.context && this.context.state !== 'closed') await this.context.close()
    this.context = null
  }
}
