// Lets pages and pop-ups answer the phone's Back button (Step 181; see src/lib/backStack.js).

import { useEffect, useRef } from 'react'
import { createBackStack, nextTrail } from '../lib/backStack'

const backStack = typeof window === 'undefined' ? null : createBackStack(window)

/**
 * While `active`, Back calls `onBack` instead of leaving the page. `direct`: if it was already open when
 * the page opened (a link straight to it), Back goes to the page you came from instead.
 */
export function useBack(active, onBack, { direct = false } = {}) {
  const latest = useRef(onBack)
  const cameDirect = useRef(direct && active)
  useEffect(() => {
    latest.current = onBack
  })
  useEffect(() => {
    if (!active) {
      cameDirect.current = false
      return undefined
    }
    if (cameDirect.current) return undefined
    return backStack.add(() => latest.current())
  }, [active])
}

/**
 * Remembers the places you went through, and goes back through them. `here` is { key, level, ...what's
 * needed to come back }; `restore(place)` opens an earlier one. See nextTrail for the levels.
 */
export function useBackTrail(here, restore, { pages = false } = {}) {
  const trail = useRef([])
  const last = useRef(null)
  const restoring = useRef(false)
  const latest = useRef(restore)
  useEffect(() => {
    backStack.start()
    const list = trail.current
    return () => list.splice(0).forEach((t) => t.remove())
  }, [])
  useEffect(() => {
    latest.current = restore
    const was = last.current
    last.current = here
    if (!was || was.key === here.key) return
    if (restoring.current) {
      restoring.current = false
      return
    }
    const list = trail.current
    const { keep, add } = nextTrail(list, was, here)
    list.splice(keep).forEach((t) => t.remove())
    if (!add) return
    const entry = { ...was }
    entry.remove = backStack.add(() => {
      const i = list.indexOf(entry)
      if (i < 0) return
      list.splice(i).forEach((t) => t.remove())
      restoring.current = entry.key !== last.current.key
      latest.current(entry)
    }, pages)
    list.push(entry)
  })
}
