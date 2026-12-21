// The Financial Calendar page (Step 54): one month like Google Calendar, with your Google events
// (read-only) beside the app's own money: bills, paydays, important dates and what you spent each day.

import { useMemo, useState } from 'react'
import { addMonths } from '../lib/budget'
import { monthCalendar, monthStart } from '../lib/budgetDesk'
import { money, monthName } from '../lib/dashMoney'
import { addDays, fromDateKey, todayKey } from '../lib/dates'
import { eventsByDay } from '../lib/googleCalendar'
import { datesByDay } from '../lib/importantDates'
import { useGoogleCalendar } from '../hooks/useGoogleCalendar'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { ArrowIcon } from './Icons'
import { Modal } from './Modal'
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
    for (const b of day.bills) out.push({ key: `b${out.length}`, cls: `is-bill ${b.paid ? 'is-paid' : ''}`, text: `${b.paid ? '✓ ' : b.autopay ? '⟳ ' : ''}${b.name}${b.amount != null ? ` ${money(b.amount, b.amount >= 100)}` : ''}` })
  if (!hidden.has('dates')) for (const d of dates[day.date] ?? []) out.push({ key: `d${d.id}`, cls: 'is-date', text: d.title })
  for (const e of google[day.date] ?? []) {
    const cal = calendars.get(e.calendarId)
    out.push({ key: `g${e.calendarId}${e.id}`, cls: 'is-google', color: cal?.color, text: e.allDay ? e.title : `${e.time} ${e.title}`, cal: cal?.name })
  }
  return out
}

function Item({ it }) {
  return (
    <span className={`fc-ev ${it.cls}`} style={it.color ? { '--c': it.color } : undefined} title={it.cal ? `${it.text} · ${it.cal}` : it.text}>
      {it.text}
    </span>
  )
}

