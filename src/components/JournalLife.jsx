// Small drawings that only the Journal look shows on the Life pages (Step 238). Each one repeats something the
// page already says, so the page misses nothing without it.

import { useJournalLook } from '../lib/journalLook'
import { dateSlip, tallyBundles } from '../lib/journalLife'
import { fromDateKey } from '../lib/dates'

const short = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

const STROKES = ['M5 3 4 21', 'M11 2 10.500 21', 'M17 3 16.500 22', 'M23 2 22.500 21', 'M1 17 27 6']
/** A count in bundles of five, the way it is kept on paper. The number itself is always written beside it. */
export function Tally({ n }) {
  const { worn: shown } = useJournalLook()
  const bundles = shown ? tallyBundles(n) : []
  if (!bundles.length) return null
  return (
    <span className="jl-tally" aria-hidden="true">
      {bundles.map((count, i) => (
        <svg key={i} width="28" height="24" viewBox="0 0 28 24">
          {STROKES.slice(0, count).map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      ))}
    </span>
  )
}

/** The last seven days' energy as stacks of ten blocks. `days` is oldest first and ends today. */
export function EnergyCard({ days }) {
  const { shown } = useJournalLook()
  const week = days.slice(-7)
  if (!shown || week.every((d) => d.value === null)) return null
  const name = (d) => fromDateKey(d.key).toLocaleDateString('en-US', { weekday: 'short' })
  return (
    <section className="card jl-energy" aria-labelledby="jl-energy-title" data-testid="jl-energy">
      <header className="health-card-head">
        <h2 id="jl-energy-title">Energy</h2>
        <span className="health-card-sub">Out of 10</span>
      </header>
      <ol>
        {week.map((d) => (
          <li key={d.key}>
            <b>{d.value ?? '—'}</b>
            <span className="jl-blocks" aria-hidden="true">
              {Array.from({ length: 10 }, (_, i) => (
                <i key={i} className={i < (d.value ?? 0) ? 'is-on' : ''} />
              ))}
            </span>
            <small>{name(d)}</small>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** The slip in the back of a library book: this year's finished books, stamped with their dates. */
export function DateSlip({ books, year, goal }) {
  const { shown } = useJournalLook()
  if (!shown) return null
  const places = dateSlip(books, year, goal)
  return (
    <section className="bl-card jl-slip" aria-label={`Finished in ${year}`} data-testid="jl-slip">
      <h2>Date finished</h2>
      <ol>
        {places.map((b, i) =>
          b ? (
            <li key={b.id}>
              <b>{short(b.finishedOn)}</b>
              <span title={b.title}>{b.title}</span>
            </li>
          ) : (
            <li key={`empty-${i}`} aria-hidden="true" />
          ),
        )}
      </ol>
    </section>
  )
}

/** The book's chapters and practice tests as a trail across squared paper. */
export function StudyTrail({ stops }) {
  const { shown } = useJournalLook()
  if (!shown) return null
  const x = (i) => 2 + ((i + 0.5) / stops.length) * 96
  const y = (i) => 50 + Math.sin(i * 0.85) * 22
  // The words stand clear of the stops beside them: over a stop the trail goes down from, under one it climbs from.
  const last = (i) => i > stops.length - 4
  const under = (i) => y(last(i) ? i - 1 : i + 1) < y(i)
  const at = stops.find((s) => s.here)
  const chapters = stops.filter((s) => !s.test)
  const label = `${chapters.filter((s) => s.done).length} of ${chapters.length} chapters done${at ? `; you are at ${at.test ? at.name : `chapter ${at.name}`}` : ''}`
  return (
    <section className="bl-card jl-trail" role="img" aria-label={label} data-testid="jl-trail">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={stops.map((_, i) => `${x(i)},${y(i)}`).join(' ')} vectorEffect="non-scaling-stroke" />
      </svg>
      {stops.map((s, i) => (
        <span key={s.key} className={`${s.test ? 'is-test' : ''} ${s.done ? 'is-done' : ''} ${s.here ? 'is-here' : ''}`} style={{ left: `${x(i)}%`, top: `${y(i)}%` }} aria-hidden="true">
          {s.test ? s.name.replace('Test ', '') : s.name}
          {s.here && <em className={`${under(i) ? 'is-under' : ''} ${last(i) ? 'is-last' : ''}`}>You are here</em>}
        </span>
      ))}
    </section>
  )
}
