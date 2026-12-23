// The computer Today page (Meridian, P-Today-A): one checklist page. A headline that says how
// many things are left and when the next one is, then one card: what is late, today's tasks
// (timed first), then today's habits and routines to tick (the same buttons as on Habits). Waiting on others is a folded group under the
// card, next to the dates that are reminding now. The hour timeline lives in Calendar.

import { useState } from 'react'
import { greetingFor } from '../lib/dates'
import { formatDuration, formatTime } from '../lib/time'
import { habitProgress, habitStreak, describeStreak, habitsSummary, isOneTick, tickAmount, tickedToday } from '../lib/habits'
import { dayProgress, routinesForDay } from '../lib/routines'
import { dateStatus } from '../lib/importantDates'
import { TaskItem, TaskSection } from './TaskItem'
import { Countdown } from './ImportantDates'
import { CheckIcon, ChevronIcon, PlusIcon } from './Icons'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const num = (n) => String(Math.round(n * 100) / 100)

/** One habit as a chip: press it to tick it for today (or add 1); press a ticked one to take it back. */
function HabitChip({ habit, today, onLog, onOpen }) {
  const done = tickedToday(habit, today)
  const add = tickAmount(habit, today)
  const p = habitProgress(habit, today)
  const streak = habitStreak(habit, today)
  const label = add ? `${done ? 'Take 1 off' : 'Add 1 to'} "${habit.name}" for today` : `Open "${habit.name}" in Habits`
  return (
    <li>
      <button type="button" className={`pa-habit ${done ? 'is-on' : ''}`} aria-pressed={done} aria-label={label} title={streak ? `${label} · ${describeStreak(habit, streak)} in a row` : label} onClick={() => (add ? onLog(habit.id, today, add) : onOpen())} data-testid="today-habit">
        <span className={`pa-habit-check ${isOneTick(habit) ? '' : 'is-count'}`}>{done ? <CheckIcon size={11} /> : isOneTick(habit) ? null : '+1'}</span>
        <span className="pa-habit-name">{habit.name}</span>
        {!isOneTick(habit) && (
          <span className="pa-habit-count">
            {num(p.done)}/{num(p.target)}
          </span>
        )}
      </button>
    </li>
  )
}

