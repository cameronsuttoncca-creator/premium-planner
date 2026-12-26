// Step 241: Habits in the Journal look on a computer, as in the design concept (13): one page of dots with the
// whole month in inked squares, and the month's sleep and energy, the routines and the year's books below it.
// Only the drawing is here: a square means the same as in the other looks (habitSquare), and opens the same panel.

import { useEffect, useRef } from 'react'
import { describeStreak, describeTarget, habitSquare, habitStreak } from '../lib/habits'
import { addDays, fromDateKey, todayKey } from '../lib/dates'
import { dayProgress, isScheduled, nextScheduledDay, stepsOn } from '../lib/routines'
import { formatHours } from '../lib/health'
import { bookYear } from '../lib/books'
import { bookShelf, monthDays, monthEnergy, monthSleep, sleepScale } from '../lib/journalHabits'
import { CheckIcon } from './Icons'
import { EdgeTabs } from './JournalEdge'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDay = (key) => fmt(key, { weekday: 'long', month: 'long', day: 'numeric' })
const num = (n) => String(Math.round(n * 100) / 100)
const unitOf = (h) => h.unit || (h.target === 1 ? 'time' : 'times')

/** The sheet of dots, punched for a binder, with Planner's pages as tabs down its side. */
export function DotPage({ onNavigate, children }) {
  return (
    <div className="jh-desk">
      <div className="jh-page">
        <span className="jh-holes" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        {children}
      </div>
      <EdgeTabs section="planner" view="habits" onSelect={onNavigate} />
    </div>
  )
}

