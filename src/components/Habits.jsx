// The "Habits & Routines" page, its two pop-up forms, and the small summary card used on the Dashboard.
// On a computer (Meridian) it has three views behind one switch: Today (a tile per habit to tick,
// and today's routines as steps), Week (the week grid since Step 73: a row per habit, a square per
// day; tap a square to log that day; routines beside it) and History (a square a week per habit).
// Phones keep their two tabs, Habits and Routines.
//
// Habits: track an amount against a target (e.g. "Run 3 times per week").
// Routines: a checklist of steps for scheduled days. They never become overdue.

import { useState } from 'react'
import { HABIT_LINKS, linkLabel } from '../lib/habitLinks'
import { addDays, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { startOfWeek } from '../lib/planner'
import { habitHeat, routineKept } from '../lib/habitHistory'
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
  routinesForDay,
} from '../lib/routines'
import { useCategories } from '../hooks/useCategories'
import { ArchiveIcon, ArrowIcon, CheckIcon, ChevronIcon, CloseIcon, PencilIcon, PlusIcon, RestoreIcon, TrashIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { PhoneRow } from './MoneyPhone'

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

/** A day square on the computer's week grid: a habit's day, or a routine's. */
function Square({ state, today, selected, small, label, title, day, disabled, onClick, children }) {
  return (
    <button
      type="button"
      className={`pb-sq is-${state} ${selected ? 'is-selected' : ''} ${today ? 'is-today' : ''} ${small ? 'is-small' : ''}`}
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      aria-label={label}
      title={title}
      data-day={day}
    >
      {children}
    </button>
  )
}

function HabitRow({ habit, days, monday, today, selected, onSelect, onQuickAdd }) {
  const categories = useCategories()
  const category = habit.category ? categories.get(habit.category) : null
  const soFar = weekSoFar(habit, monday, today)
  const streakN = habitStreak(habit, today)
  const isThisWeek = days.includes(today)
  return (
    <tr className={soFar.met ? 'is-met' : ''} data-testid="habit" aria-label={habit.name}>
      <th scope="row" className="pb-wk-name">
        <h3>
          <button type="button" className="pb-rowname" onClick={() => onSelect({ kind: 'habit', id: habit.id, day: today }, true)}>
            {habit.name}
          </button>
        </h3>
        <p className="pb-sub">
          {category && `${category.label} · `}
          {describeTarget(habit)}
          {habit.link && <span> · ticks itself from {linkLabel(habit.link)}</span>}
        </p>
      </th>
      {days.map((k) => {
        const sq = habitSquare(habit, k, today)
        const isSel = selected?.kind === 'habit' && selected.id === habit.id && selected.day === k
        return (
          <td key={k} className={`pb-wk-day ${k === today ? 'is-today' : ''}`}>
            <Square
              state={sq.state}
              today={k === today}
              selected={isSel}
              disabled={sq.future}
              onClick={() => onSelect({ kind: 'habit', id: habit.id, day: k })}
              label={`${habit.name}, ${longDay(k)}: ${num(sq.amount)} ${unitOf(habit)}`}
              title={sq.future ? undefined : `${num(sq.amount)} ${unitOf(habit)}`}
              day={k}
            >
              {sq.state === 'met' && (habit.period === 'day' || sq.amount === 1) ? <CheckIcon size={13} /> : sq.amount > 0 ? num(sq.amount) : ''}
            </Square>
          </td>
        )
      })}
      <td className="pb-wk-sofar">
        <div className="pb-wk-sofar-in">
          <div>
            <span data-testid="habit-progress">
              <strong>{soFar.target === null ? num(soFar.done) : `${num(soFar.done)} / ${num(soFar.target)}`}</strong> <span className="pb-sub">{soFar.label}</span>
            </span>
            {isThisWeek && soFar.met && (
              <span className="pb-hit">
                <CheckIcon size={11} /> Target hit
              </span>
            )}
          </div>
          {isThisWeek && (
            <button type="button" className="pb-btn is-small pb-plus" onClick={onQuickAdd} aria-label={`Add 1 to "${habit.name}" for today`}>
              +1
            </button>
          )}
        </div>
      </td>
      <td className="pb-wk-streak" data-testid="habit-streak">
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

/** A routine's steps for one day as a plain tick list (the computer's Week view shows today's this way). */
function StepList({ routine, day, onToggle }) {
  return (
    <ul className="pb-steps">
      {routine.steps.map((s) => {
        const done = (routine.checks[day] ?? []).includes(s.id)
        return (
          <li key={s.id} className={done ? 'is-done' : ''}>
            <button
              type="button"
              className="pb-check is-round"
              aria-pressed={done}
              aria-label={`${done ? 'Untick' : 'Tick'} "${s.title}" (${routine.name})`}
              onClick={() => onToggle(routine.id, day, s.id)}
            >
              <CheckIcon size={11} />
            </button>
            <span>{s.title}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** One routine as a card beside the week grid: today's steps to tick, and a small square per scheduled day. */
function RoutineRow({ routine, monday, today, selected, onSelect, onEdit, onToggle, panel }) {
  const week = routineWeek(routine, monday, today)
  const isThisWeek = week.days.some((d) => d.key === today)
  const onToday = isThisWeek && isScheduled(routine, today)
  const todayProg = dayProgress(routine, today)
  const next = isThisWeek && !isScheduled(routine, today) ? nextScheduledDay(routine, today) : null
  return (
    <li className="pb-card pb-routine" data-testid="routine" aria-label={routine.name}>
      <div className="pb-routine-top">
        <h3>
          <button type="button" className="pb-rowname" onClick={() => onSelect({ kind: 'routine', id: routine.id, day: lastScheduled(routine, today) }, true)}>
            {routine.name}
          </button>
        </h3>
        {onToday && (
          <span className={`pb-chip ${todayProg.complete ? 'is-pos' : todayProg.done ? 'is-acc' : ''}`} data-testid="routine-count">
            {todayProg.done} of {todayProg.total} today
          </span>
        )}
        {next && (
          <span className="pb-chip" data-testid="routine-next">
            next {fmt(next, { weekday: 'long' })}
          </span>
        )}
        <button type="button" className="pb-link pb-push" onClick={onEdit} aria-label={`Change the routine "${routine.name}"`}>
          Edit
        </button>
      </div>
      <p className="pb-sub">
        {timeLabel(routine.timeOfDay)} · {describeDays(routine.days)} · {routine.steps.length} {routine.steps.length === 1 ? 'step' : 'steps'}
      </p>
      <div className="pb-routine-week">
        {week.days.map((d) => {
          if (!d.scheduled) return null
          const isSel = selected?.kind === 'routine' && selected.id === routine.id && selected.day === d.key
          const state = d.complete ? 'met' : d.done > 0 ? 'part' : 'empty'
          return (
            <Square
              key={d.key}
              small
              state={state}
              today={d.key === today}
              selected={isSel}
              disabled={d.future}
              onClick={() => onSelect({ kind: 'routine', id: routine.id, day: d.key })}
              label={`${routine.name}, ${longDay(d.key)}: ${d.done} of ${d.total} steps`}
              title={`${longDay(d.key)}: ${d.done} of ${d.total} steps`}
              day={d.key}
            >
              {d.complete ? <CheckIcon size={12} /> : d.done > 0 ? `${d.done}/${d.total}` : fmt(d.key, { weekday: 'narrow' })}
            </Square>
          )
        })}
        {week.scheduledSoFar > 0 && (
          <span className="pb-sub" data-testid="routine-full">
            {week.fullDays} of {week.scheduledSoFar} full {week.scheduledSoFar === 1 ? 'day' : 'days'}
          </span>
        )}
      </div>
      {panel ?? (onToday ? <StepList routine={routine} day={today} onToggle={onToggle} /> : <p className="pb-routine-steps">{routine.steps.map((s) => s.title).join(', ')}</p>)}
    </li>
  )
}

// ---------------------------------------------------------------- The computer's Today view (Meridian)

/** Is this habit ticked for today? A daily habit: today's target reached. A weekly or monthly one: something logged today. */
const doneToday = (habit, today) => habitSquare(habit, today, today).state === 'met'
/** A habit you tick once a day; every other habit counts up (+1). */
const isOneTick = (habit) => habit.period === 'day' && habit.target === 1

/** One habit as a big tile: a round button to tick it (or add 1), this week's seven dots and the streak. */
function HabitTile({ habit, days, today, selected, onOpen, onLog }) {
  const done = doneToday(habit, today)
  const p = habitProgress(habit, today)
  const streakN = habitStreak(habit, today)
  const mine = (habit.manualLog ?? habit.log)[today] ?? 0
  // Ticked: the button takes 1 back off (what you added by hand); what ticked itself opens the day instead.
  const press = () => (done ? (mine > 0 ? onLog(habit.id, today, -1) : onOpen()) : onLog(habit.id, today, 1))
  const label = done ? (mine > 0 ? `Take 1 off "${habit.name}" for today` : `Open "${habit.name}" for today`) : `Add 1 to "${habit.name}" for today`
  const sub = isOneTick(habit) ? 'Every day' : `${num(p.done)} of ${num(p.target)}${habit.unit ? ` ${habit.unit}` : ''} ${thisPeriod(habit)}`
  return (
    <li className={`pb-tile ${done ? 'is-done' : ''} ${selected ? 'is-selected' : ''}`} data-testid="habit-tile" aria-label={habit.name}>
      <button type="button" className={`pb-tile-check ${done ? 'is-on' : isOneTick(habit) ? '' : 'is-count'}`} onClick={press} aria-label={label} aria-pressed={done}>
        {done ? <CheckIcon size={20} /> : isOneTick(habit) ? '' : '+1'}
      </button>
      <h3>
        <button type="button" className="pb-rowname" onClick={onOpen} aria-expanded={selected}>
          {habit.name}
        </button>
      </h3>
      <p className="pb-sub" data-testid="tile-progress">
        {sub}
        {habit.link && ' · auto'}
      </p>
      <div className="pb-tile-foot">
        <span className="pb-dots" role="img" aria-label="This week, Monday to Sunday">
          {days.map((k) => {
            const sq = habitSquare(habit, k, today)
            return <i key={k} className={`is-${sq.state} ${k === today ? 'is-today' : ''}`} />
          })}
        </span>
        <span className="pb-tile-streak">
          {streakN ? (
            <>
              <b>{streakN}</b> {periodNoun(habit)} streak
            </>
          ) : (
            'No streak yet'
          )}
        </span>
      </div>
    </li>
  )
}

/** Today's routine as a row of numbered steps: tick one, or finish them all. */
function RoutineStepper({ routine, today, onToggle, onEdit }) {
  const prog = dayProgress(routine, today)
  const ticked = new Set(routine.checks[today] ?? [])
  const left = routine.steps.filter((s) => !ticked.has(s.id))
  return (
    <section className="pb-card pb-stepper" data-testid="routine-today" aria-label={routine.name}>
      <div className="pb-card-head is-plain">
        <h2>{routine.name}</h2>
        <span className="pb-sub" data-testid="routine-today-count">
          {prog.done} of {prog.total} steps{left.length > 0 ? ` · next: ${left[0].title}` : ' · all done'}
        </span>
        <span className="pb-push pb-stepper-tools">
          <button type="button" className="pb-link" onClick={onEdit} aria-label={`Change the routine "${routine.name}"`}>
            Edit
          </button>
          {left.length > 0 && (
            <button type="button" className="pb-btn is-small" onClick={() => left.forEach((s) => onToggle(routine.id, today, s.id))}>
              Finish all
            </button>
          )}
        </span>
      </div>
      <span className="pb-meter is-accent" role="img" aria-label={`${prog.done} of ${prog.total} steps done`}>
        <i style={{ width: `${prog.total ? (prog.done / prog.total) * 100 : 0}%` }} />
      </span>
      <ol className="pb-stepper-steps">
        {routine.steps.map((s, i) => {
          const done = ticked.has(s.id)
          return (
            <li key={s.id} className={done ? 'is-done' : s === left[0] ? 'is-next' : ''}>
              <button
                type="button"
                className="pb-stepper-dot"
                aria-pressed={done}
                aria-label={`${done ? 'Untick' : 'Tick'} "${s.title}" (${routine.name})`}
                onClick={() => onToggle(routine.id, today, s.id)}
              >
                {done ? <CheckIcon size={13} /> : i + 1}
              </button>
              <span>{s.title}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

// ---------------------------------------------------------------- The computer's History view (Meridian)

const HISTORY_RANGES = [
  { weeks: 12, label: '12 weeks', title: 'Last 12 weeks' },
  { weeks: 26, label: '6 months', title: 'Last 6 months' },
  { weeks: 52, label: 'Year', title: 'Last year' },
]

/** One habit's history: a square a week, how much was kept, and the streaks. Opens to every day. */
function HistoryRow({ habit, today, weeks, open, onToggle, onEdit, onArchive, onDelete }) {
  const heat = habitHeat(habit, today, weeks)
  const unit = unitOf({ ...habit, target: heat.total })
  return (
    <li className={`pb-hist ${open ? 'is-open' : ''}`} data-testid="history-row" aria-label={habit.name}>
      <button type="button" className="pb-hist-row" onClick={onToggle} aria-expanded={open}>
        <span className="pb-hist-name">
          <b>{habit.name}</b>
          <small>{describeTarget(habit)}</small>
        </span>
        <span className="pb-heat" role="img" aria-label={`${habit.name}: the last ${weeks} weeks, oldest first`}>
          {heat.weeks.map((w) => (
            <i key={w.start} className={`is-l${w.level} ${w.counted ? '' : 'is-before'}`} title={`Week of ${fmt(w.start, { month: 'short', day: 'numeric' })}: ${Math.round(w.ratio * 100)}%`} />
          ))}
        </span>
        <span className="pb-hist-kept" data-testid="history-kept">
          {heat.kept === null ? '—' : `${heat.kept}%`}
        </span>
        <span className="pb-hist-streak" data-testid="history-streak">
          <b>{heat.current ? describeStreak(habit, heat.current) : '—'}</b> now · {heat.best ? describeStreak(habit, heat.best) : '—'} best
        </span>
        <ChevronIcon size={16} className="pb-hist-chev" />
      </button>
      {open && (
        <div className="pb-hist-more">
          <div className="pb-hist-days">
            <span className="pb-label">Every day, Monday at the top</span>
            <div className="pb-daygrid" role="img" aria-label={`${habit.name}: every day of the last ${weeks} weeks`}>
              {heat.weeks.flatMap((w) =>
                w.days.map((d) => (
                  <i
                    key={d.key}
                    className={d.future ? 'is-future' : d.before ? 'is-before' : `is-${d.state}`}
                    title={d.future ? undefined : `${fmt(d.key, { weekday: 'short', month: 'short', day: 'numeric' })}: ${num(d.amount)} ${unitOf(habit)}`}
                  />
                )),
              )}
            </div>
          </div>
          <div className="pb-hist-facts">
            <dl className="pb-pair">
              <div>
                <dt className="pb-label">Logged</dt>
                <dd>
                  <b>{num(heat.total)}</b> {unit}
                </dd>
              </div>
              <div>
                <dt className="pb-label">Weeks on target</dt>
                <dd>
                  <b>
                    {heat.onTarget} of {heat.counted}
                  </b>
                </dd>
              </div>
            </dl>
            <p className="pb-sub">
              {habit.period === 'day'
                ? 'A week is on target when every day of it hit the daily target.'
                : habit.period === 'month'
                  ? 'A week takes the colour of its month: how close that month came to the target.'
                  : 'A week is on target when it reached the weekly target.'}
              {habit.link && ` Ticks itself from ${linkLabel(habit.link)}.`}
            </p>
            <div className="pb-hist-tools">
              <button type="button" className="pb-btn is-small" onClick={onEdit}>
                Edit habit
              </button>
              <button type="button" className="pb-link" onClick={onArchive} title="Archive (keeps its history)">
                Archive
              </button>
              <button type="button" className="pb-link is-danger" onClick={onDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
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
      <section className={`card sheet-panel ${bare ? 'is-bare' : ''}`} data-testid="sheet-panel" aria-label={`${habit.name}, ${longDay(day)}`}>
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
    <section className={`card sheet-panel ${bare ? 'is-bare' : ''}`} data-testid="sheet-panel" aria-label={`${routine.name}, ${longDay(day)}`}>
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
        {routine.steps.map((s) => {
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

export function HabitsView({ habits, routines, now, actions, startAdding = false }) {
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
  const [tab, setTab] = useState('today') // the computer's switch: 'today' | 'week' | 'history'
  const [histWeeks, setHistWeeks] = useState(12)
  const [openHist, setOpenHist] = useState(null) // the habit whose history is open to its days
  const monday = mondayPick > thisMonday ? thisMonday : mondayPick
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))

  const active = habits.filter((h) => !h.archived)
  const archived = habits.filter((h) => h.archived)
  const summary = habitsSummary(habits, today)
  const todays = routines.filter((r) => isScheduled(r, today))
  const routinesDone = todays.filter((r) => dayProgress(r, today).complete).length
  const sortedRoutines = [...routines].sort((a, b) => (TIME_ORDER[a.timeOfDay] ?? 9) - (TIME_ORDER[b.timeOfDay] ?? 9))

  const selHabit = selected?.kind === 'habit' ? active.find((h) => h.id === selected.id) : null
  const selRoutine = selected?.kind === 'routine' ? routines.find((r) => r.id === selected.id) : null
  const showPanel = selected && (selHabit || selRoutine) && selected.day <= today
  // Tapping the same square again closes the panel; tapping a name always opens it.
  const pick = (s, keepOpen = false) => setSelected((cur) => (!keepOpen && cur && cur.kind === s.kind && cur.id === s.id && cur.day === s.day ? null : s))
  const goWeek = (m) => {
    setMonday(m)
    setSelected(null)
  }
  const goTab = (t) => {
    setTab(t)
    setSelected(null)
  }

  const subtitle = [
    summary.total > 0 && `${summary.onTrack} of ${summary.total} ${summary.total === 1 ? 'habit' : 'habits'} on target`,
    todays.length > 0 && `${routinesDone} of ${todays.length} ${todays.length === 1 ? 'routine' : 'routines'} done today`,
  ].filter(Boolean)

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

  const forms = (
    <>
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
          onDelete={
            !narrow && routineForm.routine
              ? () => {
                  setToDelete({ kind: 'routine', item: routineForm.routine })
                  setRoutineForm(null)
                }
              : undefined
          }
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
            if (selected && selected.id === toDelete.item.id) setSelected(null)
            setToDelete(null)
          }}
        />
      )}
    </>
  )

  if (narrow)
    return (
      <div className="view habits-view habits-sheet-view ">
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
        {forms}
      </div>
    )

  // ---------------------------------------------------------------- Computer (Meridian)
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(thisMonday, i))
  const tickedToday = active.filter((h) => doneToday(h, today)).length
  const todayRoutines = sortedRoutines.filter((r) => isScheduled(r, today))
  const otherRoutines = sortedRoutines.filter((r) => !isScheduled(r, today))
  const range = HISTORY_RANGES.find((r) => r.weeks === histWeeks)
  const newRoutine = (
    <button type="button" className="pb-link" onClick={() => setRoutineForm({})}>
      + New routine
    </button>
  )
  const noHabits = <p className="pb-empty">No habits yet. Add one with a target, like “Run 3 times per week” or “8 glasses of water per day”.</p>
  const archivedBlock = showArchived && archived.length > 0 && (
    <section className="pb-card is-flush pb-archived" aria-label="Archived habits">
      <div className="pb-card-head">
        <h2>Archived habits</h2>
        <span className="pb-sub">Their history is kept</span>
      </div>
      <ul className="archived-list">
        {archived.map((h) => (
          <ArchivedHabit key={h.id} habit={h} onRestore={() => actions.archive(h.id)} onDelete={() => setToDelete({ kind: 'habit', item: h })} />
        ))}
      </ul>
    </section>
  )
  const archivedLink = archived.length > 0 && (
    <button type="button" className="pb-link" onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived}>
      {showArchived ? 'Hide archived habits' : `Archived habits (${archived.length})`}
    </button>
  )

  return (
    <div className="view habits-view is-wide pb-page">
      <header className="pb-head">
        <div className="pb-head-title">
          <p className="pb-crumb">{tab === 'today' ? formatLongDate(now) : 'Plan'}</p>
          <h1 data-testid="habits-headline">
            {tab !== 'today' || active.length === 0 ? 'Habits' : `${tickedToday} of ${active.length} ${active.length === 1 ? 'habit' : 'habits'} done today`}
          </h1>
        </div>
        <div className="pb-head-actions">
          {tab === 'week' && (
            <>
              {monday !== thisMonday && (
                <button type="button" className="pb-btn" onClick={() => goWeek(thisMonday)}>
                  This week
                </button>
              )}
              <div className="pb-stepnav" role="group" aria-label="Choose a week">
                <button type="button" onClick={() => goWeek(addDays(monday, -7))} aria-label="Previous week">
                  <ArrowIcon dir="left" size={15} />
                </button>
                <strong id="sheet-week" data-testid="sheet-week">
                  {fmt(days[0], { month: 'short', day: 'numeric' })} –{' '}
                  {fmt(days[6], days[0].slice(5, 7) === days[6].slice(5, 7) ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}
                </strong>
                <button type="button" onClick={() => goWeek(addDays(monday, 7))} disabled={monday >= thisMonday} aria-label="Next week">
                  <ArrowIcon size={15} />
                </button>
              </div>
            </>
          )}
          <div className="pb-seg" role="group" aria-label="View">
            {[
              ['today', 'Today'],
              ['week', 'Week'],
              ['history', 'History'],
            ].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => goTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="pb-btn is-primary" onClick={() => setHabitForm({})}>
            New habit
          </button>
        </div>
      </header>

      {tab === 'today' && (
        <>
          {active.length === 0 ? (
            noHabits
          ) : (
            <ul className="pb-tiles" aria-label="Habits today">
              {active.map((h) => (
                <HabitTile
                  key={h.id}
                  habit={h}
                  days={weekDays}
                  today={today}
                  selected={selHabit?.id === h.id}
                  onOpen={() => pick({ kind: 'habit', id: h.id, day: today })}
                  onLog={actions.log}
                />
              ))}
            </ul>
          )}
          {showPanel && selHabit && dayPanel}
          {todayRoutines.map((r) => (
            <RoutineStepper key={r.id} routine={r} today={today} onToggle={actions.toggleStep} onEdit={() => setRoutineForm({ routine: r })} />
          ))}
          <div className="pb-foot-note pb-today-foot">
            {routines.length === 0 ? (
              <span>No routines yet. Add one as a checklist, like a morning routine. Steps reset each day.</span>
            ) : otherRoutines.length > 0 ? (
              <span data-testid="routines-not-today">
                Not today:{' '}
                {otherRoutines.map((r, i) => {
                  const next = nextScheduledDay(r, today)
                  return (
                    <span key={r.id}>
                      {i > 0 && '; '}
                      <button type="button" className="pb-link is-ink" onClick={() => setRoutineForm({ routine: r })} aria-label={`Change the routine "${r.name}"`}>
                        {r.name}
                      </button>{' '}
                      · {r.steps.length} {r.steps.length === 1 ? 'step' : 'steps'}
                      {next && ` · ${fmt(next, { weekday: 'short', month: 'short', day: 'numeric' })}`}
                    </span>
                  )
                })}
              </span>
            ) : (
              <span>{todayRoutines.length === 1 ? 'One routine today.' : `${todayRoutines.length} routines today.`}</span>
            )}
            <span className="pb-push pb-today-links">
              {newRoutine}
              {(active.length > 0 || routines.length > 0) && (
                <button type="button" className="pb-link" onClick={() => goTab('week')}>
                  See the whole week
                </button>
              )}
            </span>
          </div>
        </>
      )}

      {tab === 'week' && (
        <>
          <div className="pb-split is-habits">
            <div className="pb-col">
              <section className="pb-card is-flush" aria-labelledby="sheet-week" data-testid="habit-sheet">
                <div className="pb-card-head">
                  <h2>{monday === thisMonday ? 'This week' : 'That week'}</h2>
                  <span className="pb-sub" data-testid="sheet-habits-on-target">
                    {monday === thisMonday && active.length > 0 && `${tickedToday} of ${active.length} done today · `}
                    {summary.onTrack} of {summary.total} on target
                  </span>
                  <span className="pb-sub pb-push">Tap a square to log that day</span>
                </div>
                {active.length === 0 ? (
                  <div className="pb-card-body">{noHabits}</div>
                ) : (
                  <div className="pb-scroll-x">
                    <table className="pb-week-table">
                      <thead>
                        <tr>
                          <th scope="col" className="pb-wk-name">
                            Habit
                          </th>
                          {days.map((k) => (
                            <th key={k} scope="col" className={`pb-wk-day ${k === today ? 'is-today' : ''}`} title={longDay(k)}>
                              <abbr title={longDay(k)}>{fmt(k, { weekday: 'narrow' })}</abbr>
                              <span>{fromDateKey(k).getDate()}</span>
                            </th>
                          ))}
                          <th scope="col" className="pb-wk-sofar">
                            So far
                          </th>
                          <th scope="col" className="pb-wk-streak">
                            Streak
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {active.map((h) => (
                          <HabitRow key={h.id} habit={h} days={days} monday={monday} today={today} selected={selected} onSelect={pick} onQuickAdd={() => actions.log(h.id, today, 1)} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="pb-card-foot">
                  <span className="pb-legend">
                    <span>
                      <i className="is-met" /> Done
                    </span>
                    <span>
                      <i className="is-part" /> Partly
                    </span>
                    <span>
                      <i className="is-today" /> Today
                    </span>
                  </span>
                  <span className="pb-push">{archivedLink}</span>
                </div>
              </section>
              {showPanel && selHabit && dayPanel}
              {archivedBlock}
            </div>
            <aside className="pb-side" aria-label="Routines">
              {routines.length === 0 ? (
                <p className="pb-empty">No routines yet. Add one as a checklist, like a morning routine. Steps reset each day.</p>
              ) : (
                <ul className="pb-routines">
                  {sortedRoutines.map((r) => (
                    <RoutineRow
                      key={r.id}
                      routine={r}
                      monday={monday}
                      today={today}
                      selected={selected}
                      onSelect={pick}
                      onToggle={actions.toggleStep}
                      onEdit={() => setRoutineForm({ routine: r })}
                      panel={showPanel && selRoutine?.id === r.id ? dayPanel : null}
                    />
                  ))}
                </ul>
              )}
              <p className="pb-side-link">{newRoutine}</p>
            </aside>
          </div>
        </>
      )}

      {tab === 'history' && (
        <>
          {active.length === 0 ? (
            noHabits
          ) : (
            <section className="pb-card is-flush" aria-label="Habit history" data-testid="habit-history">
              <div className="pb-card-head">
                <h2>{range.title}</h2>
                <span className="pb-sub">One square a week; darker means closer to your target</span>
                <div className="pb-seg pb-push" role="group" aria-label="How far back">
                  {HISTORY_RANGES.map((r) => (
                    <button key={r.weeks} type="button" aria-pressed={histWeeks === r.weeks} onClick={() => setHistWeeks(r.weeks)}>
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pb-hist-cols" aria-hidden="true">
                <span>Habit</span>
                <span>
                  {fmt(addDays(thisMonday, -7 * (histWeeks - 1)), { month: 'short', day: 'numeric' })} – {fmt(addDays(thisMonday, 6), { month: 'short', day: 'numeric' })}
                </span>
                <span>Kept</span>
                <span>Streak</span>
                <span />
              </div>
              <ul className="pb-hist-list">
                {active.map((h) => (
                  <HistoryRow
                    key={h.id}
                    habit={h}
                    today={today}
                    weeks={histWeeks}
                    open={openHist === h.id}
                    onToggle={() => setOpenHist((cur) => (cur === h.id ? null : h.id))}
                    onEdit={() => setHabitForm({ habit: h })}
                    onArchive={() => actions.archive(h.id)}
                    onDelete={() => setToDelete({ kind: 'habit', item: h })}
                  />
                ))}
              </ul>
            </section>
          )}
          {routines.length > 0 && (
            <div className="pb-kept" aria-label="Routines kept">
              {sortedRoutines.map((r) => {
                const k = routineKept(r, today, histWeeks)
                return (
                  <section key={r.id} className="pb-card" data-testid="routine-kept">
                    <h2 className="pb-label">{r.name}</h2>
                    <p className="pb-kept-figure">
                      {k.total === 0 ? (
                        <span>Nothing to count yet</span>
                      ) : (
                        <>
                          <b>
                            {k.done} of {k.total}
                          </b>
                          <span>scheduled {k.total === 1 ? 'day' : 'days'} finished</span>
                        </>
                      )}
                    </p>
                    <span className="pb-meter is-accent" role="img" aria-label={`${k.done} of ${k.total} days finished`}>
                      <i style={{ width: `${k.total ? (k.done / k.total) * 100 : 0}%` }} />
                    </span>
                  </section>
                )
              })}
            </div>
          )}
          {archivedLink && <p className="pb-foot-note">{archivedLink}</p>}
          {archivedBlock}
        </>
      )}

      {forms}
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

export function RoutineForm({ routine, onSave, onClose, onDelete }) {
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
          {onDelete && (
            <button type="button" className="button button-danger-ghost push-left" onClick={onDelete}>
              Delete routine
            </button>
          )}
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
