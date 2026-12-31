// JARVIS over the page (Step 268): the hologram, what you said, its answer, and a box to type in.
// What it understands is in lib/jarvis/commands.js. Read in only when it's first opened.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useBack } from '../../hooks/useBack'
import { todayKey } from '../../lib/dates'
import { CloudFault, askClaude, warmUp } from '../../lib/jarvis/cloud'
import { flavour, hello } from '../../lib/jarvis/character'
import { COMMANDS, answer } from '../../lib/jarvis/commands'
import { getReady, speakDraco } from '../../lib/jarvis/draco'
import { EAR_PROBLEMS, canHear, fetchEars, hearsHere, listen } from '../../lib/jarvis/ears'
import { fillPause, readyFillers } from '../../lib/jarvis/filler'
import { retell, route, think } from '../../lib/jarvis/mind'
import { askedByName, modelName, modelOf } from '../../lib/jarvis/models'
import { headsUp, markTold } from '../../lib/jarvis/nudges'
import { withPapers } from '../../lib/jarvis/papers/answer'
import { papersNow, readShelf, searchPapers } from '../../lib/jarvis/papers/shelf'
import { doorsIn, goesOn, keepTurn, takeFresh, wipeTalk } from '../../lib/jarvis/talk'
import { DRACO, allowedBy, setPrefs, useJarvisPrefs } from '../../lib/jarvis/prefs'
import { playSound } from '../../lib/jarvis/sounds'
import { createSphere } from '../../lib/jarvis/sphere'
import { allowVoice, followAlong, pickVoice, readVoices, speak } from '../../lib/jarvis/voice'
import { isApple, onHeyJarvis, restWake, useWakeState } from '../../lib/jarvis/wake'
import { ArrowIcon, CloseIcon, GearIcon } from '../Icons'
import { MicIcon } from './JarvisButton'

