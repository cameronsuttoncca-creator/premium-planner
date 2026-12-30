// What to read next (Step 282, design A "One good pick"): one waiting book with why it fits, and what might not. It
// stands on Books in every look: beside three others on a computer, by itself on a phone, and under the shelf in the Heirloom.

import { useMemo, useState } from 'react'
import { COVER_TONES, coverTone } from '../lib/books'
import { NEXT_WAYS, besides, nextBooks, seriesOf, shortTitle } from '../lib/nextBook'
import { BookCover } from './BookCover'

const coverId = (b) => `${b.id}|${b.isbn}|${b.title}|${b.author}|${b.cover?.length ?? 0}|${b.cover?.slice(-24) ?? ''}`
const NOTHING = {
  none: 'Books you want to read wait here.',
  passed: 'You’ve said no to every book that’s waiting. To bring one back, open it and untick “Don’t suggest this one”.',
  pages: 'None of your waiting books say how long they are. Open one and add its pages.',
  genres: 'This needs the genre of the books you’ve read and want to read. Open a book to add it.',
  fit: 'None of your waiting books is like that.',
}

/** A cover with its title and author on it, or the picture when there is one. */
function TitledCover({ book }) {
  return (
    <span className="nb-cloth" style={{ background: coverTone(book.title, COVER_TONES) }}>
      <b>{shortTitle(book.title)}</b>
      <small>{book.author}</small>
      <BookCover key={coverId(book)} book={book} />
    </span>
  )
}

export function NextBook({ books, look = 'wide', onEdit, onOpen }) {
  const [way, setWay] = useState('best')
  const [chosen, setChosen] = useState(null) // a book's id; without one, the first in the list
  const [did, setDid] = useState(null) // { text, id, back }: the last thing pressed, to take back
  const { list, why } = useMemo(() => nextBooks(books, way), [books, way])
  const at = Math.max(0, list.findIndex((x) => x.book.id === chosen))
  const pick = list[at]
  const others = useMemo(() => (look === 'wide' && pick ? besides(books, way, pick.book.id) : []), [books, way, pick, look])
  // With nothing waiting there is nothing to choose between, but the last thing pressed can still be taken back.
  const waiting = books.some((b) => b.status === 'want')

  const name = (b) => shortTitle(b.title)
  const start = (b) => {
    onEdit(b.id, { status: 'reading', progress: 0 })
    setDid({ text: `You’ve started ${name(b)}.`, id: b.id, back: { status: 'want' } })
    setChosen(null)
  }
  const pass = (b) => {
    onEdit(b.id, { skip: true })
    setDid({ text: `${name(b)} won’t be suggested again. It’s still on your list.`, id: b.id, back: { skip: false } })
    setChosen(list[at + 1]?.book.id ?? null)
  }
  const undo = () => {
    onEdit(did.id, did.back)
    setChosen(did.id)
    setDid(null)
  }
  const series = pick ? seriesOf(pick.book.title) : null

  return (
    <section className={`nb is-${look}`} aria-label="What to read next" data-testid="next-book">
      <div className="nb-top">
        <h2>What to read next</h2>
        {waiting && (
          <div className="nb-ways" role="group" aria-label="Choose by">
            {NEXT_WAYS.map((w) => (
              <button
                key={w.id}
                type="button"
                aria-pressed={way === w.id}
                onClick={() => {
                  setWay(w.id)
                  setChosen(null)
                }}
              >
                {w.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {did && (
        <p className="nb-did" role="status">
          {did.text}{' '}
          <button type="button" className="text-button" onClick={undo}>
            Undo
          </button>
        </p>
      )}
      {!pick ? (
        <p className="nb-none">{NOTHING[why]}</p>
      ) : (
        <div className="nb-card" data-whole>
          <button type="button" className="nb-cover" onClick={() => onOpen(pick.book)} aria-label={`Open ${pick.book.title}`}>
            <TitledCover book={pick.book} />
          </button>
          <div className="nb-words">
            <h3 data-testid="next-title">{name(pick.book)}</h3>
            <p className="nb-by">
              {[pick.book.author, series ? `${series.name}, book ${series.n}` : null, pick.book.pages ? `${pick.book.pages.toLocaleString('en-US')} pages` : null].filter(Boolean).map((t) => (
                <span key={t}>{t}</span>
              ))}
            </p>
            <ul className="nb-why" aria-label="Why this one">
              {pick.yes.map((t) => (
                <li key={t}>{t}</li>
              ))}
              {pick.no.map((t) => (
                <li key={t} className="is-no">
                  <span className="visually-hidden">But: </span>
                  {t}
                </li>
              ))}
            </ul>
            <div className="nb-buttons">
              <button type="button" className="button button-primary" onClick={() => start(pick.book)} aria-label={`Start reading ${pick.book.title}`}>
                Start reading
              </button>
              {list.length > 1 && (
                <button type="button" className="button button-ghost" onClick={() => setChosen(list[(at + 1) % list.length].book.id)}>
                  Show another
                </button>
              )}
              <button type="button" className="button button-ghost" onClick={() => pass(pick.book)} aria-label={`Not for me: ${pick.book.title}`}>
                Not for me
              </button>
            </div>
          </div>
          {others.length > 0 && (
            <div className="nb-others">
              <h3>Also a good fit</h3>
              <ul>
                {others.map(({ book, yes }) => (
                  <li key={book.id}>
                    <button type="button" onClick={() => setChosen(book.id)} aria-label={`Show ${name(book)}`}>
                      <BookCover key={coverId(book)} book={book} size="small" />
                      <span>
                        <b>{name(book)}</b>
                        <small>{yes[0] ?? book.author}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
