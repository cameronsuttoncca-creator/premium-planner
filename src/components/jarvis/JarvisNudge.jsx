// JARVIS speaks first (Step 283): a small card with what he wants to bring up (nudges.js), said out loud too when
// that's how it's set. Never over a form or another window, on a locked screen, or while you're typing.

import { useEffect, useRef, useState } from 'react'
import { todayKey } from '../../lib/dates'
import { speakUp } from '../../lib/jarvis/character'
import { speakDraco } from '../../lib/jarvis/draco'
import { quiet } from '../../lib/jarvis/next'
import { headsUp, markTold, readTold, untold } from '../../lib/jarvis/nudges'
import { DRACO, useJarvisPrefs } from '../../lib/jarvis/prefs'
import { playSound } from '../../lib/jarvis/sounds'
import { allowVoice, pickVoice, readVoices, speak } from '../../lib/jarvis/voice'
import { isApple, restWake } from '../../lib/jarvis/wake'
import { CloseIcon } from '../Icons'

const SETTLE_MS = 2500 // after the planner opens, or after you've done something
const STAYS_MS = 45_000
const BETWEEN_MS = 15 * 60_000 // only an event that's about to start comes sooner
const MOST = 3
const LOUD = { from: 7, to: 22 } // outside these hours the card only shows
let lastAt = 0

const busy = () =>
  document.visibilityState === 'hidden' ||
  Boolean(document.querySelector('[role="dialog"], .lock-app[inert]')) ||
  Boolean(document.activeElement?.matches?.('input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]'))

/** kind: where its button is, 'side', 'book' or 'float' (phone). onTalk() opens JARVIS on it; onGo(view) opens a page. */
export function JarvisNudge({ data, now, name, kind, onTalk, onGo }) {
  const prefs = useJarvisPrefs()
  const [card, setCard] = useState(null) // { items, show, say }
  const held = useRef(false) // the pointer or the focus is on it, so it stays

  useEffect(() => {
    if (card) return undefined
    const timer = setTimeout(() => {
      if (busy()) return // it's looked at again every half minute, and after every change
      const at = new Date()
      const today = todayKey(at)
      const early = Date.now() - lastAt < BETWEEN_MS
      const items = untold(headsUp(data, at, prefs.parts), readTold(), today)
        .filter((i) => !early || i.kind === 'soon')
        .slice(0, MOST)
      if (!items.length) return
      lastAt = Date.now()
      markTold(items, today)
      setCard({ items, ...speakUp(items, prefs.wit, name) })
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [card, data, now, prefs.parts, prefs.wit, name])

  useEffect(() => {
    if (!card) return undefined
    held.current = false
    const timer = setInterval(() => !held.current && setCard(null), STAYS_MS)
    return () => clearInterval(timer)
  }, [card])

  // Out loud, when that's wanted. A browser wants one tap on the page first: then it's said at that tap.
  const aloud = prefs.nudge === 'aloud' && !prefs.mute
  const { voice, rate, pitch, sounds } = prefs
  useEffect(() => {
    const hour = new Date().getHours()
    if (!card || !aloud || hour < LOUD.from || hour >= LOUD.to) return undefined
    let saying = null
    const say = () => {
      window.removeEventListener('pointerup', first)
      if (sounds) playSound('ok')
      if (isApple()) restWake(true)
      const device = { voice: pickVoice(readVoices(), voice, navigator.onLine !== false), rate, pitch }
      const words = card.say.map(quiet)
      saying = voice === DRACO ? speakDraco(words, { rate, device }) : speak(words, device)
      saying.done.then(() => isApple() && restWake(false))
    }
    const first = (e) => {
      if (e.target.closest?.('.jv-nudge, .jv-open')) return
      allowVoice()
      say()
    }
    const left = () => document.visibilityState === 'hidden' && saying?.stop()
    if (navigator.userActivation?.hasBeenActive) say()
    else window.addEventListener('pointerup', first)
    document.addEventListener('visibilitychange', left)
    return () => {
      window.removeEventListener('pointerup', first)
      document.removeEventListener('visibilitychange', left)
      saying?.stop()
      if (saying && isApple()) restWake(false)
    }
  }, [card, aloud, voice, rate, pitch, sounds])

  if (!card) return null
  const [{ view, label }] = card.items
  const hold = (on) => () => {
    held.current = on
  }
  return (
    <section className={`jv-nudge is-${kind} is-${prefs.colour}`} aria-label="From JARVIS" data-testid="jarvis-nudge" onPointerEnter={hold(true)} onPointerLeave={hold(false)} onFocus={hold(true)} onBlur={hold(false)}>
      <i aria-hidden="true" />
      <p role="status">{card.show.join(' ')}</p>
      <button type="button" className="jv-nudge-close" onClick={() => setCard(null)} aria-label="Dismiss">
        <CloseIcon size={16} />
      </button>
      <div>
        <button
          type="button"
          onClick={() => {
            setCard(null)
            onGo(view)
          }}
        >
          {label}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!prefs.mute) allowVoice()
            onTalk()
          }}
        >
          Talk to JARVIS
        </button>
      </div>
    </section>
  )
}
