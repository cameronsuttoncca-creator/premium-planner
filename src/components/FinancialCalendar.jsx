// The money calendar (Step 54; Meridian, Step 196): one month with your Google events (read-only)
// beside the app's own money: bills, paydays, important dates and what you spent each day.
// On a computer, clicking a day opens it in the panel on the right, where a bill can be marked paid.

import { useMemo, useState } from 'react'
import { addMonths } from '../lib/budget'
import { monthCalendar, monthStart } from '../lib/budgetDesk'
import { money, monthName } from '../lib/dashMoney'
import { billsBetween } from '../lib/bills'
import { addDays, daysBetween, fromDateKey, todayKey } from '../lib/dates'
import { eventsByDay } from '../lib/googleCalendar'
import { datesByDay } from '../lib/importantDates'
import { useGoogleCalendar } from '../hooks/useGoogleCalendar'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { ArrowIcon } from './Icons'
import { PhoneAgenda } from './MoneyPhone'
import { agendaDays } from '../lib/moneyPhone'

const HIDDEN_KEY = 'premium-planner:fincal-hidden'
const APP_LAYERS = [
  { id: 'bills', name: 'Bills', cls: 'is-bill' },
  { id: 'paydays', name: 'Paydays', cls: 'is-pay' },
  { id: 'dates', name: 'Important dates', cls: 'is-date' },
  { id: 'spending', name: 'Daily spending', cls: 'is-spend' },
]
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MAX_IN_CELL = 6
const KIND_DOT = { pay: 'is-pay', bill: 'is-bill', date: 'is-date', event: 'is-google' }

const loadHidden = () => {
  try {
    const v = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v : [])
  } catch {
    return new Set()
  }
}
const saveHidden = (set) => {
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...set]))
  } catch {
    /* only a convenience */
  }
}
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

/** Everything on one day, in the order shown: paydays, bills, important dates, then Google events. */
function dayItems(day, { pay, dates, google, calendars, hidden }) {
  const out = []
  if (!hidden.has('paydays')) for (const p of pay[day.date] ?? []) out.push({ key: `p${out.length}`, cls: 'is-pay', text: `+${money(p.amount, p.amount >= 100)} ${p.name}` })
  if (!hidden.has('bills'))
    for (const b of day.bills) out.push({ key: `b${out.length}`, cls: `is-bill ${b.paid ? 'is-paid' : ''}`, text: `${b.paid ? '✓ ' : b.autopay ? '⟳ ' : ''}${b.name}`, amount: b.amount != null ? money(b.amount, b.amount >= 100) : null })
  if (!hidden.has('dates')) for (const d of dates[day.date] ?? []) out.push({ key: `d${d.id}`, cls: 'is-date', text: d.title })
  for (const e of google[day.date] ?? []) {
    const cal = calendars.get(e.calendarId)
    out.push({ key: `g${e.calendarId}${e.id}`, cls: 'is-google', color: cal?.color, text: e.allDay ? e.title : `${e.time} ${e.title}`, cal: cal?.name })
  }
  return out
}

const fullText = (it) => (it.amount ? `${it.text} ${it.amount}` : it.text)

function Item({ it }) {
  return (
    <span className={`fc-ev ${it.cls}`} style={it.color ? { '--c': it.color } : undefined} title={it.cal ? `${it.text} · ${it.cal}` : fullText(it)}>
      {it.amount ? (
        <>
          <span className="mb-fc-evname">{it.text}</span> <span>{it.amount}</span>
        </>
      ) : (
        it.text
      )}
    </span>
  )
}

