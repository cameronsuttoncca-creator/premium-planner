import { describe, expect, it } from 'vitest'
import { lifeTimeline, momentProblem, normalizeMoments, removeMoment, saveMoment, shortWhen, timelineCounts, timelineYears } from './lifeTimeline'
import { emptyData, normalizeData } from './storage'

const today = '2026-12-16'

function sample() {
  const d = emptyData()
  d.travel = {
    ...d.travel,
    trips: [
      { id: 't1', name: 'Test City Weekend', destination: 'Test City', startDate: '2026-10-12', status: 'completed' },
      { id: 't2', name: 'Someday trip', startDate: '2027-05-01', status: 'booked' },
      { id: 't3', name: 'Dream trip', startDate: '2026-01-01', status: 'idea' },
    ],
    stops: [
      { id: 's1', trip: 'Test Island Cruise', city: 'Nassau', country: 'Bahamas', start: '2025-12-20', rating: 8 },
      { id: 's2', trip: 'Test Island Cruise', city: 'Key Test', country: 'United States', start: '2025-12-18', rating: 9 },
      { id: 's3', trip: 'test city weekend', city: 'Test City', start: '2026-10-12', rating: 7 },
    ],
    experiences: [{ id: 'e1', name: 'Sunset sail', date: '2025-12-19', favorite: true }, { id: 'e2', name: 'Museum', date: '2025-12-19', favorite: false }],
    bucket: [{ id: 'g1', title: 'Ride a zip line', status: 'done', doneOn: '2026-05-01' }, { id: 'g2', title: 'Skydive', status: 'not-started' }],
  }
  d.books = { goals: {}, items: [{ id: 'b1', title: 'North', author: 'A. Writer', status: 'finished', finishedOn: '2026-12-03', rating: 5 }, { id: 'b2', title: 'Later', status: 'reading' }] }
  d.learning = { results: [
    { id: 'r1', name: 'Anatomy 3', date: '2026-07-10', items: [{ correct: false }, { correct: false }] },
    { id: 'r2', name: 'Anatomy 3', date: '2026-07-15', items: [{ correct: true }, { correct: true }, { correct: true }, { correct: false }] },
    { id: 'r3', name: 'Anatomy 3', date: '2026-08-01', items: [{ correct: true }] },
  ] }
  d.budget = { ...d.budget, netWorth: { history: [
    { month: 'Jan 2026', assets: 9000, liabilities: 3000, netWorth: 6000 },
    { month: 'Mar 2026', assets: 13000, liabilities: 2500, netWorth: 10500 },
    { month: 'Nov 2026', assets: 14000, liabilities: 0, netWorth: 14000 },
  ] } }
  d.projects = [{ id: 'p1', name: 'Garden', completed: true, completedAt: '2026-06-02T10:00:00.000Z' }]
  d.dates = [{ id: 'd1', title: 'Graduated', date: '2025-05-20', category: 'Milestone' }, { id: 'd2', title: 'Dentist', date: '2026-02-02', category: 'Appointment' }]
  d.moments = [{ id: 'm1', date: '2026-09-01', title: 'Started a new job', kind: 'Work', note: 'Great team' }]
  return d
}

describe('lifeTimeline', () => {
  const ev = lifeTimeline(sample(), today)
  const titles = ev.map((e) => e.title)
  it('lists what has happened, newest first', () => {
    expect(titles[0]).toBe('Debt-free')
    expect(titles).not.toContain('Someday trip')
    expect(titles).not.toContain('Dream trip')
    expect(ev.every((e, i) => i === 0 || ev[i - 1].date.slice(0, 7) >= e.date.slice(0, 7))).toBe(true)
  })
  it('joins Travel Log trips by name with planned trips, starting from the first stop', () => {
    expect(titles.filter((t) => low(t) === 'test city weekend')).toHaveLength(1)
    const cruise = ev.find((e) => e.title === 'Test Island Cruise')
    expect(cruise).toMatchObject({ date: '2025-12-18', detail: 'Trip · 2 stops · rated 9/10', group: 'travel' })
    expect(titles).toContain('Sunset sail')
    expect(titles).not.toContain('Museum')
  })
  it('shows nothing from the removed Learning section, and no books (Step 251)', () => {
    expect(titles.some((t) => t.includes('Anatomy'))).toBe(false)
    expect(ev.some((e) => e.view === 'learning' || e.group === 'learning')).toBe(false)
    expect(titles.some((t) => t.includes('North'))).toBe(false)
    expect(ev.some((e) => e.group === 'books')).toBe(false)
  })
  it('finds net worth milestones and becoming debt-free from check-ins', () => {
    expect(ev.filter((e) => e.group === 'money').map((e) => [e.title, e.date])).toEqual([
      ['Debt-free', '2026-11'],
      ['Net worth passed $10k', '2026-03'],
      ['Net worth passed $1k', '2026-01'],
      ['Net worth passed $5k', '2026-01'],
    ])
  })
  it('includes goals, projects, milestone dates and your moments, with where each opens', () => {
    expect(ev.find((e) => e.title === 'Ride a zip line').view).toBe('bucket')
    expect(ev.find((e) => e.title === 'Finished Garden').view).toBe('project:p1')
    expect(ev.find((e) => e.title === 'Graduated').group).toBe('goals')
    expect(titles).not.toContain('Dentist')
    expect(ev.find((e) => e.title === 'Started a new job')).toMatchObject({ group: 'moments', momentId: 'm1', detail: 'Work · Great team' })
  })
  it('counts and groups by year with a summary', () => {
    const c = timelineCounts(ev)
    expect(c.all).toBe(ev.length)
    expect(c.money).toBe(4)
    const years = timelineYears(ev)
    expect(years.map((y) => y.year)).toEqual([2026, 2025])
    expect(years[1].summary).toBe('1 trip · 1 goal')
  })
})

const low = (s) => s.toLowerCase()

describe('your moments', () => {
  it('saves, edits, checks and removes', () => {
    expect(momentProblem({ title: '', date: today }, today)).toBe('Say what happened.')
    expect(momentProblem({ title: 'x', date: '2027-01-01' }, today)).toBe('A moment has to be today or earlier.')
    expect(momentProblem({ title: 'x', date: today }, today)).toBeNull()
    let m = saveMoment([], { title: ' Moved ', date: '2025-08-02', kind: 'Home', note: '' })
    expect(m).toHaveLength(1)
    expect(m[0]).toMatchObject({ title: 'Moved', kind: 'Home' })
    m = saveMoment(m, { ...m[0], title: 'Moved to Test City' })
    expect(m).toHaveLength(1)
    expect(m[0].title).toBe('Moved to Test City')
    expect(removeMoment(m, m[0].id)).toEqual([])
  })
  it('cleans saved moments', () => {
    expect(normalizeMoments([{ title: 'x', date: 'bad' }, { title: '', date: today }, { id: 'a', title: 'Ok', date: today, kind: 'Nope' }])).toEqual([
      expect.objectContaining({ id: 'a', kind: 'Life event' }),
    ])
    expect(normalizeData({ ...emptyData(), moments: [{ id: 'a', title: 'Ok', date: today }] }).moments).toHaveLength(1)
  })
  it('writes short dates', () => {
    expect(shortWhen('2026-03-08')).toBe('Mar 8')
    expect(shortWhen('2026-03')).toBe('Mar')
  })
})
