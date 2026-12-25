import { describe, expect, it } from 'vitest'
import { applyBooksImport, bookCounts, bookYear, cleanIsbn, coverIdFrom, coverKey, coverSearchUrls, isbnSearchUrl, rememberedCover, createBook, filterBooks, idCoverUrl, isbnCoverUrl, normalizeBooks, parseBooksFile, planBooksImport, sortBooks, updateBook } from './books'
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
    expect(emptyData().books).toEqual({ items: [], goals: {}, days: [] })
    expect(normalizeData({ version: 16, tasks: [] }).books).toEqual({ items: [], goals: {}, days: [] })
  })
})

describe('importing books (Step 89)', () => {
  const file = (books, goals = {}) => JSON.stringify({ app: 'premium-planner', kind: 'books', books, goals })

  it('reads a books file and rejects other files', () => {
    expect(parseBooksFile('nope').error).toMatch(/could not be read/)
    expect(parseBooksFile(JSON.stringify({ app: 'premium-planner', kind: 'travel' })).error).toMatch(/not a Premium Planner books/)
    expect(parseBooksFile(file([])).error).toMatch(/nothing to import/)
    const r = parseBooksFile(
      file(
        [
          { title: 'Test Book One', author: 'A. Writer', status: 'finished', rating: 5, finishedOn: '2026-01-29', notes: 'Loved it', addedOn: '2026-01-27' },
          { title: 'Test Book Two', author: 'B. Writer', status: 'finished', rating: 4 },
          { title: 'Test Book Three', author: 'A. Writer', status: 'reading', progress: 3 },
          { title: 'Test Book Four', author: '', status: 'want', addedOn: 'not a date' },
          { title: '  ', author: 'Nobody' },
          { title: 'test book one', author: 'a. writer', status: 'want' },
        ],
        { 2026: 15 },
      ),
    )
    expect(r.books.map((b) => b.title)).toEqual(['Test Book One', 'Test Book Two', 'Test Book Three', 'Test Book Four'])
    expect(r.books[0]).toMatchObject({ status: 'finished', rating: 5, finishedOn: '2026-01-29', progress: 100, notes: 'Loved it', addedOn: '2026-01-27' })
    expect(r.books[1].finishedOn).toBe(null)
    expect(r.books[2]).toMatchObject({ status: 'reading', progress: 3, rating: null })
    expect(r.books[3].addedOn).toBe(null)
    expect(r.goals).toEqual({ 2026: 15 })
  })

  it('adds new books, updates ones with the same title and author, and keeps the rest', () => {
    const mine = createBook({ title: 'Test Book One', author: 'A. Writer', status: 'want', notes: 'old' }, '2026-12-01')
    const other = createBook({ title: 'Only In The App', author: 'C. Writer' }, '2026-12-01')
    const current = { items: [mine, other], goals: { 2025: 10, 2026: 12 } }
    const parsed = parseBooksFile(
      file(
        [
          { title: 'TEST BOOK ONE', author: 'a. writer', status: 'finished', rating: 4, finishedOn: '2026-02-01', notes: '' },
          { title: 'Test Book Two', author: 'B. Writer', status: 'want', addedOn: '2021-01-18' },
        ],
        { 2026: 15 },
      ),
    )
    const plan = planBooksImport(current, parsed)
    expect(plan.update.map((u) => u.book.id)).toEqual([mine.id])
    expect(plan.add.map((b) => b.title)).toEqual(['Test Book Two'])
    const next = normalizeBooks(applyBooksImport(current, plan, new Date('2026-12-12T10:00:00Z')))
    expect(next.items).toHaveLength(3)
    const one = next.items.find((b) => b.id === mine.id)
    expect(one).toMatchObject({ title: 'Test Book One', status: 'finished', rating: 4, finishedOn: '2026-02-01', createdAt: mine.createdAt })
    expect(next.items.find((b) => b.id === other.id)).toEqual(other)
    expect(next.items.find((b) => b.title === 'Test Book Two').createdAt).toBe('2021-01-18T12:00:00.000Z')
    expect(next.goals).toEqual({ 2025: 10, 2026: 15 })
  })
})

