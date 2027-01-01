// Projects at your own pace (Step 290). Run with: npm test

import { describe, expect, it } from 'vitest'
import { addNote, editNote, keepOwnPace, notesNewest, projectStatus, quickDays, scheduleSession, sessionPlace, sessionTasks, sessionsOf, setPaused, withoutWaiting } from './ownPace'
import { applyProjectImport, parseProjectFile, planProjectImport } from './projectFile'
import { PROJECT_TEMPLATES } from './projectTemplates'
import { createProject, nextSession, normalizeProject, projectsOverview, sessionGroups, splitProjects, toggleProject } from './projects'
import { sideBySide } from './journalPlan'
import { newReminders, planReminders } from './reminders'
import { emptyData, normalizeData } from './storage'
import { mergeData } from './syncMerge'
import { createTask, getTodayGroups, setTaskStatus, toggleTaskCompletion } from './tasks'

const now = new Date(2026, 11, 31, 9, 0)
const today = '2026-12-31'
const easy = { ...createProject({ name: 'Garage', ownPace: true }, now), id: 'g' }
const plain = { ...createProject({ name: 'Taxes' }, now), id: 'x' }
const task = (id, more = {}) => ({ ...createTask({ title: id, projectId: 'g', subtasks: [{ title: 'one' }, { title: 'two' }], ...more }, now), id })
const tick = (t) => ({ ...t, subtasks: t.subtasks.map((s, i) => (i ? s : { ...s, done: true })) })
const planner = (tasks, projects = [easy, plain]) => ({ ...emptyData(), projects, tasks })

describe('nothing in it is ever late', () => {
  it('takes the day and time off a session whose day has passed, and leaves everything else alone', () => {
    const d = planner([task('missed', { dueDate: '2026-12-29', time: '10:00' }), task('today', { dueDate: today }), task('taxes', { projectId: 'x', dueDate: '2026-12-29' })])
    const next = keepOwnPace(d, today)
    expect(next.tasks.map((t) => [t.dueDate, t.time])).toEqual([[null, null], [today, null], ['2026-12-29', null]])
    expect(next.tasks[0].updatedAt).toBe(d.tasks[0].updatedAt) // not an edit of yours
    expect(getTodayGroups(next.tasks, today).overdue.map((t) => t.id)).toEqual(['taxes'])
    expect(keepOwnPace(next, today)).toBe(next) // nothing left to do
  })
  it('brings a repeating one to today, and never touches finished ones', () => {
    const done = toggleTaskCompletion([task('done', { dueDate: '2026-12-20' })], 'done', '2026-12-20', now)[0]
    const next = keepOwnPace(planner([task('weekly', { dueDate: '2026-12-20', repeat: { unit: 'week', interval: 1 } }), done], [{ ...easy, startedOn: today }]), today)
    expect(next.tasks.map((t) => t.dueDate)).toEqual([today, '2026-12-20'])
  })
  it('gives way to a day picked on another device', () => {
    const base = planner([task('a', { dueDate: '2026-12-30' })])
    const later = { ...base, tasks: scheduleSession(base.tasks, 'a', '2027-01-04', '09:00', new Date(2026, 11, 31, 10)) }
    expect(mergeData(base, keepOwnPace(base, today), later).data.tasks[0]).toMatchObject({ dueDate: '2027-01-04', time: '09:00' })
    expect(mergeData(base, later, keepOwnPace(base, today)).data.tasks[0]).toMatchObject({ dueDate: '2027-01-04', time: '09:00' })
  })
  it('is not called late by a reminder worked out days before', () => {
    const list = planReminders(planner([task('a', { dueDate: '2027-01-02' }), task('b', { dueDate: '2027-01-02', projectId: 'x' })]), { ...newReminders(), morningAt: '07:30' }, now)
    expect(list.filter((i) => i.note.tag.startsWith('day-')).slice(0, 2).map((i) => i.note.title)).toEqual(['2 tasks today', '1 late task'])
  })
  it('stays off the lists of things without a date', () => {
    const tasks = [task('waiting'), task('dated', { dueDate: today }), task('other', { projectId: 'x' })]
    expect(withoutWaiting(tasks, [easy]).map((t) => t.id)).toEqual(['dated', 'other'])
    expect(withoutWaiting(tasks, [])).toBe(tasks)
  })
  it('so do the tasks of any other project, until they are in use (Step 292)', () => {
    const mine = (id, more) => ({ ...task(id, { projectId: plain.id }), ...more })
    const tasks = [mine('idle'), mine('dated', { dueDate: today }), mine('begun', { status: 'in-progress' }), mine('asked', { status: 'waiting' }), mine('done', { completed: true, status: 'completed' }), task('loose', { projectId: null })]
    expect(withoutWaiting(tasks, [easy, plain]).map((t) => t.id)).toEqual(['dated', 'begun', 'asked', 'done', 'loose'])
    // One whose project is gone isn't hidden anywhere.
    expect(withoutWaiting(tasks, [easy])).toBe(tasks)
  })
  it('has no late bar and no finish to be in time for', () => {
    const past = { ...easy, targetDate: '2026-12-01' }
    const soon = { ...easy, id: 's', targetDate: '2027-01-05' }
    const o = projectsOverview([past, soon], [], today)
    expect(o.nextFinish).toBe(null)
    expect(sideBySide(o.rows, today).bars.map((b) => b.late)).toEqual([false, false])
  })
})

