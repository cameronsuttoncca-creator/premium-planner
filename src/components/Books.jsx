// Books (Step 84, design BK2 "Reading list"): one table of every book with tabs and search,
// Step 174 (BO1): on a computer, a headline with this year's goal, a figure strip, Reading now above the
// table, and favourite authors beside it. Step 282: What to read next stands above them (NextBook.jsx).

import { useEffect, useState } from 'react'
import { BookCover } from './BookCover'
import { BOOK_STATUSES, bookCounts, bookGenres, cleanIsbn, bookYear, filterBooks, isCoverPicture, sortBooks } from '../lib/books'
import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { shrinkPicture } from '../lib/picture'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { shelfWords } from '../lib/journalHouse'
import { toPageTop } from '../lib/fitPages'
import { useJournalLook } from '../lib/journalLook'
import { PlusIcon, SearchIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { AllBooksPages, OneBookPages, ReadingPages } from './JournalLibrary'
import { NextBook } from './NextBook'
import { PageEyebrow } from './PageEyebrow'

const VIEW_KEY = 'premium-planner:books-view'
const PAGE = 60
const coverId = (b) => `${b.id}|${b.isbn}|${b.title}|${b.author}|${b.cover?.length ?? 0}|${b.cover?.slice(-24) ?? ''}`
const readView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'covers' ? 'covers' : 'list'
  } catch {
    return 'list'
  }
}

const TABS = [{ id: 'all', label: 'All' }, ...BOOK_STATUSES]
const statusLabel = (id) => BOOK_STATUSES.find((s) => s.id === id)?.label ?? id
const monthYear = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })

export function Stars({ value, label = true }) {
  if (!value) return null
  return (
    <span className="book-stars" aria-label={label ? `${value} out of 5 stars` : undefined} role={label ? 'img' : undefined}>
      {'★'.repeat(value)}
      <span className="book-stars-off">{'★'.repeat(5 - value)}</span>
    </span>
  )
}

// ---------- Phone (Step 92): Reading / Want / Finished tabs, a small goal card and two-line rows ----------

const PHONE_TABS = [
  { id: 'reading', label: 'Reading' },
  { id: 'want', label: 'Want' },
  { id: 'finished', label: 'Finished' },
]

