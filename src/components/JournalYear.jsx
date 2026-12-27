// Step 246: the Year in the Heirloom: a black album whose cards are held by gold corners (901), and the timeline as
// moments pegged to a string (903). The figures come from YearReview.jsx and LifeTimeline.jsx.

import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { spinesOf } from '../lib/journalHouse'
import { nameOn, strings } from '../lib/journalLast'
import { whenLabel, whereLabel } from '../lib/travelLog'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { RoundStamp, Spread } from './JournalMoney'

/** A card in the album, held by gold corners. */
const Mount = ({ className = '', children, ...rest }) => (
  <section className={`jy-mount ${className}`} {...rest}>
    {children}
    <i className="jy-corners" aria-hidden="true" />
  </section>
)

/** 901: the album. `tags`, `notes` and `card(id)` are the page's own figures; `onEdit` opens the reflection. */
export function YearAlbum({ data, year, name, six, notes, card, streak, reflection, onEdit, onNavigate }) {
  const { spines } = spinesOf(data.books?.items ?? [], String(year), 0)
  const best = (data.travel?.experiences ?? [])
    .filter((e) => e.date.startsWith(String(year)) && (e.favorite || (e.rating ?? 0) >= 9))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 2)
  return (
    <Spread
      className="jy-album"
      left={
        <>
          {six}
          {notes}
          <div className="jm-pair jy-two">
            <Mount className="yr-card" data-testid="yr-card-money" aria-labelledby="yr-h-money">
              {card('money')}
            </Mount>
            <Mount className="yr-card" data-testid="yr-card-planner" aria-labelledby="yr-h-planner">
              {card('planner')}
            </Mount>
          </div>
          <div className="jy-bits">
            {best.map((e, i) => (
              <button key={e.id} type="button" className={`jy-ticket is-${i}`} onClick={() => onNavigate('travel@journal')} aria-label={`${e.name}: open the trip journal`}>
                <span>
                  <b>{e.name}</b>
                  <small>{[whereLabel(e), whenLabel(e.date)].filter(Boolean).join(', ')}</small>
                </span>
                <i aria-hidden="true">Admit</i>
              </button>
            ))}
            {streak && <RoundStamp big={`${streak.days} ${streak.days === 1 ? 'day' : 'days'}`} small="longest streak" />}
          </div>
        </>
      }
      right={
        <>
          {spines.length > 0 && (
            <Mount className="jy-read">
            <h2>
              Read, {spines.length} {spines.length === 1 ? 'book' : 'books'}
            </h2>
            <div className="jy-shelf" role="img" aria-label={`Books finished: ${spines.map((s) => s.book.title).join(', ')}`}>
              {spines.map(({ book, tone, height, wide }) => (
                <span key={book.id} className={`jr-spine is-t${tone} is-w${wide}`} style={{ height: height * 0.8 }}>
                  <span>{book.title}</span>
                </span>
              ))}
            </div>
            </Mount>
          )}
          <div className="jm-pair jy-two">
            <Mount className="yr-card" data-testid="yr-card-growth" aria-labelledby="yr-h-growth">
              {card('growth')}
            </Mount>
            <Mount className="yr-card" data-testid="yr-card-travel" aria-labelledby="yr-h-travel">
              {card('travel')}
            </Mount>
          </div>
          <div className="jy-refl" id="yr-reflection" data-testid="yr-reflection">
            <Mount className="jy-best" aria-label="Highlights">
              <h2>The best of it</h2>
              <p className={reflection?.highlights ? '' : 'is-empty'}>{reflection?.highlights || 'What went well this year? Not written yet.'}</p>
            </Mount>
            <section className="jy-letter" aria-label={`Lessons and goals from ${year}`}>
              <h2>Dear January,</h2>
              <h3>What I learned</h3>
              <p className={reflection?.lessons ? '' : 'is-empty'}>{reflection?.lessons || 'Not written yet.'}</p>
              <h3>What I want from you</h3>
              <p className={reflection?.goals ? '' : 'is-empty'}>{reflection?.goals || 'Not written yet.'}</p>
              <footer>
                <button type="button" className="button" onClick={onEdit}>
                  {reflection?.highlights || reflection?.lessons || reflection?.goals ? 'Edit the letter' : 'Write the letter'}
                </button>
                {name && <b>{name}</b>}
              </footer>
            </section>
          </div>
        </>
      }
    />
  )
}

