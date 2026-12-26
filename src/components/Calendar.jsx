// The Calendar (Steps 219, 234): one calendar with two sides of the same size. Schedule has your tasks,
// events, dates and trips; Finances has everything about money: bills, paydays, daily spending, and tasks and
// events about money. Nothing is on both. They share the day you're on, so the switch keeps your month.

import { useEffect, useState } from 'react'
import { todayKey } from '../lib/dates'
import { MoneyCalendar } from './FinancialCalendar'
import { PlannerView } from './Planner'

const SIDES = [
  { id: 'plans', label: 'Schedule' },
  { id: 'money', label: 'Finances' },
]
const KEY = 'premium-planner:calendar-side' // the side it was left on, remembered on this device
const lastSide = () => {
  try {
    return localStorage.getItem(KEY) === 'money' ? 'money' : 'plans'
  } catch {
    return 'plans'
  }
}

/** `request` ({ mode }) and `onShowing` are for the Journal look's tabs, which pick Month, Week and Hours from the page's own row. */
export function CalendarView({ initialDate = null, money, now, request = null, onShowing, ...planner }) {
  const today = todayKey(now)
  const [side, setSide] = useState(() => (initialDate || planner.startAdding || (request && request.mode !== 'month') ? 'plans' : lastSide())) // a day opened from elsewhere is about plans
  // A computer opens on Month, a phone on Week; a day from the Dashboard always opens its week.
  // Finances has no Week or Hours: on a phone those are its next 14 days.
  const [mode, setMode] = useState(() => request?.mode ?? (initialDate || window.matchMedia?.('(max-width: 760px)').matches ? 'week' : 'month'))
  const [anchor, setAnchor] = useState(initialDate ?? today)
  const [filter, setFilter] = useState('all')

  const [answered, setAnswered] = useState(request)
  if (request !== answered) {
    setAnswered(request)
    if (request) {
      setMode(request.mode)
      if (request.mode !== 'month') setSide('plans') // Finances has only a month
    }
  }
  const showing = side === 'money' ? 'month' : mode
  useEffect(() => onShowing?.(showing), [onShowing, showing])

  const pick = (id) => {
    setSide(id)
    try {
      localStorage.setItem(KEY, id)
    } catch {
      /* only a convenience */
    }
  }

  const switcher = (
    <div className="view-switch cal-switch" role="group" aria-label="Calendar shows">
      {SIDES.map((s) => (
        <button key={s.id} type="button" aria-pressed={side === s.id} onClick={() => pick(s.id)}>
          {s.label}
        </button>
      ))}
    </div>
  )
  if (side === 'money') {
    const month = anchor.slice(0, 7)
    const go = (m) => m !== month && setAnchor(m === today.slice(0, 7) ? today : `${m}-01`)
    return <MoneyCalendar {...money} now={now} month={month} onMonth={go} mode={mode} onMode={setMode} switcher={switcher} planner={planner} />
  }
  return <PlannerView {...planner} now={now} mode={mode} onMode={setMode} anchor={anchor} onAnchor={setAnchor} filter={filter} onFilter={setFilter} switcher={switcher} />
}
