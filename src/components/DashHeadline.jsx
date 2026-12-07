// The computer's Dashboard cards from Step 49, in the "statement" style: four headline
// numbers (Net worth, Income, Spending, Bills to pay), Profit & loss, Where it went
// (a ring of spending by category) and Goals with the adviser's note.

import { budgetAlerts } from '../lib/budget'
import { niceTicks, short } from '../lib/chart'
import { goalProgress, netWorthChange, percentChange, topSpending } from '../lib/dashMoney'
import { formatMoney } from '../lib/money'

const whole = (n) => formatMoney(n, { whole: true })
const monthName = (key, style = 'long') => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: style })
}
const signed = (n, fmt = whole) => `${n < 0 ? '▼' : '▲'} ${fmt(Math.abs(n))}`

/** A headline number: a small gold label, the number in large type, and one line under it. */
export function Headline({ label, value, cents, caption, tone, testId }) {
  return (
    <div className="dash-kpi" data-testid={testId}>
      <p className="dash-kpi-label">{label}</p>
      <p className="dash-kpi-value">
        {value}
        {cents && <span className="dash-kpi-cents">{cents}</span>}
      </p>
      {caption && <p className={`dash-kpi-caption${tone ? ` tone-${tone}` : ''}`}>{caption}</p>}
    </div>
  )
}

/** Splits "$1,234.56" into "$1,234" and ".56" so the cents can be smaller. */
const split = (amount) => {
  const text = formatMoney(amount)
  const dot = text.lastIndexOf('.')
  return dot < 0 ? [text, null] : [text.slice(0, dot), text.slice(dot)]
}

export function NetWorthHeadline({ netWorth }) {
  if (netWorth?.netWorth == null)
    return <Headline label="Net worth" value="—" caption="Connect your spreadsheet on the Budget page" testId="dash-net-worth" />
  const [value, cents] = split(netWorth.netWorth)
  const change = netWorthChange(netWorth)
  return (
    <Headline
      label="Net worth"
      value={value}
      cents={cents}
      tone={change ? (change.change < 0 ? 'down' : 'up') : undefined}
      caption={change ? `${signed(change.change)} since ${change.since}` : 'From your spreadsheet'}
      testId="dash-net-worth"
    />
  )
}

export function IncomeHeadline({ summary, lastMonth }) {
  const change = percentChange(summary.income, lastMonth.income)
  return (
    <Headline
      label="Income"
      value={formatMoney(summary.income)}
      tone={change == null ? undefined : change < 0 ? 'down' : 'up'}
      caption={change == null ? `In ${monthName(summary.month)}` : `${change < 0 ? '▼' : '▲'} ${Math.abs(change)}% vs ${monthName(lastMonth.month)}`}
      testId="dash-income"
    />
  )
}

export function SpendingHeadline({ summary }) {
  return (
    <Headline
      label="Spending"
      value={formatMoney(summary.spent)}
      tone={summary.percent > 100 ? 'danger' : undefined}
      caption={summary.planned ? `${summary.percent}% of ${whole(summary.planned)} budget` : `No budget for ${monthName(summary.month)}`}
      testId="dash-spent"
    />
  )
}

export function BillsHeadline({ total, count, hasMissing }) {
  return (
    <Headline
      label="Bills to pay"
      value={formatMoney(total)}
      tone={count ? 'warning' : undefined}
      caption={count === 0 ? 'Nothing due in the next 14 days' : `${count} due in the next 14 days${hasMissing ? ' (some have no amount)' : ''}`}
      testId="dash-bills-due"
    />
  )
}

