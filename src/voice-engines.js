export const VOICE_ENGINE_OPTIONS = [
  {
    value: 'deepgram',
    label: 'Enhanced Voice - Deepgram online (recommended)',
    readiness: 'Deepgram Enhanced Voice ready',
    whisperModel: null,
    provider: 'deepgram'
  },
  {
    value: 'whisper',
    label: 'Whisper Base - offline fallback',
    readiness: 'Whisper Base offline ready',
    whisperModel: 'base',
    provider: 'offline'
  }
]

export const DEFAULT_VOICE_ENGINE = 'whisper'

const LEGACY_OFFLINE_ENGINES = new Set([
  'vosk', 'both', 'both-base', 'whisper-tiny-full', 'whisper-base',
  'whisper-small', 'whisper-medium', 'whisper-turbo'
])

export function voiceEngineOption(value) {
  return VOICE_ENGINE_OPTIONS.find(option => option.value === value) || null
}

export function normalizeVoiceEngine(value) {
  if (LEGACY_OFFLINE_ENGINES.has(value)) return 'whisper'
  return voiceEngineOption(value)?.value || DEFAULT_VOICE_ENGINE
}

export function voiceEngineValues() {
  return VOICE_ENGINE_OPTIONS.map(option => option.value)
}
