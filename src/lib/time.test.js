// Automatic checks for task times and durations. Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  endTimeOf,
  formatDuration,
  formatTime,
  formatTimeRange,
  formatTimeShort,
  normalizeDuration,
  normalizeTime,
  plannedTime,
} from './time'
import { compareTasks, createTask, createNextOccurrence, getTodayGroups, normalizeTask } from './tasks'
import { getPlannerDays } from './planner'

const TODAY = '2026-12-03'
const task = (o) => ({ ...createTask({ title: o.title ?? o.id, ...o }), ...o })

describe('formatting', () => {
  it('shows 12-hour times', () => {
    expect(formatTime('09:00')).toBe('9:00 AM')
    expect(formatTime('14:30')).toBe('2:30 PM')
    expect(formatTime('00:15')).toBe('12:15 AM')
    expect(formatTime('12:00')).toBe('12:00 PM')
    expect(formatTimeShort('09:00')).toBe('9a')
    expect(formatTimeShort('14:30')).toBe('2:30p')
  })
  it('shows durations', () => {
    expect(formatDuration(45)).toBe('45m')
    expect(formatDuration(60)).toBe('1h')
    expect(formatDuration(90)).toBe('1h 30m')
  })
  it('works out the end time', () => {
    expect(endTimeOf('09:00', 90)).toBe('10:30')
    expect(endTimeOf('23:30', 60)).toBe('00:30')
    expect(formatTimeRange('09:00', 90)).toBe('9:00 – 10:30 AM')
    expect(formatTimeRange('11:00', 90)).toBe('11:00 AM – 12:30 PM')
    expect(formatTimeRange('09:00', null)).toBe('9:00 AM')
    expect(formatTimeRange(null, 30)).toBeNull()
  })
})

describe('saving times and durations', () => {
  it('rejects bad values', () => {
    expect(normalizeTime('25:00')).toBeNull()
    expect(normalizeTime('9:00')).toBeNull()
    expect(normalizeTime('09:05')).toBe('09:05')
    expect(normalizeDuration(0)).toBeNull()
    expect(normalizeDuration(1.5)).toBeNull()
    expect(normalizeDuration('')).toBeNull()
    expect(normalizeDuration(2000)).toBeNull()
    expect(normalizeDuration(90)).toBe(90)
  })
  it('new and loaded tasks keep them; old tasks get none', () => {
    expect(createTask({ title: 'x', time: '07:30', duration: 45 })).toMatchObject({ time: '07:30', duration: 45 })
    expect(normalizeTask({ id: 'a', title: 'A' })).toMatchObject({ time: null, duration: null })
    expect(normalizeTask({ id: 'a', title: 'A', time: '07:30', duration: '45' })).toMatchObject({ time: '07:30', duration: 45 })
  })
  it('the next copy of a repeating task keeps its time and duration', () => {
    const t = task({ id: 'r', dueDate: TODAY, time: '06:00', duration: 30, repeat: { unit: 'day', interval: 1 } })
    expect(createNextOccurrence(t, TODAY)).toMatchObject({ time: '06:00', duration: 30 })
  })
})

describe('ordering within a day', () => {
  it('timed tasks first in time order, then the rest by priority', () => {
    const tasks = [
      task({ id: 'crit', dueDate: TODAY, priority: 'critical' }),
      task({ id: 'afternoon', dueDate: TODAY, priority: 'low', time: '14:00' }),
      task({ id: 'morning', dueDate: TODAY, priority: 'low', time: '08:00' }),
      task({ id: 'med', dueDate: TODAY, priority: 'medium' }),
    ]
    expect(getTodayGroups(tasks, TODAY).dueToday.map((t) => t.id)).toEqual(['morning', 'afternoon', 'crit', 'med'])
    const days = getPlannerDays(tasks, TODAY, TODAY, TODAY)
    expect(days[TODAY].tasks.map((t) => t.id)).toEqual(['morning', 'afternoon', 'crit', 'med'])
  })
  it('across different days, priority and date still decide (time only matters within a day)', () => {
    const a = task({ id: 'a', dueDate: '2026-12-05', time: '08:00', priority: 'low' })
    const b = task({ id: 'b', dueDate: '2026-12-04', priority: 'high' })
    expect([a, b].sort(compareTasks).map((t) => t.id)).toEqual(['b', 'a'])
  })
})

describe('planned time', () => {
  it('adds up durations and what is done; ignores cancelled', () => {
    const tasks = [
      task({ id: 'a', duration: 60, completed: true }),
      task({ id: 'b', duration: 90 }),
      task({ id: 'c', duration: 30, status: 'cancelled' }),
      task({ id: 'd' }),
    ]
    expect(plannedTime(tasks)).toEqual({ planned: 150, done: 60 })
  })
})
