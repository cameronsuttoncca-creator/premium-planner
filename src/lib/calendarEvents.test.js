// Your own calendar events and copying them from Google Calendar (Step 232). Made-up events only.

import { describe, expect, it } from 'vitest'
import {
  alreadyHere, choiceFor, copiedAlready, copyFromGoogle, createEvent, emptyCalendar, endBefore, eventItems, nextStart, normalizeCalendar,
  readGoogleCalendar, readGoogleRepeat, repeatChoices, repeatText, skipDay, startsBetween, updateEvent,
} from './calendarEvents'
import { mergeData } from './syncMerge'
import { emptyData, normalizeData } from './storage'

const event = (f) => createEvent({ title: 'Test', date: '2026-12-10', ...f })
const google = (rule, date) => readGoogleRepeat([`RRULE:${rule}`], date)
const days = (rule, date, from, to) => startsBetween({ date, ...google(rule, date) }, from, to)

describe('Google’s repeats', () => {
  it('the second Thursday, not the 14th', () => {
    expect(days('FREQ=MONTHLY;BYDAY=2TH', '2025-06-12', '2027-01-01', '2027-03-31')).toEqual(['2027-01-14', '2027-02-11', '2027-03-11'])
    expect(days('FREQ=MONTHLY;BYDAY=TH;BYSETPOS=2', '2025-06-12', '2027-01-01', '2027-02-28')).toEqual(['2027-01-14', '2027-02-11'])
    expect(days('FREQ=MONTHLY;BYDAY=-1FR', '2026-01-30', '2026-02-01', '2026-03-31')).toEqual(['2026-02-27', '2026-03-27'])
  })
  it('the 29th, or the last day of a shorter month', () => {
    expect(days('FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1', '2026-12-29', '2027-01-01', '2027-03-31')).toEqual(['2027-01-29', '2027-02-28', '2027-03-29'])
    expect(days('FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1', '2027-02-28', '2027-03-01', '2027-04-30')).toEqual(['2027-03-30', '2027-04-30'])
  })
  it('a plain 31st leaves out months without one', () => {
    expect(days('FREQ=MONTHLY', '2026-12-31', '2027-01-01', '2027-03-31')).toEqual(['2027-01-31', '2027-03-31'])
    expect(days('FREQ=MONTHLY;BYMONTHDAY=-1', '2026-12-31', '2027-01-01', '2027-02-28')).toEqual(['2027-01-31', '2027-02-28'])
    expect(days('FREQ=YEARLY', '2024-02-29', '2025-01-01', '2028-12-31')).toEqual(['2028-02-29'])
  })
  it('weeks: several days, every other week, a last day and a number of times', () => {
    expect(days('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE', '2026-12-07', '2026-12-07', '2026-12-31')).toEqual(['2026-12-07', '2026-12-09', '2026-12-21', '2026-12-23'])
    expect(days('FREQ=WEEKLY;UNTIL=20261215', '2026-12-08', '2026-12-01', '2027-02-01')).toEqual(['2026-12-08', '2026-12-15'])
    expect(days('FREQ=WEEKLY;COUNT=3', '2026-12-08', '2026-12-01', '2027-02-01')).toEqual(['2026-12-08', '2026-12-15', '2026-12-22'])
  })
  it('says no to what it can’t follow, instead of guessing', () => {
    for (const r of ['FREQ=HOURLY', 'FREQ=MONTHLY;BYDAY=MO', 'FREQ=MONTHLY;BYMONTHDAY=1,15', 'FREQ=YEARLY;BYYEARDAY=100', 'FREQ=MONTHLY;BYMONTH=1,2', 'FREQ=DAILY;BYDAY=MO', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=SU'])
      expect(google(r, '2026-12-07'), r).toBeNull()
    expect(readGoogleRepeat(['RDATE:20261207'], '2026-12-07')).toBeNull()
  })
  it('in words', () => {
    const text = (r, d) => repeatText(google(r, d).repeat, d)
    expect(text('FREQ=MONTHLY;BYDAY=2TH', '2025-06-12')).toBe('Every month on the second Thursday')
    expect(text('FREQ=MONTHLY', '2025-11-02')).toBe('Every month on the 2nd')
    expect(text('FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1', '2026-12-29')).toBe('Every month on the 29th or the last day')
    expect(text('FREQ=WEEKLY;BYDAY=WE', '2026-05-20')).toBe('Every week on Wednesday')
    expect(text('FREQ=YEARLY;INTERVAL=2', '2025-04-24')).toBe('Every 2 years on April 24')
  })
})

describe('the form’s repeats', () => {
  it('finds a saved repeat among its choices, and keeps one it can’t build', () => {
    for (const date of ['2026-12-10', '2027-01-31'])
      for (const c of repeatChoices(date)) expect(choiceFor(c.repeat, date), c.label).toBe(c.id)
    expect(choiceFor({ unit: 'week', interval: 2, weekdays: [4] }, '2026-12-10')).toBe('week')
    expect(choiceFor({ unit: 'week', interval: 1, weekdays: [1, 4] }, '2026-12-10')).toBe('keep')
    expect(choiceFor({ unit: 'month', interval: 1, exact: true }, '2026-12-31')).toBe('keep')
  })
  it('deletes one day, or from a day on', () => {
    const weekly = event({ repeat: { unit: 'week', interval: 1 } })
    expect(startsBetween(skipDay(weekly, '2026-12-17'), '2026-12-01', '2026-12-31')).toEqual(['2026-12-10', '2026-12-24', '2026-12-31'])
    expect(startsBetween(endBefore(weekly, '2026-12-24'), '2026-12-01', '2027-12-31')).toEqual(['2026-12-10', '2026-12-17'])
    expect(updateEvent(weekly, { repeat: null })).toMatchObject({ until: null, skip: [] })
  })
  it('finds the next day, and none when it is over', () => {
    expect(nextStart(event({ repeat: { unit: 'year', interval: 1 } }), '2027-01-01')).toBe('2027-12-10')
    expect(nextStart(event({ repeat: { unit: 'week', interval: 1 }, until: '2026-12-20' }), '2027-01-01')).toBeNull()
    expect(nextStart(event({}), '2027-01-01')).toBeNull()
  })
})

const raw = (id, f) => ({ id, status: 'confirmed', summary: `Test ${id}`, start: { date: '2026-01-05' }, end: { date: '2026-01-06' }, ...f })
const TODAY = '2026-12-25'

describe('copying a Google calendar', () => {
  const items = [
    raw('rent', { recurrence: ['RRULE:FREQ=MONTHLY'], description: 'Unit <b>4</b><br>Pay &amp; file', location: 'Main St' }),
    raw('ended', { recurrence: ['RRULE:FREQ=MONTHLY;UNTIL=20260801'] }),
    raw('old', {}),
    raw('party', { start: { date: '2027-01-02' }, end: { date: '2027-01-04' } }),
    raw('odd', { recurrence: ['RRULE:FREQ=MONTHLY;BYMONTHDAY=1,15'] }),
    raw('oddEnded', { recurrence: ['RRULE:FREQ=MONTHLY;BYMONTHDAY=1,15;UNTIL=20260301'] }),
    { id: 'rent_1', status: 'cancelled', recurringEventId: 'rent', originalStartTime: { date: '2027-01-05' } },
    raw('rent_2', { summary: 'Test rent moved', recurringEventId: 'rent', originalStartTime: { date: '2027-02-05' }, start: { date: '2027-02-08' }, end: { date: '2027-02-09' } }),
    raw('rent_0', { recurringEventId: 'rent', originalStartTime: { date: '2026-03-05' }, start: { date: '2026-03-07' }, end: { date: '2026-03-08' } }),
    raw('call', { start: { dateTime: new Date(2027, 0, 9, 14, 30).toISOString() }, end: { dateTime: new Date(2027, 0, 9, 15).toISOString() } }),
  ]
  const found = readGoogleCalendar(items, 'cal1', TODAY)
  const entry = (id) => found.find((x) => x.event.id === `g-${id}`)
  it('takes what still has a day to come, once each', () => {
    expect(found.map((x) => x.event.id).sort()).toEqual(['g-call', 'g-odd', 'g-party', 'g-rent'])
    expect(entry('odd').broken).toBe(true)
    expect(entry('party').event).toMatchObject({ date: '2027-01-02', endDate: '2027-01-03', time: null })
    expect(entry('call').event).toMatchObject({ date: '2027-01-09', endDate: null, time: '14:30', endTime: '15:00' })
    expect(entry('rent').event.notes).toBe('Where: Main St\nUnit 4\nPay & file')
  })
  it('follows days that were deleted or moved in Google', () => {
    const { event: rent, changes, next } = entry('rent')
    expect(next).toBe('2027-03-05')
    expect(changes.map((c) => [c.title, c.date, c.repeat])).toEqual([['Test rent moved', '2027-02-08', null]])
    expect(startsBetween(rent, '2026-03-01', '2027-03-31')).toHaveLength(11)
  })
  it('makes a category per calendar used, stops reading Google, and never copies twice', () => {
    const cals = [{ id: 'cal1', name: 'Test bills', color: '#ff8800' }, { id: 'cal2', name: 'Empty', color: '#000000' }]
    const once = copyFromGoogle(emptyCalendar(), cals, found.filter((x) => !x.broken))
    expect(once.categories).toEqual([{ id: 'cal1', name: 'Test bills', color: '#ff8800' }])
    expect(once.events).toHaveLength(4)
    expect(once.googleOff).toBe(true)
    const mine = { ...once, events: once.events.map((e) => (e.id === 'g-rent' ? { ...e, title: 'My name' } : e)) }
    expect(copyFromGoogle(mine, cals, found.filter((x) => !x.broken)).events).toEqual(mine.events)
    expect(normalizeCalendar(JSON.parse(JSON.stringify(once)))).toEqual(once)
    const has = copiedAlready(once)
    expect([has('rent_20270305'), has('call'), has('other_20270305')]).toEqual([true, true, false])
  })
  it('knows what the planner already has', () => {
    const have = { bills: [{ name: 'Test Phone' }, { name: 'Acme Storage' }], paychecks: { months: { '2026-12': { checks: [{}] } } }, dates: [{ title: 'Tax day', done: false }] }
    const at = (title) => alreadyHere({ title }, have)
    expect(at('Test Phone (Mom)')).toBe('Bills: Test Phone')
    expect(at('Acme Storage - Rent')).toBe('Bills: Acme Storage')
    expect(at('Acme Paycheck - DD')).toBe('Paychecks')
    expect(at('Test Phone Statement Closes')).toBeNull()
    expect(at('Payment Due Date')).toBeNull()
    expect(at('Dentist')).toBeNull()
  })
})

describe('on the Calendar and in the saved data', () => {
  const calendar = {
    ...emptyCalendar(),
    categories: [{ id: 'a', name: 'Test bills', color: '#112233' }, { id: 'b', name: 'Fun', color: '#445566' }],
    events: [event({ title: 'Test Card', category: 'a', repeat: { unit: 'month', interval: 1 } }), event({ title: 'Camp', category: 'b', date: '2026-12-09', endDate: '2026-12-11' }), event({ title: 'Lunch', category: 'b', time: '12:30' })],
  }
  it('shows each day, all-day first, with money told apart', () => {
    const map = eventItems(calendar, '2026-12-10', '2027-01-31')
    expect(map['2026-12-10'].map((x) => [x.title, x.time, x.money])).toEqual([['Camp', null, false], ['Test Card', null, true], ['Lunch', '12:30pm', false]])
    expect(Object.keys(map).sort()).toEqual(['2026-12-10', '2026-12-11', '2027-01-10'])
    expect(eventItems(calendar, '2026-12-10', '2026-12-31', new Set(['b']))['2026-12-10']).toHaveLength(1)
    expect(eventItems(null, '2026-12-10', '2026-12-31')).toEqual({})
  })
  it('is only saved once used, and drops what can’t be read', () => {
    expect('calendar' in normalizeData(emptyData())).toBe(false)
    const saved = normalizeData({ ...emptyData(), calendar: { ...calendar, events: [...calendar.events, { id: 'x' }, { id: 'y', title: 'Lost', date: '2026-12-01', category: 'gone' }] } }).calendar
    expect(saved.events).toHaveLength(4)
    expect(saved.events.at(-1).category).toBeNull()
  })
  it('two devices that both copied end up with one copy; each one’s changes are kept', () => {
    const base = emptyData()
    const here = { ...base, calendar }
    const there = { ...base, calendar: { ...calendar, events: calendar.events.map((e, i) => (i === 2 ? updateEvent(e, { title: 'Late lunch' }, new Date(Date.now() + 5000)) : e)) } }
    const { data } = mergeData(base, here, there)
    expect(data.calendar.events.map((e) => e.title)).toEqual(['Test Card', 'Camp', 'Late lunch'])
    expect(data.calendar.categories).toHaveLength(2)
  })
})
