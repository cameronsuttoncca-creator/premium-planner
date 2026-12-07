// The computer Budget page for one month (Step 52), laid out like the design Cameron chose:
// a navy "left to spend" panel with the pace of everyday spending, everyday envelopes,
// bills & fixed costs, categories not planned yet, and this month's spending down the right.
// An "Envelopes | Calendar" switch shows the month as a calendar instead.
// The header row, month picker and links live in Budget.jsx (BudgetView).

import { useState } from 'react'
import { budgetMonth } from '../lib/budget'
import { budgetHeadline, envelopes, everydayPace, fixedCosts, monthCalendar, monthPosition, notPlanned, spendingByDay, worthKnowing } from '../lib/budgetDesk'
import { money, monthName } from '../lib/dashMoney'
import { fromDateKey } from '../lib/dates'
import { parseAmount } from '../lib/money'

const dayLabel = (key) => {
  const d = fromDateKey(key)
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`
}
const shortDate = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const TAGS = { ok: 'On track', near: 'Near limit', over: 'Over', untouched: 'Untouched', unbudgeted: 'No plan' }

// ---------- The navy panel ----------

function PaceChart({ pace, today }) {
  const W = 520
  const H = 190
  const top = Math.max(pace.planned, pace.spent, 1) * 1.08
  const step = top > 2000 ? 1000 : top > 800 ? 400 : top > 400 ? 200 : top > 100 ? 50 : 20
  const ticks = []
  for (let v = 0; v <= top; v += step) ticks.push(v)
  const x = (day) => 40 + ((day - 1) / Math.max(1, pace.total - 1)) * (W - 50)
  const y = (v) => 160 - (v / top) * 140
  const last = pace.days.at(-1)
  const line = pace.days.map((d, i) => `${i ? 'L' : 'M'}${x(d.day).toFixed(1)} ${y(d.total).toFixed(1)}`).join(' ')
  const big = pace.biggest && pace.days.find((d) => d.day === pace.biggest.day)
  const labelLeft = last && x(last.day) > W * 0.6
  const month = today.slice(0, 7)
  return (
    <figure className="bd-pace">
      <figcaption className="bd-pace-head">
        <span>Everyday spending vs an even pace</span>
        <b>
          {money(pace.spent, true)} of {money(pace.planned, true)}
        </b>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Everyday spending ${money(pace.spent, true)} of ${money(pace.planned, true)}; an even pace would be ${money(pace.even, true)} by now`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1="40" x2={W} y1={y(t)} y2={y(t)} className="bd-grid" />
            <text x="0" y={y(t) + 4} className="bd-axis">
              {money(t, true)}
            </text>
          </g>
        ))}
        {[1, 8, 15, 22, pace.total].map((d) => (
          <text key={d} x={x(d)} y="182" className="bd-axis" textAnchor={d === 1 ? 'start' : d === pace.total ? 'end' : 'middle'}>
            {d === 1 ? `${monthName(month, 'short')} 1` : d}
          </text>
        ))}
        <line x1={x(1)} y1={y(0)} x2={x(pace.total)} y2={y(pace.planned)} className="bd-even" />
        {last && (
          <>
            {pace.days.length < pace.total && (
              <>
                <line x1={x(last.day)} x2={x(last.day)} y1="14" y2="166" className="bd-today" />
                <text x={x(last.day) + 4} y="12" className="bd-today-label">
                  today
                </text>
              </>
            )}
            <path d={line} className="bd-line" />
            {big && big.day !== last.day && <circle cx={x(big.day)} cy={y(big.total)} r="4" className="bd-big" />}
            <circle cx={x(last.day)} cy={y(last.total)} r="4.5" className="bd-dot" />
            <text x={x(last.day) + (labelLeft ? -12 : 12)} y={Math.max(30, y(last.total) - 10)} className="bd-note" textAnchor={labelLeft ? 'end' : 'start'}>
              {money(last.total, true)} spent
            </text>
            {pace.biggest && (
              <text x={x(last.day) + (labelLeft ? -12 : 12)} y={Math.max(30, y(last.total) - 10) + 16} className="bd-note-gold" textAnchor={labelLeft ? 'end' : 'start'}>
                {shortDate(`${month}-${String(pace.biggest.day).padStart(2, '0')}`)}: {pace.biggest.category.toLowerCase()} {money(pace.biggest.amount)}
              </text>
            )}
            {pace.days.length < pace.total && (
              <text x={x(Math.min(pace.total, last.day + 2))} y="152" className="bd-note-even">
                even pace would be {money(pace.even, true)}
              </text>
            )}
          </>
        )}
      </svg>
    </figure>
  )
}

