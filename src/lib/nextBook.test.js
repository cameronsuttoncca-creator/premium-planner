import { describe, expect, it } from 'vitest'
import { applyBooksImport, bookFields, bookGenres, normalizeBooks, parseBooksFile, planBooksImport } from './books'
import { besides, genreWords, nextBooks, seriesOf, shortTitle } from './nextBook'
import { answer } from './jarvis/commands'

// Made-up books.
let id = 0
const book = (title, status, more = {}) => ({ id: `n${++id}`, title, author: 'A. Writer', status, progress: 0, rating: null, finishedOn: null, notes: '', isbn: '', cover: '', genre: '', pages: null, skip: false, createdAt: `2026-01-${String((id % 28) + 1).padStart(2, '0')}T12:00:00.000Z`, ...more })
const done = (title, day, more = {}) => book(title, 'finished', { finishedOn: day, rating: 5, genre: 'Mystery', pages: 300, ...more })
const titles = (r) => r.list.map((x) => x.book.title)

describe('what to read next (Step 282)', () => {
  it('reads the series out of a title', () => {
    expect(seriesOf('Low Tide (Harbour Lights, #2)')).toEqual({ name: 'Harbour Lights', n: 2 })
    expect(seriesOf('Low Tide (Harbour Lights #2.5)')).toEqual({ name: 'Harbour Lights', n: 2.5 })
    expect(seriesOf('Low Tide (a novel)')).toBeNull()
    expect(shortTitle('Low Tide (Harbour Lights, #2)')).toBe('Low Tide')
    expect(shortTitle('Low Tide (a novel)')).toBe('Low Tide (a novel)')
    expect(genreWords('YA Fantasy')).toBe('YA fantasy')
  })

  it('puts the next book of a series you liked first, and says why', () => {
    const items = [done('First Light (Harbour Lights, #1)', '2026-02-01'), book('Far Away', 'want', { author: 'Z. Other', genre: 'Science' }), book('Low Tide (Harbour Lights, #2)', 'want', { genre: 'Mystery', pages: 310 }), book('High Water (Harbour Lights, #3)', 'want', { genre: 'Mystery' })]
    const { list, why } = nextBooks(items)
    expect(why).toBe('')
    expect(titles({ list })).toEqual(['Low Tide (Harbour Lights, #2)', 'Far Away']) // #3 waits for #2
    expect(list[0].yes[0]).toBe('It’s book 2 of Harbour Lights. You gave book 1 five stars.')
    expect(list[1].yes).toEqual([`It’s been on your list since January 2026.`])
  })

  it('counts a series you didn’t like, or haven’t begun, against a book', () => {
    const bad = nextBooks([done('One (Dull Days, #1)', '2026-02-01', { rating: 2 }), book('Two (Dull Days, #2)', 'want')]).list[0]
    expect(bad.no).toEqual(['It’s book 2 of Dull Days. You gave book 1 two stars.'])
    const late = nextBooks([book('Two (Not Begun, #2)', 'want', { author: 'New' })]).list[0]
    expect(late.no).toEqual(['It’s book 2 of Not Begun, and you haven’t finished the ones before it.'])
    expect(late.score).toBeLessThan(0)
  })

  it('knows the series you are in the middle of', () => {
    const open = nextBooks([book('One (Now, #1)', 'reading'), book('Two (Now, #2)', 'want')]).list[0]
    expect(open.yes[0]).toBe('It comes after One, which you’re reading.')
  })

  it('warns about a long book, and knows your usual length and genre', () => {
    const read = [1, 2, 3, 4].map((n) => done(`Case ${n}`, `2026-02-0${n}`, { author: `Author ${n}` }))
    const [long] = nextBooks([...read, book('Doorstop', 'want', { author: 'New', genre: 'Mystery', pages: 1200 })]).list
    expect(long.yes).toEqual(['4 of your last 4 books were mystery.'])
    expect(long.no).toEqual(['It’s long: 1,200 pages. Your recent books run about 300.'])
    const [usual] = nextBooks([...read, book('Fits', 'want', { author: 'New', pages: 290 })]).list
    expect(usual.yes).toContain('At 290 pages, it’s about your usual length.')
  })

  it('offers something short, a change, or what has waited longest', () => {
    const read = [1, 2, 3].map((n) => done(`Case ${n}`, `2026-02-0${n}`))
    const items = [...read, book('Slim', 'want', { pages: 140, genre: 'Mystery' }), book('Tiny Tale', 'want', { pages: 20 }), book('Stars', 'want', { pages: 500, genre: 'Science' }), book('Old', 'want', { createdAt: '2020-03-05T12:00:00.000Z' })]
    expect(titles(nextBooks(items, 'short'))).toEqual(['Slim'])
    expect(titles(nextBooks(items, 'change'))).toEqual(['Stars'])
    expect(nextBooks(items, 'change').list[0].yes[1]).toBe('3 of your last 3 books were mystery. This is science.')
    expect(nextBooks(items, 'longest').list[0]).toMatchObject({ book: { title: 'Old' }, yes: ['It’s been on your list since March 2020.', 'You’ve finished three books by A. Writer.'] })
  })

  it('says what is missing when there is nothing to suggest', () => {
    const read = done('Case', '2026-02-01')
    expect(nextBooks([read]).why).toBe('none')
    expect(nextBooks([read, book('No', 'want', { skip: true }), book('Untitled (Later, #9)', 'want')]).why).toBe('passed')
    expect(nextBooks([read, book('Plain', 'want')], 'short').why).toBe('pages')
    expect(nextBooks([read, book('Plain', 'want', { pages: 900 })], 'short').why).toBe('fit')
    expect(nextBooks([read, book('Plain', 'want')], 'change').why).toBe('genres')
  })

  it('stands three others beside a pick, never the pick itself', () => {
    const items = [done('Case', '2026-02-01'), ...['A', 'B', 'C', 'D', 'E'].map((t) => book(t, 'want', { pages: 200, genre: t === 'E' ? 'Science' : 'Mystery' }))]
    const pick = nextBooks(items).list[0].book.id
    const beside = besides(items, 'best', pick).map((x) => x.book.id)
    expect(new Set(beside).size).toBe(3)
    expect(beside).not.toContain(pick)
    expect(besides(items.slice(0, 2), 'best', items[1].id)).toEqual([])
  })

  it('keeps genre, pages and “don’t suggest” with a book, and drops bad ones', () => {
    expect(bookFields({ title: 'T', status: 'want', genre: ' Mystery ', pages: '320', skip: true })).toMatchObject({ genre: 'Mystery', pages: 320, skip: true })
    expect(bookFields({ title: 'T', status: 'want', pages: 'many' })).toMatchObject({ genre: '', pages: null, skip: false })
    expect(normalizeBooks({ items: [{ id: 'a', title: 'T', status: 'want' }] }).items[0]).toMatchObject({ genre: '', pages: null, skip: false })
    expect(bookGenres([book('a', 'want', { genre: 'B' }), book('b', 'want', { genre: 'A' }), book('c', 'want', { genre: 'A' })])).toEqual(['A', 'B'])
  })

  it('an import adds genres and pages to books already here and changes nothing else', () => {
    const books = normalizeBooks({ items: [{ ...done('Case', '2026-02-01', { genre: '', pages: null }), notes: 'Mine', rating: 4 }] })
    const file = parseBooksFile(JSON.stringify({ app: 'premium-planner', kind: 'books', books: [{ title: 'case', author: 'A. Writer', genre: 'Mystery', pages: 250 }] }))
    const next = applyBooksImport(books, planBooksImport(books, file))
    expect(next.items).toEqual([{ ...books.items[0], genre: 'Mystery', pages: 250 }])
  })

  it('JARVIS suggests the same book as the page', () => {
    const items = [done('First Light (Harbour Lights, #1)', '2026-02-01'), book('Far Away', 'want', { author: 'Z. Other' }), book('Low Tide (Harbour Lights, #2)', 'want')]
    const said = answer('What should I read next?', { data: { books: { items, goals: {}, days: [] } }, now: new Date('2026-03-01T12:00:00'), places: [], name: '', parts: [], last: null })
    expect(said.say.join(' ')).toBe('No book is on the go. I suggest Low Tide (Harbour Lights, #2). It’s book 2 of Harbour Lights. You gave book 1 five stars.')
  })
})