/** Income and spending as two bars with the net under them, then a line chart of the last few months. */
export function ProfitLoss({ summary, months }) {
  if (!summary.hasData && !months.length) return <p className="dash-empty">No transactions for {monthName(summary.month)} yet.</p>
  const max = Math.max(summary.income, summary.spent, 1)
  const rows = [
    { label: 'Income', value: summary.income, kind: 'income' },
    { label: 'Spending', value: summary.spent, kind: 'spending' },
  ]
  return (
    <>
      <div className="dash-pl" data-testid="dash-pl">
        {rows.map((r) => (
          <div key={r.kind} className="dash-pl-row">
            <span className="dash-pl-label">{r.label}</span>
            <span className="dash-pl-track" aria-hidden="true">
              <span className={`dash-pl-fill is-${r.kind}`} style={{ width: `${Math.max(0, (r.value / max) * 100)}%` }} />
            </span>
            <span className="dash-pl-amount">{formatMoney(r.value)}</span>
          </div>
        ))}
        <div className="dash-pl-row is-net">
          <span className="dash-pl-label">Net</span>
          <span />
          <span className={`dash-pl-amount ${summary.net < 0 ? 'tone-danger' : 'tone-up'}`} data-testid="dash-pl-net">
            {formatMoney(summary.net)}
          </span>
        </div>
      </div>
      {months.length > 1 ? (
        <TrendLines months={months} />
      ) : (
        <p className="dash-sub dash-trend-wait">A line of the last 6 months shows here once you have two months of transactions.</p>
      )}
    </>
  )
}

