// "Hey Jarvis" (Step 273): listens only while it's turned on and the planner is on the screen and unlocked.

import { useEffect, useRef } from 'react'
import { useJarvisPrefs } from '../lib/jarvis/prefs'
import { allowVoice } from '../lib/jarvis/voice'
import { onHeyJarvis, setWake, tapWake } from '../lib/jarvis/wake'

export function useHeyJarvis(onHeard) {
  const { on, wake, mute } = useJarvisPrefs()
  const active = on && wake
  const heard = useRef(onHeard)
  useEffect(() => {
    heard.current = onHeard
  })
  useEffect(() => {
    if (!active) return undefined
    const app = document.querySelector('.lock-app')
    const locked = () => Boolean(app?.hasAttribute('inert'))
    let soon = null
    const check = () => setWake(document.visibilityState !== 'hidden' && !locked())
    const seen = () => {
      clearTimeout(soon)
      if (document.visibilityState === 'hidden') check()
      else soon = setTimeout(check, 150) // coming back may lock it first
    }
    const lock = new MutationObserver(check)
    if (app) lock.observe(app, { attributes: true, attributeFilter: ['inert'] })
    document.addEventListener('visibilitychange', seen)
    // Not over a form or another window: what's half typed there would be lost.
    const stop = onHeyJarvis(() => !locked() && !document.querySelector('[role="dialog"]') && heard.current())
    check()
    return () => {
      clearTimeout(soon)
      lock.disconnect()
      document.removeEventListener('visibilitychange', seen)
      stop()
      setWake(false)
    }
  }, [active])
  useEffect(() => {
    if (!active) return undefined
    // Browsers want one tap before a page may listen or speak by itself; any tap will do.
    let spoken = mute
    const tap = () => {
      tapWake()
      if (!spoken) allowVoice()
      spoken = true
    }
    window.addEventListener('pointerup', tap)
    return () => window.removeEventListener('pointerup', tap)
  }, [active, mute])
}
