// Your Google calendars and their events for the Financial Calendar (Step 54).
// Read-only. Kept in memory while the app is open (never saved or synced), so coming back to the page is
// instant (Step 54.2). This month is read in the background when the app opens; the months either side
// are read after a month shows. Anything older than 10 minutes shows at once and updates quietly.

import { useCallback, useEffect, useRef, useState } from 'react'
import { addMonths } from '../lib/budget'
import { addDays } from '../lib/dates'
import { CALENDAR_SCOPE, CalendarApiOff, listCalendars, listEvents } from '../lib/googleCalendar'
import { SignInNeeded } from '../lib/googleApi'
import { copiedAlready } from '../lib/calendarEvents'
import { isMoneyCalendar, isMoneyEvent } from '../lib/moneyNames'
import { hiddenCalendars } from './useHiddenCalendars'

const FRESH_MS = 10 * 60 * 1000

/** Stands in for the Google sign-in once your events are kept in the planner: nothing is read or asked for (Step 232). */
export const NO_GOOGLE = { auth: { scopes: [] }, getToken: () => null, isWaiting: () => false, signIn: async () => {} }

// Memory only: gone when the app is closed or reloaded.
const memory = { calendars: null, months: new Map(), pending: new Map() } // month "YYYY-MM" → { at, events }

const isFresh = (hit) => hit && Date.now() - hit.at < FRESH_MS

/** The days a month's grid can show: from 6 days before the 1st to 6 days after the last day. */
export function monthSpan(month) {
  return { from: addDays(`${month}-01`, -6), to: addDays(`${addMonths(month, 1)}-01`, 5) }
}

function forget() {
  memory.calendars = null
  memory.months.clear()
  memory.pending.clear()
}

/** Reads one month (and the calendar list if needed); two calls for the same month share one read. */
function readMonth(token, month, force = false) {
  if (!force && memory.pending.has(month)) return memory.pending.get(month)
  const read = (async () => {
    if (force || !memory.calendars) memory.calendars = await listCalendars(token)
    const cals = memory.calendars
    const { from, to } = monthSpan(month)
    const lists = await Promise.all(
      cals.map((c) => listEvents(token, c.id, from, to).catch((e) => (e instanceof SignInNeeded || e instanceof CalendarApiOff ? Promise.reject(e) : []))),
    )
    const hit = { at: Date.now(), events: lists.flat() }
    memory.months.set(month, hit)
    return hit
  })()
  memory.pending.set(month, read)
  read.then(
    () => memory.pending.get(month) === read && memory.pending.delete(month),
    () => memory.pending.get(month) === read && memory.pending.delete(month),
  )
  return read
}

/** Quietly reads a month that isn't already in memory (errors are left for the page to show). */
function readQuietly(token, month) {
  if (isFresh(memory.months.get(month)) || memory.pending.has(month)) return Promise.resolve()
  return readMonth(token, month).catch(() => {})
}

/** Called when the app opens and whenever the sign-in changes: reads this month in the background. */
export function warmUpCalendar(google, month) {
  if (!google.auth.scopes.includes(CALENDAR_SCOPE)) return forget() // signed out: drop what was read
  const t = google.getToken(CALENDAR_SCOPE)
  if (t) readQuietly(t, month)
}

/** Can Google Calendar be read here? 'ready', 'off' (your events are kept in the planner), or 'no' (not connected). */
export const calendarReach = (google, calendar) => (calendar?.googleOff ? 'off' : google.auth.scopes.includes(CALENDAR_SCOPE) ? 'ready' : 'no')

/**
 * For JARVIS (Step 277): what's only in Google Calendar between two days, written like the planner's own events.
 * Calendars you've unticked, and events you copied, are left out. { events, why }: why it couldn't be read.
 */
