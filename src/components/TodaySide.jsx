// The Today page (Step 75, design TD3 "Day ribbon"): a timeline of today across the top
// (computer only), and the Progress card with a ring.

import { getPriority } from '../lib/constants'
import { formatDuration, formatTime } from '../lib/time'
import { SHOWN_DURATION, layoutDay, ribbonSpan, yourDay } from '../lib/timegrid'

const STATE_LABEL = { done: 'Done', now: 'Now', missed: 'Time passed', later: null }
const clock = (minutes) => formatTime(`${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`)
const hourText = (h) => `${((h + 11) % 12) + 1}${h % 24 < 12 ? 'a' : 'p'}`
const isHigh = (t) => t.priority === 'high' || t.priority === 'critical'

/** The Progress card: a ring with "N of M done", what's left and planned time. */
export function TodaySide({ groups, time }) {
  const { overdue, dueToday, doneToday } = groups
  const left = overdue.length + dueToday.length
  const total = left + doneToday.length
  const pct = total === 0 ? 0 : Math.round((doneToday.length / total) * 100)
  const high = [...overdue, ...dueToday].filter(isHigh).length
  const r = 32
  const c = 2 * Math.PI * r

  return (
    <section className="dash-card today-progress" aria-label="Progress" data-testid="today-progress-card">
      {total === 0 ? (
        <p className="dash-empty">Nothing scheduled for today.</p>
      ) : (
        <>
          <div className="today-progress-top">
            <svg className="today-ring" width="80" height="80" viewBox="0 0 80 80" role="img" aria-label={`${pct}% of today's tasks done`}>
              <circle cx="40" cy="40" r={r} className="today-ring-track" />
              {pct > 0 && <circle
                cx="40"
                cy="40"
                r={r}
                className="today-ring-fill"
                strokeDasharray={`${(c * pct) / 100} ${c}`}
                transform="rotate(-90 40 40)"
              />}
              <text x="40" y="45" textAnchor="middle" className="today-ring-text">
                {pct}%
              </text>
            </svg>
            <div data-testid="stat-done">
              <span className="dash-hero-value">
                {doneToday.length} of {total}
              </span>{' '}
              <span className="today-progress-done">done</span>
              <span className="today-progress-sub">
                {left} left{high > 0 && ` · ${high} ${high === 1 ? 'is' : 'are'} high priority`}
              </span>
            </div>
          </div>
          <dl className="today-progress-facts">
            <div data-testid="stat-left">
              <dt>Left to do</dt>
              <dd>{left}</dd>
            </div>
            {time.planned > 0 && (
              <div data-testid="stat-planned">
                <dt>Time planned · done</dt>
                <dd>
                  {formatDuration(time.planned)} · {formatDuration(time.done)}
                </dd>
              </div>
            )}
          </dl>
        </>
      )}
    </section>
  )
}

/** Computer only: today from 6 am to 10 pm (or wider), a block per task with a time, and a now line. */
export function DayRibbon({ groups, today, now, time, onEdit, slim = false }) {
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const day = yourDay(groups, today, nowMinutes)
  const { from, to } = ribbonSpan(day)
  const pos = (m) => ((m - from) / (to - from)) * 100
  const dayLeft = Math.max(0, to - Math.max(nowMinutes, from))

  // Names sit above their blocks; a name that would run into the one before it moves up a row.
  const lanes = []
  const items = day.items.map((item) => {
    const start = pos(item.start)
    const end = Math.max(pos(item.end), start + item.task.title.length * 0.75 + 2)
    let lane = lanes.findIndex((laneEnd) => laneEnd <= start)
    if (lane === -1) lane = lanes.length
    lanes[lane] = end
    return { ...item, lane }
  })
  const rows = slim ? 1 : Math.max(1, lanes.length)

  // The Journal look (Step 236) turns the slim one upright, a line for every two hours: `--at` and `--len` are
  // the same places as `left` and `width`, and tasks at the same time stand side by side.
  const beside = layoutDay(day.items.map((i) => ({ id: i.task.id, start: i.start, end: Math.max(i.end, i.start + SHOWN_DURATION) })))
  const upright = (item) => ({ '--at': `${pos(item.start)}%`, '--len': `${pos(item.end) - pos(item.start)}%`, '--col': beside[item.task.id].col, '--cols': beside[item.task.id].cols })

  const hours = []
  // Hour labels every 2 hours, leaving room for the "now" label.
  for (let h = from / 60; h <= to / 60; h += 2) if (slim || Math.abs(h * 60 - nowMinutes) > 50) hours.push(h)

  return (
    <section className={slim ? 'bl-card today-ribbon is-slim' : 'dash-card today-ribbon'} aria-label="Today's timeline" data-testid="today-ribbon">
      <div className="today-ribbon-head">
        {slim ? <h2 className="nw-card-title">Your day</h2> : <h2>Today&apos;s timeline</h2>}
        <span className="today-ribbon-stats" data-testid="ribbon-stats">
          {[time.planned > 0 && `${formatDuration(time.planned)} planned`, time.planned > 0 && `${formatDuration(time.done)} done`, `${formatDuration(dayLeft)} of day left`]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {items.length === 0 && !slim && <p className="dash-empty">No tasks with a time today. Give a task a time and it shows up here.</p>}
      <div className="today-ribbon-area" style={{ '--rows': rows, '--hours': (to - from) / 60 }}>
        <div className="today-ribbon-track">
          {nowMinutes > from && <div className="today-ribbon-past" style={{ width: `${Math.min(100, pos(nowMinutes))}%` }} />}
        </div>
        {items.map((item) => {
          const { task, state } = item
          const length = item.noDuration ? 'no duration set' : formatDuration(item.end - item.start)
          const label = STATE_LABEL[state]
          return (
            <button
              key={task.id}
              type="button"
              className={`today-ribbon-block is-${state}`}
              style={{ left: `${pos(item.start)}%`, width: `${Math.max(0.8, pos(item.end) - pos(item.start))}%`, '--prio': getPriority(task.priority).color, '--lane': item.lane, ...upright(item) }}
              onClick={() => onEdit(task)}
              aria-label={`${task.title}, ${formatTime(task.time)}, ${length}${label ? `, ${label.toLowerCase()}` : ''}`}
              data-testid="ribbon-block"
            >
              <span className="today-ribbon-label">{task.title}</span>
            </button>
          )
        })}
        {nowMinutes >= from && nowMinutes <= to && (
          <div className="today-ribbon-now" style={{ left: `${pos(nowMinutes)}%`, '--at': `${pos(nowMinutes)}%` }} data-testid="ribbon-now">
            <span>now · {clock(nowMinutes)}</span>
          </div>
        )}
      </div>
      <div className="today-ribbon-hours" aria-hidden="true">
        {hours.map((h) => (
          <span key={h} style={{ left: `${pos(h * 60)}%`, '--at': `${pos(h * 60)}%` }}>
            {hourText(h)}
          </span>
        ))}
      </div>
    </section>
  )
}
