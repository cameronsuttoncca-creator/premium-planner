// The Calendar's Money side (Step 219; the Financial Calendar page of Steps 54 and 166 before that): one
// month of bills, paydays and what you spent each day, with the next 7 days beside it. Step 233: and your
// tasks and events about money, which open where they are.

import { useMemo, useState } from 'react'
import { addMonths } from '../lib/budget'
import { monthCalendar, monthStart } from '../lib/budgetDesk'
import { money, monthName } from '../lib/dashMoney'
import { addDays, fromDateKey, todayKey } from '../lib/dates'
import { useFitRows } from '../hooks/useFitRows'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { useCategories } from '../hooks/useCategories'
import { moneyTasksByDay } from '../lib/planExtras'
import { formatTimeShort } from '../lib/time'
import { useCalendarEvents } from './useCalendarEvents'
import { ArrowIcon, CheckIcon } from './Icons'
import { Modal } from './Modal'
import { PhoneAgenda } from './MoneyPhone'
import { agendaDays } from '../lib/moneyPhone'
import { fitDay } from '../lib/fitDay'

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MAX_IN_CELL = 6 // where the page scrolls; on one page, as many as fit
const DAY_TOP = 32 // the day's number and the space around it, in px
const KIND_DOT = { pay: 'is-pay', bill: 'is-bill' }

const label = (key) => `${monthName(key)} ${key.slice(0, 4)}`
const longDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

/**
 * Paydays: money that came in (income transactions), by day, plus (Step 166) paychecks planned from
 * today on that haven't come in yet, so the month shows what's still to come.
 */
function paydaysByDay(transactions, month, paychecks, today) {
  const map = {}
  for (const t of transactions)
    if (t.type === 'income' && t.amount > 0 && t.date?.slice(0, 7) === month) (map[t.date] ??= []).push({ name: t.description || t.category || 'Income', amount: t.amount })
  for (const m of Object.values(paychecks?.months ?? {}))
    for (const c of m.checks ?? [])
      if (c.date?.slice(0, 7) === month && c.date >= today && !(c.actual > 0) && c.projected > 0) (map[c.date] ??= []).push({ name: c.name || 'Paycheck', amount: c.projected, planned: true })
  return map
}

/** One day's money, in the order shown: paydays, bills, then tasks and events about money. */
const dayItems = (day, pay, plansOn) => [
  ...(pay[day.date] ?? []).map((p, i) => ({ key: `p${i}`, cls: 'is-pay', name: p.name, amount: `+${money(p.amount, p.amount >= 100)}` })),
  ...day.bills.map((b, i) => ({
    key: `b${i}`,
    cls: `is-bill ${b.paid ? 'is-paid' : ''}`,
    name: `${b.paid ? '✓ ' : b.autopay ? '⟳ ' : ''}${b.name}`,
    amount: b.amount != null ? money(b.amount, b.amount >= 100) : null,
  })),
  ...plansOn(day.date),
]
const spentOn = (day, today) => (day.date <= today && day.spent > 0 ? day.spent : null)

/** One thing in a month day. A task or event opens itself; a bill or payday opens the day's list. */
function Item({ it, onDay }) {
  const open = it.open ?? onDay
  return (
    <button type="button" onClick={open} className={`fc-ev ${it.cls}`} style={it.plan ? { '--c': it.color } : undefined} title={[it.name, it.amount].filter(Boolean).join(' ')}>
      <span className="fc-ev-name">{it.name}</span> {it.amount && <b>{it.amount}</b>}
    </button>
  )
}

/** A money task or event in a list: a task can be ticked, and its name opens it. */
function PlanRow({ it }) {
  return (
    <span className="fc-plan" data-testid="fincal-plan">
      {it.toggle ? (
        <button type="button" className="check check-small" style={{ '--ring': it.color }} onClick={it.toggle} aria-label={it.done ? `Mark "${it.title}" as not done` : `Mark "${it.title}" as done`} aria-pressed={it.done}>
          <CheckIcon size={11} />
        </button>
      ) : (
        <i className="fc-dot" style={{ background: it.color }} aria-hidden="true" />
      )}
      {it.open ? (
        <button type="button" className={`fc-plan-name ${it.done ? 'is-done' : ''}`} onClick={it.open}>
          {it.text}
        </button>
      ) : (
        <span className="fc-plan-name">{it.text}</span>
      )}
    </span>
  )
}

