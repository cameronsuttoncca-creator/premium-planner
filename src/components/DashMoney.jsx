// The computer's Dashboard money cards: Cash flow, Spending, Income vs spending and Accounts.
// Each shows one big number and one small chart. (The phone keeps its simpler Budget card.)

import { budgetAlerts } from '../lib/budget'
import { topSpending } from '../lib/dashMoney'
import { formatMoney } from '../lib/money'
import { IncomeSpendingChart } from './BudgetYear'

const whole = (n) => formatMoney(n, { whole: true })
const monthName = (key) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long' })
}

/** "This month" / "Last month", shown in a card's top corner. */
export function PeriodSelect({ value, onChange, label }) {
  return (
    <select className="dash-period" value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}>
      <option value={0}>This month</option>
      <option value={-1}>Last month</option>
    </select>
  )
}

function Hero({ value, caption, tone, testId }) {
  return (
    <div className="dash-hero" data-testid={testId}>
      <span className={`dash-hero-value ${tone ? `tone-${tone}` : ''}`}>{value}</span>
      {caption && <span className="dash-hero-caption">{caption}</span>}
    </div>
  )
}

/** Net for the month, with income and spending as two bars. */
export function CashFlowCard({ summary }) {
  if (!summary.hasData) return <p className="dash-empty">No transactions for {monthName(summary.month)} yet.</p>
  const max = Math.max(summary.income, summary.spent, 1)
  const bars = [
    { label: 'Income', value: summary.income, kind: 'income' },
    { label: 'Spending', value: summary.spent, kind: 'spending' },
  ]
  return (
    <>
      <Hero
        value={whole(summary.net)}
        tone={summary.net < 0 ? 'danger' : undefined}
        caption={`${summary.net < 0 ? 'Overspent' : 'Kept'} in ${monthName(summary.month)} (income minus spending)`}
        testId="dash-cash-flow"
      />
      <ul className="dash-bars">
        {bars.map((b) => (
          <li key={b.kind} className="dash-bar-row">
            <span className="dash-bar-amount">{whole(b.value)}</span>
            <span className="dash-bar-track" aria-hidden="true">
              <span className={`dash-bar-fill is-${b.kind}`} style={{ width: `${Math.max(0, (b.value / max) * 100)}%` }} />
            </span>
            <span className="dash-bar-label">{b.label}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Spending for the month: total, against the plan, and the biggest categories. */
export function SpendingCard({ summary }) {
  const top = topSpending(summary)
  const over = budgetAlerts(summary).filter((r) => r.status === 'over').length
  if (!top.length) return <p className="dash-empty">No spending in {monthName(summary.month)} yet.</p>
  return (
    <>
      <Hero
        value={whole(summary.spent)}
        caption={summary.planned ? `of ${whole(summary.planned)} planned · ${summary.percent}%` : `No plan for ${monthName(summary.month)}`}
        testId="dash-spending"
      />
      <SpendingSplit top={top} month={summary.month} />
      {over > 0 && (
        <p className="dash-note tone-danger" data-testid="dash-over">
          {over === 1 ? '1 category is' : `${over} categories are`} over budget
        </p>
      )}
    </>
  )
}

/** One bar split into the biggest categories (largest first), with a list giving each one's name and amount. */
export function SpendingSplit({ top, month }) {
  const total = top.reduce((c, t) => c + t.spent, 0)
  return (
    <>
      <div className="dash-segments" role="img" aria-label={`Spending in ${monthName(month)}: ${top.map((t) => `${t.name} ${whole(t.spent)}`).join(', ')}`}>
        {top.map((t, i) => (
          <span key={t.name} className={`dash-segment ${t.other ? 'is-other' : `is-${i + 1}`}`} style={{ flexGrow: t.spent / total }} />
        ))}
      </div>
      <ul className="dash-legend">
        {top.map((t, i) => (
          <li key={t.name} className="dash-legend-row" data-testid="dash-spending-row">
            <span className={`dash-swatch ${t.other ? 'is-other' : `is-${i + 1}`}`} aria-hidden="true" />
            <span className="dash-legend-name">{t.name}</span>
            <span className="dash-legend-amount">{whole(t.spent)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The last few months of income and spending as a small column chart. */
export function IncomeSpendingCard({ months }) {
  if (!months.length) return <p className="dash-empty">Income and spending show here once you have transactions.</p>
  const kept = months.reduce((c, m) => c + Math.round((m.income - m.spending) * 100), 0) / 100
  return (
    <>
      <Hero
        value={whole(kept)}
        tone={kept < 0 ? 'danger' : undefined}
        caption={`${kept < 0 ? 'Overspent' : 'Kept'} over the last ${months.length === 1 ? 'month' : `${months.length} months`}`}
        testId="dash-income-spending"
      />
      <IncomeSpendingChart months={months} height={170} showTable={false} />
    </>
  )
}

const GROUPS = [
  { id: 'cash', title: 'Cash & savings' },
  { id: 'cards', title: 'Credit cards' },
  { id: 'investments', title: 'Investments & retirement' },
  { id: 'loans', title: 'Loans' },
]

/** Every account by group, from the spreadsheet's Account Balances tab. */
export function AccountsCard({ accounts }) {
  if (!accounts?.list.length)
    return <p className="dash-sub">Connect your spreadsheet on the Budget page to see your accounts here.</p>
  const cash = accounts.totals.find((t) => t.label === 'Available cash')?.value
  return (
    <>
      {cash && <Hero value={cash} caption="Available cash" testId="dash-accounts" />}
      {GROUPS.map((g) => {
        const list = accounts.list.filter((a) => a.group === g.id)
        if (!list.length) return null
        const total = list.reduce((c, a) => c + Math.round((a.balance ?? 0) * 100), 0) / 100
        return (
          <section key={g.id} className="dash-account-group" aria-label={g.title} data-testid="dash-account-group">
            <h3 className="dash-account-head">
              <span>{g.title}</span>
              <span>{formatMoney(total)}</span>
            </h3>
            <ul className="dash-list">
              {list.map((a) => (
                <li key={a.name} className="dash-row">
                  <span className="dash-title">{a.name}</span>
                  <span className="dash-amount">{a.balance == null ? '—' : formatMoney(a.balance)}</span>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}
