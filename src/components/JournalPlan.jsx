// Step 244: the things the Heirloom's Plan pages are drawn with: the projects side by side, the list of finished
// ones, a project's blueprint, the habit quilt with its spools of thread, and the routines' squares.
// Only drawings are here; the figures come from the same rules as the other looks (and lib/journalPlan.js).

import { habitHeat, routineKept } from '../lib/habitHistory'
import { describeStreak, describeTarget } from '../lib/habits'
import { fromDateKey, toDateKey } from '../lib/dates'
import { finishedOnTime, habitMonths, longestRuns, quiltWords, routineDays, sideBySide, wallOf } from '../lib/journalPlan'
import { finishedDay } from '../lib/projects'
import { describeDays } from '../lib/routines'
import { Scrap, Tape } from './BookParts'
import { RoundStamp, Spread } from './JournalMoney'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const dayMonth = (key) => fmt(key, { month: 'short', day: 'numeric' })
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`
const INKS = ['brown', 'blue', 'green', 'red']

/* ---------- 201: Projects ---------- */

/** Every active project as a bar over its months, with a red line at today. */
export function SideBySide({ rows, today, onOpen }) {
  const plan = sideBySide(rows, today)
  if (!plan) return null
  const ends = (r) => (r.project.targetDate ? (r.daysLeft < 0 ? `was due ${dayMonth(r.project.targetDate)}` : `to ${dayMonth(r.project.targetDate)}`) : 'no target date')
  return (
    <section className="jq-side" aria-labelledby="jq-side-title" data-testid="projects-side">
      <h2 id="jq-side-title">All of them, side by side</h2>
      <div className="jq-lanes">
        <div className="jq-months" data-heading aria-hidden="true">
          {plan.months.map((m) => (
            <span key={m.key} style={{ left: `${m.at}%` }}>
              {m.label}
            </span>
          ))}
          <i style={{ left: `${plan.today}%` }}>
            <b className={plan.today > 80 ? 'is-left' : ''}>today</b>
          </i>
        </div>
        <ul>
          {plan.bars.map((b, i) => (
            <li key={b.id}>
              <button type="button" onClick={() => onOpen(b.id)}>
                <b>{b.name}</b>
                <small>{ends(rows[i])}</small>
              </button>
              <span className="jq-lane" aria-hidden="true">
                <i className={`is-${INKS[i % 4]} ${b.open ? 'is-open' : ''} ${b.late ? 'is-late' : ''}`} style={{ left: `${b.at}%`, width: `${b.width}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** The finished projects on a torn sheet: this year's, or all of them, with a stamp for the dates kept. */
