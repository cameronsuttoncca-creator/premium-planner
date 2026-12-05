// The "Habits & Routines" page, its two pop-up forms, and the small summary card
// used on the Dashboard.
//
// Habits: track an amount against a target (e.g. "Run 3 times per week").
// Routines: a checklist of steps for scheduled days. They never become overdue.

import { useState } from 'react'
import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { weekDays } from '../lib/planner'
import {
  HABIT_PERIODS,
  MAX_HABIT_NAME,
  MAX_TARGET,
  MAX_UNIT,
  dayMet,
  describeStreak,
  describeTarget,
  habitHistory,
  habitProgress,
  habitStreak,
  habitsSummary,
} from '../lib/habits'
import {
  ALL_DAYS,
  MAX_ROUTINE_NAME,
  TIMES_OF_DAY,
  WEEKDAYS,
  dayProgress,
  describeDays,
  isScheduled,
  nextScheduledDay,
  routineHistory,
  routinesForDay,
} from '../lib/routines'
import { useCategories } from '../hooks/useCategories'
import { ArchiveIcon, ArrowIcon, CheckIcon, CloseIcon, PencilIcon, PlusIcon, RestoreIcon, TrashIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
/** 2, 2.5, 0.25 — never long decimals. */
const num = (n) => String(Math.round(n * 100) / 100)
const periodNoun = (habit) => HABIT_PERIODS.find((p) => p.id === habit.period).noun
const thisPeriod = (habit) => (habit.period === 'day' ? 'today' : `this ${periodNoun(habit)}`)
const historyLabel = (habit, h) =>
  habit.period === 'day'
    ? fmt(h.start, { weekday: 'short', month: 'short', day: 'numeric' })
    : habit.period === 'week'
      ? `Week of ${fmt(h.start, { month: 'short', day: 'numeric' })}`
      : fmt(h.start, { month: 'long', year: 'numeric' })

// ---------------------------------------------------------------- Habit card

function HabitCard({ habit, today, isFirst, isLast, actions, onEdit, onDelete }) {
  const categories = useCategories()
  const [day, setDay] = useState(today)
  const [amount, setAmount] = useState('')
  const selected = day > today ? today : day // if the date changes overnight
  const prog = habitProgress(habit, today)
  const streakN = habitStreak(habit, today)
  const history = habitHistory(habit, today)
  const category = habit.category ? categories.get(habit.category) : null
  const unit = habit.unit || (habit.target === 1 ? 'time' : 'times')
  const dayAmount = habit.log[selected] ?? 0
  const forDay = selected === today ? 'today' : fmt(selected, { weekday: 'short', month: 'short', day: 'numeric' })

  const addTyped = (e) => {
    e.preventDefault()
    const n = Number(amount)
    if (!amount.trim() || !Number.isFinite(n) || n === 0) return
    actions.log(habit.id, selected, n)
    setAmount('')
  }

  return (
    <li className={`habit-card ${prog.met ? 'is-met' : ''}`} data-testid="habit" aria-label={habit.name}>
      <div className="habit-head">
        <div className="habit-title">
          <h3>{habit.name}</h3>
          <p className="habit-target">
            {category && (
              <span className="habit-category">
                <span className="dot" style={{ background: category.color }} />
                {category.label}
              </span>
            )}
            {category && ' · '}
            {describeTarget(habit)}
          </p>
        </div>
        <span className="habit-tools">
          <button type="button" className="icon-button small" onClick={() => actions.move(habit.id, -1)} disabled={isFirst} aria-label={`Move "${habit.name}" up`}>
            <ArrowIcon dir="left" size={15} className="rotate-90" />
          </button>
          <button type="button" className="icon-button small" onClick={() => actions.move(habit.id, 1)} disabled={isLast} aria-label={`Move "${habit.name}" down`}>
            <ArrowIcon size={15} className="rotate-90" />
          </button>
          <button type="button" className="icon-button small" onClick={onEdit} aria-label={`Edit "${habit.name}"`}>
            <PencilIcon size={15} />
          </button>
          <button
            type="button"
            className="icon-button small"
            onClick={() => actions.archive(habit.id)}
            aria-label={`Archive "${habit.name}"`}
            title="Archive (keeps its history)"
          >
            <ArchiveIcon size={15} />
          </button>
          <button type="button" className="icon-button small danger" onClick={onDelete} aria-label={`Delete "${habit.name}"`}>
            <TrashIcon size={15} />
          </button>
        </span>
      </div>

      <div className="habit-progress">
        <div className="progress-text">
          <span data-testid="habit-progress">
            <strong>
              {num(prog.done)} / {num(prog.target)}
            </strong>{' '}
            {thisPeriod(habit)}
          </span>
          {prog.met ? (
            <span className="habit-met">
              <CheckIcon size={13} /> Target hit
            </span>
          ) : (
            <span>
              {num(prog.target - prog.done)} to go
            </span>
          )}
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-label={`${habit.name} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={prog.pct}
        >
          <div className="progress-fill" style={{ width: `${prog.pct}%` }} />
        </div>
      </div>

      <div className="habit-week" role="group" aria-label={`Choose a day to log for "${habit.name}"`}>
        {weekDays(today).map((k) => {
          const v = habit.log[k] ?? 0
          const met = habit.period === 'day' && dayMet(habit, k)
          return (
            <button
              key={k}
              type="button"
              className={`habit-day ${k === selected ? 'is-selected' : ''} ${k === today ? 'is-today' : ''} ${v > 0 ? 'has-value' : ''} ${met ? 'is-met' : ''}`}
              disabled={k > today}
              onClick={() => setDay(k)}
              aria-pressed={k === selected}
              aria-label={`${fmt(k, { weekday: 'long', month: 'long', day: 'numeric' })}: ${num(v)} ${unit}`}
              data-day={k}
            >
              <span className="habit-day-name">{fmt(k, { weekday: 'narrow' })}</span>
              <span className="habit-day-value">{met ? <CheckIcon size={12} /> : v > 0 ? num(v) : '·'}</span>
            </button>
          )
        })}
      </div>

      <form className="habit-log" onSubmit={addTyped}>
        <span className="habit-log-label">
          {forDay}: <strong>{num(dayAmount)}</strong>
        </span>
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={() => actions.log(habit.id, selected, -1)}
          disabled={dayAmount <= 0}
          aria-label={`Take 1 off "${habit.name}" for ${forDay}`}
        >
          −1
        </button>
        <button
          type="button"
          className="button button-primary button-small"
          onClick={() => actions.log(habit.id, selected, 1)}
          aria-label={`Add 1 to "${habit.name}" for ${forDay}`}
        >
          +1
        </button>
        <input
          type="number"
          inputMode="decimal"
          step="any"
          className="habit-amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount"
          aria-label={`Amount for "${habit.name}"`}
        />
        <button type="submit" className="button button-ghost button-small" disabled={!amount.trim()}>
          Add
        </button>
      </form>

      <div className="habit-foot">
        <span className="habit-streak" data-testid="habit-streak">
          Streak: <strong>{describeStreak(habit, streakN)}</strong>
        </span>
        <span className="habit-history" aria-label={`Last ${history.length} ${periodNoun(habit)}s`}>
          {history.map((h) => (
            <span
              key={h.start}
              className={`history-dot is-${h.state}`}
              title={`${historyLabel(habit, h)}: ${num(h.done)} of ${num(habit.target)}${h.state === 'before' ? ' (before this habit)' : ''}`}
              aria-label={`${historyLabel(habit, h)}: ${h.state === 'hit' ? 'hit' : h.state === 'missed' ? 'missed' : 'not tracked yet'}`}
              role="img"
            />
          ))}
        </span>
      </div>
    </li>
  )
}

function ArchivedHabit({ habit, onRestore, onDelete }) {
  return (
    <li className="archived-habit" data-testid="archived-habit">
      <span className="archived-name">{habit.name}</span>
      <span className="archived-meta">{describeTarget(habit)}</span>
      <button type="button" className="button button-ghost button-small" onClick={onRestore} aria-label={`Restore "${habit.name}"`}>
        <RestoreIcon size={14} /> Restore
      </button>
      <button type="button" className="icon-button small danger" onClick={onDelete} aria-label={`Delete "${habit.name}"`}>
        <TrashIcon size={15} />
      </button>
    </li>
  )
}

// ---------------------------------------------------------------- Routine card

function RoutineCard({ routine, today, onToggleStep, onEdit, onDelete }) {
  const prog = dayProgress(routine, today)
  const hist = routineHistory(routine, today)
  return (
    <li className={`routine-card ${prog.complete ? 'is-complete' : ''}`} data-testid="routine" aria-label={routine.name}>
      <div className="routine-head">
        <div>
          <h3>{routine.name}</h3>
          <p className="routine-meta">
            {describeDays(routine.days)}
            {hist.total > 0 && ` · done ${hist.done} of the last ${hist.total} ${hist.total === 1 ? 'day' : 'days'}`}
          </p>
        </div>
        <span className={`routine-count ${prog.complete ? 'is-complete' : ''}`} data-testid="routine-count">
          {prog.complete && <CheckIcon size={13} />} {prog.done}/{prog.total}
        </span>
        <span className="habit-tools">
          <button type="button" className="icon-button small" onClick={onEdit} aria-label={`Edit "${routine.name}"`}>
            <PencilIcon size={15} />
          </button>
          <button type="button" className="icon-button small danger" onClick={onDelete} aria-label={`Delete "${routine.name}"`}>
            <TrashIcon size={15} />
          </button>
        </span>
      </div>
      <ul className="routine-steps">
        {routine.steps.map((s) => {
          const done = (routine.checks[today] ?? []).includes(s.id)
          return (
            <li key={s.id} className={`routine-step ${done ? 'is-done' : ''}`}>
              <button
                type="button"
                className="mini-check"
                aria-pressed={done}
                aria-label={`${done ? 'Untick' : 'Tick'} "${s.title}" (${routine.name})`}
                onClick={() => onToggleStep(routine.id, today, s.id)}
              >
                <CheckIcon size={11} />
              </button>
              <span className="subtask-title">{s.title}</span>
            </li>
          )
        })}
      </ul>
    </li>
  )
}

// ---------------------------------------------------------------- Page

export function HabitsView({ habits, routines, now, actions }) {
  const today = todayKey(now)
  const [habitForm, setHabitForm] = useState(null) // null | {} new | { habit }
  const [routineForm, setRoutineForm] = useState(null)
  const [toDelete, setToDelete] = useState(null) // { kind: 'habit' | 'routine', item }
  const [showArchived, setShowArchived] = useState(false)

  const active = habits.filter((h) => !h.archived)
  const archived = habits.filter((h) => h.archived)
  const summary = habitsSummary(habits, today)
  const groups = routinesForDay(routines, today)
  const todays = groups.flatMap((g) => g.routines)
  const routinesDone = todays.filter((r) => dayProgress(r, today).complete).length
  const notToday = routines.filter((r) => !isScheduled(r, today))
  const narrow = useNarrowScreen()

  const subtitle = [
    summary.total > 0 && `${summary.onTrack} of ${summary.total} ${summary.total === 1 ? 'habit' : 'habits'} on target`,
    todays.length > 0 && `${routinesDone} of ${todays.length} ${todays.length === 1 ? 'routine' : 'routines'} done today`,
  ].filter(Boolean)

  return (
    <div className={`view habits-view ${narrow ? '' : 'is-wide'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Habits &amp; Routines</h1>
          <p className="subtitle">{subtitle.length ? `${subtitle.join(' · ')}.` : 'Track habits against a target, and tick off your routines.'}</p>
        </div>
        <div className="header-actions">
          <button type="button" className="button button-ghost" onClick={() => setRoutineForm({})}>
            <PlusIcon size={16} /> Add routine
          </button>
          <button type="button" className="button button-primary fab" onClick={() => setHabitForm({})}>
            <PlusIcon size={16} /> <span className="fab-label">Add habit</span>
          </button>
        </div>
      </header>

      <div className={narrow ? undefined : 'habits-layout'}>
        <section className="task-section habits-main" aria-labelledby="habits-title">
          <h2 className="section-title" id="habits-title">
            Habits <span className="section-count">{active.length}</span>
          </h2>
          {active.length === 0 ? (
            <p className="empty-state">No habits yet. Add one with a target, like “Run 3 times per week” or “8 glasses of water per day”.</p>
          ) : (
            <ul className="habit-grid">
              {active.map((h, i) => (
                <HabitCard
                  key={h.id}
                  habit={h}
                  today={today}
                  isFirst={i === 0}
                  isLast={i === active.length - 1}
                  actions={actions}
                  onEdit={() => setHabitForm({ habit: h })}
                  onDelete={() => setToDelete({ kind: 'habit', item: h })}
                />
              ))}
            </ul>
          )}
          {archived.length > 0 && (
            <div className="archived-block">
              <button type="button" className="text-button" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived}>
                {showArchived ? 'Hide' : 'Show'} archived habits ({archived.length})
              </button>
              {showArchived && (
                <ul className="archived-list">
                  {archived.map((h) => (
                    <ArchivedHabit
                      key={h.id}
                      habit={h}
                      onRestore={() => actions.archive(h.id)}
                      onDelete={() => setToDelete({ kind: 'habit', item: h })}
                    />
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section className="task-section habits-side" aria-labelledby="routines-title">
          <h2 className="section-title" id="routines-title">
            Routines today <span className="section-count">{todays.length}</span>
          </h2>
          {routines.length === 0 ? (
            <p className="empty-state">No routines yet. Add one as a checklist, like a morning routine. Steps reset each day.</p>
          ) : todays.length === 0 ? (
            <p className="empty-state">No routines scheduled today.</p>
          ) : (
            groups.map((g) => (
              <div key={g.id} className="routine-group" data-testid="routine-group">
                <h3 className="routine-group-title">{g.label}</h3>
                <ul className="routine-list">
                  {g.routines.map((r) => (
                    <RoutineCard
                      key={r.id}
                      routine={r}
                      today={today}
                      onToggleStep={actions.toggleStep}
                      onEdit={() => setRoutineForm({ routine: r })}
                      onDelete={() => setToDelete({ kind: 'routine', item: r })}
                    />
                  ))}
                </ul>
              </div>
            ))
          )}
          {notToday.length > 0 && (
            <div className="not-today">
              <h3 className="routine-group-title">Not scheduled today</h3>
              <ul className="archived-list">
                {notToday.map((r) => {
                  const next = nextScheduledDay(r, today)
                  return (
                    <li key={r.id} className="archived-habit" data-testid="routine-later">
                      <span className="archived-name">{r.name}</span>
                      <span className="archived-meta">
                        {describeDays(r.days)}
                        {next && ` · next ${fmt(next, { weekday: 'long' })}`}
                      </span>
                      <button type="button" className="icon-button small" onClick={() => setRoutineForm({ routine: r })} aria-label={`Edit "${r.name}"`}>
                        <PencilIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-button small danger"
                        onClick={() => setToDelete({ kind: 'routine', item: r })}
                        aria-label={`Delete "${r.name}"`}
                      >
                        <TrashIcon size={15} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </section>
      </div>

      {habitForm && (
        <HabitForm
          habit={habitForm.habit}
          onClose={() => setHabitForm(null)}
          onSave={(fields) => {
            if (habitForm.habit) actions.edit(habitForm.habit.id, fields)
            else actions.add(fields)
            setHabitForm(null)
          }}
        />
      )}
      {routineForm && (
        <RoutineForm
          routine={routineForm.routine}
          onClose={() => setRoutineForm(null)}
          onSave={(fields) => {
            if (routineForm.routine) actions.editRoutine(routineForm.routine.id, fields)
            else actions.addRoutine(fields)
            setRoutineForm(null)
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title={toDelete.kind === 'habit' ? 'Delete habit?' : 'Delete routine?'}
          message={
            toDelete.kind === 'habit'
              ? `"${toDelete.item.name}" and all of its history will be permanently deleted. (To keep the history, archive it instead.)`
              : `"${toDelete.item.name}" and its history will be permanently deleted.`
          }
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            if (toDelete.kind === 'habit') actions.remove(toDelete.item.id)
            else actions.removeRoutine(toDelete.item.id)
            setToDelete(null)
          }}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Forms

function Segmented({ name, legend, options, value, onChange }) {
  return (
    <fieldset className="field">
      <legend className="field-label">{legend}</legend>
      <div className="segmented wrap">
        {options.map((o) => (
          <label key={o.id} className={`segment ${value === o.id ? 'is-selected' : ''}`}>
            <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function HabitForm({ habit, onSave, onClose }) {
  const categories = useCategories()
  const [name, setName] = useState(habit?.name ?? '')
  const [target, setTarget] = useState(String(habit?.target ?? 1))
  const [unit, setUnit] = useState(habit?.unit ?? '')
  const [period, setPeriod] = useState(habit?.period ?? 'week')
  const [category, setCategory] = useState(habit?.category ?? '')
  const [error, setError] = useState(null) // { field, message }

  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError({ field: 'name', message: 'Please give the habit a name.' })
    const n = Number(target)
    if (!Number.isInteger(n) || n < 1 || n > MAX_TARGET) {
      return setError({ field: 'target', message: `The target must be a whole number from 1 to ${MAX_TARGET}.` })
    }
    onSave({ name, target: n, unit, period, category: category || null })
  }
  const preview = describeTarget({ target: Number(target) || 1, unit: unit.trim(), period })

  return (
    <Modal title={habit ? 'Edit habit' : 'New habit'} onClose={onClose} labelledBy="habit-form-title">
      <form onSubmit={submit} className="task-form" noValidate>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            placeholder="e.g. Run, Drink water, Read"
            aria-label="Habit name"
            maxLength={MAX_HABIT_NAME}
            autoFocus={wideScreen()}
            aria-invalid={error?.field === 'name'}
          />
          {error?.field === 'name' && <span className="field-error">{error.message}</span>}
        </label>

        <div className="field-row">
          <label className="field">
            <span className="field-label">Target</span>
            <input
              type="number"
              min={1}
              max={MAX_TARGET}
              step={1}
              value={target}
              onChange={(e) => {
                setTarget(e.target.value)
                setError(null)
              }}
              aria-label="Target"
              aria-invalid={error?.field === 'target'}
            />
          </label>
          <label className="field">
            <span className="field-label">Unit (optional)</span>
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="times"
              aria-label="Unit"
              maxLength={MAX_UNIT}
            />
          </label>
        </div>
        {error?.field === 'target' && <span className="field-error">{error.message}</span>}

        <Segmented name="period" legend="How often" options={HABIT_PERIODS} value={period} onChange={setPeriod} />
        <p className="field-hint habit-preview">Target: {preview}</p>

        <label className="field">
          <span className="field-label">Category (optional)</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Habit category">
            <option value="">No category</option>
            {categories.list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>

        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {habit ? 'Save changes' : 'Add habit'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

let stepCounter = 0
const newStepKey = () => `new-${++stepCounter}`

export function RoutineForm({ routine, onSave, onClose }) {
  const [name, setName] = useState(routine?.name ?? '')
  const [timeOfDay, setTimeOfDay] = useState(routine?.timeOfDay ?? 'morning')
  const [days, setDays] = useState(routine?.days ?? ALL_DAYS)
  // Steps keep their ids, so today's ticks survive edits. New ones get a temporary key.
  const [steps, setSteps] = useState(() => (routine?.steps ?? []).map((s) => ({ ...s, key: s.id })))
  const [draft, setDraft] = useState('')
  const [error, setError] = useState(null)

  const addStep = () => {
    if (!draft.trim()) return
    setSteps((list) => [...list, { key: newStepKey(), title: draft.trim() }])
    setDraft('')
    setError(null)
  }
  const toggleDay = (d) => setDays((list) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d].sort()))

  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError({ field: 'name', message: 'Please give the routine a name.' })
    const finalSteps = [...steps, ...(draft.trim() ? [{ title: draft.trim() }] : [])]
      .filter((s) => s.title.trim())
      .map(({ id, title }) => ({ id, title }))
    if (finalSteps.length === 0) return setError({ field: 'steps', message: 'Add at least one step.' })
    if (days.length === 0) return setError({ field: 'days', message: 'Choose at least one day.' })
    onSave({ name, timeOfDay, days, steps: finalSteps })
  }

  return (
    <Modal title={routine ? 'Edit routine' : 'New routine'} onClose={onClose} labelledBy="routine-form-title">
      <form onSubmit={submit} className="task-form" noValidate>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            placeholder="e.g. Morning routine"
            aria-label="Routine name"
            maxLength={MAX_ROUTINE_NAME}
            autoFocus={wideScreen()}
            aria-invalid={error?.field === 'name'}
          />
          {error?.field === 'name' && <span className="field-error">{error.message}</span>}
        </label>

        <Segmented name="timeOfDay" legend="Time of day" options={TIMES_OF_DAY} value={timeOfDay} onChange={setTimeOfDay} />

        <fieldset className="field">
          <legend className="field-label">Days</legend>
          <div className="day-toggles">
            {WEEKDAYS.map((label, d) => (
              <button
                key={label}
                type="button"
                className={`day-toggle ${days.includes(d) ? 'is-on' : ''}`}
                aria-pressed={days.includes(d)}
                onClick={() => {
                  toggleDay(d)
                  setError(null)
                }}
              >
                {label}
              </button>
            ))}
            <button type="button" className="text-button" onClick={() => setDays(ALL_DAYS)}>
              Select all
            </button>
          </div>
          <p className="field-hint">{days.length ? describeDays(days) : 'No days chosen'}</p>
          {error?.field === 'days' && <span className="field-error">{error.message}</span>}
        </fieldset>

        <fieldset className="field">
          <legend className="field-label">Steps</legend>
          <div className="subtask-editor">
            {steps.length > 0 && (
              <ul className="subtask-edit-list">
                {steps.map((s, i) => (
                  <li key={s.key} className="subtask-edit-row">
                    <span className="step-number">{i + 1}</span>
                    <input
                      type="text"
                      className="subtask-input"
                      value={s.title}
                      onChange={(e) => setSteps((list) => list.map((x) => (x.key === s.key ? { ...x, title: e.target.value } : x)))}
                      aria-label={`Step ${i + 1}`}
                      maxLength={200}
                    />
                    <button
                      type="button"
                      className="icon-button small"
                      onClick={() => setSteps((list) => list.filter((x) => x.key !== s.key))}
                      aria-label={`Remove step "${s.title}"`}
                    >
                      <CloseIcon size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="subtask-add">
              <PlusIcon size={14} />
              <input
                type="text"
                className="subtask-input"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addStep()
                  }
                }}
                placeholder="Add a step (press Enter)"
                aria-label="New step"
                maxLength={200}
              />
              {draft.trim() && (
                <button type="button" className="text-button" onClick={addStep}>
                  Add
                </button>
              )}
            </div>
          </div>
          {error?.field === 'steps' && <span className="field-error">{error.message}</span>}
        </fieldset>

        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {routine ? 'Save changes' : 'Add routine'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------- Dashboard card

/** The Dashboard's "Habits & routines" summary: each habit this period, and today's routines. */
export function HabitsSummaryCard({ habits, routines, today, onLog, onOpen }) {
  const active = habits.filter((h) => !h.archived)
  const todays = routinesForDay(routines, today).flatMap((g) => g.routines.map((r) => ({ ...r, groupLabel: g.label })))
  if (active.length === 0 && todays.length === 0) {
    return (
      <p className="dash-empty">
        {habits.length + routines.length === 0 ? 'No habits or routines yet.' : 'No active habits, and no routines scheduled today.'}{' '}
        <button type="button" className="text-button" onClick={onOpen}>
          Open Habits &amp; Routines
        </button>
      </p>
    )
  }
  return (
    <div className="dash-habits">
      {active.length > 0 && (
        <ul className="dash-list">
          {active.map((h) => {
            const p = habitProgress(h, today)
            return (
              <li key={h.id} className="dash-habit" data-testid="dash-habit">
                <span className="dash-habit-name">{h.name}</span>
                <span className={`dash-habit-meta ${p.met ? 'is-met' : ''}`}>
                  {p.met && <CheckIcon size={12} />} {num(p.done)}/{num(p.target)} {thisPeriod(h)}
                </span>
                <button
                  type="button"
                  className="button button-ghost button-small dash-plus"
                  onClick={() => onLog(h.id, today, 1)}
                  aria-label={`Add 1 to "${h.name}" for today`}
                >
                  +1
                </button>
                <div className="progress-track small" aria-hidden="true">
                  <div className="progress-fill" style={{ width: `${p.pct}%` }} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {todays.length > 0 && (
        <div className="dash-routines">
          <p className="dash-sub">Routines today</p>
          <ul className="dash-list">
            {todays.map((r) => {
              const p = dayProgress(r, today)
              return (
                <li key={r.id} className="dash-row" data-testid="dash-routine">
                  <span className="dash-date">{r.groupLabel}</span>
                  <button type="button" className="dash-title" onClick={onOpen}>
                    {r.name}
                  </button>
                  <span className={`routine-count ${p.complete ? 'is-complete' : ''}`}>
                    {p.complete && <CheckIcon size={12} />} {p.done}/{p.total}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
