import { describe, expect, it } from 'vitest'
import { startingLearning, normalizeLearning } from './learning'
import { saveCourse, itemProgress } from './courses'
import {
  goalTable,
  topicAttempts,
  scoreHistory,
  scoreFigures,
  reviewNext,
  jobChecks,
  saveScore,
  removeScore,
  scoreProblem,
  setGoal,
  saveGroups,
  saveOfficial,
  saveJob,
  blankScoreForm,
  scoreItemInfo,
  goalStatus,
  lastParts,
} from './scores'

const NOW = new Date(2026, 11, 15, 12)

// A made-up subject with four topics (one with a subtopic), some questions and one app result.
function sample() {
  const l = startingLearning()
  const subjectId = l.subjects[0].id
  const t = (id, num, name, parentId = null) => ({ id, subjectId, parentId, num, name, objectives: [] })
  return normalizeLearning({
    ...l,
    topics: [t('ta', 1, 'Vocabulary'), t('tb', 2, 'Reading'), t('tc', 3, 'Math'), t('tc1', 1, 'Shapes', 'tc'), t('td', 4, 'Tools')],
    questions: ['ta', 'ta', 'ta', 'ta', 'tb'].map((topicId, i) => ({ id: `q${i}`, subjectId, topicId, type: 'tf', prompt: `Q${i}`, answer: true })),
    results: [{ id: 'r1', name: 'Vocab quiz', examId: null, mode: 'exam', date: '2026-12-10', finishedAt: '2026-12-10T10:00:00Z', seconds: 60, items: [0, 1, 2, 3, 4].map((i) => ({ questionId: `q${i}`, response: true, correct: i !== 1 })) }],
    notes: [{ id: 'n1', subjectId, topicId: 'tc1', title: 'Shapes notes', layout: 'blocks', blocks: [{ id: 'h1', type: 'h2', text: 'Area and volume' }, { id: 'x', type: 'text', text: 'writing' }], cues: [], summary: '' }],
    exams: [{ id: 'e1', name: 'Shapes practice exam', subjectIds: [subjectId], topicIds: ['tc1'], count: 10, types: [], mode: 'practice', minutes: 0, shuffle: true }],
  })
}

const chapter = (over = {}) => ({ kind: 'chapter', name: 'Ch 8 practice questions', date: '2026-12-14', topicId: 'tc1', right: 31, total: 40, groups: [{ name: 'Angles', total: 10, missed: 2 }, { name: 'Area & volume', total: 12, missed: 5 }], note: '', ...over })

