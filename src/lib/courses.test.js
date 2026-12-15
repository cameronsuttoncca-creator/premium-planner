import { describe, expect, it } from 'vitest'
import { startingLearning, normalizeLearning, searchLearning } from './learning'
import { courseSummary, courseLine, courseProblem, itemProgress, removeCourse, saveCourse, toggleItem, scheduleEstimate, moduleRows } from './courses'

const NOW = new Date(2026, 11, 15, 12) // Dec 15, 2026

// A made-up library: one book, one note, a deck of 10 cards and a saved exam with two results.
function sample() {
  const l = startingLearning()
  const subjectId = l.subjects[0].id
  return {
    ...l,
    topics: [{ id: 't1', subjectId, parentId: null, num: 1, name: 'Bones', objectives: [] }],
    sources: [{ id: 'b1', title: 'Test Anatomy', status: 'reading', currentPage: 131, totalPages: 400, chapters: [] }],
    notes: [
      { id: 'n1', title: 'Bone notes', blocks: [{ id: 'x', type: 'text', text: 'Some writing' }], cues: [], summary: '' },
      { id: 'n2', title: 'Empty note', blocks: [], cues: [], summary: '' },
    ],
    cards: Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, subjectId, topicId: 't1', state: i < 9 ? 'review' : 'new', suspended: false })),
    exams: [{ id: 'e1', name: 'Bone test' }],
    results: [
      { id: 'r1', examId: 'e1', items: [{ correct: true }, { correct: false }, { correct: false }] },
      { id: 'r2', examId: 'e1', items: [{ correct: true }, { correct: true }, { correct: true }, { correct: false }] },
    ],
    sessions: [{ id: 's1', subjectId, date: '2026-12-01', minutes: 90 }],
  }
}

const courseFields = (subjectId) => ({
  name: 'Test course',
  subjectId,
  startDate: '2026-11-15',
  passMark: 70,
  modules: [
    { title: 'Module one', target: '2026-12-01', items: [{ kind: 'other', label: 'Watch intro', done: true }] },
    {
      title: 'Module two',
      target: '2027-01-20',
      items: [
        { kind: 'reading', sourceId: 'b1', fromPage: 112, toPage: 158 },
        { kind: 'notes', noteId: 'n1' },
        { kind: 'deck', topicId: 't1' },
        { kind: 'exam', examId: 'e1' },
      ],
    },
    { title: 'Module three', target: '2027-02-10', items: [{ kind: 'notes', noteId: 'n2' }] },
  ],
})

describe('Courses (Step 117)', () => {
  it('works out each item from the library: reading pages, note writing, deck known and best exam score', () => {
    const l0 = sample()
    const { learning: l, id } = saveCourse(l0, courseFields(l0.subjects[0].id), NOW)
    const c = l.courses.find((x) => x.id === id)
    const [read, notes, deck, exam] = c.modules[1].items.map((it) => itemProgress(l, c, it))
    expect(read.done).toBe(false)
    expect(read.text).toBe('p. 131 of 158')
    expect(Math.round(read.part * 100)).toBe(41) // (131 − 112) / (158 − 112)
    expect(notes.done).toBe(true)
    expect(deck.done).toBe(true) // 9 of 10 learned = 90%
    expect(deck.text).toBe('90% known · ticks at 90%')
    expect(exam.best).toBe(75)
    expect(exam.done).toBe(true) // 75% ≥ 70%
    expect(itemProgress(l, c, c.modules[2].items[0]).done).toBe(false) // empty note
  })

  it('finds the current module, whether you are behind, and totals', () => {
    const l0 = sample()
    const { learning: l, id } = saveCourse(l0, courseFields(l0.subjects[0].id), NOW)
    const s = courseSummary(l, l.courses.find((x) => x.id === id), NOW)
    expect(s.modulesDone).toBe(1)
    expect(s.current.n).toBe(2)
    expect(s.itemsDone).toBe(4) // intro + notes + deck + exam
    expect(s.itemsTotal).toBe(6)
    expect(s.status).toBe('on')
    expect(s.minutes).toBe(90)
    expect(s.avgExam).toBe(75)
    const late = courseSummary(l, l.courses.find((x) => x.id === id), new Date(2027, 0, 25))
    expect(late.status).toBe('behind')
    expect(late.behind).toBe(5)
  })

  it('estimates finish dates from your pace', () => {
    const l0 = sample()
    const { learning: l, id } = saveCourse(l0, courseFields(l0.subjects[0].id), NOW)
    const c = l.courses.find((x) => x.id === id)
    const rows = moduleRows(l, c)
    const e = scheduleEstimate(c, rows, rows[1], '2026-11-15', NOW)
    // 4 items in 30 days; 1 left here → 8 days; 2 left in all → 15 days.
    expect(e.moduleBy).toBe('2026-12-23')
    expect(e.courseBy).toBe('2026-12-30')
    expect(e.early).toBe(28)
    expect(scheduleEstimate(c, rows, rows[1], '2026-12-20', NOW)).toBe(null) // hasn't started yet
  })

  it('lets you tick items by hand except exams, and checks the form', () => {
    const l0 = sample()
    const { learning: l, id } = saveCourse(l0, courseFields(l0.subjects[0].id), NOW)
    const c = l.courses.find((x) => x.id === id)
    const m = c.modules[2]
    const ticked = toggleItem(l, id, m.id, m.items[0].id)
    expect(ticked.courses[0].modules[2].items[0].done).toBe(true)
    const exam = c.modules[1].items[3]
    expect(toggleItem(l, id, c.modules[1].id, exam.id).courses[0].modules[1].items[3].done).toBe(false)
    expect(courseProblem({ name: '', subjectId: 'x' })).toMatch(/name/)
    expect(courseProblem({ name: 'A', subjectId: 'x', modules: [{ title: ' ' }] })).toMatch(/module/)
    expect(courseProblem({ name: 'A', subjectId: 'x', modules: [] })).toBe(null)
    expect(removeCourse(l, id).courses).toHaveLength(0)
  })

  it('keeps courses when saved data is cleaned, clearing links to removed things', () => {
    const base = startingLearning()
    const subjectId = base.subjects[0].id
    const raw = { ...base, courses: [{ id: 'k1', name: 'Kept', subjectId, modules: [{ id: 'm1', title: 'One', target: 'bad', items: [{ id: 'i1', kind: 'exam', examId: 'gone', done: true }, { id: 'i2', kind: 'weird', label: 'Thing' }] }] }, { id: 'k2', name: 'Orphan', subjectId: 'nope', modules: [] }] }
    const l = normalizeLearning(raw)
    expect(l.courses).toHaveLength(1)
    const m = l.courses[0].modules[0]
    expect(m.target).toBe(null)
    expect(m.items[0]).toMatchObject({ kind: 'exam', examId: null, done: false })
    expect(m.items[1]).toMatchObject({ kind: 'other', label: 'Thing' })
    expect(l.courses[0].passMark).toBe(70)
    expect(normalizeLearning(startingLearning()).courses).toEqual([])
  })

  it('gives the Home line and is found by search', () => {
    const l0 = sample()
    const { learning: l } = saveCourse(l0, courseFields(l0.subjects[0].id), NOW)
    expect(courseLine(l, NOW)).toMatchObject({ name: 'Test course', n: 2, of: 3, due: '2027-01-20' })
    const hits = searchLearning(l, ['module', 'two'])
    expect(hits.some((h) => h.kind === 'course' && h.title === '2. Module two')).toBe(true)
  })
})
