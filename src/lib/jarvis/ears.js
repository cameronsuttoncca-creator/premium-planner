// Turning speech into text (Step 268), with the browser's own recogniser. Nothing is recorded or kept.
// Many browsers send the sound to their maker to do it. Chrome can do it on the device once its language pack is
// there, so that is asked for first; sending it out only ever happens after you've said yes to that ('online').

const LANG = 'en-US'
const SAID_IT_MS = 1400 // no new word for this long: that was all
const Recogniser = () => globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition ?? null

export const canHear = () => Boolean(Recogniser())

/** Can this browser do it on the device? 'yes', 'after a download' or 'no'. */
export async function hearsHere() {
  try {
    const now = await Recogniser().available({ langs: [LANG], processLocally: true })
    return now === 'available' ? 'yes' : now === 'downloadable' || now === 'downloading' ? 'after a download' : 'no'
  } catch {
    return 'no' // most browsers don't know the question
  }
}

/** Fetch what the browser needs to do it on the device. True once it can. */
export async function fetchEars() {
  try {
    return (await Recogniser().install({ langs: [LANG], processLocally: true })) === true
  } catch {
    return false
  }
}

/** Why it stopped, in words. '' when nothing needs saying. */
export const EAR_PROBLEMS = {
  'not-allowed': 'The microphone is blocked for this page. You can allow it in your browser’s site settings, or type instead.',
  'service-not-allowed': 'This device doesn’t let the planner turn speech into text. Typing works, and so does the microphone on your keyboard.',
  'audio-capture': 'No microphone was found. You can type instead.',
  network: 'Speech needs the internet on this device. You can type instead.',
  'language-not-supported': 'This browser can’t turn English speech into text. You can type instead.',
  'no-speech': 'I didn’t hear anything.',
  aborted: '',
}

/**
 * Listens for one thing said. how: 'device' or 'online'. onText(text) follows the words as they come;
 * onSound(yes) says when someone is talking. Resolves { text } or { problem }. Returns { done, stop, cancel }.
 */
export function listen({ how, onText = () => {}, onSound = () => {} }) {
  const r = new (Recogniser())()
  Object.assign(r, { lang: LANG, interimResults: true, continuous: false, maxAlternatives: 1 })
  if (how === 'device') r.processLocally = true
  let text = ''
  let problem = null
  let dropped = false
  let still = null
  const done = new Promise((resolve) => {
    r.onresult = (e) => {
      text = [...e.results].map((x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim()
      onText(text)
      // Some browsers wait for seconds before they're sure you've finished.
      clearTimeout(still)
      if (text) still = setTimeout(() => r.stop(), SAID_IT_MS)
    }
    r.onspeechstart = () => onSound(true)
    r.onspeechend = () => onSound(false)
    r.onerror = (e) => (problem = e.error)
    r.onend = () => {
      clearTimeout(still)
      onSound(false)
      resolve(dropped ? { problem: 'aborted' } : text ? { text } : { problem: problem ?? 'no-speech' })
    }
    try {
      r.start()
    } catch {
      resolve({ problem: 'aborted' })
    }
  })
  return {
    done,
    /** That was all: use what was heard. */
    stop: () => r.stop(),
    cancel: () => {
      dropped = true
      r.abort()
    },
  }
}
