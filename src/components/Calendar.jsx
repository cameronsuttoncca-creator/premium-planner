// The Calendar and the Finance calendar (Step 296): two pages. The Calendar has your tasks, events, dates and trips; the
// Finance calendar has everything about money: bills, paydays, daily spending, and tasks and events about money.
// Nothing is on both. (From Step 234 to 295 they were two sides of one page.)

import { useEffect, useState } from 'react'
import { todayKey } from '../lib/dates'
import { MoneyCalendar } from './FinancialCalendar'
import { PlannerView } from './Planner'

const onPhone = () => window.matchMedia?.('(max-width: 760px)').matches

/** `request` ({ mode }) and `onShowing` are for the Journal look's tabs, which pick Month, Week and Hours from the page's own row. */
export function CalendarView({ initialDate = null, now, request = null, onShowing, ...planner }) {
  const today = todayKey(now)
  // A computer opens on Month, a phone on Week; a day from the Dashboard always opens its week.
  const [mode, setMode] = useState(() => request?.mode ?? (initialDate || onPhone() ? 'week' : 'month'))
  const [anchor, setAnchor] = useState(initialDate ?? today)
  const [filter, setFilter] = useState('all')

  const [answered, setAnswered] = useState(request)
  if (request !== answered) {
    setAnswered(request)
    if (request) setMode(request.mode)
  }
  useEffect(() => onShowing?.(mode), [onShowing, mode])

  return <PlannerView {...planner} now={now} mode={mode} onMode={setMode} anchor={anchor} onAnchor={setAnchor} filter={filter} onFilter={setFilter} />
}

/** A month of money; on a phone it opens on the next 14 days. `planner` is what its tasks and events need. */
export function FinanceCalendarView({ now, money, ...planner }) {
  const [month, setMonth] = useState(() => todayKey(now).slice(0, 7))
  const [mode, setMode] = useState(() => (onPhone() ? 'week' : 'month'))
  return <MoneyCalendar {...money} now={now} month={month} onMonth={setMonth} mode={mode} onMode={setMode} planner={planner} />
}