function Hero({ m, head, pace, pos, today }) {
  const name = monthName(m.month)
  const over = head.left < 0
  const title = pos.when === 'past' ? (over ? `Over plan in ${name}` : `Left over in ${name}`) : over ? `Over plan in ${name}` : `Left to spend in ${name}`
  return (
    <section className="bd-hero" aria-label={title} data-testid="budget-hero">
      <div>
        <p className="bd-eyebrow">{title}</p>
        <p className="bd-big" data-testid="stat-remaining">
          {money(Math.abs(head.left), true)}
        </p>
        <p className="bd-sub" data-testid="budget-hero-sub">
          of {money(head.planned, true)} planned · {money(head.spent, true)} spent{pos.when === 'current' ? ' so far' : ''}
        </p>
        <div className="bd-split">
          <div>
            <b>{money(head.billsLeft, true)}</b>
            <span>Bills still to come</span>
          </div>
          <div>
            <b>{money(head.everydayLeft, true)}</b>
            <span>Everyday money left</span>
          </div>
          {head.perDay != null && pos.when !== 'past' && (
            <div data-testid="budget-per-day">
              <b>{money(head.perDay)}</b>
              <span>
                a day for {head.daysLeft} {head.daysLeft === 1 ? 'day' : 'days'}
              </span>
            </div>
          )}
        </div>
      </div>
      {pos.when === 'future' ? (
        <p className="bd-sub bd-pace-empty">The pace of everyday spending shows here once {name} starts.</p>
      ) : head.everydayPlanned > 0 ? (
        <PaceChart pace={pace} today={pos.when === 'current' ? today : `${m.month}-${pos.total}`} />
      ) : (
        <p className="bd-sub bd-pace-empty">Plan your everyday categories (Edit plan) to see your pace here.</p>
      )}
    </section>
  )
}

// ---------- Envelopes ----------

function Envelope({ e, onShowCategory }) {
  const of =
    e.status === 'unbudgeted'
      ? `${money(e.spent, true)} spent · no plan`
      : e.status === 'over'
      ? `over · ${money(e.spent, true)} of ${money(e.planned, true)}`
      : `left of ${money(e.planned, true)} · ${e.spent > 0 ? `${money(e.spent, true)} spent` : 'nothing yet'}`
  let foot
  if (e.mostly)
    foot = (
      <>
        Mostly: <b>{e.mostly.name}</b> ×{e.mostly.count}
        <br />
        {money(e.mostly.total, true)} there
      </>
    )
  else if (e.last)
    foot = (
      <>
        Last: <b>{e.last.description || 'No description'}</b> · {shortDate(e.last.date)}
        <br />
        {[e.last.notes, e.lastMonth ? `last month ${money(e.lastMonth, true)}` : ''].filter(Boolean).join(' · ') || ' '}
      </>
    )
  else
    foot = (
      <>
        Last month: <b>{e.lastMonth ? money(e.lastMonth, true) : 'nothing'}</b>
        <br />
      </>
    )
  const tone = e.status === 'near' || e.status === 'over' || e.status === 'unbudgeted' ? 'is-low' : ''
  return (
    <article className={`bd-env ${tone}`} data-testid="budget-envelope" data-status={e.status} aria-label={e.name}>
      <svg className="bd-flap" viewBox="0 0 100 42" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0 L50 38 L100 0" />
      </svg>
      <span className="bd-fill" style={{ height: `${Math.round(e.fill * 100)}%` }} aria-hidden="true" />
      <div className="bd-env-name">
        <button type="button" className="bd-plain" onClick={() => onShowCategory(e.name)} title="Show its transactions">
          {e.name}
        </button>
        <span className={`bd-tag is-${e.status}`}>{TAGS[e.status]}</span>
      </div>
      <p className="bd-env-left">{e.status === 'unbudgeted' ? money(e.spent, true) : money(Math.abs(e.left), true)}</p>
      <p className="bd-env-of">{of}</p>
      <p className="bd-env-foot">{foot}</p>
    </article>
  )
}

