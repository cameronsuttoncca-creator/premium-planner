// How JARVIS looks and sounds (Step 268, Settings → JARVIS). Kept on each device, like the phone size: every
// device has its own voices and its own microphone. Nothing here is in your saved data, so it doesn't sync.

import { useSyncExternalStore } from 'react'
import { WITS } from './character'
import { MODELS } from './models'

export const JARVIS_KEY = 'premium-planner:jarvis'
export const SPHERES = [
  { id: 'globe', label: 'Globe' },
  { id: 'mind', label: 'Mind' },
]
export const COLOURS = [
  { id: 'gold', label: 'Gold' },
  { id: 'ice', label: 'Ice blue' },
]
export const CALLS = ['Sir', 'Ma’am', 'Boss', 'By name', 'Nothing']
/** What the briefing and the wrap-up tell you about (Step 269). */
export const PARTS = [
  { id: 'tasks', label: 'Tasks and events' },
  { id: 'money', label: 'Bills and payday' },
  { id: 'airforce', label: 'Study and workout' },
  { id: 'habits', label: 'Habits' },
  { id: 'dates', label: 'Dates and trips' },
]
/** Speaking first: not at all, only a card on the screen, or out loud too. */
export const NUDGES = [
  { id: 'off', label: 'Off' },
  { id: 'show', label: 'On screen' },
  { id: 'aloud', label: 'Out loud' },
]
const ALL_PARTS = PARTS.map((p) => p.id)
/** The voice that's made online (Step 274, draco.js). The others are the browser's own. */
export const DRACO = 'cloud:draco'
/** What Claude can be let into, each with its own switch. `allow` is what the tools call it. */
export const REACH = [
  { id: 'freeNotes', allow: 'notes' },
  { id: 'freeMoney', allow: 'money' },
  { id: 'freeHealth', allow: 'health' },
  { id: 'freePapers', allow: 'papers' },
  { id: 'freeWeb', allow: 'web' },
  { id: 'freeCalendar', allow: 'calendar' },
  { id: 'freeDelete', allow: 'remove' },
]
export const allowedBy = (prefs) => Object.fromEntries(REACH.map((r) => [r.allow, prefs[r.id] === true]))
export const RATE = { min: 0.75, max: 1.3, step: 0.05 }
export const PITCH = { min: 0.6, max: 1.2, step: 0.05 }

/**
 * ears: null = not turned on yet, 'device' = speech becomes text on this device, 'online' = the browser's maker
 * does it. parts: what the briefing tells you. morning: a tapped morning reminder opens it. voice: a voice's own id, null = the best British one here. mute: answers are only shown.
 * free: Claude leads the conversation (Step 274); freeMoney, freeHealth and the rest of REACH: what it may know and do besides (Step 277).
 * learn: conversations are remembered, and what's worth knowing is picked up from them (Step 285, talk.js).
 * wit: how much character it has (character.js). nudge: whether it speaks first (Step 283).
 * model: which Claude answers (Step 281).
 * papers: he looks in the papers you added on this device (Step 291).
 * amounts: money amounts are said out loud too. wake: "Hey Jarvis" wakes it (Step 273). follow: after it answers something you said, it listens again.
 */
export const DEFAULTS = { on: true, sphere: 'globe', colour: 'gold', call: 'Sir', voice: null, rate: 1.1, pitch: 0.8, sounds: true, mute: false, amounts: false, ears: null, parts: ALL_PARTS, morning: true, wake: false, follow: true, fill: true, free: false, learn: true, model: 'haiku', wit: 'dry', nudge: 'aloud', freeMoney: false, freeHealth: false, freeNotes: false, freeWeb: false, freeCalendar: false, freeDelete: false, papers: false, freePapers: false }

const oneOf = (list, v, fallback) => (list.includes(v) ? v : fallback)
const within = (v, { min, max }, fallback) => (typeof v === 'number' && v >= min && v <= max ? v : fallback)

export function cleanPrefs(raw) {
  const p = raw && typeof raw === 'object' ? raw : {}
  return {
    on: p.on !== false,
    sphere: oneOf(SPHERES.map((s) => s.id), p.sphere, DEFAULTS.sphere),
    colour: oneOf(COLOURS.map((c) => c.id), p.colour, DEFAULTS.colour),
    call: oneOf(CALLS, p.call, DEFAULTS.call),
    voice: typeof p.voice === 'string' && p.voice ? p.voice.slice(0, 300) : null,
    rate: within(p.rate, RATE, DEFAULTS.rate),
    pitch: within(p.pitch, PITCH, DEFAULTS.pitch),
    sounds: p.sounds !== false,
    mute: p.mute === true,
    amounts: p.amounts === true,
    ears: oneOf(['device', 'online'], p.ears, null),
    parts: Array.isArray(p.parts) ? ALL_PARTS.filter((id) => p.parts.includes(id)) : DEFAULTS.parts,
    morning: p.morning !== false,
    wake: p.wake === true,
    follow: p.follow !== false,
    fill: p.fill !== false,
    free: p.free === true,
    learn: p.learn !== false,
    papers: p.papers === true,
    wit: oneOf(WITS.map((w) => w.id), p.wit, DEFAULTS.wit),
    nudge: oneOf(NUDGES.map((n) => n.id), p.nudge, DEFAULTS.nudge),
    model: oneOf(MODELS.map((m) => m.id), p.model, DEFAULTS.model),
    ...Object.fromEntries(REACH.map((r) => [r.id, p[r.id] === true])),
  }
}

export function readPrefs(storage) {
  try {
    return cleanPrefs(JSON.parse((storage ?? globalThis.localStorage)?.getItem(JARVIS_KEY) ?? 'null'))
  } catch {
    return cleanPrefs(null) // a window that blocks storage, or something unreadable
  }
}

let prefs = readPrefs()
const listeners = new Set()

export function setPrefs(changes, storage) {
  prefs = cleanPrefs({ ...prefs, ...changes })
  try {
    ;(storage ?? globalThis.localStorage)?.setItem(JARVIS_KEY, JSON.stringify(prefs))
  } catch {
    // Private windows can block storage; it still applies until the app is closed.
  }
  listeners.forEach((l) => l())
}

const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const getPrefs = () => prefs
export const useJarvisPrefs = () => useSyncExternalStore(subscribe, () => prefs)

/** What it calls you: "Sir", your first name, or ''. */
export const callName = (call, name = '') => (call === 'Nothing' ? '' : call === 'By name' ? name.trim() : call)
