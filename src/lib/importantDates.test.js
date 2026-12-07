// Automatic checks for important dates (made-up names). Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  applyDatesImport,
  canUndo,
  createDate,
  dateStatus,
  datesByDay,
  datesGlance,
  groupDates,
  markDone,
  nextDates,
  nextYear,
  normalizeDate,
  parseDatesFile,
  planDatesImport,
  remindersFor,
  undoDone,
  updateDate,
} from './importantDates'
import { SCHEMA_VERSION, normalizeData } from './storage'

const TODAY = '2026-12-05'
const NOW = new Date(2026, 11, 5, 9)
const make = (fields) => createDate({ title: 'x', ...fields }, NOW)

describe('important dates', () => {
  it('a new date is cleaned up; reminder defaults to 14 days', () => {
    const d = make({ title: '  Car registration  ', date: '2027-01-10', remindDays: 'abc', category: ' Renewal ' })
    expect(d).toMatchObject({ title: 'Car registration', date: '2027-01-10', remindDays: 14, category: 'Renewal', yearly: false, done: false })
    expect(make({ date: 'nope' }).date).toBe(null)
    expect(make({ remindDays: 3 }).remindDays).toBe(3)
    expect(make({ remindDays: 0 }).remindDays).toBe(0)
    expect(updateDate(d, { remindDays: 7 }, NOW).remindDays).toBe(7)
  })

  it('saved dates are checked; older data has none', () => {
    expect(normalizeDate({ id: 'a', title: '' })).toBe(null)
    expect(normalizeDate({ id: 'a', title: 'Party', date: '2027-02-01', done: 'yes' })).toMatchObject({ done: false, remindDays: 14 })
    const data = normalizeData({ version: 7, tasks: [] })
    expect(data.version).toBe(SCHEMA_VERSION)
    expect(data.dates).toEqual([])
  })

  it('says where a date stands', () => {
    expect(dateStatus(make({}), TODAY)).toEqual({ key: 'needs-date', label: 'Needs a date' })
    expect(dateStatus(make({ date: TODAY }), TODAY).key).toBe('today')
    expect(dateStatus(make({ date: '2026-12-06' }), TODAY)).toEqual({ key: 'soon', label: 'Tomorrow' })
    expect(dateStatus(make({ date: '2026-12-19' }), TODAY)).toEqual({ key: 'soon', label: 'In 14 days' })
    expect(dateStatus(make({ date: '2026-12-20' }), TODAY)).toEqual({ key: 'later', label: 'In 15 days' })
    expect(dateStatus(make({ date: '2026-12-03' }), TODAY)).toEqual({ key: 'overdue', label: '2 days ago' })
  })

  it('Done: a one-time date is done; Undo brings it back', () => {
    const d = markDone(make({ date: '2026-12-10' }), TODAY, NOW)
    expect(d).toMatchObject({ done: true, doneOn: TODAY })
    expect(dateStatus(d, TODAY).key).toBe('done')
    expect(canUndo(d)).toBe(true)
    expect(undoDone(d, NOW)).toMatchObject({ done: false, doneOn: null })
    // A date with no day can't be marked done.
    expect(markDone(make({}), TODAY, NOW).done).toBe(false)
  })

  it('Done: a yearly date moves to next year (past today); Undo puts it back', () => {
    const b = markDone(make({ title: 'Birthday', date: '2026-12-08', yearly: true }), TODAY, NOW)
    expect(b).toMatchObject({ date: '2027-12-08', done: false, prevDate: '2026-12-08' })
    expect(undoDone(b, NOW)).toMatchObject({ date: '2026-12-08', prevDate: null })
    // Handled two years late: lands on the next one after today.
    expect(markDone(make({ date: '2024-11-01', yearly: true }), TODAY, NOW).date).toBe('2027-11-01')
    expect(nextYear('2028-02-29')).toBe('2029-02-28')
    expect(nextYear('2026-12-31')).toBe('2027-12-31')
  })

  it('groups the page: coming up by date, needs a date, done newest first', () => {
    const list = [
      make({ title: 'B', date: '2027-01-02' }),
      make({ title: 'A', date: '2026-12-01' }),
      make({ title: 'No day' }),
      { ...make({ title: 'Old', date: '2026-11-01' }), done: true, doneOn: '2026-11-01' },
      { ...make({ title: 'Older', date: '2026-10-01' }), done: true, doneOn: '2026-10-01' },
    ]
    const g = groupDates(list)
    expect(g.upcoming.map((d) => d.title)).toEqual(['A', 'B'])
    expect(g.needsDate.map((d) => d.title)).toEqual(['No day'])
    expect(g.done.map((d) => d.title)).toEqual(['Old', 'Older'])
    expect(nextDates(list, 1).map((d) => d.title)).toEqual(['A'])
  })

  it('Today shows dates inside their reminder (and past ones not yet done)', () => {
    const list = [
      make({ title: 'Soon', date: '2026-12-10', remindDays: 7 }),
      make({ title: 'Not yet', date: '2026-12-20', remindDays: 7 }),
      make({ title: 'Missed', date: '2026-12-01' }),
      make({ title: 'On the day only', date: TODAY, remindDays: 0 }),
      make({ title: 'No day' }),
    ]
    expect(remindersFor(list, TODAY).map((d) => d.title)).toEqual(['Missed', 'On the day only', 'Soon'])
    expect(datesGlance(list, TODAY)).toEqual({ reminding: 3, needsDate: 1, thisMonth: 3, overdue: 1 })
  })

  it('the Planner gets dates by day, yearly ones repeating', () => {
    const list = [make({ title: 'Trip', date: '2026-12-20' }), make({ title: 'Birthday', date: '2025-12-08', yearly: true })]
    const map = datesByDay(list, '2026-12-01', '2026-12-31')
    expect(Object.keys(map).sort()).toEqual(['2026-12-08', '2026-12-20'])
    expect(map['2026-12-08'][0].title).toBe('Birthday')
  })

  it('import: reads the file, matches by title, keeps a date the file leaves out', () => {
    expect(parseDatesFile('nope').error).toMatch(/could not be read/)
    expect(parseDatesFile('{"app":"premium-planner","kind":"bills","bills":[]}').error).toMatch(/not a Premium Planner important dates/)
    const file = JSON.stringify({
      app: 'premium-planner',
      kind: 'dates',
      dates: [
        { title: 'Ship date', category: 'Military' },
        { title: 'Forms arrive', date: '2027-01-31', category: 'Tax', remindDays: 14 },
      ],
    })
    const existing = make({ title: 'ship DATE', date: '2027-03-01' })
    const entries = parseDatesFile(file).dates
    const plan = planDatesImport([existing], entries)
    expect(plan.updates).toHaveLength(1)
    expect(plan.additions.map((e) => e.title)).toEqual(['Forms arrive'])
    const after = applyDatesImport([existing], plan, NOW)
    expect(after).toHaveLength(2)
    expect(after[0]).toMatchObject({ title: 'ship DATE', date: '2027-03-01', category: 'Military' })
  })
})
