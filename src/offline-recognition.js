const WHISPER_SAMPLE_RATE = 16_000

export function resampleAudio(input, inputRate, outputRate = WHISPER_SAMPLE_RATE) {
  if (!input?.length || !inputRate || !outputRate) return new Float32Array()
  if (inputRate === outputRate) return new Float32Array(input)

  const ratio = inputRate / outputRate
  const output = new Float32Array(Math.max(1, Math.round(input.length / ratio)))
  for (let index = 0; index < output.length; index++) {
    const position = index * ratio
    const leftIndex = Math.floor(position)
    const rightIndex = Math.min(input.length - 1, leftIndex + 1)
    const mix = position - leftIndex
    output[index] = input[leftIndex] * (1 - mix) + input[rightIndex] * mix
  }
  return output
}

export function encodePcmWav(samples, sampleRate = WHISPER_SAMPLE_RATE) {
  const bytes = new Uint8Array(44 + samples.length * 2)
  const view = new DataView(bytes.buffer)
  const writeText = (offset, value) => {
    for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index))
  }

  writeText(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, samples.length * 2, true)

  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index]))
    view.setInt16(44 + index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
  }
  return bytes
}

function calculateRms(samples) {
  if (!samples.length) return 0
  let sum = 0
  for (const sample of samples) sum += sample * sample
  return Math.sqrt(sum / samples.length)
}

export class RecognitionSegmenter {
  constructor(options = {}) {
    this.targetRate = options.targetRate || WHISPER_SAMPLE_RATE
    this.segmentSamples = Math.max(1, Math.round((options.segmentSeconds || 4) * this.targetRate))
    const requestedOverlap = Math.round((options.overlapSeconds ?? 1) * this.targetRate)
    this.overlapSamples = Math.max(0, Math.min(this.segmentSamples - 1, requestedOverlap))
    this.minimumRms = options.minimumRms ?? 0.008
    // When transcription falls behind, older audio is dropped so recognition stays close to live speech.
    const maxBacklogSamples = Math.round((options.maxBacklogSeconds ?? 6) * this.targetRate)
    this.maxBufferedSamples = this.segmentSamples + Math.max(0, maxBacklogSamples)
    // Segments end at the quietest moment near the limit, so a cut rarely lands inside a word.
    const searchSamples = Math.round((options.cutSearchSeconds ?? 1.5) * this.targetRate)
    this.cutSearchSamples = Math.max(0, Math.min(this.segmentSamples - 1, searchSamples))
    this.cutFrameSamples = Math.max(1, Math.round(0.05 * this.targetRate))
    this.minimumFinalSamples = Math.max(1, Math.round((options.minimumFinalSeconds ?? 0.8) * this.targetRate))
    this.speechPaddingSamples = Math.max(0, Math.round((options.speechPaddingSeconds ?? 0.2) * this.targetRate))
    this.chunks = []
    this.bufferedSamples = 0
    this.hasBufferedSpeech = false
  }

  append(samples, sampleRate) {
    const resampled = resampleAudio(samples, sampleRate, this.targetRate)
    if (!resampled.length) return false
    const audible = this.hasAudibleSamples(resampled)
    if (audible) this.hasBufferedSpeech = true
    this.chunks.push(resampled)
    this.bufferedSamples += resampled.length
    return audible
  }

  hasSegment() {
    return this.bufferedSamples >= this.segmentSamples
  }

  hasRemainder() {
    return this.bufferedSamples >= this.minimumFinalSamples
  }

  takeSegment() {
    if (!this.hasSegment()) return null

    let combined = new Float32Array(this.bufferedSamples)
    let offset = 0
    for (const chunk of this.chunks) {
      combined.set(chunk, offset)
      offset += chunk.length
    }
    if (combined.length > this.maxBufferedSamples) combined = combined.slice(combined.length - this.maxBufferedSamples)

    const cut = this.findQuietCut(combined)
    const segment = combined.slice(0, cut)
    const advance = Math.max(1, cut - this.overlapSamples)
    const remainder = combined.slice(advance)
    this.chunks = remainder.length ? [remainder] : []
    this.bufferedSamples = remainder.length
    this.hasBufferedSpeech = this.hasAudibleSamples(remainder)
    return calculateRms(segment) >= this.minimumRms ? segment : null
  }