const PAPERS = { travel: 'is-kraft', books: 'is-cream', money: 'is-green', goals: '', moments: 'is-cream' }

/** One list over the two pages: how many of its `rows` lie on the left one. The book says so once it has measured them. */
const shares = {}
function useFlow(name, rows) {
  const [share, setShare] = useState(() => shares[name] ?? Math.ceil(rows.length / 2))
  const left = useRef(null)
  const any = rows.length > 0
  useLayoutEffect(() => {
    const el = left.current
    // (Before it is drawn, but not while React is still putting this page up.)
    const onFlow = (e) => {
      e.preventDefault() // heard
      queueMicrotask(() => flushSync(() => setShare((shares[name] = e.detail))))
    }
    el?.addEventListener('book:flow', onFlow)
    el?.dispatchEvent(new CustomEvent('book:back', { bubbles: true })) // it may have been measured already
    return () => el?.removeEventListener('book:flow', onFlow)
  }, [name, any])
  return [left, rows.slice(0, Math.max(share, 1)), rows.slice(Math.max(share, 1))]
}

/** 903: every moment pegged to a string, newest first: along the strings of the left page, then of the right. */
export function MomentString({ years, when, onOpen, controls, empty }) {
  const small = useNarrowScreen('(max-width: 1100px)')
  const wide = !useNarrowScreen('(max-width: 1650px)')
  const [flow, left, right] = useFlow('string', strings(years, small ? 2 : wide ? 4 : 3))
  const side = (rows, ref) => (
    <section ref={ref} className={`jy-run ${wide ? 'is-wide' : small ? 'is-small' : ''}`} data-rows="" aria-label="Moments" data-flow="" data-of="moments" data-note="Your life">
      {rows.map((row) => (
        <ul key={row[0].id}>
          {row.map((e) => (
            <li key={e.id}>
              {e.first && <h2>{e.year}</h2>}
              <button type="button" className={`jy-card ${PAPERS[e.group] ?? ''}`} onClick={() => onOpen(e)} data-testid="lt-row">
                <small>{`${when(e.date)}${e.date.length > 7 ? ',' : ''} ${e.year}`}</small>
                <b>{nameOn(e.title, e.date)}</b>
                {/* (The paper says that it is a trip.) */}
                {e.detail && <span>{e.detail.replace(/^Trip · /, '')}</span>}
              </button>
            </li>
          ))}
        </ul>
      ))}
    </section>
  )
  return (
    <Spread
      className="jy-string"
      left={
        <>
          {controls}
          {empty || side(left, flow)}
        </>
      }
      right={!empty && side(right)}
    />
  )
}

/** The same as a list: a ledger with the years down its margin, from the left page on to the right. */
export function MomentLedger({ years, row, controls, empty }) {
  const rows = years.flatMap((y) => y.events.map((e, i) => ({ e, year: y.year, first: i === 0 })))
  const [flow, left, right] = useFlow('list', rows)
  const side = (list, ref) => (
    <section className="jy-ledger" aria-label="Moments" data-of="moments" data-note="Your life">
      <ol ref={ref} data-flow="">
        {list.map(({ e, year, first }, i) => (
          <li key={e.id} className={first ? 'is-first' : i === 0 ? 'is-on' : ''}>
            <h2>{year}</h2>
            {row(e)}
          </li>
        ))}
      </ol>
    </section>
  )
  return (
    <Spread
      className="jy-lines"
      left={
        <>
          {controls}
          {empty || side(left, flow)}
        </>
      }
      right={!empty && side(right)}
    />
  )
}
