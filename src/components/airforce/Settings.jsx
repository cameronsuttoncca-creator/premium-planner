// The Air Force page's setup, settings and vacations (Step 225).

import { useState } from 'react'
import { Modal } from '../Modal'
import { DeleteTwice } from '../Study'
import { GROUPS } from '../../lib/airforce/standards'
import { LAST_WEEK, onDay, progress } from '../../lib/airforce/workouts'
import { dayText, typed } from '../../lib/airforce/looks'
import { minutesText } from '../../lib/study'
import { makeId } from '../../lib/tasks'
import { DateBox, FormButtons, NumberField } from './Parts'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const Group = ({ value, onChange }) => (
  <label className="field">
    <span className="field-label">Fitness test group</span>
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Choose…</option>
      {GROUPS.map((g) => (
        <option key={g.id} value={g.id}>
          {g.name}
        </option>
      ))}
    </select>
  </label>
)
function Week({ minutes, setMinutes, workoutDays, setWorkoutDays }) {
  return (
    <fieldset className="field af-weekset">
      <legend className="field-label">Your usual week</legend>
      <table className="af-table">
        <thead>
          <tr>
            <th>Day</th>
            <th>Most study (minutes)</th>
            <th>Workout</th>
          </tr>
        </thead>
        <tbody>
          {DAYS.map((d, i) => (
            <tr key={d}>
              <td>{d}</td>
              <td>
                <input type="number" inputMode="numeric" min="0" max="600" aria-label={`${d}: minutes of study`} value={minutes[i]} onChange={(e) => setMinutes({ ...minutes, [i]: e.target.value })} />
              </td>
              <td>
                <input type="checkbox" aria-label={`${d}: workout day`} checked={workoutDays.includes(String(i))} onChange={(e) => setWorkoutDays(e.target.checked ? [...workoutDays, String(i)].sort().join('') : workoutDays.replace(String(i), ''))} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </fieldset>
  )
}
/** The minutes typed for each weekday, or null when one is no good. */
const readMinutes = (m) => {
  const out = Object.fromEntries(Object.entries(m).map(([d, v]) => [d, typed(v, 0, 600) ?? 0]))
  return Object.values(out).some(Number.isNaN) ? null : out
}

const blank = { name: '', start: null, end: null, minutes: '', workout: false }
const newBreak = (b) => ({ id: `break-${makeId()}`, name: b.name.trim().slice(0, 80) || 'Vacation', start: b.start, end: b.end, minutes: typed(b.minutes, 0, 600) || 0, workout: b.workout })
const badBreak = (b) => (!b.start || !b.end || b.end < b.start ? 'Pick the first and last day, in that order.' : Number.isNaN(typed(b.minutes, 0, 600)) ? 'Enter the minutes as a whole number.' : '')

/** First time: only what the plan can't guess. */
export function Setup({ af, today, trips, onSave }) {
  const [start, setStart] = useState(today)
  const [group, setGroup] = useState(af.group)
  const [push, setPush] = useState(af.base.pushups ?? '')
  const [sit, setSit] = useState(af.base.situps ?? '')
  const [minutes, setMinutes] = useState(af.minutes)
  const [workoutDays, setWorkoutDays] = useState(af.workoutDays)
  const [away, setAway] = useState({ ...blank })
  const [picked, setPicked] = useState([])
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const base = { pushups: typed(push, 0, 500), situps: typed(sit, 0, 500) }
    const week = readMinutes(minutes)
    if (!start) return setError('Pick the day you want to start.')
    if (Object.values(base).some(Number.isNaN) || !week) return setError('Use whole numbers for push-ups, sit-ups and minutes.')
    if (!Object.values(week).some(Boolean)) return setError('Leave some study time on at least one day.')
    const typedBreak = away.start || away.end
    if (typedBreak && badBreak(away)) return setError(`Vacation: ${badBreak(away)}`)
    const breaks = [...af.breaks, ...trips.filter((t) => picked.includes(t.id)).map((t) => newBreak({ ...blank, name: t.name || t.destination || 'Trip', start: t.startDate, end: t.endDate ?? t.startDate })), ...(typedBreak ? [newBreak(away)] : [])]
    onSave((x) => ({ ...x, start, group, base, minutes: week, workoutDays, breaks }))
  }
  return (
    <form className="bl-card task-form af-setup" onSubmit={submit} noValidate data-testid="af-setup">
      <h2 className="nw-card-title">Set up your plan</h2>
      <p className="bl-muted">It covers every chapter and practice exam in ASVAB For Dummies 2026/2027 and the Air Force’s own 14-week workout plan. You can change all of this later.</p>
      <DateBox label="Start on" value={start} onChange={setStart} />
      <Group value={group} onChange={setGroup} />
      <div className="field-row">
        <NumberField label="Push-ups you can do in 1 minute" value={push} onChange={setPush} />
        <NumberField label="Sit-ups you can do in 1 minute" value={sit} onChange={setSit} />
      </div>
      {trips.length > 0 && (
        <fieldset className="field af-felt">
          <legend className="field-label">Trips to keep free (from your Travel page)</legend>
          {trips.map((t) => (
            <label key={t.id}>
              <input type="checkbox" checked={picked.includes(t.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, t.id] : picked.filter((x) => x !== t.id))} /> {t.name || t.destination}, {dayText(t.startDate, today)} to {dayText(t.endDate ?? t.startDate, today)}
            </label>
          ))}
        </fieldset>
      )}
      <fieldset className="field af-felt">
        <legend className="field-label">{trips.length ? 'Another vacation (optional)' : 'A vacation coming up (optional)'}</legend>
        <input type="text" aria-label="Vacation name" placeholder="Name, like Cruise" value={away.name} onChange={(e) => setAway({ ...away, name: e.target.value })} />
        <div className="field-row">
          <DateBox label="First day" value={away.start} onChange={(d) => setAway({ ...away, start: d })} />
          <DateBox label="Last day" value={away.end} onChange={(d) => setAway({ ...away, end: d })} />
        </div>
        <span className="af-hint">Nothing gets planned on those days. You can add more later.</span>
      </fieldset>
      <details className="af-more">
        <summary>
          Study {minutesText(readMinutes(minutes)?.[1] || 0)} on Mondays, {minutesText(readMinutes(minutes)?.[6] || 0)} on Saturdays; workouts {[...workoutDays].map((d) => DAYS[d]).join(', ') || 'never'}. Change
        </summary>
        <Week {...{ minutes, setMinutes, workoutDays, setWorkoutDays }} />
      </details>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="submit" className="button button-primary">
          Make my plan
        </button>
      </div>
    </form>
  )
}

export function SettingsDialog({ af, today, onSave, onRestore, onClose }) {
  const [v, setV] = useState({ start: af.start, test: af.test, ship: af.ship, target: af.target, group: af.group, workoutDays: af.workoutDays })
  const set = (k) => (x) => setV({ ...v, [k]: x })
  const [push, setPush] = useState(af.base.pushups ?? '')
  const [sit, setSit] = useState(af.base.situps ?? '')
  const [minutes, setMinutes] = useState(af.minutes)
  const week = onDay(progress(af), today, af).n
  const [n, setN] = useState(String(week))
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const base = { pushups: typed(push, 0, 500), situps: typed(sit, 0, 500) }
    const usual = readMinutes(minutes)
    if (!v.start) return setError('The plan needs a start date.')
    if (Object.values(base).some(Number.isNaN) || !usual) return setError('Use whole numbers for push-ups, sit-ups and minutes.')
    if (!Object.values(usual).some(Boolean)) return setError('Leave some study time on at least one day.')
    const to = Number(n)
    onSave((x) => ({ ...x, ...v, base, minutes: usual, week: to === week ? x.week : { n: to, from: today } }))
  }
  return (
    <Modal title="Plan settings" onClose={onClose} width={520}>
      <form className="task-form" onSubmit={submit} noValidate>
        <div className="field-row">
          <DateBox label="Plan starts" value={v.start} onChange={set('start')} />
          <DateBox label="I want to be ready by" value={v.target} onChange={set('target')} />
          <DateBox label="ASVAB date" value={v.test} onChange={set('test')} />
          <DateBox label="Basic Training ship date" value={v.ship} onChange={set('ship')} />
        </div>
        <span className="af-hint">Leave a date empty until you have one.</span>
        <Week minutes={minutes} setMinutes={setMinutes} workoutDays={v.workoutDays} setWorkoutDays={set('workoutDays')} />
        <Group value={v.group} onChange={set('group')} />
        <div className="field-row">
          <NumberField label="Push-ups in 1 minute at the start" value={push} onChange={setPush} />
          <NumberField label="Sit-ups in 1 minute at the start" value={sit} onChange={setSit} />
        </div>
        <label className="field">
          <span className="field-label">Workout program week</span>
          <select value={n} onChange={(e) => setN(e.target.value)}>
            {Array.from({ length: LAST_WEEK }, (_, i) => (
              <option key={i} value={i + 1}>
                Week {i + 1}
              </option>
            ))}
          </select>
          <span className="af-hint">You move up by yourself after three sessions. Change it only if a week is far too easy or too hard.</span>
        </label>
        <div className="af-restore-line">
          <button type="button" className="button button-ghost" onClick={onRestore}>
            Restore the study plan…
          </button>
          <span className="af-hint">See what was moved, skipped or changed, and put it back.</span>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <FormButtons onClose={onClose} />
      </form>
    </Modal>
  )
}