/** Income (solid navy) and spending (dashed gold) over the last few months. */
export function TrendLines({ months }) {
  const W = 600
  const H = 130
  const values = months.flatMap((m) => [m.income, m.spending])
  const ticks = niceTicks(0, Math.max(1, ...values), 2)
  const top = ticks.at(-1)
  const x = (i) => (months.length === 1 ? W / 2 : (i / (months.length - 1)) * W)
  const y = (v) => H - (v / top) * H
  const line = (key) => months.map((m, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(m[key]).toFixed(1)}`).join(' ')
  return (
    <figure className="dash-trend">
      <div className="dash-trend-plot">
        {ticks.map((t) => (
          <span key={t} className="dash-trend-tick" style={{ top: `${(1 - t / top) * 100}%` }} aria-hidden="true">
            {short(t)}
          </span>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {ticks.map((t) => (
            <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} className="dash-trend-grid" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`${line('income')} L${W} ${H} L0 ${H} Z`} className="dash-trend-area" />
          <path d={line('income')} className="dash-trend-line is-income" vectorEffect="non-scaling-stroke" />
          <path d={line('spending')} className="dash-trend-line is-spending" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <div className="dash-trend-months" aria-hidden="true">
        {months.map((m) => (
          <span key={m.key}>{m.month}</span>
        ))}
      </div>
      <figcaption className="dash-trend-legend">
        <span className="dash-key is-income" aria-hidden="true" /> Income <span className="dash-key is-spending" aria-hidden="true" /> Spending
        <span className="dash-trend-span">Last {months.length} months</span>
      </figcaption>
      <table className="visually-hidden">
        <caption>Income and spending, last {months.length} months</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Income</th>
            <th scope="col">Spending</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.key}>
              <th scope="row">{m.month}</th>
              <td>{formatMoney(m.income)}</td>
              <td>{formatMoney(m.spending)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

/** Spending by category as a ring, with the total in the middle and a list beside it. */
export function WhereItWent({ summary }) {
  const top = topSpending(summary)
  if (!top.length) return <p className="dash-empty">No spending in {monthName(summary.month)} yet.</p>
  const over = new Set(budgetAlerts(summary).filter((r) => r.status === 'over').map((r) => r.name))
  const total = top.reduce((c, t) => c + t.spent, 0)
  let start = 0
  const arcs = top.map((t, i) => {
    const size = (t.spent / total) * 100
    const arc = { key: t.name, cls: t.other ? 'is-other' : `is-${i + 1}`, dash: `${Math.max(0, size - 0.6)} ${100 - size + 0.6}`, offset: 25 - start }
    start += size
    return arc
  })
  return (
    <>
      <div className="dash-ring" role="img" aria-label={`Spending in ${monthName(summary.month)}: ${top.map((t) => `${t.name} ${whole(t.spent)}`).join(', ')}`}>
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <circle cx="21" cy="21" r="15.9" className="dash-ring-track" />
          {arcs.map((a) => (
            <circle key={a.key} cx="21" cy="21" r="15.9" pathLength="100" className={`dash-ring-arc ${a.cls}`} strokeDasharray={a.dash} strokeDashoffset={a.offset} />
          ))}
        </svg>
        <span className="dash-ring-total" data-testid="dash-where-total">
          {whole(summary.spent)}
        </span>
      </div>
      <ul className="dash-legend">
        {top.map((t, i) => (
          <li key={t.name} className="dash-legend-row" data-testid="dash-where-row">
            <span className={`dash-swatch ${t.other ? 'is-other' : `is-${i + 1}`}`} aria-hidden="true" />
            <span className="dash-legend-name">
              {t.name}
              {over.has(t.name) && <span className="dash-over-tag"> · over</span>}
            </span>
            <span className="dash-legend-amount">{formatMoney(t.spent)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The adviser's note: one line from the spreadsheet's Financial insights, a new one each day. */
export function AdviserNote({ line }) {
  return (
    <div className="dash-adviser" data-testid="dash-adviser">
      <p className="dash-kpi-label">Adviser&rsquo;s note</p>
      {line ? (
        <>
          <p className="dash-adviser-text">&ldquo;{line}&rdquo;</p>
          <p className="dash-adviser-source">From your spreadsheet&rsquo;s Financial insights · a new one each day</p>
        </>
      ) : (
        <p className="dash-adviser-source">Your spreadsheet&rsquo;s Financial insights show here, one a day, once it&rsquo;s connected on the Budget page.</p>
      )}
    </div>
  )
}

/** Savings goals with a progress bar each. */
export function GoalsList({ goals }) {
  const list = goalProgress(goals)
  if (!list.length) return <p className="dash-empty">Your savings goals show here once your spreadsheet is connected on the Budget page.</p>
  return (
    <ul className="dash-goals">
      {list.map((g) => (
        <li key={g.name} className="dash-goal" data-testid="dash-goal">
          <div className="dash-goal-head">
            <span className="dash-goal-name">{g.name}</span>
            <span className="dash-goal-amount">
              {whole(g.saved)} / {whole(g.target)}
            </span>
          </div>
          <div className="dash-goal-track" role="img" aria-label={`${g.name}: ${g.percent}% saved`}>
            <span className={`dash-goal-fill${g.done ? ' is-done' : ''}`} style={{ width: `${g.percent}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

// ---------- Step 50: Bills this month, Statement, Today's agenda ----------

const STATUS = {
  overdue: 'Overdue',
  autopay: 'Autopay',
  'due-soon': 'Due soon',
  upcoming: 'Upcoming',
  paid: 'Paid',
}
const shortDate = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** This month's bills as a table: still to pay (with a status each), then paid, and the total still to pay. */
export function BillsTable({ table, onOpen }) {
  if (!table.rows.length) return <p className="dash-empty">No bills this month.</p>
  return (
    <table className="dash-table" data-testid="dash-bill-table">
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
              <button type="button" className="dash-table-link" onClick={onOpen}>
                {r.bill.name}
              </button>
            </td>
            <td className="dash-table-date">{shortDate(r.date)}</td>
            <td>
              <span className={`dash-st is-${r.status}`}>{STATUS[r.status]}</span>
            </td>
            <td className="is-num">{r.amount == null ? '—' : formatMoney(r.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="dash-table-total">
          <th scope="row" colSpan={3}>
            Still to pay this month
            {table.unknown > 0 && <span className="dash-table-note"> ({table.unknown === 1 ? '1 has' : `${table.unknown} have`} no amount)</span>}
          </th>
          <td className="is-num" data-testid="dash-still-to-pay">
            {formatMoney(table.stillToPay)}
          </td>
        </tr>
        {table.paid > 0 && (
          <tr className="dash-table-paid">
            <th scope="row" colSpan={3}>
              Paid so far
            </th>
            <td className="is-num">{formatMoney(table.paid)}</td>
          </tr>
        )}
      </tfoot>
    </table>
  )
}

/** Net worth from the last month-end to today, like a bank statement. */
export function Statement({ statement }) {
  if (!statement)
    return <p className="dash-empty">Your statement shows here once the spreadsheet&rsquo;s Net Worth Tracker has a month-end and today&rsquo;s net worth.</p>
  const s = statement
  const rows = [
    { label: 'Opening net worth', note: `End of ${s.since}`, value: s.opening },
    { label: 'Income', note: 'This month', value: s.income, sign: '+' },
    { label: 'Spending', note: 'This month', value: s.spending, sign: '−' },
    { label: 'Other changes', note: 'Interest, balance updates, etc.', value: s.other, signed: true },
  ]
  return (
    <dl className="dash-statement" data-testid="dash-statement">
      {rows.map((r) => (
        <div key={r.label} className="dash-statement-row">
          <dt>
            {r.label}
            <small>{r.note}</small>
          </dt>
          <dd>
            {r.sign ? `${r.sign} ${formatMoney(r.value)}` : r.signed ? `${r.value < 0 ? '−' : '+'} ${formatMoney(Math.abs(r.value))}` : formatMoney(r.value)}
          </dd>
        </div>
      ))}
      <div className="dash-statement-row is-total">
        <dt>Net worth today</dt>
        <dd data-testid="dash-statement-total">{formatMoney(s.closing)}</dd>
      </div>
    </dl>
  )
}

const clock = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

/** Today's tasks, bills due today and important dates today, in one list. Tasks can be ticked off here. */
export function Agenda({ items, categoryLabel, onToggle, onEdit, onOpenBills, onOpenDates }) {
  if (!items.length) return <p className="dash-empty">Nothing on the agenda today.</p>
  return (
    <ul className="dash-agenda" data-testid="dash-agenda">
      {items.map((i) => (
        <li key={`${i.kind}:${i.id}`} className={`dash-agenda-row is-${i.kind}${i.done ? ' is-done' : ''}`} data-testid="dash-agenda-item">
          {i.kind === 'task' ? (
            <button
              type="button"
              className="dash-agenda-check"
              aria-pressed={i.done}
              aria-label={i.done ? `Mark "${i.title}" as not done` : `Mark "${i.title}" as done`}
              onClick={() => onToggle(i.id)}
            >
              <span aria-hidden="true">{i.done ? '✓' : ''}</span>
            </button>
          ) : (
            <span className="dash-agenda-mark" aria-hidden="true" />
          )}
          <span className="dash-agenda-main">
            <button
              type="button"
              className="dash-agenda-title"
              onClick={() => (i.kind === 'task' ? onEdit(i.task) : i.kind === 'bill' ? onOpenBills() : onOpenDates())}
            >
              {i.title}
            </button>
            <span className="dash-agenda-sub">
              {i.kind === 'task' && [i.time ? clock(i.time) : 'Any time', categoryLabel(i.task.category)].filter(Boolean).join(' · ')}
              {i.kind === 'bill' && `Due today${i.amount != null ? ` · ${formatMoney(i.amount)}` : ''}`}
              {i.kind === 'date' && (i.date.category || 'Important date')}
            </span>
          </span>
          <span className={`dash-st is-${i.kind === 'task' ? (i.done ? 'paid' : 'task') : i.kind}`}>
            {i.kind === 'task' ? (i.done ? 'Done' : 'Task') : i.kind === 'bill' ? 'Bill' : 'Date'}
          </span>
        </li>
      ))}
    </ul>
  )
}
