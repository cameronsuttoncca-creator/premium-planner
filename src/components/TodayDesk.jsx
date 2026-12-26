// The computer Today page (Step 169, design TD1 "One list + day strip"): a headline that says
// how many things are left, four figures, one list (late first, then by time) and, on the
// right, a slim timeline of the day, habits and routines to tick, the important dates and
// anything waiting on others.

import { greetingFor } from '../lib/dates'
import { formatDuration } from '../lib/time'
import { habitsSummary } from '../lib/habits'
import { dateStatus } from '../lib/importantDates'
import { TaskItem, TaskSection } from './TaskItem'
import { Countdown } from './ImportantDates'
import { DayRibbon } from './TodaySide'
import { TodayHabits } from './TodayHabits'
import { PlusIcon } from './Icons'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function TodayDesk({ groups, rows, reminders, time, today, now, name, subtitle, toolbar, habits, routines, onAdd, onOpenDates, onOpenHabits, onLogHabit, onToggleStep, itemProps }) {
  const { overdue, dueToday, waiting, doneToday } = groups
  const remaining = overdue.length + dueToday.length
  const total = remaining + doneToday.length
  const timed = [...overdue, ...dueToday, ...doneToday].filter((t) => t.time).length
  const lateDates = reminders.filter((d) => dateStatus(d, today).key === 'overdue')
  const habitFigures = habits?.length ? habitsSummary(habits, today) : null
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  const headline = [
    `${greetingFor(now)}${name ? `, ${name}` : ''}`,
    total > 0 && (remaining === 0 ? 'all done' : `${plural(remaining, 'thing')} today`),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <header className="page-head nw-head td-head">
        <div>
          <p className="nw-eyebrow">Planner · {weekday}</p>
          <h1 data-testid="today-headline">{headline}</h1>
          <span className="nw-updated" data-testid="today-subtitle">
            {subtitle}
          </span>
        </div>
        <div className="page-tools nw-head-right">
          {toolbar}
          <button type="button" className="button button-primary" onClick={() => onAdd(today)}>
            <PlusIcon size={16} /> Add task
          </button>
        </div>
      </header>

      <section className="nw-strip td-strip" aria-label="Today at a glance" data-testid="today-strip">
        <div data-testid="stat-left">
          <span className="nw-label">Left to do</span>
          <b>{remaining}</b>
          <small>{total === 0 ? 'nothing due today' : `of ${total} · ${doneToday.length} done`}</small>
        </div>
        <div data-testid="stat-planned">
          <span className="nw-label">Planned time</span>
          <b>{time.planned > 0 ? formatDuration(time.planned) : '—'}</b>
          <small>{time.planned > 0 ? `${formatDuration(time.done)} done · ${plural(timed, 'timed task')}` : 'no task has a time'}</small>
        </div>
        <div data-testid="stat-habits">
          <span className="nw-label">Habits on track</span>
          <b>{habitFigures ? `${habitFigures.onTrack} of ${habitFigures.total}` : '—'}</b>
          <small>
            <button type="button" className="text-button" onClick={onOpenHabits}>
              {habitFigures ? 'Habits ›' : 'No habits yet ›'}
            </button>
          </small>
        </div>
        <div data-testid="stat-dates">
          <span className="nw-label">Dates to note</span>
          <b>{reminders.length}</b>
          <small>{reminders.length ? reminders.slice(0, 2).map((d) => d.title).join(', ') + (reminders.length > 2 ? '…' : '') : 'nothing coming up'}</small>
        </div>
      </section>

      <div className="nw-grid td-grid">
        <section className="bl-card td-list" aria-labelledby="today-list-title" data-testid="today-list">
          <div className="td-list-head">
            <h2 id="today-list-title" className="nw-card-title">
              Today&apos;s list
            </h2>
            {rows.length + lateDates.length > 0 && <span className="td-list-note">late first, then by time</span>}
          </div>
          {lateDates.length > 0 && (
            <ul className="td-late-dates">
              {lateDates.map((d) => (
                <li key={d.id} className="td-late-date" data-testid="today-late-date">
                  <span className="td-late-tag">late</span>
                  <b>{d.title}</b>
                  <span className="td-late-text">Important date · {dateStatus(d, today).label}</span>
                  <button type="button" className="text-button" onClick={onOpenDates}>
                    Done or move ›
                  </button>
                </li>
              ))}
            </ul>
          )}
          {rows.length === 0 ? (
            <p className="section-empty">No tasks due today. Add one to get started.</p>
          ) : (
            <ul className="task-list">
              {rows.map(({ task, group }) => (
                <TaskItem key={task.id} task={task} group={group} today={today} showDate={group === 'overdue'} {...itemProps} />
              ))}
            </ul>
          )}
          <button type="button" className="text-button td-add" onClick={() => onAdd(today)}>
            ＋ Add a task for today
          </button>
        </section>

        <div className="nw-side td-side">
          <DayRibbon groups={groups} today={today} now={now} time={time} onEdit={itemProps.onEdit} slim />
          <TodayHabits habits={habits} routines={routines} today={today} onLogHabit={onLogHabit} onToggleStep={onToggleStep} onOpenHabits={onOpenHabits} />
          <section className="bl-card td-dates" aria-label="Important dates coming up" data-testid="date-strip">
            <div className="td-list-head">
              <h2 className="nw-card-title">Dates</h2>
              <button type="button" className="text-button" onClick={onOpenDates}>
                Dates ›
              </button>
            </div>
            {reminders.length === 0 ? (
              <p className="section-empty">Nothing coming up.</p>
            ) : (
              <ul className="td-date-rows">
                {reminders.map((d) => (
                  <li key={d.id}>
                    <button type="button" className="td-date-row" onClick={onOpenDates} data-testid="date-chip">
                      <span className="date-chip-title">{d.title}</span>
                      <Countdown item={d} today={today} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {waiting.length > 0 && (
            <div className="bl-card td-waiting">
              <TaskSection title="Waiting on others" tone="waiting" tasks={waiting} today={today} {...itemProps} />
            </div>
          )}
        </div>
      </div>
    </>
  )
}
