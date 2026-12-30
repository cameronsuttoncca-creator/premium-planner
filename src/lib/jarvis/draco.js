// The Draco voice (Step 274): what's said is made online, through your own Cloudflare service, and played here.
// When it doesn't come (no internet, today's free part used up), this device's own voice says the rest.
//
// Step 275, so it doesn't stop between sentences: the first one is made alone, so it can start soon, and all the rest
// as one sound, asked for at the same moment. Its pauses are cut down too (pauses.js).

import { CloudFault, WHY, fetchVoice } from './cloud'
import { shortenPauses } from './pauses'
import { getPlayer, speak } from './voice'

export const PACE = 1.12 // it speaks slower by itself than the voices the speed in Settings was made for
const SHORT = 40 // letters: a first sentence like "Very good, Sir." is over before the rest is there, so it isn't sent alone
const LONG = 600 // letters in one sound: a long one takes longer to make
const KEEP = 30 // what it says often isn't made twice
const kept = new Map() // words → the sound, or the promise of it
let restUntil = 0 // don't ask again before this
let why = null

const nextDay = (now) => new Date(now).setUTCHours(24, 0, 0, 0) // the free part starts again at midnight UTC

/** The sentences in the parts they're made in: [[sentence, …]]. */
export function inParts(sentences) {
  const parts = []
  const long = (part) => part.join(' ').length
  for (const s of sentences) {
    const part = parts.at(-1)
    const first = parts.length === 1
    if (part && (first ? long(part) < SHORT : long(part) + s.length < LONG)) part.push(s)
    else parts.push([s])
  }
  return parts
}

/** Words as a sound that's ready to play. */
export const makeSound = (words, signal) => fetchVoice(words, signal).then(shortenPauses)

function fetched(sentence, signal) {
  if (Date.now() < restUntil) return Promise.reject(new CloudFault(why))
  if (!kept.has(sentence)) {
    const coming = makeSound(sentence, signal)
    kept.set(sentence, coming)
    coming.catch(() => kept.delete(sentence))
    if (kept.size > KEEP) kept.delete(kept.keys().next().value)
  }
  return kept.get(sentence)
}

/**
 * Have the beginning of an answer made while the rest is still being written (Step 278). sentences: those that are
 * whole. It waits until it's sure that this is the first part as inParts will make it. all: this is the whole answer.
 */
export function getReady(sentences, signal, all = false) {
  const first = inParts(sentences)[0]?.join(' ') ?? ''
  if (first && (all || first.length >= SHORT)) fetched(first, signal).catch(() => {})
}

/** Plays one sound to its end. onPart(0 to 1) as it goes. Gives false when it can't be played. */
export function playOne(sound, rate, onPart, signal) {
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
      onPart(0)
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
    const parts = inParts(sentences)
    for (let i = 0; i < parts.length && !signal.aborted; i++) {
      const sentence = parts[i].join(' ')
      let well = false
      try {
        const coming = fetched(sentence, signal)
        if (parts[i + 1]) fetched(parts[i + 1].join(' '), signal).catch(() => {}) // (what went wrong is told when it's its turn)
        const sound = await coming
        if (signal.aborted) break
        const starts = wordStarts(sentence)
        let at = -1
        const from = first
        well = await playOne(sound, rate * PACE, (part) => { while (at + 1 < starts.length && starts[at + 1] <= part) onWord(from + ++at) }, signal)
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
        other = speak(parts.slice(i).flat(), { ...device, onWord: (n) => onWord(from + n) })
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
