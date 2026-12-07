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
