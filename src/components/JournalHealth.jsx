// Step 245: the Heirloom's Health pages: sleep and energy on squared paper beside strength, the tape measure and
// the workout tickets (701), and the routine on its clipboard beside every day logged (703). The charts and the
// table are Health.jsx's own; here they are laid out and drawn.

import { formatHours, formatPace } from '../lib/health'
import { fromDateKey } from '../lib/dates'
import { milesByWeek, nextWorkout, weightTape } from '../lib/journalHouse'
import { Clip, Tape } from './BookParts'
import { Spread } from './JournalMoney'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`

/** The last seven days on a card, typed: what the other looks keep in the strip of figures. */
function WeekSlip({ tiles: t }) {
  const rows = [
    ['stat-avg-sleep', 'Sleep', formatHours(t.sleep.avg7), t.sleep.nightsLogged ? `7+ hours on ${t.sleep.goodNights} of ${plural(t.sleep.nightsLogged, 'night')}` : 'no nights logged'],
    ['stat-avg-energy', 'Energy', t.energy.avg7 ?? '—', t.energy.best7 !== null ? `out of 10, best ${t.energy.best7}` : 'not logged this week'],
    ['stat-weight', 'Weight', t.weight.latest === null ? '—' : `${t.weight.latest} lb`, t.weight.change === null ? 'no change to show yet' : `${signed(t.weight.change)} lb over 4 weeks`],
    ['stat-runs', 'Runs', `${t.running.miles7 || 0} mi`, `${plural(t.running.runs7 || 0, 'run')}${t.running.pace7 ? `, ${formatPace(t.running.pace7)}` : ''}`],
  ]
  return (
    <section className="jv-slip" data-all="See the rest" aria-labelledby="jv-slip">
      <Clip />
      <h2 id="jv-slip">Last 7 days</h2>
      <dl>
        {rows.map(([id, k, v, note]) => (
          <div key={id} data-testid={id}>
            <dt>
              {k}
              <small>{note}</small>
            </dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** The latest weight on a tape measure. */
function TapeMeasure({ entries, today }) {
  const tape = weightTape(entries, today)
  if (!tape) return null
  return (
    <section className="jv-tape" aria-label={`Weight ${tape.latest} pounds`} data-testid="weight-tape">
      <div aria-hidden="true">
        {tape.marks.map((m) => (
          <span key={m}>{m}</span>
        ))}
        <i style={{ left: `${tape.at}%` }} />
      </div>
      <p className="jm-pen">
        {tape.latest} lb now{tape.first !== null && `, ${tape.first} on ${fmt(tape.firstOn, { month: 'long', day: 'numeric' })}`}
      </p>
    </section>
  )
}

function Ticket({ tone, when, day, stub, children }) {
  return (
    <section className={`jv-ticket ${tone}`} aria-label={`Workout ${when}`}>
      <div>
        <h2>
          {day.title || 'Workout'}, {when}
        </h2>
        <p>{[day.run && `Run ${day.run}`, day.exercises.length > 0 && plural(day.exercises.length, 'exercise')].filter(Boolean).join(', ')}</p>
        {children}
      </div>
      <b aria-hidden="true">{stub}</b>
    </section>
  )
}

const stubOf = (day) => (day.run && !day.exercises.length ? 'Road' : 'Gym')

export function HealthPages({ sleep, energy, strength, tiles, entries, plan, workout, today, onDone, onLog }) {
  const now = plan?.find((d) => d.date === today)
  const next = nextWorkout(workout, today)
  const working = now && now.status !== 'none' && !now.rest
  const done = now?.status === 'done'
  return (
    <Spread
      className="jv-health"
      left={
        <>
          {sleep}
          {energy}
        </>
      }
      right={
        <>
          <div className="jv-two">
            <div className="jv-best">
              <Tape tone="is-green" />
              {strength}
            </div>
            <WeekSlip tiles={tiles} />
          </div>
          <TapeMeasure entries={entries} today={today} />
          {(working || next) && (
            <div className="jv-tickets" data-testid="workout-tickets">
              {working && (
                <Ticket tone="is-today" when="today" day={now.day} stub={stubOf(now.day)}>
                  <button type="button" className={`button ${done ? 'button-ghost' : 'button-primary'}`} onClick={() => onDone(!done)} aria-pressed={done}>
                    {done ? '✓ Done, undo' : 'Mark done'}
                  </button>
                </Ticket>
              )}
              {next && <Ticket tone="is-next" when={fmt(next.date, { weekday: 'long' })} day={next.day} stub={stubOf(next.day)} />}
            </div>
          )}
          <button type="button" className="button button-ghost jv-turn" onClick={onLog}>
            Workouts and every day, 703
          </button>
        </>
      }
    />
  )
}

/** How far you ran each week, as bars of ink. */
function Miles({ entries, today }) {
  const weeks = milesByWeek(entries, today)
  if (!weeks.length) return null
  const most = Math.max(...weeks.map((w) => w.miles))
  return (
    <section className="jv-miles" aria-labelledby="jv-miles" data-testid="weekly-miles">
      <h2 id="jv-miles">Miles each week</h2>
      <ol>
        {weeks.map((w) => (
          <li key={w.week} aria-label={`Week of ${fmt(w.week, { month: 'long', day: 'numeric' })}: ${w.miles} miles`}>
            <b>{w.miles || ''}</b>
            <i style={{ height: `${(w.miles / most) * 100}%` }} />
            <small className={w.now ? 'is-now' : ''}>{w.now ? 'now' : fmt(w.week, { month: 'short', day: 'numeric' })}</small>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function LogPages({ routine, days, entries, today, onSettings }) {
  return (
    <Spread
      className="jv-log"
      left={
        <div className="jv-board">
          <i className="jv-clamp" aria-hidden="true" />
          <div className="jv-sheet">
            {routine ?? (
              <>
                <h2>The routine</h2>
                <p>Your workout plan goes on this clipboard. Turn on “Workout routine” in Settings and fill in the days.</p>
                <button type="button" className="button button-primary" onClick={onSettings}>
                  Open Settings
                </button>
              </>
            )}
          </div>
        </div>
      }
      right={
        <>
          {days}
          <Miles entries={entries} today={today} />
        </>
      }
    />
  )
}
