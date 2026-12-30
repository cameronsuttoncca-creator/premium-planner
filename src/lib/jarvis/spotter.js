// Hearing "Hey Jarvis" (Step 273): openWakeWord's own steps, worked out on the device. Three small models one after
// another: sound → a picture of it (mel frames) → what each 0.76 second of it is like → how much the last two seconds
// were "Hey Jarvis", 0 to 1. Nothing is recorded: only the last two seconds are ever held, and only in memory.
//
// This file knows nothing of microphones or the browser, so the tests can play it real sound (see wakeWorker.js).

export const RATE = 16000
export const CHUNK = 1280 // 80 ms, the step the models were made for
const BEFORE = 480 // the frames reach back this far into the sound before
const [FRAMES, BINS] = [76, 32]
const [LOOKS, SIZE] = [16, 96]
/** How sure it has to be. Tried on about 80 voices: every "Hey Jarvis" scored over 0.7. */
export const SURE = 0.5
const QUIET_AFTER = 25 // chunks (2 seconds) without a sound before it rests

/**
 * models: { mel, look, word }, each run(numbers, shape) → numbers.
 * hear(chunk) takes CHUNK samples from -1 to 1 and gives how sure it is; prime() has to be called once first.
 */
export function createSpotter({ mel, look, word }) {
  let tail = new Float32Array(BEFORE)
  let frames = []
  let looks = []
  let fresh = null // how it is after two seconds of silence
  let floor = 0.002 // how loud the room is by itself
  let quiet = 0

  const step = async (chunk, resting) => {
    // The models expect whole-number samples, as in a sound file.
    const sound = new Float32Array(BEFORE + CHUNK)
    sound.set(tail)
    for (let i = 0; i < CHUNK; i++) sound[BEFORE + i] = chunk[i] * 32767
    tail = sound.slice(CHUNK)
    const seen = await mel(sound, [1, sound.length])
    for (let i = 0; i < seen.length; i += BINS) frames.push(seen.slice(i, i + BINS).map((v) => v / 10 + 2))
    frames = frames.slice(-FRAMES)
    if (resting || frames.length < FRAMES) return 0
    const picture = new Float32Array(FRAMES * BINS)
    frames.forEach((f, i) => picture.set(f, i * BINS))
    looks = [...looks, Float32Array.from(await look(picture, [1, FRAMES, BINS, 1]))].slice(-LOOKS)
    if (looks.length < LOOKS) return 0
    const all = new Float32Array(LOOKS * SIZE)
    looks.forEach((l, i) => all.set(l, i * SIZE))
    return (await word(all, [1, LOOKS, SIZE]))[0]
  }

  const forget = () => {
    tail = new Float32Array(BEFORE)
    frames = fresh.frames
    looks = fresh.looks
    quiet = QUIET_AFTER
  }

  return {
    async prime() {
      for (let i = 0; i < 28; i++) await step(Float32Array.from({ length: CHUNK }, (_, n) => (((n * 7919 + i * 104729) % 41) - 20) / 32767), false)
      fresh = { frames, looks }
      forget()
    },
    /** Start afresh, so one "Hey Jarvis" isn't heard twice. */
    forget,
    async hear(chunk) {
      let sum = 0
      for (const v of chunk) sum += v * v
      const loud = Math.sqrt(sum / chunk.length)
      const sound = loud > floor * 1.4 + 0.0002
      floor = Math.min(0.05, loud < floor ? floor * 0.7 + loud * 0.3 : floor + (loud - floor) * 0.01)
      quiet = sound ? 0 : quiet + 1
      // In a quiet room only the first, light model runs. The next sound carries on from silence.
      if (quiet > QUIET_AFTER) {
        looks = fresh.looks
        await step(chunk, true)
        return 0
      }
      return step(chunk, false)
    },
  }
}

/** Turns sound that comes at another speed into chunks for the spotter. push(samples) → the chunks that are full. */
export function createChunker(rate) {
  const ratio = rate / RATE
  let kept = new Float32Array(0)
  return {
    push(samples) {
      const all = new Float32Array(kept.length + samples.length)
      all.set(kept)
      all.set(samples, kept.length)
      const need = Math.round(CHUNK * ratio)
      const out = []
      let from = 0
      for (; from + need <= all.length; from += need) {
        const chunk = new Float32Array(CHUNK)
        for (let i = 0; i < CHUNK; i++) {
          // The average of the samples each one stands for.
          const a = Math.min(need - 1, Math.floor((i * need) / CHUNK))
          const b = Math.min(need, Math.max(a + 1, Math.floor(((i + 1) * need) / CHUNK)))
          let sum = 0
          for (let k = a; k < b; k++) sum += all[from + k]
          chunk[i] = sum / (b - a)
        }
        out.push(chunk)
      }
      kept = all.slice(from)
      return out
    },
  }
}
