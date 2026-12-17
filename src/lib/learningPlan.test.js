import { describe, expect, it } from 'vitest'
import { normalizeLearning } from './learning'
import { applyLearningPlan, parseLearningPlanFile, planLearningPlan, PLAN_KIND } from './learningPlan'
import { itemProgress } from './courses'

const now = new Date('2026-12-17T12:00:00')
const file = (extra = {}) =>
  JSON.stringify({
    kind: PLAN_KIND,
    version: 1,
    category: { name: 'Test Prep' },
    subject: { name: 'Test Exam', scope: 'A made-up exam' },
    topics: [
      { key: 'a', name: 'Test Words' },
      { key: 'b', name: 'Test Numbers' },
    ],
    source: { title: 'Test Guide', totalPages: 100, chapters: [{ num: 1, title: 'Words', startPage: 1, endPage: 40, topic: 'a' }, { num: 2, title: 'Numbers', startPage: 41, endPage: 90, topic: 'b' }] },
    course: {
      name: 'Test Exam Plan',
      goal: 'Pass',
      modules: [
        { title: 'Words', items: [{ kind: 'reading', fromPage: 1, toPage: 40 }, { kind: 'deck', topic: 'a' }, { kind: 'other', label: 'Practice set' }] },
        { title: 'Numbers', items: [{ kind: 'reading', fromPage: 41, toPage: 90 }, { kind: 'notes', label: 'Write notes' }, { kind: 'deck', topic: 'nope' }, { kind: 'notes', note: 'n1' }] },
      ],
    },
    notes: [{ key: 'n1', title: 'Test summary', topic: 'a', pages: '1–40', layout: 'cornell', blocks: [{ type: 'h2', text: 'Big idea' }, { type: 'def', term: 'Test term', text: 'A meaning', page: 3 }, { type: 'table', rows: [['A', 'B']] }, { type: 'image', text: 'no' }], cues: ['What is the big idea?'], summary: 'Short.' }],
    ...extra,
  })