describe('Score tracking (Step 146)', () => {
  it('starts empty and keeps logged scores through cleaning', () => {
    const l = sample()
    expect(l.scores).toEqual([])
    const next = normalizeLearning(saveScore(l, chapter(), NOW))
    expect(next.scores).toHaveLength(1)
    expect(next.scores[0]).toMatchObject({ kind: 'chapter', right: 31, total: 40, topicId: 'tc1' })
    expect(next.scores[0].groups.map((g) => g.missed)).toEqual([2, 5])
  })

  it('drops broken scores when cleaning: no total, right above total, bad date', () => {
    const l = sample()
    const bad = normalizeLearning({ ...l, scores: [{ id: 'a', kind: 'chapter', date: '2026-12-01', right: 3, total: 0 }, { id: 'b', kind: 'chapter', date: 'nope', right: 1, total: 2 }, { id: 'c', kind: 'outside', date: '2026-12-01', right: 9, total: 5 }] })
    expect(bad.scores).toHaveLength(1)
    expect(bad.scores[0]).toMatchObject({ id: 'c', right: 5, total: 5 }) // right capped at the total
  })

  it('checks the form before saving', () => {
    expect(scoreProblem(chapter({ total: '' }))).toMatch(/how many questions/)
    expect(scoreProblem(chapter({ right: 41 }))).toMatch(/between 0 and 40/)
    expect(scoreProblem(chapter({ groups: [{ name: 'Angles', total: 3, missed: 4 }] }))).toMatch(/can't miss more than 3/)
    expect(scoreProblem({ kind: 'full', date: '2026-12-01', parts: [] })).toMatch(/at least one/)
    expect(scoreProblem(chapter())).toBe('')
  })

  it('mixes app results and book scores per topic, counting subtopics on the parent', () => {
    let l = saveScore(sample(), chapter(), NOW)
    l = saveScore(l, chapter({ kind: 'outside', name: 'Website quiz', date: '2026-12-05', topicId: 'tc', right: 18, total: 20, groups: [] }), NOW)
    const math = topicAttempts(l, 'tc')
    expect(math.map((a) => [a.kind, a.pct])).toEqual([['outside', 90], ['book', 78]])
    const vocab = topicAttempts(l, 'ta')
    expect(vocab).toEqual([expect.objectContaining({ kind: 'app', pct: 75, right: 3, total: 4 })]) // 4 vocabulary questions, 3 right
    expect(topicAttempts(l, 'tb')).toEqual([]) // only 1 reading question asked: too few to count
  })

  it('builds the goal table in groups with latest, best, status and averages', () => {
    let l = saveScore(sample(), chapter(), NOW)
    l = saveScore(l, chapter({ date: '2026-12-01', right: 35, total: 40, groups: [] }), NOW)
    l = setGoal(setGoal(setGoal(l, 'ta', 85), 'tc', 85), 'td', 75)
    l = normalizeLearning(saveGroups(l, [{ name: 'Core', topicIds: ['ta', 'tc'] }]))
    const table = goalTable(l)
    expect(table.map((g) => g.group?.name ?? null)).toEqual(['Core', null])
    const [vocab, math] = table[0].rows
    expect([vocab.latest, vocab.goal, vocab.status, vocab.toGo]).toEqual([75, 85, 'below', 10])
    expect([math.latest, math.best, math.status, math.lastKind]).toEqual([78, 88, 'below', 'book'])
    expect(table[0].average).toBe(77) // (75 + 78) / 2, rounded
    expect(table[1].rows.map((r) => [r.name, r.latest])).toEqual([['Tools', null]])
    expect(goalStatus(82, 85)).toBe('close')
    expect(goalStatus(85, 85)).toBe('met')
  })

  it('counts figures and lists history newest first with kinds', () => {
    let l = saveScore(sample(), chapter(), NOW)
    l = saveScore(l, { kind: 'full', name: 'Full test 1', date: '2026-12-12', parts: [{ topicId: 'ta', right: 30, total: 35 }, { topicId: 'tc', right: 21, total: 25 }] }, NOW)
    const h = scoreHistory(l)
    expect(h.map((x) => [x.date, x.kind])).toEqual([['2026-12-14', 'book'], ['2026-12-12', 'book'], ['2026-12-10', 'app']])
    expect(h[1]).toMatchObject({ right: 51, total: 60, pct: 85 })
    expect(scoreHistory(l, 'app')).toHaveLength(1)
    const f = scoreFigures(l)
    expect(f.kinds).toEqual({ app: 1, book: 2, outside: 0 })
    expect(topicAttempts(l, 'ta').map((a) => a.pct)).toEqual([75, 86]) // the full test's part counts on the topic
    expect(removeScore(l, l.scores[0].id).scores).toHaveLength(1)
  })

  it('suggests what to review: the missed group links to the matching note heading, deck and exam', () => {
    const l = setGoal(saveScore(sample(), chapter(), NOW), 'tc', 85)
    const r = reviewNext(l)
    expect(r[0].title).toBe('Area & volume') // 7 of 12 = 58%, the worst
    expect(r[0].level).toBe('high')
    expect(r[0].links.map((x) => x.label)).toEqual(['Shapes notes › Area and volume', 'Shapes practice exam'])
    expect(r.map((x) => x.title)).toContain('Angles') // 80%, under the 85% goal
  })

  it('compares jobs with the latest official results', () => {
    let l = saveOfficial(sample(), { date: '2026-01-10', headline: { label: 'Percentile', value: 60 }, standard: [], lines: [{ label: 'GT', value: 99 }] }, NOW)
    l = saveOfficial(l, { date: '2026-02-20', headline: { label: 'Percentile', value: 72 }, standard: [{ label: 'AR', value: 54 }], lines: [{ label: 'GT', value: 104 }, { label: 'ST', value: 99 }, { label: 'CL', value: 108 }] }, NOW)
    l = saveJob(l, { name: 'Job one', mins: [{ label: 'gt', min: 107 }, { label: 'ST', min: 101 }] })
    l = saveJob(l, { name: 'Job two', mins: [{ label: 'CL', min: 95 }] })
    l = saveJob(l, { name: 'Job three', mins: [{ label: 'XX', min: 50 }] })
    const [one, two, three] = jobChecks(normalizeLearning(l))
    expect(one.checks.map((c) => c.short)).toEqual([3, 2])
    expect(one.meets).toBe(false)
    expect([two.meets, two.spare]).toEqual([true, 13])
    expect(three.known).toBe(false) // no XX score to compare
  })

  it('ticks a course score item when a linked score reaches the pass mark, and spots practice items', () => {
    const l0 = sample()
    const { learning, id } = saveCourse(l0, { name: 'C', subjectId: l0.subjects[0].id, passMark: 70, modules: [{ id: 'm1', title: 'Week 1', items: [{ id: 'i1', kind: 'other', label: "Book's 40 practice questions: do them in the book" }, { id: 'i2', kind: 'deck', topicId: 'tc1' }, { id: 'i3', kind: 'score', topicId: 'tc', scoreKind: 'full', total: null }] }] }, NOW)
    let l = normalizeLearning(learning)
    const c = l.courses.find((x) => x.id === id)
    expect(scoreItemInfo(c.modules[0].items[0])).toEqual({ kind: 'chapter', total: 40, topicId: null })
    expect(scoreItemInfo(c.modules[0].items[2])).toEqual({ kind: 'full', total: null, topicId: 'tc' })
    const form = blankScoreForm(l, { item: c.modules[0].items[0], course: c, moduleId: 'm1', now: NOW })
    expect(form).toMatchObject({ kind: 'chapter', total: 40, topicId: 'tc1', name: "Book's 40 practice questions", date: '2026-12-15' }) // topic guessed from the week's deck
    expect(itemProgress(l, c, c.modules[0].items[0]).done).toBe(false)
    l = normalizeLearning(saveScore(l, { ...form, right: 25 }, NOW)) // 63%
    expect(itemProgress(l, c, c.modules[0].items[0])).toMatchObject({ done: false, best: 63 })
    l = normalizeLearning(saveScore(l, { ...form, right: 31 }, NOW)) // 78%
    expect(itemProgress(l, c, c.modules[0].items[0])).toMatchObject({ done: true, auto: true, best: 78 })
    expect(blankScoreForm(l, { item: c.modules[0].items[0], course: c, moduleId: 'm1', now: NOW }).groups).toEqual([]) // last score on tc1 had no groups
  })

  it('starts a full test with the subtests from goals and groups, then from the last full test', () => {
    let l = normalizeLearning(saveGroups(setGoal(sample(), 'ta', 85), [{ name: 'Core', topicIds: ['tb'] }]))
    expect(lastParts(l).map((p) => p.topicId)).toEqual(['tb', 'ta'])
    l = saveScore(l, { kind: 'full', name: 'T', date: '2026-12-01', parts: [{ topicId: 'td', right: 1, total: 2 }] }, NOW)
    expect(lastParts(l)).toEqual([{ topicId: 'td', label: '', total: 2, right: '' }])
  })

  it('drops a course link when its item is gone', () => {
    const l = sample()
    const out = normalizeLearning({ ...l, scores: [{ ...chapter(), id: 's1', itemRef: { courseId: 'x', moduleId: 'y', itemId: 'z' } }] })
    expect(out.scores[0].itemRef).toBeNull()
  })
})