export async function googleBetween(google, calendar, from, to) {
  const reach = calendarReach(google, calendar)
  if (reach === 'off') return { events: [] } // everything is in the planner already
  const token = reach === 'ready' ? google.getToken(CALENDAR_SCOPE) : null
  if (!token) return { events: [], why: 'Google Calendar could not be read: they have to sign in to it again, on the Calendar page.' }
  const months = []
  for (let m = from.slice(0, 7); m <= to.slice(0, 7) && months.length < 4; m = addMonths(m, 1)) months.push(m)
  try {
    await Promise.all(months.filter((m) => !isFresh(memory.months.get(m))).map((m) => readMonth(token, m)))
  } catch {
    return { events: [], why: 'Google Calendar could not be read just now.' }
  }
  const hidden = hiddenCalendars()
  const isCopied = copiedAlready(calendar)
  const names = new Map((memory.calendars ?? []).map((c) => [c.id, c.name]))
  const events = eventsOf(months).filter((e) => e.start <= to && e.end >= from && !hidden.has(e.calendarId) && !isCopied(e.id))
  return {
    events: events.map((e) => ({ id: `google-${e.calendarId}-${e.id}`, google: true, title: e.title, category: null, date: e.start, endDate: e.end > e.start ? e.end : null, time: e.allDay ? null : e.startsAt.slice(11), endTime: e.until ?? null, repeat: null, money: isMoneyEvent(e.title) || isMoneyCalendar(names.get(e.calendarId)) })),
  }
}

const NO_MONTHS = []
/** The events of several months in memory, each once (their grids overlap). */
const eventsOf = (months) => [...new Map(months.flatMap((m) => memory.months.get(m)?.events ?? []).map((e) => [`${e.calendarId} ${e.id}`, e])).values()]

/** `also`: other months to give events for, as far as they've been read. status: 'sign-in' (needs a click), 'loading', 'ready', 'api-off' or 'error'. */
export function useGoogleCalendar(google, month, also = NO_MONTHS) {
  const token = google.getToken(CALENDAR_SCOPE)
  const hasScope = google.auth.scopes.includes(CALENDAR_SCOPE)
  const [status, setStatus] = useState(() => (!token ? (google.isWaiting() ? 'loading' : 'sign-in') : memory.months.has(month) ? 'ready' : 'loading'))
  const [error, setError] = useState(null)
  const [, redraw] = useState(0)
  const shown = useRef(month)
  shown.current = month

  const load = useCallback(
    async (force = false) => {
      const t = google.getToken(CALENDAR_SCOPE)
      if (!t) {
        setStatus(google.isWaiting() ? 'loading' : 'sign-in')
        return
      }
      const hit = memory.months.get(month)
      const neighbours = () => {
        const reads = [readQuietly(t, addMonths(month, -1)), readQuietly(t, addMonths(month, 1))]
        if (also.length) Promise.all(reads).then(() => redraw((n) => n + 1))
      }
      if (!force && isFresh(hit)) {
        setStatus('ready')
        neighbours()
        return
      }
      // With older events in memory, keep showing them while the update is read.
      setStatus(hit && !force ? 'ready' : 'loading')
      setError(null)
      try {
        await readMonth(t, month, force)
        if (shown.current !== month) return // moved to another month meanwhile
        setStatus('ready')
        redraw((n) => n + 1)
        neighbours()
      } catch (e) {
        if (shown.current !== month) return
        if (e instanceof SignInNeeded) setStatus('sign-in')
        else if (e instanceof CalendarApiOff) setStatus('api-off')
        else {
          setStatus('error')
          setError(e.message || 'Could not read your Google Calendar.')
        }
      }
    },
    // `also` only matters as none or some.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [google, month],
  )

  useEffect(() => {
    load()
  }, [load, token])

  /** Must be started by a click: opens Google's sign-in to allow reading your calendars. */
  const connect = useCallback(async () => {
    try {
      await google.signIn([], 'calendar')
    } catch (e) {
      setError(e.message)
    }
  }, [google])

  const usable = status === 'ready' || status === 'loading'
  return {
    calendars: usable ? memory.calendars : null,
    events: usable ? eventsOf([month, ...also]) : [],
    status,
    error,
    hasScope,
    refresh: () => load(true),
    connect,
  }
}