// ---------- Bills & fixed costs ----------

function billLine(row) {
  if (!row.bills.length) return row.lastPlace ?? ''
  const names = [...new Set(row.bills.map((b) => b.name))]
  if (names.length === 1) {
    const b = row.bills[0]
    return `${b.name} · ${b.autopay ? 'autopay' : 'pay by hand'}`
  }
  if (names.length === 2)
    return names
      .map((n) => {
        const b = row.bills.find((x) => x.name === n)
        return `${n} ${b.amount != null ? money(b.amount) : ''} (${dayLabel(b.date)})`.replace('  ', ' ')
      })
      .join(' · ')
  return names.join(' · ')
}

function dueLine(row) {
  if (row.paid) return row.paidOn ? `Paid ${shortDate(row.paidOn)}` : 'Paid'
  const open = row.bills.filter((b) => !b.paid)
  if (!open.length) return '—'
  if (open.length === 1) return dayLabel(open[0].date)
  if (open.length === 2) return '2 payments'
  return `${shortDate(open[0].date)} – ${Number(open.at(-1).date.slice(8))}`
}

function FixedCosts({ fc, onShowCategory }) {
  if (!fc.rows.length) return <p className="dash-empty">No fixed costs planned this month. Use Edit plan to add them.</p>
  return (
    <ul className="bd-bills" data-testid="budget-fixed">
      {fc.rows.map((r) => (
        <li key={r.id} className={r.paid ? 'is-paid' : undefined} data-testid="budget-fixed-row">
          <span className={`bd-check ${r.paid ? 'is-on' : ''}`} role="img" aria-label={r.paid ? 'Paid' : 'Not paid yet'}>
            {r.paid ? '✓' : ''}
          </span>
          <span className="bd-bill-name">
            <button type="button" className="bd-plain" onClick={() => onShowCategory(r.name)}>
              {r.name}
            </button>
            <small>{billLine(r)}</small>
          </span>
          <span className="bd-meter" aria-hidden="true">
            <i style={{ width: `${Math.round(r.progress * 100)}%` }} />
          </span>
          <span className="bd-due">{dueLine(r)}</span>
          <span className="bd-amt">{money(r.amount)}</span>
        </li>
      ))}
    </ul>
  )
}

// ---------- Not planned ----------

function PlanChip({ row, onSetPlanned }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  if (!open)
    return (
      <button type="button" className="bd-chip" onClick={() => setOpen(true)} aria-label={`Plan ${row.name}`}>
        <b>+</b>
        {row.name}
      </button>
    )
  const save = () => {
    const n = parseAmount(value)
    if (n != null && !Number.isNaN(n) && n > 0) onSetPlanned(row.id, n)
    setOpen(false)
  }
  return (
    <form
      className="bd-chip is-open"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <span>{row.name}</span>
      <span aria-hidden="true">$</span>
      <input
        autoFocus
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        onBlur={save}
        aria-label={`Planned for ${row.name}`}
        placeholder="0"
      />
    </form>
  )
}

// ---------- Calendar ----------