function GoogleList({ cal, hidden, onToggle, quiet = false }) {
  if (cal.status === 'sign-in' && quiet)
    return (
      <span className="mb-fc-connect" data-testid="fincal-connect" title="Read-only: the app can see your events but can't add, change or delete anything.">
        <button type="button" className="mb-link" onClick={cal.connect}>
          {cal.hasScope ? 'Sign in with Google' : 'Connect Google Calendar'}
        </button>
        <small>{cal.hasScope ? 'your Google sign-in has run out' : 'to show your events here too · read-only'}</small>
      </span>
    )
  if (cal.status === 'sign-in')
    return (
      <div className="fc-connect" data-testid="fincal-connect">
        <p>{cal.hasScope ? 'Your Google sign-in has run out.' : 'Show your Google Calendar here too.'}</p>
        <button type="button" className="button button-primary button-small" onClick={cal.connect}>
          {cal.hasScope ? 'Sign in with Google' : 'Connect Google Calendar'}
        </button>
        <p className="fc-fine">Read-only: the app can see your events but can&apos;t add, change or delete anything.</p>
      </div>
    )
  if (cal.status === 'api-off')
    return (
      <div className="fc-connect is-warn" role="alert" data-testid="fincal-api-off">
        <p>
          <strong>The Google Calendar API is switched off</strong> in your Google Cloud project.
        </p>
        <p className="fc-fine">In Google Cloud Console: APIs &amp; Services → Library → Google Calendar API → Enable. Then press Refresh.</p>
        <button type="button" className="button button-ghost button-small" onClick={cal.refresh}>
          Refresh
        </button>
      </div>
    )
  if (cal.status === 'error')
    return (
      <div className="fc-connect is-warn" role="alert" data-testid="fincal-error">
        <p>{cal.error}</p>
        <button type="button" className="button button-ghost button-small" onClick={cal.refresh}>
          Try again
        </button>
      </div>
    )
  if (!cal.calendars) return <p className="fc-fine">Reading your Google Calendar…</p>
  return cal.calendars.map((c) => (
    <label key={c.id} className="fc-check" title={c.name}>
      <input type="checkbox" checked={!hidden.has(c.id)} onChange={() => onToggle(c.id)} />
      <i className="fc-dot" style={{ background: c.color }} aria-hidden="true" />
      <span className="fc-check-name">{c.name}</span>
    </label>
  ))
}

