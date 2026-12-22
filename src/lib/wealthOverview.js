// Step 155 (design OV1): the Wealth overview, "where you stand right now, and what needs you".
// Pure calculations for the page (WealthOverview.jsx). Every figure links to the page where you
// act on it; the look-back (month and year) lives on Report.

import { addDays, daysBetween, fromDateKey } from './dates'
import { budgetAlerts, budgetMonth } from './budget'
import { billsBetween } from './bills'
import { goalProgress, netWorthChange, parseMonthLabel, recentMonths } from './dashMoney'
import { nextPayday, paycheckMonth } from './paychecks'
import { registerTotals } from './financeOverview'
import { needsCategory } from './transactions'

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

/**
 * "Needs you": things to act on, most urgent first. Each is
 * { id, tone: 'bad' | 'warn' | 'info', label, value, action, view }.
 */
export function needsYou({ budget, bills = [], paychecks = null, today, balancesDue = null, safe = null }) {
  const out = []
  // Step 182: the forecast says cash runs out in the next five weeks.
  if (safe?.short) out.push({ id: 'short', tone: 'bad', label: `Cash may run out ${fromDateKey(safe.short.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, value: -safe.short.by, action: 'See why', view: 'safe' })
  for (const item of billsBetween(bills, today, today, today)) {
    if (item.date >= today) continue
    const late = daysBetween(item.date, today)
    out.push({
      id: `bill-${item.id}`,
      tone: 'bad',
      label: `${item.bill.name} is ${late} day${late === 1 ? '' : 's'} late`,
      value: item.amount,
      action: 'Pay',
      view: 'bills',
    })
  }
  if (budget) {
    for (const row of budgetAlerts(budgetMonth(budget, today.slice(0, 7)))) {
      if (row.status !== 'over') continue
      out.push({ id: `cat-${row.id}`, tone: 'warn', label: `${row.name} is over plan`, value: -(row.spent - (row.planned ?? 0)), action: 'Budget', view: 'budget' })
    }
    const unsorted = needsCategory((budget.transactions ?? []).filter((t) => t.date?.slice(0, 7) === today.slice(0, 7))).length
    if (unsorted) out.push({ id: 'uncategorized', tone: 'warn', label: `${unsorted} transaction${unsorted === 1 ? '' : 's'} need a category`, value: null, action: 'Sort', view: 'transactions' })
  }
  if (balancesDue) {
    out.push({
      id: 'balances',
      tone: 'warn',
      label: balancesDue.age == null ? 'Balances not checked in yet' : `Balances not checked in ${balancesDue.age} days`,
      value: null,
      action: 'Check in',
      view: 'finance:accounts',
    })
  }
  const pm = paycheckMonth(paychecks?.months?.[today.slice(0, 7)], today)
  for (const c of pm?.checks ?? []) {
    if (c.status === 'late') out.push({ id: `pay-${c.id}`, tone: 'info', label: `${c.name} not in yet`, value: c.amount, action: 'Paychecks', view: 'paychecks' })
  }
  return out
}

/** Bills and paydays in the next `days` days (overdue bills left out; they're in Needs you): [{ id, date, name, amount, kind }]. */
export function comingUp({ bills = [], paychecks = null, today }, days = 14, count = 5) {
  const to = addDays(today, days)
  const rows = billsBetween(bills, today, to, today, { includeOverdue: false }).map((b) => ({ id: b.id, date: b.date, name: b.bill.name, amount: -(b.amount ?? 0), kind: 'bill' }))
  const pay = nextPayday(paychecks, today)
  if (pay && pay.date <= to) rows.push({ id: `pay-${pay.date}`, date: pay.date, name: pay.name, amount: pay.amount ?? 0, kind: 'payday' })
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