/** One of today's routines: tick what is left in one go, or open its steps and tick them one by one. */
function RoutineLine({ routine, today, onToggle }) {
  const [open, setOpen] = useState(false)
  const { done, total, complete } = dayProgress(routine, today)
  const ticked = new Set(routine.checks[today] ?? [])
  const left = routine.steps.filter((s) => !ticked.has(s.id))
  return (
    <li className={complete ? 'is-done' : ''} data-testid="today-routine">
      <div className="pa-routine">
        <button
          type="button"
          className={`pa-check ${complete ? 'is-on' : ''}`}
          aria-label={complete ? `"${routine.name}" is done: show its steps` : `Finish "${routine.name}"`}
          title={complete ? 'Done. Open the steps to untick one' : 'Tick every step that is left'}
          onClick={() => (complete ? setOpen(true) : left.forEach((s) => onToggle(routine.id, today, s.id)))}
        >
          {complete && <CheckIcon size={12} />}
        </button>
        <span className="pa-routine-text">
          <span className="pa-routine-name">{routine.name}</span>
          <span className="pa-routine-count" data-testid="today-routine-count">
            {done} of {plural(total, 'step')}
            {left.length > 0 ? ` · next: ${left[0].title}` : ' · all done'}
          </span>
        </span>
        <span className="pa-routine-bar" aria-hidden="true">
          <i style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </span>
        <button type="button" className="pa-link" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the steps of "${routine.name}"`} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Steps'}
        </button>
      </div>
      {open && (
        <ul className="pa-steps">
          {routine.steps.map((s) => {
            const on = ticked.has(s.id)
            return (
              <li key={s.id} className={on ? 'is-done' : ''}>
                <button type="button" aria-pressed={on} aria-label={`${on ? 'Untick' : 'Tick'} "${s.title}" (${routine.name})`} onClick={() => onToggle(routine.id, today, s.id)}>
                  <span className={`pa-check ${on ? 'is-on' : ''}`}>{on && <CheckIcon size={12} />}</span>
                  <span>{s.title}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}

export function TodayDesk({ groups, rows, reminders, time, today, now, name, toolbar, habits, routines = [], onAdd, onOpenDates, onOpenHabits, onLogHabit, onToggleStep, itemProps }) {
  const { overdue, dueToday, waiting, doneToday } = groups
  const [showDone, setShowDone] = useState(true)
  const [showWaiting, setShowWaiting] = useState(false)
  const remaining = overdue.length + dueToday.length
  const total = remaining + doneToday.length
  const timed = [...overdue, ...dueToday, ...doneToday].filter((t) => t.time).length
  const lateDates = reminders.filter((d) => dateStatus(d, today).key === 'overdue')
  const activeHabits = (habits ?? []).filter((h) => !h.archived)
  const habitFigures = activeHabits.length ? habitsSummary(habits, today) : null
  const routinesToday = routinesForDay(routines, today).flatMap((g) => g.routines)
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

  // "3 left today, next at 10:00 AM": the next task today whose time has not passed yet.
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const next = dueToday
    .filter((t) => t.time && t.time >= clock)
    .sort((a, b) => a.time.localeCompare(b.time))[0]
  const headline = total === 0 ? 'Nothing due today' : remaining === 0 ? 'All done for today' : `${remaining} left today${next ? `, next at ${formatTime(next.time)}` : ''}`
  const sentence = [
    total > 0 && `${doneToday.length} of ${total} done`,
    overdue.length + lateDates.length > 0 && `${overdue.length + lateDates.length} late`,
    waiting.length > 0 && `${waiting.length} waiting on someone else`,
  ]
    .filter(Boolean)
    .join(' · ')

  const lateRows = rows.filter((r) => r.group === 'overdue')
  const todayRows = rows.filter((r) => r.group !== 'overdue' && (showDone || r.group !== 'done'))
  const row = ({ task, group }) => <TaskItem key={task.id} task={task} group={group} today={today} showDate={group === 'overdue'} {...itemProps} />

  return (
    <>
      <header className="pa-head">
        <div className="pa-head-text">
          <p className="pa-crumb">
            {weekday} · {greetingFor(now)}
            {name ? `, ${name}` : ''}
          </p>
          <h1 data-testid="today-headline">{headline}</h1>
          {sentence && (
            <p className="pa-sentence" data-testid="today-subtitle">
              {sentence}
            </p>
          )}
        </div>
        <div className="pa-tools">
          {toolbar}
          <button type="button" className="button button-primary" onClick={() => onAdd(today)}>
            <PlusIcon size={16} /> Add task
          </button>
        </div>
      </header>

      <button type="button" className="pa-quick" onClick={() => onAdd(today)}>
        <PlusIcon size={16} /> Add a task for today
      </button>

      <section className="pa-card pa-flush pa-checklist" aria-label="Today's list" data-testid="today-list">
        {lateRows.length + lateDates.length > 0 && (
          <div className="pa-group is-late" data-testid="today-late">
            <h2 className="pa-group-head">
              <span className="pa-label is-late">Late</span>
            </h2>
            {lateDates.length > 0 && (
              <ul className="pa-late-dates">
                {lateDates.map((d) => (
                  <li key={d.id} className="pa-late-date" data-testid="today-late-date">
                    <span className="pa-late-mark" aria-hidden="true" />
                    <span className="pa-late-body">
                      <b>{d.title}</b>
                      <span className="pa-late-text">Important date · {dateStatus(d, today).label.toLowerCase()} · still open</span>
                    </span>
                    <button type="button" className="button button-small" onClick={onOpenDates}>
                      Done or move
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {lateRows.length > 0 && <ul className="task-list">{lateRows.map(row)}</ul>}
          </div>
        )}

        <div className="pa-group" data-testid="today-due">
          <h2 className="pa-group-head">
            <span className="pa-label">Today</span>
            {time.planned > 0 && (
              <span className="pa-group-note" data-testid="stat-planned">
                <b>{formatDuration(time.planned)}</b> planned
                <small>
                  {formatDuration(time.done)} done · {plural(timed, 'timed task')}
                </small>
              </span>
            )}
          </h2>
          {todayRows.length === 0 ? (
            <p className="pa-empty">
              {total === 0 ? 'No tasks due today. Add one to get started.' : remaining === 0 && !showDone ? 'Everything for today is done. Nice work.' : 'Nothing else is due today.'}
            </p>
          ) : (
            <ul className="task-list">{todayRows.map(row)}</ul>
          )}
        </div>

        <div className="pa-group pa-habits" data-testid="stat-habits">
          <h2 className="pa-group-head">
            <span className="pa-label">{routinesToday.length ? 'Habits and routines' : 'Habits'}</span>
            <span className="pa-group-note">{habitFigures ? `${habitFigures.onTrack} of ${habitFigures.total} on track` : 'No habits yet'}</span>
            <button type="button" className="pa-link" onClick={onOpenHabits}>
              {habitFigures ? 'Open Habits' : 'Add a habit'}
            </button>
          </h2>
          {activeHabits.length > 0 && (
            <ul className="pa-habit-chips">
              {activeHabits.map((h) => (
                <HabitChip key={h.id} habit={h} today={today} onLog={onLogHabit} onOpen={onOpenHabits} />
              ))}
            </ul>
          )}
          {routinesToday.length > 0 && (
            <ul className="pa-routines">
              {routinesToday.map((r) => (
                <RoutineLine key={r.id} routine={r} today={today} onToggle={onToggleStep} />
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="pa-foot">
        {waiting.length > 0 && (
          <button type="button" className="pa-fold" aria-expanded={showWaiting} onClick={() => setShowWaiting(!showWaiting)} data-testid="today-waiting-toggle">
            <ChevronIcon size={14} />
            <b>Waiting on {waiting.length}</b>
            {!showWaiting && <span className="pa-fold-names">{waiting.map((t) => t.title).join(', ')}</span>}
          </button>
        )}
        {doneToday.length > 0 && (
          <button type="button" className="pa-link pa-foot-end" onClick={() => setShowDone(!showDone)} aria-pressed={!showDone}>
            {showDone ? `Hide ${doneToday.length} done` : `Show ${doneToday.length} done`}
          </button>
        )}
      </div>

      {showWaiting && waiting.length > 0 && (
        <div className="pa-card pa-flush pa-waiting">
          <TaskSection title="Waiting on others" tone="waiting" tasks={waiting} today={today} {...itemProps} />
        </div>
      )}

      <section className="pa-coming" aria-label="Important dates coming up" data-testid="date-strip">
        <b>Coming up</b>
        {reminders.length === 0 ? (
          <span className="pa-coming-none">No dates are reminding you</span>
        ) : (
          <ul>
            {reminders.map((d) => (
              <li key={d.id}>
                <button type="button" className="pa-coming-chip" onClick={onOpenDates} data-testid="date-chip">
                  <span className="date-chip-title">{d.title}</span>
                  <Countdown item={d} today={today} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="pa-link pa-foot-end" onClick={onOpenDates}>
          All dates
        </button>
      </section>
    </>
  )
}
