import { describe, expect, it } from 'vitest'
import { bookCounts, bookYear, createBook, filterBooks, normalizeBooks, sortBooks, updateBook } from './books'
import { SCHEMA_VERSION, emptyData, normalizeData } from './storage'

const TODAY = '2026-12-11'
const b = (title, fields = {}) => ({ ...createBook({ title, ...fields }, TODAY), createdAt: fields.createdAt ?? '2026-01-01T00:00:00Z' })

describe('books (Step 84)', () => {
  it('cleans the form: progress only while reading, rating and finish day only when finished', () => {
    const r = createBook({ title: '  The Map Room ', author: ' K. Explorer ', status: 'reading', progress: '62.4', rating: 5 }, TODAY)
    expect(r).toMatchObject({ title: 'The Map Room', author: 'K. Explorer', status: 'reading', progress: 62, rating: null, finishedOn: null })
    const f = updateBook(r, { status: 'finished', rating: 9 }, TODAY)
    expect(f).toMatchObject({ status: 'finished', progress: 100, rating: 5, finishedOn: TODAY })
    const w = updateBook(f, { status: 'want' }, TODAY)
    expect(w).toMatchObject({ progress: null, rating: null, finishedOn: null })
    expect(createBook({ title: 'X', status: 'reading', progress: 140 }, TODAY).progress).toBe(100)
    expect(createBook({ title: 'X', status: 'odd' }, TODAY).status).toBe('want')
  })

  it('keeps good saved books and goals, drops the rest', () => {
    const books = normalizeBooks({
      items: [{ id: 'a', title: 'A', status: 'finished', finishedOn: '2026-03-02', rating: 4 }, { id: 'a', title: 'Dup' }, { id: 'b', title: ' ' }, null],
      goals: { 2026: '12', 2025: 0, nope: 5 },
    })
    expect(books.items.map((x) => x.id)).toEqual(['a'])
    expect(books.goals).toEqual({ 2026: 12 })
  })

  it('sorts reading, then finished newest first, then want to read; filters by tab and words', () => {
    const list = [
      b('Want one', { status: 'want', createdAt: '2026-02-01T00:00:00Z' }),
      b('Old finish', { status: 'finished', finishedOn: '2026-01-05' }),
      b('Half', { status: 'reading', progress: 50, author: 'C. Novelist' }),
      b('New finish', { status: 'finished', finishedOn: '2026-11-05', notes: 'lovely harbour scenes' }),
      b('Nearly', { status: 'reading', progress: 90 }),
    ]
    expect(sortBooks(list).map((x) => x.title)).toEqual(['Nearly', 'Half', 'New finish', 'Old finish', 'Want one'])
    expect(filterBooks(list, 'finished').length).toBe(2)
    expect(filterBooks(list, 'all', 'harbour').map((x) => x.title)).toEqual(['New finish'])
    expect(filterBooks(list, 'all', 'novelist').map((x) => x.title)).toEqual(['Half'])
    expect(bookCounts(list)).toEqual({ all: 5, reading: 2, want: 1, finished: 2 })
  })

  it('counts this year against the goal, the average rating and repeat authors', () => {
    const list = [
      b('A', { status: 'finished', finishedOn: '2026-02-01', rating: 5, author: 'G. Poet' }),
      b('B', { status: 'finished', finishedOn: '2026-06-01', rating: 4, author: 'G. Poet' }),
      b('C', { status: 'finished', finishedOn: '2025-06-01', rating: 3, author: 'Z. Other' }),
      b('D', { status: 'reading', progress: 10 }),
    ]
    expect(bookYear(list, { 2026: 12 }, TODAY)).toEqual({
      year: '2026', done: 2, goal: 12, toGo: 10, percent: 17, daysLeft: 20, reading: 1, avgRating: 4, topAuthors: [{ name: 'G. Poet', count: 2 }],
    })
    expect(bookYear([], {}, TODAY)).toMatchObject({ done: 0, goal: null, toGo: null, percent: null, avgRating: null })
  })

  it('saved data version 17 starts older data with an empty reading list', () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(17)
    expect(emptyData().books).toEqual({ items: [], goals: {} })
    expect(normalizeData({ version: 16, tasks: [] }).books).toEqual({ items: [], goals: {} })
  })
})
