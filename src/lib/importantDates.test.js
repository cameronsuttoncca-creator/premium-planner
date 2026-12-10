// Automatic checks for important dates (made-up names). Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  agendaGroups,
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
  reminderWindow,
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

describe('an optional end date (data version 15)', () => {
  it('keeps an end date only when there is a start date and it comes after it', () => {
    expect(make({ date: '2027-03-08', endDate: '2027-03-10' }).endDate).toBe('2027-03-10')
    expect(make({ date: '2027-03-08', endDate: '2027-03-08' }).endDate).toBeNull()
    expect(make({ date: '2027-03-08', endDate: '2027-03-01' }).endDate).toBeNull()
    expect(make({ endDate: '2027-03-10' }).endDate).toBeNull()
    expect(make({ date: '2027-03-08', endDate: 'soon' }).endDate).toBeNull()
    // Clearing the start date clears the end date too.
    expect(updateDate(make({ date: '2027-03-08', endDate: '2027-03-10' }), { date: null }, NOW).endDate).toBeNull()
    // Older saved dates simply have none.
    expect(normalizeDate({ id: 'a', title: 'Old', date: '2027-01-01' })).toMatchObject({ endDate: null, prevEndDate: null })
  })

  it('is "on now" from its first day to its last, and only past after that', () => {
    const trip = (date, endDate) => dateStatus(make({ date, endDate }), TODAY)
    expect(trip('2026-12-10', '2026-12-14')).toEqual({ key: 'soon', label: 'In 5 days' })
    expect(trip('2026-12-05', '2026-12-09')).toEqual({ key: 'today', label: 'Starts today' })
    expect(trip('2026-12-01', '2026-12-09')).toEqual({ key: 'today', label: 'On now · ends in 4 days' })
    expect(trip('2026-12-01', '2026-12-06')).toEqual({ key: 'today', label: 'Ends tomorrow' })
    expect(trip('2026-12-01', '2026-12-05')).toEqual({ key: 'today', label: 'Ends today' })
    expect(trip('2026-11-20', '2026-12-03')).toEqual({ key: 'overdue', label: '2 days ago' })
    const glance = datesGlance([make({ date: '2026-12-01', endDate: '2026-12-09' }), make({ date: '2026-11-20', endDate: '2026-12-03' })], TODAY)
    expect(glance.overdue).toBe(1)
  })

  it('shows on every day from first to last on the Planner, and a yearly one keeps its length', () => {
    const conf = make({ title: 'Conference', date: '2026-12-30', endDate: '2027-01-02', yearly: true })
    expect(Object.keys(datesByDay([conf], '2026-12-28', '2027-01-05'))).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(Object.keys(datesByDay([conf], '2027-01-01', '2027-01-01'))).toEqual(['2027-01-01'])
    const moved = markDone(conf, '2027-01-03', NOW)
    expect(moved).toMatchObject({ date: '2027-12-30', endDate: '2028-01-02', prevDate: '2026-12-30', prevEndDate: '2027-01-02' })
    expect(undoDone(moved, NOW)).toMatchObject({ date: '2026-12-30', endDate: '2027-01-02', prevDate: null, prevEndDate: null })
  })

  it('reads an end date from an import file, and keeps yours when the file has no date', () => {
    const { dates } = parseDatesFile(JSON.stringify({ app: 'premium-planner', kind: 'dates', dates: [{ title: 'Conference', date: '2027-03-08', endDate: '2027-03-10' }, { title: 'Trip' }] }))
    expect(dates.map((d) => d.endDate)).toEqual(['2027-03-10', null])
    const mine = make({ title: 'Trip', date: '2027-05-01', endDate: '2027-05-07' })
    const after = applyDatesImport([mine], planDatesImport([mine], dates), NOW)
    expect(after[0]).toMatchObject({ date: '2027-05-01', endDate: '2027-05-07' })
  })
})

describe('the agenda by month (Step 74)', () => {
  const TODAY = '2026-12-10'
  const d = (title, date, extra = {}) => ({ ...make({ title, date, ...extra }), id: title })

  it('past open dates come first, then a heading per month; one that is on now sits under this month', () => {
    const dates = [
      d('Late', '2026-12-01'),
      d('Trip', '2026-12-08', { endDate: '2026-12-12' }),
      d('Party', '2026-12-18'),
      d('Taxes', '2027-01-15'),
      d('Later still', '2027-03-02'),
      d('Done one', '2026-12-20', { done: true }),
      d('No day', null),
    ]
    dates[5].done = true
    const groups = agendaGroups(dates, TODAY)
    expect(groups.map((g) => [g.label, g.items.map((i) => i.title)])).toEqual([
      ['Past, still open', ['Late']],
      ['Dec 2026', ['Trip', 'Party']],
      ['Jan 2027', ['Taxes']],
      ['Mar 2027', ['Later still']],
    ])
    expect(agendaGroups([], TODAY)).toEqual([])
  })

  it('the reminder bar starts N days before and fills up to the day', () => {
    expect(reminderWindow(d('A', '2026-12-18', { remindDays: 14 }), TODAY)).toEqual({ start: '2026-12-04', started: true, progress: 6 / 14 })
    expect(reminderWindow(d('B', '2027-01-15', { remindDays: 14 }), TODAY)).toEqual({ start: '2027-01-01', started: false, progress: 0 })
    expect(reminderWindow(d('C', '2026-12-10', { remindDays: 0 }), TODAY)).toEqual({ start: '2026-12-10', started: true, progress: 1 })
    expect(reminderWindow(d('D', '2026-12-01'), TODAY).progress).toBe(1)
  })
})