export function VacationsDialog({ af, today, onChange, onSay, onClose }) {
  const [b, setB] = useState(blank)
  const [some, setSome] = useState(false)
  const [error, setError] = useState('')
  const add = (e) => {
    e.preventDefault()
    const bad = badBreak(b)
    if (bad) return setError(bad)
    const next = newBreak(some ? b : { ...b, minutes: '', workout: false })
    onChange((x) => ({ ...x, breaks: [...x.breaks, next].sort((p, q) => (p.start < q.start ? -1 : 1)) }))
    onSay(`${next.name} is on the calendar. Everything planned for those days moved after it.`)
    setB(blank)
    setError('')
  }
  return (
    <Modal title="Vacations" onClose={onClose} width={480}>
      {af.breaks.length > 0 && (
        <ul className="af-list">
          {af.breaks.map((x) => (
            <li key={x.id} data-testid="af-break">
              <span className="af-list-name">
                {x.name}
                <small>
                  {dayText(x.start, today)} to {dayText(x.end, today)} · {x.minutes || x.workout ? [x.minutes && `up to ${minutesText(x.minutes)} of study a day`, x.workout && 'workouts'].filter(Boolean).join(', ') : 'full break'}
                </small>
              </span>
              <DeleteTwice what={x.name} onDelete={() => onChange((a) => ({ ...a, breaks: a.breaks.filter((y) => y.id !== x.id) }))} />
            </li>
          ))}
        </ul>
      )}
      <form className="task-form" onSubmit={add} noValidate>
        <label className="field">
          <span className="field-label">Name</span>
          <input type="text" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} placeholder="Vacation" maxLength={80} />
        </label>
        <div className="field-row">
          <DateBox label="First day" value={b.start} onChange={(d) => setB({ ...b, start: d, end: b.end ?? d })} />
          <DateBox label="Last day" value={b.end} onChange={(d) => setB({ ...b, end: d })} />
        </div>
        <label className="af-check">
          <input type="checkbox" checked={!some} onChange={(e) => setSome(!e.target.checked)} /> Full break: no study, no workouts
        </label>
        {some && (
          <>
            <NumberField label="Study time a day (minutes)" value={b.minutes} onChange={(m) => setB({ ...b, minutes: m })} placeholder="0" />
            <label className="af-check">
              <input type="checkbox" checked={b.workout} onChange={(e) => setB({ ...b, workout: e.target.checked })} /> I’d like to work out
            </label>
          </>
        )}
        <span className="af-hint">To make an exception for one day, tap that day on the calendar.</span>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Close
          </button>
          <button type="submit" className="button button-primary">
            Add vacation
          </button>
        </div>
      </form>
    </Modal>
  )
}
