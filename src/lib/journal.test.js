import { describe, expect, it } from 'vitest'
import { finishNote, journalDays, journalLabel, journalStats } from './journal'

const TODAY = '2026-12-10' // a Thursday
const at = (key, hh = 9, mm = 0) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8)), hh, mm).toISOString()
const done = (id, day, o = {}) => ({ id, title: id, completed: true, completedAt: at(day, o.h ?? 9, o.m ?? 0), status: 'not-started', ...o })

describe('the done journal (Step 77)', () => {
  it('labels days: Today, Yesterday, a weekday, then the full date', () => {
    expect(journalLabel('2026-12-10', TODAY)).toBe('Today')
    expect(journalLabel('2026-12-09', TODAY)).toBe('Yesterday')
    expect(journalLabel('2026-12-06', TODAY)).toBe('Sunday')
    expect(journalLabel('2026-12-03', TODAY)).toBe('Thursday, December 3')
    expect(journalLabel('2025-12-31', TODAY)).toBe('Wednesday, December 31, 2025')
  })

  it('groups finished and cancelled tasks by day, newest first, and counts only the finished ones', () => {
    const tasks = [
      done('a', '2026-12-10', { h: 8 }),
      done('b', '2026-12-10', { h: 14 }),
      { id: 'x', title: 'x', completed: false, status: 'cancelled', cancelledAt: at('2026-12-09', 11) },
      done('c', '2026-12-09'),
      { id: 'open', title: 'open', completed: false, status: 'not-started' },
    ]
    const days = journalDays(tasks, TODAY)
    expect(days.map((d) => [d.key, d.label, d.tasks.map((t) => t.id), d.done])).toEqual([
      ['2026-12-10', 'Today', ['b', 'a'], 2],
      ['2026-12-09', 'Yesterday', ['x', 'c'], 1],
    ])
  })

  it('gives the finish time and early / late against the due date', () => {
    expect(finishNote(done('a', '2026-12-10', { h: 8, m: 10, dueDate: '2026-12-10' }))).toEqual({ time: '8:10 am', timing: null })
    expect(finishNote(done('b', '2026-12-09', { h: 16, m: 20, dueDate: '2026-12-07' }))).toEqual({ time: '4:20 pm', timing: { kind: 'late', days: 2 } })
    expect(finishNote(done('c', '2026-12-09', { h: 12, dueDate: '2026-12-13' })).timing).toEqual({ kind: 'early', days: 4 })
    expect(finishNote(done('d', '2026-12-09')).timing).toBe(null) // no due date
  })

  it('works out the navy strip', () => {
    const tasks = [
      done('a', '2026-12-10', { dueDate: '2026-12-10' }),
      done('b', '2026-12-09', { dueDate: '2026-12-08' }),
      done('c', '2026-12-09'),
      done('d', '2026-12-09', { dueDate: '2026-12-12' }),
      done('e', '2026-12-01', { dueDate: '2026-11-20' }), // outside the 7 days, inside the 30
      { id: 'x', title: 'x', completed: false, status: 'cancelled', cancelledAt: at('2026-12-10'), dueDate: '2026-12-01' },
    ]
    const s = journalStats(tasks, TODAY)
    expect(s).toMatchObject({ today: 1, week: 4, late: 2, dated: 4, onTime: 50 })
    expect(s.busiest).toEqual({ key: '2026-12-09', count: 3, label: 'Yesterday' })
    expect(journalStats([], TODAY)).toMatchObject({ today: 0, week: 0, onTime: null, busiest: null })
  })
})
