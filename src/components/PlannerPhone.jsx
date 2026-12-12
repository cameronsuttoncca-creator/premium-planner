// Step 94: the phone layouts of the Planner pages (designs TD1, UP1 and CO1; the Planner's week
// strip, Habits, Important Dates and Notes live in their own files). Each is a short summary first,
// then a short list, with the rest one tap away in a bottom panel. The computer pages don't use this.

import { useState } from 'react'
import { formatDueLabel, formatLongDate, fromDateKey } from '../lib/dates'
import { formatDuration, formatTime } from '../lib/time'
import { daysLeft } from '../lib/upcoming'
import { getPriority } from '../lib/constants'
import { TaskItem } from './TaskItem'
import { Modal } from './Modal'
import { GroupTitle, PhoneRow, Rows } from './MoneyPhone'
import { Countdown } from './ImportantDates'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const shortDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const listOf = (items, max = 3) => items.slice(0, max).join(', ') + (items.length > max ? '…' : '')

/** A list of task rows (the same rows as the computer, so ticking and opening work the same). */
function TaskRows({ tasks, label, testId, today, itemProps, showDate = false, aside }) {
  return (
    <ul className="task-list phone-task-list" aria-label={label} data-testid={testId}>
      {tasks.map((t) => (
        <TaskItem key={t.task?.id ?? t.id} task={t.task ?? t} group={t.group} today={today} showDate={showDate} aside={aside?.(t.task ?? t)} {...itemProps} />
      ))}
    </ul>
  )
}

// ---------- TD1: Today ----------

export function PhoneToday({ groups, rows, reminders, time, today, now, onOpenDates, itemProps }) {
  const [sheet, setSheet] = useState(null) // 'dates' | 'waiting'
  const { overdue, dueToday, waiting, doneToday } = groups
  const remaining = overdue.length + dueToday.length
  const total = remaining + doneToday.length
  const pct = total ? Math.round((doneToday.length / total) * 100) : 0
  const next = dueToday.filter((t) => t.time).sort((a, b) => a.time.localeCompare(b.time))[0]
  const late = rows.filter((r) => r.group === 'overdue')
  const todays = rows.filter((r) => r.group !== 'overdue')
  const facts = [
    `${doneToday.length} done`,
    time.planned > 0 && `${formatDuration(time.planned)} planned`,
    overdue.length > 0 && `${overdue.length} late`,
  ].filter(Boolean)

  return (
    <>
      <section className="phone-summary" data-testid="today-phone-summary" aria-label="Today so far">
        <div className="phone-summary-top">
          <div>
            <span className="phone-eyebrow">{formatLongDate(now)}</span>
            <p className="phone-big">{remaining === 0 ? (total === 0 ? 'Nothing due' : 'All done') : `${remaining} left`}</p>
            <p className="phone-summary-line">{facts.join(' · ')}</p>
            {next && (
              <p className="phone-summary-line phone-next" data-testid="today-phone-next">
                Next: <b>{formatTime(next.time)}</b> {next.title}
              </p>
            )}
          </div>
        </div>
        {total > 0 && (
          <div className="phone-meter is-good" role="img" aria-label={`${pct}% of today's tasks done`}>
            <i style={{ width: `${pct}%` }} />
          </div>
        )}
      </section>

      {late.length > 0 && (
        <>
          <GroupTitle>Late · {late.length}</GroupTitle>
          <TaskRows tasks={late} label="Late" testId="today-phone-late" today={today} showDate itemProps={itemProps} />
        </>
      )}
      <GroupTitle>Today · {todays.length}</GroupTitle>
      {todays.length === 0 ? (
        <p className="phone-note">No tasks due today. Tap ＋ to add one.</p>
      ) : (
        <TaskRows tasks={todays} label="Today" testId="today-list" today={today} itemProps={itemProps} />
      )}

      {(reminders.length > 0 || waiting.length > 0) && (
        <Rows label="Also today" testId="today-phone-rows">
          {reminders.length > 0 && (
            <PhoneRow
              title="Important dates"
              sub={listOf(reminders.map((d) => d.title))}
              num={reminders.length}
              onClick={() => setSheet('dates')}
              testId="today-dates-row"
            />
          )}
          {waiting.length > 0 && (
            <PhoneRow
              title="Waiting on others"
              sub={listOf(waiting.map((t) => t.title))}
              num={waiting.length}
              onClick={() => setSheet('waiting')}
              testId="today-waiting-row"
            />
          )}
        </Rows>
      )}

      {sheet === 'dates' && (
        <Modal title="Important dates" onClose={() => setSheet(null)}>
          <Rows label="Important dates" testId="today-dates-list">
            {reminders.map((d) => (
              <PhoneRow key={d.id} title={d.title} sub={d.category || null} num={<Countdown item={d} today={today} />} />
            ))}
          </Rows>
          <button type="button" className="button button-ghost phone-sheet-link" onClick={onOpenDates}>
            Open Important Dates
          </button>
        </Modal>
      )}
      {sheet === 'waiting' && (
        <Modal title="Waiting on others" onClose={() => setSheet(null)}>
          <TaskRows tasks={waiting} label="Waiting on others" testId="today-waiting-list" today={today} showDate itemProps={itemProps} />
        </Modal>
      )}
    </>
  )
}

