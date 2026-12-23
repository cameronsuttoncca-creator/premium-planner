// The Health page (Step 43). On a computer (Meridian) today comes first: a log in three short groups
// (Sleep, Body, Training) saved one at a time, four figures under it, and this week's plan from the
// Workout Routine (only once it's switched on in Settings) with strength bests beside it. The four
// trend tiles wait behind "See trends" and the table of every day behind "History". "Log a day"
// opens the full form for any date. The phone keeps its own layout.

import { useRef, useState } from 'react'
import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import {
  WEEKDAY_NAMES,
  dailySeries,
  entryFor,
  formatHours,
  formatPace,
  formatRunTime,
  healthTiles,
  parseRunTime,
  parseWorkoutFile,
  plannedWorkout,
  sleepHours,
  weekPlan,
  workoutHasPlan,
  workoutTally,
} from '../lib/health'
import { formatTime } from '../lib/time'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { CheckIcon, PlusIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { SettingsRow } from './SettingsCard'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const dayLabel = (key, today) =>
  key === today ? 'Today' : fmt(key, { weekday: 'short', month: 'short', day: 'numeric', ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`

/** `actions`: { save(date, values), remove(date), setWorkoutDone(date, done), setWorkoutDay(index, day) (optional: lets the page edit the plan) } */
export function HealthView({ health, now, actions, startAdding = false }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const [form, setForm] = useState(startAdding ? { date: todayKey(now) } : null) // null | { date }
  const [toDelete, setToDelete] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const [panel, setPanel] = useState(null) // phone: which detail is open in a bottom panel
  const [pane, setPane] = useState('today') // computer: 'today' | 'trends' | 'history'
  const [editPlan, setEditPlan] = useState(false)
  const { entries, workout } = health
  const todays = entryFor(entries, today)
  const tiles = healthTiles(entries, today)
  const plan = weekPlan(workout, entries, today)
  const tally = workout.enabled ? workoutTally(workout, entries, today) : null
  const shown = showAll ? entries : entries.slice(0, 14)

  const recentDays = (
    <section className={narrow ? 'card health-recent' : 'lb-card is-flush'} aria-labelledby="health-days-title" data-testid="health-days">
      <header className={narrow ? 'health-card-head' : 'lb-card-h lb-pad'}>
        <h2 id="health-days-title">
          {narrow ? 'Recent days' : 'History'} <span className={narrow ? 'section-count' : 'lb-sub'}>{narrow ? entries.length : `${plural(entries.length, 'day')} logged · click a day to change it`}</span>
        </h2>
        {entries.length > 14 && (
          <button type="button" className={narrow ? 'button button-ghost button-small' : 'lb-link lb-more'} onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show last 14' : `Show all ${entries.length}`}
          </button>
        )}
      </header>
      {narrow ? (
        <ul className="health-day-list">
          {shown.map((e) => (
            <li key={e.date} className="health-row" data-testid="health-row">
              <button type="button" className="health-day-button" onClick={() => setForm({ date: e.date })}>
                <b>{dayLabel(e.date, today)}</b>
                <span>{phoneLine(e) || 'Notes only'}</span>
                {dayNotes(e) && <span className="health-day-note">{dayNotes(e)}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="lb-scroll-x">
          <table className="lb-table lb-history">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Sleep</th>
                <th scope="col">Energy</th>
                <th scope="col">Weight</th>
                <th scope="col">Run</th>
                <th scope="col">Push-ups</th>
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => {
                const sleep = sleepHours(e)
                return (
                  <tr key={e.date} className="health-row" data-testid="health-row">
                    <th scope="row">
                      <button type="button" className="lb-book-name" onClick={() => setForm({ date: e.date })}>
                        {dayLabel(e.date, today)}
                      </button>
                    </th>
                    <td className={sleep !== null && sleep < 7 ? 'lb-short' : ''}>{sleep === null ? '—' : formatHours(sleep)}</td>
                    <td>{e.energy ?? '—'}</td>
                    <td>{e.weight === null ? '—' : `${e.weight} lb`}</td>
                    <td>{runText(e) || '—'}</td>
                    <td>{e.pushups ?? '—'}</td>
                    <td className="is-muted lb-history-notes">{dayNotes(e) || ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )

  return (
    <div className={narrow ? 'view health-view health-tiles-view' : 'view lb lb-health'}>
      {narrow ? (
        <header className="view-header">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            <h1>Health</h1>
            <p className="subtitle" data-testid="health-subtitle">
              {todays ? 'Today is logged. Tap a day to change it.' : 'Nothing logged today yet. Every field is optional.'}
            </p>
          </div>
        </header>
      ) : (
        <header className="lb-head">
          <div className="lb-head-text">
            <p className="lb-crumb">Life</p>
            <h1 className="lb-title">Health</h1>
            <p className="lb-head-sub" data-testid="health-headline">
              {todayLine(todays)}
            </p>
          </div>
          <div className="lb-head-actions">
            {pane !== 'today' && (
              <button type="button" className="lb-btn" onClick={() => setPane('today')}>
                Back to today
              </button>
            )}
            {pane !== 'trends' && (
              <button type="button" className="lb-btn" onClick={() => setPane('trends')}>
                See trends
              </button>
            )}
            {pane !== 'history' && (
              <button type="button" className="lb-btn" onClick={() => setPane('history')}>
                History
              </button>
            )}
            <button type="button" className="lb-btn" onClick={() => setForm({ date: today })}>
              <PlusIcon size={15} /> Log a day
            </button>
          </div>
        </header>
      )}

      {narrow && (
        <PhoneHealth
          tiles={tiles}
          plan={plan}
          today={today}
          logged={Boolean(todays)}
          entries={entries}
          onLog={() => setForm({ date: today })}
          onOpen={setPanel}
        />
      )}

      {entries.length === 0 && (
        <p className={narrow ? 'empty-state health-start' : 'lb-note'}>
          {narrow
            ? 'No days logged yet. Press “Log today” to start; fill in only what you want. Your trends, sleep chart and strength bests appear here as you log.'
            : 'No days logged yet. Fill in only what you want below; your trends, history and strength bests appear as you log.'}
        </p>
      )}

      {narrow && panel === 'days' && entries.length > 0 && (
        <Modal title="Recent days" onClose={() => setPanel(null)}>
          {recentDays}
        </Modal>
      )}

      {!narrow && pane === 'today' && (
        <div className="lb-split lb-health-split">
          <div className="lb-col">
            <TodayLog key={todays?.updatedAt ?? 'new'} entry={todays} planned={plannedWorkout(workout, today)} now={now} onSave={(values) => actions.save(today, values)} />
            {entries.length > 0 && <DeskStrip tiles={tiles} />}
          </div>
          {(plan || entries.length > 0) && (
            <aside className="lb-col">
              {plan && <DeskWeek plan={plan} today={today} onDone={(done) => actions.setWorkoutDone(today, done)} onEditPlan={actions.setWorkoutDay ? () => setEditPlan(true) : null} />}
              {entries.length > 0 && <DeskStrength strength={tiles.strength} tally={tally} />}
            </aside>
          )}
        </div>
      )}
      {!narrow && pane === 'trends' && (entries.length > 0 ? <DeskTrends tiles={tiles} entries={entries} today={today} /> : null)}
      {!narrow && pane === 'history' && entries.length > 0 && recentDays}
      {editPlan && <WorkoutPlanDialog workout={workout} onSaveDay={actions.setWorkoutDay} onClose={() => setEditPlan(false)} />}

      {narrow && panel === 'trends' && (
        <Modal title="Last 7 days" onClose={() => setPanel(null)}>
          <HealthTiles tiles={tiles} />
        </Modal>
      )}
      {narrow && panel === 'workout' && plan && (
        <Modal title="This week’s workouts" onClose={() => setPanel(null)}>
          <WeekPlan plan={plan} today={today} onDone={(done) => actions.setWorkoutDone(today, done)} />
        </Modal>
      )}
      {narrow && panel === 'sleep' && (
        <Modal title="Sleep, night by night" onClose={() => setPanel(null)}>
          <SleepChart entries={entries} today={today} />
        </Modal>
      )}
      {narrow && panel === 'strength' && (
        <Modal title="Strength bests" onClose={() => setPanel(null)}>
          <StrengthCard strength={tiles.strength} tally={tally} />
        </Modal>
      )}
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

/** The headline: "Today is logged · 7h 15m sleep, energy 7". */
function todayLine(e) {
  if (!e) return 'Nothing logged today yet'
  const sleep = sleepHours(e)
  const parts = [sleep !== null && `${formatHours(sleep)} sleep`, e.energy !== null && e.energy !== undefined && `energy ${e.energy}`].filter(Boolean)
  return `Today is logged${parts.length ? ` · ${parts.join(', ')}` : ''}`
}

// ---------- Computer (Meridian): today first, trends and history behind their buttons ----------

/** What is wrong with a day's typed values, or '' when they can be saved. Shared by the window and the page's own log. */
function logProblem(v, runSeconds) {
  if (Number.isNaN(runSeconds)) return 'Run time should look like 18:30 (minutes:seconds) or 1:05:00.'
  for (const [key, name] of [
    ['energy', 'Energy'],
    ['effort', 'Effort'],
  ]) {
    const n = Number(v[key])
    if (v[key] !== '' && (!Number.isInteger(n) || n < 1 || n > 10)) return `${name} should be a whole number from 1 to 10.`
  }
  if (v.weight !== '' && !(Number(v.weight) >= 50 && Number(v.weight) <= 700)) return 'Weight should be in pounds, between 50 and 700.'
  if ((v.bedtime && !v.wake) || (!v.bedtime && v.wake)) return 'For sleep, fill in both bedtime and wake time (or neither).'
  return ''
}

/** A row of ten buttons for a 1–10 score; clicking the chosen one clears it. */
function Scale({ label, value, onChange }) {
  return (
    <div className="lb-scale" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === String(n)} className={value === String(n) ? 'is-on' : ''} onClick={() => onChange(value === String(n) ? '' : String(n))}>
          {n}
        </button>
      ))}
    </div>
  )
}

/** P-Health-B: today's log in three short groups (Sleep, Body, Training) and a note, each saved on its own. */
function TodayLog({ entry, planned, now, onSave }) {
  const [v, setV] = useState(() => valuesFrom(entry))
  const done = {
    sleep: Boolean(entry?.bedtime && entry?.wake),
    body: Boolean(entry) && (entry.energy !== null || entry.weight !== null),
    training: Boolean(entry) && (entry.workoutDone || entry.runMiles !== null || entry.pushups !== null || entry.situps !== null || entry.plankSeconds !== null || entry.effort !== null),
  }
  const [open, setOpen] = useState(() => ['sleep', 'body', 'training'].find((g) => !done[g]) ?? null)
  const [error, setError] = useState('')
  const set = (key) => (e) => {
    const value = typeof e === 'string' ? e : e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setV((old) => ({ ...old, [key]: value }))
    setError('')
  }
  const runSeconds = parseRunTime(v.runTime)
  const sleep = sleepHours({ bedtime: v.bedtime, wake: v.wake })
  const savedSleep = entry ? sleepHours(entry) : null
  const pace = Number(v.runMiles) > 0 && runSeconds > 0 ? Math.round(runSeconds / Number(v.runMiles)) : null
  const save = (next) => (e) => {
    e.preventDefault()
    const problem = logProblem(v, runSeconds)
    if (problem) return setError(problem)
    const { runTime, ...rest } = v
    void runTime
    onSave({ ...rest, runSeconds, workoutDone: Boolean(planned) && v.workoutDone })
    setOpen(next)
  }
  const bump = (by) => {
    const n = Number(v.weight)
    if (v.weight === '' || !Number.isFinite(n)) return
    set('weight')(String(Math.round((n + by) * 10) / 10))
  }
  const count = Object.values(done).filter(Boolean).length
  const group = (id, title, sub, right, body, next) => (
    <section className={`lb-log-group ${open === id ? 'is-open' : ''}`} data-testid={`health-log-${id}`}>
      <button type="button" className="lb-log-head" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
        <span className={`lb-check ${done[id] ? 'is-on' : ''}`} aria-hidden="true">
          {done[id] && <CheckIcon size={11} />}
        </span>
        <span className="lb-li-text">
          <b>{title}</b>
          <span className="lb-sub">{sub}</span>
        </span>
        {right && <span className="lb-log-fig">{right}</span>}
        <span className="lb-link">{open === id ? 'Close' : done[id] ? 'Edit' : 'Log'}</span>
      </button>
      {open === id && (
        <form className="lb-log-body" onSubmit={save(next)} noValidate>
          {body}
          {error && (
            <p className="lb-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  )
  const trainingLine = entry
    ? [entry.workoutDone && 'Workout done', runText(entry) && `${runText(entry)} run`, entry.pushups !== null && `${entry.pushups} push-ups`, entry.situps !== null && `${entry.situps} sit-ups`, entry.plankSeconds && `${formatRunTime(entry.plankSeconds)} plank`]
        .filter(Boolean)
        .join(' · ')
    : ''
  return (
    <section className="lb-card lb-log" aria-label="Log today" data-testid="health-today-log">
      <div className="lb-card-h">
        <h2 className="lb-log-title">Log today</h2>
        <span className="lb-sub">{formatLongDate(now)}</span>
        <span className={`lb-chip lb-more ${count === 3 ? 'is-pos' : 'is-acc'}`} data-testid="health-log-count">
          {count} of 3
        </span>
      </div>
      {group(
        'sleep',
        'Sleep',
        done.sleep ? `${formatTime(entry.bedtime)} to ${formatTime(entry.wake)}` : 'Last night: bedtime and wake time',
        savedSleep !== null ? formatHours(savedSleep) : null,
        <>
          <div className="lb-log-row">
            <label className="lb-field">
              Bedtime
              <input className="lb-in" type="time" value={v.bedtime} onChange={set('bedtime')} />
            </label>
            <label className="lb-field">
              Wake time
              <input className="lb-in" type="time" value={v.wake} onChange={set('wake')} />
            </label>
            <span className="lb-sub lb-log-hint">{sleep !== null ? `${formatHours(sleep)} of sleep` : 'the night before'}</span>
            <button type="submit" className="lb-btn is-pri">
              Save sleep
            </button>
          </div>
        </>,
        done.body ? null : 'body',
      )}
      {group(
        'body',
        'Body',
        done.body ? 'Energy and weight' : 'Energy and weight: two taps',
        done.body ? [entry.energy !== null && `energy ${entry.energy}`, entry.weight !== null && `${entry.weight} lb`].filter(Boolean).join(' · ') : null,
        <>
          <div className="lb-field">
            <span id="lb-energy-label">Energy</span>
            <Scale label="Energy (1–10)" value={v.energy} onChange={set('energy')} />
          </div>
          <div className="lb-log-row">
            <div className="lb-field is-auto">
              <span>Weight</span>
              <span className="lb-stepper">
                <button type="button" className="lb-ibtn" onClick={() => bump(-0.1)} aria-label="0.1 lb less" disabled={v.weight === ''}>
                  −
                </button>
                <input className="lb-in lb-num" type="number" inputMode="decimal" step="0.1" min={50} max={700} value={v.weight} onChange={set('weight')} aria-label="Weight (lb)" />
                <button type="button" className="lb-ibtn" onClick={() => bump(0.1)} aria-label="0.1 lb more" disabled={v.weight === ''}>
                  +
                </button>
              </span>
            </div>
            <span className="lb-sub lb-log-hint">lb</span>
            <button type="submit" className="lb-btn is-pri">
              Save body
            </button>
          </div>
        </>,
        done.training ? null : 'training',
      )}
      {group(
        'training',
        'Training',
        trainingLine || (planned ? [planned.title, planned.run].filter(Boolean).join(' · ') || 'Today’s planned workout' : 'A run, push-ups, sit-ups, plank and effort'),
        null,
        <>
          {planned && (
            <label className="lb-log-tick">
              <input type="checkbox" checked={v.workoutDone} onChange={set('workoutDone')} />
              <span>
                Did the planned workout <span className="lb-sub">{[planned.title, planned.run].filter(Boolean).join(' · ')}</span>
              </span>
            </label>
          )}
          <div className="lb-log-row">
            <label className="lb-field">
              Run (miles)
              <input className="lb-in" type="number" inputMode="decimal" step="0.01" min={0} value={v.runMiles} onChange={set('runMiles')} />
            </label>
            <label className="lb-field">
              Run time
              <input className="lb-in" type="text" inputMode="numeric" value={v.runTime} onChange={set('runTime')} placeholder="18:30" />
            </label>
            <span className="lb-sub lb-log-hint">{pace ? `Pace ${formatPace(pace)}` : ''}</span>
          </div>
          <div className="lb-log-row">
            <label className="lb-field">
              Push-ups
              <input className="lb-in" type="number" inputMode="numeric" min={0} value={v.pushups} onChange={set('pushups')} />
            </label>
            <label className="lb-field">
              Sit-ups
              <input className="lb-in" type="number" inputMode="numeric" min={0} value={v.situps} onChange={set('situps')} />
            </label>
            <label className="lb-field">
              Plank (sec)
              <input className="lb-in" type="number" inputMode="numeric" min={0} value={v.plankSeconds} onChange={set('plankSeconds')} />
            </label>
            <span className="lb-sub lb-log-hint">best single set</span>
          </div>
          <div className="lb-field">
            <span>Effort</span>
            <Scale label="Effort (1–10)" value={v.effort} onChange={set('effort')} />
          </div>
          <div className="lb-log-row is-end">
            <button type="submit" className="lb-btn is-pri">
              Save training
            </button>
          </div>
        </>,
        null,
      )}
      <section className="lb-log-group" data-testid="health-log-note">
        {open === 'note' ? (
          <form className="lb-log-body is-note" onSubmit={save(null)} noValidate>
            <label className="lb-field">
              Note
              <textarea className="lb-in" value={v.notes} onChange={set('notes')} rows={2} maxLength={2000} autoFocus />
            </label>
            {error && (
              <p className="lb-error" role="alert">
                {error}
              </p>
            )}
            <div className="lb-log-row is-end">
              <button type="button" className="lb-link" onClick={() => setOpen(null)}>
                Cancel
              </button>
              <button type="submit" className="lb-btn is-pri">
                Save note
              </button>
            </div>
          </form>
        ) : (
          <div className="lb-log-note">
            {entry?.notes && <p>{entry.notes}</p>}
            <button type="button" className="lb-link" onClick={() => setOpen('note')}>
              {entry?.notes ? 'Edit note' : '+ Add a note'}
            </button>
          </div>
        )}
      </section>
    </section>
  )
}

/** The four figures under the log (and above the trends). */
function DeskStrip({ tiles: t }) {
  const change = t.weight.change
  return (
    <section className="lb-stats" aria-label="Health at a glance">
      <div className="lb-stat" data-testid="stat-avg-sleep">
        <span className="lb-lbl">Sleep · 7 days</span>
        <b className="lb-mid">{formatHours(t.sleep.avg7)}</b>
        <small className="lb-sub">{t.sleep.nightsLogged > 0 ? `7+ hours on ${t.sleep.goodNights} of ${plural(t.sleep.nightsLogged, 'night')}` : 'no nights logged'}</small>
      </div>
      <div className="lb-stat" data-testid="stat-avg-energy">
        <span className="lb-lbl">Energy · 7 days</span>
        <b className="lb-mid">
          {t.energy.avg7 ?? '—'}
          {t.energy.avg7 !== null && <small> / 10</small>}
        </b>
        <small className="lb-sub">{t.energy.best7 !== null ? `best this week ${t.energy.best7}` : 'not logged this week'}</small>
      </div>
      <div className="lb-stat" data-testid="stat-weight">
        <span className="lb-lbl">Weight</span>
        <b className="lb-mid">{t.weight.latest === null ? '—' : `${t.weight.latest} lb`}</b>
        <small className="lb-sub">{change === null || change === undefined ? 'No change to show yet' : `${signed(change)} lb over 4 weeks`}</small>
      </div>
      <div className="lb-stat" data-testid="stat-runs">
        <span className="lb-lbl">Running · this week</span>
        <b className="lb-mid">{t.running.miles7 || 0} mi</b>
        <small className="lb-sub">
          {plural(t.running.runs7 || 0, 'run')}
          {t.running.pace7 ? ` · average ${formatPace(t.running.pace7)}` : ''}
        </small>
      </div>
    </section>
  )
}

/** P-Health-C: today's planned workout to mark done, then the week as a list with what is left. */
function DeskWeek({ plan, today, onDone, onEditPlan }) {
  const t = plan.find((d) => d.date === today)
  const done = t?.status === 'done'
  const workouts = plan.filter((d) => d.status !== 'rest' && d.status !== 'none')
  const n = (s) => workouts.filter((d) => d.status === s).length
  const toGo = n('coming') + n('today')
  const summary = [`${n('done')} done`, n('missed') ? `${n('missed')} missed` : null, toGo ? `${toGo} to go` : null].filter(Boolean).join(' · ')
  const titleOf = (d) => d.day.title || (d.rest ? 'Rest day' : d.status !== 'none' ? 'Workout' : 'Nothing planned')
  return (
    <section className="lb-card lb-week" aria-label="This week’s plan" data-testid="health-week-plan">
      <div className="lb-card-h">
        <h2>This week</h2>
        <span className="lb-sub" data-testid="health-plan-summary">
          {workouts.length ? summary : 'No workouts planned'}
        </span>
        {onEditPlan && (
          <button type="button" className="lb-link lb-more" onClick={onEditPlan}>
            Edit plan
          </button>
        )}
      </div>
      {workouts.length > 0 && (
        <span className="lb-bar" role="img" aria-label={`${n('done')} of ${workouts.length} workouts done this week`}>
          <i style={{ width: `${(n('done') / workouts.length) * 100}%` }} />
        </span>
      )}
      {t && t.status !== 'none' && !t.rest && (
        <div className="lb-week-today" data-testid="workout-today">
          <p className="lb-lbl">Today’s workout</p>
          <h3 className="lb-week-name">{titleOf(t)}</h3>
          {t.day.run && <p className="lb-sub">Run: {t.day.run}</p>}
          {t.day.exercises.length > 0 && (
            <ul className="lb-week-ex">
              {t.day.exercises.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          )}
          <div>
            <button type="button" className={`lb-btn ${done ? '' : 'is-pri'}`} onClick={() => onDone(!done)} aria-pressed={done}>
              {done ? (
                <>
                  <CheckIcon size={14} /> Done · Undo
                </>
              ) : (
                'Mark done'
              )}
            </button>
          </div>
        </div>
      )}
      <ol className="lb-list">
        {plan.map((d) => {
          const isToday = d.date === today
          return (
            <li key={d.date} className={`lb-li lb-week-day is-${d.status} ${isToday ? 'is-today' : ''}`} data-testid={isToday ? 'health-plan-today' : 'health-plan-day'}>
              <span className={`lb-check ${d.status === 'done' ? 'is-on' : d.status === 'rest' || d.status === 'none' ? 'is-none' : ''}`} aria-hidden="true">
                {d.status === 'done' && <CheckIcon size={11} />}
              </span>
              <span className="lb-li-text">
                <span className="lb-li-t">{titleOf(d)}</span>
                {(d.day.run || d.day.exercises.length > 0) && <span className="lb-sub lb-li-t">{[d.day.run, d.day.exercises.length > 0 && plural(d.day.exercises.length, 'exercise')].filter(Boolean).join(' · ')}</span>}
              </span>
              <span className="lb-sub lb-li-r">
                {isToday ? 'Today' : `${WEEKDAY_NAMES[d.index].slice(0, 3)} ${fromDateKey(d.date).getDate()}`}
                {d.status === 'missed' && <span className="lb-neg"> · missed</span>}
              </span>
              <span className="visually-hidden">{PLAN_TEXT[d.status]}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function DeskStrength({ strength: s, tally }) {
  const rows = [
    ['Push-ups', s.pushups === null ? '—' : s.pushups],
    ['Sit-ups', s.situps === null ? '—' : s.situps],
    ['Longest plank', s.plankSeconds ? formatRunTime(s.plankSeconds) : '—'],
  ]
  return (
    <section className="lb-card" aria-labelledby="health-strength-title" data-testid="health-strength">
      <div className="lb-card-h">
        <h2 id="health-strength-title">Strength bests</h2>
        <span className="lb-sub">last 4 weeks</span>
      </div>
      <dl className="lb-strength">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="lb-lbl">{k}</dt>
            <dd className="lb-mid">{v}</dd>
          </div>
        ))}
        {tally && (
          <div data-testid="stat-workouts" className="is-wide">
            <dt className="lb-lbl">Workouts done</dt>
            <dd className="lb-mid">
              {tally.done} <small>of {tally.planned} planned</small>
            </dd>
          </div>
        )}
      </dl>
    </section>
  )
}

/** A line (or bars) through the last 28 days for a trend tile. */
function TrendLine({ values, bars = false }) {
  const W = 400
  const H = 96
  const nums = values.filter((v) => v !== null && v !== undefined)
  if (nums.length === 0) return <div className="lb-trend-chart is-empty">Nothing logged in the last 28 days.</div>
  const lo = bars ? 0 : Math.min(...nums)
  const hi = Math.max(...nums)
  const span = hi - lo || 1
  const x = (i) => (i / (values.length - 1)) * W
  const y = (v) => H - 6 - ((v - lo) / span) * (H - 14)
  if (bars) {
    return (
      <div className="lb-trend-bars" aria-hidden="true">
        {values.map((v, i) => (
          <i key={i} className={v ? '' : 'is-zero'} style={{ height: v ? `${Math.max(6, (v / hi) * 100)}%` : '2px' }} />
        ))}
      </div>
    )
  }
  const pts = values.map((v, i) => (v === null || v === undefined ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean)
  return (
    <svg className="lb-trend-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts.join(' ')} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** P-Health-A: four trend tiles for the last four weeks. */
function DeskTrends({ tiles: t, entries, today }) {
  const days = dailySeries(entries, today, 28, sleepHours)
  const logged = days.filter((d) => d.value !== null)
  const change = t.weight.change
  const weighIns = t.weight.series.filter((v) => v !== null).length
  const axis = (
    <div className="lb-trend-axis" aria-hidden="true">
      <span>{fmt(days[0].key, { month: 'short', day: 'numeric' })}</span>
      <span>Today</span>
    </div>
  )
  return (
    <div className="lb-g2" data-testid="health-trends">
      <figure className="lb-card lb-trend" data-testid="sleep-chart">
        <figcaption className="lb-lbl">Sleep</figcaption>
        <p className="lb-trend-fig">
          <b className="lb-big">{formatHours(t.sleep.avg7)}</b>
          <span className="lb-sub">
            average, last 7 nights · 28 nights: {logged.length ? `average ${formatHours(logged.reduce((n, d) => n + d.value, 0) / logged.length)}` : 'nothing logged yet'}
          </span>
        </p>
        <div className="lb-trend-bars" aria-hidden="true">
          {days.map((d) => (
            <i
              key={d.key}
              className={d.value === null ? 'is-zero' : d.value >= 7 ? '' : 'is-short'}
              style={{ height: d.value === null ? '2px' : `${(Math.min(d.value, 10) / 10) * 100}%` }}
              title={`${dayLabel(d.key, today)}: ${d.value === null ? 'not logged' : `${formatHours(d.value)} sleep`}`}
            />
          ))}
        </div>
        {axis}
        <p className="lb-sub lb-trend-key" aria-hidden="true">
          <i /> 7 hours or more <i className="is-short" /> under 7 hours
        </p>
        <table className="visually-hidden">
          <caption>Hours slept each night, last 28 days</caption>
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
      <figure className="lb-card lb-trend">
        <figcaption className="lb-lbl">Energy</figcaption>
        <p className="lb-trend-fig">
          <b className="lb-big">{t.energy.avg7 ?? '—'}</b>
          <span className="lb-sub">out of 10, last 7 days</span>
        </p>
        <TrendLine values={t.energy.series} />
        {axis}
        <p className="lb-sub">
          {t.energy.today === null ? 'Not logged today' : `Today ${t.energy.today}`}
          {t.energy.best7 !== null && ` · best this week ${t.energy.best7}`}
        </p>
      </figure>
      <figure className="lb-card lb-trend">
        <figcaption className="lb-lbl">Weight</figcaption>
        <p className="lb-trend-fig">
          <b className="lb-big">{t.weight.latest === null ? '—' : `${t.weight.latest} lb`}</b>
          <span className="lb-sub">{change === null || change === undefined ? 'No change to show yet' : `${signed(change)} lb over 4 weeks`}</span>
        </p>
        <TrendLine values={t.weight.series} />
        {axis}
        <p className="lb-sub">Weighed {plural(weighIns, 'time')} in the last 4 weeks.</p>
      </figure>
      <figure className="lb-card lb-trend">
        <figcaption className="lb-lbl">Running</figcaption>
        <p className="lb-trend-fig">
          <b className="lb-big">{t.running.miles7 || 0} mi</b>
          <span className="lb-sub">
            this week · {plural(t.running.runs7 || 0, 'run')}
            {t.running.pace7 ? ` · average ${formatPace(t.running.pace7)}` : ''}
          </span>
        </p>
        <TrendLine values={t.running.series} bars />
        {axis}
        <p className="lb-sub">Miles run each day, last 4 weeks.</p>
      </figure>
    </div>
  )
}

// ---------- Phone (Step 92): last night and "Log today" on top; everything else opens on tap ----------

function PhoneHealth({ tiles: t, plan, today, logged, entries, onLog, onOpen }) {
  const night = t.sleep.lastNight
  const diff = night !== null && t.sleep.avg7 !== null ? Math.round((night - t.sleep.avg7) * 60) : null
  const facts = [t.energy.today !== null ? `Energy ${t.energy.today}` : null, t.weight.latest !== null ? `${t.weight.latest} lb` : null].filter(Boolean).join(' · ')
  const todayPlan = plan?.find((d) => d.date === today)
  const workoutTitle = todayPlan && todayPlan.status !== 'none' ? todayPlan.day.title || (todayPlan.rest ? 'Rest day' : 'Workout') : null
  const rows = entries.length
    ? [
        { id: 'trends', title: 'Last 7 days', sub: `Sleep ${formatHours(t.sleep.avg7)} · energy ${t.energy.avg7 ?? '—'} · ${t.running.miles7 || 0} mi run` },
        workoutTitle && { id: 'workout', title: `Today’s workout · ${workoutTitle}`, pill: todayPlan.rest ? null : todayPlan.status === 'done' ? 'Done' : 'To do', done: todayPlan.status === 'done' },
        { id: 'sleep', title: 'Sleep, night by night', sub: `7+ hours on ${t.sleep.goodNights} of ${plural(t.sleep.nightsLogged, 'night')}` },
        { id: 'strength', title: 'Strength bests', sub: t.strength.pushups !== null ? `${t.strength.pushups} push-ups · last 4 weeks` : 'Last 4 weeks' },
        { id: 'days', title: 'Recent days', sub: `${plural(entries.length, 'day')} logged` },
      ].filter(Boolean)
    : []
  return (
    <>
      <section className="phone-summary health-phone-summary" data-testid="health-phone-summary">
        <div className="phone-summary-top">
          <div>
            <p className="phone-eyebrow">Last night</p>
            <p className="phone-big" data-testid="health-last-night">{formatHours(night)}</p>
          </div>
          {facts && <p className="phone-summary-side">{facts}</p>}
        </div>
        {diff !== null && diff !== 0 && (
          <p className="phone-summary-line">
            {diff > 0 ? '▲' : '▼'} {Math.abs(diff) >= 60 ? formatHours(Math.abs(diff) / 60) : `${Math.abs(diff)} min`} {diff > 0 ? 'more' : 'less'} than your 7-day average
          </p>
        )}
        <button type="button" className="button phone-gold-button" onClick={onLog}>
          {logged ? 'Edit today' : 'Log today'}
        </button>
      </section>
      {rows.length > 0 && (
        <ul className="phone-list is-cards" aria-label="Health details">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" className="phone-row" onClick={() => onOpen(r.id)} data-testid={`health-open-${r.id}`}>
                <span className="phone-row-text">
                  <span className="phone-row-title">{r.title}</span>
                  {r.sub && <span className="phone-row-sub">{r.sub}</span>}
                </span>
                {r.pill ? <span className={`phone-pill ${r.done ? 'is-done' : 'is-todo'}`}>{r.pill}</span> : <span className="phone-row-chevron" aria-hidden="true">›</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

const runText = (e) => (e.runMiles ? `${e.runMiles} mi${e.runSeconds ? ` · ${formatRunTime(e.runSeconds)}` : ''}` : '')
function dayNotes(e) {
  const extra = []
  if (e.workoutDone) extra.push('Workout done')
  if (e.situps !== null && e.situps !== undefined) extra.push(`${e.situps} sit-ups`)
  if (e.plankSeconds) extra.push(`${formatRunTime(e.plankSeconds)} plank`)
  if (e.notes) extra.push(e.notes)
  return extra.join(' · ')
}
function phoneLine(e) {
  const sleep = sleepHours(e)
  return [
    sleep !== null && `${formatHours(sleep)} sleep`,
    e.energy !== null && e.energy !== undefined && `Energy ${e.energy}`,
    e.weight !== null && e.weight !== undefined && `${e.weight} lb`,
    runText(e) && `${runText(e)} run`,
    e.pushups !== null && e.pushups !== undefined && `${e.pushups} push-ups`,
  ]
    .filter(Boolean)
    .join(' · ')
}

// ---------- The four tiles ----------

/** A small line through the last 28 days (gaps where nothing was logged), or bars for running. */
function Sparkline({ values, bars = false }) {
  const W = 200
  const H = 40
  const nums = values.filter((v) => v !== null && v !== undefined)
  if (nums.length === 0) return <div className="health-spark is-empty" aria-hidden="true" />
  const lo = bars ? 0 : Math.min(...nums)
  const hi = Math.max(...nums)
  const span = hi - lo || 1
  const x = (i) => (i / (values.length - 1)) * W
  const y = (v) => H - 4 - ((v - lo) / span) * (H - 8)
  if (bars) {
    const bw = W / values.length - 2
    return (
      <svg className="health-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {values.map((v, i) => (v ? <rect key={i} x={(i * W) / values.length + 1} y={y(v)} width={bw} height={H - y(v)} rx="1" /> : null))}
      </svg>
    )
  }
  const pts = values.map((v, i) => (v === null || v === undefined ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean)
  const last = values.reduce((acc, v, i) => (v === null || v === undefined ? acc : i), -1)
  return (
    <svg className="health-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts.join(' ')} vectorEffect="non-scaling-stroke" />
      <circle cx={x(last)} cy={y(values[last])} r="2.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function HealthTiles({ tiles: t }) {
  const weightChange = t.weight.change
  return (
    <section className="health-tiles" aria-label="The last 7 days">
      <article className="card health-tile" data-testid="stat-avg-sleep">
        <h2 className="health-tile-label">Sleep · last 7 days</h2>
        <p className="health-tile-value">{formatHours(t.sleep.avg7)}</p>
        <p className="health-tile-note">
          Last night <b data-testid="health-last-night">{formatHours(t.sleep.lastNight)}</b>
          {t.sleep.nightsLogged > 0 && ` · 7+ hours on ${t.sleep.goodNights} of ${plural(t.sleep.nightsLogged, 'night')}`}
        </p>
        <Sparkline values={t.sleep.series} />
      </article>
      <article className="card health-tile" data-testid="stat-avg-energy">
        <h2 className="health-tile-label">Energy · last 7 days</h2>
        <p className="health-tile-value">
          {t.energy.avg7 === null ? '—' : t.energy.avg7}
          {t.energy.avg7 !== null && <small> / 10</small>}
        </p>
        <p className="health-tile-note">
          {t.energy.today === null ? 'Not logged today' : `Today ${t.energy.today}`}
          {t.energy.best7 !== null && ` · best this week ${t.energy.best7}`}
        </p>
        <Sparkline values={t.energy.series} />
      </article>
      <article className="card health-tile" data-testid="stat-weight">
        <h2 className="health-tile-label">Weight · latest</h2>
        <p className="health-tile-value">
          {t.weight.latest === null ? '—' : t.weight.latest}
          {t.weight.latest !== null && <small> lb</small>}
        </p>
        <p className="health-tile-note">
          {weightChange === null || weightChange === undefined ? 'No change to show yet' : `${signed(weightChange)} lb over 4 weeks`}
        </p>
        <Sparkline values={t.weight.series} />
      </article>
      <article className="card health-tile" data-testid="stat-runs">
        <h2 className="health-tile-label">Running · this week</h2>
        <p className="health-tile-value">
          {t.running.miles7 || 0}
          <small> mi</small>
        </p>
        <p className="health-tile-note">
          {plural(t.running.runs7 || 0, 'run')}
          {t.running.pace7 ? ` · average ${formatPace(t.running.pace7)}` : ''}
        </p>
        <Sparkline values={t.running.series} bars />
      </article>
    </section>
  )
}

// ---------- This week's plan (only with the Workout Routine on) ----------

const PLAN_TEXT = { done: 'Done', missed: 'Missed', coming: 'Coming up', rest: 'Rest day', none: 'Nothing planned', today: 'Today' }
const PLAN_MARK = { done: '✓', missed: '✕', coming: '○', rest: '–', none: '·', today: '●' }

/** Step 82 ("Today first"): today's workout as the main part, the week as a strip of marks beside it. */
function WeekPlan({ plan, today, onDone }) {
  const t = plan.find((d) => d.date === today)
  const done = t?.status === 'done'
  const workouts = plan.filter((d) => d.status !== 'rest' && d.status !== 'none')
  const n = (s) => workouts.filter((d) => d.status === s).length
  const toGo = n('coming') + n('today')
  const summary = [`${n('done')} done`, n('missed') ? `${n('missed')} missed` : null, toGo ? `${toGo} to go` : null].filter(Boolean).join(' · ')
  const tTitle = t && (t.day.title || (t.rest ? 'Rest day' : t.status !== 'none' ? 'Workout' : ''))
  return (
    <section className="card health-plan health-plan-w1" aria-label="This week’s plan" data-testid="health-week-plan">
      <div className="health-plan-main">
        <p className="health-plan-eyebrow">Today&rsquo;s workout · {WEEKDAY_NAMES[t.index].slice(0, 3)} {fromDateKey(today).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
        {t.status === 'none' ? (
          <p className="health-plan-free">Nothing planned today.</p>
        ) : t.rest ? (
          <>
            <h2 className="health-plan-name">{tTitle}</h2>
            <p className="health-plan-free">A rest day: nothing to mark.</p>
          </>
        ) : (
          <div data-testid="workout-today">
            <h2 className="health-plan-name">{tTitle}</h2>
            {t.day.run && <p className="health-plan-run">Run: {t.day.run}{t.day.exercises.length > 0 && ' · then:'}</p>}
            {t.day.exercises.length > 0 && (
              <ul className="health-plan-list">
                {t.day.exercises.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
            <button type="button" className={`button ${done ? 'button-ghost' : 'button-primary'}`} onClick={() => onDone(!done)} aria-pressed={done}>
              {done ? (
                <>
                  <CheckIcon size={14} /> Done · Undo
                </>
              ) : (
                'Mark done'
              )}
            </button>
          </div>
        )}
      </div>
      <div className="health-plan-week">
        <header className="health-card-head">
          <h2 className="health-plan-eyebrow">This week</h2>
          <span className="health-card-sub" data-testid="health-plan-summary">
            {workouts.length ? summary : 'No workouts planned'}
          </span>
        </header>
        <ol className="health-plan-strip">
          {plan.map((d) => {
            const isToday = d.date === today
            const title = d.day.title || (d.rest ? 'Rest day' : d.status !== 'none' ? 'Workout' : '—')
            return (
              <li key={d.date} className={`health-plan-chip is-${d.status} ${isToday ? 'is-today' : ''}`} data-testid={isToday ? 'health-plan-today' : 'health-plan-day'} title={title}>
                <span className="health-plan-dow">
                  {WEEKDAY_NAMES[d.index].slice(0, 3)} {fromDateKey(d.date).getDate()}
                </span>
                <span className="health-plan-mark" aria-hidden="true">
                  {PLAN_MARK[isToday && d.status === 'done' ? 'done' : d.status]}
                </span>
                <span className="health-plan-chip-title">{title}</span>
                <span className="visually-hidden">{isToday && d.status !== 'rest' && d.status !== 'none' ? (done ? 'Done' : 'Today') : PLAN_TEXT[d.status]}</span>
              </li>
            )
          })}
        </ol>
        {workouts.length > 0 && (
          <div className="health-plan-bar" role="img" aria-label={`${n('done')} of ${workouts.length} workouts done this week`}>
            <i style={{ width: `${(n('done') / workouts.length) * 100}%` }} />
          </div>
        )}
      </div>
    </section>
  )
}

// ---------- Sleep, night by night ----------

function SleepChart({ entries, today }) {
  const [active, setActive] = useState(null)
  const days = dailySeries(entries, today, 28, sleepHours)
  const logged = days.filter((d) => d.value !== null)
  // Step 107: a fixed 0–10 hour scale (longer nights stop at the top), with the 7–9 hour band and
  // hour lines drawn on the same scale as the bars.
  const max = 10
  const pct = (h) => `${(Math.min(h, max) / max) * 100}%`
  const label = (d) => `${dayLabel(d.key, today)}: ${d.value === null ? 'not logged' : `${formatHours(d.value)} sleep`}`
  return (
    <figure className="card chart health-chart health-sleep" data-testid="sleep-chart">
      <figcaption className="chart-title">
        Sleep, night by night{' '}
        <span className="chart-total">{logged.length ? `average ${formatHours(logged.reduce((n, d) => n + d.value, 0) / logged.length)}` : 'nothing logged yet'}</span>
      </figcaption>
      <div className="chart-plot health-sleep-plot" onMouseLeave={() => setActive(null)}>
        {[2, 4, 6, 8, 10].map((h) => (
          <div key={h} className="health-sleep-line" style={{ bottom: pct(h) }} aria-hidden="true">
            <span>{h}h</span>
          </div>
        ))}
        <div className="health-sleep-band" style={{ bottom: pct(7), height: `calc(${pct(9)} - ${pct(7)})` }} aria-hidden="true">
          <span>7–9h</span>
        </div>
        <div className="chart-cols health-sleep-cols" aria-hidden="true">
          {days.map((d, i) => (
            <div key={d.key} className={`chart-col ${active === i ? 'is-active' : ''}`} onMouseEnter={() => setActive(i)}>
              <div
                className={`chart-bar health-night ${d.value === null ? 'is-zero' : d.value >= 7 ? 'is-good' : 'is-short'}`}
                style={{ height: d.value === null ? '2px' : pct(d.value) }}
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
      <p className="health-sleep-key" aria-hidden="true">
        <span className="is-good" /> 7 hours or more <span className="is-short" /> under 7 hours
      </p>
      <table className="visually-hidden">
        <caption>Hours slept each night, last 28 days</caption>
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

// ---------- Strength ----------

function StrengthCard({ strength: s, tally }) {
  const rows = [
    ['Push-ups', s.pushups === null ? '—' : s.pushups],
    ['Sit-ups', s.situps === null ? '—' : s.situps],
    ['Longest plank', s.plankSeconds ? formatRunTime(s.plankSeconds) : '—'],
  ]
  return (
    <section className="card health-strength" aria-labelledby="health-strength-title" data-testid="health-strength">
      <header className="health-card-head">
        <h2 id="health-strength-title">Strength</h2>
        <span className="health-card-sub">Best in the last 4 weeks</span>
      </header>
      <dl className="health-strength-list">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {tally && (
          <div data-testid="stat-workouts">
            <dt>Workouts done</dt>
            <dd>
              {tally.done} <small>of {tally.planned} planned</small>
            </dd>
          </div>
        )}
      </dl>
    </section>
  )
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
    const problem = logProblem(v, runSeconds)
    if (problem) return setError(problem)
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
    <div data-testid="workout-settings">
      <SettingsRow
        title="Workout routine"
        note={workout.enabled ? "On: each day’s workout shows on the Health page to mark done." : 'Off: your plan is kept but hidden, so nothing shows as missed.'}
        control={
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={workout.enabled}
            onChange={(e) => actions.setEnabled(e.target.checked)}
            aria-label="Show my workout plan"
          />
        }
      />
      <SettingsRow
        title="Your plan"
        note={hasPlan ? `Your plan has ${plural(workout.days.filter((d) => d.title || d.run || d.exercises.length).length, 'day')}.` : 'No plan yet. Import one or add it yourself.'}
        control={
          <>
            <button type="button" className="button button-ghost button-small" onClick={() => setEditing(true)}>
              Edit plan…
            </button>
            <button type="button" className="button button-ghost button-small" onClick={() => input.current?.click()}>
              Import workout plan…
            </button>
          </>
        }
      />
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
    </div>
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
