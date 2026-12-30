// "One moment, Sir." (Step 278): when an answer takes longer than a moment, JARVIS says so instead of staying silent.
// In the Draco voice these few words are made once and kept on the device, so they're there at once.

import { canReach } from './cloud'
import { makeSound, playOne, PACE } from './draco'
import { speak } from './voice'

export const KEPT_SAID = 'jarvis-said' // (not "premium-planner-…": those are cleared with each new version)
const AFTER_MS = 1300 // an answer that's quicker needs no words before it
export const fillers = (name) => {
  const sir = name ? `, ${name}` : ''
  return [`One moment${sir}.`, `Let me see${sir}.`, 'Just a moment.', `Allow me a moment${sir}.`]
}
const ready = new Map() // words → sound
let turn = 0

/** Get them from where they're kept. What isn't there yet is made, one each time, so it takes little of the day's free part. */
export async function readyFillers(name) {
  try {
    const cache = await caches.open(KEPT_SAID)
    let made = false
    for (const line of fillers(name)) {
      if (ready.has(line)) continue
      const at = `/jarvis-said/${encodeURIComponent(line)}`
      let sound = await (await cache.match(at))?.blob()
      if (!sound && !made && canReach()) {
        made = true
        sound = await makeSound(line)
        await cache.put(at, new Response(sound))
      }
      if (sound) ready.set(line, sound)
    }
  } catch {
    // It then stays quiet while it thinks.
  }
}

/**
 * Says one of them if nothing has come after a moment. draco: in that voice, else device: what speak() needs.
 * over(): the answer is there. Resolves when it can be said. stop(): be quiet at once.
 */
export function fillPause({ name, draco, rate, device, after = AFTER_MS }) {
  const stopper = new AbortController()
  let saying = null
  let other = null
  const timer = setTimeout(() => {
    const lines = fillers(name).filter((l) => !draco || ready.has(l))
    if (!lines.length || (!draco && !device.voice)) return
    const line = lines[turn++ % lines.length]
    if (draco) saying = playOne(ready.get(line), rate * PACE, () => {}, stopper.signal)
    else saying = (other = speak([line], device)).done
  }, after)
  return {
    async over() {
      clearTimeout(timer)
      await saying
    },
    stop() {
      clearTimeout(timer)
      stopper.abort()
      other?.stop()
    },
  }
}