export function FinishedList({ all, thisYear, today, showAll, onToggle, onOpen }) {
  if (!all.length) return null
  const older = all.length > thisYear.length
  const list = showAll ? all : thisYear
  const kept = finishedOnTime(thisYear)
  return (
    <div className="jq-finished">
      <Scrap seed={28} aria-label="Finished projects">
        <h2>{showAll || !thisYear.length ? 'Finished projects' : 'Finished this year'}</h2>
        {list.length > 0 && (
          <ul>
            {list.map((r) => (
              <li key={r.project.id}>
                <button type="button" onClick={() => onOpen(r.project.id)} data-testid="project-finished">
                  <span>{r.project.name}</span>
                  <small>{r.on ? fmt(r.on, { month: 'short', day: 'numeric', ...(r.on.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) }) : ''}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {older && (
          <button type="button" className="text-button" onClick={onToggle} aria-expanded={showAll}>
            {showAll ? 'Only this year' : `All finished projects (${all.length})`}
          </button>
        )}
      </Scrap>
      {kept && kept.onTime > 0 && <RoundStamp big={`${kept.onTime} of ${kept.of}`} small={kept.of === 1 ? 'done on time' : 'on time'} tone="is-green" />}
    </div>
  )
}

/* ---------- 210 and on: one project ---------- */

const WALL = { x: 78, y: 150, w: 340, h: 200 }

/** The project as a house being built: a board for every task, laid from the ground up. */
export function Blueprint({ project, done, total, next }) {
  const boards = project.completed ? wallOf(total || 1, total || 1) : wallOf(done, total)
  const px = (b) => ({ x: WALL.x + (b.x * WALL.w) / 100, y: WALL.y + (b.y * WALL.h) / 100, width: (b.w * WALL.w) / 100, height: (b.h * WALL.h) / 100 })
  const bare = next && boards.find((b) => !b.done)
  const nextBoard = bare && boards.findLast((b) => b.y === bare.y)
  const to = nextBoard && px(nextBoard)
  const from = project.createdAt ? dayMonth(toDateKey(new Date(project.createdAt))) : null
  const { x, y, w, h } = WALL
  const right = x + w
  const ground = y + h
  const span = project.targetDate ? `${from ? `${from} to ` : 'by '}${dayMonth(project.targetDate)}` : from ? `since ${from}` : ''
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div className="jq-blueprint" data-testid="project-blueprint">
      <svg viewBox="0 0 600 420" role="img" aria-label={project.completed ? 'A finished house' : total ? `A house being built: ${done} of ${plural(total, 'task')} done` : 'A house with no walls yet'}>
        <defs>
          <pattern id="jq-laid" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
            <rect width="7" height="7" fill="rgba(228, 240, 246, 0.2)" />
            <path d="M0 0V7" stroke="#e4f0f6" strokeWidth="2" />
          </pattern>
        </defs>
        <g fill="none" stroke="#e4f0f6" strokeWidth="1.8" strokeLinejoin="round">
          <path d={`M${x - 26} ${y} ${x + w / 2} 34 ${right + 26} ${y}Z`} />
          <path d={`M${x - 4} ${y - 9} ${x + w / 2} 50 ${right + 4} ${y - 9}`} strokeWidth="1" />
          <path d={`M${right - 84} 72V36h30V91`} />
          <circle cx={x + w / 2} cy="102" r="17" />
          <path d={`M${x + w / 2 - 17} 102h34M${x + w / 2} 85v34`} strokeWidth="1" />
          <rect x={x} y={y} width={w} height={h} strokeWidth={boards.length ? 1 : 1.8} />
          <path d={`M${x - 40} ${ground}H${right + 40}M${x - 10} ${ground}v12H${right + 10}v-12`} />
        </g>
        {boards.map((b, i) => (
          <rect key={i} {...px(b)} fill={b.done ? 'url(#jq-laid)' : 'none'} stroke="#e4f0f6" strokeWidth={b.done ? 1.8 : 1} strokeDasharray={b.done ? undefined : '5 4'} opacity={b.done ? 1 : 0.75} />
        ))}
        <g fill="none" stroke="#dcebf3" strokeWidth="1.1">
          <path d={`M${x} ${ground + 34}H${right}M${x} ${ground + 28}v12M${right} ${ground + 28}v12`} />
          <path d={`M${x - 44} ${y}V${ground}M${x - 50} ${y}h12M${x - 50} ${ground}h12`} />
        </g>
        <g fill="#dcebf3" className="jq-dims">
          <text x={x + w / 2} y={ground + 56} textAnchor="middle">
            {span}
          </text>
          <text transform={`translate(${x - 52} ${y + h / 2}) rotate(-90)`} textAnchor="middle">
            {total ? `${pct}% built` : project.completed ? 'built' : 'to build'}
          </text>
        </g>
        {to && (
          <path className="jq-arrow" d={`M470 ${y + 78}C${450} ${y + 96} ${Math.min(440, to.x + to.width / 2 + 60)} ${to.y + to.height / 2 - 8} ${to.x + to.width / 2 + 8} ${to.y + to.height / 2}m12 -10 -12 10 14 7`} fill="none" stroke="#ffe9a8" strokeWidth="2" strokeLinecap="round" />
        )}
      </svg>
      {next && (
        <p className="jq-next" data-testid="blueprint-next">
          next: {next.title}
        </p>
      )}
      {project.completed && <RoundStamp big="Finished" small={finishedDay(project) ? dayMonth(finishedDay(project)) : 'well done'} />}
    </div>
  )
}

/** Steps, on torn paper held by a strip of blue tape. */
export const StepsSheet = ({ note, children }) => (
  <Scrap seed={31} tone="paper" className="jq-steps" aria-label="Tasks" data-testid="project-tasks">
    <Tape tone="is-blue" />
    <h2>Steps</h2>
    {note && <p className="jq-steps-note">{note}</p>}
    {children}
  </Scrap>
)

/* ---------- 202: Habits, the History view ---------- */

const WEEKS = 12

/** A square of cloth: the printed part grows with the share of the month that was kept. */
function Patch({ ratio, ink, title }) {
  const side = Math.sqrt(ratio ?? 0) * 100
  return <i className={ratio == null ? 'is-before' : ''} title={title}>{ratio > 0 && <s className={`is-${ink}`} style={{ width: `${side}%`, height: `${side}%` }} />}</i>
}

export function HabitQuilt({ habits, routines, today }) {
  const rows = habits.map((h) => ({ habit: h, name: h.name, months: habitMonths(h, today) }))
  const runs = longestRuns(habits, today).slice(0, 5)
  const { kept, words } = quiltWords(rows)
  const most = Math.max(...runs.map((r) => r.best), 1)
  return (
    <Spread
      className="jq-history"
      left={
        <>
          <p className="jq-lead">A fuller patch means more of that month was kept.</p>
          {habits.length === 0 ? (
            <p className="jq-none">No habits yet. Add one and its patches fill in here.</p>
          ) : (
            <table className="jq-quilt" aria-label="Habits by month" data-testid="habit-quilt">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="visually-hidden">Habit</span>
                  </th>
                  {rows[0].months.map((m) => (
                    <th key={m.key} scope="col" title={fmt(m.key, { month: 'long', year: 'numeric' })}>
                      {m.label[0]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.habit.id} data-testid="quilt-row">
                    <th scope="row">{r.name}</th>
                    {r.months.map((m) => {
                      const said = `${fmt(m.key, { month: 'long' })}: ${m.ratio == null ? 'before this habit started' : `${Math.round(m.ratio * 100)}%`}`
                      return (
                        <td key={m.key}>
                          <Patch ratio={m.ratio} ink={INKS[i % 4]} title={said} />
                          <span className="visually-hidden">{said}</span>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {habits.length > 0 && (
            <section className="jq-weeks" aria-label="Habit history" data-testid="habit-history">
              <h2>
                Last {WEEKS} weeks <small>a square a week</small>
              </h2>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Habit</th>
                    <th scope="col">Oldest to newest</th>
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
                              <i key={w.start} className={w.counted ? `is-l${w.level}` : 'is-before'} title={`Week of ${dayMonth(w.start)}: ${w.counted ? `${Math.round(w.ratio * 100)}%` : 'before this habit started'}`} />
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
            </section>
          )}
        </>
      }
      right={
        <>
          <section className="jq-routines" aria-labelledby="jq-routines-title">
            <h2 id="jq-routines-title">Routines kept</h2>
            {routines.length === 0 ? (
              <p className="jq-none">No routines yet.</p>
            ) : (
              <ul>
                {routines.map((r, i) => {
                  const k = routineKept(r, today, WEEKS)
                  return (
                    <li key={r.id} data-testid="routine-kept">
                      <h3>{r.name}</h3>
                      <b>{k.total === 0 ? 'Nothing to count yet' : `${k.done} of ${k.total} ${k.total === 1 ? 'day' : 'days'}`}</b>
                      <small>
                        {describeDays(r.days)}, {plural(r.steps.length, 'step')}
                      </small>
                      <span className="jq-days" role="img" aria-label="The latest days, oldest first">
                        {routineDays(r, today).map((d) => (
                          <i key={d.key} className={`is-${INKS[i % 4]} is-${d.state}`} title={`${dayMonth(d.key)}: ${d.state === 'met' ? 'every step' : d.state === 'part' ? 'some steps' : 'not done'}`} />
                        ))}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          {runs.length > 0 && (
            <section className="jq-runs" aria-labelledby="jq-runs-title" data-testid="habit-runs">
              <h2 id="jq-runs-title">Longest runs</h2>
              <ul>
                {runs.map((r) => (
                  <li key={r.habit.id}>
                    <span className="jq-spool" aria-hidden="true">
                      <i className={`is-${INKS[habits.indexOf(r.habit) % 4]}`} style={{ width: `${34 + (r.best / most) * 44}px` }} />
                    </span>
                    <b>{describeStreak(r.habit, r.best)}</b>
                    <span>{r.habit.name}</span>
                    {r.now === r.best && r.now > 1 && <small>still going</small>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {words.length > 0 && (
            <div className="jq-said">
              <section aria-labelledby="jq-said-title">
                <h2 id="jq-said-title">What the quilt says</h2>
                <p>{words.join(' ')}</p>
              </section>
              {kept > 0 && <RoundStamp big={`${kept}%`} small={`of ${fmt(today, { month: 'long' })}`} />}
            </div>
          )}
        </>
      }
    />
  )
}
