// The Calendar (Step 219, mockup A "one switch"): one calendar with two sides. Everything shows your
// tasks, Google events, dates, trips, bills and paydays; Money shows bills, paydays and daily spending.
// The Planner's Calendar opens it on Everything, and the Calendar tab of Bills & income on Money.
// Both sides share the day you're on, so the switch keeps your month.

import { useState } from 'react'
import { todayKey } from '../lib/dates'
import { MoneyCalendar } from './FinancialCalendar'
import { PlannerView } from './Planner'

const SIDES = [
  { id: 'all', label: 'Everything' },
  { id: 'money', label: 'Money' },
]

export function CalendarView({ start = 'all', initialDate = null, money, now, ...planner }) {
  const today = todayKey(now)
  const [side, setSide] = useState(start)
  // A computer opens on Month, a phone on Week; a day from the Dashboard always opens its week.
  const [mode, setMode] = useState(() => (initialDate || window.matchMedia?.('(max-width: 760px)').matches ? 'week' : 'month'))
  const [anchor, setAnchor] = useState(initialDate ?? today)
  const [filter, setFilter] = useState('all')

  const switcher = (
    <div className="view-switch cal-switch" role="group" aria-label="Calendar shows">
      {SIDES.map((s) => (
        <button key={s.id} type="button" aria-pressed={side === s.id} onClick={() => setSide(s.id)}>
          {s.label}
        </button>
      ))}
    </div>
  )
  if (side === 'money') {
    const month = anchor.slice(0, 7)
    const go = (m) => m !== month && setAnchor(m === today.slice(0, 7) ? today : `${m}-01`)
    return <MoneyCalendar {...money} now={now} month={month} onMonth={go} switcher={switcher} />
  }
  return <PlannerView {...planner} now={now} mode={mode} onMode={setMode} anchor={anchor} onAnchor={setAnchor} filter={filter} onFilter={setFilter} switcher={switcher} />
}
