// Automatic checks for projects and the data upgrade. Run with: npm test

import { describe, expect, it } from 'vitest'
import { countOpenInProject, createProject, finishRuler, getProjectGroups, nextInProject, normalizeProject, projectOpenGroups, projectPace, projectProgress, projectsOverview, splitProjects } from './projects'
import { addDays } from './dates'
import { createTask } from './tasks'
import { SCHEMA_VERSION, STORAGE_KEY, emptyData, loadData, normalizeData, parseBackupText, toBackupText } from './storage'

const TODAY = '2026-12-03'
const task = (o) => ({ ...createTask({ title: o.title ?? o.id, ...o }), ...o })

function memoryStorage(initial = {}) {
  const store = { ...initial }
  return { store, getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)) }
}

// What Cameron's saved data looked like before projects existed (version 1).
const v1 = {
  version: 1,
  settings: { name: 'Cameron', lastBackupAt: null },
  tasks: [
    { id: 'a', title: 'Log music streaming payment', category: 'finance', notes: '$11.49\n\nFrom spreadsheet: T-0009, T-0017' },
    { id: 'b', title: 'Pay off AMEX', category: 'finance', notes: 'From spreadsheet: T-0006' },
    { id: 'c', title: 'My own finance task', category: 'finance', notes: '' },
    { id: 'd', title: 'Run 2 miles', category: 'air-force', notes: '' },
  ],
}

describe('upgrading saved data to include projects', () => {
  it('adds the two starter projects', () => {
    const d = normalizeData(v1)
    expect(d.version).toBe(SCHEMA_VERSION)
    expect(d.projects.map((p) => p.name)).toEqual(['Air Force Preparation', 'Personal Finances'])
  })
  it('puts imported spreadsheet finance tasks into Personal Finances, and nothing else', () => {
    const d = normalizeData(v1)
    const byId = Object.fromEntries(d.tasks.map((t) => [t.id, t.projectId]))
    expect(byId).toEqual({ a: 'proj-finances', b: 'proj-finances', c: null, d: null })
  })
  it('keeps all tasks and settings', () => {
    const d = normalizeData(v1)
    expect(d.tasks).toHaveLength(4)
    expect(d.settings.name).toBe('Cameron')
  })
  it('keeps an untouched copy of the old data before upgrading', () => {
    const s = memoryStorage({ [STORAGE_KEY]: JSON.stringify(v1) })
    const { data, problem } = loadData(s)
    expect(problem).toBeNull()
    expect(data.projects).toHaveLength(2)
    expect(JSON.parse(s.store['premium-planner:copy-before-upgrade-v1'])).toEqual(v1)
  })
  it('does not re-add projects you deleted (only upgrades old data)', () => {
    const d = normalizeData({ version: 2, projects: [], tasks: [] })
    expect(d.projects).toEqual([])
  })
  it('a brand-new planner starts with the two projects', () => {
    expect(emptyData().projects).toHaveLength(2)
  })
  it('backups round-trip projects and task links', () => {
    const d = normalizeData(v1)
    const back = parseBackupText(toBackupText(d))
    expect(back.projects).toEqual(d.projects)
    expect(back.tasks.find((t) => t.id === 'a').projectId).toBe('proj-finances')
  })
  it('a task linked to a missing project becomes "No project"', () => {
    const d = normalizeData({ version: 2, projects: [], tasks: [{ id: 'x', title: 'X', projectId: 'gone' }] })
    expect(d.tasks[0].projectId).toBeNull()
  })
})

describe('projects', () => {
  it('creates and validates projects', () => {
    const p = createProject({ name: '  Organize garage ', color: '#f07fa6', targetDate: '2027-02-30' })
    expect(p).toMatchObject({ name: 'Organize garage', color: '#f07fa6', targetDate: null, completed: false })
    expect(normalizeProject({ id: 'p', name: '  ' })).toBeNull()
    expect(normalizeProject({ id: 'p', name: 'X', color: 'purple' }).color).toBe('#7db8ff')
  })
  it('sorts active and completed projects by name', () => {
    const r = splitProjects([
      { id: '1', name: 'Zeta', completed: false },
      { id: '2', name: 'Alpha', completed: false },
      { id: '3', name: 'Done one', completed: true },
    ])
    expect(r.active.map((p) => p.name)).toEqual(['Alpha', 'Zeta'])
    expect(r.done.map((p) => p.name)).toEqual(['Done one'])
  })
  it('progress counts done out of all tasks, ignoring cancelled', () => {
    const tasks = [
      task({ id: '1', projectId: 'p', completed: true, completedAt: '2026-12-01T12:00:00' }),
      task({ id: '2', projectId: 'p' }),
      task({ id: '3', projectId: 'p', status: 'cancelled', cancelledAt: '2026-12-01T12:00:00' }),
      task({ id: '4', projectId: 'other' }),
    ]
    expect(projectProgress(tasks, 'p')).toEqual({ done: 1, total: 2, open: 1 })
    expect(countOpenInProject(tasks, 'p')).toBe(1)
  })
  it('groups a project page into Overdue / Today / Upcoming / No due date / Completed', () => {
    const tasks = [
      task({ id: 'over', projectId: 'p', dueDate: '2026-12-01' }),
      task({ id: 'today', projectId: 'p', dueDate: TODAY }),
      task({ id: 'soon', projectId: 'p', dueDate: '2026-12-20' }),
      task({ id: 'soonest', projectId: 'p', dueDate: '2026-12-05' }),
      task({ id: 'none', projectId: 'p' }),
      task({ id: 'done', projectId: 'p', completed: true, completedAt: '2026-12-02T12:00:00' }),
      task({ id: 'elsewhere', projectId: 'q', dueDate: TODAY }),
    ]
    const g = Object.fromEntries(getProjectGroups(tasks, 'p', TODAY).map((x) => [x.id, x.tasks.map((t) => t.id)]))
    expect(g).toEqual({ overdue: ['over'], today: ['today'], upcoming: ['soonest', 'soon'], nodate: ['none'], closed: ['done'] })
  })
  it('new tasks remember their project', () => {
    expect(createTask({ title: 'x', projectId: 'proj-air-force' }).projectId).toBe('proj-air-force')
    expect(createTask({ title: 'x', projectId: '' }).projectId).toBeNull()
  })
})

