// Passes the microphone's sound on to wakeWorker.js, a little at a time (Step 273). It runs where the browser plays
// sound, so it can't use anything else. It has no copy of what it passed on.
const SIZE = 2048
registerProcessor(
  'wake-mic',
  class extends AudioWorkletProcessor {
    constructor() {
      super()
      this.to = null
      this.sound = new Float32Array(SIZE)
      this.at = 0
      this.port.onmessage = (e) => (this.to = e.data)
    }
    process([[input]]) {
      if (!input || !this.to) return true
      for (const v of input) {
        this.sound[this.at++] = v
        if (this.at < SIZE) continue
        this.to.postMessage(this.sound)
        this.at = 0
      }
      return true
    }
  },
)
