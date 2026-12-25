// The Overview, Study and Fitness tabs of the Air Force page (Step 225).

import { useState } from 'react'
import { LogCards, NotesCard } from '../Study'
import { minutesText, subjectName } from '../../lib/study'
import { CHAPTERS } from '../../lib/airforce/curriculum'
import { EXAMS, LEVELS, percentOf, studyMinutes, subjectProgress, weakest } from '../../lib/airforce/plan'
import { STUDY_LOOKS, dayText, titleOf } from '../../lib/airforce/looks'
import { dayInfo, readyBy, studyPace } from '../../lib/airforce/schedule'
import { GROUPS, PASSING, limitsFor, runTime, scoreCheck } from '../../lib/airforce/standards'
import { ADDED, LAST_WEEK, WEEKS, buildSession, currentReps, onDay, paceText, progress, records } from '../../lib/airforce/workouts'
import { Bar, EntryRow } from './Parts'

const EVENTS = [
  { id: 'pushups', name: 'Push-ups in 1 minute' },
  { id: 'situps', name: 'Sit-ups in 1 minute' },
  { id: 'run', name: '2-mile run' },
]
const latest = (af, k) => Object.keys(af.checks).sort().reverse().map((d) => ({ date: d, value: af.checks[d][k] })).find((x) => x.value != null)

/** The three events against the minimum: the latest result, and how far along it is. */
function Events({ af }) {
  const need = limitsFor(af.group)
  const best = records(af)
  return (
    <ul className="af-events">
      {EVENTS.map(({ id, name }) => {
        const now = latest(af, id) ?? (id !== 'run' && af.base[id] != null ? { value: af.base[id] } : null)
        const run = id === 'run'
        const show = (v) => (run ? runTime(v) : v)
        const met = now && (run ? now.value <= need.run.min : now.value >= need[id].min)
        return (
          <li key={id} data-testid={`af-event-${id}`}>
            <span className="af-event-top">
              <b>{name}</b>
              <span>
                {now ? show(now.value) : 'Not timed yet'} {met && <em className="af-tag is-ok">✓ minimum met</em>}
              </span>
            </span>
            <Bar value={now ? (run ? need.run.min / now.value : now.value / need[id].min) * 100 : 0} total={100} label={`${name}: ${now ? show(now.value) : 'none yet'}, minimum ${show(need[id].min)}`} color="#c62f3b" />
            <small className="bl-muted">
              Minimum {show(need[id].min)}, top score {show(need[id].max)}
              {best[id] ? ` · best ${show(best[id].value)}` : ''}
              {run && now ? ` · ${paceText(now.value)}` : ''}
            </small>
          </li>
        )
      })}
    </ul>
  )
}

function Rows({ entries, on, empty, date }) {
  if (!entries.length) return <p className="bl-muted">{empty}</p>
  return (
    <ul className="af-rows">
      {entries.map((e) => (
        <li key={e.id} className="af-next">
          <button type="button" className="text-button" onClick={() => on.onOpen(e)}>
            {titleOf(e)}
          </button>
          <span className="bl-muted">{date(e.date)}</span>
        </li>
      ))}
    </ul>
  )
}

