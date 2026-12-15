import { describe, it, expect } from 'vitest'
import { startingLearning, normalizeLearning, saveTopic, searchLearning } from './learning'
import {
  saveQuestion, removeQuestion, questionProblem, autoMark, answerText, matchingQuestions, pickQuestions, saveExam, startExam,
  startAttempt, patchItem, needsMarking, finishAttempt, secondsLeft, questionStats, weakestTopics, resultScore, resultByTopic,
  previousResult, cardsFromMisses,
} from './exams'

const NOW = new Date('2026-12-15T10:00:00')
const later = (min) => new Date(NOW.getTime() + min * 60000)
const fixed = () => 0.5 // a steady "random" for tests

function bank() {
  let l = startingLearning()
  const anat = l.subjects.find((s) => s.name === 'Anatomy')
  let r = saveTopic(l, { subjectId: anat.id, name: 'Test bones' }, NOW)
  l = r.learning
  const bones = r.id
  r = saveTopic(l, { subjectId: anat.id, name: 'Test joints' }, NOW)
  l = r.learning
  const joints = r.id
  const add = (f) => {
    const x = saveQuestion(l, { subjectId: anat.id, ...f }, NOW)
    l = x.learning
    return x.id
  }
  const q = {
    mcq: add({ topicId: bones, type: 'mcq', prompt: 'Test MCQ?', choices: ['A1', '', 'B2', 'C3'], answer: 2 }),
    tf: add({ topicId: bones, type: 'tf', prompt: 'Test TF?', answer: true }),
    short: add({ topicId: joints, type: 'short', prompt: 'Test short?', answer: 'model words', explanation: 'Because.' }),
    calc: add({ topicId: joints, type: 'calc', prompt: 'Test calc?', answer: 2, unit: 'atm', tolerance: 0.1 }),
  }
  return { l, anat, bones, joints, q }
}

describe('exams (Step 113)', () => {
  it('saves questions with codes, drops empty choices and survives cleaning', () => {
    const { l, q } = bank()
    expect(l.questions.map((x) => x.code)).toEqual(['Q-ANAT-001', 'Q-ANAT-002', 'Q-ANAT-003', 'Q-ANAT-004'])
    const mcq = l.questions.find((x) => x.id === q.mcq)
    expect(mcq.choices).toEqual(['A1', 'B2', 'C3'])
    expect(answerText(mcq)).toBe('B2')
    expect(answerText(l.questions.find((x) => x.id === q.calc))).toBe('2 atm')
    expect(normalizeLearning(JSON.parse(JSON.stringify(l))).questions).toHaveLength(4)
    expect(questionProblem({ type: 'mcq', prompt: 'x', choices: ['a'], answer: 0 })).toMatch(/two choices/)
    expect(questionProblem({ type: 'calc', prompt: 'x', answer: 'abc' })).toMatch(/number/)
    expect(removeQuestion(l, q.tf).questions).toHaveLength(3)
  })

  it('marks answers: choices, true/false, calculations within tolerance, short answers by you', () => {
    const { l, q } = bank()
    const get = (id) => l.questions.find((x) => x.id === id)
    expect(autoMark(get(q.mcq), 1)).toBe(true)
    expect(autoMark(get(q.mcq), 0)).toBe(false)
    expect(autoMark(get(q.tf), true)).toBe(true)
    expect(autoMark(get(q.calc), '2.08')).toBe(true)
    expect(autoMark(get(q.calc), '2.2')).toBe(false)
    expect(autoMark(get(q.short), 'anything')).toBe(null)
    expect(autoMark(get(q.short), '')).toBe(false)
  })

  it('builds an exam from subjects, topics and types', () => {
    const { l, anat, bones } = bank()
    expect(matchingQuestions(l, { subjectIds: [anat.id] })).toHaveLength(4)
    expect(matchingQuestions(l, { topicIds: [bones] })).toHaveLength(2)
    expect(matchingQuestions(l, { types: ['short', 'calc'] })).toHaveLength(2)
    expect(pickQuestions(l, { subjectIds: [anat.id], count: 3 }, fixed)).toHaveLength(3)
    const s = saveExam(l, { name: 'Test unit exam', subjectIds: [anat.id], count: 4, minutes: 30 })
    expect(s.learning.exams[0]).toMatchObject({ name: 'Test unit exam', count: 4, minutes: 30, mode: 'exam', shuffle: true })
  })

  it('takes an exam, marks short answers, saves the result and logs time', () => {
    const { l: base, anat, q } = bank()
    let l = startExam(base, { name: 'Test exam', subjectIds: [anat.id], count: 4, minutes: 20, shuffle: false }, NOW, fixed)
    expect(l.attempt.items).toHaveLength(4)
    expect(secondsLeft(l.attempt, later(5))).toBe(15 * 60)
    const idx = (id) => l.attempt.items.findIndex((it) => it.questionId === id)
    l = patchItem(l, idx(q.mcq), { response: 1 })
    l = patchItem(l, idx(q.tf), { response: false })
    l = patchItem(l, idx(q.calc), { response: '2.05' })
    l = patchItem(l, idx(q.short), { response: 'model words' })
    expect(needsMarking(l)).toHaveLength(1)
    l = patchItem(l, idx(q.short), { mark: true })
    expect(needsMarking(l)).toHaveLength(0)
    const done = finishAttempt(l, later(12))
    l = done.learning
    expect(l.attempt).toBe(null)
    const r = l.results[0]
    expect(resultScore(r)).toBe(75)
    expect(r.seconds).toBe(12 * 60)
    expect(l.sessions.at(-1)).toMatchObject({ subjectId: anat.id, minutes: 12 })
    expect(questionStats(l).get(q.tf)).toMatchObject({ asked: 1, correct: 0, pct: 0 })
    expect(resultByTopic(l, r).map((t) => [t.name, t.correct, t.total])).toEqual([['Test bones', 1, 2], ['Test joints', 2, 2]])
    expect(normalizeLearning(JSON.parse(JSON.stringify(l))).results).toHaveLength(1)
  })

  it('finds weak topics, compares attempts and makes flashcards from misses', () => {
    const { l: base, anat, q } = bank()
    let l = base
    for (const [i, tfAnswer] of [[0, false], [1, false]]) {
      l = startAttempt(l, { name: 'Test repeat', questions: l.questions.filter((x) => x.type === 'tf' || x.type === 'mcq'), shuffle: false }, later(i * 60))
      l = patchItem(l, 0, { response: 1 })
      l = patchItem(l, 1, { response: tfAnswer })
      l = finishAttempt(l, later(i * 60 + 5)).learning
    }
    const weak = weakestTopics(l)
    expect(weak[0]).toMatchObject({ code: 'ANAT-01', asked: 4, correct: 2, pct: 50 })
    expect(previousResult(l, l.results[1]).id).toBe(l.results[0].id)
    const made = cardsFromMisses(l, l.results[1].id, NOW)
    expect(made.count).toBe(1)
    expect(made.learning.cards[0]).toMatchObject({ front: 'Test TF?', back: 'True', origin: `q:${q.tf}`, subjectId: anat.id })
    expect(cardsFromMisses(made.learning, l.results[1].id, NOW).count).toBe(0)
    // Weakest first puts the question you keep missing ahead.
    expect(pickQuestions(l, { subjectIds: [anat.id], count: 1, weakestFirst: true, types: ['tf', 'mcq'] }, fixed)[0].id).toBe(q.tf)
  })

  it('search finds questions', () => {
    const { l } = bank()
    expect(searchLearning(l, ['test', 'calc']).map((h) => h.kind)).toContain('question')
  })
})
