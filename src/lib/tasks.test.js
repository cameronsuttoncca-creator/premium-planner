// Automatic checks for the task rules. Run with: npm test

import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, formatDueLabel, isValidDateKey, toDateKey } from './dates'
import { countTodayRemaining, createTask, getTodayGroups, getUpcomingGroups, normalizeSubtasks, subtaskProgress, withCompletedOn } from './tasks'
import { emptyData, loadData, normalizeData, parseBackupText, saveData, STORAGE_KEY, toBackupText } from './storage'

const TODAY = '2026-12-02'

function task(overrides) {
  return { ...createTask({ title: 'x', ...overrides }), ...overrides }
}

function memoryStorage(initial = {}) {
  const store = { ...initial }
  return {
    store,
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v)
    },
  }
}

describe('dates', () => {
  it('uses local dates, not UTC', () => {
    expect(toDateKey(new Date(2026, 11, 2, 23, 59))).toBe('2026-12-02')
  })
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('counts days between dates', () => {
    expect(daysBetween('2026-12-02', '2026-12-09')).toBe(7)
    expect(daysBetween('2026-12-02', '2026-11-30')).toBe(-2)
  })
  it('validates date text', () => {
    expect(isValidDateKey('2026-12-02')).toBe(true)
    expect(isValidDateKey('2026-02-30')).toBe(false)
    expect(isValidDateKey('tomorrow')).toBe(false)
    expect(isValidDateKey(null)).toBe(false)
  })
  it('labels due dates', () => {
    expect(formatDueLabel(TODAY, TODAY)).toBe('Today')
    expect(formatDueLabel('2026-12-03', TODAY)).toBe('Tomorrow')
    expect(formatDueLabel('2026-11-29', TODAY)).toBe('3 days overdue')
    expect(formatDueLabel(null, TODAY)).toBe('No date')
  })

  it('shows the plain due date for a finished task, never "overdue"', () => {
    const label = formatDueLabel('2026-11-29', TODAY, { finished: true })
    expect(label.startsWith('Due ')).toBe(true)
    expect(label).toContain('29')
    expect(label).not.toMatch(/overdue/)
    expect(formatDueLabel('2025-11-29', TODAY, { finished: true })).toContain('2025')
    expect(formatDueLabel(null, TODAY, { finished: true })).toBe('No date')
  })
})

describe('createTask', () => {
  it('fills in defaults and trims text', () => {
    const t = createTask({ title: '  Run 2 miles  ', notes: ' ' })
    expect(t.title).toBe('Run 2 miles')
    expect(t.notes).toBe('')
    expect(t.priority).toBe('medium')
    expect(t.category).toBe('personal')
    expect(t.dueDate).toBeNull()
    expect(t.completed).toBe(false)
    expect(t.id).toBeTruthy()
  })
})

describe('Today groups', () => {
  it('splits overdue, today and done-today, ignoring future and undated tasks', () => {
    const tasks = [
      task({ id: 'a', dueDate: '2026-11-30' }),
      task({ id: 'b', dueDate: TODAY }),
      task({ id: 'c', dueDate: '2026-12-05' }),
      task({ id: 'd', dueDate: null }),
      task({ id: 'e', dueDate: TODAY, completed: true, completedAt: new Date(2026, 11, 2, 9).toISOString() }),
      task({ id: 'f', dueDate: '2026-11-01', completed: true, completedAt: new Date(2026, 10, 1).toISOString() }),
    ]
    const g = getTodayGroups(tasks, TODAY)
    expect(g.overdue.map((t) => t.id)).toEqual(['a'])
    expect(g.dueToday.map((t) => t.id)).toEqual(['b'])
    expect(g.doneToday.map((t) => t.id)).toEqual(['e'])
    expect(countTodayRemaining(tasks, TODAY)).toBe(2)
  })
  it('sorts today by priority: high, medium, low', () => {
    const tasks = [
      task({ id: 'low', dueDate: TODAY, priority: 'low' }),
      task({ id: 'high', dueDate: TODAY, priority: 'high' }),
      task({ id: 'med', dueDate: TODAY, priority: 'medium' }),
    ]
    expect(getTodayGroups(tasks, TODAY).dueToday.map((t) => t.id)).toEqual(['high', 'med', 'low'])
  })
})

describe('Upcoming groups', () => {
  it('puts tasks into Tomorrow / Next 7 days / Later / No due date', () => {
    const tasks = [
      task({ id: 'tom', dueDate: '2026-12-03' }),
      task({ id: 'wk2', dueDate: '2026-12-09' }),
      task({ id: 'wk1', dueDate: '2026-12-05' }),
      task({ id: 'later', dueDate: '2026-12-10' }),
      task({ id: 'none', dueDate: null }),
      task({ id: 'today', dueDate: TODAY }),
      task({ id: 'done', dueDate: '2026-12-04', completed: true, completedAt: new Date().toISOString() }),
    ]
    const g = Object.fromEntries(getUpcomingGroups(tasks, TODAY).map((x) => [x.id, x.tasks.map((t) => t.id)]))
    expect(g).toEqual({ tomorrow: ['tom'], week: ['wk1', 'wk2'], later: ['later'], nodate: ['none'] })
  })
})

