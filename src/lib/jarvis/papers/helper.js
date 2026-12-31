// The worker that knows what texts mean (Step 291): opened when it's needed, and closed when it hasn't been for a
// while, because the model takes a lot of memory on a phone.

import { PAPERS_KEPT } from '../wakeKept'

const RESTS_AFTER = 120_000
let worker = null
let asked = new Map()
let next = 0
let resting = null

function close() {
  clearTimeout(resting)
  worker?.terminate()
  worker = null
  for (const { no } of asked.values()) no(new Error('closed'))
  asked = new Map()
}

/** Closes it once nothing has been asked or answered for a while. */
function rest() {
  clearTimeout(resting)
  resting = setTimeout(() => (asked.size ? null : close()), RESTS_AFTER)
}

/** The numbers for each text. Fails when the model can't be fetched or run here. */
export function meaningsOf(texts) {
  if (!globalThis.Worker) return Promise.reject(new Error('no workers here'))
  if (!worker) {
    worker = new Worker(new URL('./meaningWorker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data: { id, out, failed } }) => {
      const a = asked.get(id)
      asked.delete(id)
      rest()
      if (failed) a?.no(new Error(failed))
      else a?.yes(out)
    }
    worker.onerror = close
  }
  rest()
  return new Promise((yes, no) => {
    asked.set((next += 1), { yes, no })
    worker.postMessage({ id: next, texts })
  })
}

/** Switched off: the downloaded files go too. */
export async function clearHelper() {
  close()
  await globalThis.caches?.delete(PAPERS_KEPT).catch(() => {})
}