function Calendar({ weeks, today, perDay, picked, onPick }) {
  return (
    <div className="bd-cal-wrap">
      <div className="bd-cal" role="grid" aria-label="Spending by day" data-testid="budget-calendar">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="bd-cal-h" role="columnheader">
            {d}
          </div>
        ))}
        {weeks.flat().map((d) => {
          if (!d.inMonth) return <div key={d.date} className="bd-cal-d is-out" aria-hidden="true" />
          const future = d.date > today
          const heat = d.spent > 0 ? Math.min(1, d.spent / 150) : 0
          return (
            <button
              type="button"
              key={d.date}
              className={`bd-cal-d ${d.date === today ? 'is-today' : ''} ${future ? 'is-future' : ''} ${picked === d.date ? 'is-picked' : ''}`}
              onClick={() => onPick(picked === d.date ? null : d.date)}
              aria-pressed={picked === d.date}
              aria-label={`${fromDateKey(d.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}: ${future ? 'not yet' : `${money(d.spent)} spent`}${d.bills.length ? `, ${d.bills.map((b) => b.name).join(', ')}` : ''}`}
              data-testid="budget-cal-day"
              data-day={d.date}
            >
              <span className="bd-cal-n">
                {Number(d.date.slice(8))}
                {d.date === today ? ' · today' : ''}
              </span>
              {future ? perDay != null && <span className="bd-cal-allow">{money(perDay)}</span> : <span className="bd-cal-amt">{money(d.spent)}</span>}
              {d.bills.slice(0, 2).map((b, i) => (
                <span key={i} className={`bd-pill ${b.paid ? 'is-paid' : b.autopay ? '' : 'is-hand'}`}>
                  {b.paid ? '✓ ' : ''}
                  {b.name}
                  {b.amount != null ? ` ${money(b.amount, b.amount >= 100)}` : ''}
                </span>
              ))}
              {d.bills.length > 2 && <span className="bd-pill">+{d.bills.length - 2} more</span>}
              {heat > 0 && <span className="bd-heat" style={{ opacity: 0.25 + 0.75 * heat }} aria-hidden="true" />}
            </button>
          )
        })}
      </div>
      <p className="bd-legend">
        <span>
          <i className="is-heat" />
          Spent that day (darker = more)
        </span>
        <span>
          <i className="is-bill" />
          Bill due (autopay)
        </span>
        <span>
          <i className="is-hand" />
          Pay by hand
        </span>
        <span>
          <i className="is-paid" />
          Paid
        </span>
        {perDay != null && <span>Grey amounts: what you can spend each day</span>}
      </p>
    </div>
  )
}

// ---------- This month's spending ----------

function SpendingRail({ days, picked, onClearPick, onShowAll, note }) {
  const shown = picked ? days.filter((d) => d.date === picked) : days.slice(0, 8)
  return (
    <aside className="bd-rail" aria-label="This month’s spending">
      <div className="bd-rail-card">
        <h2>
          This month’s spending
          {picked ? (
            <button type="button" className="desk-link" onClick={onClearPick}>
              Show all
            </button>
          ) : (
            <button type="button" className="desk-link" onClick={onShowAll} aria-label="All transactions">
              All
            </button>
          )}
        </h2>
        {shown.length === 0 && <p className="dash-empty">{picked ? 'Nothing spent that day.' : 'No spending yet this month.'}</p>}
        {shown.map((d) => (
          <section key={d.date} className="bd-day" data-testid="budget-day">
            <h3>
              {dayLabel(d.date)}
              <span>{money(d.total)}</span>
            </h3>
            {d.items.map((t, i) => (
              <div key={i} className="bd-tx">
                <span>
                  {t.description || 'No description'}
                  <small>{[t.category, t.notes].filter(Boolean).join(' · ')}</small>
                </span>
                <b className={t.amount > 0 ? 'tone-up' : undefined}>{t.amount > 0 ? `+${money(t.amount)}` : money(t.amount)}</b>
              </div>
            ))}
          </section>
        ))}
        {!picked && days.length > shown.length && (
          <button type="button" className="bd-more" onClick={onShowAll}>
            See all {days.reduce((c, d) => c + d.items.length, 0)} this month
          </button>
        )}
        {note && (
          <div className="bd-note-card" data-testid="budget-note">
            <p className="bd-eyebrow">Worth knowing</p>
            <p>{note}</p>
          </div>
        )}
      </div>
    </aside>
  )
}