function GoogleList({ cal, hidden, onToggle }) {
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

export function FinancialCalendarView({ budget, bills, dates, paychecks = null, google, now }) {
  const today = todayKey(now)
  const thisMonth = today.slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [hidden, setHidden] = useState(loadHidden)
  const [openDay, setOpenDay] = useState(null) // computer: "+N more"
  const [picked, setPicked] = useState(today) // phone: the day listed under the grid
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
          {l.name}
        </label>
      ))}
      <h3 className="fc-side-h">
        Google Calendar <small>read-only</small>
      </h3>
      <GoogleList cal={cal} hidden={hidden} onToggle={toggle} />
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
    // Step 166 (design FC1): the month grid is the page; the next 7 days and the show/hide list sit on the right.
    const inMonth = weeks.flat().filter((d) => d.inMonth)
    const billCount = inMonth.reduce((n, d) => n + d.bills.length, 0)
    const payCount = Object.values(ctx.pay).reduce((n, l) => n + l.length, 0)
    const next7 = agendaDays(
      {
        bills: hidden.has('bills') ? [] : bills,
        paychecks: hidden.has('paydays') ? null : paychecks,
      },
      today,
      7,
    )
    const nextRows = next7.days.flatMap((d) => d.items.filter((it) => it.kind === 'bill' || it.kind === 'pay').map((it) => ({ ...it, date: d.date })))
    return (
      <div className="view fincal-view is-desk fc-page">
        <header className="nw-head fc-head">
          <div>
            <p className="nw-eyebrow">Wealth · Calendar</p>
            <h1 data-testid="fincal-headline">
              {monthName(month)}: {billCount} {billCount === 1 ? 'bill' : 'bills'}, {payCount} {payCount === 1 ? 'payday' : 'paydays'}
            </h1>
            {status && (
              <span className="nw-updated" data-testid="fincal-status">
                {status}
              </span>
            )}
          </div>
          <div className="nw-head-right fc-head-right">
            {cal.status === 'ready' && (
              <button type="button" className="button button-ghost button-small" onClick={cal.refresh}>
                Refresh
              </button>
            )}
            <div className="fc-monthnav">
              <button type="button" className="icon-button" onClick={() => go(addMonths(month, -1))} aria-label="Previous month">
                <ArrowIcon dir="left" size={14} />
              </button>
              <select className="desk-month" value={month} onChange={(e) => go(e.target.value)} aria-label="Month">
                {options.map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
              <button type="button" className="icon-button" onClick={() => go(addMonths(month, 1))} aria-label="Next month">
                <ArrowIcon size={14} />
              </button>
            </div>
            <button type="button" className="button button-ghost button-small" onClick={() => go(thisMonth)} disabled={month === thisMonth}>
              Today
            </button>
          </div>
        </header>

        <div className="nw-grid fc-layout">
          <div className="nw-main">
            <section className="bl-card fc-card">
              <div className="fc-grid" role="grid" aria-label={label(month)} data-testid="fincal-grid" style={{ gridTemplateRows: `auto repeat(${weeks.length}, minmax(118px, auto))` }}>
                {DOW.map((d) => (
                  <div key={d} className="fc-dow" role="columnheader">
                    {d.toUpperCase()}
                  </div>
                ))}
                {weeks.flat().map((day) => {
                  const items = dayItems(day, ctx)
                  const spent = !hidden.has('spending') && day.date <= today && day.spent > 0 ? day.spent : null
                  return (
                    <div key={day.date} className={`fc-day ${day.inMonth ? '' : 'is-out'} ${day.date === today ? 'is-today' : ''}`} role="gridcell" data-testid="fincal-day" data-day={day.date}>
                      <div className="fc-day-top">
                        <span className="fc-n">
                          {Number(day.date.slice(8))}
                          {day.date === today && <span className="visually-hidden"> · today</span>}
                        </span>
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
                        <button type="button" className="fc-more" onClick={() => setOpenDay(day.date)}>
                          +{items.length - MAX_IN_CELL + 1} more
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
              {nextRows.length ? (
                <ul className="fc-next-list">
                  {nextRows.map((it) => (
                    <li key={it.id}>
                      <span>
                        <small>{fromDateKey(it.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</small>
                        <span className="fc-next-name">
                          <i className={`fc-dot ${KIND_DOT[it.kind]}`} style={it.color ? { background: it.color } : undefined} aria-hidden="true" />
                          {it.kind === 'pay' ? it.text.replace(/^Payday · /, '') : it.text}
                        </span>
                      </span>
                      {it.amount != null && <b className={it.kind === 'pay' ? 'is-up' : ''}>{it.kind === 'pay' ? `+${money(it.amount)}` : money(it.amount)}</b>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sg-muted">No bills or paydays in the next 7 days.</p>
              )}
            </section>
            <aside className="bl-card fc-show" aria-label="Calendars">
              <h2 className="nw-card-title">Show</h2>
              {side}
            </aside>
          </div>
        </div>

        {openDay && (
          <Modal title={longDay(openDay)} onClose={() => setOpenDay(null)} labelledBy="fincal-day-title">
            <DayList day={weeks.flat().find((d) => d.date === openDay)} ctx={ctx} today={today} />
          </Modal>
        )}
      </div>
    )
  }

  return (
    <div className={`view fincal-view ${narrow ? '' : 'is-desk'}`}>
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
          {!narrow && status && (
            <span className="fc-status" data-testid="fincal-status">
              {status}
            </span>
          )}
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
        {narrow ? (
          <details className="card fc-side">
            <summary>Calendars</summary>
            {side}
          </details>
        ) : (
          <aside className="card fc-side" aria-label="Calendars">
            {side}
          </aside>
        )}

        <div className="fc-main">
          <div className="fc-grid" role="grid" aria-label={label(month)} data-testid="fincal-grid" style={{ gridTemplateRows: narrow ? `auto repeat(${weeks.length}, minmax(0, 1fr))` : `auto repeat(${weeks.length}, minmax(150px, auto))` }}>
            {DOW.map((d) => (
              <div key={d} className="fc-dow" role="columnheader">
                {narrow ? d[0] : d.toUpperCase()}
              </div>
            ))}
            {weeks.flat().map((day) => {
              const items = dayItems(day, ctx)
              const spent = !hidden.has('spending') && day.date <= today && day.spent > 0 ? day.spent : null
              const cls = `fc-day ${day.inMonth ? '' : 'is-out'} ${day.date === today ? 'is-today' : ''} ${narrow && picked === day.date ? 'is-picked' : ''}`
              const n = Number(day.date.slice(8))
              if (narrow)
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
              return (
                <div key={day.date} className={cls} role="gridcell" data-testid="fincal-day" data-day={day.date}>
                  <div className="fc-day-top">
                    <span className="fc-n">
                      {n}
                      {day.date === today ? ' · today' : ''}
                    </span>
                    {spent != null && <span className="fc-spent">{money(spent)} spent</span>}
                  </div>
                  {items.slice(0, items.length > MAX_IN_CELL ? MAX_IN_CELL - 1 : MAX_IN_CELL).map((it) => (
                    <Item key={it.key} it={it} />
                  ))}
                  {items.length > MAX_IN_CELL && (
                    <button type="button" className="fc-more" onClick={() => setOpenDay(day.date)}>
                      +{items.length - MAX_IN_CELL + 1} more
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          {narrow && (
            <section className="card fc-daylist" aria-label={longDay(picked)} data-testid="fincal-daylist">
              <h2 className="card-title">{longDay(picked)}</h2>
              <DayList day={weeks.flat().find((d) => d.date === picked)} ctx={ctx} today={today} />
            </section>
          )}
        </div>
      </div>

      {openDay && (
        <Modal title={longDay(openDay)} onClose={() => setOpenDay(null)} labelledBy="fincal-day-title">
          <DayList day={weeks.flat().find((d) => d.date === openDay)} ctx={ctx} today={today} />
        </Modal>
      )}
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
            {it.text}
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

