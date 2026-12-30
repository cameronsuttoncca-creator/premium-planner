import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as ort from 'onnxruntime-web/wasm'
import { beforeAll, describe, expect, it } from 'vitest'
import { CHUNK, SURE, createChunker, createSpotter } from './spotter'

// The real models, played real sound: a made-up voice (Piper's "ljspeech", from public domain recordings).
const model = async (name) => {
  const file = createRequire(import.meta.url).resolve('openwakeword-wasm-browser/package.json').replace('package.json', `models/${name}`)
  const s = await ort.InferenceSession.create(new Uint8Array(readFileSync(file)))
  return async (numbers, shape) => (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', numbers, shape) }))[s.outputNames[0]].data
}
const sound = (name) => {
  const b = readFileSync(new URL(`../../../tests/sounds/${name}.wav`, import.meta.url))
  const at = b.indexOf('data') + 8
  return Float32Array.from({ length: (b.length - at) / 2 }, (_, i) => b.readInt16LE(at + i * 2) / 32768)
}
const silence = (seconds) => new Float32Array(Math.round(seconds * 16000))
const join = (...parts) => Float32Array.from(parts.flatMap((p) => [...p]))

let spotter
let runs = 0
beforeAll(async () => {
  ort.env.wasm.numThreads = 1
  const [mel, look, word] = await Promise.all(['melspectrogram.onnx', 'embedding_model.onnx', 'hey_jarvis_v0.1.onnx'].map(model))
  spotter = createSpotter({ mel, look, word: (...a) => ((runs += 1), word(...a)) })
  await spotter.prime()
}, 30000)

/** The surest it was. With `once`, how many times it would have woken, starting afresh after each as the app does. */
async function listen(samples, once = false) {
  spotter.forget()
  let [best, woken] = [0, 0]
  for (let i = 0; i + CHUNK <= samples.length; i += CHUNK) {
    const sure = await spotter.hear(samples.subarray(i, i + CHUNK))
    best = Math.max(best, sure)
    if (once && sure > SURE) {
      woken += 1
      spotter.forget()
    }
  }
  return once ? woken : best
}

describe('hearing "Hey Jarvis"', () => {
  it('hears it, loud or soft, straight away or after a long quiet', async () => {
    const hey = sound('hey-jarvis')
    expect(await listen(join(silence(0.2), hey, silence(0.6)))).toBeGreaterThan(SURE)
    expect(await listen(join(silence(4), hey.map((v) => v * 0.1), silence(0.6)))).toBeGreaterThan(SURE)
  }, 20000)
  it('doesn’t take other talk for it', async () => {
    expect(await listen(join(silence(0.5), sound('not-jarvis'), silence(0.6)))).toBeLessThan(0.2)
  }, 20000)
  it('wakes once for each time it’s said', async () => {
    const hey = join(sound('hey-jarvis'), silence(1.2))
    expect(await listen(join(silence(0.5), hey, hey), true)).toBe(2)
  }, 20000)
  it('rests in a quiet room', async () => {
    runs = 0
    await listen(silence(4))
    expect(runs).toBe(0)
  })
})

describe('sound at another speed', () => {
  const tone = (rate) => Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * 200 * i) / rate))
  it('is turned into 80 ms chunks at 16,000 a second, however it arrives', () => {
    for (const rate of [16000, 44100, 48000]) {
      const chunker = createChunker(rate)
      const all = tone(rate)
      const chunks = []
      for (let i = 0; i < all.length; i += 2048) chunks.push(...chunker.push(all.subarray(i, i + 2048)))
      expect(chunks.length).toBe(12)
      expect(chunks.every((c) => c.length === CHUNK)).toBe(true)
      const want = tone(16000)
      const off = Math.max(...chunks.flatMap((c, n) => [...c].map((v, i) => Math.abs(v - want[n * CHUNK + i]))))
      expect(off).toBeLessThan(0.12)
    }
  })
})
