// JARVIS's way to Claude and to its Draco voice (Step 274), both through the planner's own service (service/jarvis.js).
// Nothing here is used until "Talk freely" or that voice is picked in Settings.

import { useSyncExternalStore } from 'react'
import { loadAuth } from '../googleApi'
import { serviceAddress } from '../signInService'
import { modelOf } from './models'
import { readStream } from './stream'

/** Why it didn't work: `code` is the service's own word for it. */
export class CloudFault extends Error {
  constructor(code) {
    super(WHY[code] ?? WHY.other)
    this.code = code
  }
}

const NEW_CODE = 'The service in Cloudflare needs its new code first. The set-up steps say how.'
const SIGN_IN = 'Sign in to Google first, under Devices & sync.'
export const WHY = {
  offline: 'There is no internet just now.',
  'signed-out': SIGN_IN,
  'not-found': NEW_CODE,
  'no-key': 'The service has no key for Claude yet. The set-up steps say how to add one.',
  'wrong-key': 'Claude didn’t accept the key in Cloudflare. It may have a typo, or have been replaced.',
  'no-credit': 'Your Claude credit is used up. Add some in the Claude Console.',
  'spend-limit': 'Your monthly limit for Claude is reached. You can change it in the Claude Console.',
  'enough-today': 'That was a lot of questions for one day, so the service is taking a break until tomorrow.',
  'claude-busy': 'Claude is busy or slow just now. Try again in a moment.',
  'no-voice': 'The Draco voice isn’t switched on in Cloudflare yet. The set-up steps say how.',
  'voice-used-up': 'Today’s free part of the Draco voice is used up.',
  'voice-problem': 'The Draco voice didn’t answer.',
  'no-web': 'Web search is switched off in your Claude Console. You can switch it on there, or switch it off for JARVIS.',
  other: 'Something went wrong on the way to Claude.',
}

const passHere = () => loadAuth().pass ?? null
/** Signed in through the service, which is what both need. */
export const canReach = () => Boolean(serviceAddress() && passHere())

async function post(path, body, { signal, patience = 70_000 } = {}) {
  const pass = passHere()
  if (!serviceAddress() || !pass) throw new CloudFault('signed-out')
  if (navigator.onLine === false) throw new CloudFault('offline')
  let res
  try {
    const slow = AbortSignal.timeout(patience)
    res = await fetch(serviceAddress() + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pass, ...body }), signal: signal && AbortSignal.any ? AbortSignal.any([signal, slow]) : (signal ?? slow) })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new CloudFault(navigator.onLine === false ? 'offline' : 'claude-busy')
  }
  if (res.ok) return res
  throw new CloudFault((await res.json().catch(() => ({}))).error ?? 'other')
}

/**
 * One question to Claude: { system, tools, messages, web, model } → { content, stop_reason, usage, model }.
 * onText(content): what it has written so far. (With older code in Cloudflare, the answer comes in one go.)
 */
export async function askClaude(question, signal, onText) {
  const res = await post('/jarvis/ask', { ...question, stream: true }, { signal })
  let answer
  if (!/event-stream/.test(res.headers.get('content-type') ?? '')) answer = await res.json()
  else {
    try {
      answer = await readStream(res.body, onText)
    } catch (e) {
      if (signal?.aborted) throw e
      throw new CloudFault(navigator.onLine === false ? 'offline' : 'claude-busy')
    }
  }
  count(answer.usage, modelOf(answer.model))
  return answer
}

/** One sentence in the Draco voice, as a sound file. */
export const fetchVoice = async (text, signal) => (await post('/jarvis/speak', { text }, { signal, patience: 12_000 })).blob()

const WARM_MS = 4 * 60_000 // the service remembers for five minutes that it knows you
let warmUntil = 0
/** JARVIS has woken: have the way there open and the pass checked before you've asked anything. Nothing else is sent. */
export function warmUp() {
  if (!canReach() || navigator.onLine === false || Date.now() < warmUntil) return
  warmUntil = Date.now() + WARM_MS
  post('/jarvis/ask', { warm: true }, { patience: 10_000 }).catch(() => {})
}

/** What's ready in Cloudflare: { talk, voice, web, sonnet }, each null when it is, or why it isn't. */
export async function readStatus() {
  const both = (code) => ({ talk: code, voice: code, web: code, sonnet: code })
  if (!canReach()) return both('signed-out')
  try {
    const s = await (await fetch(`${serviceAddress()}/`, { signal: AbortSignal.timeout(8000) })).json()
    if (!s.jarvis) return both('not-found')
    return { talk: s.jarvis === 'ready' ? null : s.jarvis, voice: s.voice === 'ready' ? null : s.voice, web: s.web === 'ready' ? null : 'not-found', sonnet: s.models?.includes('sonnet') ? null : 'not-found' }
  } catch {
    return both('offline')
  }
}

// ---------- What it has cost ----------
//
// Counted from what Claude says it read and wrote, at the prices of Dec 30, 2026, in dollars for a million tokens.
// The Console has the real bill; this is the part from this device.

export const SPENT_KEY = 'premium-planner:jarvis-spent'
// hour_more: what's kept for an hour costs this much more than cache_creation_input_tokens
const PRICES = {
  haiku: { input_tokens: 0.1, cache_creation_input_tokens: 0.125, cache_read_input_tokens: 0.01, output_tokens: 0.5, hour_more: 0.075 },
  sonnet: { input_tokens: 2, cache_creation_input_tokens: 2.5, cache_read_input_tokens: 0.1, output_tokens: 10, hour_more: 1.5 },
}
const PER_SEARCH = 0.01
export function costOf(usage, model = 'haiku') {
  const { hour_more, ...prices } = PRICES[model]
  const tokens = Object.entries(prices).reduce((sum, [k, price]) => sum + (Number(usage?.[k]) || 0) * price, (Number(usage?.cache_creation?.ephemeral_1h_input_tokens) || 0) * hour_more)
  return tokens / 1e6 + (Number(usage?.server_tool_use?.web_search_requests) || 0) * PER_SEARCH
}

const monthNow = () => new Date().toISOString().slice(0, 7)
const NONE = { month: '', asks: 0, cost: 0, sonnet: 0 }
let spent = null
const watchers = new Set()
function readSpent() {
  if (!spent) {
    try {
      const s = JSON.parse(localStorage.getItem(SPENT_KEY))
      spent = s && typeof s.month === 'string' && s.asks >= 0 && s.cost >= 0 ? { ...s, sonnet: s.sonnet >= 0 ? s.sonnet : 0 } : NONE
    } catch {
      spent = NONE
    }
  }
  return spent
}
function count(usage, model) {
  const was = readSpent()
  const month = monthNow()
  const so = was.month === month ? was : NONE
  const cost = costOf(usage, model)
  spent = { month, asks: so.asks + 1, cost: so.cost + cost, sonnet: so.sonnet + (model === 'sonnet' ? cost : 0) }
  try {
    localStorage.setItem(SPENT_KEY, JSON.stringify(spent))
  } catch {
    // Private windows can block storage; it's only for showing.
  }
  watchers.forEach((w) => w())
}
/** This month on this device: { month, asks, cost, sonnet }. sonnet: its part of the cost; the rest is Haiku's. */
export function useSpent() {
  const s = useSyncExternalStore((w) => (watchers.add(w), () => watchers.delete(w)), readSpent)
  return s.month === monthNow() ? s : NONE
}