// ---------- The page ----------

export function BudgetDesk({ budget, bills, month, today, onSetPlanned, onShowCategory, onShowTransactions }) {
  const [mode, setMode] = useState('envelopes')
  const [picked, setPicked] = useState(null)
  const m = budgetMonth(budget, month)
  const pos = monthPosition(month, today)
  const head = budgetHeadline(m, today)
  const pace = everydayPace(m, budget.transactions, today)
  const envs = envelopes(m, budget.transactions)
  const fc = fixedCosts(m, bills, budget.transactions, today)
  const open = notPlanned(m)
  const days = spendingByDay(budget.transactions, month)
  const note = worthKnowing(budget, month, today)
  const pickedDay = picked && picked.slice(0, 7) === month ? picked : null
  return (
    <div className="bd">
      <Hero m={m} head={head} pace={pace} pos={pos} today={today} />
      <div className="bd-row">
        <div className="bd-main">
          {mode === 'calendar' ? (
            <>
              <h2 className="bd-h2">
                {monthName(month)}, day by day <small>Click a day to see what was spent</small>
                <div className="view-switch bd-switch" role="group" aria-label="Budget view">
                  <button type="button" aria-pressed={mode === 'envelopes'} onClick={() => setMode('envelopes')}>
                    Envelopes
                  </button>
                  <button type="button" aria-pressed={mode === 'calendar'} onClick={() => setMode('calendar')}>
                    Calendar
                  </button>
                </div>
              </h2>
              <Calendar weeks={monthCalendar(month, budget.transactions, bills, today)} today={today} perDay={pos.when === 'current' ? head.perDay : null} picked={pickedDay} onPick={setPicked} />
            </>
          ) : (
            <>
              <h2 className="bd-h2">
                Everyday envelopes <small>What’s left in each, filled to scale</small>
                <div className="view-switch bd-switch" role="group" aria-label="Budget view">
                  <button type="button" aria-pressed={mode === 'envelopes'} onClick={() => setMode('envelopes')}>
                    Envelopes
                  </button>
                  <button type="button" aria-pressed={mode === 'calendar'} onClick={() => setMode('calendar')}>
                    Calendar
                  </button>
                </div>
              </h2>
              {envs.length ? (
                <div className="bd-envs" data-testid="budget-envelopes">
                  {envs.map((e) => (
                    <Envelope key={e.id} e={e} onShowCategory={onShowCategory} />
                  ))}
                </div>
              ) : (
                <p className="dash-empty bd-gap">No everyday categories planned for {monthName(month)}. Use Edit plan, or a + button below.</p>
              )}
              <h2 className="bd-h2">
                Bills &amp; fixed costs{' '}
                <small data-testid="budget-fixed-summary">
                  {fc.paidCount} of {fc.rows.length} paid · {money(fc.spent, true)} of {money(fc.planned, true)}
                </small>
              </h2>
              <FixedCosts fc={fc} onShowCategory={onShowCategory} />
              {open.length > 0 && (
                <>
                  <h2 className="bd-h2 is-small">
                    Not planned this month <small>Click one to give it a plan</small>
                  </h2>
                  <div className="bd-chips" data-testid="budget-not-planned">
                    {open.map((r) => (
                      <PlanChip key={r.id} row={r} onSetPlanned={onSetPlanned} />
                    ))}
                  </div>
                </>
              )}
              {!m.hasData && budget.transactions.length > 0 && <p className="field-hint">No transactions for {monthName(month)} yet.</p>}
            </>
          )}
        </div>
        <SpendingRail days={days} picked={pickedDay} onClearPick={() => setPicked(null)} onShowAll={onShowTransactions} note={note} />
      </div>
    </div>
  )
}
