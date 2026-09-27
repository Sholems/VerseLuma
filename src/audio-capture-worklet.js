class SpokenWordAudioCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(4096)
    this.offset = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel?.length) return true
    let inputOffset = 0
    while (inputOffset < channel.length) {
      const count = Math.min(channel.length - inputOffset, this.buffer.length - this.offset)
      this.buffer.set(channel.subarray(inputOffset, inputOffset + count), this.offset)
      this.offset += count
      inputOffset += count
      if (this.offset === this.buffer.length) {
        const samples = this.buffer
        this.port.postMessage(samples, [samples.buffer])
        this.buffer = new Float32Array(4096)
        this.offset = 0
      }
    }
    return true
  }
}

registerProcessor('spoken-word-audio-capture', SpokenWordAudioCaptureProcessor)