const PHASES = { waking: 'Waking', ready: 'Ready', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', closing: 'Closing' }
/** What to offer while it waits: the briefing before noon, the wrap-up from 5 PM. Never something that changes anything. */
const tryNow = (hour) => [hour < 12 ? 'morning' : hour >= 17 ? 'evening' : null, 'next', 'left', hour < 16 ? 'study' : 'meal', 'help'].filter(Boolean).map((id) => COMMANDS.find((c) => c.id === id).examples[0])
/** With Claude (Step 274), also something only it can answer. */
const TRY_FREELY = ['How does my week look?', 'What can wait until tomorrow?']
/** What the planner answered Claude, without the code's own marks. */
const readable = (given) => given.replace(/[{}[\]"]+/g, ' ').replace(/ ?: ?(?=\D)/g, ': ').replace(/ ?, ?/g, ', ').replace(/ +/g, ' ').trim()
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const stillHere = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
const FOLLOW_MS = 8000 // how long it listens for a follow-up that doesn't come
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex="0"]'

/**
 * read(): { data, places, name, last, readGoogle } as they are at that moment. onGo(view) opens a page, onSearch(words) looks
 * something up, onClose() when it has closed. onChange(change) makes a change (see commands.js), and onUndo() takes
 * the last one back.
 * start: something to answer as soon as it wakes ("Good morning", from the morning reminder), or null.
 * byVoice: woken by "Hey Jarvis" (Step 273), so it listens at once.
 */
export function Jarvis({ read, onGo, onSearch, onClose, onChange, onUndo, onForget, start = null, byVoice = false }) {
  const prefs = useJarvisPrefs()
  const wakeState = useWakeState()
  const [still] = useState(stillHere)
  const [phase, setPhase] = useState('waking')
  const [you, setYou] = useState('')
  const [saying, setSaying] = useState([]) // the answer, sentence by sentence
  const [lit, setLit] = useState(-1)
  const [shown, setShown] = useState(null) // what the answer shows beside it: { show, say, panel, about, choices, lookUp, change }
  const [problem, setProblem] = useState('')
  const [askEars, setAskEars] = useState(null) // before the microphone is first used: 'yes' | 'after a download' | 'no'
  const [drawn, setDrawn] = useState(true)
  const [greeting] = useState(() => hello(prefs.wit, new Date(), read().name))
  const [typed, setTyped] = useState('')
  const [waiting, setWaiting] = useState(null) // `start`, when the browser wants a tap before it may speak
  const [before] = useState(() => (prefs.free && prefs.learn ? goesOn(allowedBy(prefs)) : [])) // the conversation it goes on with
  const [suggestions] = useState(() => { const all = tryNow(new Date().getHours()); return prefs.free ? [...(before.length ? ['Where were we?'] : []), ...all.slice(0, 2), ...TRY_FREELY] : all })
  const [took, setTook] = useState('') // how long the last answer took, for "What Claude was given"
  const [note, setNote] = useState('') // why it isn't Claude, or Draco, just now

  const box = useRef(null)
  const list = useRef(null)
  const talk = useRef({}) // what the last answer asked, and what "it" and "next" mean: { choices, reply, it, cook, silent, hidden }
  const turns = useRef([...before]) // what Claude is told of the conversation so far: [{ said, reply, did, at }]
  const [picked, setPicked] = useState([]) // what it learned from the last one
  const told = useRef(null) // the last reason Draco couldn't be heard
  const asking = useRef(null) // stops a question to Claude
  const last = useRef(null) // the last answer, for saying it again
  const holder = useRef(null)
  const target = useRef(null)
  const input = useRef(null)
  const sphere = useRef(null)
  const voice = useRef(null) // what's being said
  const ears = useRef(null) // what's being heard
  const job = useRef(0) // goes up when something new starts, so what was going on knows to stop
  const opener = useRef(typeof document === 'undefined' ? null : document.activeElement)
  const now = useRef({ prefs, read, onGo, onSearch, onClose, onChange, onUndo, onForget, start, byVoice })
  useEffect(() => {
    now.current = { prefs, read, onGo, onSearch, onClose, onChange, onUndo, onForget, start, byVoice }
  })

  const become = useCallback((next) => {
    setPhase(next)
    sphere.current?.set(next)
  }, [])
  const sound = (name) => now.current.prefs.sounds && playSound(name)
  /** Stop talking and listening. Returns the number of what comes next. */
  const quieten = useCallback(() => {
    job.current += 1
    asking.current?.abort()
    asking.current = null
    voice.current?.stop()
    voice.current = null
    ears.current?.cancel()
    ears.current = null
    sphere.current?.hearing(false)
    return job.current
  }, [])

  const close = useCallback(
    async (then) => {
      const mine = quieten()
      sound('close')
      become('closing')
      await wait(0) // this window's step comes off the Back button before a page's goes on
      then?.()
      await (sphere.current?.shut() ?? wait(still ? 0 : 300))
      if (mine !== job.current) return
      const el = opener.current
      now.current.onClose()
      if (!then && el instanceof HTMLElement && el !== document.body && document.contains(el)) el.focus({ preventScroll: true })
    },
    [become, quieten, still],
  )
  const closing = phase === 'closing'
  useBack(!closing, () => close())

  /** Draco couldn't be heard. The same reason is only given once. */
  const troubled = (why, mine) => {
    if (mine !== job.current || told.current === why) return
    told.current = why
    setNote((was) => `${was} ${why} This device’s own voice took over.`.trim())
  }

  const deviceVoice = (p) => ({ voice: p.mute ? null : pickVoice(readVoices(), p.voice, navigator.onLine !== false), rate: p.rate, pitch: p.pitch })

  /** Say it (or only show it), lighting each word as it's reached. onStart: it can be heard. False when something else took over. */
  const say = async ({ show, say: quietly, aloud }, mine, onStart = null) => {
    const p = now.current.prefs
    const { said, wordAt } = followAlong(show, aloud || p.amounts || p.mute ? show : quietly)
    setSaying(show)
    setLit(-1)
    become('speaking')
    const device = deviceVoice(p)
    let started = false
    const onWord = (i) => {
      if (mine !== job.current) return
      if (!started) onStart?.()
      started = true
      setLit((was) => Math.max(was, wordAt(i)))
      sphere.current?.word()
    }
    const speaking = p.voice === DRACO && !p.mute ? speakDraco(said, { rate: p.rate, onWord, device, onTrouble: (why) => troubled(why, mine) }) : speak(said, { ...device, onWord })
    voice.current = speaking
    await speaking.done
    if (mine !== job.current) return false
    voice.current = null
    setLit(Infinity)
    return true
  }

  /** The answer that's on the screen again, with its amounts said. Its question, if it asked one, is still open. */
  const repeat = async (answered, mine, by = null) => {
    setShown(answered)
    if (await say({ ...answered, aloud: true }, mine)) rest(mine, by)
  }

  /**
   * Done talking. by: how what it answered was asked: 'voice', 'again' (while it kept listening), or null when it was
   * typed or tapped. What was said out loud can be followed by more, without a tap (Step 273).
   */
  const rest = async (mine, by, lost = false) => {
    const { ears: on, follow } = now.current.prefs
    // Something it can't make sense of while it kept listening was probably meant for someone else.
    if (!by || !follow || !on || !canHear() || (by === 'again' && lost)) return become('ready')
    await wait(250) // so it doesn't hear the end of its own voice
    if (mine === job.current) hear(on, 'again')
  }

  /** One more turn, also for after his window closes. */
  const keep = (turn, allow) => {
    const t = { ...turn, at: Date.now(), doors: doorsIn(allow) }
    turns.current.push(t)
    if (now.current.prefs.learn) keepTurn(t)
  }

  /**
   * With "Talk freely" on: the planner's rules first, for what's quick or stays private, and else Claude. When Claude
   * can't be reached, the rules' own answer. Null when something else took over.
   */
  const freely = async (said, ctx, by, mine, beat, named) => {
    const p = now.current.prefs
    const allow = allowedBy(p)
    const ruled = route(said, ctx, allow)
    // Asked for by name, it's Claude who answers, unless it's about something Claude isn't told.
    if (named ? ruled.hidden : ruled.here) {
      const reply = retell(said, ctx, allow, ruled)
      if (reply) keep({ said, reply }, allow)
      await beat
      return { ...ruled.out, hidden: ruled.hidden }
    }
    const stopper = new AbortController()
    asking.current = stopper
    // Not after something it only happened to hear while it kept listening: that may not be for it.
    const filler = p.fill && !p.mute && by !== 'again' ? fillPause({ name: ctx.name, draco: p.voice === DRACO, rate: p.rate, device: deviceVoice(p) }) : null
    voice.current = filler
    const onEarly = p.voice === DRACO && !p.mute ? (part, all) => getReady(followAlong(part.show, p.amounts ? part.show : part.say).said, stopper.signal, all) : null
    const model = named ?? ctx.once ?? p.model
    let who = model
    const ask = async (q, onText) => {
      const got = await askClaude({ ...q, model }, stopper.signal, onText)
      who = modelOf(got.model)
      return got
    }
    try {
      const out = await think(said, { ctx, turns: turns.current, allow, overheard: by === 'again', ask, onEarly })
      if (mine !== job.current) return null
      const claude = performance.now()
      if (!out.quiet) onEarly?.(out, true)
      await filler?.over()
      if (mine !== job.current) return null
      if (who !== model && !out.quiet) setNote(`${modelName(who)} answered this one. For ${modelName(model)}, the service in Cloudflare needs its newest code first. The set-up steps say how.`)
      if (!out.quiet) keep({ said, reply: out.show.join(' '), did: out.did, claude: true, ...(out.sources ? { web: true } : {}), ...(out.read ? { papers: true } : {}) }, allow)
      return { ...out, sent: [['What you said', said], ...out.sent, ['With every question', 'The time, the conversation so far, and what JARVIS remembers.']], claude, who, once: model !== p.model && (out.choices || out.reply || /\?[”"]?$/.test(out.show.at(-1) ?? '')) ? model : null }
    } catch (e) {
      if (mine !== job.current) return null
      if (!(e instanceof CloudFault)) console.error(e)
      await filler?.over()
      if (mine !== job.current) return null
      setNote(`${e instanceof CloudFault ? e.message : 'Claude didn’t give an answer that can be used.'} These are the planner’s own answers.`)
      if (ruled.out.id) return ruled.out
      const sorry = ['I am afraid that is beyond me without Claude.']
      return { ...ruled.out, say: sorry, show: sorry }
    } finally {
      if (asking.current === stopper) asking.current = null
    }
  }

  /** Answer something. pick: the choice that was tapped, when it was a button. by: see rest(). */
  const respond = async (said, pick = null, by = null) => {
    const mine = quieten()
    setYou(said)
    setSaying([])
    setShown(null)
    setWaiting(null)
    setProblem('')
    setAskEars(null)
    setNote('')
    setTook('')
    become('thinking')
    // Quick answers wait a moment, so it's seen that it heard you. Claude is asked at once.
    const from = performance.now()
    const beat = wait(still ? 0 : 200)
    if (!now.current.prefs.free) await beat
    if (mine !== job.current) return
    let out
    try {
      const { free, learn, model, parts, wit } = now.current.prefs
      const papers = { ...papersNow(), search: searchPapers }
      const ctx = { ...now.current.read(), now: new Date(), parts, free, learn, model, wit, papers, ...talk.current, pick }
      const named = free && !pick ? askedByName(said, turns.current.at(-1)?.said) : null
      out = !free ? answer(said, ctx) : named?.words ? await freely(named.words, { ...ctx, choices: null, reply: null }, by, mine, beat, named.model) : await freely(said, ctx, by, mine, beat)
      if (!out || mine !== job.current) return
      out = await withPapers(out, said, { papers, name: ctx.name, search: searchPapers })
      if (mine !== job.current) return
      // What it has just told you, it doesn't bring up again by itself.
      if (['heads-up', 'morning'].includes(out.id)) markTold(headsUp(ctx.data, ctx.now, parts), todayKey(ctx.now))
      out = flavour(out, wit)
    } catch (e) {
      console.error(e)
      const sorry = ['I couldn’t work that one out, so I have changed nothing.']
      out = { say: sorry, show: sorry }
    }
    if (out.quiet) {
      setYou('')
      return become('ready')
    }
    if (out.aloud) return repeat(last.current, mine, by)
    if (out.change && now.current.onChange(out.change, Boolean(out.hidden)) === false && out.id === 'mind') {
      const sorry = ['Something there changed while I was thinking, so I have left it as it is.', 'Please ask me once more.']
      out = { id: 'mind', say: sorry, show: sorry }
    }
    last.current = out
    const { it, cook } = talk.current
    const silent = out.show.some((s, i) => s !== out.say[i]) ? out.show : null
    talk.current = { silent, choices: out.choices ?? null, reply: out.reply ?? null, it: out.it === undefined ? it : out.it, cook: out.cook === undefined ? cook : out.cook, hidden: Boolean(out.hidden), once: out.once ?? null }
    if (out.model) setPrefs({ model: out.model })
    if (out.set) setPrefs(out.set)
    if (out.wipe) {
      turns.current = []
      const made = wipeTalk()
      if (made.length) now.current.onForget(made)
    }
    if (out.undo) now.current.onUndo()
    sound('ok')
    setShown(out)
    const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`
    const onStart = out.claude ? () => setTook(`${seconds(performance.now() - from)} before it answered. ${modelName(out.who)} took ${seconds(out.claude - from)} of that${out.looks > 1 ? `, in ${out.looks} steps` : ''}.`) : null
    if (!(await say(out, mine, onStart))) return
    if (out.go) return close(() => now.current.onGo(out.go))
    if (out.search) return close(() => now.current.onSearch(out.search))
    if (out.close) return close()
    rest(mine, by, Boolean(out.lookUp) && !out.choices)
  }

  /** Listen for one thing. by: 'voice', or 'again' when it goes on listening after an answer, which stays up. */
  const hear = async (how, by = 'voice') => {
    const mine = quieten()
    const clear = () => {
      setYou('')
      setSaying([])
      setShown(null)
    }
    if (by === 'voice') clear()
    setWaiting(null)
    setProblem('')
    setAskEars(null)
    become('listening')
    // Many devices give the microphone to one listener at a time, so "Hey Jarvis" lets go of it first.
    const free = restWake(true)
    if (free) await free
    if (mine !== job.current) return
    let sounds = false
    const ear = listen({
      how,
      onText: (t) => {
        if (mine !== job.current || !t) return
        if (!sounds) clear()
        sounds = true
        setYou(t)
      },
      onSound: (yes) => mine === job.current && sphere.current?.hearing(yes),
    })
    ears.current = ear
    const enough = by === 'again' ? setTimeout(() => !sounds && mine === job.current && ear.stop(), FOLLOW_MS) : null
    const { text, problem: why } = await ear.done
    clearTimeout(enough)
    if (mine !== job.current) return
    ears.current = null
    if (text) return respond(text, null, by)
    become('ready')
    if (by === 'again' && ['no-speech', 'aborted', 'not-allowed'].includes(why)) return // nothing more was wanted
    // Some browsers only listen after a tap. Nothing is wrong, so the microphone stays on in Settings.
    if (why === 'not-allowed' && byVoice && !navigator.userActivation?.hasBeenActive) return setProblem('Your browser wants a tap first. Tap the sphere, then ask.')
    // The device can't do it after all: ask before what's said is sent anywhere.
    if (how === 'device' && ['service-not-allowed', 'language-not-supported', 'network'].includes(why)) {
      setPrefs({ ears: null })
      return setAskEars('no')
    }
    if (why === 'not-allowed' || why === 'service-not-allowed') setPrefs({ ears: null }) // so it isn't tried by itself next time
    setProblem(EAR_PROBLEMS[why] ?? 'That didn’t work. You can try again, or type instead.')
  }

  /** Tapped to hear what it was opened for. */
  const begin = () => {
    if (!prefs.mute) allowVoice()
    respond(waiting)
  }

  /** The sphere and the microphone button: stop, or listen. */
  const tapped = async () => {
    if (phase === 'closing' || phase === 'waking') return
    if (phase === 'listening') return ears.current?.stop()
    if (phase === 'speaking' || phase === 'thinking') {
      quieten()
      setLit(Infinity)
      become('ready')
      return
    }
    if (waiting) return begin()
    if (!canHear()) return input.current?.focus()
    if (!prefs.mute) allowVoice()
    if (prefs.ears) return hear(prefs.ears)
    askFirst()
  }
  /** Before the microphone is first used: what the browser does with what you say. */
  const askFirst = async () => {
    const mine = quieten()
    const can = await hearsHere()
    if (mine === job.current) setAskEars(can)
  }

  // "Hey Jarvis" while it's open: it stops talking and listens (Step 273).
  const called = useRef(null)
  useEffect(() => {
    called.current = () => {
      if (!['ready', 'thinking', 'speaking'].includes(phase) || !canHear()) return
      if (prefs.ears) return hear(prefs.ears)
      setLit(Infinity)
      become('ready')
      askFirst()
    }
  })
  useEffect(() => onHeyJarvis(() => called.current()), [])
  // It lets go of the microphone while it hears you. An open one turns the sound down on an iPhone or iPad, so there
  // it also lets go while it talks.
  const resting = phase === 'listening' || (isApple() && (phase === 'thinking' || phase === 'speaking'))
  useEffect(() => {
    restWake(resting)
  }, [resting])
  useEffect(() => () => void restWake(false), [])

  const turnOnEars = async () => {
    const mine = job.current
    if (askEars === 'no') {
      setPrefs({ ears: 'online' })
      return hear('online')
    }
    if (askEars === 'after a download') {
      setAskEars('downloading')
      const got = await fetchEars()
      if (mine !== job.current) return
      if (!got) return setAskEars('no')
    }
    setPrefs({ ears: 'device' })
    hear('device')
  }

  // Wake up, once.
  const wake = useRef(null)
  wake.current = async () => {
    const mine = job.current
    if (now.current.byVoice && now.current.prefs.ears && canHear()) {
      sound('ok') // a short one, and it's already listening while it forms, so your first words aren't missed
      sphere.current?.wake()
      return hear(now.current.prefs.ears)
    }
    sound('wake')
    await (sphere.current?.wake() ?? wait(still ? 0 : 300))
    if (mine !== job.current) return
    const { ears: on, mute } = now.current.prefs
    const { start: ask } = now.current
    if (ask) {
      // A browser only lets a page speak once it's been tapped, and nothing is read out where you can't see it.
      const ready = document.visibilityState !== 'hidden' && !box.current?.closest('[inert]') && (mute || navigator.userActivation?.hasBeenActive)
      if (ready) return respond(ask)
      setWaiting(ask)
      return become('ready')
    }
    if (on && canHear()) return hear(on)
    become('ready')
    if (now.current.byVoice && canHear()) askFirst()
  }
  useEffect(() => {
    // The canvas is made here, so a window drawn twice never shares one.
    const canvas = document.createElement('canvas')
    holder.current.append(canvas)
    const { sphere: kind, colour, free, voice: picked, fill, mute } = now.current.prefs
    setPicked(takeFresh(now.current.read().data))
    if (now.current.prefs.papers) readShelf()
    if (free || picked === DRACO) warmUp()
    if (free && picked === DRACO && fill && !mute) readyFillers(now.current.read().name)
    sphere.current = createSphere(canvas, target.current, { sphere: kind, colour, still })
    setDrawn(Boolean(sphere.current))
    wake.current()
    return () => {
      quieten()
      sphere.current?.stop()
      sphere.current = null
      canvas.remove()
    }
  }, [quieten, still])

  useEffect(() => {
    // With a mouse the box is ready to type in. On a touch screen that would bring up the keyboard.
    const fine = globalThis.matchMedia?.('(pointer: fine)').matches
    ;(fine ? input.current : box.current)?.focus({ preventScroll: true })
    // It never talks or listens while the planner isn't on the screen.
    const left = () => {
      if (document.visibilityState !== 'hidden') return
      quieten()
      setLit(Infinity)
      setPhase((p) => {
        if (p === 'closing') return p
        sphere.current?.set('ready')
        return 'ready'
      })
    }
    document.addEventListener('visibilitychange', left)
    return () => document.removeEventListener('visibilitychange', left)
  }, [quieten])

  // On the whole page: a button that goes away when it's pressed takes the focus with it.
  useEffect(() => {
    const onKey = (e) => {
      e.stopPropagation() // the page's own keys rest while this is open
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!closing) close()
      } else if (e.key === 'Tab') {
        const all = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null)
        const here = document.activeElement
        const outside = !box.current.contains(here) || here === box.current
        if (outside || here === (e.shiftKey ? all[0] : all.at(-1))) {
          e.preventDefault()
          ;(e.shiftKey ? all.at(-1) : all[0])?.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close, closing])

  const { panel, about, choices, lookUp, change, sent, sources } = shown ?? {}
  const silent = shown && !prefs.mute && !prefs.amounts && shown.show.some((s, i) => s !== shown.say[i])
  // A briefing shows the sentence it's at, with its part of the list lit up beside it; the list has all of it.
  const ends = saying.reduce((all, s) => [...all, (all.at(-1) ?? 0) + s.split(/\s+/).length], [])
  const at = Math.max(0, ends.findIndex((end) => lit < end))
  const current = lit >= (ends.at(-1) ?? 0) ? saying.length - 1 : at
  const first = about ? (ends[current - 1] ?? 0) : 0
  const words = (about ? (saying[current] ?? '') : saying.join(' ')).split(/\s+/).filter(Boolean)
  const lighting = about && phase === 'speaking' ? about[current] : null
  useEffect(() => {
    if (!lighting) return
    const group = list.current?.querySelector(`[data-group="${lighting}"]`)
    if (group) list.current.scrollTo({ top: group.offsetTop - list.current.clientHeight / 4, behavior: still ? 'auto' : 'smooth' })
  }, [lighting, still])
  const label = phase === 'listening' ? 'Stop listening' : phase === 'speaking' || phase === 'thinking' ? 'Stop' : canHear() ? 'Talk to JARVIS' : 'Type to JARVIS'
  return (
    <div ref={box} className={`jv is-${phase} is-${prefs.colour} ${panel ? 'has-panel' : ''} ${drawn ? '' : 'is-plain'}`} role="dialog" aria-modal="true" aria-label="JARVIS" tabIndex={-1} data-testid="jarvis" data-phase={phase}>
      <div className="jv-canvas" ref={holder} aria-hidden="true" />
      <header className="jv-top">
        <span className="jv-phase" role="status">
          {PHASES[phase]}
          {wakeState === 'on' && phase !== 'listening' && phase !== 'closing' && <small> · hears “Hey Jarvis”</small>}
        </span>
        <button type="button" className="jv-icon" onClick={() => close(() => onGo('settings:jarvis'))} aria-label="JARVIS settings">
          <GearIcon size={20} />
        </button>
        <button type="button" className="jv-icon" onClick={() => close()} aria-label="Close JARVIS">
          <CloseIcon size={18} />
        </button>
      </header>

      <div className="jv-stage">
        {panel && (
          <section ref={list} className={`jv-panel ${panel.papers ? 'is-papers' : ''}`} aria-label={panel.title} tabIndex={0} data-testid="jarvis-panel">
            {(panel.groups ?? [{ id: 'all', title: panel.title, rows: panel.rows }]).map((g) => (
              <div key={g.id} className={lighting === g.id ? 'is-lit' : ''} data-group={g.id}>
                <h2>{g.title}</h2>
                <ul>
                  {g.rows.map(([name, detail], i) => (
                    <li key={i}>
                      <span>{name}</span>
                      {detail && <b>{detail}</b>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}
        <button type="button" ref={target} className="jv-sphere" onClick={tapped} aria-label={label} />
      </div>

      <div className="jv-talk">
        {you && <p className="jv-you">“{you}”</p>}
        <p className="jv-say" role="status" data-testid="jarvis-says">
          {words.map((w, i) => (
            <span key={i} className={first + i <= lit ? 'is-lit' : ''}>
              {w}{' '}
            </span>
          ))}
        </p>
        {problem && (
          <p className="jv-problem" role="alert">
            {problem}
          </p>
        )}
        {note && phase !== 'thinking' && (
          <p className="jv-note" data-testid="jarvis-note">
            {note}
          </p>
        )}
        {askEars && (
          <div className="jv-ask" role="group" aria-label="Turn on the microphone" data-testid="jarvis-ears">
            <p>
              {askEars === 'no'
                ? 'To turn speech into text, this browser sends what you say to its maker (Google for Chrome, Apple for Safari). JARVIS never records or keeps it, and only listens while it says “Listening”.'
                : askEars === 'downloading'
                  ? 'Getting the language pack…'
                  : `This browser can turn speech into text on this device, so what you say isn’t sent anywhere.${askEars === 'yes' ? '' : ' It downloads a language pack first.'} JARVIS only listens while it says “Listening”.`}
            </p>
            {askEars !== 'downloading' && (
              <div>
                <button type="button" className="jv-main" onClick={turnOnEars}>
                  Turn on the microphone
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAskEars(null)
                    input.current?.focus()
                  }}
                >
                  I’ll type
                </button>
              </div>
            )}
          </div>
        )}
        {(change || waiting) && phase !== 'thinking' && phase !== 'waking' && (
          <div className="jv-choices">
            {waiting && (
              <button type="button" className="jv-main" onClick={begin}>
                {waiting === 'Good morning' ? 'Hear your briefing' : 'Hear it'}
              </button>
            )}
            {change && (
              <button type="button" onClick={() => respond('Undo that')}>
                Undo
              </button>
            )}
          </div>
        )}
        {(choices || lookUp) && phase !== 'thinking' && (
          <div className="jv-choices">
            {choices?.map((c) => (
              <button key={c.label} type="button" className={c.main ? 'jv-main' : ''} onClick={() => (c.run ? respond(c.label, c) : close(() => onGo(c.view)))}>
                {c.label}
              </button>
            ))}
            {lookUp && (
              <button type="button" onClick={() => close(() => onSearch(lookUp))}>
                Search for “{lookUp}”
              </button>
            )}
          </div>
        )}
        {silent && phase === 'ready' && (
          <button type="button" className="jv-aloud" onClick={() => repeat(shown, quieten())}>
            Say the amounts
          </button>
        )}
        {sources && phase !== 'thinking' && (
          <p className="jv-sources" data-testid="jarvis-sources">
            From the web:{' '}
            {sources.map((s) => (
              <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            ))}
          </p>
        )}
        {sent && phase === 'ready' && (
          <details className="jv-sent" data-testid="jarvis-sent">
            <summary>What Claude was given</summary>
            <dl>
              {[...sent, ...(took ? [['How long it took', took]] : [])].map(([what, given], i) => (
                <div key={i}>
                  <dt>{what}</dt>
                  <dd>{readable(given)}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
        {phase === 'ready' && !words.length && !askEars && !problem && !waiting && greeting && <p className="jv-hello">{greeting}</p>}
        {phase === 'ready' && !words.length && !askEars && !problem && !waiting && picked.length > 0 && (
          <p className="jv-note" data-testid="jarvis-picked">
            From last time, I noted: {picked.map((t) => `“${t.replace(/[.]$/, '')}”`).join(', ')}. “What do you know about me?” shows it all.
          </p>
        )}
        {phase === 'ready' && !words.length && !askEars && !problem && !waiting && (
          <div className="jv-choices" data-testid="jarvis-try">
            {suggestions.map((t) => (
              <button key={t} type="button" onClick={() => respond(t)}>
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      <form
        className="jv-type"
        onSubmit={(e) => {
          e.preventDefault()
          const said = typed.trim()
          if (!said || closing || phase === 'waking') return
          setTyped('')
          if (!prefs.mute) allowVoice()
          respond(said)
        }}
      >
        <input ref={input} type="text" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type to JARVIS" aria-label="Type to JARVIS" maxLength={prefs.free ? 1000 : 200} autoComplete="off" enterKeyHint="send" />
        {typed.trim() || !canHear() ? (
          <button type="submit" className="jv-icon" aria-label="Send">
            <ArrowIcon size={18} />
          </button>
        ) : (
          <button type="button" className={`jv-icon jv-mic ${phase === 'listening' ? 'is-on' : ''}`} onClick={tapped} aria-label={label} aria-pressed={phase === 'listening'}>
            <MicIcon size={20} />
          </button>
        )}
      </form>
    </div>
  )
}
