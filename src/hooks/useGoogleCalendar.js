// Your Google calendars and their events for the days shown on the Financial Calendar (Step 54).
// Read-only. Kept in memory while the app is open (never saved or synced). Each range is read once,
// then again when you press Refresh or after 10 minutes.

import { useCallback, useEffect, useRef, useState } from 'react'
import { CALENDAR_SCOPE, CalendarApiOff, listCalendars, listEvents } from '../lib/googleCalendar'
import { SignInNeeded } from '../lib/googleApi'

const FRESH_MS = 10 * 60 * 1000

/** status: 'sign-in' (needs a click), 'loading', 'ready', 'api-off' or 'error'. */
export function useGoogleCalendar(google, from, to) {
  const [calendars, setCalendars] = useState(null)
  const [events, setEvents] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState(null)
  const cache = useRef(new Map()) // "from|to" → { at, events }
  const calCache = useRef(null)
  const token = google.getToken(CALENDAR_SCOPE)
  const hasScope = google.auth.scopes.includes(CALENDAR_SCOPE)

  const load = useCallback(
    async (force = false) => {
      const t = google.getToken(CALENDAR_SCOPE)
      if (!t) {
        setStatus('sign-in')
        return
      }
      const key = `${from}|${to}`
      const hit = cache.current.get(key)
      if (!force && hit && Date.now() - hit.at < FRESH_MS && calCache.current) {
        setCalendars(calCache.current)
        setEvents(hit.events)
        setStatus('ready')
        return
      }
      setStatus('loading')
      setError(null)
      try {
        const cals = !force && calCache.current ? calCache.current : await listCalendars(t)
        calCache.current = cals
        const lists = await Promise.all(cals.map((c) => listEvents(t, c.id, from, to).catch((e) => (e instanceof SignInNeeded || e instanceof CalendarApiOff ? Promise.reject(e) : []))))
        const all = lists.flat()
        cache.current.set(key, { at: Date.now(), events: all })
        setCalendars(cals)
        setEvents(all)
        setStatus('ready')
      } catch (e) {
        if (e instanceof SignInNeeded) setStatus('sign-in')
        else if (e instanceof CalendarApiOff) setStatus('api-off')
        else {
          setStatus('error')
          setError(e.message || 'Could not read your Google Calendar.')
        }
      }
    },
    [google, from, to],
  )

  useEffect(() => {
    load()
  }, [load, token])

  /** Must be started by a click: opens Google's sign-in to allow reading your calendars. */
  const connect = useCallback(async () => {
    try {
      await google.signIn()
    } catch (e) {
      setError(e.message)
    }
  }, [google])

  return { calendars, events, status, error, hasScope, refresh: () => load(true), connect }
}
