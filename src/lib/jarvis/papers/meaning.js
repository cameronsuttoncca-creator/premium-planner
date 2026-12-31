// What a text means, as 384 numbers (Step 291): texts that mean the same come out close together. The model is
// all-MiniLM-L6-v2 (Apache 2.0, see model/README.md). This file knows nothing of the browser, so the tests can run it.

/** Which model made the numbers. Those of another one can't be compared, so they're made again. */
export const MODEL = 'minilm-l6-v2-q8'

/** run(ids) → { data, size }: the model's numbers for each token. encode: see tokens.js. Gives meaningOf(text). */
export function createMeaning({ run, encode }) {
  return async function meaningOf(text) {
    const ids = encode(text)
    const { data, size } = await run(ids)
    const out = new Float32Array(size)
    for (let i = 0; i < ids.length; i++) for (let k = 0; k < size; k++) out[k] += data[i * size + k]
    const length = Math.hypot(...out) || 1
    return out.map((x) => x / length)
  }
}

/** The model's own way in, for onnxruntime. */
export const runWith = (ort, session) => async (ids) => {
  const numbers = (list) => new ort.Tensor('int64', BigInt64Array.from(list, BigInt), [1, ids.length])
  const given = { input_ids: numbers(ids), attention_mask: numbers(ids.map(() => 1)), token_type_ids: numbers(ids.map(() => 0)) }
  const out = (await session.run(Object.fromEntries(session.inputNames.map((n) => [n, given[n]]))))[session.outputNames[0]]
  return { data: out.data, size: out.dims[2] }
}