export function FinancialCalendarView({ budget, bills, dates, paychecks = null, google, now, onPayBill = null }) {
  const today = todayKey(now)
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [hidden, setHidden] = useState(loadHidden)
  const [picked, setPicked] = useState(today) // the day in the panel (phone: listed under the grid)
  const narrow = useNarrowScreen()
  const [phoneMode, setPhoneMode] = useState('days') // phone (Step 93, design FC2): 'days' (next 14) or 'month'
  const agenda = narrow && phoneMode === 'days'

  const weeks = useMemo(() => monthCalendar(month, budget.transactions, bills, today), [month, budget.transactions, bills, today])
  const from = weeks[0][0].date
  const to = weeks.at(-1).at(-1).date
  const cal = useGoogleCalendar(google, month)
  const calendars = useMemo(() => new Map((cal.calendars ?? []).map((c) => [c.id, c])), [cal.calendars])
  const google_ = useMemo(() => eventsByDay(cal.events.filter((e) => !hidden.has(e.calendarId)), from, to), [cal.events, hidden, from, to])
  const ctx = { pay: paydaysByDay(budget.transactions, month, paychecks, today), dates: datesByDay(dates, from, to), google: google_, calendars, hidden }

  const toggle = (id) => {
    const next = new Set(hidden)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    saveHidden(next)
    setHidden(next)
  }
  const go = (m) => {
    setMonth(m)
    setPicked(m === thisMonth ? today : monthStart(m))
  }
  const options = []
  for (let i = 12; i >= -12; i--) options.push(addMonths(thisMonth, i))
  if (!options.includes(month)) options.push(month)

  const status =
    cal.status === 'ready' ? `Google Calendar · ${cal.calendars.length} ${cal.calendars.length === 1 ? 'calendar' : 'calendars'}` : cal.status === 'loading' ? 'Reading Google Calendar…' : ''

  const side = (
    <>
      {APP_LAYERS.map((l) => (
        <label key={l.id} className="fc-check">
          <input type="checkbox" checked={!hidden.has(l.id)} onChange={() => toggle(l.id)} />
          <i className={`fc-dot ${l.cls}`} aria-hidden="true" />
          {narrow ? l.name : <span className="fc-check-name">{l.name}</span>}
        </label>
      ))}
      {narrow && (
        <h3 className="fc-side-h">
          Google Calendar <small>read-only</small>
        </h3>
      )}
      <GoogleList cal={cal} hidden={hidden} onToggle={toggle} quiet={!narrow} />
    </>
  )

  const phoneSwitch = narrow && (
    <div className="phone-tabs fc-phone-switch" role="group" aria-label="Show">
      <button type="button" className={agenda ? 'is-active' : ''} aria-pressed={agenda} onClick={() => {
          setPhoneMode('days')
          go(thisMonth)
        }}
      >
        Next 14 days
      </button>
      <button type="button" className={agenda ? '' : 'is-active'} aria-pressed={!agenda} onClick={() => setPhoneMode('month')}>
        Month
      </button>
    </div>
  )

  if (agenda) {
    const end = addDays(today, 13)
    return (
      <div className="view fincal-view is-agenda">
        <header className="fc-head">
          <h1>Financial Calendar</h1>
          {cal.status === 'ready' && (
            <div className="fc-head-right">
              <button type="button" className="button button-ghost button-small" onClick={cal.refresh}>
                Refresh
              </button>
            </div>
          )}
        </header>
        {phoneSwitch}
        <PhoneAgenda
          bills={hidden.has('bills') ? [] : bills}
          paychecks={hidden.has('paydays') ? null : paychecks}
          datesMap={hidden.has('dates') ? {} : datesByDay(dates, today, end)}
          eventsMap={eventsByDay(cal.events.filter((e) => !hidden.has(e.calendarId)).map((e) => ({ ...e, color: calendars.get(e.calendarId)?.color })), today, end)}
          today={today}
        />
        <details className="card fc-side">
          <summary>Calendars</summary>
          {side}
        </details>
      </div>
    )
  }

  if (!narrow) {
    // Meridian: the month grid is the page; the day you click opens on the right, above the next 7 days.
    const inMonth = weeks.flat().filter((d) => d.inMonth)
    const billCount = inMonth.reduce((n, d) => n + d.bills.length, 0)
    // Paydays are the month's paychecks; without a paycheck plan, every time money came in.
    const payCount = paychecks?.months?.[month]?.checks?.length || Object.values(ctx.pay).reduce((n, l) => n + l.length, 0)
    const next7 = agendaDays(
      {
        bills: hidden.has('bills') ? [] : bills,
        paychecks: hidden.has('paydays') ? null : paychecks,
      },
      today,
      7,
    )
    const nextRows = next7.days.flatMap((d) => d.items.filter((it) => it.kind === 'bill' || it.kind === 'pay').map((it) => ({ ...it, date: d.date })))
    const pickedDay = weeks.flat().find((d) => d.date === picked) ?? weeks.flat().find((d) => d.inMonth)
    // The bills that can be marked paid from here: each bill's current due date (later repeats can't be paid yet).
    const payable = new Map(billsBetween(bills, from, to, today, { includeOverdue: false }).filter((i) => !i.preview).map((i) => [`${i.date}|${i.bill.name}`, i.bill]))
    return (
      <div className="view fincal-view is-desk fc-page mb-page mb-fc">
        <header className="mb-head fc-head">
          <div className="mb-head-text">
            <p className="mb-crumb">Money</p>
            <h1 data-testid="fincal-headline">
              {monthName(month)}: {billCount} {billCount === 1 ? 'bill' : 'bills'}, {payCount} {payCount === 1 ? 'payday' : 'paydays'}
            </h1>
          </div>
          <div className="mb-head-right fc-head-right">
            {status && (
              <span className="mb-fc-status" data-testid="fincal-status">
                {status}
              </span>
            )}
            {cal.status === 'ready' && (
              <button type="button" className="button button-ghost button-small" onClick={cal.refresh}>
                Refresh
              </button>
            )}
            <button type="button" className="button button-small" onClick={() => go(thisMonth)} disabled={month === thisMonth}>
              Today
            </button>
            <div className="mb-monthnav">
              <button type="button" onClick={() => go(addMonths(month, -1))} aria-label="Previous month">
                ‹
              </button>
              <select value={month} onChange={(e) => go(e.target.value)} aria-label="Month">
                {options.map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => go(addMonths(month, 1))} aria-label="Next month">
                ›
              </button>
            </div>
          </div>
        </header>

        <div className="mb-fc-cols">
          <section className="mb-card mb-flush mb-fc-card">
            <aside className="mb-fc-show" aria-label="Calendars">
              <span className="mb-fc-show-label">Show</span>
              {side}
            </aside>
            <div className="fc-grid mb-fc-grid" role="grid" aria-label={label(month)} data-testid="fincal-grid" style={{ gridTemplateRows: `auto repeat(${weeks.length}, minmax(104px, auto))` }}>
              {DOW.map((d) => (
                <div key={d} className="fc-dow" role="columnheader">
                  {d}
                </div>
              ))}
              {weeks.flat().map((day) => {
                const items = dayItems(day, ctx)
                const spent = !hidden.has('spending') && day.date <= today && day.spent > 0 ? day.spent : null
                const lateHere = !hidden.has('bills') && day.date < today && day.bills.some((b) => !b.paid)
                return (
                  // The day's number is the button a keyboard uses; a click anywhere in the day does the same.
                  <div
                    key={day.date}
                    className={`fc-day ${day.inMonth ? '' : 'is-out'} ${day.date === today ? 'is-today' : ''} ${day.date === pickedDay?.date ? 'is-picked' : ''} ${lateHere ? 'has-late' : ''}`}
                    role="gridcell"
                    aria-selected={day.date === pickedDay?.date}
                    data-testid="fincal-day"
                    data-day={day.date}
                    onClick={() => setPicked(day.date)}
                  >
                    <div className="fc-day-top">
                      <button type="button" className="fc-n" onClick={() => setPicked(day.date)} aria-label={`${longDay(day.date)}${day.date === today ? ' · today' : ''}`}>
                        {Number(day.date.slice(8))}
                      </button>
                      {spent != null && (
                        <span className="fc-spent">
                          {money(spent)}
                          <span className="visually-hidden"> spent</span>
                        </span>
                      )}
                    </div>
                    {items.slice(0, items.length > MAX_IN_CELL ? MAX_IN_CELL - 1 : MAX_IN_CELL).map((it) => (
                      <Item key={it.key} it={it} />
                    ))}
                    {items.length > MAX_IN_CELL && (
                      <button type="button" className="fc-more" onClick={() => setPicked(day.date)}>
                        +{items.length - MAX_IN_CELL + 1} more
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>

          <div className="mb-fc-side">
            <section className="mb-card mb-fc-daypanel" aria-label={pickedDay ? longDay(pickedDay.date) : 'Selected day'} data-testid="fincal-daypanel">
              <p className="mb-label">{pickedDay?.date === today ? 'Today' : 'Selected day'}</p>
              <h2 className="mb-fc-daytitle">{pickedDay ? longDay(pickedDay.date) : ''}</h2>
              <DayPanel day={pickedDay} ctx={ctx} today={today} payable={payable} onPayBill={onPayBill} />
            </section>
            <section className="mb-card mb-fc-next" aria-label="Next 7 days" data-testid="fincal-next">
              <h2 className="mb-card-title">Next 7 days</h2>
              {nextRows.length ? (
                <ul className="mb-rows">
                  {nextRows.map((it) => (
                    <li key={it.id} className="mb-row">
                      <button type="button" className="mb-date" onClick={() => (it.date.slice(0, 7) === month ? setPicked(it.date) : (setMonth(it.date.slice(0, 7)), setPicked(it.date)))} aria-label={`Show ${longDay(it.date)}`}>
                        <b>{Number(it.date.slice(8))}</b>
                        <span>{fromDateKey(it.date).toLocaleDateString('en-US', { weekday: 'short' })}</span>
                      </button>
                      <span className="mb-row-text">
                        <span className="mb-row-name">{it.kind === 'pay' ? it.text.replace(/^Payday · /, '') : it.text}</span>
                        <span className="mb-row-sub">{it.kind === 'pay' ? 'Payday' : it.autopay ? 'Autopay' : 'By hand'}</span>
                      </span>
                      {it.amount != null && <b className={`mb-row-amt ${it.kind === 'pay' ? 'mb-up' : ''}`}>{it.kind === 'pay' ? `+${money(it.amount)}` : money(it.amount)}</b>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-sub">No bills or paydays in the next 7 days.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="view fincal-view">
      <header className="fc-head">
        <h1>Financial Calendar</h1>
        <select className="desk-month" value={month} onChange={(e) => go(e.target.value)} aria-label="Month">
          {options.map((k) => (
            <option key={k} value={k}>
              {label(k)}
            </option>
          ))}
        </select>
        <div className="fc-head-right">
          {cal.status === 'ready' && (
            <button type="button" className="button button-ghost button-small" onClick={cal.refresh}>
              Refresh
            </button>
          )}
          <button type="button" className="button button-ghost button-small" onClick={() => go(thisMonth)} disabled={month === thisMonth}>
            Today
          </button>
          <button type="button" className="icon-button" onClick={() => go(addMonths(month, -1))} aria-label="Previous month">
            <ArrowIcon dir="left" size={16} />
          </button>
          <button type="button" className="icon-button" onClick={() => go(addMonths(month, 1))} aria-label="Next month">
            <ArrowIcon size={16} />
          </button>
        </div>
      </header>

      {phoneSwitch}
      <div className="fc-body">
        <details className="card fc-side">
          <summary>Calendars</summary>
          {side}
        </details>

        <div className="fc-main">
          <div className="fc-grid" role="grid" aria-label={label(month)} data-testid="fincal-grid" style={{ gridTemplateRows: `auto repeat(${weeks.length}, minmax(0, 1fr))` }}>
            {DOW.map((d) => (
              <div key={d} className="fc-dow" role="columnheader">
                {d[0]}
              </div>
            ))}
            {weeks.flat().map((day) => {
              const items = dayItems(day, ctx)
              const cls = `fc-day ${day.inMonth ? '' : 'is-out'} ${day.date === today ? 'is-today' : ''} ${picked === day.date ? 'is-picked' : ''}`
              const n = Number(day.date.slice(8))
              return (
                <button
                  key={day.date}
                  type="button"
                  className={cls}
                  onClick={() => setPicked(day.date)}
                  aria-pressed={picked === day.date}
                  aria-label={`${longDay(day.date)}: ${items.length} ${items.length === 1 ? 'thing' : 'things'}`}
                  data-testid="fincal-day"
                  data-day={day.date}
                >
                  <span className="fc-n">{n}</span>
                  <span className="fc-dots" aria-hidden="true">
                    {items.slice(0, 4).map((it) => (
                      <i key={it.key} className={`fc-dot ${it.cls}`} style={it.color ? { background: it.color } : undefined} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>

          <section className="card fc-daylist" aria-label={longDay(picked)} data-testid="fincal-daylist">
            <h2 className="card-title">{longDay(picked)}</h2>
            <DayList day={weeks.flat().find((d) => d.date === picked)} ctx={ctx} today={today} />
          </section>
        </div>
      </div>
    </div>
  )
}

function DayList({ day, ctx, today }) {
  if (!day) return null
  const items = dayItems(day, ctx)
  const spent = !ctx.hidden.has('spending') && day.date <= today && day.spent > 0
  if (!items.length && !spent) return <p className="dash-empty">Nothing on this day.</p>
  return (
    <ul className="fc-list">
      {items.map((it) => (
        <li key={it.key}>
          <i className={`fc-dot ${it.cls}`} style={it.color ? { background: it.color } : undefined} aria-hidden="true" />
          <span>
            {fullText(it)}
            {it.cal && <small>{it.cal}</small>}
          </span>
        </li>
      ))}
      {spent && (
        <li>
          <i className="fc-dot is-spend" aria-hidden="true" />
          <span>{money(day.spent)} spent</span>
        </li>
      )}
    </ul>
  )
}

/** The computer's day panel: everything on the picked day; a bill that's due can be marked paid here. */
function DayPanel({ day, ctx, today, payable, onPayBill }) {
  if (!day) return null
  const { hidden } = ctx
  const pays = hidden.has('paydays') ? [] : (ctx.pay[day.date] ?? [])
  const dayBills = hidden.has('bills') ? [] : day.bills
  const dates = hidden.has('dates') ? [] : (ctx.dates[day.date] ?? [])
  const events = ctx.google[day.date] ?? []
  const spent = !hidden.has('spending') && day.date <= today && day.spent > 0
  if (!pays.length && !dayBills.length && !dates.length && !events.length && !spent) return <p className="mb-sub">Nothing on this day.</p>
  return (
    <ul className="mb-rows mb-fc-list">
      {dayBills.map((b, i) => {
        const bill = b.paid ? null : payable.get(`${day.date}|${b.name}`)
        const late = !b.paid && day.date < today
        return (
          <li key={`b${i}`} className="mb-row is-bill">
            <span className={`mb-av ${b.paid ? 'is-ok' : late ? 'is-bad' : 'is-warn'}`} aria-hidden="true">
              {b.paid ? '✓' : late ? '!' : b.name.trim().charAt(0).toUpperCase()}
            </span>
            <span className="mb-row-text">
              <span className="mb-row-name">{b.name}</span>
              <span className="mb-row-sub">
                {b.paid ? 'Paid' : late ? `${daysBetween(day.date, today)} ${daysBetween(day.date, today) === 1 ? 'day' : 'days'} late` : 'Bill'} · {b.autopay ? 'autopay' : 'by hand'}
              </span>
            </span>
            {b.amount != null && <b className="mb-row-amt">{money(b.amount)}</b>}
            {bill && onPayBill && (
              <button type="button" className="button button-primary button-small mb-fc-pay" onClick={() => onPayBill(bill.id)} aria-label={`Mark "${b.name}" paid`}>
                Mark paid
              </button>
            )}
          </li>
        )
      })}
      {pays.map((p, i) => (
        <li key={`p${i}`} className="mb-row">
          <span className="mb-av is-ok" aria-hidden="true">
            +
          </span>
          <span className="mb-row-text">
            <span className="mb-row-name">{p.name}</span>
            <span className="mb-row-sub">{p.planned ? 'Payday · planned' : 'Came in'}</span>
          </span>
          <b className="mb-row-amt mb-up">+{money(p.amount)}</b>
        </li>
      ))}
      {dates.map((d) => (
        <li key={`d${d.id}`} className="mb-row">
          <span className="mb-av is-teal" aria-hidden="true" />
          <span className="mb-row-text">
            <span className="mb-row-name">{d.title}</span>
            <span className="mb-row-sub">Important date</span>
          </span>
        </li>
      ))}
      {events.map((e) => {
        const cal = ctx.calendars.get(e.calendarId)
        return (
          <li key={`g${e.calendarId}${e.id}`} className="mb-row">
            <span className="mb-av is-cal" style={cal?.color ? { '--c': cal.color } : undefined} aria-hidden="true" />
            <span className="mb-row-text">
              <span className="mb-row-name">{e.allDay ? e.title : `${e.time} ${e.title}`}</span>
              <span className="mb-row-sub mb-clip">{cal?.name ?? 'Google Calendar'}</span>
            </span>
          </li>
        )
      })}
      {spent && (
        <li className="mb-row is-spent">
          <span className="mb-row-text">
            <span className="mb-row-sub">Spent this day</span>
          </span>
          <b className="mb-row-amt">{money(day.spent)}</b>
        </li>
      )}
    </ul>
  )
}
