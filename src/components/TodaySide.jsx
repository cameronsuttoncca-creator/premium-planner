// The Today page's side cards on a computer: Progress, and Your day (a short timeline of
// today's tasks that have a time). A phone shows the progress bar above the lists instead.

import { getPriority } from '../lib/constants'
import { formatDuration, formatTime } from '../lib/time'
import { yourDay } from '../lib/timegrid'

function SideCard({ title, children, testId }) {
  return (
    <section className="dash-card budget-side-card" aria-label={title} data-testid={testId}>
      <header className="dash-card-head">
        <h2>{title}</h2>
      </header>
      {children}
    </section>
  )
}

const STATE_LABEL = { done: 'Done', now: 'Now', missed: 'Time passed', later: null }

/** `groups`: getTodayGroups(); `time`: plannedTime() for today's tasks. */
export function TodaySide({ groups, today, now, time, onEdit }) {
  const { overdue, dueToday, doneToday } = groups
  const left = overdue.length + dueToday.length
  const total = left + doneToday.length
  const pct = total === 0 ? 0 : Math.round((doneToday.length / total) * 100)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const day = yourDay(groups, today, nowMinutes)
  const nowText = formatTime(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`)

  return (
    <aside className="budget-side" aria-label="Today at a glance">
      <SideCard title="Progress" testId="today-progress-card">
        {total === 0 ? (
          <p className="dash-empty">Nothing scheduled for today.</p>
        ) : (
          <>
            <div className="dash-hero" data-testid="stat-done">
              <span className="dash-hero-label">Done today</span>
              <span className="dash-hero-value">
                {doneToday.length} of {total}
              </span>
            </div>
            <div className="progress-track today-side-track" aria-label={`${pct}% of today's tasks done`}>
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <dl className="finance-facts">
              <div className="finance-fact" data-testid="stat-left">
                <dt>Left to do</dt>
                <dd>{left}</dd>
              </div>
              {time.planned > 0 && (
                <div className="finance-fact" data-testid="stat-planned">
                  <dt>Time planned · done</dt>
                  <dd>
                    {formatDuration(time.planned)} · {formatDuration(time.done)}
                  </dd>
                </div>
              )}
            </dl>
          </>
        )}
      </SideCard>

      <SideCard title="Your day" testId="today-your-day">
        {day.items.length === 0 ? (
          <p className="dash-empty">No tasks with a time today. Give a task a time and it shows up here.</p>
        ) : (
          <ol className="your-day">
            {day.items.map((item, i) => (
              <DayItem key={item.task.id} item={item} nowLine={i === day.nowAt ? nowText : null} onEdit={onEdit} />
            ))}
            {day.nowAt === day.items.length && <NowLine text={nowText} />}
          </ol>
        )}
      </SideCard>
    </aside>
  )
}

function NowLine({ text }) {
  return (
    <li className="your-day-now" data-testid="your-day-now">
      <span className="visually-hidden">Now, </span>
      {text}
    </li>
  )
}

function DayItem({ item, nowLine, onEdit }) {
  const { task, state } = item
  const length = item.noDuration ? 'no duration set' : formatDuration(item.end - item.start)
  const label = STATE_LABEL[state]
  return (
    <>
      {nowLine && <NowLine text={nowLine} />}
      <li className={`your-day-item is-${state}`} style={{ '--prio': getPriority(task.priority).color }} data-testid="your-day-item">
        <button type="button" onClick={() => onEdit(task)} aria-label={`${task.title}, ${formatTime(task.time)}, ${length}${label ? `, ${label.toLowerCase()}` : ''}`}>
          <span className="your-day-time">{formatTime(task.time)}</span>
          <span className="your-day-body">
            <span className="your-day-title">{task.title}</span>
            <span className="your-day-meta">
              {length}
              {label && <span className={`your-day-state is-${state}`}>{label}</span>}
            </span>
          </span>
        </button>
      </li>
    </>
  )
}
