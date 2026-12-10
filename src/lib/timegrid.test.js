// Automatic checks for the Planner's Hours view. Run with: npm test

import { describe, expect, it } from 'vitest'
import { blockSpan, hourLabel, layoutDay, rescheduleTask, ribbonSpan, snap, toClock, toMinutes, todayList, yourDay } from './timegrid'
import { getTodayGroups } from './tasks'
import { createTask } from './tasks'

const task = (o) => ({ ...createTask({ title: o.title ?? o.id ?? 'Task', ...o }), ...o })

describe('time helpers', () => {
  it('converts, snaps and labels', () => {
    expect(toMinutes('07:30')).toBe(450)
    expect(toClock(450)).toBe('07:30')
    expect(toClock(2000)).toBe('23:59')
    expect(snap(452)).toBe(450)
    expect(snap(458)).toBe(465)
    expect(hourLabel(0)).toBe('12 AM')
    expect(hourLabel(12)).toBe('12 PM')
    expect(hourLabel(18)).toBe('6 PM')
  })
  it('blocks: no duration is drawn as 30 minutes; never past midnight', () => {
    expect(blockSpan(task({ time: '07:00', duration: 45 }))).toEqual({ start: 420, end: 465, noDuration: false })
    expect(blockSpan(task({ time: '07:00' }))).toEqual({ start: 420, end: 450, noDuration: true })
    expect(blockSpan(task({ time: '23:30', duration: 120 })).end).toBe(1440)
  })
})

describe('side-by-side layout', () => {
  it('blocks that do not overlap use the full width', () => {
    const l = layoutDay([
      { id: 'a', start: 60, end: 120 },
      { id: 'b', start: 120, end: 180 },
    ])
    expect(l).toEqual({ a: { col: 0, cols: 1 }, b: { col: 0, cols: 1 } })
  })
  it('overlapping blocks share the width; a free column is reused', () => {
    const l = layoutDay([
      { id: 'a', start: 60, end: 180 },
      { id: 'b', start: 90, end: 120 },
      { id: 'c', start: 130, end: 150 },
      { id: 'd', start: 100, end: 140 },
      { id: 'e', start: 300, end: 330 },
    ])
    expect(l.a).toEqual({ col: 0, cols: 3 })
    expect(l.b).toEqual({ col: 1, cols: 3 })
    expect(l.d).toEqual({ col: 2, cols: 3 })
    expect(l.c).toEqual({ col: 1, cols: 3 }) // b ended, so c takes its column
    expect(l.e).toEqual({ col: 0, cols: 1 })
  })
})

describe('moving and resizing', () => {
  const base = [task({ id: 'a', dueDate: '2026-12-03', time: '07:00', duration: 45 })]
  it('moves to another day and time, keeping the duration', () => {
    const [t] = rescheduleTask(base, 'a', '2026-12-04', { time: '09:15' })
    expect(t).toMatchObject({ dueDate: '2026-12-04', time: '09:15', duration: 45 })
  })
  it('changes the duration only', () => {
    const [t] = rescheduleTask(base, 'a', '2026-12-03', { duration: 90 })
    expect(t).toMatchObject({ dueDate: '2026-12-03', time: '07:00', duration: 90 })
  })
  it('dropping on "Anytime" clears the time', () => {
    expect(rescheduleTask(base, 'a', '2026-12-03', { time: null })[0].time).toBeNull()
  })
  it('a monthly repeat follows the new day; nothing changes when nothing moved', () => {
    const r = [task({ id: 'r', dueDate: '2026-12-10', time: '08:00', repeat: { unit: 'month', interval: 1, anchorDay: 10 } })]
    expect(rescheduleTask(r, 'r', '2026-12-12', { time: '08:00' })[0].repeat.anchorDay).toBe(12)
    expect(rescheduleTask(r, 'r', '2026-12-10', { time: '08:00' })).toEqual(r)
  })
  it('completed tasks are not moved', () => {
    const done = [{ ...base[0], completed: true, completedAt: '2026-12-03T10:00:00Z' }]
    expect(rescheduleTask(done, 'a', '2026-12-05', { time: '10:00' })).toEqual(done)
  })
})

describe('the Today page\'s "Your day" card', () => {
  const T = '2026-12-05'
  const tasks = [
    task({ id: 'lunch', dueDate: T, time: '12:00', duration: 60 }),
    task({ id: 'gym', dueDate: T, time: '07:00', duration: 45 }),
    task({ id: 'call', dueDate: T, time: '09:30' }), // no duration: 30 minutes
    task({ id: 'done', dueDate: T, time: '08:00', duration: 15, completed: true, completedAt: '2026-12-05T08:10:00' }),
    task({ id: 'wait', dueDate: T, time: '16:00', status: 'waiting' }),
    task({ id: 'old', dueDate: '2026-12-04', time: '10:00' }), // overdue: its time was yesterday
    task({ id: 'untimed', dueDate: T }),
  ]
  it('lists today\'s timed tasks in time order, with what\'s done, under way, missed or later', () => {
    const day = yourDay(getTodayGroups(tasks, T), T, 9 * 60 + 45)
    expect(day.items.map((i) => [i.task.id, i.state])).toEqual([
      ['gym', 'missed'],
      ['done', 'done'],
      ['call', 'now'],
      ['lunch', 'later'],
      ['wait', 'later'],
    ])
    expect(day.nowAt).toBe(3)
    expect(day.items[2]).toMatchObject({ start: 570, end: 600, noDuration: true })
  })
  it('puts the now line first early in the morning, and last at night', () => {
    expect(yourDay(getTodayGroups(tasks, T), T, 6 * 60).nowAt).toBe(0)
    expect(yourDay(getTodayGroups(tasks, T), T, 23 * 60).nowAt).toBe(5)
  })
})

describe('the Today page as a day ribbon (Step 75)', () => {
  const T = '2026-12-05'
  const tasks = [
    task({ id: 'lunch', dueDate: T, time: '12:00', duration: 60 }),
    task({ id: 'gym', dueDate: T, time: '07:00', duration: 45 }),
    task({ id: 'done', dueDate: T, time: '08:00', duration: 15, completed: true, completedAt: '2026-12-05T08:10:00' }),
    task({ id: 'doneUntimed', dueDate: T, priority: 'low', completed: true, completedAt: '2026-12-05T09:00:00' }),
    task({ id: 'wait', dueDate: T, time: '16:00', status: 'waiting' }),
    task({ id: 'old', dueDate: '2026-12-04', time: '10:00' }),
    task({ id: 'untimed', dueDate: T, priority: 'high' }),
  ]
  it('one list: late first, then by time, then the rest; done ones stay in place; waiting ones are left out', () => {
    expect(todayList(getTodayGroups(tasks, T)).map((r) => [r.task.id, r.group])).toEqual([
      ['old', 'overdue'],
      ['gym', 'today'],
      ['done', 'done'],
      ['lunch', 'today'],
      ['untimed', 'today'],
      ['doneUntimed', 'done'],
    ])
  })
  it('the strip runs 6 am to 10 pm, and stretches to fit a task outside those hours', () => {
    expect(ribbonSpan(yourDay(getTodayGroups(tasks, T), T, 600))).toEqual({ from: 360, to: 1320 })
    const early = [task({ id: 'a', dueDate: T, time: '05:15', duration: 30 }), task({ id: 'b', dueDate: T, time: '22:30', duration: 60 })]
    expect(ribbonSpan(yourDay(getTodayGroups(early, T), T, 600))).toEqual({ from: 300, to: 1440 })
  })
})