// ---------- UP1: Upcoming ----------

const UP_SHOWN = 3

export function PhoneUpcoming({ groups, urgent, noDate, waiting, today, itemProps }) {
  const [open, setOpen] = useState({}) // group id → showing all
  const [sheet, setSheet] = useState(null) // 'later' | 'nodate' | 'waiting'
  const first = urgent[0]
  const countdown = (t) => {
    const n = daysLeft(t, today)
    return (
      <span className="phone-countdown" data-testid="countdown">
        <b>{n}</b> {n === 1 ? 'day' : 'days'}
      </span>
    )
  }
  const near = groups.filter((g) => g.id !== 'later')
  const later = groups.find((g) => g.id === 'later')

  return (
    <>
      {first && (
        <button
          type="button"
          className="phone-summary phone-summary-button"
          onClick={() => itemProps.onEdit(first)}
          data-testid="urgent-card"
          aria-label={`Soonest ${getPriority(first.priority).label.toLowerCase()} priority: ${first.title}, in ${plural(daysLeft(first, today), 'day')}`}
        >
          <div className="phone-summary-top">
            <div>
              <span className="phone-eyebrow">Soonest {getPriority(first.priority).label.toLowerCase()} priority</span>
              <p className="phone-big phone-big-title">{first.title}</p>
              <p className="phone-summary-line">{[shortDay(first.dueDate), first.time && formatTime(first.time)].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="phone-summary-side is-count">
              <b>{daysLeft(first, today)}</b>
              <span>{daysLeft(first, today) === 1 ? 'day' : 'days'}</span>
            </div>
          </div>
        </button>
      )}

      {near.length === 0 && !later && <p className="phone-note">Tasks with a future due date will show up here.</p>}
      <div data-testid="countdown-list">
        {near.map((g) => {
          const all = open[g.id] || g.tasks.length <= UP_SHOWN + 1
          const shown = all ? g.tasks : g.tasks.slice(0, UP_SHOWN)
          return (
            <section key={g.id} data-testid={`upcoming-${g.id}`} aria-label={g.label}>
              <GroupTitle>
                {g.label} · {g.tasks.length}
              </GroupTitle>
              <TaskRows tasks={shown} label={g.label} today={today} showDate itemProps={itemProps} aside={countdown} />
              {!all && (
                <button type="button" className="phone-more" onClick={() => setOpen((o) => ({ ...o, [g.id]: true }))} data-testid="upcoming-more">
                  + {g.tasks.length - shown.length} more {g.label.toLowerCase()}
                </button>
              )}
            </section>
          )
        })}
      </div>

      {(later || noDate.length > 0 || waiting.length > 0) && (
        <Rows label="Further out" testId="upcoming-phone-rows">
          {later && (
            <PhoneRow title="Later" sub={listOf(later.tasks.map((t) => t.title))} num={later.tasks.length} onClick={() => setSheet('later')} testId="upcoming-later-row" />
          )}
          {noDate.length > 0 && (
            <PhoneRow title="No due date" sub={listOf(noDate.map((t) => t.title))} num={noDate.length} onClick={() => setSheet('nodate')} testId="upcoming-nodate" />
          )}
          {waiting.length > 0 && (
            <PhoneRow title="Waiting on others" sub={listOf(waiting.map((t) => t.title))} num={waiting.length} onClick={() => setSheet('waiting')} testId="upcoming-waiting" />
          )}
        </Rows>
      )}

      {sheet === 'later' && later && (
        <Modal title="Later" onClose={() => setSheet(null)}>
          <TaskRows tasks={later.tasks} label="Later" testId="upcoming-later" today={today} showDate itemProps={itemProps} aside={countdown} />
        </Modal>
      )}
      {sheet === 'nodate' && (
        <Modal title="No due date" onClose={() => setSheet(null)}>
          <TaskRows tasks={noDate} label="No due date" today={today} itemProps={itemProps} />
          <p className="phone-note">Open a task to give it a date.</p>
        </Modal>
      )}
      {sheet === 'waiting' && (
        <Modal title="Waiting on others" onClose={() => setSheet(null)}>
          <ul className="phone-list" aria-label="Waiting on others">
            {waiting.map((t) => (
              <li key={t.id}>
                <PhoneRow
                  title={t.title}
                  sub={t.dueDate ? formatDueLabel(t.dueDate, today) : 'No date'}
                  subTone={t.dueDate && t.dueDate < today ? 'danger' : null}
                  onClick={() => {
                    setSheet(null)
                    itemProps.onEdit(t)
                  }}
                  testId="waiting-item"
                />
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  )
}

// ---------- CO1: Completed ----------

const DAYS_SHOWN = 4

export function PhoneCompleted({ days, stats, streakDays, renderDay }) {
  const [shown, setShown] = useState(DAYS_SHOWN)
  const [openDay, setOpenDay] = useState(null)
  const day = days.find((d) => d.key === openDay)
  return (
    <>
      <section className="phone-summary" data-testid="completed-strip" aria-label="Completed at a glance">
        <dl className="phone-quad">
          <div data-testid="stat-today-done">
            <dd>{stats.today}</dd>
            <dt>today</dt>
          </div>
          <div data-testid="stat-week-done">
            <dd>{stats.week}</dd>
            <dt>7 days</dt>
          </div>
          <div data-testid="stat-streak">
            <dd>{streakDays}</dd>
            <dt>day streak</dt>
          </div>
          <div data-testid="stat-on-time">
            <dd>{stats.onTime === null ? '—' : `${stats.onTime}%`}</dd>
            <dt>on time</dt>
          </div>
        </dl>
      </section>
      {days.length === 0 ? (
        <p className="phone-note">Tasks you complete or cancel will be listed here.</p>
      ) : (
        <Rows label="Days" testId="completed-days">
          {days.slice(0, shown).map((d) => (
            <PhoneRow key={d.key} title={d.label} sub={listOf(d.tasks.map((t) => t.title))} num={d.tasks.length} onClick={() => setOpenDay(d.key)} testId="completed-day-row" />
          ))}
        </Rows>
      )}
      {days.length > shown && (
        <button type="button" className="phone-more" onClick={() => setShown((n) => n + 7)}>
          Show earlier days
        </button>
      )}
      {day && (
        <Modal title={day.label} onClose={() => setOpenDay(null)}>
          {renderDay(day)}
        </Modal>
      )}
    </>
  )
}
