// Automatic checks for reading Google Calendar events (Step 54). Made-up events only.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { CalendarApiOff, eventsByDay, listEvents, normalizeCalendars, normalizeEvent, timeLabel } from './googleCalendar'
import { SignInNeeded } from './googleApi'

const local = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).toISOString()

describe('Google events become calendar days', () => {
  it('a timed event: its day and a short time', () => {
    const e = normalizeEvent({ id: 'a', summary: 'Team stand-up', start: { dateTime: local(2026, 12, 8, 10) }, end: { dateTime: local(2026, 12, 8, 10, 30) } }, 'work')
    expect(e).toMatchObject({ title: 'Team stand-up', allDay: false, time: '10am', start: '2026-12-08', end: '2026-12-08', calendarId: 'work' })
    expect(timeLabel(new Date(2026, 0, 1, 14, 5))).toBe('2:05pm')
    expect(timeLabel(new Date(2026, 0, 1, 0, 0))).toBe('12am')
  })
  it('an all-day event: Google gives the day after as its end', () => {
    expect(normalizeEvent({ id: 'b', summary: 'Ski trip', start: { date: '2026-12-18' }, end: { date: '2026-12-21' } }, 'me')).toMatchObject({ allDay: true, start: '2026-12-18', end: '2026-12-20' })
    expect(normalizeEvent({ id: 'c', summary: 'Holiday', start: { date: '2026-12-25' }, end: { date: '2026-12-26' } }, 'me')).toMatchObject({ start: '2026-12-25', end: '2026-12-25' })
  })
  it('cancelled events are left out; a missing title says so; ending at midnight stays on one day', () => {
    expect(normalizeEvent({ id: 'd', status: 'cancelled', start: { date: '2026-12-01' } }, 'me')).toBeNull()
    expect(normalizeEvent({ id: 'e', start: { date: '2026-12-01' }, end: { date: '2026-12-02' } }, 'me').title).toBe('(No title)')
    const late = normalizeEvent({ id: 'f', summary: 'Party', start: { dateTime: local(2026, 12, 31, 20) }, end: { dateTime: local(2027, 1, 1, 0) } }, 'me')
    expect(late.end).toBe('2026-12-31')
  })
  it('groups by day, all-day first then by time; long events show on each day in range', () => {
    const ev = [
      normalizeEvent({ id: '1', summary: 'Dinner', start: { dateTime: local(2026, 12, 10, 19) }, end: { dateTime: local(2026, 12, 10, 21) } }, 'me'),
      normalizeEvent({ id: '2', summary: 'Stand-up', start: { dateTime: local(2026, 12, 10, 10) }, end: { dateTime: local(2026, 12, 10, 10, 15) } }, 'work'),
      normalizeEvent({ id: '3', summary: 'Trip', start: { date: '2026-11-29' }, end: { date: '2026-12-12' } }, 'me'),
    ]
    const map = eventsByDay(ev, '2026-12-01', '2026-12-31')
    expect(map['2026-12-10'].map((e) => e.title)).toEqual(['Trip', 'Stand-up', 'Dinner'])
    expect(map['2026-11-30']).toBeUndefined()
    expect(map['2026-12-01'].map((e) => e.title)).toEqual(['Trip'])
    expect(map['2026-12-12']).toBeUndefined()
  })
  it('your own calendar first, then by name; hidden ones left out', () => {
    const list = normalizeCalendars([
      { id: 'h', summary: 'Holidays', backgroundColor: '#16a765' },
      { id: 'me@x', summary: 'me@x', primary: true, backgroundColor: 'bad' },
      { id: 'w', summary: 'Work', summaryOverride: 'Job', backgroundColor: '#9a9cff' },
      { id: 'gone', summary: 'Old', hidden: true },
    ])
    expect(list.map((c) => c.name)).toEqual(['me@x', 'Holidays', 'Job'])
    expect(list[0].color).toBe('#4f6d9a')
  })
})

describe('asking Google', () => {
  afterEach(() => vi.unstubAllGlobals())
  const respond = (status, body) => vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })))
  it('reads a month of events from one calendar', async () => {
    respond(200, { items: [{ id: 'x', summary: 'Dentist', start: { date: '2026-12-07' }, end: { date: '2026-12-08' } }] })
    const list = await listEvents('t', 'me@x', '2026-12-01', '2026-12-31')
    expect(list).toHaveLength(1)
    const url = fetch.mock.calls[0][0]
    expect(url).toContain('/calendars/me%40x/events?')
    expect(url).toContain('singleEvents=true')
  })
  it('says clearly when the Calendar API is switched off, or the permission is missing', async () => {
    respond(403, '{"error":{"errors":[{"reason":"accessNotConfigured"}]}}')
    await expect(listEvents('t', 'me', '2026-12-01', '2026-12-31')).rejects.toBeInstanceOf(CalendarApiOff)
    respond(403, '{"error":{"status":"PERMISSION_DENIED","details":[{"reason":"ACCESS_TOKEN_SCOPE_INSUFFICIENT"}]}}')
    await expect(listEvents('t', 'me', '2026-12-01', '2026-12-31')).rejects.toBeInstanceOf(SignInNeeded)
  })
})