describe('learning plan import', () => {
  it('refuses files that are not plans', () => {
    expect(parseLearningPlanFile('nope').error).toMatch(/valid JSON/)
    expect(parseLearningPlanFile('{"kind":"other"}').error).toMatch(/isn’t a learning plan/)
    expect(parseLearningPlanFile(JSON.stringify({ kind: PLAN_KIND, category: { name: 'x' } })).error).toMatch(/subject/)
  })

  it('adds a category, subject, topics, a textbook with chapters and a linked course', () => {
    const plan = parseLearningPlanFile(file())
    const start = normalizeLearning(null)
    expect(planLearningPlan(start, plan)).toMatchObject({ newCategory: true, newSubject: true, newTopics: 2, newSource: true, chapters: 2, newNotes: 1, newCourse: true, modules: 2 })
    const l = applyLearningPlan(start, plan, now)
    const sub = l.subjects.find((s) => s.name === 'Test Exam')
    const topics = l.topics.filter((t) => t.subjectId === sub.id)
    expect(topics.map((t) => t.name)).toEqual(['Test Words', 'Test Numbers'])
    const src = l.sources.find((s) => s.title === 'Test Guide')
    expect(src.subjectIds).toEqual([sub.id])
    expect(src.chapters.map((c) => [c.title, c.startPage, c.endPage, c.topicId])).toEqual([
      ['Words', 1, 40, topics[0].id],
      ['Numbers', 41, 90, topics[1].id],
    ])
    const course = l.courses.find((c) => c.name === 'Test Exam Plan')
    expect(course.subjectId).toBe(sub.id)
    const [m1, m2] = course.modules
    expect(m1.items.map((it) => it.kind)).toEqual(['reading', 'deck', 'other'])
    expect(m1.items[0]).toMatchObject({ sourceId: src.id, fromPage: 1, toPage: 40 })
    expect(m1.items[1].topicId).toBe(topics[0].id)
    expect(m2.items[1]).toMatchObject({ kind: 'other', label: 'Write notes' })
    expect(m2.items[2].topicId).toBeNull() // an unknown topic key becomes the whole subject's deck
    expect(itemProgress(l, course, m1.items[0]).name).toBe('Test Guide, pp. 1–40')
    const note = l.notes.find((n) => n.title === 'Test summary')
    expect(note).toMatchObject({ subjectId: sub.id, topicId: topics[0].id, sourceId: src.id, pages: '1–40', layout: 'cornell', summary: 'Short.' })
    expect(note.blocks.map((b) => b.type)).toEqual(['h2', 'def', 'table'])
    expect(note.blocks[1]).toMatchObject({ term: 'Test term', page: '3' })
    expect(note.cues.map((c) => c.text)).toEqual(['What is the big idea?'])
    expect(m2.items[3]).toMatchObject({ kind: 'notes', noteId: note.id })
    expect(itemProgress(l, course, m2.items[3]).done).toBe(true) // the note has writing, so its item ticks itself
  })

  it('only adds: importing again reuses everything and skips the course', () => {
    const plan = parseLearningPlanFile(file())
    const once = applyLearningPlan(normalizeLearning(null), plan, now)
    expect(planLearningPlan(once, plan)).toMatchObject({ newCategory: false, newSubject: false, newTopics: 0, oldTopics: 2, newSource: false, newNotes: 0, oldNotes: 1, newCourse: false })
    const twice = applyLearningPlan(once, plan, now)
    expect(twice.subjects.length).toBe(once.subjects.length)
    expect(twice.topics.length).toBe(once.topics.length)
    expect(twice.sources.length).toBe(once.sources.length)
    expect(twice.courses.length).toBe(1)
    expect(twice.notes.length).toBe(1)
  })

  it('adds practice questions and a saved exam, linked from the course, without doubling them', () => {
    const extra = {
      questions: [
        { topic: 'a', type: 'mcq', level: 'easy', prompt: 'Test word most nearly means', choices: ['one', 'two', 'three', 'four'], answer: 2, explanation: 'Because.' },
        { topic: 'b', type: 'tf', prompt: 'Two plus two is four.', answer: true },
        { type: 'mcq', prompt: 'Broken: no choices', choices: [], answer: 0 },
      ],
      exams: [{ key: 'e1', name: 'Test Words practice', topics: ['a'], count: 40, mode: 'practice' }],
    }
    const base = JSON.parse(file(extra))
    base.course.modules[0].items.push({ kind: 'exam', label: 'Practice exam', exam: 'e1' }, { kind: 'exam', label: 'Unknown', exam: 'zz' })
    const plan = parseLearningPlanFile(JSON.stringify(base))
    expect(plan.questions.length).toBe(2) // the broken one is dropped
    const start = normalizeLearning(null)
    expect(planLearningPlan(start, plan)).toMatchObject({ newQuestions: 2, oldQuestions: 0, newExams: 1 })
    const l = applyLearningPlan(start, plan, now)
    const sub = l.subjects.find((s) => s.name === 'Test Exam')
    const words = l.topics.find((t) => t.name === 'Test Words')
    expect(l.questions.map((q) => [q.type, q.level, q.topicId === words.id, q.subjectId === sub.id])).toEqual([
      ['mcq', 'easy', true, true],
      ['tf', 'med', false, true],
    ])
    expect(l.questions[0]).toMatchObject({ choices: ['one', 'two', 'three', 'four'], answer: 2, explanation: 'Because.' })
    expect(l.questions[0].code).toMatch(/^Q-/)
    const exam = l.exams.find((e) => e.name === 'Test Words practice')
    expect(exam).toMatchObject({ subjectIds: [sub.id], topicIds: [words.id], count: 40, mode: 'practice' })
    const items = l.courses[0].modules[0].items
    expect(items[3]).toMatchObject({ kind: 'exam', examId: exam.id, label: 'Practice exam' })
    expect(items[4]).toMatchObject({ kind: 'other', label: 'Unknown' })
    expect(planLearningPlan(l, plan)).toMatchObject({ newQuestions: 0, oldQuestions: 2, newExams: 0 })
    const twice = applyLearningPlan(l, plan, now)
    expect(twice.questions.length).toBe(2)
    expect(twice.exams.length).toBe(1)
  })

  it('adds subtopics, and moves earlier questions and exams into them when a later plan splits a topic', () => {
    const q = (prompt) => ({ topic: 'b', type: 'mcq', level: 'easy', prompt, choices: ['1', '2', '3', '4'], answer: 0 })
    // First plan: questions and an exam on the top-level topic.
    const first = parseLearningPlanFile(file({ questions: [q('Old one?')], exams: [{ key: 'e', name: 'Numbers practice', topics: ['b'], count: 5 }] }))
    const l1 = applyLearningPlan(normalizeLearning(null), first, now)
    const numbers = l1.topics.find((t) => t.name === 'Test Numbers')
    // Later plan: the same question now belongs to a subtopic, plus a second subtopic and a bad parent.
    const extra = {
      topics: [
        { key: 'a', name: 'Test Words' },
        { key: 'b', name: 'Test Numbers' },
        { key: 'b1', name: 'Counting', parent: 'b' },
        { key: 'b2', name: 'Shapes', parent: 'b' },
        { key: 'x', name: 'Loose', parent: 'nope' },
      ],
      questions: [{ ...q('Old one?'), topic: 'b1' }, { ...q('Shape one?'), topic: 'b2' }],
      exams: [{ key: 'e', name: 'Numbers practice', topics: ['b1'], count: 5 }, { key: 'e2', name: 'Shapes practice', topics: ['b2'], count: 5 }],
    }
    const second = parseLearningPlanFile(file(extra))
    expect(second.topics.find((t) => t.key === 'x').parent).toBeNull()
    expect(planLearningPlan(l1, second)).toMatchObject({ newTopics: 3, oldTopics: 2, newQuestions: 1, oldQuestions: 1, newExams: 1 })
    const l2 = applyLearningPlan(l1, second, now)
    const counting = l2.topics.find((t) => t.name === 'Counting')
    const shapes = l2.topics.find((t) => t.name === 'Shapes')
    expect(counting.parentId).toBe(numbers.id)
    expect(shapes.parentId).toBe(numbers.id)
    expect(l2.topics.find((t) => t.name === 'Loose').parentId).toBeNull()
    expect(l2.questions.find((x) => x.prompt === 'Old one?').topicId).toBe(counting.id)
    expect(l2.questions.find((x) => x.prompt === 'Shape one?').topicId).toBe(shapes.id)
    expect(l2.exams.find((e) => e.name === 'Numbers practice').topicIds).toEqual([counting.id])
    expect(l2.exams.find((e) => e.name === 'Shapes practice').topicIds).toEqual([shapes.id])
    // Running it again changes nothing, and a question moved by hand stays put.
    const moved = { ...l2, questions: l2.questions.map((x) => (x.prompt === 'Old one?' ? { ...x, topicId: shapes.id } : x)) }
    const l3 = applyLearningPlan(moved, second, now)
    expect(l3.topics.length).toBe(l2.topics.length)
    expect(l3.questions.find((x) => x.prompt === 'Old one?').topicId).toBe(shapes.id)
    // An exam the user pointed elsewhere isn't changed.
    const custom = applyLearningPlan({ ...l1, exams: l1.exams.map((e) => ({ ...e, topicIds: [] })) }, second, now)
    expect(custom.exams.find((e) => e.name === 'Numbers practice').topicIds).toEqual([])
  })
})