export function OverviewTab({ af, plan, today, on, onTab, onVacations }) {
  const { items, entries } = plan
  const study = entries.filter((e) => e.type === 'study' && !e.part)
  const sessions = entries.filter((e) => e.type === 'workout').sort((a, b) => (a.date < b.date ? -1 : 1))
  const done = study.filter((e) => e.done).length
  const workoutsDone = sessions.filter((e) => e.done).length
  const settled = (id) => af.items[id]?.done || af.items[id]?.skip
  const chapters = CHAPTERS.filter((c) => items.filter((x) => x.chapter === c.n && x.members).every((x) => settled(x.id))).length
  const subjects = subjectProgress(af, items)
  const solid = subjects.filter((s) => s.level === 'solid').length
  const weak = weakest(af, items)
  const exams = EXAMS.filter((x) => af.items[x.id]?.done)
  const open = (list) => list.filter((e) => !e.done && e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))
  const say = (d) => (d === today ? 'Today' : dayText(d, today))
  const month = entries.filter((e) => e.date.slice(0, 7) === today.slice(0, 7))
  const monthDone = month.filter((e) => e.done).length
  const delayed = entries.filter((e) => !e.done && (e.moved || e.late))
  const state = onDay(progress(af), today, af)
  const pace = studyPace(af, items, today)
  const check = Object.keys(af.checks).sort().at(-1)
  const nextCheck = sessions.find((e) => !e.done && e.session.kind === 'check')
  const total = done + workoutsDone
  const all = study.length + sessions.length
  const milestones = [
    ...open(study.filter((e) => e.item.kind === 'exam')).slice(0, 2).map((e) => [titleOf(e), e.date]),
    nextCheck && ['Fitness check', nextCheck.date],
    readyBy(af) && ['Ready by', readyBy(af)],
    af.test && ['ASVAB', af.test],
    af.ship && ['Basic Training', af.ship],
    plan.finish && ['Study plan ends', plan.finish],
    plan.end && [`Workout week ${LAST_WEEK} done`, plan.end],
  ].filter((x) => x && x[1] >= today).sort((a, b) => (a[1] < b[1] ? -1 : 1))
  const coming = af.breaks.filter((b) => b.end >= today)
  return (
    <div data-testid="af-overview">
      <section className="nw-strip af-strip" aria-label="Overall">
        <div>
          <span className="nw-label">Everything</span>
          <b>{all ? Math.round((total / all) * 100) : 0}%</b>
          <small>
            {total} of {all} done
          </small>
        </div>
        <div>
          <span className="nw-label">This month</span>
          <b>{month.length ? Math.round((monthDone / month.length) * 100) : 0}%</b>
          <small>
            {monthDone} of {month.length} done
          </small>
        </div>
        <div>
          <span className="nw-label">Study</span>
          <b>{study.length ? Math.round((done / study.length) * 100) : 0}%</b>
          <small>{minutesText(studyMinutes(af, items)) || '0 min'} so far</small>
        </div>
        <div>
          <span className="nw-label">Workouts</span>
          <b>{workoutsDone}</b>
          <small>
            week {state.n} of {LAST_WEEK}
          </small>
        </div>
      </section>
      <div className="nw-grid af-even">
        <section className="bl-card" aria-label="ASVAB">
          <h2 className="nw-card-title">ASVAB</h2>
          <dl className="af-facts">
            <div>
              <dt>Chapters finished</dt>
              <dd>
                {chapters} of {CHAPTERS.length}
              </dd>
            </div>
            <div>
              <dt>Subjects solid</dt>
              <dd>
                {solid} of {subjects.length}
              </dd>
            </div>
            <div>
              <dt>Pace</dt>
              <dd>{Math.abs(pace.minutes) < 60 ? 'On track' : `${minutesText(Math.abs(pace.minutes))} ${pace.minutes > 0 ? 'ahead' : 'behind the first plan'}`}</dd>
            </div>
            <div>
              <dt>Weakest</dt>
              <dd>{weak.length ? weak.map((s) => `${s.name} ${s.pct}%`).join(', ') : 'No scores yet'}</dd>
            </div>
            {exams.map((x) => {
              const parts = Object.values(af.items[x.id].parts ?? {})
              const sum = { right: parts.reduce((n, p) => n + p.right, 0), total: parts.reduce((n, p) => n + p.total, 0) }
              return (
                <div key={x.id}>
                  <dt>{x.title}</dt>
                  <dd>{percentOf(sum) == null ? 'done' : `${percentOf(sum)}% right`}</dd>
                </div>
              )
            })}
          </dl>
          <h3 className="st-sub">Coming up</h3>
          <Rows entries={open(study).slice(0, 4)} on={on} empty="Nothing left to study." date={say} />
          <button type="button" className="text-button" onClick={() => onTab('study')}>
            Chapters, subjects and notes
          </button>
        </section>
        <section className="bl-card" aria-label="Fitness">
          <h2 className="nw-card-title">Fitness</h2>
          <Events af={af} />
          <p className="bl-muted">{check ? `Last check ${dayText(check, today)}. ` : ''}{nextCheck ? `Next check ${say(nextCheck.date)}.` : ''}</p>
          <h3 className="st-sub">Coming up</h3>
          <Rows entries={open(sessions).slice(0, 3)} on={on} empty="No workouts planned." date={say} />
          <button type="button" className="text-button" onClick={() => onTab('fitness')}>
            Program, checks and records
          </button>
        </section>
        <section className="bl-card" aria-label="Milestones">
          <h2 className="nw-card-title">Milestones</h2>
          <ul className="af-rows">
            {milestones.map(([name, date]) => (
              <li key={name} className="af-next">
                <span>{name}</span>
                <span className="bl-muted">{say(date)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="bl-card" aria-label="Moved and away">
          <h2 className="nw-card-title">Moved or carried over</h2>
          {delayed.length ? (
            <ul className="af-rows">
              {delayed.slice(0, 5).map((e) => (
                <EntryRow key={e.id} e={e} onOpen={on.onOpen} onTick={on.onTick} />
              ))}
            </ul>
          ) : (
            <p className="bl-muted">Nothing. You’re up to date.</p>
          )}
          {delayed.length > 5 && <p className="bl-muted">And {delayed.length - 5} more.</p>}
          <h3 className="st-sub">Vacations</h3>
          {coming.length ? (
            <ul className="af-rows">
              {coming.map((b) => (
                <li key={b.id} className="af-next">
                  <span>{b.name}</span>
                  <span className="bl-muted">
                    {dayText(b.start, today)} to {dayText(b.end, today)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bl-muted">None planned.</p>
          )}
          <button type="button" className="text-button" onClick={onVacations}>
            Add or change
          </button>
        </section>
      </div>
    </div>
  )
}

export function StudyTab({ af, plan, today, google, onChange, on, onPutBack }) {
  const [open, setOpen] = useState(null)
  const { items } = plan
  const at = new Map(plan.entries.map((e) => [e.id, e]))
  const subjects = subjectProgress(af, items)
  const skipped = items.filter((x) => af.items[x.id]?.skip && !af.items[x.id]?.done)
  const answered = items.reduce((n, x) => n + (af.items[x.id]?.done ? (af.items[x.id].total ?? Object.values(af.items[x.id].parts ?? {}).reduce((a, p) => a + p.total, 0)) : 0), 0)
  const line = (x) => {
    const e = at.get(x.id)
    const r = af.items[x.id]
    return (
      <li key={x.id} className="af-next">
        {e ? (
          <button type="button" className="text-button" onClick={() => on.onOpen(e)}>
            {e.done ? '✓ ' : ''}
            {x.title}
          </button>
        ) : (
          <span>{x.title}</span>
        )}
        <span className="bl-muted">
          {[percentOf(r) != null && `${percentOf(r)}%`, r?.skip && !r.done ? 'skipped' : e ? dayText(e.date, today) : 'no date'].filter(Boolean).join(' · ')}
        </span>
      </li>
    )
  }
  return (
    <div className="nw-grid" data-testid="af-study">
      <div className="nw-side">
        <section className="bl-card" aria-label="Subjects" data-testid="af-subjects">
          <div className="st-head">
            <h2 className="nw-card-title">Subjects</h2>
            <span className="bl-muted">{answered} questions answered</span>
          </div>
          <ul className="af-list">
            {subjects.map((s) => (
              <li key={s.id} data-testid="af-subject">
                <span className="af-list-name">
                  {s.name}
                  <small>
                    {s.done} of {s.total} done{s.pct != null ? ` · ${s.pct}% on recent questions` : ''}
                  </small>
                </span>
                <Bar value={s.done} total={s.total} color={STUDY_LOOKS[s.id].color} label={`${s.name}: ${s.done} of ${s.total} done`} />
                <em className={`af-tag is-${s.level}`}>{LEVELS[s.level]}</em>
              </li>
            ))}
          </ul>
          <p className="bl-muted">Solid means every lesson is done and your last 20 or more questions average 80%.</p>
        </section>
        <section className="bl-card" aria-label="Chapters" data-testid="af-chapters">
          <h2 className="nw-card-title">Chapters</h2>
          {CHAPTERS.map((c) => {
            const mine = items.filter((x) => x.chapter === c.n)
            const done = mine.filter((x) => af.items[x.id]?.done || af.items[x.id]?.skip).length
            return (
              <details key={c.n} className="af-chapter">
                <summary>
                  <span>
                    {done === mine.length ? '✓ ' : ''}
                    {c.n}. {c.title}
                  </span>
                  <span className="bl-muted">
                    {done} of {mine.length}
                  </span>
                </summary>
                <p className="bl-muted">
                  {c.subject ? `${subjectName(c.subject)}. ` : ''}
                  {c.mastery}
                </p>
                <ul className="af-rows">{mine.map(line)}</ul>
              </details>
            )
          })}
        </section>
        <NotesCard study={af} google={google} onChange={onChange} onEdit={(id) => setOpen({ kind: 'file', id })} />
      </div>
      <aside className="nw-side" aria-label="Exams, scores and study time">
        <section className="bl-card" aria-label="Practice exams">
          <h2 className="nw-card-title">Practice exams</h2>
          <ul className="af-rows">{items.filter((x) => x.kind === 'exam').map(line)}</ul>
          <p className="bl-muted">The book’s exams give percent right, not an AFQT score.</p>
        </section>
        {skipped.length > 0 && (
          <section className="bl-card" aria-label="Skipped" data-testid="af-skipped">
            <h2 className="nw-card-title">Skipped</h2>
            <ul className="af-rows">
              {skipped.map((x) => (
                <li key={x.id} className="af-next">
                  <span>{x.title}</span>
                  <button type="button" className="text-button" onClick={() => onPutBack(x)}>
                    Put back
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <LogCards study={af} today={today} onChange={onChange} open={open} onOpen={setOpen} />
      </aside>
    </div>
  )
}

export function FitnessTab({ af, plan, today, on, onCheck, onDeleteCheck }) {
  const state = onDay(progress(af), today, af)
  const reps = currentReps(af)
  const best = records(af)
  const done = plan.entries.filter((e) => e.type === 'workout' && e.done).sort((a, b) => (a.date < b.date ? 1 : -1))
  const checks = Object.entries(af.checks).sort(([a], [b]) => (a < b ? 1 : -1))
  const miles = Object.values(af.workouts).reduce((n, w) => n + (w.miles ?? 0), 0)
  return (
    <div className="nw-grid" data-testid="af-fitness">
      <div className="nw-side">
        <section className="bl-card" aria-label="Against the standard">
          <div className="st-head">
            <h2 className="nw-card-title">Where you stand</h2>
            <button type="button" className="button button-ghost button-small" onClick={onCheck}>
              Add results
            </button>
          </div>
          <Events af={af} />
          <p className="bl-muted">
            Minimums for {(GROUPS.find((g) => g.id === af.group) ?? GROUPS[0]).name.replace(', ', ' ')}. Passing takes every minimum and at least {PASSING} of 100 points, and the minimums alone add up to less than that, so aim higher.
          </p>
        </section>
        <section className="bl-card" aria-label="Program" data-testid="af-program">
          <h2 className="nw-card-title">
            The program: week {state.n} of {LAST_WEEK}
          </h2>
          <p className="bl-muted">
            {Math.min(state.count, 3)} of 3 sessions done this week. {dayInfo(af, today).away ? 'You’re on a break; it waits for you.' : ''}
          </p>
          <ol className="af-weeks">
            {WEEKS.map((w) => {
              const s = buildSession({ kind: 'main', week: w.n }, reps)
              return (
                <li key={w.n} className={w.n === state.n ? 'is-now' : w.n < state.n ? 'is-past' : ''}>
                  <b>
                    {w.n < state.n ? '✓ ' : ''}Week {w.n}
                    {w.added ? ' (added)' : ''}
                  </b>
                  <span>
                    {w.strength} min of intervals; {s.parts.find((p) => p.name === 'Run').amount}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
        <section className="bl-card" aria-label="What was changed">
          <h2 className="nw-card-title">What was added to the Air Force’s plan</h2>
          <p className="bl-muted">
            Weeks 1 to 14 follow{' '}
            <a href="https://www.basictraining.af.mil/Portals/75/documents/Preparing%20for%20the%20Air%20Force/Get%20in%20Shape%20for%20Basic%20Training.pdf" target="_blank" rel="noopener noreferrer">
              Get in Shape for Basic Training
            </a>
            . These parts aren’t in it:
          </p>
          {ADDED.map((a) => (
            <details key={a.what} className="af-chapter">
              <summary>{a.what}</summary>
              <p>{a.why}</p>
            </details>
          ))}
        </section>
      </div>
      <aside className="nw-side" aria-label="Records">
        <section className="bl-card" aria-label="Personal records" data-testid="af-records">
          <h2 className="nw-card-title">Personal records</h2>
          <dl className="af-facts">
            {[
              ['Push-ups', best.pushups?.value, best.pushups?.date],
              ['Sit-ups', best.situps?.value, best.situps?.date],
              ['2 miles', best.run && runTime(best.run.value), best.run?.date],
              ['Longest distance', best.miles && `${best.miles.value} miles`, best.miles?.date],
              ['Miles in all', miles ? Math.round(miles * 10) / 10 : null],
              ['Workouts done', done.length],
            ].map(([name, value, date]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  {value ?? '—'}
                  {date ? <small> {dayText(date, today)}</small> : ''}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="bl-card" aria-label="Fitness checks" data-testid="af-checks">
          <h2 className="nw-card-title">Fitness checks</h2>
          {checks.length ? (
            <ul className="af-rows">
              {checks.map(([date, c]) => {
                const s = scoreCheck(c, af.group)
                return (
                  <li key={date} className="af-next">
                    <span>
                      <b>{dayText(date, today)}</b>
                      <br />
                      {[c.pushups != null && `${c.pushups} push-ups`, c.situps != null && `${c.situps} sit-ups`, c.run && runTime(c.run)].filter(Boolean).join(' · ')}
                      {s.total != null && ` · ${s.total} points`}
                    </span>
                    {af.workouts[date]?.kind !== 'check' && (
                      <button type="button" className="text-button" onClick={() => onDeleteCheck(date)} aria-label={`Delete the check on ${dayText(date, today)}`}>
                        Delete
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="bl-muted">One comes up every four weeks. You can also add results yourself.</p>
          )}
        </section>
        <section className="bl-card" aria-label="Workouts done">
          <h2 className="nw-card-title">Workouts done</h2>
          <Rows entries={done.slice(0, 12)} on={on} empty="None yet." date={(d) => dayText(d, today)} />
        </section>
      </aside>
    </div>
  )
}
