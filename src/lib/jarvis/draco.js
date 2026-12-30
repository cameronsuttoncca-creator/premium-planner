// The Draco voice (Step 274): each sentence is made online, through your own Cloudflare service, and played here.
// When one doesn't come (no internet, today's free part used up), this device's own voice says the rest.

import { CloudFault, WHY, fetchVoice } from './cloud'
import { getPlayer, speak } from './voice'

const KEEP = 30 // sentences it says often aren't made twice
const kept = new Map() // sentence → the sound, or the promise of it
let restUntil = 0 // don't ask again before this
let why = null

const nextDay = (now) => new Date(now).setUTCHours(24, 0, 0, 0) // the free part starts again at midnight UTC

function fetched(sentence, signal) {
  if (Date.now() < restUntil) return Promise.reject(new CloudFault(why))
  if (!kept.has(sentence)) {
    const coming = fetchVoice(sentence, signal)
    kept.set(sentence, coming)
    coming.catch(() => kept.delete(sentence))
    if (kept.size > KEEP) kept.delete(kept.keys().next().value)
  }
  return kept.get(sentence)
}

/** Plays one sound to its end. onPart(0 to 1) as it goes. Gives false when it can't be played. */
function playOne(sound, rate, onPart, signal) {
  return new Promise((done) => {
    const p = getPlayer()
    const url = URL.createObjectURL(sound)
    let timer = null
    const end = (well) => {
      clearInterval(timer)
      signal.removeEventListener('abort', stop)
      p.onended = p.onerror = null
      URL.revokeObjectURL(url)
      done(well)
    }
    const stop = () => {
      p.pause()
      end(true)
    }
    signal.addEventListener('abort', stop)
    p.onended = () => end(true)
    p.onerror = () => end(false)
    p.src = url
    p.preservesPitch = true
    p.playbackRate = rate
    p.play().then(() => {
      timer = setInterval(() => p.duration > 0 && onPart(p.currentTime / p.duration), 60)
    }, () => signal.aborted || end(false))
  })
}

/** Where each word of a sentence starts, from 0 to 1, by its length: the sound doesn't say. */
export function wordStarts(sentence) {
  const words = sentence.split(/\s+/)
  const long = words.map((w) => w.length + (/[.,;:!?…]$/.test(w) ? 5 : 2))
  const all = long.reduce((a, b) => a + b, 0)
  let at = 0
  return long.map((n) => (at += n) - n).map((n) => n / all)
}

/** Like speak() in voice.js. device: what speak() needs when Draco can't. onTrouble(words): why it couldn't. */
export function speakDraco(sentences, { rate = 1, onWord = () => {}, device = {}, onTrouble = () => {} } = {}) {
  const stopper = new AbortController()
  const { signal } = stopper
  let other = null // this device's voice, when it took over
  const done = (async () => {
    let first = 0
    for (let i = 0; i < sentences.length && !signal.aborted; i++) {
      const sentence = sentences[i]
      let well = false
      try {
        const coming = fetched(sentence, signal)
        if (sentences[i + 1]) coming.then(() => !signal.aborted && fetched(sentences[i + 1], signal).catch(() => {}), () => {})
        const sound = await coming
        if (signal.aborted) break
        const starts = wordStarts(sentence)
        let at = -1
        const from = first
        well = await playOne(sound, rate, (part) => { while (at + 1 < starts.length && starts[at + 1] <= part) onWord(from + ++at) }, signal)
        if (!well) onTrouble('Your browser didn’t play the Draco voice.')
      } catch (e) {
        if (signal.aborted) break
        const code = e instanceof CloudFault ? e.code : 'voice-problem'
        // Asking again for every sentence would only make it slow.
        if (Date.now() >= restUntil) [restUntil, why] = [code === 'voice-used-up' ? nextDay(Date.now()) : Date.now() + 30_000, code]
        onTrouble(code === 'claude-busy' ? WHY['voice-problem'] : e.message)
      }
      if (signal.aborted) break
      if (!well) {
        const from = first
        other = speak(sentences.slice(i), { ...device, onWord: (n) => onWord(from + n) })
        return other.done
      }
      first += sentence.split(/\s+/).length
      onWord(first - 1)
    }
    return !signal.aborted
  })()
  return {
    done,
    stop() {
      stopper.abort()
      other?.stop()
    },
  }
}
