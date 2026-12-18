import { describe, expect, it } from 'vitest'
import { startingLearning, normalizeLearning } from './learning'
import { saveScore, setGoal, saveGroups } from './scores'
import { progressSummary, recentActivity, topicPractice } from './progress'

const NOW = new Date(2026, 11, 15, 12)
const text = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.b)).join('')

// A made-up subject with three topics, a few questions and study sessions in two months.
function sample() {
  const l = startingLearning()
  const subjectId = l.subjects[0].id
  const t = (id, num, name, parentId = null) => ({ id, subjectId, parentId, num, name, objectives: [] })
  return normalizeLearning({
    ...l,
    topics: [t('ta', 1, 'Vocabulary'), t('tb', 2, 'Reading'), t('tb1', 1, 'Main idea', 'tb')],
    questions: ['ta', 'tb', 'tb1'].map((topicId, i) => ({ id: `q${i}`, subjectId, topicId, type: 'tf', prompt: `Q${i}`, answer: true })),
    sessions: [
      { id: 's1', subjectId, topicId: 'ta', date: '2026-12-14', minutes: 90, note: '' },
      { id: 's2', subjectId, topicId: null, date: '2026-12-02', minutes: 30, note: '' },
      { id: 's3', subjectId, topicId: null, date: '2026-11-20', minutes: 60, note: '' },
    ],
  })
}
const chapter = (over = {}) => ({ kind: 'chapter', name: 'Practice set', date: '2026-12-10', topicId: 'ta', right: 18, total: 20, groups: [], note: '', ...over })

describe('Progress page (Step 152)', () => {
  it('has nothing to say with no study, scores or reviews', () => {
    const l = normalizeLearning({ ...startingLearning() })
    expect(progressSummary(l, NOW)).toEqual([])
  })

  it('says how this month compares with last month', () => {
    const s = text(progressSummary(sample(), NOW))
    expect(s).toContain('You studied 2 h this month (1 h more than November).')
  })

  it('names the topic at goal and the one furthest under it', () => {
    let l = sample()
    l = saveScore(l, chapter(), NOW) // Vocabulary 90%
    l = saveScore(l, chapter({ topicId: 'tb', right: 12 }), NOW) // Reading 60%
    l = setGoal(setGoal(l, 'ta', 85), 'tb', 85)
    l = saveGroups(l, [{ id: 'g1', name: 'Core', note: '', topicIds: ['ta', 'tb'] }])
    const parts = progressSummary(l, NOW)
    expect(parts).toContainEqual({ b: '75%' })
    expect(text(parts)).toMatch(/^Your Core average is 75% against a 85% goal — Vocabulary is there, Reading needs the most work\. /)
  })

  it('lists sessions and scores together, newest first', () => {
    const l = saveScore(sample(), chapter(), NOW)
    const a = recentActivity(l)
    expect(a.map((x) => [x.date, x.tag])).toEqual([
      ['2026-12-14', 'Study'],
      ['2026-12-10', 'Book'],
      ['2026-12-02', 'Study'],
      ['2026-11-20', 'Study'],
    ])
    expect(a[0].text).toBe(`Studied Vocabulary (${l.subjects[0].name}) · 1 h 30`)
    expect(a[1]).toMatchObject({ text: 'Practice set · 18 of 20 · 90%', pct: 90 })
    expect(recentActivity(l, 2)).toHaveLength(2)
  })

  it("gives a topic page its questions, including its subtopics', and its score against the goal", () => {
    let l = saveScore(sample(), chapter({ topicId: 'tb', right: 15 }), NOW)
    l = setGoal(l, 'tb', 85)
    const p = topicPractice(l, 'tb', NOW)
    expect(p.questionIds.sort()).toEqual(['q1', 'q2'])
    expect(p).toMatchObject({ latest: 75, goal: 85, status: 'below', toGo: 10, scores: 1, cards: 0, due: 0 })
    expect(topicPractice(l, 'ta', NOW)).toMatchObject({ latest: null, goal: null, status: null, questionIds: ['q0'] })
  })
})