describe('storage and backups', () => {
  it('saves and loads data', () => {
    const s = memoryStorage()
    const data = { ...emptyData(), tasks: [task({ id: 'a', dueDate: TODAY })] }
    expect(saveData(data, s)).toBe(true)
    const { data: loaded, problem } = loadData(s)
    expect(problem).toBeNull()
    expect(loaded.tasks).toHaveLength(1)
    expect(loaded.tasks[0].dueDate).toBe(TODAY)
  })
  it('keeps a rescue copy when saved data is damaged', () => {
    const s = memoryStorage({ [STORAGE_KEY]: '{not json' })
    const { data, problem } = loadData(s)
    expect(problem).toMatch(/could not be read/)
    expect(data.tasks).toEqual([])
    expect(s.store['premium-planner:unreadable-copy']).toBe('{not json')
  })
  it('round-trips a backup file', () => {
    const data = { ...emptyData(), settings: { name: 'Sam', lastBackupAt: null }, tasks: [task({ id: 'a' })] }
    const restored = parseBackupText(toBackupText(data))
    expect(restored.settings.name).toBe('Sam')
    expect(restored.tasks.map((t) => t.id)).toEqual(['a'])
  })
  it('rejects files that are not backups', () => {
    expect(() => parseBackupText('hello')).toThrow(/not a valid backup/)
    expect(() => parseBackupText('{"foo":1}')).toThrow(/does not look like/)
  })
  it('drops broken tasks and fixes bad fields instead of crashing', () => {
    const d = normalizeData({
      tasks: [
        { id: 'ok', title: 'Fine', priority: 'urgent', category: 'nope', dueDate: '2026-13-45' },
        { id: '', title: 'no id' },
        { id: 'x', title: '   ' },
        { id: 'ok', title: 'duplicate id' },
      ],
    })
    expect(d.tasks).toHaveLength(1)
    expect(d.tasks[0]).toMatchObject({ priority: 'medium', category: 'personal', dueDate: null })
  })
})

describe('subtasks', () => {
  it('cleans subtasks: trims, drops blanks, fixes missing or duplicate ids', () => {
    const out = normalizeSubtasks([
      { id: 'a', title: '  Bring ID ', done: true },
      { id: 'a', title: 'Duplicate id' },
      { title: 'No id' },
      { id: 'c', title: '   ' },
      null,
      'text',
    ])
    expect(out.map((s) => s.title)).toEqual(['Bring ID', 'Duplicate id', 'No id'])
    expect(out[0]).toEqual({ id: 'a', title: 'Bring ID', done: true })
    expect(new Set(out.map((s) => s.id)).size).toBe(3)
    expect(out[1].done).toBe(false)
    expect(normalizeSubtasks(undefined)).toEqual([])
  })
  it('createTask keeps subtasks from the form', () => {
    const t = createTask({ title: 'Trip', subtasks: [{ id: 's1', title: 'Pack', done: false }] })
    expect(t.subtasks).toEqual([{ id: 's1', title: 'Pack', done: false }])
  })
  it('reports progress', () => {
    expect(subtaskProgress({ subtasks: [] })).toBeNull()
    expect(subtaskProgress({ subtasks: [{ done: true }, { done: false }] })).toEqual({ done: 1, total: 2 })
  })
  it('old saved tasks without subtasks still load', () => {
    const d = normalizeData({ tasks: [{ id: 'old', title: 'Old task' }] })
    expect(d.tasks[0].subtasks).toEqual([])
  })
})

describe('fixing the day a task was completed', () => {
  it('moves the stamp to another day, keeping the time of day', () => {
    const stamp = new Date(2026, 11, 3, 9, 15).toISOString()
    const moved = new Date(withCompletedOn(stamp, '2026-12-02'))
    expect([moved.getFullYear(), moved.getMonth(), moved.getDate(), moved.getHours(), moved.getMinutes()]).toEqual([2026, 11, 2, 9, 15])
  })
  it('leaves the stamp alone for the same day or a bad date', () => {
    const stamp = new Date(2026, 11, 3, 9, 15).toISOString()
    expect(withCompletedOn(stamp, '2026-12-03')).toBe(stamp)
    expect(withCompletedOn(stamp, 'oops')).toBe(stamp)
    expect(withCompletedOn(null, '2026-12-02')).toBeNull()
  })
})
