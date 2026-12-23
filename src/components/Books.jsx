// Books (Step 84). On a computer (Meridian): the book you're reading with its progress updated in
// place, other books in progress, Up next and this year's goal as one sentence. "Open library" shows
// every book in one table with tabs and search, or as a grid of covers. The phone keeps its own list.

import { useState } from 'react'
import { BookCover } from './BookCover'
import { BOOK_STATUSES, bookCounts, cleanIsbn, bookYear, filterBooks, sortBooks } from '../lib/books'
import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { PlusIcon, SearchIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'

const VIEW_KEY = 'premium-planner:books-view'
const PAGE = 60
const coverId = (b) => `${b.id}|${b.isbn}|${b.title}|${b.author}`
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

function PhoneBooks({ items, counts, y, tab, query, limit, onTab, onQuery, onMore, onOpen, onAdd, onGoal }) {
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
            'No books here yet.'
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
      <p className="phone-note">The ratings table and the Covers grid stay on the computer.</p>
    </div>
  )
}

export function BooksView({ books, now, actions, startAdding = false }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  const [form, setForm] = useState(startAdding ? {} : null) // null | {} new | { book, finish }
  const [goalForm, setGoalForm] = useState(false)
  const [toDelete, setToDelete] = useState(null)
  const [view, setViewState] = useState(readView)
  const [limit, setLimit] = useState(PAGE)
  const [library, setLibrary] = useState(false) // computer: the full library, behind "Open library"
  const [phoneTab, setPhoneTab] = useState(() => (books.items.some((b) => b.status === 'reading') ? 'reading' : 'want'))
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

  const readingNow = sortBooks(items).filter((b) => b.status === 'reading')
  const wanted = sortBooks(items).filter((b) => b.status === 'want')
  const lastFinished = sortBooks(items).find((b) => b.status === 'finished') ?? null
  const start = (b) => actions.edit(b.id, { status: 'reading', progress: 0 })
  const openLibrary = (t = 'all') => {
    setTab(t)
    setLimit(PAGE)
    setLibrary(true)
  }
  const subtitle =
    items.length === 0
      ? 'A simple reading list: what you’re reading, what’s next and what you’ve finished'
      : `${counts.reading} reading · ${counts.want} to read · ${counts.finished} finished in all`
  const goalSentence = (
    <span className="lb-goal-figure" data-testid="book-goal-big">
      <b className="lb-big">{y.done}</b> {y.goal ? `of ${y.goal} books read this year` : `${y.done === 1 ? 'book' : 'books'} read this year`}
    </span>
  )
  const goalSub = y.goal
    ? `${y.toGo === 0 ? 'Goal met' : `${y.toGo} to go`} · ${y.daysLeft} ${y.daysLeft === 1 ? 'day' : 'days'} left in ${y.year}`
    : 'No goal set yet'
  const goalBar = y.goal > 0 && (
    <span className="lb-bar is-thick" role="img" aria-label={`${y.percent}% of this year’s goal`}>
      <i style={{ width: `${y.percent}%` }} />
    </span>
  )
  const goalButton = (
    <button type="button" className="lb-link" onClick={() => setGoalForm(true)}>
      {y.goal ? 'Change goal' : 'Set a goal'}
    </button>
  )
  const emptyLine = (
    <p className="lb-empty">
      {items.length === 0 ? (
        <>
          No books yet.
          <button type="button" className="lb-link" onClick={() => setForm({})}>
            Add your first book
          </button>
        </>
      ) : query.trim() ? (
        'No books match.'
      ) : (
        'No books here yet.'
      )}
    </p>
  )

  const head = (
    <header className="lb-head">
      <div className="lb-head-text">
        <p className="lb-crumb">Life</p>
        <h1 className="lb-title">Books</h1>
        <p className="lb-head-sub" data-testid="books-subtitle">
          {subtitle}
        </p>
      </div>
      <div className="lb-head-actions">
        {library && (
          <button type="button" className="lb-btn" onClick={() => setLibrary(false)}>
            Reading now
          </button>
        )}
        <button type="button" className="lb-btn is-pri" onClick={() => setForm({})}>
          <PlusIcon size={15} /> Add book
        </button>
      </div>
    </header>
  )

  // P-Books-B: the book you're reading, with its progress updated in place.
  const focus = (
    <div className="lb-books-focus">
      {readingNow.length > 0 ? (
        <ReadingHero key={readingNow[0].id} book={readingNow[0]} onOpen={() => setForm({ book: readingNow[0] })} onFinish={() => setForm({ book: readingNow[0], finish: true })} onSave={(progress) => actions.edit(readingNow[0].id, { progress })} />
      ) : (
        <section className="lb-card" aria-label="Reading now" data-testid="reading-now">
          <p className="lb-lbl">Reading now</p>
          <p className="lb-h2">{items.length === 0 ? 'No books yet' : 'Nothing right now'}</p>
          <p className="lb-sub">{wanted.length ? 'Start one from Up next, or add a new book.' : 'Add the book you’re reading, or one you want to read.'}</p>
          <div>
            <button type="button" className="lb-btn is-pri" onClick={() => setForm({})}>
              <PlusIcon size={15} /> {items.length === 0 ? 'Add your first book' : 'Add book'}
            </button>
          </div>
        </section>
      )}
      {readingNow.slice(1).map((b) => (
        <AlsoReading key={b.id} book={b} onOpen={() => setForm({ book: b })} onSave={(progress) => actions.edit(b.id, { progress })} />
      ))}
      <div className="lb-g2">
        <section className="lb-card" aria-label="Up next" data-testid="books-up-next">
          <div className="lb-card-h">
            <h2>Up next</h2>
            {wanted.length > 4 && (
              <button type="button" className="lb-link lb-more" onClick={() => openLibrary('want')}>
                See all {wanted.length}
              </button>
            )}
          </div>
          {wanted.length === 0 ? (
            <p className="lb-sub">Books you want to read wait here.</p>
          ) : (
            <ul className="lb-list">
              {wanted.slice(0, 4).map((b) => (
                <li key={b.id} className="lb-li">
                  <BookCover key={coverId(b)} book={b} size="small" />
                  <span className="lb-li-text">
                    <button type="button" className="lb-book-name lb-li-t" onClick={() => setForm({ book: b })} aria-label={`Open ${b.title}`}>
                      {b.title}
                    </button>
                    {(b.author || b.notes) && <span className="lb-sub lb-li-t">{[b.author, b.notes].filter(Boolean).join(' · ')}</span>}
                  </span>
                  <button type="button" className="lb-btn is-sm" onClick={() => start(b)} aria-label={`Start reading ${b.title}`}>
                    Start
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="lb-card" aria-label={`${y.year} reading goal`} data-testid="book-goal">
          <div className="lb-card-h">
            <h2>{y.year} goal</h2>
            <button type="button" className="lb-link lb-more" onClick={() => openLibrary()}>
              Open library
            </button>
          </div>
          {goalSentence}
          {goalBar}
          <p className="lb-sub">
            <span data-testid="book-goal-sub">{goalSub}</span>
            {lastFinished && (
              <>
                . Last finished: {lastFinished.title}
                {lastFinished.rating ? ', ' : ''}
                <Stars value={lastFinished.rating} />
              </>
            )}
          </p>
          <div>{goalButton}</div>
        </section>
      </div>
    </div>
  )

  // P-Books-C: every book in one table, with tabs, search and the Covers grid as a second look.
  const libraryView = (
    <>
      <div className="lb-goal-line" data-testid="book-goal">
        {goalSentence}
        {goalBar}
        <span>
          <span data-testid="book-goal-sub">{goalSub}</span>
          {' · average rating '}
          <b data-testid="book-avg">{y.avgRating ?? '—'}</b>
        </span>
        {goalButton}
      </div>
      <section className="lb-card is-flush books-list" aria-label="Reading list">
        <div className="lb-lib-tools">
          <div className="lb-seg" role="tablist" aria-label="Show books">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  setTab(t.id)
                  setLimit(PAGE)
                }}
              >
                {t.label} <span className="lb-seg-n">{counts[t.id]}</span>
              </button>
            ))}
          </div>
          <label className="lb-search">
            <SearchIcon size={15} />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setLimit(PAGE)
              }}
              placeholder="Search title, author or notes"
              aria-label="Search books"
            />
          </label>
          <div className="lb-seg" role="group" aria-label="Show as">
            {[
              ['list', 'List'],
              ['covers', 'Covers'],
            ].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          emptyLine
        ) : view === 'covers' ? (
          <ul className="lb-covers" data-testid="books-grid">
            {shown.slice(0, limit).map((b) => (
              <li key={b.id} data-testid="book-tile">
                <button type="button" className="lb-cover-tile" onClick={() => setForm({ book: b })} aria-label={`${b.title}${b.author ? `, ${b.author}` : ''}, ${statusLabel(b.status)}`}>
                  <span className="lb-cover-tile-pic">
                    <BookCover key={coverId(b)} book={b} />
                    {b.status === 'reading' && <span className="lb-chip is-acc lb-cover-tile-tag">Reading</span>}
                  </span>
                  <span className="lb-cover-tile-title">{b.title}</span>
                  {b.author && <span className="lb-sub">{b.author}</span>}
                  <span>
                    {b.status === 'finished' ? (
                      b.rating ? <Stars value={b.rating} /> : <span className="lb-sub">Finished</span>
                    ) : b.status === 'reading' ? (
                      b.progress !== null ? (
                        <span className="lb-bar" role="img" aria-label={`${b.progress}% read`}>
                          <i style={{ width: `${b.progress}%` }} />
                        </span>
                      ) : null
                    ) : (
                      <span className="lb-sub">Want to read</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="lb-scroll-x">
            <table className="lb-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Author</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Rating</th>
                  <th className="is-n">Finished</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, limit).map((b) => (
                  <tr key={b.id} data-testid="book-row">
                    <td>
                      <div className="lb-book-cell">
                        <BookCover key={coverId(b)} book={b} size="small" />
                        <div className="lb-book-cell-text">
                          <button type="button" className="lb-book-name" onClick={() => setForm({ book: b })}>
                            {b.title}
                          </button>
                          {b.notes && <span className="lb-book-note">{b.notes}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="is-muted">{b.author}</td>
                    <td>
                      <span className={`lb-chip ${b.status === 'reading' ? 'is-acc' : b.status === 'finished' ? 'is-pos' : 'is-line'}`}>{statusLabel(b.status)}</span>
                    </td>
                    <td>
                      {b.status === 'reading' ? (
                        <span className="lb-book-prog">
                          {b.progress !== null && (
                            <>
                              <span className="lb-bar" role="img" aria-label={`${b.progress}% read`}>
                                <i style={{ width: `${b.progress}%` }} />
                              </span>
                              <span className="lb-num">{b.progress}%</span>
                            </>
                          )}
                          <button type="button" className="lb-btn is-sm" onClick={() => setForm({ book: b })} aria-label={`Update ${b.title}`}>
                            Update
                          </button>
                        </span>
                      ) : b.status === 'want' ? (
                        <button type="button" className="lb-btn is-sm" onClick={() => start(b)} aria-label={`Start reading ${b.title}`}>
                          Start reading
                        </button>
                      ) : (
                        <span className="is-muted">–</span>
                      )}
                    </td>
                    <td>{b.rating ? <Stars value={b.rating} /> : <span className="is-muted">–</span>}</td>
                    <td className="is-n">{b.finishedOn ? monthYear(b.finishedOn) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {shown.length > 0 && (
          <div className="lb-lib-foot">
            <span>
              Showing {Math.min(limit, shown.length)} of {shown.length}
              {view === 'covers' && ' · covers come from Open Library, a free public book catalogue'}
            </span>
            {shown.length > limit && (
              <button type="button" className="lb-link" onClick={() => setLimit(limit + PAGE)}>
                Show more ({shown.length - limit} left)
              </button>
            )}
          </div>
        )}
      </section>
      {y.topAuthors.length > 0 && (
        <p className="lb-sub" data-testid="book-authors">
          Favourite authors: {y.topAuthors.map((a) => `${a.name} (${a.count} books)`).join(', ')}
        </p>
      )}
    </>
  )

  return (
    <div className={narrow ? 'view books-view' : 'view lb lb-books'}>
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
        head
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
        />
      ) : library ? (
        libraryView
      ) : (
        focus
      )}

      {form && (
        <BookForm
          book={form.book}
          finishing={Boolean(form.finish)}
          today={today}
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
          message={`"${toDelete.title}" will be deleted. This can't be undone.`}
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

/** A whole number from 0 to 100 typed into a "% read" box, or null when it isn't one. */
function percentFrom(text) {
  const n = Number(text)
  return text.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 100 ? n : null
}

/** The book being read: its cover, how far through, and a box to move the number without opening anything. */
function ReadingHero({ book: b, onOpen, onFinish, onSave }) {
  const [draft, setDraft] = useState(b.progress === null ? '' : String(b.progress))
  const [saved, setSaved] = useState(b.progress)
  if (b.progress !== saved) {
    setSaved(b.progress)
    setDraft(b.progress === null ? '' : String(b.progress))
  }
  const n = percentFrom(draft)
  const moved = n !== null && n !== b.progress
  const added = fromDateKey(b.createdAt.slice(0, 10)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return (
    <section className="lb-card lb-book-hero" aria-label="Reading now" data-testid="reading-now">
      <BookCover key={coverId(b)} book={b} size="hero" />
      <div className="lb-book-hero-main">
        <p className="lb-lbl">Reading now</p>
        <button type="button" className="lb-book-hero-title" onClick={onOpen} aria-label={`Open ${b.title}`}>
          {b.title}
        </button>
        <p className="lb-head-sub">{[b.author, `added ${added}`].filter(Boolean).join(' · ')}</p>
        <p className="lb-book-pct">
          <b className="lb-big" data-testid="reading-percent">{b.progress ?? 0}%</b>
          <span className="lb-sub">{b.progress === null ? 'no progress noted yet' : b.progress >= 100 ? 'read: ready to finish' : `read · ${100 - b.progress}% to go`}</span>
        </p>
        <span className="lb-bar is-thick" role="img" aria-label={`${b.progress ?? 0}% read`}>
          <i style={{ width: `${b.progress ?? 0}%` }} />
        </span>
        <form
          className="lb-book-update"
          data-testid="reading-update"
          onSubmit={(e) => {
            e.preventDefault()
            if (moved) onSave(n)
          }}
        >
          <label className="lb-field">
            I’m at (%)
            <input className="lb-in" type="number" min={0} max={100} inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="How far through (%)" />
          </label>
          <p className={`lb-book-update-hint ${draft.trim() !== '' && n === null ? 'lb-error' : 'lb-sub'}`} role={draft.trim() !== '' && n === null ? 'alert' : undefined}>
            {draft.trim() !== '' && n === null
              ? 'A whole number from 0 to 100.'
              : moved && b.progress !== null
                ? `${n > b.progress ? '+' : '−'}${Math.abs(n - b.progress)}% since last time`
                : 'of the book'}
          </p>
          <div className="lb-book-update-actions">
            <button type="button" className="lb-link" onClick={onFinish}>
              I finished it
            </button>
            <button type="submit" className="lb-btn is-pri" disabled={!moved}>
              Save
            </button>
          </div>
        </form>
        {b.notes && <p className="lb-sub">{b.notes}</p>}
      </div>
    </section>
  )
}

/** Another book being read: one row, with Update opening a small box in place. */
function AlsoReading({ book: b, onOpen, onSave }) {
  const [draft, setDraft] = useState(null) // null | text while updating
  const n = draft === null ? null : percentFrom(draft)
  return (
    <section className="lb-card lb-book-row" aria-label={`Also reading: ${b.title}`} data-testid="also-reading">
      <BookCover key={coverId(b)} book={b} size="small" />
      <span className="lb-li-text">
        <button type="button" className="lb-book-name lb-li-t" onClick={onOpen} aria-label={`Open ${b.title}`}>
          {b.title}
        </button>
        <span className="lb-sub lb-li-t">{[b.author, 'also reading'].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="lb-book-row-bar">
        <span className="lb-bar is-pos" role="img" aria-label={`${b.progress ?? 0}% read`}>
          <i style={{ width: `${b.progress ?? 0}%` }} />
        </span>
        <span className="lb-num">{b.progress ?? 0}%</span>
      </span>
      {draft === null ? (
        <button type="button" className="lb-btn is-sm" onClick={() => setDraft(b.progress === null ? '' : String(b.progress))} aria-label={`Update ${b.title}`}>
          Update
        </button>
      ) : (
        <form
          className="lb-book-row-edit"
          onSubmit={(e) => {
            e.preventDefault()
            if (n === null) return
            if (n !== b.progress) onSave(n)
            setDraft(null)
          }}
        >
          <input className="lb-in" type="number" min={0} max={100} inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={`How far through ${b.title} (%)`} autoFocus />
          <button type="submit" className="lb-btn is-pri is-sm" disabled={n === null}>
            Save
          </button>
          <button type="button" className="lb-link" onClick={() => setDraft(null)}>
            Cancel
          </button>
        </form>
      )}
    </section>
  )
}

function BookForm({ book, finishing = false, today, onSave, onDelete, onClose }) {
  const editing = Boolean(book)
  const [title, setTitle] = useState(book?.title ?? '')
  const [author, setAuthor] = useState(book?.author ?? '')
  const [status, setStatus] = useState(finishing ? 'finished' : book?.status ?? 'want') // "I finished it" opens straight on Finished, ready for a rating
  const [progress, setProgress] = useState(book?.status === 'reading' && book.progress !== null ? String(book.progress) : '')
  const [rating, setRating] = useState(book?.rating ?? 0)
  const [finishedOn, setFinishedOn] = useState(book?.finishedOn ?? today)
  const [notes, setNotes] = useState(book?.notes ?? '')
  const [isbn, setIsbn] = useState(book?.isbn ?? '')
  const [error, setError] = useState('')

  const submit = (e) => {
    e.preventDefault()
    if (!title.trim()) return setError('Please give the book a title.')
    if (status === 'reading' && progress !== '') {
      const n = Number(progress)
      if (!Number.isFinite(n) || n < 0 || n > 100) return setError('How far through must be a number from 0 to 100.')
    }
    const digits = isbn.replace(/[^0-9Xx]/g, '')
    if (digits && !cleanIsbn(isbn)) return setError('An ISBN has 10 or 13 digits.')
    onSave({ title, author, status, progress: progress === '' ? null : progress, rating: rating || null, finishedOn, notes, isbn })
  }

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
