// JARVIS's voice (Step 268): the best British man's voice already on the device. It isn't a copy of anyone's voice.
// A voice that isn't kept on the device sends the words to the browser's maker to be read out; the picker says so.

import { DRACO, getPrefs } from './prefs'

const FEMALE = /female|woman|kate|serena|martha|stephanie|hazel|susan|libby|sonia|maisie|fiona|catherine|moira|karen|tessa|samantha/i
const MALE = /\bmale\b|\bman\b|daniel|arthur|oliver|george|ryan|thomas|jamie|malcolm/i
const TOY = /eddy|\bflo\b|grandma|grandpa|\breed\b|rocko|sandy|shelley/i

export const isBritish = (v) => /^en[-_]GB/i.test(v.lang)
export const isMan = (v) => MALE.test(v.name) && !FEMALE.test(v.name)
export const isHere = (v) => v.localService !== false // works with no internet, and nothing is sent
/** "Google UK English Male" → "UK English Male". */
export const voiceName = (v) => v.name.replace(/^(Google|Microsoft) /, '').replace(/ Online \(Natural\).*| - English.*/, '')

/** How well a voice suits a British butler. */
const suits = (v) => (isBritish(v) ? 10 : 0) + (isMan(v) ? 4 : 0) + (/uk english male/i.test(v.name) ? 1 : 0) + (/natural|premium|enhanced/i.test(v.name) ? 2 : 0) - (FEMALE.test(v.name) ? 3 : 0) - (TOY.test(v.name) ? 8 : 0)

/** The English voices, the best suited first. */
export const rankVoices = (voices) => voices.filter((v) => /^en/i.test(v.lang)).map((v, i) => ({ v, i })).sort((a, b) => suits(b.v) - suits(a.v) || a.i - b.i).map((x) => x.v)

/** The voice to use: the one picked, else the best. With no internet, one that works without it. */
export function pickVoice(voices, picked, online = true) {
  const list = rankVoices(voices)
  const usable = online ? list : list.filter(isHere)
  return usable.find((v) => v.voiceURI === picked) ?? usable[0] ?? null
}

const engine = () => globalThis.speechSynthesis ?? null

export const readVoices = () => {
  try {
    return engine()?.getVoices() ?? []
  } catch {
    return []
  }
}

/** Calls back whenever the list of voices arrives or changes. Returns how to stop. */
export function watchVoices(tell) {
  const e = engine()
  e?.addEventListener?.('voiceschanged', tell)
  return () => e?.removeEventListener?.('voiceschanged', tell)
}

/** Plays what isn't said by the browser's own voices. One for everything: it's what a tap gives leave to. */
let player = null
export const getPlayer = () => (player ??= new Audio())
/** The shortest sound there is, with nothing in it. */
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA='

/** An iPhone or iPad only lets a page speak later if it was asked to during a tap, so ask for nothing then. */
export function allowVoice() {
  try {
    if (getPrefs().voice === DRACO && getPlayer().paused) {
      getPlayer().src = SILENCE
      getPlayer().play()?.catch(() => {})
    }
  } catch {
    // The browser's own voice is used then.
  }
  try {
    const e = engine()
    if (e && globalThis.SpeechSynthesisUtterance && !e.speaking) e.speak(new SpeechSynthesisUtterance(''))
  } catch {
    // The answers are still shown.
  }
}

const BETWEEN = 320 // with no voice, a breath after each sentence

/**
 * What's said can be shorter than what's shown: amounts are left out. Gives { said, wordAt }: the sentences to say,
 * and for the n-th word of them which word on the screen to light up to.
 */
export function followAlong(shown, said) {
  const count = (s) => s.split(/\s+/).filter(Boolean).length
  const words = []
  let first = 0
  shown.forEach((s, i) => {
    const [there, here] = [count(s), said[i] ? count(said[i]) : 0]
    for (let k = 1; k <= here; k++) words.push(first + Math.ceil((k * there) / here) - 1)
    first += there
  })
  return { said: said.filter(Boolean), wordAt: (n) => words[Math.min(n, words.length - 1)] ?? -1 }
}

/**
 * Says the sentences one after another. onWord(i) is called as each word is reached, counted over all of them;
 * browsers give no sound level, and some don't say which word they're at, so then it's timed.
 * voice null: nothing is heard, but the words are still reached in time. Returns { done, stop }.
 */
export function speak(sentences, { voice = null, rate = 1, pitch = 1, onWord = () => {} } = {}) {
  let stopped = false
  let cut = null // ends the sentence being said
  const say = (sentence, first) =>
    new Promise((done) => {
      const words = sentence.split(/\s+/)
      let at = -1
      let told = false // the browser says where it is
      let over = false
      let timer = null
      let guard = null
      const end = () => {
        if (over) return
        over = true
        clearTimeout(timer)
        clearTimeout(guard)
        cut = null
        done()
      }
      cut = end
      const tick = () => {
        if (over || told) return
        at += 1
        if (at < words.length) {
          onWord(first + at)
          timer = setTimeout(tick, (110 + words[at].length * 48) / rate)
        } else if (!voice) timer = setTimeout(end, BETWEEN)
      }
      if (!voice) return tick()
      const u = new SpeechSynthesisUtterance(sentence)
      Object.assign(u, { voice, lang: voice.lang, rate, pitch })
      u.onstart = () => {
        clearTimeout(guard)
        guard = setTimeout(end, 4000 + sentence.length * 160) // some browsers forget to say they've finished
        tick()
      }
      u.onboundary = (e) => {
        if (over || (e.name && e.name !== 'word')) return
        told = true
        onWord(first + sentence.slice(0, e.charIndex).split(/\s+/).length - 1)
      }
      u.onend = end
      u.onerror = end
      speak.kept = u // Chrome drops one that nothing points at, and then never says it finished
      guard = setTimeout(end, 4500)
      engine().speak(u)
    })
  const done = (async () => {
    let first = 0
    for (const sentence of sentences) {
      if (stopped) return false
      await say(sentence, first)
      first += sentence.split(/\s+/).length
      if (!stopped) onWord(first - 1)
    }
    return !stopped
  })()
  return {
    done,
    stop() {
      stopped = true
      cut?.()
      try {
        engine()?.cancel()
      } catch {
        // Nothing was being said.
      }
    },
  }
}
