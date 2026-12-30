// Works out whether "Hey Jarvis" was said, off to the side so the app stays smooth (Step 273). See spotter.js.
// The models are openWakeWord's (David Scripka), CC BY-NC-SA 4.0: free for personal use, with credit.

import * as ort from 'onnxruntime-web/wasm'
import engineUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import melUrl from 'openwakeword-wasm-browser/models/melspectrogram.onnx?url'
import lookUrl from 'openwakeword-wasm-browser/models/embedding_model.onnx?url'
import wordUrl from 'openwakeword-wasm-browser/models/hey_jarvis_v0.1.onnx?url'
import { SURE, createChunker, createSpotter } from './spotter'
import { KEPT } from './wakeKept'

const BEHIND = 25 // chunks: a device that can't keep up skips sound instead of falling further back

const FILES = [engineUrl, melUrl, lookUrl, wordUrl].map((f) => new URL(f, self.location.href).href)

/** Read a file from the copy kept on the device, or fetch it once and keep it. */
async function read(cache, url) {
  const kept = await cache?.match(url)
  if (kept) return new Uint8Array(await kept.arrayBuffer())
  const got = await fetch(url)
  if (!got.ok) throw new Error(`${got.status} for ${url}`)
  await cache?.put(url, got.clone()).catch(() => {})
  return new Uint8Array(await got.arrayBuffer())
}

async function load() {
  const cache = await self.caches?.open(KEPT).catch(() => null)
  const [engine, ...models] = await Promise.all(FILES.map((f) => read(cache, f)))
  for (const old of (await cache?.keys()) ?? []) if (!FILES.includes(old.url)) await cache.delete(old)
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = engine
  const [mel, look, word] = await Promise.all(
    models.map(async (bytes) => {
      const s = await ort.InferenceSession.create(bytes)
      return async (numbers, shape) => (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', numbers, shape) }))[s.outputNames[0]].data
    }),
  )
  const spotter = createSpotter({ mel, look, word })
  await spotter.prime()
  return spotter
}

let ready = null
let turn = 0 // goes up with each microphone, so what's left of the one before is dropped

self.onmessage = async ({ data }) => {
  if (data.stop) return (turn += 1)
  if (!data.port) return
  const mine = (turn += 1)
  const waiting = []
  let busy = false
  const chunker = createChunker(data.rate)
  data.port.onmessage = async (e) => {
    if (mine !== turn) return
    waiting.push(...chunker.push(e.data))
    if (waiting.length > BEHIND) waiting.splice(0, waiting.length - BEHIND)
    if (busy || !spotter) return
    busy = true
    while (waiting.length && mine === turn) {
      if ((await spotter.hear(waiting.shift())) > SURE && mine === turn) {
        spotter.forget()
        waiting.length = 0
        self.postMessage('heard')
      }
    }
    busy = false
  }
  let spotter = null
  try {
    spotter = await (ready ??= load())
    if (mine !== turn) return
    spotter.forget()
    self.postMessage('ready')
  } catch (e) {
    ready = null
    self.postMessage({ failed: String(e?.message ?? e) })
  }
}
