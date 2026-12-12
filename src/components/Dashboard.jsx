// The Financial Dashboard (Step 66; before that, simply "the Dashboard").
// On a computer it's the one-screen DeskDashboard. On a phone (Step 93, design FD1) it's a short
// snapshot: this month's money, then a row each for Bills, Budget, Net worth and the next payday.
// The planner and life cards moved to the new Dashboard (LifeDashboard.jsx).
// This file also keeps the 14-day completion chart, which the Completed page uses.

import { useState } from 'react'
import { fromDateKey, todayKey } from '../lib/dates'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { DeskDashboard } from './DeskDashboard'
import { PhoneFinDash } from './MoneyPhone'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Small column chart: tasks completed per day. One series, so no legend; hover or focus a day for its value. */
export function CompletionChart({ days, today }) {
  const [active, setActive] = useState(null)
  const max = Math.max(1, ...days.map((d) => d.count))
  const total = days.reduce((n, d) => n + d.count, 0)
  const label = (d) => `${d.key === today ? 'Today' : fmt(d.key, { weekday: 'short', month: 'short', day: 'numeric' })}: ${plural(d.count, 'task')} done`
  return (
    <figure className="chart">
      <figcaption className="chart-title">
        Completed per day, last 14 days <span className="chart-total">{total} total</span>
      </figcaption>
      <div className="chart-plot" onMouseLeave={() => setActive(null)}>
        <span className="chart-max" aria-hidden="true">
          {max}
        </span>
        <div className="chart-gridline" aria-hidden="true" />
        <div className="chart-cols" aria-hidden="true">
          {days.map((d, i) => (
            <div
              key={d.key}
              className={`chart-col ${active === i ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
            >
              <div
                className={`chart-bar ${d.count === 0 ? 'is-zero' : ''} ${d.key === today ? 'is-today' : ''}`}
                style={{ height: d.count === 0 ? '2px' : `${(d.count / max) * 100}%` }}
              />
              {active === i && <div className="chart-tip">{label(d)}</div>}
            </div>
          ))}
        </div>
      </div>
      <div className="chart-axis" aria-hidden="true">
        <span>{fmt(days[0].key, { month: 'short', day: 'numeric' })}</span>
        <span>Today</span>
      </div>
      <table className="visually-hidden">
        <caption>Tasks completed per day, last 14 days</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.key === today ? 'Today' : fmt(d.key, { weekday: 'short', month: 'short', day: 'numeric' })}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

export function DashboardView({ bills: billList = [], dates = [], travel = null, paychecks = null, budget, tasks, routines = [], name, now, onNavigate, onOpenSearch, onEdit }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()

  // Step 51: the computer gets its own one-screen Dashboard.
  if (!narrow) {
    return (
      <DeskDashboard
        tasks={tasks}
        routines={routines}
        bills={billList}
        dates={dates}
        travel={travel}
        paychecks={paychecks}
        budget={budget}
        name={name}
        now={now}
        onNavigate={onNavigate}
        onEdit={onEdit}
        onOpenSearch={onOpenSearch}
      />
    )
  }

  // Step 93 (design FD1): the phone's snapshot. This month's money first, then one row each for
  // Bills, Budget, Net worth and the next payday, and two lines from your spreadsheet's insights.
  return (
    <div className="view dashboard findash-phone">
      <header className="view-header">
        <div>
          <h1>Financial Dashboard</h1>
        </div>
      </header>
      <PhoneFinDash budget={budget} bills={billList} paychecks={paychecks} today={today} onNavigate={onNavigate} />
    </div>
  )
}