/** Every habit's month: a square a day. */
function MonthSquares({ habits, target, days, today, selected, onSelect }) {
  const box = useRef(null)
  // In a small window the month scrolls sideways: start where today is.
  useEffect(() => {
    const el = box.current
    const now = el?.querySelector('thead .is-today')
    if (now && el.scrollWidth > el.clientWidth) el.scrollLeft = now.offsetLeft - el.clientWidth + now.offsetWidth * 4
  }, [days])
  if (!habits.length) return <p className="jh-none">No habits yet. Add one with a target, like “Run 3 times per week” or “8 glasses of water per day”.</p>
  return (
    <div className="jh-scroll" ref={box}>
      <table className="jh-month" data-testid="habit-month">
        <thead>
          <tr>
            <th scope="col">
              {target ? <span className="jh-target" data-testid="sheet-habits-on-target">{target}</span> : <span className="visually-hidden">Habit</span>}
            </th>
            {days.map((k) => (
              <th key={k} scope="col" className={k === today ? 'is-today' : ''} title={longDay(k)}>
                {Number(k.slice(8))}
              </th>
            ))}
            <th scope="col">Streak</th>
          </tr>
        </thead>
        <tbody>
          {habits.map((h) => {
            const streak = habitStreak(h, today)
            return (
              <tr key={h.id} data-testid="habit" aria-label={h.name}>
                <th scope="row">
                  <button type="button" className={`jh-name ${h.name.length > 11 ? 'is-long' : ''}`} title={h.name} onClick={() => onSelect({ kind: 'habit', id: h.id, day: today }, true)}>
                    {h.name}
                  </button>
                  <small>{describeTarget(h)}</small>
                </th>
                {days.map((k) => {
                  const sq = habitSquare(h, k, today)
                  const on = selected?.kind === 'habit' && selected.id === h.id && selected.day === k
                  return (
                    <td key={k} className={k === today ? 'is-today' : ''}>
                      <button
                        type="button"
                        className={`jh-sq is-${sq.state} ${on ? 'is-selected' : ''}`}
                        disabled={sq.future}
                        aria-pressed={on}
                        aria-label={`${h.name}, ${longDay(k)}: ${num(sq.amount)} ${unitOf(h)}`}
                        title={sq.future ? undefined : `${fmt(k, { month: 'short', day: 'numeric' })}: ${num(sq.amount)} ${unitOf(h)}`}
                        onClick={() => onSelect({ kind: 'habit', id: h.id, day: k })}
                        data-day={k}
                      />
                    </td>
                  )
                })}
                <td data-testid="habit-streak">{streak ? describeStreak(h, streak) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const W = 590
const H = 190
/** The nights as an inked line; an open dot is a night under 7 hours. */
function Sleep({ sleep, days, monthName, isNow, onNavigate }) {
  if (!sleep)
    return (
      <section className="jh-sleep" aria-labelledby="jh-sleep">
        <header>
          <h2 id="jh-sleep">Sleep</h2>
        </header>
        <p className="jh-none">
          No nights logged in {monthName}.{' '}
          <button type="button" className="text-button" onClick={() => onNavigate('health')}>
            Open Health
          </button>
        </p>
      </section>
    )
  const { low, high } = sleepScale(sleep.nights)
  const end = isNow ? Math.max(sleep.last.day, 7) : days.length
  const x = (day) => 50 + ((day - 1) / (end - 1)) * (W - 70)
  const y = (hours) => 12 + ((high - hours) / (high - low)) * (H - 24)
  // Nights in a row are joined; a night that wasn't logged leaves a gap.
  const line = sleep.nights.map((n, i) => `${i && sleep.nights[i - 1].day === n.day - 1 ? 'L' : 'M'}${x(n.day).toFixed(1)} ${y(n.hours).toFixed(1)}`).join('')
  const marks = [1, 5, 10, 15, 20, 25, 30].filter((d) => d <= end && end - d !== 1).concat(end % 5 && end > 1 ? [end] : [])
  const short = sleep.nights.filter((n) => n.hours < 7).length
  return (
    <section className="jh-sleep" aria-labelledby="jh-sleep" data-testid="jh-sleep">
      <header>
        <h2 id="jh-sleep">Sleep</h2>
        <p>
          Average <b>{formatHours(sleep.average)}</b>, {isNow ? 'latest' : `${fmt(sleep.last.key, { month: 'short', day: 'numeric' })}`} <b>{formatHours(sleep.last.hours)}</b>
        </p>
      </header>
      <svg viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label={`Hours slept on ${sleep.nights.length} nights in ${monthName}: ${formatHours(sleep.average)} on average, ${short} under 7 hours`}>
        <rect x="42" y={y(Math.min(9, high))} width={W - 44} height={y(7) - y(Math.min(9, high))} className="jh-good" />
        {Array.from({ length: high - low + 1 }, (_, i) => low + i).map((h) => (
          <g key={h}>
            <path d={`M42 ${y(h)}H${W - 2}`} className="jh-rule" />
            {(high - low < 6 || h % 2 === 1) && (
              <text x="34" y={y(h) + 5} textAnchor="end">
                {h}h
              </text>
            )}
          </g>
        ))}
        <path d={line} className="jh-line" />
        {sleep.nights.map((n) => (
          <circle key={n.key} cx={x(n.day)} cy={y(n.hours)} r="3.8" className={n.hours < 7 ? 'is-short' : ''}>
            <title>{`${fmt(n.key, { month: 'short', day: 'numeric' })}: ${formatHours(n.hours)}`}</title>
          </circle>
        ))}
        {marks.map((d) => (
          <text key={d} x={x(d)} y={H + 18} textAnchor="middle">
            {d}
          </text>
        ))}
      </svg>
      {short > 0 && <p className="jh-pen">Open dots are nights under 7 hours.</p>}
    </section>
  )
}

function Energy({ energy, monthName, today, onNavigate }) {
  return (
    <section className="jh-energy" aria-labelledby="jh-energy" data-testid="jh-energy">
      <h2 id="jh-energy">Energy</h2>
      {energy.logged === 0 ? (
        <p className="jh-none">
          None logged in {monthName}.{' '}
          <button type="button" className="text-button" onClick={() => onNavigate('health')}>
            Open Health
          </button>
        </p>
      ) : (
        <>
          <ol>
            {Array.from({ length: energy.lead }, (_, i) => (
              <li key={`lead-${i}`} className="is-lead" aria-hidden="true" />
            ))}
            {energy.days.map((d) => {
              const said = `${fmt(d.key, { month: 'short', day: 'numeric' })}: ${d.value === null ? (d.key > today ? 'to come' : 'not logged') : `${d.value} of 10`}`
              return <li key={d.key} className={d.level ? `is-e${d.level}` : ''} title={said} aria-label={said} />
            })}
          </ol>
          <p className="jh-key" aria-hidden="true">
            Low <i className="is-e1" />
            <i className="is-e2" />
            <i className="is-e3" />
            <i className="is-e4" />
            <i className="is-e5" /> High
          </p>
        </>
      )}
    </section>
  )
}

/** Each routine: today's steps to tick, and how many of the month's days were done in full. */
function Routines({ routines, days, monthName, today, onSelect, onToggleStep }) {
  const past = days.filter((k) => k <= today)
  const now = days.includes(today)
  if (!routines.length)
    return (
      <section className="jh-routine">
        <h2>Routines</h2>
        <p className="jh-none">No routines yet. Add one as a checklist, like a morning routine.</p>
      </section>
    )
  return routines.map((r) => {
    const from = todayKey(new Date(r.createdAt))
    const due = past.filter((k) => k >= from && isScheduled(r, k))
    const full = due.filter((k) => dayProgress(r, k).complete).length
    const mine = now && isScheduled(r, today)
    const p = dayProgress(r, today)
    const next = now && !mine ? nextScheduledDay(r, today) : null
    return (
      <section key={r.id} className="jh-routine" data-testid="routine" aria-label={r.name}>
        <h2>
          <button type="button" className={`jh-name ${r.name.length > 14 ? 'is-long' : ''}`} title={r.name} onClick={() => onSelect({ kind: 'routine', id: r.id, day: mine ? today : (due.at(-1) ?? today) }, true)}>
            {r.name}
          </button>
        </h2>
        <p>
          {mine && <b data-testid="routine-count">{`${p.done} of ${p.total} steps today`}</b>}
          {next && <b>{next === addDays(today, 1) ? 'Next tomorrow' : `Next on ${fmt(next, { weekday: 'long' })}`}</b>}
          {due.length > 0 && <span>{`${full} of ${due.length} days in full in ${monthName}`}</span>}
        </p>
        {mine && (
          <ul>
            {stepsOn(r, today).map((s) => {
              const done = (r.checks[today] ?? []).includes(s.id)
              return (
                <li key={s.id} className={done ? 'is-done' : ''}>
                  <button type="button" className="mini-check" aria-pressed={done} aria-label={`${done ? 'Untick' : 'Tick'} "${s.title}" (${r.name})`} onClick={() => onToggleStep(r.id, today, s.id)}>
                    <CheckIcon size={12} />
                  </button>
                  <span>{s.title}</span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    )
  })
}

const HEIGHTS = [70, 60, 74, 64, 56, 72, 62, 68, 58, 74, 60, 66]
/** The year's reading as a shelf with a spine for each book of the goal. */
function Shelf({ books, today, onNavigate }) {
  const { year, done, goal } = bookYear(books.items, books.goals, today)
  const shelf = bookShelf(done, goal)
  const step = Math.min(24, 304 / shelf.length)
  return (
    <section className="jh-books" aria-labelledby="jh-books" data-testid="jh-books">
      <div>
        <h2 id="jh-books">
          <button type="button" className="jh-name" onClick={() => onNavigate('books')}>
            {goal ? `Books, ${done} of ${goal}` : `Books, ${done}`}
          </button>
        </h2>
        <p>{goal ? `Finished in ${year}` : `Finished in ${year}. No goal set yet.`}</p>
      </div>
      <svg viewBox="0 0 312 84" role="img" aria-label={goal ? `${done} of ${goal} books read in ${year}` : `${done} books read in ${year}`}>
        {shelf.map((read, i) => {
          const h = HEIGHTS[i % 12]
          return <path key={i} d={`M${4 + i * step} ${78 - h}h${step * 0.76}v${h}h-${step * 0.76}z`} className={read ? `is-read is-b${i % 3}` : ''} />
        })}
        <path d="M1 80H311" className="jh-plank" />
      </svg>
    </section>
  )
}

export function HabitMonth({ habits, routines, month, target, today, selected, onSelect, onToggleStep, panel, health, books, onNavigate }) {
  const days = monthDays(month)
  const monthName = fmt(days[0], { month: 'long' })
  return (
    <>
      <MonthSquares key={month} habits={habits} target={target} days={days} today={today} selected={selected} onSelect={onSelect} />
      {panel}
      <div className="jh-below">
        <Sleep sleep={monthSleep(health.entries, month)} days={days} monthName={monthName} isNow={today.startsWith(month)} onNavigate={onNavigate} />
        <Energy energy={monthEnergy(health.entries, month)} monthName={monthName} today={today} onNavigate={onNavigate} />
        <div className="jh-routines">
          <Routines routines={routines} days={days} monthName={monthName} today={today} onSelect={onSelect} onToggleStep={onToggleStep} />
        </div>
        <Shelf books={books} today={today} onNavigate={onNavigate} />
      </div>
    </>
  )
}
