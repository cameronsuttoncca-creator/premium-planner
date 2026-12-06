// The Health page (Step 43): log a day's sleep, energy, weight and exercise, see the last
// 7 days at a glance, and charts of sleep and weight. The Workout Routine (each weekday's
// planned workout) only shows once it's switched on in Settings; its card is here too.

import { useEffect, useRef, useState } from 'react'
import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { niceTicks } from '../lib/chart'
import {
  WEEKDAY_NAMES,
  dailySeries,
  entryFor,
  entryHighlights,
  formatHours,
  formatPace,
  formatRunTime,
  healthSummary,
  isRestDay,
  parseRunTime,
  parseWorkoutFile,
  plannedWorkout,
  sleepHours,
  workoutHasPlan,
} from '../lib/health'
import { formatTime } from '../lib/time'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { CheckIcon, PlusIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { SettingsCard } from './SettingsCard'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const dayLabel = (key, today) =>
  key === today ? 'Today' : fmt(key, { weekday: 'short', month: 'short', day: 'numeric', ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`

/** `actions`: { save(date, values), remove(date), setWorkoutDone(date, done) } */
export function HealthView({ health, now, actions }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const [form, setForm] = useState(null) // null | { date }
  const [toDelete, setToDelete] = useState(null)
  const { entries, workout } = health
  const todays = entryFor(entries, today)
  const planned = plannedWorkout(workout, today)
  const summary = healthSummary(entries, today)

  return (
    <div className={`view health-view ${narrow ? '' : 'is-wide'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Health</h1>
          <p className="subtitle" data-testid="health-subtitle">
            {todays ? 'Today is logged. Tap a day to change it.' : 'Nothing logged today yet. Every field is optional.'}
          </p>
        </div>
        <button type="button" className="button button-primary fab" onClick={() => setForm({ date: today })}>
          <PlusIcon size={16} /> <span className="fab-label">{todays ? 'Edit today' : 'Log today'}</span>
        </button>
      </header>

      <div className={narrow ? undefined : 'budget-layout'}>
        <div className="budget-main">
          {planned && <TodaysWorkout day={planned} done={Boolean(todays?.workoutDone)} onDone={(done) => actions.setWorkoutDone(today, done)} />}
          {narrow && <WeekCard summary={summary} showWorkouts={workout.enabled} />}

          <section className="task-section" aria-labelledby="health-charts-title">
            <h2 className="section-title" id="health-charts-title">
              Trends
            </h2>
            <div className="health-charts">
              <SleepChart entries={entries} today={today} />
              <WeightChart entries={entries} today={today} />
            </div>
          </section>

          <section className="task-section" aria-labelledby="health-days-title" data-testid="health-days">
            <h2 className="section-title" id="health-days-title">
              Logged days <span className="section-count">{entries.length}</span>
            </h2>
            {entries.length === 0 ? (
              <p className="empty-state">No days logged yet. Press &ldquo;Log today&rdquo; to start; fill in only what you want.</p>
            ) : (
              <div className="bill-table-wrap">
                <ul className="bill-list">
                  {entries.slice(0, 60).map((e) => (
                    <li key={e.date} className="bill-row health-row" data-testid="health-row">
                      <span className="bill-date">{dayLabel(e.date, today)}</span>
                      <span className="sub-name">
                        <button type="button" className="bill-name" onClick={() => setForm({ date: e.date })}>
                          {entryHighlights(e).join(' · ') || 'Notes only'}
                        </button>
                        {e.notes && <span className="sub-detail">{e.notes}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
        {!narrow && (
          <aside className="budget-side" aria-label="Health at a glance">
            <WeekCard summary={summary} showWorkouts={workout.enabled} />
          </aside>
        )}
      </div>

      {form && (
        <HealthForm
          key={form.date}
          initialDate={form.date}
          entries={entries}
          workout={workout}
          today={today}
          onClose={() => setForm(null)}
          onSave={(date, values) => {
            actions.save(date, values)
            setForm(null)
          }}
          onDelete={(date) => {
            setToDelete(date)
            setForm(null)
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this day's log?"
          message={`Everything logged for ${dayLabel(toDelete, today)} will be deleted. This can't be undone.`}
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            actions.remove(toDelete)
            setToDelete(null)
          }}
        />
      )}
    </div>
  )
}

/** The last 7 days: last night's sleep as the big number, then the averages. */
function WeekCard({ summary, showWorkouts }) {
  const s = summary
  return (
    <section className="dash-card budget-side-card" aria-label="Last 7 days" data-testid="health-week-card">
      <header className="dash-card-head">
        <h2>Last 7 days</h2>
      </header>
      <div className="dash-hero">
        <span className="dash-hero-label">Last night&rsquo;s sleep</span>
        <span className="dash-hero-value" data-testid="health-last-night">
          {formatHours(s.lastNight)}
        </span>
      </div>
      <HealthFacts summary={s} showWorkouts={showWorkouts} />
    </section>
  )
}

/** The numbers shared by the Health page and the Dashboard card. */
export function HealthFacts({ summary: s, showWorkouts }) {
  return (
    <dl className="finance-facts">
      <div className="finance-fact" data-testid="stat-avg-sleep">
        <dt>Average sleep</dt>
        <dd>{formatHours(s.avgSleep)}</dd>
      </div>
      <div className="finance-fact" data-testid="stat-avg-energy">
        <dt>Average energy</dt>
        <dd>{s.avgEnergy === null ? '—' : `${s.avgEnergy} / 10`}</dd>
      </div>
      <div className="finance-fact" data-testid="stat-weight">
        <dt>Weight</dt>
        <dd>
          {s.weight ? `${s.weight.value} lb` : '—'}
          {s.weight?.change != null && <span className="health-change"> ({signed(s.weight.change)} in 30 days)</span>}
        </dd>
      </div>
      <div className="finance-fact" data-testid="stat-runs">
        <dt>Runs</dt>
        <dd>{s.runs ? `${s.runs} · ${s.miles} mi` : '0'}</dd>
      </div>
      {showWorkouts && (
        <div className="finance-fact" data-testid="stat-workouts">
          <dt>Workouts done</dt>
          <dd>{s.workouts}</dd>
        </div>
      )}
    </dl>
  )
}

/** Today's planned workout (only when the Workout Routine is switched on). */
function TodaysWorkout({ day, done, onDone }) {
  const rest = isRestDay(day)
  return (
    <section className={`card workout-today ${done ? 'is-done' : ''}`} aria-labelledby="workout-today-title" data-testid="workout-today">
      <div className="workout-today-head">
        <div>
          <p className="eyebrow">Today&rsquo;s workout</p>
          <h2 className="workout-title" id="workout-today-title">
            {day.title || (rest ? 'Rest day' : 'Workout')}
          </h2>
          {day.run && <p className="card-text">Run: {day.run}</p>}
        </div>
        {!rest && (
          <button
            type="button"
            className={`button ${done ? 'button-ghost' : 'button-primary'} button-small`}
            onClick={() => onDone(!done)}
            aria-pressed={done}
          >
            {done ? (
              <>
                <CheckIcon size={14} /> Done · Undo
              </>
            ) : (
              'Mark done'
            )}
          </button>
        )}
      </div>
      {day.exercises.length > 0 && (
        <ul className="workout-exercises">
          {day.exercises.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ---------- Charts ----------

/** Hours slept each night, last 14 days. One series: no legend; hover a day for its value. */
function SleepChart({ entries, today }) {
  const [active, setActive] = useState(null)
  const days = dailySeries(entries, today, 14, sleepHours)
  const logged = days.filter((d) => d.value !== null)
  const max = Math.max(10, ...logged.map((d) => d.value))
  const label = (d) => `${dayLabel(d.key, today)}: ${d.value === null ? 'not logged' : `${formatHours(d.value)} sleep`}`
  return (
    <figure className="chart dash-card health-chart" data-testid="sleep-chart">
      <figcaption className="chart-title">
        Sleep, last 14 days{' '}
        <span className="chart-total">{logged.length ? `average ${formatHours(logged.reduce((n, d) => n + d.value, 0) / logged.length)}` : 'nothing logged yet'}</span>
      </figcaption>
      <div className="chart-plot" onMouseLeave={() => setActive(null)}>
        <span className="chart-max" aria-hidden="true">
          {max}h
        </span>
        <div className="chart-gridline" aria-hidden="true" />
        <div className="chart-cols" aria-hidden="true">
          {days.map((d, i) => (
            <div key={d.key} className={`chart-col ${active === i ? 'is-active' : ''}`} onMouseEnter={() => setActive(i)}>
              <div
                className={`chart-bar ${d.value === null ? 'is-zero' : ''} ${d.key === today ? 'is-today' : ''}`}
                style={{ height: d.value === null ? '2px' : `${(d.value / max) * 100}%` }}
              />
              {active === i && <div className="chart-tip">{label(d)}</div>}
            </div>
          ))}
        </div>
      </div>
      <div className="chart-axis" aria-hidden="true">
        <span>{fmt(days[0].key, { month: 'short', day: 'numeric' })}</span>
        <span>Today</span>
      </div>
      <table className="visually-hidden">
        <caption>Hours slept each night, last 14 days</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.key}>
              <th scope="row">{dayLabel(d.key, today)}</th>
              <td>{d.value === null ? 'Not logged' : formatHours(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

const W_HEIGHT = 160
const W_PAD = { top: 18, right: 16, bottom: 26, left: 40 }

/** Weight over the last 90 days, a line through each day you weighed in. */
function WeightChart({ entries, today }) {
  const wrap = useRef(null)
  const [width, setWidth] = useState(320)
  const [active, setActive] = useState(null)
  const from = fmtKeyDaysAgo(today, 89)
  const points = entries.filter((e) => e.weight !== null && e.date >= from && e.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1))
  const has = points.length > 0

  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [has])

  if (!has)
    return (
      <figure className="chart dash-card health-chart" data-testid="weight-chart">
        <figcaption className="chart-title">Weight, last 90 days</figcaption>
        <p className="dash-empty">Log your weight to see it here.</p>
      </figure>
    )

  const values = points.map((p) => p.weight)
  const ticks = niceTicks(Math.floor(Math.min(...values)) - 2, Math.ceil(Math.max(...values)) + 2, 3)
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const plotW = width - W_PAD.left - W_PAD.right
  const plotH = W_HEIGHT - W_PAD.top - W_PAD.bottom
  const span = 89
  const x = (key) => W_PAD.left + ((span - daysFrom(key, today)) / span) * plotW
  const y = (v) => W_PAD.top + ((yMax - v) / (yMax - yMin || 1)) * plotH
  const xy = points.map((p) => [x(p.date), y(p.weight)])
  const line = xy.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')
  const last = points.length - 1
  const pick = (clientX) => {
    const px = clientX - wrap.current.getBoundingClientRect().left
    let best = 0
    xy.forEach(([pxi], i) => {
      if (Math.abs(pxi - px) < Math.abs(xy[best][0] - px)) best = i
    })
    setActive(best)
  }
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? last) - 1))
    else if (e.key === 'ArrowRight') setActive((a) => Math.min(last, (a ?? last) + 1))
    else if (e.key === 'Escape') setActive(null)
    else return
    e.preventDefault()
  }
  const shown = active == null ? null : points[active]

  return (
    <figure className="chart dash-card health-chart" data-testid="weight-chart">
      <figcaption className="chart-title">
        Weight, last 90 days <span className="chart-total">latest {points[last].weight} lb</span>
      </figcaption>
      <div className="chart-wrap" ref={wrap}>
        <svg
          width="100%"
          height={W_HEIGHT}
          viewBox={`0 0 ${width} ${W_HEIGHT}`}
          role="img"
          aria-label={`Weight over the last 90 days: from ${points[0].weight} lb to ${points[last].weight} lb.`}
          tabIndex={0}
          onKeyDown={onKey}
          onFocus={() => setActive((a) => a ?? last)}
          onBlur={() => setActive(null)}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={W_PAD.left} x2={width - W_PAD.right} y1={y(t)} y2={y(t)} />
              <text className="chart-axis" x={W_PAD.left - 8} y={y(t)} dy="0.35em" textAnchor="end">
                {t}
              </text>
            </g>
          ))}
          <text className="chart-axis" x={W_PAD.left} y={W_HEIGHT - 6} textAnchor="start">
            {fmt(from, { month: 'short', day: 'numeric' })}
          </text>
          <text className="chart-axis" x={width - W_PAD.right} y={W_HEIGHT - 6} textAnchor="end">
            Today
          </text>
          {points.length > 1 && <path className="chart-line" d={line} />}
          {shown && <line className="chart-crosshair" x1={xy[active][0]} x2={xy[active][0]} y1={W_PAD.top} y2={W_PAD.top + plotH} />}
          {xy.map(([px, py], i) => (
            <circle key={points[i].date} className={`chart-dot ${i === active ? 'is-active' : ''}`} cx={px} cy={py} r={i === active ? 6 : 4} />
          ))}
        </svg>
        {shown && (
          <div
            className="chart-tooltip"
            role="status"
            style={{ left: Math.min(Math.max(xy[active][0], 70), width - 70), top: Math.max(0, xy[active][1] - 60) }}
          >
            <strong>{dayLabel(shown.date, today)}</strong>
            <span>{shown.weight} lb</span>
          </div>
        )}
      </div>
      <table className="visually-hidden">
        <caption>Weight, last 90 days</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{dayLabel(p.date, today)}</th>
              <td>{p.weight} lb</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

const daysFrom = (key, today) => Math.round((fromDateKey(today) - fromDateKey(key)) / 86400000)
function fmtKeyDaysAgo(today, n) {
  const d = fromDateKey(today)
  d.setDate(d.getDate() - n)
  return todayKey(d)
}

// ---------- Log a day ----------

const str = (v) => (v === null || v === undefined ? '' : String(v))

function valuesFrom(entry) {
  return {
    bedtime: entry?.bedtime ?? '',
    wake: entry?.wake ?? '',
    energy: str(entry?.energy),
    weight: str(entry?.weight),
    runMiles: str(entry?.runMiles),
    runTime: formatRunTime(entry?.runSeconds),
    pushups: str(entry?.pushups),
    situps: str(entry?.situps),
    plankSeconds: str(entry?.plankSeconds),
    effort: str(entry?.effort),
    workoutDone: entry?.workoutDone ?? false,
    notes: entry?.notes ?? '',
  }
}

function HealthForm({ initialDate, entries, workout, today, onSave, onDelete, onClose }) {
  const [date, setDate] = useState(initialDate)
  const [v, setV] = useState(() => valuesFrom(entryFor(entries, initialDate)))
  const [error, setError] = useState('')
  const existing = entryFor(entries, date)
  const planned = plannedWorkout(workout, date)
  const set = (key) => (e) => {
    setV((old) => ({ ...old, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
    setError('')
  }
  const changeDate = (e) => {
    const next = e.target.value
    if (!next) return
    setDate(next)
    setV(valuesFrom(entryFor(entries, next))) // show what's already logged for that day
    setError('')
  }
  const runSeconds = parseRunTime(v.runTime)
  const sleep = sleepHours({ bedtime: v.bedtime, wake: v.wake })
  const pace = Number(v.runMiles) > 0 && runSeconds > 0 ? Math.round(runSeconds / Number(v.runMiles)) : null

  const submit = (e) => {
    e.preventDefault()
    if (date > today) return setError("You can't log a day that hasn't happened yet.")
    if (Number.isNaN(runSeconds)) return setError('Run time should look like 18:30 (minutes:seconds) or 1:05:00.')
    for (const [key, name] of [
      ['energy', 'Energy'],
      ['effort', 'Effort'],
    ]) {
      const n = Number(v[key])
      if (v[key] !== '' && (!Number.isInteger(n) || n < 1 || n > 10)) return setError(`${name} should be a whole number from 1 to 10.`)
    }
    if (v.weight !== '' && !(Number(v.weight) >= 50 && Number(v.weight) <= 700)) return setError('Weight should be in pounds, between 50 and 700.')
    if ((v.bedtime && !v.wake) || (!v.bedtime && v.wake)) return setError('For sleep, fill in both bedtime and wake time (or neither).')
    const { runTime, ...rest } = v
    void runTime
    onSave(date, { ...rest, runSeconds, workoutDone: Boolean(planned) && v.workoutDone })
  }

  return (
    <Modal title={existing ? 'Edit health log' : 'Log health'} onClose={onClose} width={600} labelledBy="health-form-title">
      <form onSubmit={submit} className="task-form health-form" noValidate data-testid="health-form">
        <label className="field">
          <span className="field-label">Day</span>
          <input type="date" value={date} max={today} onChange={changeDate} aria-label="Day" autoFocus={wideScreen()} />
        </label>
        {existing && date !== initialDate && <p className="field-hint">This day is already logged; you&rsquo;re changing it.</p>}

        <fieldset className="health-group">
          <legend>Sleep (the night before)</legend>
          <div className="field-row">
            <label className="field">
              <span className="field-label">Bedtime</span>
              <input type="time" value={v.bedtime} onChange={set('bedtime')} aria-label="Bedtime" />
            </label>
            <label className="field">
              <span className="field-label">Wake time</span>
              <input type="time" value={v.wake} onChange={set('wake')} aria-label="Wake time" />
            </label>
          </div>
          {sleep !== null && (
            <p className="field-hint" data-testid="health-sleep-hours">
              {formatHours(sleep)} of sleep ({formatTime(v.bedtime)} to {formatTime(v.wake)}).
            </p>
          )}
        </fieldset>

        <fieldset className="health-group">
          <legend>Body</legend>
          <div className="field-row">
            <label className="field">
              <span className="field-label">Energy (1–10)</span>
              <input type="number" inputMode="numeric" min={1} max={10} value={v.energy} onChange={set('energy')} aria-label="Energy (1–10)" />
            </label>
            <label className="field">
              <span className="field-label">Weight (lb)</span>
              <input type="number" inputMode="decimal" step="0.1" min={50} max={700} value={v.weight} onChange={set('weight')} aria-label="Weight (lb)" />
            </label>
          </div>
        </fieldset>

        <fieldset className="health-group">
          <legend>Exercise</legend>
          {planned && (
            <label className="field checkbox-field">
              <input type="checkbox" checked={v.workoutDone} onChange={set('workoutDone')} />
              <span>
                Did the planned workout
                <span className="field-hint">{[planned.title, planned.run].filter(Boolean).join(' · ')}</span>
              </span>
            </label>
          )}
          <div className="field-row">
            <label className="field">
              <span className="field-label">Run (miles)</span>
              <input type="number" inputMode="decimal" step="0.01" min={0} value={v.runMiles} onChange={set('runMiles')} aria-label="Run (miles)" />
            </label>
            <label className="field">
              <span className="field-label">Run time</span>
              <input type="text" inputMode="numeric" value={v.runTime} onChange={set('runTime')} placeholder="18:30" aria-label="Run time" />
            </label>
          </div>
          {pace && <p className="field-hint" data-testid="health-pace">Pace: {formatPace(pace)}</p>}
          <div className="field-row health-row-3">
            <label className="field">
              <span className="field-label">Push-ups</span>
              <input type="number" inputMode="numeric" min={0} value={v.pushups} onChange={set('pushups')} aria-label="Push-ups (max set)" />
            </label>
            <label className="field">
              <span className="field-label">Sit-ups</span>
              <input type="number" inputMode="numeric" min={0} value={v.situps} onChange={set('situps')} aria-label="Sit-ups (max set)" />
            </label>
            <label className="field">
              <span className="field-label">Plank (sec)</span>
              <input type="number" inputMode="numeric" min={0} value={v.plankSeconds} onChange={set('plankSeconds')} aria-label="Plank (seconds)" />
            </label>
          </div>
          <p className="field-hint">Push-ups and sit-ups: your best single set.</p>
          <label className="field">
            <span className="field-label">Effort (1–10)</span>
            <input type="number" inputMode="numeric" min={1} max={10} value={v.effort} onChange={set('effort')} aria-label="Effort (1–10)" />
          </label>
        </fieldset>

        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea value={v.notes} onChange={set('notes')} rows={2} maxLength={2000} />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {existing && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={() => onDelete(date)}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------- Settings: Workout routine ----------

/** `actions`: { setEnabled(bool), setDay(index, day), importPlan(days) } */
export function WorkoutSettingsCard({ workout, actions }) {
  const [editing, setEditing] = useState(false)
  const [preview, setPreview] = useState(null) // days from a file
  const [message, setMessage] = useState('')
  const input = useRef(null)
  const hasPlan = workoutHasPlan(workout)

  const chooseFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseWorkoutFile(await file.text())
    if (result.error) return setMessage(result.error)
    setMessage('')
    setPreview(result.days)
  }

  return (
    <SettingsCard title="Workout routine" testId="workout-settings">
      <label className="switch-row">
        <span>
          Show my workout plan
          <span className="field-hint">
            {workout.enabled ? "On: each day's planned workout shows on the Health page." : "Off: the plan is kept but hidden, so nothing shows as missed."}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={workout.enabled}
          onChange={(e) => actions.setEnabled(e.target.checked)}
          aria-label="Show my workout plan"
        />
      </label>
      <p className="card-text">{hasPlan ? `Your plan has ${plural(workout.days.filter((d) => d.title || d.run || d.exercises.length).length, 'day')}.` : 'No plan yet. Import one or add it yourself.'}</p>
      <div className="button-row">
        <button type="button" className="button button-ghost" onClick={() => setEditing(true)}>
          Edit plan…
        </button>
        <button type="button" className="button button-ghost" onClick={() => input.current?.click()}>
          Import workout plan…
        </button>
      </div>
      <input ref={input} type="file" accept="application/json,.json" onChange={chooseFile} hidden data-testid="workout-import-input" />
      {message && (
        <p className="field-error" role="alert">
          {message}
        </p>
      )}
      {editing && <WorkoutPlanDialog workout={workout} onSaveDay={actions.setDay} onClose={() => setEditing(false)} />}
      {preview && (
        <WorkoutImportDialog
          days={preview}
          onCancel={() => setPreview(null)}
          onConfirm={() => {
            actions.importPlan(preview)
            setPreview(null)
            setMessage('')
          }}
        />
      )}
    </SettingsCard>
  )
}

/** Edit each weekday: a name, the run, and the exercises (one per line). */
function WorkoutPlanDialog({ workout, onSaveDay, onClose }) {
  const [index, setIndex] = useState(0)
  const day = workout.days[index]
  const [title, setTitle] = useState(day.title)
  const [run, setRun] = useState(day.run)
  const [exercises, setExercises] = useState(day.exercises.join('\n'))
  const dirty = title !== day.title || run !== day.run || exercises.trim() !== day.exercises.join('\n')
  const save = () => onSaveDay(index, { title, run, exercises: exercises.split('\n') })
  const go = (i) => {
    if (dirty) save()
    const d = workout.days[i]
    setIndex(i)
    setTitle(d.title)
    setRun(d.run)
    setExercises(d.exercises.join('\n'))
  }
  return (
    <Modal title="Workout plan" onClose={onClose} width={600} labelledBy="workout-plan-title">
      <div className="segmented wrap workout-days" role="group" aria-label="Day of the week">
        {WEEKDAY_NAMES.map((n, i) => (
          <button key={n} type="button" aria-pressed={i === index} className={`segment ${i === index ? 'is-selected' : ''}`} onClick={() => go(i)}>
            {n.slice(0, 3)}
          </button>
        ))}
      </div>
      <form
        className="task-form"
        data-testid="workout-plan-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">{WEEKDAY_NAMES[index]}: focus</span>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Legs, or Rest Day" aria-label="Focus" />
        </label>
        <label className="field">
          <span className="field-label">Run (optional)</span>
          <input type="text" value={run} onChange={(e) => setRun(e.target.value)} maxLength={200} placeholder="e.g. 2 miles" aria-label="Run" />
        </label>
        <label className="field">
          <span className="field-label">Exercises, one per line</span>
          <textarea value={exercises} onChange={(e) => setExercises(e.target.value)} rows={8} placeholder={'Squats – 2×15\nLunges – 2×12 each leg'} aria-label="Exercises" />
        </label>
        <p className="field-hint">A day named &ldquo;Rest&rdquo;, or with no run and no exercises, is a rest day.</p>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** Shows the plan in a file before it replaces those days. */
function WorkoutImportDialog({ days, onCancel, onConfirm }) {
  const found = days.map((d, i) => (d ? { name: WEEKDAY_NAMES[i], d } : null)).filter(Boolean)
  return (
    <Modal title="Import workout plan?" onClose={onCancel} width={560} labelledBy="workout-import-title">
      <p className="modal-message">
        These days replace the same days in your plan; other days stay as they are. Whether the plan shows (the switch) doesn&rsquo;t change.
      </p>
      <section className="import-group" data-testid="workout-import-days">
        <ul className="import-list">
          {found.map(({ name, d }) => (
            <li key={name}>
              <span>
                {name}: {d.title || 'No name'}
              </span>
              <span className="import-detail">{[d.run && `Run ${d.run}`, plural(d.exercises.length, 'exercise')].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button button-primary" onClick={onConfirm}>
          Import plan
        </button>
      </div>
    </Modal>
  )
}
