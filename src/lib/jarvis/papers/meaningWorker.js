// Works out what texts mean, off to the side so the app stays smooth (Step 291). See meaning.js.

import * as ort from 'onnxruntime-web/wasm'
import engineUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import modelUrl from './model/minilm.onnx?url'
import wordsUrl from './model/minilm-words.txt?url'
import { readKept } from '../keptFiles'
import { PAPERS_KEPT } from '../wakeKept'
import { createMeaning, runWith } from './meaning'
import { createTokenizer } from './tokens'

const load = async () => {
  const [engine, model, words] = await readKept(PAPERS_KEPT, [engineUrl, modelUrl, wordsUrl])
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = engine
  const session = await ort.InferenceSession.create(model)
  return createMeaning({ run: runWith(ort, session), encode: createTokenizer(new TextDecoder().decode(words)) })
}

let ready = null
self.onmessage = async ({ data: { id, texts } }) => {
  try {
    const meaningOf = await (ready ??= load())
    const out = []
    for (const t of texts) out.push(await meaningOf(t))
    self.postMessage({ id, out })
  } catch (e) {
    ready = null
    self.postMessage({ id, failed: String(e?.message ?? e) })
  }
}
