// The Upcoming page's side cards on a computer: At a glance, and Next 14 days as a small
// column chart (one bar per day; click a day to open its week in the Planner).

import { useState } from 'react'
import { fromDateKey } from '../lib/dates'
import { formatDuration } from '../lib/time'
import { nextDays, upcomingGlance } from '../lib/upcoming'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`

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

/** `groups`: getUpcomingGroups(); `tasks`: the tasks shown (after the category filter). */
export function UpcomingSide({ groups, tasks, today, onOpenDay }) {
  const glance = upcomingGlance(groups)
  return (
    <aside className="budget-side" aria-label="Upcoming at a glance">
      <SideCard title="At a glance" testId="upcoming-glance">
        <div className="dash-hero" data-testid="stat-week">
          <span className="dash-hero-label">Due in the next 7 days</span>
          <span className="dash-hero-value">{plural(glance.week, 'task')}</span>
        </div>
        <dl className="finance-facts">
          <div className="finance-fact" data-testid="stat-week-planned">
            <dt>Time planned</dt>
            <dd>{glance.weekPlanned ? formatDuration(glance.weekPlanned) : '—'}</dd>
          </div>
          <div className="finance-fact" data-testid="stat-waiting">
            <dt>Waiting on others</dt>
            <dd>{glance.waiting}</dd>
          </div>
          <div className="finance-fact" data-testid="stat-nodate">
            <dt>No due date</dt>
            <dd>{glance.noDate}</dd>
          </div>
        </dl>
      </SideCard>

      <SideCard title="Next 14 days" testId="upcoming-days-card">
        <DaysChart days={nextDays(tasks, today)} onOpenDay={onOpenDay} />
      </SideCard>
    </aside>
  )
}

const dayText = (d) =>
  `${fmt(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}: ${d.count ? plural(d.count, 'task') : 'nothing due'}${
    d.planned ? ` · ${formatDuration(d.planned)} planned` : ''
  }`

/** One column a day. Hover or focus a day to read it below the chart; click to open the Planner. */
function DaysChart({ days, onOpenDay }) {
  const [active, setActive] = useState(null)
  const max = Math.max(1, ...days.map((d) => d.count))
  const busiest = days.reduce((a, d) => (d.count > a.count ? d : a), days[0])
  const readout = active != null ? dayText(days[active]) : busiest.count ? `Busiest: ${dayText(busiest)}` : 'Nothing due in the next 14 days.'
  return (
    <figure className="chart upcoming-days" data-testid="upcoming-days">
      <div className="chart-plot" onMouseLeave={() => setActive(null)}>
        <span className="chart-max" aria-hidden="true">
          {plural(max, 'task')}
        </span>
        <div className="chart-gridline" aria-hidden="true" />
        <div className="chart-cols">
          {days.map((d, i) => (
            <button
              type="button"
              key={d.date}
              className={`chart-col ${active === i ? 'is-active' : ''} ${fromDateKey(d.date).getDay() === 1 ? 'is-monday' : ''}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onClick={() => onOpenDay(d.date)}
              aria-label={`${dayText(d)}. Open in the Planner`}
              data-testid="upcoming-day-col"
            >
              <span className={`chart-bar ${d.count === 0 ? 'is-zero' : ''}`} style={{ height: d.count === 0 ? '2px' : `${(d.count / max) * 100}%` }} />
            </button>
          ))}
        </div>
      </div>
      <div className="upcoming-days-axis" aria-hidden="true">
        {days.map((d) => (
          <span key={d.date}>{fmt(d.date, { weekday: 'narrow' })}</span>
        ))}
      </div>
      <figcaption className="upcoming-days-readout" role="status" data-testid="upcoming-days-readout">
        {readout}
      </figcaption>
    </figure>
  )
}