describe('book covers (Step 90)', () => {
  it('keeps a valid ISBN-10 or ISBN-13 and drops anything else', () => {
    expect(cleanIsbn('978-0-12-345678-6')).toBe('9780123456786')
    expect(cleanIsbn('012345678x')).toBe('012345678X')
    expect(cleanIsbn('12345')).toBe('')
    expect(cleanIsbn(undefined)).toBe('')
    expect(createBook({ title: 'Test', isbn: ' 978 0123456786 ' }, '2026-12-12').isbn).toBe('9780123456786')
    expect(normalizeBooks({ items: [{ id: 'b1', title: 'Old book' }] }).items[0].isbn).toBe('')
  })

  it('builds cover and search addresses, and reads a search answer', () => {
    expect(isbnCoverUrl('9780123456786')).toBe('https://covers.openlibrary.org/b/isbn/9780123456786-M.jpg?default=false')
    expect(idCoverUrl(42, 'S')).toBe('https://covers.openlibrary.org/b/id/42-S.jpg')
    const asks = (book) => coverSearchUrls(book).map((u) => Object.fromEntries(new URL(u).searchParams))
    const rest = { limit: '10', fields: 'cover_i,editions,editions.cover_i' }
    expect(coverSearchUrls({ title: 'T', author: '' })[0].split('?')[0]).toBe('https://openlibrary.org/search.json')
    expect(asks({ title: 'Test Tale (Test Series, #2)', author: 'A. Writer' })).toEqual([{ title: 'Test Tale', author: 'A. Writer', ...rest }])
    expect(asks({ title: 'No Author: A Tale', author: '' })).toEqual([{ title: 'No Author: A Tale', ...rest }])
    // A long title is tried again without its subtitle, and by the first author only.
    expect(asks({ title: 'Test Tale: How It Went', author: 'Writer, Ann & Bo Other' }).map((q) => [q.title, q.author])).toEqual([['Test Tale: How It Went', 'Ann Writer'], ['Test Tale', 'Ann Writer']])
    expect(asks({ title: 'T', author: 'Ann B. Writer, Bo Other' })[0].author).toBe('Ann B. Writer')
    expect(new URL(isbnSearchUrl('9780123456786')).searchParams.get('q')).toBe('isbn:9780123456786')
    // The first result often has no cover while a later one does; the edition's own picture comes first.
    expect(coverIdFrom({ docs: [{}, { cover_i: -1 }, { cover_i: 7 }] })).toBe(7)
    expect(coverIdFrom({ docs: [{ cover_i: 7, editions: { docs: [{ cover_i: 8 }] } }] })).toBe(8)
    expect(coverIdFrom({ docs: [{ cover_i: 99 }] })).toBe(99)
    expect(coverIdFrom({ docs: [] })).toBe(0)
    expect(coverIdFrom(null)).toBe(0)
    expect(coverKey({ title: 'Test  Tale', author: 'A. WRITER' })).toBe(coverKey({ title: 'test tale', author: 'a. writer' }))
  })

  it('remembers a cover for good and a miss for two weeks; an older version\'s miss is looked up again', () => {
    expect(rememberedCover(42, 20000)).toBe(42)
    expect(rememberedCover(-20000, 20013)).toBe(0)
    expect(rememberedCover(-20000, 20014)).toBe(null)
    expect(rememberedCover(0, 20000)).toBe(null)
    expect(rememberedCover(undefined, 20000)).toBe(null)
  })

  it('keeps a picture you chose, and drops anything that is not a small picture', () => {
    const cover = 'data:image/jpeg;base64,AAAA'
    const book = createBook({ title: 'Test', cover }, '2026-12-12')
    expect(normalizeBooks({ items: [book] }).items[0].cover).toBe(cover)
    expect(updateBook(book, { title: 'New' }, '2026-12-12').cover).toBe(cover)
    expect(updateBook(book, { cover: null }, '2026-12-12').cover).toBe(null)
    for (const bad of ['https://example.com/a.jpg', 'data:text/html;base64,AAAA', `data:image/png;base64,${'A'.repeat(90_000)}`, 5]) expect(createBook({ title: 'Test', cover: bad }, '2026-12-12').cover).toBe(null)
  })

  it('an import adds ISBNs to books already in the app', () => {
    const mine = createBook({ title: 'Test Book One', author: 'A. Writer' }, '2026-12-01')
    const parsed = parseBooksFile(JSON.stringify({ app: 'premium-planner', kind: 'books', books: [{ title: 'Test Book One', author: 'A. Writer', status: 'want', isbn: '9780123456786' }] }))
    const next = applyBooksImport({ items: [mine], goals: {} }, planBooksImport({ items: [mine], goals: {} }, parsed))
    expect(next.items[0].isbn).toBe('9780123456786')
  })
})