describe('the sessions', () => {
  const tasks = [toggleTaskCompletion([task('1')], '1', today, now)[0], tick(task('2')), task('3', { dueDate: '2027-01-02' }), task('4'), task('5'), setTaskStatus([task('6')], '6', 'in-progress', today, now)[0]]
  it('are in progress, on the calendar or not scheduled, in the order they were planned', () => {
    const g = sessionGroups(tasks, 'g')
    expect([g.begun, g.dated, g.waiting].map((l) => l.map((t) => t.id))).toEqual([['2', '6'], ['3'], ['4', '5']])
    expect(sessionPlace(tasks, tasks[1])).toEqual({ at: 2, of: 6 })
    expect(nextSession(tasks, 'g').id).toBe('2')
    expect(nextSession(tasks.slice(2, 5), 'g').id).toBe('3')
  })
  it('offers today, tomorrow and a Saturday that is neither', () => {
    expect(quickDays(today).map((d) => d.day)).toEqual([today, '2027-01-01', '2027-01-02'].slice(0, 2).concat('2027-01-02'))
    expect(quickDays('2027-01-01')[2].day).toBe('2027-01-09') // a Friday: tomorrow is the Saturday
    expect(quickDays('2027-01-02')[2].day).toBe('2027-01-09')
  })
})

describe('the status', () => {
  it('follows from what is done, apart from Paused', () => {
    expect(projectStatus(easy, [task('a')])).toBe('Not started')
    expect(projectStatus(easy, [tick(task('a'))])).toBe('In progress')
    expect(projectStatus(setPaused(easy, true, now), [tick(task('a'))])).toBe('Paused')
    expect(projectStatus(toggleProject(easy, now), [])).toBe('Completed')
    expect(setPaused(setPaused(easy, true, now), false, now)).not.toHaveProperty('paused')
  })
  it('keeps the day it started: the first finished session, or today', () => {
    const done = toggleTaskCompletion([task('a')], 'a', '2026-12-28', new Date(2026, 11, 28))[0]
    expect(keepOwnPace(planner([done, tick(task('b'))]), today).projects[0].startedOn).toBe('2026-12-28')
    expect(keepOwnPace(planner([tick(task('b'))]), today).projects[0].startedOn).toBe(today)
    expect(keepOwnPace(planner([task('b')]), today).projects[0].startedOn).toBeUndefined()
  })
  it('puts paused projects last', () => {
    expect(splitProjects([setPaused(easy, true), plain]).active.map((p) => p.id)).toEqual(['x', 'g'])
    expect(projectsOverview([{ ...easy, paused: true, targetDate: '2027-01-01' }, plain], [], today).rows.map((r) => r.project.id)).toEqual(['x', 'g'])
  })
})

describe('notes', () => {
  it('are kept with their day and session, changed, and gone when emptied', () => {
    let p = addNote(easy, { day: '2026-12-30', title: 'Tools', text: ' Shelf is up ' }, now)
    p = addNote(p, { day: today, text: 'Buy hooks' }, now)
    expect(addNote(p, { text: '  ' })).toBe(p)
    expect(notesNewest(p).map((n) => n.text)).toEqual(['Buy hooks', 'Shelf is up'])
    p = editNote(p, p.notes[0].id, 'Both shelves are up', now)
    expect(p.notes[0]).toMatchObject({ day: '2026-12-30', title: 'Tools', text: 'Both shelves are up' })
    p = editNote(editNote(p, p.notes[0].id, '', now), p.notes[1].id, ' ', now)
    expect(p).not.toHaveProperty('notes')
  })
  it('from two devices are all kept', () => {
    const base = planner([])
    const with1 = (text) => ({ ...base, projects: [addNote(easy, { day: today, text }, now), plain] })
    expect(mergeData(base, with1('here'), with1('there')).data.projects[0].notes.map((n) => n.text).sort()).toEqual(['here', 'there'])
  })
})

