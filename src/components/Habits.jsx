// The "Habits & Routines" page (a week tracker sheet since Step 73: a row per habit and
// routine, a square per day; tap a square to log that day; on a computer also a History of 12
// weeks, see HabitHistory.jsx), its two pop-up forms, and the
// small summary card used on the Dashboard.
//
// Habits: track an amount against a target (e.g. "Run 3 times per week").
// Routines: a checklist of steps for scheduled days. They never become overdue.

import { useState } from 'react'
import { HABIT_LINKS, linkLabel } from '../lib/habitLinks'
import { addDays, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { addMonthsToKey, startOfWeek } from '../lib/planner'
import {
  HABIT_PERIODS,
  MAX_HABIT_NAME,
  MAX_TARGET,
  MAX_UNIT,
  describeStreak,
  describeTarget,
  habitProgress,
  habitStreak,
  habitSquare,
  habitsSummary,
  targetOn,
  weekSoFar,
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
  routineWeek,
  stepsOn,
  routinesForDay,
} from '../lib/routines'
import { useCategories } from '../hooks/useCategories'
import { ArchiveIcon, ArrowIcon, CheckIcon, CloseIcon, PencilIcon, PlusIcon, RestoreIcon, TrashIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { PhoneRow } from './MoneyPhone'
import { HabitHistory } from './HabitHistory'
import { useJournalLook } from '../lib/journalLook'
import { DotPage, HabitMonth } from './JournalHabits'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
/** 2, 2.5, 0.25 — never long decimals. */
const num = (n) => String(Math.round(n * 100) / 100)
const periodNoun = (habit) => HABIT_PERIODS.find((p) => p.id === habit.period).noun
const thisPeriod = (habit) => (habit.period === 'day' ? 'today' : `this ${periodNoun(habit)}`)
// ---------------------------------------------------------------- The week sheet (Step 73)

const longDay = (key) => fmt(key, { weekday: 'long', month: 'long', day: 'numeric' })
const unitOf = (habit) => habit.unit || (habit.target === 1 ? 'time' : 'times')
const TIME_ORDER = Object.fromEntries(TIMES_OF_DAY.map((t, i) => [t.id, i]))
const timeLabel = (id) => TIMES_OF_DAY.find((t) => t.id === id)?.label ?? 'Any time'

function HabitRow({ habit, days, monday, today, selected, onSelect, onQuickAdd }) {
  const categories = useCategories()
  const category = habit.category ? categories.get(habit.category) : null
  const soFar = weekSoFar(habit, monday, today)
  const streakN = habitStreak(habit, today)
  const isThisWeek = days.includes(today)
  return (
    <tr className={`sheet-row ${soFar.met ? 'is-met' : ''}`} data-testid="habit" aria-label={habit.name}>
      <th scope="row" className="sheet-name">
        <h3>
          <button type="button" className="sheet-name-btn" onClick={() => onSelect({ kind: 'habit', id: habit.id, day: today }, true)}>
            {habit.name}
          </button>
        </h3>
        <p className="sheet-meta">
          {category && (
            <span className="habit-category">
              <span className="dot" style={{ background: category.color }} />
              {category.label}
            </span>
          )}
          {category && ' · '}
          {describeTarget(habit)}
          {habit.link && <span className="habit-link-note"> · ticks itself from {linkLabel(habit.link)}</span>}
          <span className="sheet-meta-streak"> · streak {streakN ? describeStreak(habit, streakN) : '—'}</span>
        </p>
      </th>
      {days.map((k) => {
        const sq = habitSquare(habit, k, today)
        const isSel = selected?.kind === 'habit' && selected.id === habit.id && selected.day === k
        return (
          <td key={k} className={`sheet-cell ${k === today ? 'is-today' : ''}`}>
            <button
              type="button"
              className={`sheet-sq is-${sq.state} ${isSel ? 'is-selected' : ''} ${k === today ? 'is-today' : ''}`}
              disabled={sq.future}
              onClick={() => onSelect({ kind: 'habit', id: habit.id, day: k })}
              aria-pressed={isSel}
              aria-label={`${habit.name}, ${longDay(k)}: ${num(sq.amount)} ${unitOf(habit)}`}
              title={sq.future ? undefined : `${num(sq.amount)} ${unitOf(habit)}`}
              data-day={k}
            >
              {sq.state === 'met' && (habit.period === 'day' || sq.amount === 1) ? <CheckIcon size={13} /> : sq.amount > 0 ? num(sq.amount) : ''}
            </button>
          </td>
        )
      })}
      <td className="sheet-sofar">
        <div className="sheet-sofar-in">
          <div>
            <span data-testid="habit-progress">
              <strong>{soFar.target === null ? num(soFar.done) : `${num(soFar.done)} / ${num(soFar.target)}`}</strong>{' '}
              <span className="sheet-sub">{soFar.label}</span>
            </span>
            {isThisWeek && soFar.met && (
              <span className="sheet-hit">
                <CheckIcon size={11} /> Target hit
              </span>
            )}
          </div>
          {isThisWeek && (
            <button type="button" className="sheet-plus" onClick={onQuickAdd} aria-label={`Add 1 to "${habit.name}" for today`}>
              +1
            </button>
          )}
        </div>
      </td>
      <td className="sheet-streak" data-testid="habit-streak">
        {streakN ? describeStreak(habit, streakN) : '—'}
      </td>
    </tr>
  )
}

/** The latest scheduled day up to today (so a routine can always be opened). */
function lastScheduled(routine, today) {
  for (let i = 0; i < 7; i++) {
    const key = addDays(today, -i)
    if (isScheduled(routine, key)) return key
  }
  return today
}

/** One routine in the computer page's side card (Step 172, HB1): today's steps, and a small square per scheduled day. */
function RoutineRow({ routine, monday, today, selected, onSelect }) {
  const week = routineWeek(routine, monday, today)
  const isThisWeek = week.days.some((d) => d.key === today)
  const todayProg = dayProgress(routine, today)
  const next = isThisWeek && !isScheduled(routine, today) ? nextScheduledDay(routine, today) : null
  return (
    <li className="hr-routine" data-testid="routine" aria-label={routine.name}>
      <div className="hr-routine-top">
        <div className="hr-routine-main">
          <h3>
            <button
              type="button"
              className="sheet-name-btn"
              onClick={() => onSelect({ kind: 'routine', id: routine.id, day: lastScheduled(routine, today) }, true)}
            >
              {routine.name}
            </button>
          </h3>
          <p className="sheet-meta">
            {timeLabel(routine.timeOfDay)} · {describeDays(routine.days)} · {routine.steps.length} {routine.steps.length === 1 ? 'step' : 'steps'}
          </p>
        </div>
        {isThisWeek && isScheduled(routine, today) && (
          <span className={`hr-pill ${todayProg.complete ? 'is-met' : todayProg.done ? 'is-part' : ''}`} data-testid="routine-count">
            {todayProg.done}/{todayProg.total} today
          </span>
        )}
        {next && (
          <span className="hr-pill" data-testid="routine-next">
            next {fmt(next, { weekday: 'long' })}
          </span>
        )}
      </div>
      <div className="hr-routine-week">
        {week.days.map((d) => {
          if (!d.scheduled) return null
          const isSel = selected?.kind === 'routine' && selected.id === routine.id && selected.day === d.key
          const state = d.complete ? 'met' : d.done > 0 ? 'part' : 'empty'
          return (
            <button
              key={d.key}
              type="button"
              className={`sheet-sq is-${state} ${isSel ? 'is-selected' : ''} ${d.key === today ? 'is-today' : ''}`}
              disabled={d.future}
              onClick={() => onSelect({ kind: 'routine', id: routine.id, day: d.key })}
              aria-pressed={isSel}
              aria-label={`${routine.name}, ${longDay(d.key)}: ${d.done} of ${d.total} steps`}
              title={`${longDay(d.key)}: ${d.done} of ${d.total} steps`}
              data-day={d.key}
            >
              {d.complete ? <CheckIcon size={12} /> : d.done > 0 ? `${d.done}/${d.total}` : fmt(d.key, { weekday: 'narrow' })}
            </button>
          )
        })}
        {week.scheduledSoFar > 0 && (
          <span className="sheet-sub" data-testid="routine-full">
            {week.fullDays} of {week.scheduledSoFar} full {week.scheduledSoFar === 1 ? 'day' : 'days'}
          </span>
        )}
      </div>
    </li>
  )
}

/** The panel under the sheet for the square you tapped. */
function DayPanel({ selected, habit, routine, today, isFirst, isLast, actions, onClose, onEdit, onDelete, bare = false }) {
  const [amount, setAmount] = useState('')
  const day = selected.day
  const dayName = day === today ? `today (${fmt(day, { weekday: 'long' })})` : longDay(day)
  if (habit) {
    const v = habit.log[day] ?? 0
    const addTyped = (e) => {
      e.preventDefault()
      const n = Number(amount)
      if (!amount.trim() || !Number.isFinite(n) || n === 0) return
      actions.log(habit.id, day, n)
      setAmount('')
    }
    return (
      <section className={`card sheet-panel ${bare ? 'is-bare' : ''}`} data-whole data-stays data-testid="sheet-panel" aria-label={`${habit.name}, ${longDay(day)}`}>
        <header className="sheet-panel-head">
          <div>
            <p className="eyebrow">{dayName}</p>
            {!bare && <h2>{habit.name}</h2>}
          </div>
          {!bare && (
            <button type="button" className="icon-button small" onClick={onClose} aria-label="Close">
              <CloseIcon size={15} />
            </button>
          )}
        </header>
        {habit.autoLog?.[day] > 0 && (
          <p className="habit-auto-note" data-testid="habit-auto-note">
            {num(habit.autoLog[day])} {unitOf(habit)} logged by itself from {linkLabel(habit.link)}
            {(habit.manualLog?.[day] ?? 0) > 0 && `, plus ${num(habit.manualLog[day])} you added`}.
          </p>
        )}
        <form className="habit-log" onSubmit={addTyped}>
          <span className="habit-log-label" data-testid="sheet-day-amount">
            <strong>{num(v)}</strong> {unitOf(habit)}
            {habit.period === 'day' && ` of ${num(targetOn(habit, day))}`}
          </span>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => actions.log(habit.id, day, -1)}
            disabled={(habit.manualLog ?? habit.log)[day] > 0 ? false : true}
            aria-label={`Take 1 off "${habit.name}" for ${longDay(day)}`}
          >
            −1
          </button>
          <button
            type="button"
            className="button button-primary button-small"
            onClick={() => actions.log(habit.id, day, 1)}
            aria-label={`Add 1 to "${habit.name}" for ${longDay(day)}`}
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
        <div className="sheet-tools">
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => actions.move(habit.id, -1)}
            disabled={isFirst}
            aria-label={`Move "${habit.name}" up`}
          >
            <ArrowIcon dir="left" size={14} className="rotate-90" /> Up
          </button>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => actions.move(habit.id, 1)}
            disabled={isLast}
            aria-label={`Move "${habit.name}" down`}
          >
            <ArrowIcon size={14} className="rotate-90" /> Down
          </button>
          <button type="button" className="button button-ghost button-small" onClick={onEdit} aria-label={`Edit "${habit.name}"`}>
            <PencilIcon size={14} /> Edit
          </button>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => actions.archive(habit.id)}
            aria-label={`Archive "${habit.name}"`}
            title="Archive (keeps its history)"
          >
            <ArchiveIcon size={14} /> Archive
          </button>
          <button type="button" className="button button-ghost button-small danger" onClick={onDelete} aria-label={`Delete "${habit.name}"`}>
            <TrashIcon size={14} /> Delete
          </button>
        </div>
      </section>
    )
  }
  const prog = dayProgress(routine, day)
  return (
    <section className={`card sheet-panel ${bare ? 'is-bare' : ''}`} data-whole data-stays data-testid="sheet-panel" aria-label={`${routine.name}, ${longDay(day)}`}>
      <header className="sheet-panel-head">
        <div>
          <p className="eyebrow">
            {dayName}
            {bare && ` · ${prog.done}/${prog.total} done`}
          </p>
          {!bare && (
            <h2>
              {routine.name}{' '}
              <span className="section-count">
                {prog.done}/{prog.total}
              </span>
            </h2>
          )}
        </div>
        {!bare && (
          <button type="button" className="icon-button small" onClick={onClose} aria-label="Close">
            <CloseIcon size={15} />
          </button>
        )}
      </header>
      <ul className="routine-steps sheet-steps">
        {stepsOn(routine, day).map((s) => {
          const done = (routine.checks[day] ?? []).includes(s.id)
          return (
            <li key={s.id} className={`routine-step ${done ? 'is-done' : ''}`}>
              <button
                type="button"
                className="mini-check"
                aria-pressed={done}
                aria-label={`${done ? 'Untick' : 'Tick'} "${s.title}" (${routine.name})`}
                onClick={() => actions.toggleStep(routine.id, day, s.id)}
              >
                <CheckIcon size={11} />
              </button>
              <span className="subtask-title">{s.title}</span>
            </li>
          )
        })}
      </ul>
      <div className="sheet-tools">
        <button type="button" className="button button-ghost button-small" onClick={onEdit} aria-label={`Edit "${routine.name}"`}>
          <PencilIcon size={14} /> Edit
        </button>
        <button type="button" className="button button-ghost button-small danger" onClick={onDelete} aria-label={`Delete "${routine.name}"`}>
          <TrashIcon size={14} /> Delete
        </button>
      </div>
    </section>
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

// ---------------------------------------------------------------- Page

/** Phones (Step 94, HB1): one habit as a two-line row with this week's 7 squares and a +1. */
function PhoneHabit({ habit, days, monday, today, onSelect, onQuickAdd }) {
  const soFar = weekSoFar(habit, monday, today)
  const streakN = habitStreak(habit, today)
  return (
    <li className={`hb-row ${soFar.met ? 'is-met' : ''}`} data-testid="habit" aria-label={habit.name}>
      <div className="hb-main">
        <h3 className="hb-title">
          <button type="button" className="hb-name" onClick={() => onSelect({ kind: 'habit', id: habit.id, day: today }, true)}>
            {habit.name}
          </button>
        </h3>
        <span className="hb-sub">
          {describeTarget(habit)} · streak {streakN ? describeStreak(habit, streakN) : '—'}
          {habit.link && <span className="habit-link-note"> · from {linkLabel(habit.link)}</span>}
        </span>
        <span className="hb-squares">
          {days.map((k) => {
            const sq = habitSquare(habit, k, today)
            return (
              <button
                key={k}
                type="button"
                className={`hb-sq is-${sq.state} ${k === today ? 'is-today' : ''}`}
                disabled={sq.future}
                onClick={() => onSelect({ kind: 'habit', id: habit.id, day: k }, true)}
                aria-label={`${habit.name}, ${longDay(k)}: ${num(sq.amount)} ${unitOf(habit)}`}
                data-day={k}
              />
            )
          })}
        </span>
      </div>
      <div className="hb-end">
        <span data-testid="habit-progress">
          <strong>{soFar.target === null ? num(soFar.done) : `${num(soFar.done)} / ${num(soFar.target)}`}</strong> <span className="sheet-sub">{soFar.label}</span>
        </span>
        <button type="button" className={`hb-plus ${soFar.met ? 'is-met' : ''}`} onClick={onQuickAdd} aria-label={`Add 1 to "${habit.name}" for today`}>
          {soFar.met ? <CheckIcon size={13} /> : '+1'}
        </button>
      </div>
    </li>
  )
}

export function HabitsView({ habits, routines, health, books, now, actions, onNavigate, startAdding = false }) {
  const today = todayKey(now)
  const thisMonday = startOfWeek(today)
  // startAdding: true opens a new habit, 'routine' a new routine (from + New).
  const [habitForm, setHabitForm] = useState(startAdding === true ? {} : null) // null | {} new | { habit }
  const [routineForm, setRoutineForm] = useState(startAdding === 'routine' ? {} : null)
  const [toDelete, setToDelete] = useState(null) // { kind: 'habit' | 'routine', item }
  const [showArchived, setShowArchived] = useState(false)
  const [mondayPick, setMonday] = useState(thisMonday)
  const [selected, setSelected] = useState(null) // { kind, id, day }
  const narrow = useNarrowScreen()
  const [phoneTab, setPhoneTab] = useState('habits')
  const { shown: journal } = useJournalLook()
  const [viewPick, setView] = useState(null) // computer: 'week' | 'history', and in the Journal look 'month' (Step 241)
  const view = !journal && viewPick === 'month' ? 'week' : (viewPick ?? (journal ? 'month' : 'week'))
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const monday = mondayPick > thisMonday ? thisMonday : mondayPick
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))

  const active = habits.filter((h) => !h.archived)
  const archived = habits.filter((h) => h.archived)
  const summary = habitsSummary(habits, today)
  const todays = routines.filter((r) => isScheduled(r, today))
  const stepsDone = todays.reduce((n, r) => n + dayProgress(r, today).done, 0)
  const stepsAll = todays.reduce((n, r) => n + r.steps.length, 0)
  const routinesDone = todays.filter((r) => dayProgress(r, today).complete).length
  const sortedRoutines = [...routines].sort((a, b) => (TIME_ORDER[a.timeOfDay] ?? 9) - (TIME_ORDER[b.timeOfDay] ?? 9))

  const selHabit = selected?.kind === 'habit' ? active.find((h) => h.id === selected.id) : null
  const selRoutine = selected?.kind === 'routine' ? routines.find((r) => r.id === selected.id) : null
  const showPanel = selected && (selHabit || selRoutine) && selected.day <= today
  // Tapping the same square again closes the panel; tapping a name always opens it.
  const pick = (s, keepOpen = false) => setSelected((cur) => (!keepOpen && cur && cur.kind === s.kind && cur.id === s.id && cur.day === s.day ? null : s))
  const goMonth = (by) => {
    setMonth(addMonthsToKey(`${month}-01`, by).slice(0, 7))
    setSelected(null)
  }
  const goWeek = (m) => {
    setMonday(m)
    setSelected(null)
  }

  const subtitle = [
    summary.total > 0 && `${summary.onTrack} of ${summary.total} ${summary.total === 1 ? 'habit' : 'habits'} on target`,
    todays.length > 0 && `${routinesDone} of ${todays.length} ${todays.length === 1 ? 'routine' : 'routines'} done today`,
  ].filter(Boolean)

  // The longest streak running now, whatever its period (compared in days).
  const PERIOD_DAYS = { day: 1, week: 7, month: 30 }
  const longest = active
    .map((habit) => ({ habit, n: habitStreak(habit, today) }))
    .filter((x) => x.n > 0)
    .sort((x, y) => y.n * PERIOD_DAYS[y.habit.period] - x.n * PERIOD_DAYS[x.habit.period])[0]

  const dayPanel = showPanel && (
    <DayPanel
      key={`${selected.kind}-${selected.id}-${selected.day}`}
      selected={selected}
      habit={selHabit}
      routine={selRoutine}
      today={today}
      isFirst={selHabit ? active[0].id === selHabit.id : false}
      isLast={selHabit ? active[active.length - 1].id === selHabit.id : false}
      actions={actions}
      onClose={() => setSelected(null)}
      onEdit={() => (selHabit ? setHabitForm({ habit: selHabit }) : setRoutineForm({ routine: selRoutine }))}
      onDelete={() => setToDelete(selHabit ? { kind: 'habit', item: selHabit } : { kind: 'routine', item: selRoutine })}
    />
  )

  const weekNav = (
    <>
      {view === 'week' && (
        <div className="fc-monthnav" role="group" aria-label="Choose a week">
          <button type="button" className="icon-button small" onClick={() => goWeek(addDays(monday, -7))} aria-label="Previous week">
            <ArrowIcon dir="left" size={15} />
          </button>
          <strong id="sheet-week" data-testid="sheet-week">
            {fmt(days[0], { month: 'short', day: 'numeric' })} –{' '}
            {fmt(days[6], days[0].slice(5, 7) === days[6].slice(5, 7) ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}
          </strong>
          <button type="button" className="icon-button small" onClick={() => goWeek(addDays(monday, 7))} disabled={monday >= thisMonday} aria-label="Next week">
            <ArrowIcon size={15} />
          </button>
        </div>
      )}
      {view === 'week' && monday !== thisMonday && (
        <button type="button" className="button button-ghost" onClick={() => goWeek(thisMonday)}>
          This week
        </button>
      )}
    </>
  )
  const addButtons = (
    <>
      <button type="button" className="button button-ghost" onClick={() => setRoutineForm({})}>
        <PlusIcon size={16} /> Add routine
      </button>
      <button type="button" className="button button-primary" onClick={() => setHabitForm({})}>
        <PlusIcon size={16} /> Add habit
      </button>
    </>
  )
  // The week and the history: the same in every look.
  const glance = (
    <section data-whole className="nw-strip" aria-label="Habits at a glance">
      <div data-testid="sheet-habits-on-target">
        <span className="nw-label">Habits on target</span>
        <b>
          {summary.onTrack}/{summary.total}
        </b>
        <small>this day, week or month</small>
      </div>
      <div data-testid="sheet-routines-done">
        <span className="nw-label">Routines done</span>
        <b>
          {routinesDone}/{todays.length}
        </b>
        <small>{todays.length ? 'today' : 'none scheduled today'}</small>
      </div>
      <div data-testid="sheet-longest">
        <span className="nw-label">Longest streak</span>
        <b>{longest ? describeStreak(longest.habit, longest.n) : '—'}</b>
        <small>{longest ? longest.habit.name : 'none running yet'}</small>
      </div>
      <div data-testid="sheet-steps-today">
        <span className="nw-label">Routine steps</span>
        <b>
          {stepsDone}/{stepsAll}
        </b>
        <small>today</small>
      </div>
    </section>
  )
  const sheets = view === 'history' ? (
    <HabitHistory habits={active} routines={sortedRoutines} today={today} />
  ) : (
    <div className="nw-grid">
      <div className="nw-main" data-papers>
        <section data-stays data-of="habits" className="bl-card hr-week" aria-labelledby="sheet-week" data-testid="habit-sheet">
          <h2 className="nw-card-title">
            {monday === thisMonday ? 'This week' : 'That week'} <small className="hr-hint">Tap a square to log that day</small>
          </h2>
          <div className="sheet-wrap">
            <table className="sheet-table">
              <thead>
                <tr className="sheet-days">
                  <th scope="col" className="sheet-name">
                    Habit
                  </th>
                  {days.map((k) => (
                    <th key={k} scope="col" className={`sheet-cell ${k === today ? 'is-today' : ''}`}>
                      {fmt(k, { weekday: 'short' })}
                      <span>{fromDateKey(k).getDate()}</span>
                    </th>
                  ))}
                  <th scope="col" className="sheet-sofar">
                    So far
                  </th>
                  <th scope="col" className="sheet-streak">
                    Streak
                  </th>
                </tr>
              </thead>
              <tbody>
                {active.length === 0 ? (
                  <tr className="sheet-empty">
                    <td colSpan={10}>No habits yet. Add one with a target, like “Run 3 times per week” or “8 glasses of water per day”.</td>
                  </tr>
                ) : (
                  active.map((h) => (
                    <HabitRow
                      key={h.id}
                      habit={h}
                      days={days}
                      monday={monday}
                      today={today}
                      selected={selected}
                      onSelect={pick}
                      onQuickAdd={() => actions.log(h.id, today, 1)}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
        {showPanel && selHabit && !journal && dayPanel}
      </div>
      <aside className="nw-side" data-papers aria-label="Routines">
        {/* In the book a habit's day opens on the right page, over the routines, so the week stays as it is. */}
        {showPanel && selHabit && journal && dayPanel}
        <section data-stays={showPanel && journal ? undefined : ''} data-of="routines" className="bl-card hr-routines" aria-label="Routines">
          <h2 className="nw-card-title">Routines</h2>
          {routines.length === 0 ? (
            <p className="section-empty">No routines yet. Add one as a checklist, like a morning routine. Steps reset each day.</p>
          ) : (
            <>
              <ul className="hr-routine-list">
                {sortedRoutines.map((r) => (
                  <RoutineRow key={r.id} routine={r} monday={monday} today={today} selected={selected} onSelect={pick} />
                ))}
              </ul>
              {!(showPanel && selRoutine) && <p className="hr-hint">Open a routine, or tap a day, to tick its steps.</p>}
            </>
          )}
        </section>
        {showPanel && selRoutine && dayPanel}
      </aside>
    </div>
  )
  return (
    <div className={`view habits-view habits-sheet-view ${narrow ? '' : 'is-wide'}`}>
      {narrow ? (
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
            <button
              type="button"
              className="button button-primary fab"
              onClick={() => (narrow && phoneTab === 'routines' ? setRoutineForm({}) : setHabitForm({}))}
              aria-label={narrow && phoneTab === 'routines' ? 'Add routine' : undefined}
            >
              <PlusIcon size={16} /> <span className="fab-label">Add habit</span>
            </button>
          </div>
        </header>
      ) : (
        !journal && (
        <header className="page-head nw-head">
          <div>
            <p className="nw-eyebrow">Planner · Habits &amp; Routines</p>
            <h1 data-testid="habits-headline">
              {summary.total === 0 ? 'Habits & routines' : `${summary.onTrack} of ${summary.total} ${summary.total === 1 ? 'habit' : 'habits'} on target`}
            </h1>
            <span className="nw-updated">
              {todays.length > 0
                ? `${routinesDone} of ${todays.length} ${todays.length === 1 ? 'routine' : 'routines'} done today`
                : 'Track habits against a target, and tick off your routines'}
            </span>
          </div>
          <div className="page-tools nw-head-right">
            <div className="view-switch" role="group" aria-label="Habits view">
              {[
                ['week', 'Week'],
                ['history', 'History'],
              ].map(([id, label]) => (
                <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
                  {label}
                </button>
              ))}
            </div>
            {weekNav}
            {addButtons}
          </div>
        </header>
        )
      )}

      {narrow && (
        <PhoneHabits
          tab={phoneTab}
          onTab={setPhoneTab}
          active={active}
          routines={sortedRoutines}
          days={days}
          monday={monday}
          today={today}
          summary={summary}
          onSelect={pick}
          actions={actions}
          onAddRoutine={() => setRoutineForm({})}
          renderPanel={(sel) => (
            <DayPanel
              key={`${sel.kind}-${sel.id}-${sel.day}`}
              selected={sel}
              routine={routines.find((r) => r.id === sel.id)}
              today={today}
              actions={actions}
              bare
              onEdit={() => setRoutineForm({ routine: routines.find((r) => r.id === sel.id) })}
              onDelete={() => setToDelete({ kind: 'routine', item: routines.find((r) => r.id === sel.id) })}
            />
          )}
        />
      )}

      {!narrow && !journal && (
        <>
          {glance}
          {sheets}
        </>
      )}
      {journal && (
        <DotPage>
          <header className="jh-head" data-whole>
            <h1 data-testid="habits-headline">{view === 'month' ? `${fmt(`${month}-01`, { month: 'long' })} habits` : view === 'week' ? (monday === thisMonday ? 'This week' : 'That week') : 'A year of habits'}</h1>
            {view === 'week' && weekNav}
            {view === 'month' && month.slice(0, 4) !== thisMonth.slice(0, 4) && <span className="jh-year">{month.slice(0, 4)}</span>}
            {view === 'month' && (
              <div className="fc-monthnav" role="group" aria-label="Choose a month">
                <button type="button" className="icon-button small" onClick={() => goMonth(-1)} aria-label="Previous month">
                  <ArrowIcon dir="left" size={18} />
                </button>
                <button type="button" className="icon-button small" onClick={() => goMonth(1)} disabled={month >= thisMonth} aria-label="Next month">
                  <ArrowIcon size={18} />
                </button>
              </div>
            )}
            <div className="jh-tools" data-whole>
              <div className="view-switch" role="group" aria-label="Habits view">
                {[
                  ['month', 'Month'],
                  ['week', 'Week'],
                  ['history', 'History'],
                ].map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={view === id} onClick={() => (setView(id), setSelected(null))}>
                    {label}
                  </button>
                ))}
              </div>
              {addButtons}
            </div>
          </header>
          {view === 'month' ? (
            <HabitMonth
              habits={active}
              routines={sortedRoutines}
              month={month}
              target={month === thisMonth ? `${summary.onTrack} of ${summary.total} on target` : ''}
              today={today}
              selected={selected}
              onSelect={pick}
              onToggleStep={actions.toggleStep}
              panel={dayPanel}
              health={health}
              books={books}
              onNavigate={onNavigate}
            />
          ) : (
            <>
              {view === 'week' && glance}
              {sheets}
            </>
          )}
        </DotPage>
      )}

      {narrow && showPanel && (
        <Modal title={selHabit ? selHabit.name : selRoutine.name} onClose={() => setSelected(null)}>
          <DayPanel
            key={`${selected.kind}-${selected.id}-${selected.day}`}
            selected={selected}
            habit={selHabit}
            routine={selRoutine}
            today={today}
            isFirst={selHabit ? active[0].id === selHabit.id : false}
            isLast={selHabit ? active[active.length - 1].id === selHabit.id : false}
            actions={actions}
            bare
            onClose={() => setSelected(null)}
            onEdit={() => (selHabit ? setHabitForm({ habit: selHabit }) : setRoutineForm({ routine: selRoutine }))}
            onDelete={() => setToDelete(selHabit ? { kind: 'habit', item: selHabit } : { kind: 'routine', item: selRoutine })}
          />
        </Modal>
      )}

      {archived.length > 0 && (
        <div className="archived-block">
          <button type="button" className="text-button" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived}>
            {showArchived ? 'Hide' : 'Show'} archived habits ({archived.length})
          </button>
          {showArchived && (
            <ul className="archived-list">
              {archived.map((h) => (
                <ArchivedHabit key={h.id} habit={h} onRestore={() => actions.archive(h.id)} onDelete={() => setToDelete({ kind: 'habit', item: h })} />
              ))}
            </ul>
          )}
        </div>
      )}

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
              ? `"${toDelete.item.name}" and all of its history will be deleted. You can get it back from Settings → Trash for 30 days. (To keep it for longer, archive it instead.)`
              : `"${toDelete.item.name}" and its history will be deleted. You can get it back from Settings → Trash for 30 days.`
          }
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            if (toDelete.kind === 'habit') actions.remove(toDelete.item.id)
            else actions.removeRoutine(toDelete.item.id)
            if (selected && selected.id === toDelete.item.id) setSelected(null)
            setToDelete(null)
          }}
        />
      )}
    </div>
  )
}