describe('the Projects page (Step 177)', () => {
  const at = (key) => `${key}T12:00:00`
  const proj = (id, o = {}) => ({ id, name: id, color: '#7db8ff', description: '', targetDate: null, completed: false, completedAt: null, ...o })
  const tasks = [
    task({ id: 'late', projectId: 'p', dueDate: '2026-12-01' }),
    task({ id: 'soon', projectId: 'p', dueDate: '2026-12-05' }),
    task({ id: 'later', projectId: 'p', dueDate: '2027-01-09' }),
    task({ id: 'none', projectId: 'p' }),
    task({ id: 'd1', projectId: 'p', completed: true, completedAt: at('2026-12-02') }),
    task({ id: 'd2', projectId: 'p', completed: true, completedAt: at('2026-11-01') }),
    task({ id: 'other', projectId: 'q', dueDate: TODAY }),
  ]

  it('groups open tasks by how soon they are, leaving out empty groups and other projects', () => {
    expect(projectOpenGroups(tasks, 'p', TODAY).map((g) => [g.label, g.tasks.map((t) => t.id)])).toEqual([
      ['Late', ['late']],
      ['This week', ['soon']],
      ['Later', ['later']],
      ['No date', ['none']],
    ])
  })

  it('picks the next task: soonest ahead, then late, then undated; waiting ones last', () => {
    expect(nextInProject(tasks, 'p', TODAY).id).toBe('soon')
    expect(nextInProject([tasks[0], tasks[3]], 'p', TODAY).id).toBe('late')
    expect(nextInProject([{ ...tasks[1], status: 'waiting' }, tasks[3]], 'p', TODAY).id).toBe('none')
    expect(nextInProject([tasks[4]], 'p', TODAY)).toBe(null)
  })

  it('lists active projects by target date and counts only their tasks', () => {
    const o = projectsOverview(
      [proj('q'), proj('p', { targetDate: '2027-01-21' }), proj('past', { targetDate: '2026-11-30' }), proj('x', { completed: true, completedAt: at('2026-03-30') }), proj('y', { completed: true, completedAt: at('2025-03-30') })],
      tasks,
      TODAY,
    )
    expect(o.rows.map((r) => r.project.id)).toEqual(['past', 'p', 'q'])
    expect([o.done, o.total, o.late, o.lateIn]).toEqual([2, 7, 1, ['p']])
    expect(o.nextFinish.project.id).toBe('p')
    expect(o.finished.map((r) => r.project.id)).toEqual(['x', 'y'])
    expect(o.finishedThisYear).toHaveLength(1)
  })

  it('works out whether the pace reaches the target date', () => {
    const pace = (o, list = tasks) => projectPace(proj('p', o), list, TODAY)
    expect(pace({ targetDate: '2027-03-31' })).toMatchObject({ state: 'ontrack', open: 4, recent: 1 }) // 4 tasks in 17 weeks, 1 done in 2 weeks
    expect(pace({ targetDate: '2026-12-10' })).toMatchObject({ state: 'behind', perWeek: 4 })
    expect(pace({ targetDate: '2026-12-01' })).toMatchObject({ state: 'past', daysLeft: -2 })
    expect(pace({}).state).toBe('nodate')
    expect(pace({ targetDate: '2026-12-10' }, [tasks[4]]).state).toBe('ready')
    expect(pace({}, []).state).toBe('empty')
    expect(pace({ completed: true }).state).toBe('done')
  })

  it('lays the days up to the target date out as a ruler', () => {
    const task = (id, dueDate, o = {}) => ({ id, title: id, projectId: 'p', status: 'not-started', completed: false, dueDate, ...o })
    const day = (n) => addDays(TODAY, n)
    const list = [task('Practice', day(5)), task('Close by', day(6)), task('one', day(50)), task('two', day(50)), task('after', day(101)), task('late', day(-1)), task('done', day(20), { completed: true, status: 'completed' }), task('other', day(9), { projectId: 'q' })]
    const r = finishRuler(proj('p', { targetDate: day(100) }), list, TODAY)
    expect(r.marks.map((m) => m.at)).toEqual([0, 20, 40, 60, 80, 100])
    expect(r.pins.map((p) => [p.at, p.label])).toEqual([[5, 'Practice'], [6, null], [50, '2 tasks']])
    expect(finishRuler(proj('p', { targetDate: day(2) }), [], TODAY).marks.map((m) => m.at)).toEqual([0, 50, 100])
    expect(finishRuler(proj('p'), list, TODAY)).toBe(null)
    expect(finishRuler(proj('p', { targetDate: TODAY }), list, TODAY)).toBe(null)
  })
})
