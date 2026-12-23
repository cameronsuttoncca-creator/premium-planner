// The computer Today page (Meridian, P-Today-A): one checklist page. A headline that says how
// many things are left and when the next one is, then one card: what is late, today's tasks
// (timed first), and lines for today's habits and routines. Waiting on others is a folded group under the
// card, next to the dates that are reminding now. The hour timeline lives in Calendar.

import { useState } from 'react'
import { greetingFor } from '../lib/dates'
import { formatDuration, formatTime } from '../lib/time'
import { habitsSummary } from '../lib/habits'
import { dayProgress, routinesForDay } from '../lib/routines'
import { dateStatus } from '../lib/importantDates'
import { TaskItem, TaskSection } from './TaskItem'
import { Countdown } from './ImportantDates'
import { ChevronIcon, PlusIcon } from './Icons'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function TodayDesk({ groups, rows, reminders, time, today, now, name, toolbar, habits, routines = [], onAdd, onOpenDates, onOpenHabits, itemProps }) {
  const { overdue, dueToday, waiting, doneToday } = groups
  const [showDone, setShowDone] = useState(true)
  const [showWaiting, setShowWaiting] = useState(false)
  const remaining = overdue.length + dueToday.length
  const total = remaining + doneToday.length
  const timed = [...overdue, ...dueToday, ...doneToday].filter((t) => t.time).length
  const lateDates = reminders.filter((d) => dateStatus(d, today).key === 'overdue')
  const habitFigures = habits?.length ? habitsSummary(habits, today) : null
  const routinesToday = routinesForDay(routines, today)
    .flatMap((g) => g.routines)
    .map((r) => ({ id: r.id, name: r.name, ...dayProgress(r, today) }))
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
              {habitFigures ? 'Tick them off in Habits' : 'Add a habit'}
            </button>
          </h2>
          {routinesToday.length > 0 && (
            <ul className="pa-routines">
              {routinesToday.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={onOpenHabits} data-testid="today-routine" title="Open its steps in Habits">
                    <span className="pa-routine-name">{r.name}</span>
                    <span className="pa-routine-bar" aria-hidden="true">
                      <i style={{ width: `${r.total ? (r.done / r.total) * 100 : 0}%` }} />
                    </span>
                    <span className="pa-routine-count">
                      {r.done} of {plural(r.total, 'step')}
                    </span>
                  </button>
                </li>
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