/** Phones (Step 94, HB1 + HB2): Habits and Routines as two tabs. */
function PhoneHabits({ tab, onTab, active, routines, days, monday, today, summary, onSelect, actions, renderPanel, onAddRoutine }) {
  const best = active
    .map((h) => ({ h, n: habitStreak(h, today) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)[0]
  const dueNow = routines.find((r) => isScheduled(r, today) && r.steps.length > 0 && !dayProgress(r, today).complete)
  const others = routines.filter((r) => r !== dueNow)
  return (
    <div className="habits-phone">
      <div className="phone-tabs" role="tablist" aria-label="Show">
        {[
          ['habits', 'Habits', active.length],
          ['routines', 'Routines', routines.length],
        ].map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => onTab(id)}>
            {label} <span className="phone-tab-count">{n}</span>
          </button>
        ))}
      </div>
      {tab === 'habits' ? (
        <>
          {active.length > 0 && (
            <section className="phone-summary" data-testid="habits-phone-summary" aria-label="Habits today">
              <div className="phone-summary-top">
                <div>
                  <span className="phone-eyebrow">On target</span>
                  <p className="phone-big">
                    {summary.onTrack} of {summary.total}
                  </p>
                  <p className="phone-summary-line">{summary.total === 1 ? 'habit' : 'habits'} this period</p>
                </div>
                {best && (
                  <div className="phone-summary-side">
                    <span>Best streak</span>
                    <b>{describeStreak(best.h, best.n)}</b>
                    <span>{best.h.name}</span>
                  </div>
                )}
              </div>
            </section>
          )}
          {active.length === 0 ? (
            <p className="phone-note">No habits yet. Tap ＋ to add one with a target, like “Run 3 times per week”.</p>
          ) : (
            <>
              <ul className="phone-list hb-list" aria-label="Habits" data-testid="habit-sheet">
                {active.map((h) => (
                  <PhoneHabit key={h.id} habit={h} days={days} monday={monday} today={today} onSelect={onSelect} onQuickAdd={() => actions.log(h.id, today, 1)} />
                ))}
              </ul>
              <p className="phone-note">Squares are Mon–Sun this week. Tap one to log that day.</p>
            </>
          )}
        </>
      ) : routines.length === 0 ? (
        <>
          <p className="phone-note">No routines yet. Add one as a checklist, like a morning routine. Steps reset each day.</p>
          <button type="button" className="button button-ghost hb-add-routine" onClick={onAddRoutine} data-testid="phone-add-routine">
            <PlusIcon size={16} /> Add routine
          </button>
        </>
      ) : (
        <>
          {dueNow && (
            <div className="hb-due" data-testid="routine-due">
              <h2 className="phone-group-title">{dueNow.name} · now</h2>
              {renderPanel({ kind: 'routine', id: dueNow.id, day: today })}
            </div>
          )}
          {others.length > 0 && (
            <ul className="phone-list" aria-label="Routines">
              {others.map((r) => {
                const on = isScheduled(r, today)
                const prog = dayProgress(r, today)
                const next = nextScheduledDay(r, today)
                return (
                  <li key={r.id} data-testid="routine" aria-label={r.name}>
                    <PhoneRow
                      title={r.name}
                      sub={`${describeDays(r.days)} · ${r.steps.length} ${r.steps.length === 1 ? 'step' : 'steps'}${!on && next ? ` · next ${fmt(next, { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}`}
                      num={on ? `${prog.done} / ${prog.total}` : '—'}
                      numTone={on && prog.complete ? 'success' : null}
                      onClick={() => onSelect({ kind: 'routine', id: r.id, day: lastScheduled(r, today) }, true)}
                    />
                  </li>
                )
              })}
            </ul>
          )}
          <button type="button" className="button button-ghost hb-add-routine" onClick={onAddRoutine} data-testid="phone-add-routine">
            <PlusIcon size={16} /> Add routine
          </button>
        </>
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
  const [link, setLink] = useState(habit?.link ?? '')
  const [error, setError] = useState(null) // { field, message }

  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError({ field: 'name', message: 'Please give the habit a name.' })
    const n = Number(target)
    if (!Number.isInteger(n) || n < 1 || n > MAX_TARGET) {
      return setError({ field: 'target', message: `The target must be a whole number from 1 to ${MAX_TARGET}.` })
    }
    onSave({ name, target: n, unit, period, category: category || null, link: link || null })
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

        <label className="field">
          <span className="field-label">Ticks itself from (optional)</span>
          <select value={link} onChange={(e) => setLink(e.target.value)} aria-label="Ticks itself from">
            <option value="">Nothing: I tick it myself</option>
            {HABIT_LINKS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
          {link && (
            <span className="field-hint" data-testid="habit-link-hint">
              {link === 'workout' && 'Runs, push-ups, sit-ups, planks and "Workout done" in Health count. Use "miles" as the unit to count miles.'}
              {link === 'reading' && 'Days you update a book or finish one count, from now on.'}
              {link === 'health' && 'Any day you log something in Health counts.'} Anything you tick by hand is added on top.
            </span>
          )}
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
