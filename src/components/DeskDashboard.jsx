// The computer Dashboard (Step 51): one screen, laid out like the design Cameron chose.
// A header row (title, month, greeting, search, your initial), then four rows of cards.
// The whole page is drawn at its natural size and shrunk evenly to fit the window, so it
// never scrolls. The phone keeps its own Home (Dashboard.jsx).

import { useLayoutEffect, useRef, useState } from 'react'
import { addMonths, budgetMonth } from '../lib/budget'
import { billsComingUp, billsThisMonth } from '../lib/bills'
import { agendaAhead } from '../lib/dashboard'
import { adviceForDay, monthName, netWorthChange, netWorthStatement, recentMonths } from '../lib/dashMoney'
import { greetingFor, todayKey } from '../lib/dates'
import { nextTrip } from '../lib/travel'
import { useCategories } from '../hooks/useCategories'
import { SearchIcon } from './Icons'
import {
  AdviserNote,
  Agenda,
  BillsKpi,
  BillsTable,
  GoalsList,
  IncomeKpi,
  NetWorthKpi,
  Panel,
  ProfitLoss,
  SpendingKpi,
  Statement,
  WhereItWent,
} from './DashHeadline'
import { NextPayday } from './Paychecks'

const DESIGN_WIDTH = 1180 // below this the page is shrunk to keep the four columns

/** Shrink `el` evenly (CSS zoom) so it fits its parent without scrolling; then stretch its rows to fill. */
function useFitToParent(ref) {
  const fit = () => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box) return
    const W = box.clientWidth
    const H = box.clientHeight
    if (!W || !H) return
    let z = Math.min(1, W / DESIGN_WIDTH)
    el.style.height = 'auto'
    for (let i = 0; i < 3; i++) {
      el.style.zoom = String(z)
      el.style.width = `${W / z}px`
      const natural = el.getBoundingClientRect().height
      if (natural <= H + 0.5) break
      z = (z * H) / natural
    }
    el.style.height = `${H / z}px`
    el.dataset.zoom = z.toFixed(3)
  }
  useLayoutEffect(fit) // after every render: new data can change the natural height
  useLayoutEffect(() => {
    const box = ref.current?.parentElement
    if (!box || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => fit())
    ro.observe(box)
    return () => ro.disconnect()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

export function DeskDashboard({ tasks, routines, bills, dates, travel, paychecks = null, budget, name, now, onNavigate, onEdit, onOpenSearch }) {
  const today = todayKey(now)
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const categories = useCategories()
  const gridRef = useRef(null)
  useFitToParent(gridRef)

  // The month list: this month and earlier months that have transactions (up to a year back).
  const options = [thisMonth]
  for (let i = 1; i < 12; i++) {
    const key = addMonths(thisMonth, -i)
    if (budgetMonth(budget, key).hasData) options.push(key)
  }
  const shown = options.includes(month) ? month : thisMonth
  const current = shown === thisMonth
  const summary = budgetMonth(budget, shown)
  const before = budgetMonth(budget, addMonths(shown, -1))
  const months = recentMonths(budget, shown)
  const table = billsThisMonth(bills, today)
  const spentCategories = [...summary.groups.flatMap((g) => g.rows), ...summary.unbudgeted].filter((r) => r.spent > 0).length
  const agenda = agendaAhead({ tasks, routines, dates, bills, trip: travel ? nextTrip(travel.trips, today) : null }, today)
  const greeting = `${greetingFor(now)}${name ? `, ${name}` : ''} · ${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`
  const label = (key) => `${monthName(key)} ${key.slice(0, 4)}`

  const openAgendaItem = (item) => {
    if (item.kind === 'task') onEdit(item.task)
    else if (item.kind === 'routine') onNavigate('habits')
    else if (item.kind === 'bill') onNavigate('bills')
    else if (item.kind === 'date') onNavigate('dates')
    else onNavigate('travel')
  }

  return (
    <div className="desk-dash">
      <header className="desk-dash-head">
        <h1>Financial Dashboard</h1>
        <select className="desk-month" value={shown} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
          {options.map((key) => (
            <option key={key} value={key}>
              {label(key)}
            </option>
          ))}
        </select>
        <NextPayday paychecks={paychecks} today={today} onOpen={() => onNavigate('paychecks')} />
        <div className="desk-dash-right">
          <span className="desk-greeting" data-testid="dash-greeting">
            {greeting}
          </span>
          <button type="button" className="desk-icon-button" onClick={onOpenSearch} aria-label="Search tasks">
            <SearchIcon size={15} />
          </button>
          <button type="button" className="desk-avatar" onClick={() => onNavigate('settings:you')} aria-label="Settings" title="Settings">
            {(name || '?').trim().charAt(0).toUpperCase()}
          </button>
        </div>
      </header>

      <div className="desk-dash-fit">
        <div className="desk-grid" ref={gridRef} data-testid="dash-grid">
          <NetWorthKpi netWorth={budget.netWorth} change={netWorthChange(budget.netWorth)} />
          <IncomeKpi summary={summary} before={before} current={current} />
          <SpendingKpi summary={summary} />
          <BillsKpi stillToPay={table.stillToPay} dueSoon={billsComingUp(bills, today).length} />

          <Panel title="Profit & loss" link="View report" onLink={() => onNavigate('report')} linkLabel="Open Monthly Report" className="desk-span-2" testId="dash-card-pnl">
            <ProfitLoss summary={summary} months={months} current={current} />
          </Panel>
          <Panel title="Where it went" link={monthName(shown, 'short')} onLink={() => onNavigate('budget')} linkLabel="Open Budget" testId="dash-card-where">
            <WhereItWent summary={summary} />
          </Panel>
          <div className="desk-stack">
            <AdviserNote line={adviceForDay(budget.insights, today)} />
            <Panel title="Goals" link="All" onLink={() => onNavigate('finance:goals')} linkLabel="Open all goals" className="desk-grow" testId="dash-card-goals">
              <GoalsList goals={budget.goals} />
            </Panel>
          </div>

          <Panel title="Bills to pay" link="All bills" onLink={() => onNavigate('bills')} linkLabel="Open Bills" className="desk-span-2" testId="dash-card-bill-table">
            <BillsTable table={table} onOpen={() => onNavigate('bills')} />
          </Panel>
          <Panel title="Statement" link={monthName(shown)} onLink={() => onNavigate('finance:netWorth')} linkLabel="Open net worth" testId="dash-card-statement">
            <Statement statement={netWorthStatement(budget.netWorth, summary, shown, thisMonth)} categories={spentCategories} />
          </Panel>
          <Panel title="Today’s agenda" label="Today's agenda" link="Planner" onLink={() => onNavigate('planner')} linkLabel="Open Planner" testId="dash-card-agenda">
            <Agenda items={agenda} today={today} categoryLabel={(id) => categories.get(id)?.label} onOpen={openAgendaItem} />
          </Panel>
        </div>
      </div>
    </div>
  )
}
