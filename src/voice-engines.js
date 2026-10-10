export const VOICE_ENGINE_OPTIONS = [
  {
    value: 'vosk',
    label: 'Fast - Bible words only',
    readiness: 'Fast Bible-word recognition ready',
    needsVosk: true,
    whisperModel: null
  },
  {
    value: 'both',
    label: 'Balanced - fast + stable (recommended)',
    readiness: 'Fast + stable recognition ready',
    needsVosk: true,
    whisperModel: 'tiny',
    confirmationOnly: true
  },
  {
    value: 'both-base',
    label: 'Strict - fast + Whisper Base confirmation',
    readiness: 'Fast + Base confirmation ready',
    needsVosk: true,
    whisperModel: 'base',
    confirmationOnly: true
  },
  {
    value: 'whisper',
    label: 'Whisper Tiny Q5 - fastest transcript',
    readiness: 'Whisper Tiny Q5 ready',
    needsVosk: false,
    whisperModel: 'tiny'
  },
  {
    value: 'whisper-tiny-full',
    label: 'Whisper Tiny - better tiny model',
    readiness: 'Whisper Tiny ready',
    needsVosk: false,
    whisperModel: 'tinyFull'
  },
  {
    value: 'whisper-base',
    label: 'Whisper Base - accurate offline',
    readiness: 'Whisper Base ready',
    needsVosk: false,
    whisperModel: 'base'
  },
  {
    value: 'whisper-small',
    label: 'Whisper Small - high accuracy',
    readiness: 'Whisper Small ready',
    needsVosk: false,
    whisperModel: 'small'
  },
  {
    value: 'whisper-medium',
    label: 'Whisper Medium - maximum accuracy',
    readiness: 'Whisper Medium ready',
    needsVosk: false,
    whisperModel: 'medium'
  },
  {
    value: 'whisper-turbo',
    label: 'Whisper Large v3 Turbo - premium offline',
    readiness: 'Whisper Large v3 Turbo ready',
    needsVosk: false,
    whisperModel: 'largeTurbo'
  },
  {
    value: 'deepgram',
    label: 'Enhanced Voice - Deepgram online',
    readiness: 'Deepgram Enhanced Voice ready',
    needsVosk: false,
    whisperModel: null,
    provider: 'deepgram'
  }
]

export const DEFAULT_VOICE_ENGINE = 'both'

export function voiceEngineOption(value) {
  return VOICE_ENGINE_OPTIONS.find(option => option.value === value) || null
}

export function normalizeVoiceEngine(value) {
  return voiceEngineOption(value)?.value || DEFAULT_VOICE_ENGINE
}

export function voiceEngineValues() {
  return VOICE_ENGINE_OPTIONS.map(option => option.value)
}
