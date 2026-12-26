import { describe, expect, it } from 'vitest'
import { dateSlip, studyTrail, tallyBundles } from './journalLife'

describe('tallyBundles', () => {
  it('groups strokes in fives', () => {
    expect(tallyBundles(28)).toEqual([5, 5, 5, 5, 5, 3])
    expect(tallyBundles(5)).toEqual([5])
    expect(tallyBundles(100)).toHaveLength(20)
  })
  it('draws nothing for no number, zero, part numbers or more than 100', () => {
    for (const n of [undefined, null, 0, -3, 2.5, 101]) expect(tallyBundles(n)).toEqual([])
  })
})

describe('dateSlip', () => {
  const book = (id, finishedOn, status = 'finished') => ({ id, title: id, status, finishedOn })
  it('holds the year\'s finished books, oldest first, with empty places up to the goal', () => {
    const books = [book('late', '2026-11-06'), book('early', '2026-03-08'), book('last year', '2025-12-30'), book('open', undefined, 'reading'), book('no date', undefined)]
    const slip = dateSlip(books, '2026', 12)
    expect(slip).toHaveLength(12)
    expect(slip.slice(0, 3).map((b) => b?.id)).toEqual(['early', 'late', undefined])
  })
  it('has an even number of places, at least 6 and at most 24', () => {
    expect(dateSlip([], '2026', null)).toEqual(Array(6).fill(null))
    expect(dateSlip([], '2026', 9)).toHaveLength(10)
    const many = Array.from({ length: 30 }, (_, i) => book(`b${i}`, `2026-01-${String(i + 1).padStart(2, '0')}`))
    const slip = dateSlip(many, '2026', 52)
    expect(slip).toHaveLength(24)
    expect(slip[0].id).toBe('b6')
  })
})

describe('studyTrail', () => {
  const chapters = [{ n: 1 }, { n: 2 }]
  const exams = [{ id: 'x1' }]
  const items = [{ id: 'a', chapter: 1 }, { id: 'b', chapter: 1 }, { id: 'c', chapter: 2 }]
  it('marks what is finished or skipped, and the first stop that is not', () => {
    const trail = studyTrail(chapters, exams, items, { a: { done: '2026-12-01' }, b: { skip: true } })
    expect(trail.map((s) => [s.name, s.done, s.here])).toEqual([['1', true, false], ['2', false, true], ['Test 1', false, false]])
  })
  it('has no "you are here" once everything is done', () => {
    const done = { done: '2026-12-01' }
    expect(studyTrail(chapters, exams, items, { a: done, b: done, c: done, x1: done }).some((s) => s.here)).toBe(false)
  })
})
