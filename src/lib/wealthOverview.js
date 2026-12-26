// Step 155 (design OV1): the Wealth overview, "where you stand right now".
// Pure calculations for the page (WealthOverview.jsx). Every figure links to the page where you
// act on it; the look-back (month and year) lives on Report.

import { addDays } from './dates'
import { budgetMonth } from './budget'
import { billsBetween } from './bills'
import { budgetHeadline } from './budgetDesk'
import { formatMoney } from './money'
import { goalProgress, netWorthChange, parseMonthLabel, recentMonths } from './dashMoney'
import { nextPayday } from './paychecks'
import { registerTotals } from './financeOverview'

const cents = (n) => Math.round((n ?? 0) * 100)

const whole = (n) => formatMoney(n, { whole: true })

/**
 * The line under Left to spend: a daily amount while there's everyday money left; otherwise that
 * it's gone (over plan, or only bill money left), with the bills still to come.
 */
export function leftNote({ remaining, daysLeft, billsLeft, perDay }) {
  if (remaining >= 0 && perDay > 0) {
    return `${daysLeft} day${daysLeft === 1 ? '' : 's'} · ${whole(perDay)} a day${billsLeft > 0 ? ` after ${whole(billsLeft)} in bills` : ''}`
  }
  const state = remaining < 0 ? 'over plan' : 'everyday money used up'
  return billsLeft > 0 ? `${state} · ${whole(billsLeft)} in bills still to come` : state
}

/**
 * The navy statement band: { netWorth, change, yearChange, spark, month, left } (parts are null
 * when there's nothing to show). `left` is what's left to spend this month, with days left, bills
 * still to come and Budget's own per-day amount (everyday money only, so bills are set aside first).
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
  const sparkMonths = history.slice(-11).map((h) => String(h.month).slice(0, 3))
  if (nw?.netWorth != null && spark.at(-1) !== nw.netWorth) {
    spark.push(nw.netWorth)
    sparkMonths.push('Now')
  }

  const m = budget ? budgetMonth(budget, month) : null
  const head = m ? budgetHeadline(m, today) : null
  const left =
    m && m.planned > 0
      ? { planned: m.planned, spent: m.spent, remaining: m.remaining, daysLeft: head.daysLeft, billsLeft: head.billsLeft, perDay: head.perDay ?? 0 }
      : null
  return {
    netWorth: nw?.netWorth ?? null,
    change: netWorthChange(nw),
    yearChange,
    spark: spark.length >= 2 ? spark : [],
    sparkMonths: spark.length >= 2 ? sparkMonths : [],
    month: m && m.hasData ? { income: m.income, spent: m.spent, kept: m.net } : null,
    left,
  }
}

/** Round amounts to rule across a line of figures: { lo, hi, ticks }, with every point between lo and hi. */
export function lineScale(points) {
  const min = Math.min(...points)
  const max = Math.max(...points)
  const rough = (max - min || Math.abs(max) || 1) / 3
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((n) => n * size).find((n) => n >= rough)
  const lo = Math.floor(min / step)
  const hi = Math.max(Math.ceil(max / step), lo + 1)
  return { lo: lo * step, hi: hi * step, ticks: Array.from({ length: hi - lo + 1 }, (_, i) => (lo + i) * step) }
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