  takeRemainder() {
    if (!this.hasRemainder() || !this.hasBufferedSpeech) return null
    const combined = new Float32Array(this.bufferedSamples)
    let offset = 0
    for (const chunk of this.chunks) {
      combined.set(chunk, offset)
      offset += chunk.length
    }
    const speech = this.trimToSpeech(combined)
    this.clear()
    return calculateRms(speech) >= this.minimumRms ? speech : null
  }

  findQuietCut(samples) {
    const frame = this.cutFrameSamples
    const searchStart = this.segmentSamples - this.cutSearchSamples
    let cut = this.segmentSamples
    let quietest = Infinity
    // Walk backwards so equally quiet frames keep the longer segment.
    for (let end = this.segmentSamples; end - frame >= searchStart; end -= frame) {
      const level = calculateRms(samples.subarray(end - frame, end))
      if (level < quietest) {
        quietest = level
        cut = end
      }
    }
    return cut
  }

  hasAudibleSamples(samples) {
    const frame = this.cutFrameSamples
    for (let start = 0; start < samples.length; start += frame) {
      if (calculateRms(samples.subarray(start, Math.min(samples.length, start + frame))) >= this.minimumRms) return true
    }
    return false
  }

  trimToSpeech(samples) {
    const frame = this.cutFrameSamples
    let first = -1
    let last = -1
    for (let start = 0; start < samples.length; start += frame) {
      const end = Math.min(samples.length, start + frame)
      if (calculateRms(samples.subarray(start, end)) >= this.minimumRms) {
        if (first === -1) first = start
        last = end
      }
    }
    if (first === -1) return new Float32Array()
    return samples.slice(Math.max(0, first - this.speechPaddingSamples), Math.min(samples.length, last + this.speechPaddingSamples))
  }

  clear() {
    this.chunks = []
    this.bufferedSamples = 0
    this.hasBufferedSpeech = false
  }
}

export class OfflineRecognitionController {
  constructor(options) {
    this.transcribe = options.transcribe
    this.onTranscript = options.onTranscript || (() => {})
    this.onStatus = options.onStatus || (() => {})
    this.onError = options.onError || (() => {})
    this.segmenter = new RecognitionSegmenter(options)
    this.flushDelayMs = options.flushDelayMs ?? 900
    this.flushTimer = null
    this.running = false
    this.processing = false
    this.lastTranscript = ''
  }

  start() {
    this.running = true
    this.onStatus('listening')
  }

  stop() {
    this.running = false
    this.clearFlushTimer()
    this.segmenter.clear()
    this.onStatus('stopped')
  }

  append(samples, sampleRate) {
    if (!this.running) return
    const audible = this.segmenter.append(samples, sampleRate)
    if (audible || this.flushTimer === null) this.scheduleFlush()
    this.drain()
  }

  clearFlushTimer() {
    if (this.flushTimer !== null) globalThis.clearTimeout(this.flushTimer)
    this.flushTimer = null
  }

  scheduleFlush() {
    this.clearFlushTimer()
    if (!this.running || !this.segmenter.hasRemainder()) return
    this.flushTimer = globalThis.setTimeout(() => {
      this.flushTimer = null
      this.drain({ final: true })
    }, this.flushDelayMs)
  }

  drain({ final = false } = {}) {
    if (!this.running || this.processing) return

    let segment = null
    if (final) segment = this.segmenter.takeRemainder()
    else while (this.segmenter.hasSegment() && !segment) segment = this.segmenter.takeSegment()
    if (!segment) return

    this.clearFlushTimer()
    this.processing = true
    this.onStatus('processing')
    const wav = encodePcmWav(segment, this.segmenter.targetRate)
    Promise.resolve(this.transcribe(wav))
      .then(result => {
        if (!this.running) return
        const text = (typeof result === 'string' ? result : result?.text || '').replace(/\s+/g, ' ').trim()
        const normalized = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
        const recent = this.recentTranscripts || (this.recentTranscripts = [])
        if (text && normalized && !recent.includes(normalized)) {
          recent.push(normalized)
          if (recent.length > 6) recent.shift()
          this.lastTranscript = normalized
          this.onTranscript(text)
        }
      })
      .catch(error => { if (this.running) this.onError(error) })
      .finally(() => {
        this.processing = false
        if (!this.running) return
        this.onStatus('listening')
        queueMicrotask(() => {
          if (this.segmenter.hasSegment()) this.drain()
          else this.scheduleFlush()
        })
      })
  }
}
