// The computer Dashboard (Steps 49–51), laid out like a private-bank statement: four headline
// numbers, Profit & loss, Where it went, the adviser's note above Goals, Bills to pay,
// the Statement and Today's agenda. Everything fits on one screen (see DeskDashboard).

import { useLayoutEffect, useRef, useState } from 'react'
import { budgetAlerts } from '../lib/budget'
import { niceTicks } from '../lib/chart'
import { goalProgress, money, monthName, parseMonthLabel, topSpending } from '../lib/dashMoney'
import { daysBetween } from '../lib/dates'
import { formatMoney } from '../lib/money'

const plus = (n) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n), { whole: true })}`
const keyDate = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d || 1)
}
const shortK = (n) => {
  const a = Math.abs(n)
  if (a >= 1000) return `$${Math.round(a / 100) / 10}k`
  return `$${Math.round(a)}`
}

/** A card with a serif title and a small gold link (or label) in the top right. */
export function Panel({ title, label, link, onLink, linkLabel, className = '', testId, children }) {
  return (
    <section className={`desk-card ${className}`} aria-label={label ?? title} data-testid={testId}>
      {title && (
        <header className="desk-card-head">
          <h2>{title}</h2>
          {link && (
            <button type="button" className="desk-link" onClick={onLink} aria-label={linkLabel}>
              {link}
            </button>
          )}
        </header>
      )}
      <div className="desk-card-body">{children}</div>
    </section>
  )
}

// ---------- Headline numbers ----------

function Headline({ label, value, cents, caption, dark, testId }) {
  return (
    <section className={`desk-card desk-kpi${dark ? ' is-dark' : ''}`} aria-label={label} data-testid={testId}>
      <p className="desk-eyebrow">{label}</p>
      <p className="desk-kpi-value">
        {value}
        {cents && <span className="desk-kpi-cents">{cents}</span>}
      </p>
      <p className="desk-kpi-caption">{caption}</p>
    </section>
  )
}

const splitCents = (n) => {
  const text = money(n)
  const dot = text.lastIndexOf('.')
  return dot < 0 ? [text, null] : [text.slice(0, dot), text.slice(dot)]
}

export function NetWorthKpi({ netWorth, change }) {
  if (netWorth?.netWorth == null)
    return <Headline dark label="Net worth" value="—" caption="Connect your spreadsheet on the Budget page" testId="dash-net-worth" />
  const [value, cents] = splitCents(netWorth.netWorth)
  let caption = 'From your spreadsheet'
  if (change) {
    const opening = netWorth.netWorth - change.change
    const pct = opening ? Math.abs((change.change / Math.abs(opening)) * 100) : null
    const key = parseMonthLabel(change.since)
    caption = (
      <>
        <span className={change.change < 0 ? 'tone-down' : 'tone-up'}>
          {change.change < 0 ? '▼' : '▲'} {money(Math.abs(change.change), true)}
          {pct != null && ` (${pct.toFixed(1)}%)`}
        </span>{' '}
        · since {key ? monthName(key) : change.since}
      </>
    )
  }
  return <Headline dark label="Net worth" value={value} cents={cents} caption={caption} testId="dash-net-worth" />
}

export function IncomeKpi({ summary, before, current }) {
  return (
    <Headline
      label="Income"
      value={money(summary.income)}
      caption={`${current ? 'So far in' : 'In'} ${monthName(summary.month)} · ${monthName(before.month, 'short')} was ${money(before.income, true)}`}
      testId="dash-income"
    />
  )
}

export function SpendingKpi({ summary }) {
  return (
    <Headline
      label="Spending"
      value={money(summary.spent)}
      caption={summary.planned ? `${summary.percent}% of ${money(summary.planned, true)} budget` : `No budget for ${monthName(summary.month)}`}
      testId="dash-spent"
    />
  )
}

export function BillsKpi({ stillToPay, dueSoon }) {
  return (
    <Headline
      label="Bills to pay"
      value={money(stillToPay)}
      caption={<span className={dueSoon ? 'tone-warning' : undefined}>{dueSoon === 0 ? 'Nothing due in the next 14 days' : `${dueSoon} due in the next 14 days`}</span>}
      testId="dash-bills-due"
    />
  )
}

// ---------- Profit & loss ----------

export function ProfitLoss({ summary, months, current }) {
  if (!summary.hasData && !months.length) return <p className="dash-empty">No transactions for {monthName(summary.month)} yet.</p>
  const max = Math.max(summary.income, summary.spent, 1)
  const rate = summary.income > 0 ? Math.round((summary.net / summary.income) * 100) : null
  return (
    <>
      <div className="desk-pl" data-testid="dash-pl">
        {[
          { label: 'Income', value: summary.income, kind: 'income' },
          { label: 'Spending', value: summary.spent, kind: 'spending' },
        ].map((r) => (
          <div key={r.kind} className="desk-pl-row">
            <span>{r.label}</span>
            <span className="desk-pl-track" aria-hidden="true">
              <span className={`desk-pl-fill is-${r.kind}`} style={{ width: `${Math.max(0, (r.value / max) * 100)}%` }} />
            </span>
            <b>{money(r.value)}</b>
          </div>
        ))}
        <div className="desk-pl-row is-net">
          <b>Net</b>
          <span className="desk-muted">{rate != null && `${rate}% savings rate`}</span>
          <b className={summary.net < 0 ? 'tone-down' : 'tone-up'} data-testid="dash-pl-net">
            {money(summary.net)}
          </b>
        </div>
      </div>
      {months.length > 1 ? (
        <TrendLines months={months} current={current} />
      ) : (
        <p className="desk-trend-wait">A line of the last 6 months shows here once you have two months of transactions.</p>
      )}
    </>
  )
}

/** Income (solid navy, shaded) and spending (dashed gold), month by month. */
export function TrendLines({ months, current }) {
  const W = 600
  const H = 120
  const values = months.flatMap((m) => [m.income, m.spending])
  const ticks = niceTicks(0, Math.max(1, ...values), 2).filter((t) => t > 0)
  const top = Math.max(1, ...ticks) * 1.08
  const x = (i) => 12 + (i / Math.max(1, months.length - 1)) * (W - 24)
  const y = (v) => H - (v / top) * H
  const line = (key) => months.map((m, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(m[key]).toFixed(1)}`).join(' ')
  const last = months.length - 1
  const [hover, setHover] = useState(null) // Step 81: the month the pointer (or keyboard) is on
  const pct = (v, total) => `${(v / total) * 100}%`
  const hm = hover != null ? months[hover] : null
  return (
    <figure className="desk-trend">
      <div className="desk-trend-plot">
        {ticks.map((t) => (
          <span key={t} className="desk-trend-tick" style={{ top: `${(1 - t / top) * 100}%` }} aria-hidden="true">
            {shortK(t)}
          </span>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="desk-trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="desk-trend-stop" stopOpacity="0.14" />
              <stop offset="1" className="desk-trend-stop" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} className="desk-trend-grid" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1="0" x2={W} y1={H} y2={H} className="desk-trend-grid" vectorEffect="non-scaling-stroke" />
          <path d={`${line('income')} L${x(last)} ${H} L${x(0)} ${H} Z`} fill="url(#desk-trend-fill)" />
          <path d={line('spending')} className="desk-trend-line is-spending" vectorEffect="non-scaling-stroke" />
          <path d={line('income')} className="desk-trend-line is-income" vectorEffect="non-scaling-stroke" />
        </svg>
        {hm ? (
          <>
            <span className="desk-trend-guide" style={{ left: pct(x(hover), W) }} aria-hidden="true" />
            <span className="desk-trend-dot" style={{ left: pct(x(hover), W), top: pct(y(hm.income), H) }} aria-hidden="true" />
            <span className="desk-trend-dot is-spending" style={{ left: pct(x(hover), W), top: pct(y(hm.spending), H) }} aria-hidden="true" />
            <span className={`desk-trend-tip ${hover > last / 2 ? 'is-left' : ''}`} style={{ left: pct(x(hover), W), top: pct(Math.min(y(hm.income), y(hm.spending)), H) }} data-testid="dash-pl-tip">
              <b>{hover === last && current ? `${hm.month} so far` : hm.month}</b>
              <span>Income {money(hm.income)}</span>
              <span>Spending {money(hm.spending)}</span>
              <span className={hm.income - hm.spending < 0 ? 'tone-down' : 'tone-up'}>Net {money(hm.income - hm.spending)}</span>
            </span>
          </>
        ) : (
          <span className="desk-trend-dot" style={{ left: pct(x(last), W), top: pct(y(months[last].income), H) }} aria-hidden="true" />
        )}
        <div className="desk-trend-hits" onMouseLeave={() => setHover(null)}>
          {months.map((m, i) => (
            <button
              key={m.key}
              type="button"
              className="desk-trend-hit"
              style={{ left: pct(i === 0 ? 0 : (x(i - 1) + x(i)) / 2, W), right: pct(W - (i === last ? W : (x(i) + x(i + 1)) / 2), W) }}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${m.month}: income ${money(m.income)}, spending ${money(m.spending)}`}
              data-testid="dash-pl-hit"
            />
          ))}
        </div>
      </div>
      <div className="desk-trend-months" aria-hidden="true">
        {months.map((m, i) => (
          <span key={m.key}>{i === last && current ? `${m.month} so far` : m.month}</span>
        ))}
      </div>
      <figcaption className="desk-trend-legend">
        <span className="desk-key is-income" aria-hidden="true">
          ━
        </span>{' '}
        Income{' '}
        <span className="desk-key is-spending" aria-hidden="true">
          ┅
        </span>{' '}
        Spending · last {months.length} months
      </figcaption>
      <table className="visually-hidden">
        <caption>Income and spending, last {months.length} months</caption>
        <tbody>
          {months.map((m) => (
            <tr key={m.key}>
              <th scope="row">{m.month}</th>
              <td>Income {money(m.income)}</td>
              <td>Spending {money(m.spending)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

// ---------- Where it went ----------

export function WhereItWent({ summary }) {
  const top = topSpending(summary)
  if (!top.length) return <p className="dash-empty">No spending in {monthName(summary.month)} yet.</p>
  const alerts = new Map(budgetAlerts(summary).map((r) => [r.name, r.status]))
  const total = top.reduce((c, t) => c + t.spent, 0)
  let start = 0
  const arcs = top.map((t, i) => {
    const size = (t.spent / total) * 100
    const arc = { key: t.name, cls: t.other ? 'is-other' : `is-${i + 1}`, dash: `${size} ${100 - size}`, offset: 25 - start }
    start += size
    return arc
  })
  return (
    <>
      <div className="desk-ring" role="img" aria-label={`Spending in ${monthName(summary.month)}: ${top.map((t) => `${t.name} ${money(t.spent, true)}`).join(', ')}`}>
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <circle cx="21" cy="21" r="15.9" className="desk-ring-track" />
          {arcs.map((a) => (
            <circle key={a.key} cx="21" cy="21" r="15.9" pathLength="100" className={`desk-ring-arc ${a.cls}`} strokeDasharray={a.dash} strokeDashoffset={a.offset} />
          ))}
        </svg>
        <span className="desk-ring-total" data-testid="dash-where-total">
          {money(summary.spent, true)}
        </span>
      </div>
      <ul className="desk-legend">
        {top.map((t, i) => {
          const status = alerts.get(t.name)
          return (
            <li key={t.name} data-testid="dash-where-row">
              <span className={`desk-swatch ${t.other ? 'is-other' : `is-${i + 1}`}`} aria-hidden="true" />
              <span className="desk-legend-name">
                {t.name}
                {status === 'near' && <span className="desk-flag is-near"> · near limit</span>}
                {status === 'over' && <span className="desk-flag is-over"> · over</span>}
              </span>
              <b>{money(t.spent)}</b>
            </li>
          )
        })}
      </ul>
    </>
  )
}

// ---------- Adviser's note and Goals ----------

export function AdviserNote({ line }) {
  return (
    <section className="desk-card desk-adviser is-dark" aria-label="Adviser's note" data-testid="dash-adviser">
      <p className="desk-eyebrow">Adviser&rsquo;s note</p>
      <p className="desk-adviser-text">
        {line ? <>&ldquo;{line}&rdquo;</> : 'Your spreadsheet’s Financial insights show here, one a day, once it’s connected on the Budget page.'}
      </p>
    </section>
  )
}

/** Hides the goals that don't fit fully in the list's height (Step 53: up to 5, as many as there's room for). */
function useFitGoals(ref, count) {
  useLayoutEffect(() => {
    const ul = ref.current
    if (!ul) return
    const fit = () => {
      const items = [...ul.children]
      items.forEach((li) => (li.hidden = false))
      ul.style.gap = '' // measure with the goals packed at the top
      const room = ul.clientHeight
      if (!room) return
      items.forEach((li, i) => {
        if (i > 0 && li.offsetTop + li.offsetHeight > room + 1) li.hidden = true
      })
      // Then spread the ones shown down the card, at most 28 px apart, so a short list stays together.
      const shown = items.filter((li) => !li.hidden)
      if (shown.length > 1) {
        const used = shown.reduce((c, li) => c + li.offsetHeight, 0)
        const gap = Math.min(28, Math.max(12, (room - used) / (shown.length - 1)))
        ul.style.gap = `${Math.floor(gap)}px`
      }
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(fit)
    ro.observe(ul)
    return () => ro.disconnect()
  }, [ref, count])
}

export function GoalsList({ goals }) {
  const list = goalProgress(goals, 5)
  const ref = useRef(null)
  useFitGoals(ref, list.length)
  if (!list.length) return <p className="dash-empty">Your savings goals show here once your spreadsheet is connected.</p>
  return (
    <ul className="desk-goals" ref={ref}>
      {list.map((g, i) => (
        <li key={g.name} data-testid="dash-goal">
          <div className="desk-goal-head">
            <b>{g.name}</b>
            <span>
              {money(g.saved, true)} / {money(g.target, true)}
            </span>
          </div>
          <div className="desk-goal-track" role="img" aria-label={`${g.name}: ${g.percent}% saved`}>
            <span className={i === 0 ? 'is-gold' : undefined} style={{ width: `${g.percent}%` }} />
          </div>
          <small className="desk-goal-note" data-testid="dash-goal-note">
            {[g.done ? 'Reached' : `${g.percent}% saved`, g.targetDate && !g.done ? `by ${g.targetDate}` : null, g.status && !g.done ? g.status : null]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </li>
      ))}
    </ul>
  )
}

// ---------- Bills to pay ----------

const STATUS = { overdue: 'Overdue', 'due-soon': 'Due soon', scheduled: 'Scheduled', paid: 'Paid' }
const dueDay = (key) => {
  const d = keyDate(key)
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`
}

export function BillsTable({ table, onOpen }) {
  if (!table.rows.length) return <p className="dash-empty">No bills this month.</p>
  return (
    <table className="desk-table" data-testid="dash-bill-table">
      <thead>
        <tr>
          <th scope="col">Bill</th>
          <th scope="col">Due</th>
          <th scope="col">Status</th>
          <th scope="col" className="is-num">
            Amount
          </th>
        </tr>
      </thead>
      <tbody>
        {table.rows.map((r) => (
          <tr key={r.id} data-testid="dash-bill-row">
            <td>
              <button type="button" className="desk-plain" onClick={onOpen}>
                {r.bill.name}
              </button>
            </td>
            <td>{dueDay(r.date)}</td>
            <td>
              <span className={`desk-st is-${r.status}`}>{STATUS[r.status]}</span>
            </td>
            <td className="is-num">{r.amount == null ? '—' : money(r.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colSpan={3}>
            Still to pay this month
          </th>
          <td className="is-num" data-testid="dash-still-to-pay">
            {money(table.stillToPay)}
          </td>
        </tr>
      </tfoot>
    </table>
  )
}

// ---------- Statement ----------

const monthEndLabel = (key) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m, 0).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
}

export function Statement({ statement, categories }) {
  if (!statement)
    return <p className="dash-empty">Your statement shows here once the spreadsheet&rsquo;s Net Worth Tracker has the month-ends it needs.</p>
  const s = statement
  const rows = [
    { label: 'Opening net worth', note: s.openingMonth ? monthEndLabel(s.openingMonth) : `End of ${s.since}`, value: money(s.opening, true), tone: 'strong' },
    { label: 'Income', note: s.current ? 'So far this month' : 'That month', value: plus(s.income), tone: 'up' },
    { label: 'Spending', note: `${categories} ${categories === 1 ? 'category' : 'categories'}`, value: plus(-s.spending), tone: 'down' },
    { label: 'Loans & balances', note: 'Paid down, updated', value: plus(s.other), tone: s.other < 0 ? 'down' : 'up' },
  ]
  return (
    <dl className="desk-statement" data-testid="dash-statement">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>
            {r.label}
            <small>{r.note}</small>
          </dt>
          <dd className={`tone-${r.tone}`}>{r.value}</dd>
        </div>
      ))}
      <div className="is-total">
        <dt>{s.current ? 'Net worth today' : 'Net worth at month-end'}</dt>
        <dd data-testid="dash-statement-total">{money(s.closing, true)}</dd>
      </div>
    </dl>
  )
}

// ---------- Today's agenda ----------

const tripFrom = (trip) => trip.notes?.match(/\bfrom ([A-Z][A-Za-z .'-]*?)(?:[.,;]|$)/)?.[1]

export function Agenda({ items, today, categoryLabel, onOpen }) {
  if (!items.length) return <p className="dash-empty">Nothing coming up this week.</p>
  return (
    <ul className="desk-agenda" data-testid="dash-agenda">
      {items.map((i) => {
        let sub = ''
        let when = i.when === today ? 'Today' : dueDay(i.when)
        let tone = i.when === today ? 'gold' : ''
        if (i.kind === 'task') sub = [categoryLabel(i.task.category), i.task.time && formatClock(i.task.time)].filter(Boolean).join(' · ')
        if (i.kind === 'routine') sub = i.steps.join(' · ')
        if (i.kind === 'date') sub = i.date.category || 'Important date'
        if (i.kind === 'bill') sub = `${i.amount == null ? 'No amount' : money(i.amount)} · not on autopay`
        if (i.kind === 'trip') {
          const start = keyDate(i.when).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          const from = tripFrom(i.trip)
          sub = [from ? `From ${from}` : i.trip.destination, start].filter(Boolean).join(' · ')
          const days = daysBetween(today, i.when)
          when = days <= 0 ? 'Now' : days === 1 ? '1 day' : `${days} days`
          tone = 'gold'
        }
        if (i.overdue) {
          when = 'Overdue'
          tone = 'red'
        }
        return (
          <li key={`${i.kind}:${i.id}`} data-testid="dash-agenda-item">
            <span className="desk-agenda-main">
              <button type="button" className="desk-plain desk-agenda-title" onClick={() => onOpen(i)}>
                {i.title}
              </button>
              {sub && <small>{sub}</small>}
            </span>
            <span className={`desk-agenda-when${tone ? ` is-${tone}` : ''}`}>{when}</span>
          </li>
        )
      })}
    </ul>
  )
}

const formatClock = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}
