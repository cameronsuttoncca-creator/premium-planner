import { useState } from 'react'
import { CALENDAR_KINDS } from '../lib/planExtras'

const KEY = 'premium-planner:plan-hidden'

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((id) => CALENDAR_KINDS.some((k) => k.id === id)) : [])
  } catch {
    return new Set()
  }
}

/** Which kinds the Calendar and the Agenda leave out (the "Show" chips), remembered on this device. */
export function usePlanHidden() {
  const [hidden, setHidden] = useState(load)
  const toggle = (id) => {
    const next = new Set(hidden)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setHidden(next)
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]))
    } catch {
      /* not saved; still works until the app is closed */
    }
  }
  return [hidden, toggle]
}
