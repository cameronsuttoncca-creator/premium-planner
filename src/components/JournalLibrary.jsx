// Step 245: the Heirloom's Library: the shelf beside the book you are reading (501), every book beside the stars
// they got (503), and one book opened beside its notes. The same books and the same actions as the other looks.

import { useState } from 'react'
import { fromDateKey, toDateKey } from '../lib/dates'
import { inWords, spinesOf, spineTone, starCounts } from '../lib/journalHouse'
import { BookCover } from './BookCover'
import { Clip, Rosette, Scrap, Tape } from './BookParts'
import { DateSlip } from './JournalLife'
import { Spread } from './JournalMoney'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDay = (key) => fmt(key, { month: 'long', day: 'numeric', year: 'numeric' })
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`
const coverId = (b) => `${b.id}|${b.isbn}|${b.title}|${b.author}|${b.cover?.length ?? 0}|${b.cover?.slice(-24) ?? ''}`
const STEP = 5

function Shelf({ books, y, onOpen }) {
  const { spines, gaps } = spinesOf(books, y.year, y.goal)
  if (!spines.length && !gaps) return <p className="jr-shelf-empty">Books you finish in {y.year} stand here.</p>
  return (
    <div className="jr-shelf" data-whole role="group" aria-label={`Finished in ${y.year}`} data-testid="book-shelf">
      {spines.map(({ book, tone, height, wide }) => (
        <span key={book.id} className="jr-slot">
          <button type="button" className={`jr-spine is-t${tone} is-w${wide}`} style={{ '--tall': `${height}px` }} onClick={() => onOpen(book.id)} aria-label={`Open ${book.title}`} title={book.title}>
            <span>{book.title}</span>
          </button>
        </span>
      ))}
      {Array.from({ length: gaps }, (_, i) => (
        <span key={i} className="jr-slot" aria-hidden="true">
          <i className="jr-gap" style={{ '--tall': `${128 + ((i * 3) % 4) * 9}px` }} />
        </span>
      ))}
    </div>
  )
}

/** How far through a book is, in ink, with buttons to move it on. */
function ReadBar({ book, onEdit, onFinish }) {
  const at = book.progress ?? 0
  const move = (by) => onEdit(book.id, { progress: Math.max(0, Math.min(100, at + by)) })
  return (
    <>
      <span className="jr-bar" role="img" aria-label={`${at}% read`}>
        <i style={{ width: `${at}%` }} />
      </span>
      <div className="jr-buttons">
        <button type="button" className="button button-primary" onClick={() => move(STEP)} disabled={at >= 100} aria-label={`${book.title}: ${STEP}% further`}>
          Read {STEP}% more
        </button>
        <button type="button" className="button button-ghost" onClick={() => move(-STEP)} disabled={at <= 0} aria-label={`${book.title}: ${STEP}% back`}>
          {STEP}% back
        </button>
        <button type="button" className="button button-ghost" onClick={() => onFinish(book)}>
          Finished it
        </button>
      </div>
    </>
  )
}

/** 501: this year's shelf and what is next, beside the book you are in. */
export function ReadingPages({ books, y, readingNow, wanted, empty, onOpen, onEdit, onFinish, onAll }) {
  // The words on the scrap are yours: from the book you are in, or the last one you finished with a note.
  const noted = readingNow.find((b) => b.notes) ?? books.filter((b) => b.status === 'finished' && b.notes).sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? ''))[0]
  return (
    <Spread
      className="jr-reading"
      left={
        <>
          <Shelf books={books} y={y} onOpen={onOpen} />
          <section className="jr-next" data-stays data-of="books" aria-label="Up next" data-testid="books-up-next">
            <h2>Up next</h2>
            {wanted.length === 0 ? (
              <p>Books you want to read wait here.</p>
            ) : (
              <ul>
                {wanted.map((b) => (
                  <li key={b.id}>
                    <button type="button" className="jr-cover" onClick={() => onOpen(b.id)} aria-label={`Open ${b.title}`}>
                      <Cover book={b} />
                    </button>
                    <button type="button" className="button jr-start" onClick={() => onEdit(b.id, { status: 'reading', progress: 0 })} aria-label={`Start reading ${b.title}`}>
                      Start
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {wanted.length > 6 && (
              <button type="button" className="text-button" onClick={() => onAll('want')}>
                See all {wanted.length}
              </button>
            )}
          </section>
        </>
      }
      right={
        <>
          {empty}
          {!empty && readingNow.length === 0 && (
            <section className="jr-card" aria-label="Reading now" data-testid="reading-now">
              <small className="jr-tag">Reading now</small>
              <p className="jr-none">Nothing open right now. Press Start under a book to begin it.</p>
            </section>
          )}
          <div className="jr-desk">
            {readingNow.length > 0 && (
              <ul className="bo-reading" aria-label="Reading now" data-testid="reading-now">
                {readingNow.map((b) => (
                  <li key={b.id} className="jr-card">
                    <Clip />
                    <small className="jr-tag">Reading now</small>
                    <h2>
                      <button type="button" className="book-title" onClick={() => onOpen(b.id)}>
                        {b.title}
                      </button>
                    </h2>
                    {b.author && <p className="jr-by">{b.author}</p>}
                    <p className="jr-far">
                      <b>{b.progress ?? 0}%</b> read
                    </p>
                    <ReadBar book={b} onEdit={onEdit} onFinish={onFinish} />
                  </li>
                ))}
              </ul>
            )}
            {books.length > 0 && <DateSlip books={books} year={y.year} goal={y.goal} />}
          </div>
          {noted && (
            <Scrap seed={61} className="jr-said" aria-label={`Your note on ${noted.title}`}>
              <p className="jm-pen">{noted.notes.length > 220 ? `${noted.notes.slice(0, 220).trimEnd()}…` : noted.notes}</p>
              <button type="button" className="text-button" onClick={() => onOpen(noted.id)}>
                {noted.title}
              </button>
            </Scrap>
          )}
        </>
      }
    />
  )
}

/** A cloth cover with its title on it, or the picture when there is one. */
function Cover({ book }) {
  return (
    <span className={`jr-cloth is-t${spineTone(book)}`}>
      <b>{book.title}</b>
      <Rosette size={96} />
      {book.author && <small>{book.author}</small>}
      <BookCover key={coverId(book)} book={book} />
    </span>
  )
}

/** 503: the whole list (as the other looks have it) beside how the books rated. */
export function AllBooksPages({ list, books, y, readingNow, wanted, onOpen, onReading }) {
  const stars = starCounts(books)
  const most = Math.max(...stars.map((s) => s.count), 1)
  return (
    <Spread
      className="jr-all"
      left={list}
      right={
        <>
          {stars.length > 0 && (
            <section className="jr-stars" aria-labelledby="jr-stars" data-testid="stat-rating">
              <h2 id="jr-stars">How they rated</h2>
              <ul>
                {stars.map((s) => (
                  <li key={s.stars}>
                    <span role="img" aria-label={plural(s.stars, 'star')}>
                      {'★'.repeat(s.stars)}
                    </span>
                    <i aria-hidden="true">
                      <b style={{ width: `${(s.count / most) * 100}%` }} />
                    </i>
                    <b aria-label={plural(s.count, 'book')}>{s.count}</b>
                  </li>
                ))}
              </ul>
              <p>
                Average <b data-testid="book-avg">{y.avgRating}</b>
              </p>
            </section>
          )}
          <div className="jm-pair" data-papers>
            {wanted.length > 0 && (
              <section className="jr-kraft" aria-labelledby="jr-wanted">
                <Tape tone="is-green" />
                <h2 id="jr-wanted">Up next</h2>
                <ul>
                  {wanted.slice(0, 5).map((b) => (
                    <li key={b.id}>
                      <button type="button" onClick={() => onOpen(b.id)}>
                        <b>{b.title}</b>
                        {b.author && <small>{b.author}</small>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {y.topAuthors.length > 0 && (
              <Scrap seed={71} tone="paper" className="jr-authors" aria-label="Favourite authors" data-testid="book-authors">
                <h2>Favourite authors</h2>
                <ul>
                  {y.topAuthors.map((a) => (
                    <li key={a.name}>
                      <span>{a.name}</span>
                      <small>{a.count} books</small>
                    </li>
                  ))}
                </ul>
              </Scrap>
            )}
            <div className="jr-turn">
              {y.goal > 0 && <p className="jm-sticky">{y.toGo === 0 ? `All ${y.goal} read. The goal is met.` : `${inWords(y.toGo)} more by New Year, ${plural(y.daysLeft, 'day')} left.`}</p>}
              <button type="button" className="button button-primary" onClick={onReading}>
                {readingNow.length ? 'Reading now, 501' : 'The shelf, 501'}
              </button>
            </div>
          </div>
        </>
      }
    />
  )
}

/** One book lying open: its cover and its card, and your notes on ruled paper. */
export function OneBookPages({ book, others, statusLabel, stars, onEdit, onFinish, onOpen }) {
  const [notes, setNotes] = useState(book.notes)
  const [saved, setSaved] = useState(book.notes)
  if (saved !== book.notes) {
    setSaved(book.notes)
    if (notes.trim() !== book.notes) setNotes(book.notes) // changed in the form, not here
  }
  const added = book.createdAt && !book.createdAt.startsWith('1970') ? toDateKey(new Date(book.createdAt)) : null
  const facts = [
    ['Status', statusLabel],
    added && ['On the list', longDay(added)],
    book.finishedOn && ['Finished', longDay(book.finishedOn)],
    book.rating && ['Stars', stars],
    book.isbn && ['ISBN', book.isbn],
  ].filter(Boolean)
  return (
    <Spread
      className="jr-one"
      data-testid="book-page"
      left={
        <>
          <div className="jr-lying">
            <span className="jr-block">
              <Cover book={book} />
            </span>
            <section className="jr-slip" aria-label="About this book">
              <Clip />
              <dl>
                {facts.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
          {book.status === 'reading' && (
            <section className="jr-card" aria-label="How far through">
              <p className="jr-far">
                <b>{book.progress ?? 0}%</b> read
              </p>
              <ReadBar book={book} onEdit={onEdit} onFinish={onFinish} />
            </section>
          )}
          {book.status === 'want' && (
            <button type="button" className="button button-primary jr-begin" onClick={() => onEdit(book.id, { status: 'reading', progress: 0 })} aria-label={`Start reading ${book.title}`}>
              Start reading
            </button>
          )}
        </>
      }
      right={
        <>
          <label className="jr-margin">
            <span>Notes in the margin</span>
            <textarea
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value)
                onEdit(book.id, { notes: e.target.value })
              }}
              maxLength={2000}
              placeholder="A favourite line, who recommended it, what stayed with you"
              aria-label="Your notes on this book"
            />
          </label>
          {others.length > 0 && (
            <Scrap seed={53} className="jr-also" aria-label={`Also by ${book.author}`}>
              <h2>Also by {book.author}</h2>
              <ul>
                {others.slice(0, 5).map((b) => (
                  <li key={b.id}>
                    <button type="button" className="text-button" onClick={() => onOpen(b.id)}>
                      {b.title}
                    </button>
                  </li>
                ))}
              </ul>
            </Scrap>
          )}
        </>
      }
    />
  )
}
