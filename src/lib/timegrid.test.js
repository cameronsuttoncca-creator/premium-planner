// Automatic checks for the Planner's Hours view. Run with: npm test

import { describe, expect, it } from 'vitest'
import { blockSpan, hourLabel, layoutDay, rescheduleTask, snap, toClock, toMinutes } from './timegrid'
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
