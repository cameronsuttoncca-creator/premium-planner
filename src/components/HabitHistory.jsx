// The Habits page's History view (computer): the last 12 weeks of every habit as a square a week,
// how much was kept and the streaks, with the routines beside it. It only reads what is logged.

import { habitHeat, routineKept } from '../lib/habitHistory'
import { describeStreak, describeTarget } from '../lib/habits'
import { addDays, fromDateKey } from '../lib/dates'
import { startOfWeek } from '../lib/planner'
import { useJournalLook } from '../lib/journalLook'
import { HabitQuilt } from './JournalPlan'

const WEEKS = 12
const day = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export function HabitHistory({ habits, routines, today }) {
  const journal = useJournalLook().shown
  const monday = startOfWeek(today)
  if (journal) return <HabitQuilt habits={habits} routines={routines} today={today} />
  return (
    <div className="nw-grid">
      <section className="bl-card nw-main" aria-label="Habit history" data-testid="habit-history">
        <h2 className="nw-card-title">
          Last {WEEKS} weeks <small className="hr-hint">A square a week, fuller colour when closer to your target</small>
        </h2>
        {habits.length === 0 ? (
          <p className="section-empty">No habits yet. Add one and its weeks fill in here.</p>
        ) : (
          <table className="plx-hist">
            <thead>
              <tr>
                <th scope="col">Habit</th>
                <th scope="col" className="plx-hist-span">
                  <span>{day(addDays(monday, -7 * (WEEKS - 1)))}</span>
                  <span>This week</span>
                </th>
                <th scope="col">Kept</th>
                <th scope="col">Streak</th>
                <th scope="col">Best</th>
              </tr>
            </thead>
            <tbody>
              {habits.map((h) => {
                const heat = habitHeat(h, today, WEEKS)
                return (
                  <tr key={h.id} data-testid="history-row">
                    <th scope="row">
                      <b>{h.name}</b>
                      <small>{describeTarget(h)}</small>
                    </th>
                    <td>
                      <span className="plx-heat" role="img" aria-label={`${h.name}: the last ${WEEKS} weeks, oldest first`}>
                        {heat.weeks.map((w) => (
                          <i
                            key={w.start}
                            className={w.counted ? `is-l${w.level}` : 'is-before'}
                            title={w.counted ? `Week of ${day(w.start)}: ${Math.round(w.ratio * 100)}%` : `Week of ${day(w.start)}: before this habit started`}
                          />
                        ))}
                      </span>
                    </td>
                    <td data-testid="history-kept">{heat.kept === null ? '—' : `${heat.kept}%`}</td>
                    <td data-testid="history-streak">{heat.current ? describeStreak(h, heat.current) : '—'}</td>
                    <td data-testid="history-best">{heat.best ? describeStreak(h, heat.best) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>
      <aside className="nw-side" aria-label="Routines">
        <section className="bl-card">
          <h2 className="nw-card-title">Routines</h2>
          {routines.length === 0 ? (
            <p className="section-empty">No routines yet.</p>
          ) : (
            <ul className="plx-kept">
              {routines.map((r) => {
                const k = routineKept(r, today, WEEKS)
                return (
                  <li key={r.id} data-testid="routine-kept">
                    <b>{r.name}</b>
                    <span>{k.total === 0 ? 'Nothing to count yet' : `${k.done} of ${k.total} ${k.total === 1 ? 'day' : 'days'} finished`}</span>
                    <span className="plx-meter" aria-hidden="true">
                      <i style={{ width: `${k.total ? (k.done / k.total) * 100 : 0}%` }} />
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </aside>
    </div>
  )
}
