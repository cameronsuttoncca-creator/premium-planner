import { useState } from 'react'

const KEY = 'premium-planner:fincal-hidden' // the name from when Google's events were on the money calendar

/** Their ids, as they are now. */
export function hiddenCalendars() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v : [])
  } catch {
    return new Set()
  }
}

/** The Google calendars whose events are left out, remembered on this device. */
export function useHiddenCalendars() {
  const [hidden, setHidden] = useState(hiddenCalendars)
  const toggle = (id) => {
    const next = new Set(hidden)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setHidden(next)
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]))
    } catch {
      /* only a convenience */
    }
  }
  return [hidden, toggle]
}