function DayList({ day, pay, today, plansOn }) {
  if (!day) return null
  const items = dayItems(day, pay, plansOn)
  const spent = spentOn(day, today)
  if (!items.length && spent == null) return <p className="dash-empty">No money on this day.</p>
  return (
    <ul className="fc-list">
      {items.map((it) => it.plan ? <li key={it.key}><PlanRow it={it} /></li> : (
        <li key={it.key}>
          <i className={`fc-dot ${it.cls}`} aria-hidden="true" />
          <span>{it.name}</span>
          {it.amount && <b>{it.amount}</b>}
        </li>
      ))}
      {spent != null && (
        <li>
          <i className="fc-dot is-spend" aria-hidden="true" />
          <span>Spent</span>
          <b>{money(spent)}</b>
        </li>
      )}
    </ul>
  )
}

/** `month` ("YYYY-MM") is held by the Calendar, so both of its sides stay on the same month. */
export function MoneyCalendar({ budget, bills, paychecks = null, tasks = [], now, month, onMonth, switcher, planner }) {
  const today = todayKey(now)
  const thisMonth = today.slice(0, 7)
  const [openDay, setOpenDay] = useState(null) // computer: "+N more"
  const [chosen, setChosen] = useState(null) // phone: the day listed under the grid
  const picked = chosen?.slice(0, 7) === month ? chosen : month === thisMonth ? today : monthStart(month)
  const narrow = useNarrowScreen()
  const [phoneMode, setPhoneMode] = useState('days') // phone (Step 93, design FC2): 'days' (next 14) or 'month'

  const weeks = useMemo(() => monthCalendar(month, budget.transactions, bills, today), [month, budget.transactions, bills, today])
  const [gridRef, dayHeight] = useFitRows('.fc-day', weeks.length)
  const pay = useMemo(() => paydaysByDay(budget.transactions, month, paychecks, today), [budget.transactions, month, paychecks, today])
  // Tasks and events about money, placed as on Everything: for this month, and for the days ahead beside it.
  const { google, calendar, calendarActions, dates, onToggle, onEdit } = planner
  const categories = useCategories()
  const ahead = addDays(today, 13)
  const gridEnd = weeks.at(-1).at(-1).date
  const [from, to] = [weeks[0][0].date < today ? weeks[0][0].date : today, gridEnd > ahead ? gridEnd : ahead]
  const also = [thisMonth, ahead.slice(0, 7)]
  const events = useCalendarEvents({ google, calendar, actions: calendarActions, have: { bills, paychecks, dates }, today, month, also, from, to, addDay: picked })
  const taskMap = useMemo(() => moneyTasksByDay(tasks, categories, from, to, today), [tasks, categories, from, to, today])
  const plansOn = (key) => {
    const row = (it, more) => {
      const time = it.kind === 'task' ? it.time && formatTimeShort(it.time) : it.time
      const text = [time, it.title].filter(Boolean).join(' ')
      return { plan: true, key: it.id, id: `${it.id}@${key}`, kind: it.kind, title: it.title, text, name: `${it.done ? '✓ ' : ''}${text}`, ...more }
    }
    return [
      ...(taskMap[key] ?? []).map((t) =>
        row(t, {
          cls: `is-task ${t.done ? 'is-paid' : ''} ${t.preview ? 'is-preview' : ''}`,
          color: categories.get(t.task.category)?.color ?? '#5fd47f',
          done: t.done,
          open: () => onEdit(t.task),
          toggle: t.preview ? null : () => onToggle(t.task.id),
        }),
      ),
      ...events
        .on(key)
        .filter((e) => e.money)
        .map((e) => row(e, { cls: 'is-event', color: e.color ?? '#4f6d9a', open: e.own ? () => events.open(e) : null })),
    ]
  }
  const dayOf = (key) => weeks.flat().find((d) => d.date === key)
  const options = []
  for (let i = 12; i >= -12; i--) options.push(addMonths(thisMonth, i))
  if (!options.includes(month)) options.push(month)

  const monthNav = (
    <>
      <div className="fc-monthnav">
        <button type="button" className="icon-button" onClick={() => onMonth(addMonths(month, -1))} aria-label="Previous month">
          <ArrowIcon dir="left" size={14} />
        </button>
        <select className="desk-month" value={month} onChange={(e) => onMonth(e.target.value)} aria-label="Month">
          {options.map((k) => (
            <option key={k} value={k}>
              {label(k)}
            </option>
          ))}
        </select>
        <button type="button" className="icon-button" onClick={() => onMonth(addMonths(month, 1))} aria-label="Next month">
          <ArrowIcon size={14} />
        </button>
      </div>
      <button type="button" className="button button-ghost button-small" onClick={() => onMonth(thisMonth)} disabled={month === thisMonth}>
        Today
      </button>
    </>
  )

  if (narrow) {
    const agenda = phoneMode === 'days'
    return (
      <div className={`view fincal-view ${agenda ? 'is-agenda' : ''}`}>
        <header className="fc-head">
          <h1>Money calendar</h1>
        </header>
        {switcher}
        <div className="phone-tabs fc-phone-switch" role="group" aria-label="Show">
          <button type="button" className={agenda ? 'is-active' : ''} aria-pressed={agenda} onClick={() => setPhoneMode('days')}>
            Next 14 days
          </button>
          <button type="button" className={agenda ? '' : 'is-active'} aria-pressed={!agenda} onClick={() => setPhoneMode('month')}>
            Month
          </button>
        </div>
        {agenda ? (
          <PhoneAgenda bills={bills} paychecks={paychecks} today={today} plansOn={plansOn} renderPlan={(it) => <PlanRow it={it} />} />
        ) : (
          <>
            <div className="fc-phone-nav">{monthNav}</div>
            <div className="fc-grid" role="group" aria-label={label(month)} data-testid="fincal-grid" style={{ gridTemplateRows: `auto repeat(${weeks.length}, minmax(0, 1fr))` }}>
              {DOW.map((d) => (
                <div key={d} className="fc-dow" aria-hidden="true">
                  {d[0]}
                </div>
              ))}
              {weeks.flat().map((day) => {
                const items = dayItems(day, pay, plansOn)
                const spent = spentOn(day, today)
                return (
                  <button
                    key={day.date}
                    type="button"
                    className={`fc-day ${day.inMonth ? '' : 'is-out'} ${day.date === today ? 'is-today' : ''} ${picked === day.date ? 'is-picked' : ''}`}
                    onClick={() => (day.inMonth ? setChosen(day.date) : onMonth(day.date.slice(0, 7)))}
                    aria-pressed={picked === day.date}
                    aria-label={`${longDay(day.date)}: ${items.length} ${items.length === 1 ? 'thing' : 'things'}${spent != null ? `, ${money(spent)} spent` : ''}`}
                    data-testid="fincal-day"
                    data-day={day.date}
                  >
                    <span className="fc-n">{Number(day.date.slice(8))}</span>
                    <span className="fc-dots" aria-hidden="true">
                      {items.slice(0, 3).map((it) => (
                        <i key={it.key} className={`fc-dot ${it.cls}`} style={it.plan ? { background: it.color } : undefined} />
                      ))}
                      {spent != null && <i className="fc-dot is-spend" />}
                    </span>
                  </button>
                )
              })}
            </div>
            <section className="card fc-daylist" aria-label={longDay(picked)} data-testid="fincal-daylist">
              <h2 className="card-title">{longDay(picked)}</h2>
              <DayList day={dayOf(picked)} pay={pay} today={today} plansOn={plansOn} />
            </section>
          </>
        )}
        {events.button}
        {events.form}
      </div>
    )
  }

  // Step 166 (design FC1): the month grid is the page; the next 7 days sit on the right.
  const billCount = weeks.flat().reduce((n, d) => n + (d.inMonth ? d.bills.length : 0), 0)
  const payCount = Object.values(pay).reduce((n, l) => n + l.length, 0)
  const next7 = agendaDays({ bills, paychecks, plansOn }, today, 7)
  const nextRows = next7.days.flatMap((d) => d.items.map((it) => ({ ...it, date: d.date })))
  return (
    <div className="view fincal-view is-desk fc-page">
      <header className="nw-head fc-head">
        <div>
          <p className="nw-eyebrow">Calendar · Money</p>
          <h1 data-testid="fincal-headline">
            {monthName(month)}: {billCount} {billCount === 1 ? 'bill' : 'bills'}, {payCount} {payCount === 1 ? 'payday' : 'paydays'}
          </h1>
        </div>
        <div className="nw-head-right fc-head-right">{monthNav}</div>
      </header>
      <div className="plx-calbar">
        {switcher}
        {events.button}
      </div>

      <div className="nw-grid fc-layout">
        <div className="nw-main">
          <section className="bl-card fc-card">
            <div className="fc-grid" role="group" aria-label={label(month)} data-testid="fincal-grid" ref={gridRef} style={dayHeight ? { gridTemplateRows: `auto repeat(${weeks.length}, minmax(0, 1fr))` } : { gridTemplateRows: `auto repeat(${weeks.length}, minmax(118px, auto))` }}>
              {DOW.map((d) => (
                <div key={d} className="fc-dow" aria-hidden="true">
                  {d.toUpperCase()}
                </div>
              ))}
              {weeks.flat().map((day) => {
                const items = dayItems(day, pay, plansOn)
                const spent = spentOn(day, today)
                const fit = dayHeight
                  ? fitDay(dayHeight - DAY_TOP, items.length, { line: 23, tall: 41, more: 20 })
                  : { shown: items.length > MAX_IN_CELL ? MAX_IN_CELL - 1 : items.length, roomy: true }
                const hiddenCount = items.length - fit.shown
                return (
                  <div key={day.date} className={`fc-day ${fit.roomy ? '' : 'is-tight'} ${day.inMonth ? '' : 'is-out'} ${day.date === today ? 'is-today' : ''}`} data-testid="fincal-day" data-day={day.date}>
                    <div className="fc-day-top">
                      <span className="fc-n">
                        {Number(day.date.slice(8))}
                        {day.date === today && <span className="visually-hidden"> · today</span>}
                      </span>
                      {spent != null && <span className="fc-spent">{money(spent)} spent</span>}
                    </div>
                    {items.slice(0, fit.shown).map((it) => (
                      <Item key={it.key} it={it} onDay={() => setOpenDay(day.date)} />
                    ))}
                    {hiddenCount > 0 && (
                      <button type="button" className="fc-more" onClick={() => setOpenDay(day.date)}>
                        +{hiddenCount} more
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        </div>
        <div className="nw-side">
          <section className="bl-card fc-next" aria-label="Next 7 days" data-testid="fincal-next">
            <h2 className="nw-card-title">Next 7 days</h2>
            <dl className="fc-sums" data-testid="fincal-sums">
              <div>
                <dt>Coming in</dt>
                <dd className="is-up">{money(next7.incoming, true)}</dd>
              </div>
              <div>
                <dt>Going out</dt>
                <dd>{money(next7.out, true)}</dd>
              </div>
              <div>
                <dt>{next7.incoming >= next7.out ? 'Left' : 'Short'}</dt>
                <dd>{money(Math.abs(next7.incoming - next7.out), true)}</dd>
              </div>
            </dl>
            {nextRows.length ? (
              <ul className="fc-next-list">
                {nextRows.map((it) => (
                  <li key={it.id}>
                    <span>
                      <small>{fromDateKey(it.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</small>
                      {it.plan ? (
                        <PlanRow it={it} />
                      ) : (
                      <span className="fc-next-name">
                        <i className={`fc-dot ${KIND_DOT[it.kind]}`} aria-hidden="true" />
                        {it.kind === 'pay' ? it.text.replace(/^Payday · /, '') : it.text}
                      </span>
                      )}
                    </span>
                    {it.amount != null && <b className={it.kind === 'pay' ? 'is-up' : ''}>{it.kind === 'pay' ? `+${money(it.amount)}` : money(it.amount)}</b>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sg-muted">Nothing about money in the next 7 days.</p>
            )}
          </section>
        </div>
      </div>

      {events.form}
      {openDay && (
        <Modal title={longDay(openDay)} onClose={() => setOpenDay(null)} labelledBy="fincal-day-title">
          <DayList day={dayOf(openDay)} pay={pay} today={today} plansOn={plansOn} />
        </Modal>
      )}
    </div>
  )
}
