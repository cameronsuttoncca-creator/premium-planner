// Step 155 (design OV1): the Wealth overview, "where you stand right now".
// Pure calculations for the page (WealthOverview.jsx). Every figure links to the page where you
// act on it; the look-back (month and year) lives on Report.

import { addDays } from './dates'
import { budgetMonth } from './budget'
import { billsBetween } from './bills'
import { goalProgress, netWorthChange, parseMonthLabel, recentMonths } from './dashMoney'
import { nextPayday } from './paychecks'
import { registerTotals } from './financeOverview'

const cents = (n) => Math.round((n ?? 0) * 100)
const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number)
  return new Date(y, m, 0).getDate()
}

/**
 * The navy statement band: { netWorth, change, yearChange, spark, month, left } (parts are null
 * when there's nothing to show). `left` is what's left to spend this month, with days left and a
 * per-day amount.
 */
export function overviewBand(budget, today) {
  const nw = budget?.netWorth ?? null
  const month = today.slice(0, 7)
  const history = nw?.history ?? []
  let yearChange = null
  if (nw?.netWorth != null) {
    const lastYear = [...history].reverse().find((h) => {
      const key = parseMonthLabel(h.month)
      return key && key.slice(0, 4) < today.slice(0, 4)
    })
    if (lastYear) yearChange = (cents(nw.netWorth) - cents(lastYear.netWorth)) / 100
  }
  const spark = history.slice(-11).map((h) => h.netWorth)
  if (nw?.netWorth != null && spark.at(-1) !== nw.netWorth) spark.push(nw.netWorth)

  const m = budget ? budgetMonth(budget, month) : null
  const daysLeft = daysInMonth(month) - Number(today.slice(8, 10)) + 1
  const left =
    m && m.planned > 0
      ? { remaining: m.remaining, daysLeft, perDay: m.remaining > 0 ? Math.floor((m.remaining / daysLeft) * 100) / 100 : 0 }
      : null
  return {
    netWorth: nw?.netWorth ?? null,
    change: netWorthChange(nw),
    yearChange,
    spark: spark.length >= 2 ? spark : [],
    month: m && m.hasData ? { income: m.income, spent: m.spent, kept: m.net } : null,
    left,
  }
}

/** Bills and paydays in the next `days` days late bills first: [{ id, date, name, amount, kind, late }]. */
export function comingUp({ bills = [], paychecks = null, today }, days = 14, count = 5) {
  const to = addDays(today, days)
  const rows = billsBetween(bills, today, to, today, { includeOverdue: true }).map((b) => ({ id: b.id, date: b.date, name: b.bill.name, amount: -(b.amount ?? 0), kind: 'bill', late: b.date < today }))
  const pay = nextPayday(paychecks, today)
  if (pay && pay.date <= to) rows.push({ id: `pay-${pay.date}`, date: pay.date, name: pay.name, amount: pay.amount ?? 0, kind: 'payday', late: false })
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, count)
}

/** Six months of money in and out for the Cash flow card: [{ key, month, income, spending }]. */
export const cashFlow = (budget, today) => (budget ? recentMonths(budget, today.slice(0, 7), 6) : [])

/**
 * "What you have and owe" in five numbers: [{ id, label, value, note, owed }]. Built from your
 * accounts (closed ones left out) and savings goals; parts with nothing in them are left out.
 */
export function haveAndOwe(accounts, goals) {
  const list = (accounts?.list ?? []).filter((a) => !a.closed)
  if (!list.length && !goals?.items?.length) return []
  const t = registerTotals(list)
  const count = (g) => list.filter((a) => a.group === g).length
  const saved = cents((goals?.items ?? []).reduce((s, g) => s + (g.current ?? 0), 0)) / 100
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
  return [
    count('cash') && { id: 'cash', label: 'Cash', value: t.cash, note: plural(count('cash'), 'account') },
    count('investments') && { id: 'investments', label: 'Investments', value: t.investments, note: plural(count('investments'), 'account') },
    goals?.items?.length && { id: 'goals', label: 'Savings goals', value: saved, note: plural(goals.items.length, 'goal') },
    count('cards') && { id: 'cards', label: 'Cards owed', value: -t.cards, note: plural(count('cards'), 'card'), owed: true },
    count('loans') && { id: 'loans', label: 'Loans', value: -t.loans, note: plural(count('loans'), 'loan'), owed: true },
  ].filter(Boolean)
}

/** The first few savings goals with progress. */
export const overviewGoals = (goals, count = 3) => goalProgress(goals, count)