function PhoneBooks({ items, counts, y, tab, query, limit, onTab, onQuery, onMore, onOpen, onAdd, onGoal, onEdit }) {
  const shown = filterBooks(sortBooks(items), tab, query)
  return (
    <div className="books-phone">
      <div className="phone-tabs" role="tablist" aria-label="Show books">
        {PHONE_TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''} onClick={() => onTab(t.id)}>
            {t.label} <span className="phone-tab-count">{counts[t.id]}</span>
          </button>
        ))}
      </div>
      <button type="button" className="phone-card book-phone-goal" onClick={onGoal} data-testid="book-goal" aria-label={`${y.year} reading goal. ${y.goal ? 'Change goal' : 'Set a goal'}`}>
        <span className="phone-eyebrow">{y.year} goal</span>
        <span className="book-phone-goal-row">
          <span className="book-phone-big" data-testid="book-goal-big">
            <b>{y.done}</b> {y.goal ? `of ${y.goal} books` : y.done === 1 ? 'book finished' : 'books finished'}
          </span>
          <span className={`phone-pill ${y.goal && y.toGo === 0 ? 'is-done' : 'is-todo'}`} data-testid="book-goal-sub">
            {y.goal ? (y.toGo === 0 ? 'Goal met' : `${y.toGo} to go`) : 'Set a goal'}
          </span>
        </span>
      </button>
      {(counts[tab] > 8 || query) && (
        <label className="notes-search books-search">
          <SearchIcon size={15} />
          <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search books" aria-label="Search books" />
        </label>
      )}
      {shown.length === 0 ? (
        <p className="books-empty">
          {items.length === 0 ? (
            <>
              No books yet.{' '}
              <button type="button" className="text-button" onClick={onAdd}>
                Add your first book
              </button>
            </>
          ) : query.trim() ? (
            'No books match.'
          ) : (
            tab === 'reading' ? 'You aren’t reading anything right now.' : 'No books here yet.'
          )}
        </p>
      ) : (
        <ul className="phone-list" aria-label="Books">
          {shown.slice(0, limit).map((b) => (
            <li key={b.id}>
              <button type="button" className="phone-row book-phone-row" onClick={() => onOpen(b)} data-testid="book-row">
                <BookCover key={coverId(b)} book={b} size="small" />
                <span className="phone-row-text">
                  <span className="phone-row-title">{b.title}</span>
                  <span className="phone-row-sub">
                    {[b.author, b.status === 'finished' && b.finishedOn ? monthYear(b.finishedOn) : null].filter(Boolean).join(' · ') || statusLabel(b.status)}
                  </span>
                </span>
                {b.status === 'reading' && b.progress !== null ? (
                  <span className="phone-row-num">{b.progress}%</span>
                ) : b.status === 'finished' && b.rating ? (
                  <Stars value={b.rating} />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {shown.length > limit && (
        <button type="button" className="button button-ghost books-more" onClick={onMore}>
          Show more ({shown.length - limit} left)
        </button>
      )}
      {tab === 'reading' && !query && counts.want > 0 && <NextBook books={items} look="phone" onEdit={onEdit} onOpen={onOpen} />}
      <p className="phone-note">The ratings table and the Covers grid stay on the computer.</p>
    </div>
  )
}

export function BooksView({ books, now, actions, startAdding = false, page = '', pageTurn, onPage }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  // Step 245: in the Heirloom this is the shelf (501), every book (503) and, when one is picked, that book.
  const { shown: journal } = useJournalLook()
  const [openId, setOpenId] = useState(null)
  const [turned, setTurned] = useState(pageTurn)
  if (turned !== pageTurn) {
    setTurned(pageTurn)
    setOpenId(null) // the book was turned to one of its numbered pages
  }
  useEffect(() => {
    if (journal) toPageTop()
  }, [journal, openId])
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  const [form, setForm] = useState(startAdding ? {} : null) // null | {} new | { book }
  const [goalForm, setGoalForm] = useState(false)
  const [toDelete, setToDelete] = useState(null)
  const [view, setViewState] = useState(readView)
  const [limit, setLimit] = useState(PAGE)
  const [phoneTab, setPhoneTab] = useState(() => (books.items.length ? 'reading' : 'want'))
  const setView = (v) => {
    setViewState(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // Not remembered on this device.
    }
  }
  const { items, goals } = books
  const counts = bookCounts(items)
  const shown = filterBooks(sortBooks(items), tab, query)
  const y = bookYear(items, goals, today)

  // Step 174 (BO1): the computer page's cards.
  const readingNow = sortBooks(items).filter((b) => b.status === 'reading')
  const wanted = sortBooks(items).filter((b) => b.status === 'want')
  const openBook = journal ? items.find((b) => b.id === openId) ?? null : null
  const pick = (b) => (journal ? setOpenId(b.id) : setForm({ book: b }))
  const finish = (b) => setForm({ book: { ...b, status: 'finished' } })
  const strip = (
    <section className="nw-strip" aria-label="Books at a glance">
      <div data-testid="stat-reading">
        <span className="nw-label">Reading now</span>
        <b>{counts.reading}</b>
        <small className="bk-clip">{readingNow[0] ? `${readingNow[0].title}${readingNow[0].progress !== null ? ` ${readingNow[0].progress}%` : ''}` : 'nothing right now'}</small>
      </div>
      <div data-testid="stat-want">
        <span className="nw-label">Want to read</span>
        <b>{counts.want}</b>
        <small>on your list</small>
      </div>
      <div data-testid="stat-rating">
        <span className="nw-label">Average rating</span>
        <b data-testid="book-avg">{y.avgRating ?? '—'}</b>
        <small>{y.avgRating !== null ? <Stars value={Math.round(y.avgRating)} label={false} /> : 'no ratings yet'}</small>
      </div>
      <div data-testid="book-goal">
        <span className="nw-label">{y.year} reading goal</span>
        <b>{y.goal ? (y.toGo === 0 ? 'Reached' : `${y.toGo} to go`) : '—'}</b>
        <small data-testid="book-goal-sub">{y.goal ? `${y.daysLeft} ${y.daysLeft === 1 ? 'day' : 'days'} left in ${y.year}` : 'no goal set yet'}</small>
      </div>
    </section>
  )

  const list = (
    <section className="bl-card books-list" aria-label="Reading list">
      <div className="books-toolbar">
        <div className="books-tabs" role="tablist" aria-label="Show books">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`books-tab ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => {
                setTab(t.id)
                setLimit(PAGE)
              }}
            >
              {t.label} <span className="books-tab-count">{counts[t.id]}</span>
            </button>
          ))}
        </div>
        <div className="books-tools">
          <div className="books-view-switch" role="group" aria-label="Show as">
            {[
              ['list', 'List'],
              ['covers', 'Covers'],
            ].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} className={view === id ? 'is-on' : ''} onClick={() => setView(id)}>
                {label}
              </button>
            ))}
          </div>
          <label className="notes-search books-search">
            <SearchIcon size={15} />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setLimit(PAGE)
              }}
              placeholder="Search books"
              aria-label="Search books"
            />
          </label>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="books-empty">
          {items.length === 0 ? (
            <>
              No books yet.{' '}
              <button type="button" className="text-button" onClick={() => setForm({})}>
                Add your first book
              </button>
            </>
          ) : query.trim() ? (
            'No books match.'
          ) : (
            'No books here yet.'
          )}
        </p>
      ) : view === 'covers' ? (
        <>
          <ul className="books-grid" data-testid="books-grid">
            {shown.slice(0, limit).map((b) => (
              <li key={b.id} data-testid="book-tile">
                <button type="button" className="book-tile" onClick={() => pick(b)} aria-label={`${b.title}${b.author ? `, ${b.author}` : ''}, ${statusLabel(b.status)}`}>
                  <span className="book-tile-cover">
                    <BookCover key={coverId(b)} book={b} />
                    {b.status === 'reading' && <span className="book-tile-tag">Reading</span>}
                  </span>
                  <span className="book-tile-title">{b.title}</span>
                  {b.author && <span className="book-tile-author">{b.author}</span>}
                  <span className="book-tile-foot">
                    {b.status === 'finished' ? (
                      b.rating ? <Stars value={b.rating} /> : <span className="book-tile-note">Finished</span>
                    ) : b.status === 'reading' ? (
                      b.progress !== null ? (
                        <span className="book-progress-bar" role="img" aria-label={`${b.progress}% read`}>
                          <i style={{ width: `${b.progress}%` }} />
                        </span>
                      ) : null
                    ) : (
                      <span className="book-tile-note">Want to read</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {shown.length > limit && (
            <button type="button" className="button button-ghost books-more" onClick={() => setLimit(limit + PAGE)}>
              Show more ({shown.length - limit} left)
            </button>
          )}
          <p className="books-cover-note">Covers come from Open Library, a free public book catalogue.</p>
        </>
      ) : (
        <table className="books-table">
          <thead>
            <tr>
              <th>Book</th>
              <th>Status</th>
              <th className="books-col-rating">Rating</th>
              <th className="books-col-when">Finished</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((b) => (
              <tr key={b.id} data-testid="book-row">
                <td>
                  <div className="book-cell">
                    <BookCover key={coverId(b)} book={b} size="small" />
                    <div className="book-cell-text">
                      <button type="button" className="book-title" onClick={() => pick(b)}>
                        {b.title}
                      </button>
                      {b.author && <span className="book-author">{b.author}</span>}
                      {b.notes && <span className="book-note">{b.notes}</span>}
                    </div>
                  </div>
                </td>
                <td>
                  <span className={`book-status is-${b.status}`}>{statusLabel(b.status)}</span>
                  {b.status === 'reading' && b.progress !== null && (
                    <span className="book-progress" role="img" aria-label={`${b.progress}% read`}>
                      <span className="book-progress-bar">
                        <i style={{ width: `${b.progress}%` }} />
                      </span>
                      <span className="book-progress-num">{b.progress}%</span>
                    </span>
                  )}
                </td>
                <td className="books-col-rating">
                  <Stars value={b.rating} />
                </td>
                <td className="books-col-when">{b.finishedOn ? monthYear(b.finishedOn) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
  const noBooks = items.length === 0 && (
    <section className="jr-card" aria-label="No books yet">
      <p className="jr-none">
        No books yet.{' '}
        <button type="button" className="text-button" onClick={() => setForm({})}>
          Add your first book
        </button>
      </p>
    </section>
  )
  const journalHead = openBook
    ? { title: openBook.title, sub: openBook.author || 'No author yet' }
    : page === 'all'
      ? { title: 'Every book', sub: `${counts.reading} reading, ${counts.want} to read, ${counts.finished} finished in all` }
      : { title: shelfWords(y), sub: `Finished in ${y.year}` }

  return (
    <div className={`view books-view ${narrow ? '' : 'is-wide'}`}>
      {narrow ? (
        <header className="view-header">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            <h1>Books</h1>
            <p className="subtitle" data-testid="books-subtitle">
              {items.length === 0
                ? 'A simple reading list: what you’re reading, what’s next and what you’ve finished.'
                : `${counts.reading} reading · ${counts.want} to read · ${y.done} finished this year`}
            </p>
          </div>
          <button type="button" className="button button-primary fab" onClick={() => setForm({})}>
            <PlusIcon size={16} /> <span className="fab-label">Add book</span>
          </button>
        </header>
      ) : (
        <>
          <header className="nw-head page-head">
            <div>
              <PageEyebrow className="nw-eyebrow" section="Life" page="Books" />
              {openBook && (
                <button type="button" className="text-button jr-back" onClick={() => setOpenId(null)}>
                  <span aria-hidden="true">‹</span> {page === 'all' ? 'Every book' : 'The shelf'}
                </button>
              )}
              <h1 data-testid="book-goal-big">
                {journal ? journalHead.title : y.goal ? `${y.done} of ${y.goal} books read this year` : `${y.done} ${y.done === 1 ? 'book' : 'books'} read this year`}
              </h1>
              <span className="nw-updated" data-testid="books-subtitle">
                {journal ? journalHead.sub : items.length === 0
                  ? 'A simple reading list: what you’re reading, what’s next and what you’ve finished'
                  : `${counts.reading} reading · ${counts.want} to read · ${counts.finished} finished in all`}
              </span>
            </div>
            <div className="nw-head-right page-tools">
              {openBook ? (
                <button type="button" className="button button-ghost" onClick={() => setForm({ book: openBook })}>
                  Edit book
                </button>
              ) : (
                <button type="button" className="button button-ghost" onClick={() => setGoalForm(true)}>
                  {y.goal ? 'Change goal' : 'Set a goal'}
                </button>
              )}
              <button type="button" className="button button-primary" onClick={() => setForm({})}>
                <PlusIcon size={16} /> Add book
              </button>
            </div>
          </header>
          {!journal && y.goal > 0 && (
            <div className="bo-goal-bar" role="img" aria-label={`${y.percent}% of this year’s goal`}>
              <i style={{ width: `${y.percent}%` }} />
            </div>
          )}
        </>
      )}

      {narrow ? (
        <PhoneBooks
          items={items}
          counts={counts}
          y={y}
          tab={phoneTab}
          query={query}
          limit={limit}
          onTab={(t) => {
            setPhoneTab(t)
            setLimit(PAGE)
          }}
          onQuery={(q) => {
            setQuery(q)
            setLimit(PAGE)
          }}
          onMore={() => setLimit(limit + PAGE)}
          onOpen={(b) => setForm({ book: b })}
          onAdd={() => setForm({})}
          onGoal={() => setGoalForm(true)}
          onEdit={actions.edit}
        />
      ) : openBook ? (
        <OneBookPages
          key={openBook.id}
          book={openBook}
          statusLabel={statusLabel(openBook.status)}
          stars={<Stars value={openBook.rating} />}
          others={openBook.author ? items.filter((b) => b.author === openBook.author && b.id !== openBook.id) : []}
          onEdit={actions.edit}
          onFinish={finish}
          onOpen={setOpenId}
        />
      ) : journal && page === 'all' ? (
        <AllBooksPages list={list} books={items} y={y} readingNow={readingNow} wanted={wanted} onOpen={setOpenId} onReading={() => onPage('books')} />
      ) : journal ? (
        <ReadingPages
          books={items}
          y={y}
          readingNow={readingNow}
          empty={noBooks}
          onOpen={setOpenId}
          onEdit={actions.edit}
          onFinish={finish}
        />
      ) : (
      <>
      {strip}
      {items.length > 0 && <NextBook books={items} onEdit={actions.edit} onOpen={pick} />}
      <div className="nw-grid bo-grid">
        <div className="nw-main bo-main">
        {readingNow.length > 0 && (
          <section className="bl-card" aria-label="Reading now" data-testid="reading-now">
            <h2 className="nw-card-title">Reading now</h2>
            <ul className="bo-reading">
              {readingNow.map((b) => (
                <li key={b.id}>
                  <BookCover key={coverId(b)} book={b} size="small" />
                  <span className="bo-reading-text">
                    <button type="button" className="book-title" onClick={() => setForm({ book: b })} aria-label={`Open ${b.title}`}>
                      {b.title}
                    </button>
                    {b.author && <span className="book-author">{b.author}</span>}
                  </span>
                  <span className="book-progress-bar">
                    <i style={{ width: `${b.progress ?? 0}%` }} />
                  </span>
                  <b>{b.progress ?? 0}%</b>
                </li>
              ))}
            </ul>
          </section>
        )}
        {list}
        </div>
        {y.topAuthors.length > 0 && (
        <aside className="nw-side">
            <section className="bl-card" aria-label="Favourite authors" data-testid="book-authors">
              <h2 className="nw-card-title">Favourite authors</h2>
              <ul className="bo-authors">
                {y.topAuthors.map((a) => (
                  <li key={a.name}>
                    <span>{a.name}</span>
                    <small>{a.count} books</small>
                  </li>
                ))}
              </ul>
            </section>
        </aside>
        )}
      </div>
      </>
      )}

      {form && (
        <BookForm
          book={form.book}
          today={today}
          genres={bookGenres(items)}
          onClose={() => setForm(null)}
          onDelete={() => {
            setToDelete(form.book)
            setForm(null)
          }}
          onSave={(fields) => {
            if (form.book) actions.edit(form.book.id, fields)
            else actions.add(fields)
            // Keep a new or moved book in sight.
            if (tab !== 'all' && fields.status !== tab) setTab('all')
            setForm(null)
          }}
        />
      )}
      {goalForm && (
        <GoalForm
          year={y.year}
          goal={y.goal}
          onClose={() => setGoalForm(false)}
          onSave={(n) => {
            actions.setGoal(y.year, n)
            setGoalForm(false)
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this book?"
          message={`"${toDelete.title}" will be deleted. You can get it back from Settings → Trash for 30 days.`}
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            actions.remove(toDelete.id)
            setToDelete(null)
          }}
        />
      )}
    </div>
  )
}

function BookForm({ book, today, genres, onSave, onDelete, onClose }) {
  const editing = Boolean(book)
  const [title, setTitle] = useState(book?.title ?? '')
  const [author, setAuthor] = useState(book?.author ?? '')
  const [status, setStatus] = useState(book?.status ?? 'want')
  const [progress, setProgress] = useState(book?.status === 'reading' && book.progress !== null ? String(book.progress) : '')
  const [rating, setRating] = useState(book?.rating ?? 0)
  const [finishedOn, setFinishedOn] = useState(book?.finishedOn ?? today)
  const [notes, setNotes] = useState(book?.notes ?? '')
  const [isbn, setIsbn] = useState(book?.isbn ?? '')
  const [cover, setCover] = useState(book?.cover ?? null) // a picture you chose; null = the one Open Library has
  const [genre, setGenre] = useState(book?.genre ?? '')
  const [pages, setPages] = useState(book?.pages ? String(book.pages) : '')
  const [skip, setSkip] = useState(book?.skip ?? false)
  const [error, setError] = useState('')

  const submit = (e) => {
    e.preventDefault()
    if (!title.trim()) return setError('Please give the book a title.')
    if (status === 'reading' && progress !== '') {
      const n = Number(progress)
      if (!Number.isFinite(n) || n < 0 || n > 100) return setError('How far through must be a number from 0 to 100.')
    }
    if (pages !== '' && !(Number.isInteger(Number(pages)) && Number(pages) >= 1 && Number(pages) <= 9999)) return setError('Pages must be a whole number from 1 to 9999.')
    const digits = isbn.replace(/[^0-9Xx]/g, '')
    if (digits && !cleanIsbn(isbn)) return setError('An ISBN has 10 or 13 digits.')
    onSave({ title, author, status, progress: progress === '' ? null : progress, rating: rating || null, finishedOn, notes, isbn, cover, genre, pages: pages === '' ? null : pages, skip })
  }
  const pickCover = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so the same photo can be picked again
    if (!file) return
    try {
      const picture = await shrinkPicture(file)
      if (!isCoverPicture(picture)) throw new Error('too big')
      setCover(picture)
      setError('')
    } catch {
      setError('That file couldn’t be read as a picture. Try a JPG or PNG.')
    }
  }
  const shown = { ...book, title: title.trim() || '?', author, isbn: cleanIsbn(isbn), cover }

  return (
    <Modal title={editing ? 'Edit book' : 'New book'} onClose={onClose} labelledBy="book-form-title">
      <form onSubmit={submit} className="task-form" noValidate data-testid="book-form">
        <label className="field">
          <span className="field-label">Title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setError('')
            }}
            maxLength={200}
            autoFocus={wideScreen()}
          />
        </label>
        <label className="field">
          <span className="field-label">Author (optional)</span>
          <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={120} />
        </label>
        <div className="field">
          <span className="field-label" id="book-status-label">
            Status
          </span>
          <div className="segmented book-status-pick" role="radiogroup" aria-labelledby="book-status-label">
            {BOOK_STATUSES.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={status === s.id} className={`segment ${status === s.id ? 'is-selected' : ''}`} onClick={() => setStatus(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        {status === 'reading' && (
          <label className="field">
            <span className="field-label">How far through (%, optional)</span>
            <input
              type="number"
              min={0}
              max={100}
              inputMode="numeric"
              value={progress}
              onChange={(e) => {
                setProgress(e.target.value)
                setError('')
              }}
              aria-label="How far through (%)"
            />
          </label>
        )}
        {status === 'finished' && (
          <div className="field-row">
            <label className="field">
              <span className="field-label">Finished on</span>
              <input type="date" value={finishedOn} onChange={(e) => setFinishedOn(e.target.value)} aria-label="Finished on" />
            </label>
            <div className="field">
              <span className="field-label" id="book-rating-label">
                Rating (optional)
              </span>
              <div className="book-rate" role="radiogroup" aria-labelledby="book-rating-label">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
                    className={n <= rating ? 'is-on' : ''}
                    onClick={() => setRating(rating === n ? 0 : n)}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        <div className="field-row">
          <label className="field">
            <span className="field-label">Genre (optional)</span>
            <input type="text" value={genre} onChange={(e) => setGenre(e.target.value)} maxLength={40} list="book-genres" />
            <datalist id="book-genres">
              {genres.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span className="field-label">Pages (optional)</span>
            <input
              type="number"
              min={1}
              max={9999}
              inputMode="numeric"
              value={pages}
              onChange={(e) => {
                setPages(e.target.value)
                setError('')
              }}
            />
          </label>
        </div>
        {status === 'want' && (
          <label className="field checkbox-field">
            <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />
            <span>Don’t suggest this one</span>
          </label>
        )}
        <label className="field">
          <span className="field-label">ISBN (optional, for the cover)</span>
          <input
            type="text"
            inputMode="numeric"
            value={isbn}
            onChange={(e) => {
              setIsbn(e.target.value)
              setError('')
            }}
            maxLength={20}
            placeholder="10 or 13 digits"
          />
        </label>
        <div className="field">
          <span className="field-label">Cover</span>
          <div className="book-cover-pick" data-testid="book-cover-pick">
            {/* While you type, only a chosen picture shows, so a half-typed title isn't looked up. */}
            {cover || editing ? <BookCover key={cover ? coverId(shown) : 'found'} book={cover ? shown : { ...book, cover: null }} size="small" /> : null}
            <label className="button button-ghost button-small">
              {cover ? 'Change picture' : 'Choose a picture'}
              <input type="file" accept="image/*" className="visually-hidden" onChange={pickCover} aria-label="Cover picture" />
            </label>
            {cover && (
              <button type="button" className="text-button" onClick={() => setCover(null)}>
                Remove picture
              </button>
            )}
          </div>
          <small className="field-hint">Covers come from Open Library. If it doesn’t have this one, use a photo of the book.</small>
        </div>
        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} placeholder="Thoughts, who recommended it, a favourite line" />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? 'Save' : 'Add book'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function GoalForm({ year, goal, onSave, onClose }) {
  const [value, setValue] = useState(goal ? String(goal) : '')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    if (value === '') return onSave(null)
    const n = Number(value)
    if (!Number.isInteger(n) || n < 1 || n > 999) return setError('The goal must be a whole number from 1 to 999.')
    onSave(n)
  }
  return (
    <Modal title={`${year} reading goal`} onClose={onClose} width={400} labelledBy="book-goal-title">
      <form onSubmit={submit} className="task-form" noValidate>
        <label className="field">
          <span className="field-label">Books to finish in {year}</span>
          <input
            type="number"
            min={1}
            max={999}
            inputMode="numeric"
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setError('')
            }}
            aria-label="Books to finish"
            autoFocus={wideScreen()}
          />
        </label>
        <p className="field-hint">Leave it empty for no goal.</p>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save goal
          </button>
        </div>
      </form>
    </Modal>
  )
}
