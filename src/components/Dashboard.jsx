// The Financial Dashboard (Step 66; before that, simply "the Dashboard").
// On a computer it's the one-screen DeskDashboard. On a phone (Step 67) it's under More and
// shows the money cards: Bills & payments, Budget, Other Financials and Money insights.
// The planner and life cards moved to the new Dashboard (LifeDashboard.jsx).
// This file also keeps the 14-day completion chart, which the Completed page uses.

import { createContext, useContext, useState } from 'react'
import { formatDueLabel, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { BudgetSummary } from './Budget'
import { FinanceSummary, MoneyInsights } from './Finance'
import { formatMoney } from '../lib/money'
import { billsComingUp, totalOf } from '../lib/bills'
import { ArrowIcon, PencilIcon, RepeatIcon } from './Icons'
import { Modal } from './Modal'
import { useFolds } from '../hooks/useFolds'
import { DeskDashboard } from './DeskDashboard'
import { NextPayday } from './Paychecks'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// Phone only: choose which cards show ("Edit Financial Dashboard" at the bottom).
// The choice is remembered on this device. The computer shows its own one-screen layout.
const HIDDEN_KEY = 'premium-planner:findash-hidden'
const SECTIONS = ['Bills & payments', 'Budget', 'Other Financials', 'Money insights']
const HiddenContext = createContext(null)

function Card({ title, action, period, className = '', children, label, testId }) {
  const hidden = useContext(HiddenContext)
  if (title && hidden?.isFolded(title)) return null
  const desk = hidden && !hidden.narrow // on a computer the link sits at the bottom of the card
  const corner = desk ? period : action
  return (
    <section className={`dash-card ${className}`} aria-label={label ?? title} data-testid={testId}>
      {(title || corner) && (
        <header className="dash-card-head">
          {title && <h2>{title}</h2>}
          {corner}
        </header>
      )}
      {/* On a computer the content sits in its own box, so it can scroll when the tile has a set height. */}
      {desk ? <div className="dash-card-body">{children}</div> : children}
      {desk && action && <footer className="dash-card-foot">{action}</footer>}
    </section>
  )
}

/** Phone only: on/off switches for each card. */
function EditDialog({ hidden, onClose }) {
  return (
    <Modal title="Edit Financial Dashboard" onClose={onClose} labelledBy="edit-findash-title">
      <p className="modal-message">Choose which cards show here. Everything stays on its own page either way.</p>
      <ul className="switch-list">
        {SECTIONS.map((name) => (
          <li key={name}>
            <label className="switch-row">
              <span>{name}</span>
              <input type="checkbox" role="switch" className="switch" checked={!hidden.isFolded(name)} onChange={() => hidden.toggle(name)} />
            </label>
          </li>
        ))}
      </ul>
      <div className="modal-actions">
        <button type="button" className="button button-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  )
}

function LinkButton({ onClick, children }) {
  return (
    <button type="button" className="dash-link" onClick={onClick}>
      {children} <ArrowIcon size={14} />
    </button>
  )
}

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
  const bills = billsComingUp(billList, today)
  const hidden = useFolds(HIDDEN_KEY, [])
  const [editing, setEditing] = useState(false)

  // Step 51: the computer gets its own one-screen Dashboard; everything below is the phone's.
  if (!hidden.narrow) {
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

  return (
    <HiddenContext.Provider value={hidden}>
      <div className="view is-wide dashboard">
        <header className="view-header">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            <h1>Financial Dashboard</h1>
            <NextPayday paychecks={paychecks} today={today} onOpen={() => onNavigate('paychecks')} className="is-phone" />
          </div>
        </header>

        <Card
          title="Bills & payments"
          label="Bills and payments, next 14 days"
          action={<LinkButton onClick={() => onNavigate('bills')}>Open Bills</LinkButton>}
        >
          <p className="dash-sub" data-testid="bills-total">
            {bills.length === 0 ? 'Bills due in the next 14 days' : `${formatMoney(totalOf(bills))} due in the next 14 days`}
            {bills.some((b) => b.amount == null) && bills.some((b) => b.amount != null) && ' (some have no amount)'}
          </p>
          {bills.length === 0 ? (
            <p className="dash-empty">No bills due in the next 14 days.</p>
          ) : (
            <ul className="dash-list">
              {bills.slice(0, 6).map((b) => (
                <li key={b.id} className={`dash-row ${b.preview ? 'is-preview' : ''}`} data-testid="bill">
                  <span className={`dash-date ${!b.preview && b.date < today ? 'is-overdue' : ''}`}>{formatDueLabel(b.date, today)}</span>
                  {b.preview ? (
                    <span className="dash-title" title="A repeat coming up">
                      <RepeatIcon size={12} /> {b.bill.name}
                    </span>
                  ) : (
                    <button type="button" className="dash-title" onClick={() => onNavigate('bills')}>
                      {b.bill.name}
                    </button>
                  )}
                  {b.amount != null && <span className="dash-amount">{formatMoney(b.amount)}</span>}
                </li>
              ))}
              {bills.length > 6 && <li className="dash-more">+{bills.length - 6} more</li>}
            </ul>
          )}
        </Card>

        <Card title="Budget" action={<LinkButton onClick={() => onNavigate('budget')}>Open Budget</LinkButton>}>
          <BudgetSummary budget={budget} now={now} />
        </Card>

        <Card title="Other Financials" action={<LinkButton onClick={() => onNavigate('finance')}>Open Other Financials</LinkButton>}>
          <FinanceSummary budget={budget} />
        </Card>

        <Card title="Money insights" action={<LinkButton onClick={() => onNavigate('report')}>Open Monthly Report</LinkButton>}>
          <MoneyInsights budget={budget} />
        </Card>

        <button type="button" className="button button-ghost dash-edit-home" onClick={() => setEditing(true)}>
          <PencilIcon size={14} /> Edit Financial Dashboard
        </button>
        {editing && <EditDialog hidden={hidden} onClose={() => setEditing(false)} />}
      </div>
    </HiddenContext.Provider>
  )
}
