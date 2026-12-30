// Reading your Google Calendar (read-only) for the Financial Calendar page (Step 54).
// The app can only look: it can't add, change or delete anything in your calendars.
// Events are kept in memory while the app is open. They are only saved when you copy them into the planner
// (Step 232, calendarEvents.js).

import { CALENDAR_SCOPE, call } from './googleApi'
import { addDays, fromDateKey, toDateKey } from './dates'

export { CALENDAR_SCOPE }
const API = 'https://www.googleapis.com/calendar/v3'

/** Thrown when the Google Calendar API is switched off in the app's Google Cloud project. */
export class CalendarApiOff extends Error {}

async function getJson(token, url) {
  try {
    return await (await call(token, url)).json()
  } catch (e) {
    if (e.apiOff) throw new CalendarApiOff(e.message)
    throw e
  }
}

/** Your calendars: [{ id, name, color, primary }], your own calendar first. */
export async function listCalendars(token) {
  const out = []
  let page = ''
  for (let i = 0; i < 5; i++) {
    const r = await getJson(token, `${API}/users/me/calendarList?minAccessRole=reader&maxResults=250${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`)
    out.push(...(r.items ?? []))
    if (!r.nextPageToken) break
    page = r.nextPageToken
  }
  return normalizeCalendars(out)
}

export function normalizeCalendars(items) {
  return items
    .filter((c) => c && typeof c.id === 'string' && !c.deleted && !c.hidden)
    .map((c) => ({
      id: c.id,
      name: String(c.summaryOverride || c.summary || 'Calendar'),
      color: /^#[0-9a-f]{6}$/i.test(c.backgroundColor ?? '') ? c.backgroundColor : '#4f6d9a',
      primary: Boolean(c.primary),
      mine: !c.accessRole || c.accessRole === 'owner' || c.accessRole === 'writer', // not one you only follow, like holidays
    }))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name))
}

/** One calendar's events between two days (both included), repeating events expanded. */
export async function listEvents(token, calendarId, from, to) {
  const out = []
  const timeMin = fromDateKey(from).toISOString()
  const timeMax = fromDateKey(addDays(to, 1)).toISOString()
  let page = ''
  for (let i = 0; i < 5; i++) {
    const q = `timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime&maxResults=2500${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`
    const r = await getJson(token, `${API}/calendars/${encodeURIComponent(calendarId)}/events?${q}`)
    out.push(...(r.items ?? []))
    if (!r.nextPageToken) break
    page = r.nextPageToken
  }
  return out.map((e) => normalizeEvent(e, calendarId)).filter(Boolean)
}

/** Everything in one calendar as Google keeps it: a repeating event once, with its rule (for copying, Step 232). */
export async function listWholeCalendar(token, calendarId) {
  const fields = 'nextPageToken,items(id,status,eventType,summary,description,location,start,end,recurrence,recurringEventId,originalStartTime)'
  const out = []
  let page = ''
  for (let i = 0; i < 40; i++) {
    const r = await getJson(token, `${API}/calendars/${encodeURIComponent(calendarId)}/events?singleEvents=false&maxResults=2500&fields=${encodeURIComponent(fields)}${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`)
    out.push(...(r.items ?? []))
    if (!r.nextPageToken) return out
    page = r.nextPageToken
  }
  throw new Error('This calendar has too many events to copy.')
}

/** "10am", "10:30am", "2pm". */
export function timeLabel(date) {
  const h = date.getHours()
  const m = date.getMinutes()
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`
}

/** A Google event as { id, calendarId, title, allDay, time, start, end (day keys, both included), startsAt, until ("15:30", when it ends the same day) }, or null. */
export function normalizeEvent(e, calendarId) {
  if (!e || e.status === 'cancelled' || !e.start) return null
  const title = String(e.summary ?? '').trim() || '(No title)'
  if (e.start.date) {
    const start = e.start.date
    const end = e.end?.date && e.end.date > start ? addDays(e.end.date, -1) : start // Google's end day is the day after
    return { id: e.id, calendarId, title, allDay: true, time: null, start, end, startsAt: `${start}T00:00` }
  }
  if (!e.start.dateTime) return null
  const s = new Date(e.start.dateTime)
  if (Number.isNaN(s.getTime())) return null
  const en = e.end?.dateTime ? new Date(e.end.dateTime) : s
  // An event ending exactly at midnight doesn't reach into the next day.
  const endKey = en > s ? toDateKey(new Date(en.getTime() - 1)) : toDateKey(s)
  const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return { id: e.id, calendarId, title, allDay: false, time: timeLabel(s), start: toDateKey(s), end: endKey, startsAt: `${toDateKey(s)}T${clock(s)}`, until: en > s && toDateKey(en) === toDateKey(s) ? clock(en) : null }
}

/** Events by day between two days: { 'YYYY-MM-DD': [event…] }, all-day ones first, then by time. */
export function eventsByDay(events, from, to) {
  const map = {}
  for (const e of events) {
    let key = e.start < from ? from : e.start
    for (let guard = 0; key <= e.end && key <= to && guard < 62; guard++, key = addDays(key, 1)) (map[key] ??= []).push(e)
  }
  for (const list of Object.values(map))
    list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAt.localeCompare(b.startsAt) || a.title.localeCompare(b.title))
  return map
}