it('comes back from storage as it was, and an ordinary project gets nothing new', () => {
  const p = addNote({ ...setPaused(easy, true, now), startedOn: today }, { day: today, text: 'x' }, now)
  expect(normalizeProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  expect(Object.keys(normalizeProject(plain)).sort()).toEqual(Object.keys(plain).sort())
  expect(normalizeProject({ ...plain, paused: true, startedOn: 'soon', notes: [{ id: 'n', day: today, text: ' ' }, null] })).toEqual(plain)
  expect(normalizeData(JSON.parse(JSON.stringify(planner([], [p])))).projects[0]).toEqual(p)
})

describe('starting from a template or another project', () => {
  it('has whole templates: a name, sessions with steps and a time', () => {
    expect(PROJECT_TEMPLATES.map((t) => t.label)).toEqual(['Bedroom', 'Closet', 'Garage', 'Paperwork', 'Storage area', 'Desk', 'Seasonal clean'])
    for (const t of PROJECT_TEMPLATES) {
      expect(t.sessions.length, t.id).toBeGreaterThan(2)
      expect(new Set(t.sessions.map((s) => s.title)).size, t.id).toBe(t.sessions.length)
      for (const s of t.sessions) expect([s.steps.length > 0, s.minutes >= 30 && s.minutes <= 90], s.title).toEqual([true, true])
    }
  })
  it('makes tasks with nothing ticked and no day, and copies your own the same way', () => {
    const made = sessionTasks(PROJECT_TEMPLATES[1].sessions, 'g', 'household', now)
    expect(made[0]).toMatchObject({ title: 'Empty and sort', duration: 90, dueDate: null, projectId: 'g', category: 'household', completed: false })
    const used = [toggleTaskCompletion([tick({ ...made[0], dueDate: today })], made[0].id, today, now)[0], ...made.slice(1), setTaskStatus([task('no')], 'no', 'cancelled', today, now)[0]]
    const again = sessionTasks(sessionsOf(used, 'g'), 'h', 'household', now)
    expect(again.map((t) => t.title)).toEqual(made.map((t) => t.title))
    expect(again.every((t) => !t.dueDate && !t.completed && t.subtasks.every((s) => !s.done))).toBe(true)
  })
})

describe('a project from a file', () => {
  const file = { app: 'premium-planner', kind: 'project', project: { name: 'Attic', description: 'Up there', color: '#4fc4b8', sessions: [{ title: 'Boxes', minutes: 60, steps: ['Open', ' ', 'Sort'] }, { title: 'Floor' }, { title: ' ' }] } }
  const read = parseProjectFile(JSON.stringify(file))
  it('is read, and other files are refused', () => {
    expect(read.sessions).toEqual([{ title: 'Boxes', minutes: 60, notes: '', steps: ['Open', 'Sort'] }, { title: 'Floor', minutes: null, notes: '', steps: [] }])
    expect(parseProjectFile('{').error).toMatch(/could not be read/)
    expect(parseProjectFile('{"app":"premium-planner","kind":"chores"}').error).toMatch(/not a Premium Planner project/)
    expect(parseProjectFile(JSON.stringify({ ...file, project: { name: 'Empty' } })).error).toMatch(/no project/)
  })
  it('adds the project once, and only what is new the second time', () => {
    const once = applyProjectImport(planner([]), read, now)
    expect(once.projects.at(-1)).toMatchObject({ name: 'Attic', ownPace: true, color: '#4fc4b8' })
    expect(once.tasks.map((t) => [t.title, t.duration, t.dueDate])).toEqual([['Boxes', 60, null], ['Floor', null, null]])
    expect(applyProjectImport(once, read, now)).toBe(once)
    const more = { ...read, name: 'attic', sessions: [...read.sessions, { title: 'Lights', minutes: 30, notes: '', steps: [] }] }
    expect(planProjectImport(once, more)).toMatchObject({ add: [{ title: 'Lights' }], skipped: ['Boxes', 'Floor'] })
    expect(applyProjectImport(once, more, now).projects).toBe(once.projects)
  })
})
