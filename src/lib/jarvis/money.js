// JARVIS and money (Step 271): what's left to spend, bills, payday, balances, net worth, debt, goals, odd charges,
// what was spent before, which card to use, and adding spending. How a command is written is in commands.js.
//
// Every figure comes from the same functions as the page it's on. A sentence with an amount in it is a pair,
// [what's shown, what's said]: amounts are only said after a tap, or when Settings says so.
// Nothing about money is saved without a yes.

import { needsCheckIn } from '../accountsApp'
import { payBillIn } from '../bankImport'
import { amountDue, billsBetween, isCancelled, lastPayAccount, monthlyEstimate, subscriptionSummary, totalOf } from '../bills'
import { budgetAlerts, budgetMonth } from '../budget'
import { monthEnd } from '../budgetDesk'
import { eventItems } from '../calendarEvents'
import { CATEGORIES, bestByCategory, limitFor, normalizeCardRewards, rateText, rewardTypeFor, rewardsEarned } from '../cardRewards'
import { chargeAlerts } from '../chargeAlerts'
import { money, monthName, parseMonthLabel } from '../dashMoney'
import { addDays, daysBetween, fromDateKey, todayKey } from '../dates'
import { goalPercent, goalState, registerTotals } from '../financeOverview'
import { appMoneyView } from '../moneyPlans'
import { openVault, plain, sortedAs } from '../moneyVault'
import { nextPayday, paycheckMonth } from '../paychecks'
import { makeId } from '../tasks'
import { accountChoices, addTransaction, categoryChoices, editTransaction, guessCategory, placeKey } from '../transactions'
import { lastSpendingAccount, placesUsed } from '../usualPlaces'
import { askVault, topicOf } from '../vaultAsk'
import { overviewBand } from '../wealthOverview'
import { listed, plural, sayDay, someOf } from './next'
import { readWhen } from './when'
import { asTitle, matching, plainWords, withOne, yesOrNo } from './words'

const MINE = /^(?:the |my |our |an? )+/i
const page = (label, view) => ({ label: `Open ${label}`, view })
const has = (data) => Boolean(data.budget)
const shortDay = (day) => fromDateKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

/** The budget as the money pages show it (App.jsx): worked out from your accounts and plans when money is kept in the app. */
const views = new WeakMap()
export function moneyOf({ data, now }) {
  if (!data.budget || data.settings?.moneySource !== 'app') return data.budget
  const today = todayKey(now)
  const was = views.get(data.budget)
  if (was?.today === today) return was.view
  const view = appMoneyView(data.budget, today)
  views.set(data.budget, { today, view })
  return view
}

/** Your own spending categories that some words mean: "eat out" is "Dining", if that's what you call it. */
export function categoriesFor(words, budget) {
  const said = words.replace(MINE, '').replace(/ (?:budget|category|spending|money)$/i, '')
  const seen = new Map()
  for (const n of [...budget.categories.map((c) => c.name), ...budget.transactions.filter((t) => t.type === 'expense' || t.type === 'bill').map((t) => t.category)]) if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n)
  const all = [...seen.values()]
  const same = (n) => n
  const exact = matching(said, all, same, true)
  if (exact.length) return exact
  const topic = topicOf(said)
  const sorted = topic ? all.filter((n) => topic.includes(sortedAs(n)) || topicOf(n)?.some((c) => topic.includes(c))) : []
  if (sorted.length) return sorted
  const close = matching(said, all, same)
  if (close.length) return close
  const type = TYPE_WORDS.find(([, re]) => re.test(plainWords(said)))?.[0] ?? rewardTypeFor(plainWords(said))
  return type === 'other' ? [] : all.filter((n) => rewardTypeFor(n) === type)
}

const rowsOf = (m) => [...m.groups.flatMap((g) => g.rows), ...m.unbudgeted]
const rowOf = (budget, month, name) => rowsOf(budgetMonth(budget, month)).find((r) => r.name.toLowerCase() === name.toLowerCase())
const openAccounts = (budget) => (budget?.accounts?.list ?? []).filter((a) => !a.closed && a.name)
const isOwed = (a) => a.group === 'cards' || a.group === 'loans'

// ---------- Left to spend ----------

function leftIn(name, { data, now }) {
  const r = rowOf(data.budget, todayKey(now).slice(0, 7), name) ?? { name, planned: null, spent: 0, remaining: 0, lastMonth: 0 }
  const panel = { title: r.name, rows: [...(r.planned > 0 ? [['Planned', money(r.planned)]] : []), ['Spent this month', money(r.spent)], ...(r.planned > 0 ? [[r.remaining < 0 ? 'Over by' : 'Left', money(Math.abs(r.remaining))]] : []), ['Last month', money(r.lastMonth)]] }
  const more = { panel, it: { kind: 'money', ask: 'left' } }
  if (!(r.planned > 0)) return { say: [[`${r.name} has no plan this month. You have spent ${money(r.spent)}.`, `${r.name} has no plan this month.`]], ...more }
  if (r.remaining < 0) return { say: [[`${r.name} is ${money(-r.remaining)} over its plan of ${money(r.planned)}.`, `${r.name} is over its plan.`]], ...more }
  return { say: [[`${r.name} has ${money(r.remaining)} left of ${money(r.planned)}.`, r.remaining === 0 ? `${r.name} is all used.` : r.status === 'near' ? `${r.name} is nearly used up.` : `${r.name} still has money left.`]], ...more }
}

function leftInAll(ctx) {
  const today = todayKey(ctx.now)
  const { left } = overviewBand(ctx.data.budget, today)
  if (!left) return { say: ['There is no budget planned for this month.'], choices: [page('Budget', 'budget')] }
  const days = plural(left.daysLeft, 'day')
  const rows = [['Planned', money(left.planned)], ['Spent', money(left.spent)], [left.remaining < 0 ? 'Over by' : 'Left', money(Math.abs(left.remaining))], ...(left.billsLeft > 0 ? [['Bills still to come', money(left.billsLeft)]] : []), ...(left.perDay > 0 ? [['A day, after bills', money(left.perDay)]] : [])]
  return {
    say:
      left.remaining < 0
        ? [[`You are ${money(-left.remaining)} over your budget, with ${days} to go.`, `You are over your budget, with ${days} to go.`]]
        : [
            [`You have ${money(left.remaining)} left to spend this month, with ${days} to go.`, `You are within your budget, with ${days} to go.`],
            left.perDay > 0 ? [`That is ${money(left.perDay)} a day${left.billsLeft > 0 ? ' once the bills are paid' : ''}.`, ''] : left.billsLeft > 0 ? 'What is left is for bills.' : '',
          ],
    panel: { title: 'This month', rows },
    it: { kind: 'money', ask: 'left' },
  }
}

const askLeft = (words, ctx) => {
  const found = categoriesFor(words, ctx.data.budget)
  return withOne(found, { label: (n) => n, run: (n, c = ctx) => leftIn(n, c), none: { say: [`Your budget has no category called “${words}”.`], choices: [page('Budget', 'budget')] } })
}

// ---------- Which card ----------

const TYPE_WORDS = [
  ['groceries', /grocer|supermarket/],
  ['dining', /dining|restaurant|eat(?:ing)? out|\b(?:food|dinner|lunch|breakfast|brunch|coffee|takeout|take out|pizza|bar)\b/],
  ['gas', /\bgas\b|fuel|gasoline|fill(?:ing)? up/],
  ['travel', /travel|flight|airline|plane|hotel|vacation|\btrip|cruise|airbnb/],
  ['streaming', /stream|netflix|spotify|hulu|disney/],
  ['drugstore', /pharmac|drug ?store|prescription|medicine|\bcvs\b|walgreens/],
  ['online', /online|amazon/],
]

/** The kind of purchase some words mean: { id } , with `place` when it's somewhere you've been; null when there's no telling. */
function purchaseOf(words, { data, now }) {
  const w = plainWords(words.replace(MINE, ''))
  const type = TYPE_WORDS.find(([, re]) => re.test(w))?.[0]
  if (type) return { id: type }
  const place = findPlace(words, data.budget, todayKey(now))
  if (place?.category) return { id: rewardTypeFor(place.category, data.cardRewards), place }
  const [category, more] = categoriesFor(words, data.budget)
  if (category && !more) return { id: rewardTypeFor(category, data.cardRewards) }
  return /\b(?:everything|anything|other|else|bills?)\b/.test(w) ? { id: 'other' } : null
}

const sayRate = (rate, unit) => (unit === 'x' ? `${plural(rate, 'point')} a dollar` : `${rate} percent`)

function cardsNow(ctx) {
  const { data, now } = ctx
  const budget = moneyOf(ctx)
  const names = (budget?.overview?.cards ?? []).map((c) => c.card)
  const saved = data.cardRewards ?? normalizeCardRewards(null)
  const others = (budget?.accounts?.list ?? []).filter((a) => a.group !== 'cards').map((a) => a.name)
  return { names, month: budget?.overview?.cardOfMonth ?? null, sheet: names.length ? bestByCategory(names, saved) : [], limits: () => rewardsEarned(budget.transactions ?? [], names, saved, todayKey(now), others).limits }
}

function bestCard(asked, ctx) {
  const { names, sheet, limits } = cardsNow(ctx)
  if (!names.length) return { say: ['You have no credit cards in the planner yet.'], choices: [page('Card Guide', 'whichcard')] }
  const c = sheet.find((x) => x.id === asked.id)
  const { best } = c
  const base = sheet.find((x) => x.id === 'other').ranked.find((r) => r.card === best.card).rate
  const limit = limitFor(limits(), best.card, c.id)
  const used = limit && limit.used >= limit.amount
  const next = used ? c.ranked.find((r) => r.card !== best.card && r.rate > base) : null
  const what = asked.place ? `at ${asked.place.name}` : c.id === 'other' ? 'for everything else' : `for ${c.label.toLowerCase()}`
  return {
    say: [
      next ? `Use the ${next.card} ${what}: ${sayRate(next.rate, next.unit)}.` : `Use the ${best.card} ${what}: ${sayRate(best.rate, best.unit)}.`,
      ...(asked.unknown ? [`I don’t know ${asked.unknown}, so that is the rate for anything.`] : []),
      ...(used ? [next ? `The ${best.card} has reached its limit for the year.` : 'It has reached its limit for the year, so expect its usual rate.'] : best.note ? [`${best.note}.`] : []),
    ],
    panel: { title: c.label, rows: c.ranked.map((r) => [r.card, rateText(r.rate, r.unit)]) },
    it: { kind: 'money', ask: 'card' },
  }
}

function askCard(words, ctx) {
  const kind = words ? purchaseOf(words, ctx) : null
  if (kind) return bestCard(kind, ctx)
  const { names, month, sheet } = cardsNow(ctx)
  if (words || !names.length) return bestCard({ id: 'other', unknown: words && asTitle(words.replace(MINE, '')) }, ctx)
  return {
    say: ['What are you buying?', ...(month ? [`Your card of the month is the ${month}.`] : [])],
    panel: { title: 'Best card for', rows: sheet.map((c) => [c.label, `${c.best.card}, ${rateText(c.best.rate, c.best.unit)}`]) },
    choices: ['groceries', 'dining', 'gas', 'other'].map((id) => ({ label: CATEGORIES.find((c) => c.id === id).label, run: (later) => bestCard({ id }, later) })),
    reply: (t, later) => {
      const said = purchaseOf(later.said.replace(/^(?:for|at|some|i'm (?:buying|at|getting)) /i, ''), later)
      if (said) return bestCard(said, later)
      // A place it's never seen; anything longer, or a question, is something else.
      return /^(?:for |at )?[\w'&-]+(?: [\w'&-]+)?$/.test(later.said) && !/^(?:what|when|which|who|how|where|why|open|stop|close|cancel|never|undo|no|yes|help|thank|good|add|say|read)\b/i.test(later.said) ? askCard(later.said.replace(/^(?:for|at) /i, ''), later) : null
    },
    it: { kind: 'money', ask: 'card' },
  }
}

// ---------- Bills ----------

const liveBills = (data, today) => (data.bills ?? []).filter((b) => !b.done && !isCancelled(b, today))
const SPANS = [
  [/ (?:due )?today$/, (d) => [d, d, 'today']],
  [/ (?:due )?tomorrow$/, (d) => [addDays(d, 1), addDays(d, 1), 'tomorrow']],
  [/ (?:due )?(?:this|in the next|within a) week$/, (d) => [d, addDays(d, 6), 'in the next week']],
  [/ (?:due )?next week$/, (d) => [addDays(d, 7), addDays(d, 13), 'the week after this one']],
  [/ (?:due )?(?:this month|before the end of the month)$/, (d) => [d, monthEnd(d.slice(0, 7)), 'before the end of the month']],
]

function billsAhead({ from, to, name, only }, { data, now }) {
  const today = todayKey(now)
  const due = billsBetween(data.bills ?? [], from, to, today, { includeOverdue: from === today })
  const noted = only ? [] : Object.entries(eventItems(data.calendar, from, to)).flatMap(([day, list]) => list.filter((e) => e.money).map((e) => [e.title, shortDay(day)]))
  const late = due.filter((b) => b.date < today)
  const ahead = only ? [] : due.filter((b) => b.date >= today)
  const groups = [
    { id: 'late', title: 'Late', rows: late },
    { id: 'due', title: 'Due', rows: ahead },
  ].map((g) => ({ ...g, rows: g.rows.map((b) => [b.bill.name, [shortDay(b.date), b.amount != null ? money(b.amount) : '', b.bill.autopay ? 'autopay' : ''].filter(Boolean).join(' · ')]) }))
  const all = [...groups, { id: 'noted', title: 'On your money calendar', rows: noted.sort((a, b) => a[1].localeCompare(b[1])) }].filter((g) => g.rows.length)
  const [first] = ahead
  const total = totalOf(ahead.filter((b) => b.amount != null))
  return {
    say: [
      ...(late.length ? [`${someOf([...new Set(late.map((b) => b.bill.name))])} ${new Set(late.map((b) => b.bill.name)).size === 1 ? 'is' : 'are'} overdue.`] : []),
      ...(only ? (late.length ? [] : ['No bills are late.']) : !first ? [`No ${late.length ? 'other ' : ''}bills are due ${name}.`] : ahead.length === 1 ? [`${late.length ? 'Then ' : 'Only '}${first.bill.name} is due ${name}${first.date === to && from === to ? '' : `, ${sayDay(first.date, today)}`}.`] : [[`${ahead.length} bills are due ${name}, ${money(total)} in all.`, `${ahead.length} bills are due ${name}.`], ...(from === to ? [] : [`The first is ${first.bill.name}, ${sayDay(first.date, today)}.`])]),
      ...(!first && !late.length && noted.length ? [`Your money calendar has ${someOf(noted.map(([t]) => t))}.`] : []),
    ],
    panel: all.length ? { title: 'Bills', groups: all } : null,
  }
}

function aboutBill(b, { data, now }) {
  const today = todayKey(now)
  const due = amountDue(b)
  const last = [...b.payments].reverse().find((p) => !p.partial)
  const when = b.dueDate ? `${b.dueDate < today ? 'was due' : 'is due'} ${sayDay(b.dueDate, today)}` : 'has no due date'
  const monthly = b.repeat?.unit !== 'month' || b.repeat.interval !== 1 ? monthlyEstimate(b) : null
  return {
    say: [[`${b.name} ${when}${due != null ? `: ${money(due)}` : ''}.`, `${b.name} ${when}.`], ...(b.autopay ? ['It pays itself.'] : [])],
    panel: { title: b.name, rows: [...(b.amount != null ? [['Amount', money(b.amount)]] : []), ...(b.dueDate ? [['Due', shortDay(b.dueDate)]] : []), ...(monthly ? [['About, a month', money(monthly)]] : []), ...(last ? [['Last paid', `${shortDay(last.paidOn)}${last.amount != null ? ` · ${money(last.amount)}` : ''}`]] : []), ...(data.budget?.categories.some((c) => c.id === b.budgetCategory) ? [['Budget', data.budget.categories.find((c) => c.id === b.budgetCategory).name]] : [])] },
    it: { kind: 'bill', id: b.id },
  }
}

/** "I paid the rent": asks, then marks the bill paid the way the Bills page does. pay: { amount, date, account }. */
export function askPaid(bill, pay, ctx) {
  const today = todayKey(ctx.now)
  const inApp = ctx.data.settings?.moneySource === 'app'
  const amount = pay.amount ?? amountDue(bill)
  const account = pay.account ?? lastPayAccount(bill)
  const date = pay.date ?? today
  if (amount == null || !(amount > 0))
    return {
      say: [`How much was ${bill.name}?`],
      reply: (_, later) => {
        const n = onlyAmount(later.said)
        return n ? askPaid(bill, { ...pay, amount: n }, later) : null
      },
    }
  const part = amountDue(bill) != null && amount < amountDue(bill) - 0.004
  return {
    say: [[`Shall I mark ${bill.name} paid${date === today ? '' : ` ${dayGone(date, today)}`}, ${money(amount)}${account ? ` from ${account}` : ''}?`, `Shall I mark ${bill.name} paid${date === today ? '' : ` ${dayGone(date, today)}`}${account ? ` from ${account}` : ''}?`]],
    panel: { title: 'Bill paid', rows: [['Bill', bill.name], ['Amount', money(amount)], ['Paid', dayCell(date, today)], ...(account ? [['From', account]] : []), ...(part ? [['Still due after', money(amountDue(bill) - amount)]] : []), ...(inApp ? [['Also added to', 'Transactions']] : [])] },
    choices: yesOrNo({
      yes: 'Mark it paid',
      no: 'Leave it',
      stay: 'Nothing was changed.',
      hearYes: /^(mark it( as)?( paid)?|save( it)?|it is|i did)$/,
      hearNo: /^(cancel|don't( save| mark)?( it)?)$/,
      run: (later) => {
        const make = (d) => payBillIn(d, bill.id, { amount, date, account }, today, later.now)
        const after = make(later.data).bills.find((b) => b.id === bill.id)
        if (!after) return { say: ['That bill is no longer there, so I changed nothing.'] }
        return {
          say: [part ? [`Noted. ${money(amountDue(after))} of ${bill.name} is still due.`, `Noted. Some of ${bill.name} is still due.`] : `${bill.name} is paid.`, ...(!part && !after.done && after.dueDate ? [`It is next due ${sayDay(after.dueDate, today)}.`] : [])],
          change: { make, back: `${bill.name} is due again.` },
          it: { kind: 'bill', id: bill.id },
        }
      },
    }),
    reply: (_, later) => {
      const fix = correction(later.said, later)
      if (!fix) return null
      const { amount: n, date: d, account: a } = fix
      return n || d || a ? askPaid(bill, { amount: n ?? amount, date: d ?? date, account: a ?? account }, later) : null
    },
  }
}

// ---------- Payday ----------

const PAYDAY = /\bpay ?(?:day|check)\b/i
function payday({ data, now }) {
  const today = todayKey(now)
  const next = nextPayday(data.paychecks, today)
  const noted = Object.entries(eventItems(data.calendar, today, addDays(today, 31))).filter(([, list]) => list.some((e) => e.money && PAYDAY.test(e.title))).map(([day]) => day).sort()[0]
  if (!next || (noted && noted < next.date)) return noted ? { say: [`Payday is ${sayDay(noted, today)}, by your calendar.`] } : { say: ['I have no payday planned.'], choices: [page('Paychecks', 'paychecks')] }
  const check = paycheckMonth(data.paychecks.months[next.month], today).checks.find((c) => c.date === next.date && !(c.actual > 0))
  const lines = check?.lines ?? []
  const free = check?.unassigned ?? 0
  return {
    say: [
      [`Payday is ${sayDay(next.date, today)}${next.amount > 0 ? `, ${money(next.amount)}` : ''}.`, `Payday is ${sayDay(next.date, today)}.`],
      ...(!lines.length ? ['It has no plan yet.'] : free > 0.004 ? [[`${money(free)} of it has no job yet.`, 'Some of it has no job yet.']] : free < -0.004 ? [[`The plan is ${money(-free)} more than the paycheck.`, 'The plan is more than the paycheck.']] : ['Every dollar of it has a job.']),
    ],
    panel: { title: next.name || 'Next paycheck', rows: [...(next.amount > 0 ? [['Expected', money(next.amount)]] : []), ...lines.map((l) => [l.name, money(l.amount)]), ...(lines.length && Math.abs(free) > 0.004 ? [[free > 0 ? 'No job yet' : 'Over by', money(Math.abs(free))]] : [])] },
  }
}

// ---------- Accounts, net worth, debt and goals ----------

const checkIn = ({ data, now }, budget) => (data.settings?.moneySource === 'app' && needsCheckIn(budget, todayKey(now)) ? ['Your balances are due a check-in.'] : [])

function balancesOf(list, ctx) {
  const budget = moneyOf(ctx)
  const more = { panel: { title: 'Balances', rows: list.map((a) => [a.name, a.balance == null ? 'not set' : `${money(a.balance)}${isOwed(a) ? ' owed' : ''}`]) }, it: { kind: 'money', ask: 'balance' } }
  if (list.length === 1) {
    const [a] = list
    if (a.balance == null) return { say: [`${a.name} has no balance yet.`], ...more }
    return { say: [isOwed(a) ? [`You owe ${money(a.balance)} on ${a.name}.`, a.balance > 0 ? `What you owe on ${a.name} is on the screen.` : `You owe nothing on ${a.name}.`] : [`${a.name} has ${money(a.balance)}.`, `Your ${a.name} balance is on the screen.`], ...checkIn(ctx, budget)], ...more }
  }
  const owed = list.every(isOwed)
  if (owed || !list.some(isOwed)) {
    const total = list.reduce((c, a) => c + Math.round((a.balance ?? 0) * 100), 0) / 100
    return { say: [[`${owed ? 'You owe' : 'You have'} ${money(total)} across ${plural(list.length, 'account')}.`, 'Your balances are on the screen.'], ...checkIn(ctx, budget)], ...more }
  }
  const t = registerTotals(list)
  const parts = [list.some((a) => a.group === 'cash') && `${money(t.cash)} in cash`, list.some((a) => a.group === 'investments') && `${money(t.investments)} invested`].filter(Boolean)
  const owe = list.filter(isOwed).reduce((c, a) => c + Math.round((a.balance ?? 0) * 100), 0) / 100
  const groups = [['cash', 'Cash'], ['investments', 'Investments'], ['cards', 'Cards owed'], ['loans', 'Loans']].map(([id, title]) => ({ id, title, rows: list.filter((a) => a.group === id).map((a) => [a.name, a.balance == null ? 'not set' : money(a.balance)]) })).filter((g) => g.rows.length)
  return { say: [[`You have ${listed(parts) || 'nothing saved'}, and owe ${money(owe)}.`, 'Your balances are on the screen.'], ...checkIn(ctx, budget)], ...more, panel: { title: 'Balances', groups } }
}

/** The open accounts some words mean: "checking", "savings", "my cards", or null. */
function accountsFor(words, ctx) {
  const list = openAccounts(moneyOf(ctx))
  const w = plainWords(words.replace(MINE, '')).replace(/ (?:accounts?|balances?)$/, '')
  if (/^(?:cash|the bank|bank)$/.test(w) && !matching(w, list, (a) => a.name, true).length) return list.filter((a) => a.group === 'cash')
  if (/^(?:credit )?cards$/.test(w)) return list.filter((a) => a.group === 'cards')
  if (/^loans?$|^debts?$/.test(w)) return list.filter((a) => a.group === 'loans')
  if (/^(?:investments?|stocks|brokerage|retirement)$/.test(w) && !matching(w, list, (a) => a.name).length) return list.filter((a) => a.group === 'investments')
  const named = matching(w.replace(/ card$/, ''), list, (a) => a.name)
  return named.length ? named : matching(w, list, (a) => `${a.name} ${a.type ?? ''} ${a.institution ?? ''}`)
}

const longMonth = (label) => {
  const key = parseMonthLabel(label)
  return key ? `${monthName(key)} ${key.slice(0, 4)}` : label
}

function netWorth(ctx) {
  const budget = moneyOf(ctx)
  const band = overviewBand(budget, todayKey(ctx.now))
  if (band.netWorth == null) return { say: ['I can’t work out your net worth until there are accounts in the planner.'], choices: [page('Net worth', 'networth')] }
  const { change, since } = band.change ?? {}
  const way = !band.change ? '' : change > 0 ? `up ${money(change)}` : change < 0 ? `down ${money(-change)}` : 'the same'
  const from = band.change ? ` since ${longMonth(since)}` : ''
  return {
    say: [[`Your net worth is ${money(band.netWorth)}${way ? `, ${way}${from}` : ''}.`, way ? `Your net worth is ${way.split(' ')[0] === 'the' ? 'the same' : way.split(' ')[0]}${from}.` : 'Your net worth is on the screen.'], ...checkIn(ctx, budget)],
    panel: { title: 'Net worth', rows: [...(budget.netWorth.assets != null ? [['You have', money(budget.netWorth.assets)], ['You owe', money(budget.netWorth.liabilities ?? 0)]] : []), ['Net worth', money(band.netWorth)], ...(band.yearChange != null ? [['Since last year', `${band.yearChange > 0 ? '+' : ''}${money(band.yearChange)}`]] : [])] },
  }
}

function debtAnswer(words, ctx) {
  const debt = moneyOf(ctx)?.debt
  const list = debt?.debts ?? []
  const none = { say: ['There are no debts in the planner.'], choices: [page('Debt', 'debt')] }
  if (!debt) return none
  const rows = list.map((d) => [d.name, [money(d.balance), d.payoffDate].filter(Boolean).join(' · ')])
  const one = words ? matching(words, list) : []
  if (one.length)
    return withOne(one, {
      label: (d) => d.name,
      run: (d) => ({ say: [d.payoffDate ? [`${d.name} is paid off in ${longMonth(d.payoffDate)}, with ${money(d.balance)} to go.`, `${d.name} is paid off in ${longMonth(d.payoffDate)}.`] : [`${d.name} has ${money(d.balance)} to go, and no end date yet.`, `${d.name} has no end date yet.`]], panel: { title: d.name, rows: [['Owed', money(d.balance)], ...(d.payment != null ? [['Paying each month', money(d.payment)]] : []), ...(d.apr != null ? [['Rate', `${d.apr}%`]] : []), ...(d.payoffDate ? [['Paid off', longMonth(d.payoffDate)]] : [])] } }),
      none,
    })
  const { debtFreeDate, totalDebt, monthlyPayment } = debt.summary
  if (!list.length || /debt.free/i.test(debtFreeDate ?? '')) return list.length ? { say: ['You are debt-free already. Well done.'] } : none
  const missing = debt.missing?.length ? [`${someOf(debt.missing)} ${debt.missing.length === 1 ? 'needs its' : 'need their'} rate and payment filled in.`] : debt.noPlan ? ['The payments don’t cover the interest yet.'] : []
  return {
    say: [debtFreeDate ? [`You will be debt-free in ${longMonth(debtFreeDate)}, with ${money(totalDebt)} to go.`, `You will be debt-free in ${longMonth(debtFreeDate)}.`] : [`You owe ${money(totalDebt)}, and I can’t work out an end date.`, 'I can’t work out when you will be debt-free.'], ...missing],
    panel: { title: 'Debt', rows: [...rows, ...(monthlyPayment ? [['Paying each month', money(monthlyPayment)]] : [])] },
  }
}

function goalsAnswer(found, all) {
  const pct = (g) => Math.min(100, Math.round(goalPercent(g) ?? 0))
  const row = (g) => [g.name, [`${money(g.current ?? 0)}${g.target ? ` of ${money(g.target)}` : ''}`, goalPercent(g) != null ? `${pct(g)}%` : ''].filter(Boolean).join(' · ')]
  const note = { behind: 'It is behind schedule.', 'not-funded': 'Nothing is going into it at the moment.', reached: 'That one is done.' }
  if (found.length === 1) {
    const [g] = found
    return { say: [goalPercent(g) != null && g.target ? [`${g.name} has ${money(g.current ?? 0)} of ${money(g.target)}, ${pct(g)} percent.`, `${g.name} is ${pct(g)} percent there.`] : [`${g.name} has ${money(g.current ?? 0)}.`, `${g.name} is on the screen.`], ...(note[goalState(g)] ? [note[goalState(g)]] : [])], panel: { title: 'Savings goals', rows: [row(g), ...(g.monthly ? [['Going in each month', money(g.monthly)]] : [])] } }
  }
  const open = all.filter((g) => goalState(g) !== 'reached' && goalPercent(g) != null).sort((a, b) => goalPercent(b) - goalPercent(a))
  const behind = all.filter((g) => goalState(g) === 'behind')
  return { say: [`You have ${plural(all.length, 'savings goal')}${open.length ? `, and ${open[0].name} is the closest at ${pct(open[0])} percent` : ''}.`, ...(behind.length ? [`${someOf(behind.map((g) => g.name))} ${behind.length === 1 ? 'is' : 'are'} behind schedule.`] : [])], panel: { title: 'Savings goals', rows: all.map(row) } }
}

// ---------- What was spent before (the Money Vault's questions) ----------

const DAYS = [
  [/\b(?:so far )?today\b/, (d) => [d, d, 'today']],
  [/\byesterday\b/, (d) => [addDays(d, -1), addDays(d, -1), 'yesterday']],
  [/\b(?:so far )?this week\b/, (d) => [addDays(d, -fromDateKey(d).getDay()), d, 'this week']],
  [/\blast week\b/, (d) => [addDays(d, -fromDateKey(d).getDay() - 7), addDays(d, -fromDateKey(d).getDay() - 1), 'last week']],
  [/\b(?:in )?(?:the )?(?:last|past) (\d+) days\b/, (d, n) => [addDays(d, 1 - Number(n)), d, `the last ${n} days`]],
]
/** What you can still spend, or will: not a question about what's gone. */
const AHEAD = /\b(?:can|could|will|should|would|afford|have to|to spend|left|next|am i|budget)\b/
const RECORD = /\b(?:spen[dt]|spending|cost|costs|costed|earn|earned|purchases?|paid)\b/
const PAST = [
  /^(?:how much|how often|how many times|what|where|when|who|which|show me)\b.*\b(?:spen[dt]|spending|cost|costs|costed|earn|earned|income|purchases?|transactions?|paid|bought|buy|eat out|ate out|cash ?back|refunds?)\b/,
  /^how much (?:did|have|do) (?:i|we) (?:make|made|save|saved|keep|kept|bring home)\b/,
  /^(?:my |the |what(?:'s| is| was) (?:my |the )?)?(?:biggest|largest|top \w+|most expensive|average|total) .*\b(?:purchases?|expenses?|spending|stores?|month)\b/,
  /^(?:the )?(?:total )?cost of\b/,
  /^when did (?:i|we) last\b/,
  /^(?:purchases|spending|expenses) (?:over|under|on|at|in|above|below)\b/,
]

function pastSpending(t, ctx) {
  const today = todayKey(ctx.now)
  const all = openVault(ctx.data.moneyVault ?? null, ctx.data.budget.transactions, today)
  const span = DAYS.map(([re, make]) => [t.match(re), make]).find(([m]) => m)
  if (!span) return askVault(t, all)
  // The Vault goes by months, so a few days are asked of just those days' rows.
  const [from, to, name] = span[1](today, span[0][1])
  const rows = all.rows.filter((r) => r.date >= from && r.date <= to)
  const got = askVault(t.replace(span[0][0], ' '), { ...all, rows, first: from.slice(0, 7) })
  if (!got.ok) return got
  const read = got.read.replace(/, all your records\.$/, `, ${name}.`)
  const n = got.rows.length
  return rows.length && n ? { ...got, read, line: /^\d/.test(got.line) ? `${n} ${n === 1 ? 'purchase or payment' : 'purchases or payments'}.` : got.line, bars: n > 1 ? got.rows.slice(0, 12).map((r) => ({ label: r.name, value: Math.abs(r.amount) })) : [] } : { ...got, read, big: 'Nothing found', line: '', notes: [], bars: [] }
}

const inTime = (name) => (/^(?:[A-Z]|\d{4}|the |all )/.test(name) ? `in ${name}` : name)

function sayPast(got) {
  if (!got.ok) return { say: [`I found nothing about ${got.missing.length ? `“${listed(got.missing)}”` : 'that'} in your records.`, ...(got.near.length ? [`Did you mean ${listed(got.near.slice(0, 3)).replace(/ and ([^ ].*)$/, ' or $1')}?`] : [])], choices: [page('Money Vault', 'vault')] }
  // "Money spent on gas, February 2027." is the Vault's way of saying it back.
  const parts = got.read.replace(/\.$/, '').split(', ')
  const time = inTime(parts.at(-1))
  const about = `${parts[0].replace(/^(?:Money spent|Money in(?= from|$)|Bills)/, '')}${parts.length > 2 ? `, ${parts.slice(1, -1).join(', ')},` : ''} ${time}`
  const what = { spent: ['You spent', 'What you spent'], income: ['You brought in', 'Your income'] }[got.measure]
  const kept = got.notes.filter((n) => /^I /.test(n)).slice(0, 1)
  const more = { panel: got.bars.length > 1 ? { title: parts[0], rows: got.bars.slice(-12).map((b) => [b.label, got.kind === 'count' ? String(b.value) : money(b.value)]) } : null, choices: [page('Money Vault', 'vault')] }
  if (!got.rows.length) return { say: [`I found nothing${what ? about : `, ${time}`}.`, ...(got.line && !/^No rows/.test(got.line) ? [got.line] : []), ...kept], ...more }
  const plainSum = what && /^\$/.test(got.big) && /^\d+ (?:purchase|deposit)/.test(got.line)
  const line = got.line ? (/\$/.test(got.line) ? [got.line, ''] : got.line) : ''
  if (plainSum) return { say: [[`${what[0]} ${got.big}${about}.`, `${what[1]}${about} is on the screen.`], line, ...kept], ...more }
  const read = `${parts.join(', ')}`
  return { say: [/\$/.test(got.big) ? [`${read}: ${got.big}.`, `${read}: the figure is on the screen.`] : `${read}: ${got.big}.`, line, ...kept], ...more }
}

// ---------- Adding spending ----------

const AMT = '\\$?\\s?(\\d[\\d,]*(?:\\.\\d{1,2})?)(?! ?(?:%|percent|am\\b|pm\\b|miles|minutes|hours|pages|push|sit))(?: ?(?:dollars?|bucks|usd))?(?: and (\\d{1,2}) cents)?'
const ONES = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const NUMBER = `(?:${[...ONES, ...TENS].join('|')}|hundred|thousand)`
const WORDY = new RegExp(`\\b(?:an? )?${NUMBER}(?:[ -](?:and )?${NUMBER})*(?= (?:dollars?|bucks|cents)\\b)|\\ban?(?= (?:dollar|buck)\\b)`, 'gi')
/** "Twenty-five", "a hundred and ten" → 25, 110. */
function readNumber(words) {
  let [all, n] = [0, 0]
  for (const w of words.toLowerCase().split(/[ -]/)) {
    if (ONES.includes(w)) n += ONES.indexOf(w) + 1
    else if (TENS.includes(w)) n += (TENS.indexOf(w) + 2) * 10
    else if (w === 'hundred') n = (n || 1) * 100
    else if (w === 'thousand') [all, n] = [all + (n || 1) * 1000, 0]
  }
  return all + n || 1
}
/** Amounts said in words, as numbers. */
const digits = (s) => s.replace(WORDY, (w) => String(readNumber(w)))
const amountOf = (n, cents) => {
  const v = Number(n.replace(/,/g, '')) + (cents ? Number(cents) / 100 : 0)
  return v > 0 && v < 1e7 ? Math.round(v * 100) / 100 : null
}
/** Just an amount: "15", "it was $15.50", "make it 20 bucks". */
function onlyAmount(said) {
  const m = digits(said).match(new RegExp(`^(?:no,? |actually,? )*(?:(?:make|change) the (?:amount|price|total|cost)(?: to)?|make it|make that|it was|it's|it is|that was|change it to|about|should be)? ?${AMT}$`, 'i'))
  return m ? amountOf(m[1], m[2]) : null
}

const SPENT = [
  new RegExp(`^(?:i |we |i've |i have )?(?:just |already )?(?:spent|paid|dropped|blew) (?:about |around )?${AMT}(?: (.+))?$`, 'i'),
  new RegExp(`^(?:add|log|record|enter|save|put in) (?:an? |my |the )?(?:new )?(?:expense |purchase |transaction |spending |charge )?(?:of |for )?${AMT}(?: (.+))?$`, 'i'),
  new RegExp(`^${AMT}(?: ((?:at|on|for|from) .+))$`, 'i'),
]
/** "I bought coffee for $5 at Joe's", "log lunch $12", "I paid Pat $40": what it was comes first. */
const SPENT_ON = [new RegExp(`^(?:i |we |i've )?(?:just )?(?:bought|got|picked up|ordered) (.+?) for ${AMT}(?: (.+))?$`, 'i'), new RegExp(`^(?:log|record|enter) (?:an? |my )?(.+?)(?: for|:|,)? ${AMT.replace('\\$?', '(?=\\$|\\S+ (?:dollars?|bucks))\\$?')}(?: (.+))?$`, 'i'), new RegExp(`^(?:i |we |i've )(?:just )?paid (?:the |my )?(.+?) ${AMT}(?: (.+))?$`, 'i')]
const START = /^(?:add|log|record|enter|new|save) (?:an? |my |some )?(?:new )?(?:expense|purchase|spending|transaction|charge)$/i

/** "Charge $20 to my Gold card", "I used my Gold card for $20 at the store": the card comes first. */
const ON_CARD = [new RegExp(`^(?:i |we )?(?:just )?(?:charged?|put) ${AMT} (?:to|on) ((?:the |my )?.+? card)\\b ?(.*)$`, 'i'), new RegExp(`^(?:i |we )?(?:just )?used ((?:the |my )?.+?) for ${AMT} ?(.*)$`, 'i')]
const PRICED = new RegExp(`^(?:i |we )?(?:just )?(?:bought|got|ordered) (?:an? |the |some )?(?=\\$|\\d+(?:\\.\\d+)? ?dollar)${AMT} (?!(?:off|back|from|dollars?|bucks)\\b)(.+?)((?: (?:at|from|on|with|yesterday|today)\\b.*)?)$`, 'i')
/** "$30 on gas and $20 on food": the second is said on its own. */
const SECOND = new RegExp(`,? (?:and|then|plus) (?:another )?${AMT} (?:on|at|for) .+$`, 'i')

/** What was said as { amount, words, thing, more }, or null when it isn't spending. */
function readSpending(text) {
  const all = digits(text)
  const said = all.replace(SECOND, '')
  const got = readOne(said)
  return got && said !== all ? { ...got, more: true } : got
}
function readOne(said) {
  const charged = said.match(ON_CARD[0])
  if (charged) return { amount: amountOf(charged[1], charged[2]), words: `${charged[4]} with ${charged[3]}`.trim(), thing: '' }
  const used = said.match(ON_CARD[1])
  if (used) return { amount: amountOf(used[2], used[3]), words: `${used[4]} with ${used[1]}`.trim(), thing: '' }
  const priced = said.match(PRICED)
  if (priced) return { amount: amountOf(priced[1], priced[2]), words: priced[4].trim(), thing: priced[3] }
  for (const re of SPENT) {
    const m = said.match(re)
    // (A bare "add 3 eggs" isn't money: without "spent" it takes a $, "dollars", or a place.)
    if (m && (/spent|paid|dropped|blew/i.test(said) || /\$|dollars?|bucks/i.test(said) || (/^(?:at|for|on|from) /i.test(m[3] ?? '') && /\.\d\d|expense|purchase|transaction|spending|charge/i.test(said)))) return { amount: amountOf(m[1], m[2]), words: m[3] ?? '', thing: '' }
  }
  for (const re of SPENT_ON) {
    const m = said.match(re)
    if (m) return { amount: amountOf(m[2], m[3]), words: m[4] ?? '', thing: m[1] }
  }
  return null
}

/** A day already gone: "Friday" is last Friday, "March 20" said in March 3 is last year's. */
function pastDay(day, today) {
  if (day <= today) return day
  return daysBetween(today, day) <= 7 ? addDays(day, -7) : `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`
}

/** A place you've been, by what was said: { name, category, account }. */
function findPlace(words, budget, today) {
  const key = placeKey(words.replace(MINE, '').replace(/[’']/g, ''))
  if (!key) return null
  const places = placesUsed(budget, today)
  const same = (p) => placeKey(p.name.replace(/[’']/g, ''))
  return places.find((p) => same(p) === key) ?? places.find((p) => key.length > 3 && same(p).startsWith(`${key} `)) ?? null
}

/** The accounts some words mean, from the ones the form offers. */
function payingWith(words, budget) {
  const w = words.replace(MINE, '').replace(/ (?:card|account|credit card)$/i, '')
  return matching(w, accountChoices(budget), (a) => a)
}

/** The day and the card in the words, wherever they come: { date, accounts, rest }. */
function readDetails(words, budget, now) {
  const got = {}
  const kept = []
  for (const part of words.trim().split(/\s+(?=(?:at|on|for|from|with|using|off|through)\s)/i)) {
    const when = got.date ? {} : readWhen(part, now)
    if (when.day) got.date = pastDay(when.day, todayKey(now))
    const left = when.day ? when.rest : part
    const m = !got.accounts && left.match(/^(with|using|on|from|off|through|in) (.+)$/i)
    if (m) {
      const found = /^cash$/i.test(m[2]) && !payingWith(m[2], budget).length ? [''] : payingWith(m[2], budget)
      // "on groceries" is what it was for, even when a card's name is close.
      if (found.length && (/^(?:with|using)$/i.test(m[1]) || / card$|^my /i.test(m[2]) || !categoriesFor(m[2], budget).length)) {
        got.accounts = found
        continue
      }
    }
    if (left) kept.push(left)
  }
  return { ...got, rest: kept.join(' ') }
}

function spendingFrom({ amount, words, thing }, { data, now }) {
  const { budget } = data
  const today = todayKey(now)
  const { rest, date, accounts } = readDetails(words, budget, now)
  const at = rest.match(/(?:^|\s)(?:at|from|to) (.+?)(?=\s(?:on|for)\s|$)/i)?.[1] ?? (rest && !/^(?:on|for)\s/i.test(rest) ? rest.replace(/\s(?:on|for)\s.*$/i, '') : '')
  const what = (thing || (rest.match(/(?:^|\s)(?:on|for) (.+?)(?=\s(?:at|from)\s|$)/i)?.[1] ?? '')).replace(MINE, '')
  const known = at ? findPlace(at, budget, today) : null
  const place = known?.name ?? asTitle(at.replace(/^the /i, ''))
  // "At the movies" says what it was for too.
  const meant = what ? categoriesFor(what, budget) : at && !known ? categoriesFor(at, budget) : []
  const guess = place ? (known ?? guessCategory(budget.transactions, place)) : null
  const category = (meant.length === 1 && meant[0]) || guess?.category || ''
  const before = !place && what ? findPlace(what, budget, today) : null
  return {
    id: makeId(),
    amount,
    type: 'expense',
    date: date ?? today,
    description: place || before?.name || asTitle(what),
    notes: place && what && plain(what) !== plain(category) ? asTitle(what) : '',
    category: category || before?.category || '',
    account: accounts?.length === 1 ? accounts[0] : guess?.account || before?.account || lastSpendingAccount(budget, accountChoices(budget)),
    which: accounts?.length > 1 ? accounts : null,
  }
}

/** Something put right about spending that isn't saved yet: { amount, date, account, category, description }, or null. */
function correction(text, { data, now }) {
  const amount = onlyAmount(text)
  if (amount) return { amount }
  const said = text.replace(/^(?:no|actually|sorry|wait),? /i, '')
  const bare = said.replace(/^(?:it was|it's|that was|make it|make that|change it to|use|put it|on|with|it was on|it was with) /i, '')
  const when = readWhen(bare, now)
  if (when.day && when.rest === '') return { date: pastDay(when.day, todayKey(now)) }
  const at = said.match(/^(?:it was |make it )?at (.+)$/i)
  if (at) {
    const known = findPlace(at[1], data.budget, todayKey(now))
    return { description: known?.name ?? asTitle(at[1].replace(/^the /i, '')), ...(known?.category ? { category: known.category } : {}) }
  }
  const words = bare.replace(/^(?:under|in|on|with|for|as|to|category|file it under) /i, '')
  const card = payingWith(words, data.budget)
  const kinds = categoriesFor(words, data.budget)
  if (/^(?:under|category|for|as|file|(?:put|change).* (?:under|to))\b/i.test(said) && kinds.length === 1) return { category: kinds[0] }
  if (card.length === 1) return { account: card[0] }
  return kinds.length === 1 ? { category: kinds[0] } : null
}

/** A day that's gone or today: "yesterday", "on Friday", "on March 2". */
const dayGone = (day, today) => {
  const ago = daysBetween(day, today)
  return ago === 0 ? 'today' : ago === 1 ? 'yesterday' : ago > 0 && ago < 7 ? `on ${fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long' })}` : sayDay(day, today)
}
const dayCell = (day, today) => (day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : shortDay(day))
const told = (s, today) => `${s.description}${s.category && plain(s.category) !== plain(s.description) ? `, under ${s.category}` : ''}${s.account ? `, from ${s.account}` : ''}${s.date === today ? '' : `, ${dayGone(s.date, today)}`}`

/** Asks for what's missing, then shows it all and asks before it's saved. `saved`: it's already there, and being changed. */
function askSpending(s, ctx, saved = false) {
  const { data, now } = ctx
  const { budget } = data
  const today = todayKey(now)
  if (!s.amount)
    return {
      say: ['How much was it?'],
      reply: (_, later) => {
        const n = onlyAmount(later.said)
        if (n) return askSpending(spendingFrom({ amount: n, words: s.words ?? '', thing: '' }, later), later)
        const all = readSpending(/^(?:i |\$)/i.test(later.said) ? later.said : `I spent ${later.said}`)
        return all?.amount ? askSpending(spendingFrom(all, later), later) : null
      },
    }
  const soFar = { title: saved ? 'Change spending' : 'New spending', rows: [['Amount', money(s.amount)], ...(s.description ? [['Place', s.description]] : []), ...(s.account && !s.which ? [['Account', s.account]] : []), ['Day', dayCell(s.date, today)]] }
  if (s.which) return { panel: soFar, say: ['Which one did you use?'], choices: s.which.slice(0, 6).map((a) => ({ label: a, run: (later) => askSpending({ ...s, account: a, which: null }, later, saved) })) }
  if (!s.description)
    return {
      panel: soFar,
      say: ['Where was it?'],
      choices: [{ label: 'Skip', hear: (t) => /^(skip( it)?|i don't know|nowhere|no idea)$/.test(t), run: (later) => askSpending({ ...s, description: s.category || 'Spending' }, later, saved) }],
      reply: (_, later) => {
        const n = onlyAmount(later.said)
        if (n) return askSpending({ ...s, amount: n }, later, saved)
        const more = spendingFrom({ amount: s.amount, words: /^(?:at|on|for|from) /i.test(later.said) ? later.said : `at ${later.said}`, thing: '' }, later)
        return askSpending({ ...more, category: more.category || s.category, date: s.date, id: s.id }, later, saved)
      },
    }
  if (!s.category && !s.skip) {
    const pick = (category) => (later) => askSpending({ ...s, category, skip: !category }, later, saved)
    return {
      panel: soFar,
      say: [`Which category is ${s.description}?`],
      choices: [...categoryChoices(budget, 'expense', today).slice(0, 5).map((c) => ({ label: c, run: pick(c) })), { label: 'No category', hear: (t) => /^(none|skip( it)?|nothing|i don't know)$/.test(t), run: pick('') }],
      reply: (_, later) => {
        const found = categoriesFor(later.said.replace(/^(?:it was |it's |for |on |under )+/i, ''), later.data.budget)
        const fix = found.length === 1 ? { category: found[0] } : correction(later.said, later)
        return fix ? askSpending({ ...s, ...fix }, later, saved) : null
      },
    }
  }
  const row = s.category ? rowOf(budget, s.date.slice(0, 7), s.category) : null
  const was = saved ? budget.transactions.find((t) => t.id === s.id) : null
  // (What's already counted for it, when it's being changed.)
  const counted = was && was.category.toLowerCase() === s.category.toLowerCase() && was.date.slice(0, 7) === s.date.slice(0, 7) ? -was.amount : 0
  const left = row?.planned > 0 ? Math.round((row.remaining + counted - s.amount) * 100) / 100 : null
  const { which: _w, skip: _s, ...fields } = s
  return {
    say: [[`${money(s.amount)}: ${told(s, today)}.`, `${told(s, today)}.`], saved ? 'Shall I change it to that?' : 'Shall I save it?'],
    panel: { title: saved ? 'Change spending' : 'New spending', rows: [['Amount', money(s.amount)], ['Place', s.description], ['Category', s.category || 'None'], ['Account', s.account || 'None'], ['Day', dayCell(s.date, today)], ...(s.notes ? [['Note', s.notes]] : []), ...(left != null ? [[left < 0 ? `Over in ${row.name}` : `Leaves in ${row.name}`, money(Math.abs(left))]] : [])] },
    choices: yesOrNo({
      yes: saved ? 'Change it' : 'Save it',
      no: saved ? 'Leave it as it was' : 'Don’t save it',
      stay: saved ? 'It stays as it was.' : 'Nothing was saved.',
      hearYes: /^(save( (it|that))?|log it|add it|change it|(yes|yeah|yep|ok) (save|change|add) it)$/,
      hearNo: /^(don't( save| change)?( it| that)?|cancel( (it|that))?|scrap (it|that)|forget (it|that)|no don't)$/,
      run: () => ({
        say: [saved ? 'Changed.' : 'Saved.', ...(left == null ? [] : left < 0 ? [[`${row.name} is now ${money(-left)} over its plan.`, `${row.name} is now over its plan.`]] : [[`That leaves ${money(left)} in ${row.name}.`, left <= row.planned * 0.15 ? `${row.name} is nearly used up.` : '']])],
        change: { make: (d) => ({ ...d, budget: saved ? editTransaction(d.budget, s.id, fields) : addTransaction(d.budget, fields) }), back: saved ? `${s.description} is as it was.` : `${s.description} is off your transactions.` },
        it: { kind: 'spending', id: s.id },
      }),
    }),
    reply: (_, later) => {
      if (/^(?:no,? )?(?:that(?:'s| is)|it's|it is) (?:wrong|not right|incorrect)$|^(?:change|fix) (?:it|something)$/i.test(later.said)) return { ...askSpending(s, later, saved), say: ['What should I change?'] }
      const fix = correction(later.said, later)
      return fix ? askSpending({ ...s, ...fix }, later, saved) : null
    },
  }
}

const theSpending = ({ it, data }) => (it?.kind === 'spending' ? (data.budget?.transactions.find((t) => t.id === it.id) ?? null) : null)

// ---------- The commands ----------

const PAID = [/^(?:i |we )?(?:'ve |have |i've |we've )?(?:just |already )?paid (?:off )?(.+)$/i, /^mark (.+?) (?:as )?paid$/i, /^(.+?) (?:is|has been|was|got|are) (?:all )?paid(?: (.+))?$/i]
const ABOUT_BILL = [/^(?:when(?:'s| is| do i (?:have to |need to )?pay)|what day is) (?:the |my )?(.+?)(?: (?:bill|payment))?( due)?$/i, /^how much(?:'s| is| are| does| do i pay for) (?:the |my )?(.+?)(?: (?:bill|payment|subscription))?(?: (?:cost|due))?(?: (?:a|per|this) month)?$/i, /^(?:is|did(?: i pay)?|have i paid) (?:the |my )?(.+?)(?: (?:bill|payment))?( (?:paid|due|get paid|go through))?(?: yet)?$/i, /^what(?:'s| is) (?:the |my )?(.+?) (?:bill|payment|subscription)$/i]
const ODD = /^(?:(?:any|are there(?: any)?|is there|do i have(?: any)?|did i get|show me|check(?: for)?|what(?:'s| are| is)?)(?: (?:the|my|any))? )?(?:charge alerts?|double charges?|(?:odd|strange|weird|unusual|suspicious|wrong|new|fishy) (?:charges?|purchases?|transactions?|spending)|(?:(?:any|some)thing )(?:odd|strange|weird|unusual|suspicious|wrong|fishy)(?: (?:on|with|in) (?:my |the )?(?:cards?|charges|spending|money|accounts?|transactions))?)(?: (?:on|with|in) (?:my |the )?(?:cards?|accounts?|transactions|spending))?$/

export const MONEY = [
  {
    id: 'spend-fix', // "make it 15", about spending that was just saved
    group: 'Money',
    examples: [],
    changes: true,
    hear: (_, ctx) => {
      const t = theSpending(ctx)
      const fix = t && /^(?:make|change|it|that|actually|no|put|use|on|under|sorry)\b/i.test(ctx.said) ? correction(ctx.said, ctx) : null
      return fix ? { t, fix } : null
    },
    run: ({ t, fix }, ctx) => askSpending({ id: t.id, amount: Math.abs(t.amount), type: t.type, date: t.date, description: t.description, notes: t.notes, category: t.category, account: t.account, skip: !t.category, ...fix }, ctx, true),
  },
  {
    id: 'bill-paid',
    group: 'Money',
    examples: ['I paid the rent'],
    changes: true,
    hear: (_, { said, data, now }) => {
      if (!has(data) || /\bpaid (?:me|us)\b|get paid/i.test(said)) return null
      for (const re of PAID) {
        const m = digits(said).match(re)
        if (!m) continue
        // "I paid the rent $1,200 from Checking yesterday"
        const first = `${m[1]} ${m[2] ?? ''}`.trim()
        const paid = first.match(new RegExp(`^${AMT} (?:for|on|to) (.+)$`, 'i'))
        const middle = paid ? null : first.match(new RegExp(`^(.+?)(?:,| for)? (?=\\$|\\d+(?:\\.\\d\\d)? ?(?:dollars|bucks)\\b)${AMT}(?: (.+))?$`, 'i'))
        const amount = paid ? amountOf(paid[1], paid[2]) : middle ? amountOf(middle[2], middle[3]) : null
        const { rest, date, accounts } = readDetails(paid ? paid[3] : middle ? `${middle[1]} ${middle[4] ?? ''}`.trim() : first, data.budget, now)
        const found = matching(rest.replace(/ (?:bill|payment|subscription)$/i, ''), liveBills(data, todayKey(now)))
        if (found.length) return { found, pay: { ...(amount ? { amount } : {}), ...(date ? { date } : {}), ...(accounts?.length === 1 ? { account: accounts[0] } : {}) } }
      }
      return null
    },
    run: ({ found, pay }, ctx) => withOne(found, { label: (b) => b.name, run: (b, c = ctx) => askPaid(b, pay, c), none: null }),
  },
  {
    id: 'bill-pay', // JARVIS can't send money, only note that it was sent
    group: 'Money',
    examples: [],
    changes: true,
    hear: (_, { said, data, now }) => {
      const due = liveBills(data, todayKey(now))
      if (/^(?:i |we )?(?:just |already |have |'ve )?paid (?:the |my |all (?:the |my )?)?bills$/i.test(said)) return { found: due.filter((b) => b.dueDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5), many: true }
      const words = said.match(/^pay (?:off )?(.+?)(?: (?:bill|payment))?(?: now)?$/i)?.[1]
      const found = words ? matching(words, due, (b) => b.name, true) : []
      return found.length ? { found } : null
    },
    run: ({ found, many }, ctx) => {
      if (!found.length) return { say: ['No bills are waiting.'] }
      if (many) return { say: ['Which one? I note them one at a time.'], choices: found.map((b) => ({ label: b.name, run: (later) => askPaid(b, {}, later) })) }
      const asked = askPaid(found[0], {}, ctx)
      return { ...asked, say: ['I can’t send money, only note that you did.', ...asked.say] }
    },
  },
  {
    id: 'money-other',
    group: 'Money',
    examples: [],
    changes: false,
    hear: (_, { said, data, now }) => {
      if (/^(?:add|log|record|enter|new|create) (?:an? |my )?(?:new )?(bill|subscription)\b/i.test(said)) return { label: 'Bills', view: 'bills' }
      if (/^(?:add|log|record|enter|new|create) (?:an? |my )?(?:new )?paycheck\b/i.test(said)) return { label: 'Paychecks', view: 'paychecks' }
      // Paying a card or a loan is a move between accounts, not spending.
      const paid = said.match(/^(?:i |we )?(?:just |already )?paid (?:off |down )?(?:my |the )?(.+?)(?: \$?\d[\d,.]*(?: dollars?)?)?$/i)?.[1]
      if (paid && data.budget && accountsFor(paid.replace(/^\$?\d[\d,.]*(?: dollars?)? (?:to|on|for) (?:my |the )?/i, ''), { data, now }).some(isOwed)) return { label: 'Transactions', view: 'transactions' }
      if (/^(?:add|put|save|deposit) \$?\d.* (?:to|into|in|towards?) (?:my |the )?(?:savings|checking|.* ?(?:fund|account|goal))$/i.test(said)) return { label: 'Transactions', view: 'transactions' }
      const n = /\$ ?\d|\b\d[\d,.]* ?(?:dollars?|bucks)\b/i.test(said)
      if (n && (/\bpaid (?:me|us)\b|^i (?:just )?(?:got|was) (?:paid|refunded)|^i (?:just )?(?:received|earned|deposited|made)\b|\brefund\b|^i got .* back\b/i.test(said) || /^(?:i |we |i've )?(?:just )?(?:moved?|transfer(?:red)?|sen[dt]|put) .*\$? ?\d.* (?:to|into|from) /i.test(said))) return { label: 'Transactions', view: 'transactions' }
      return null
    },
    run: ({ label, view }) => ({ say: [view === 'transactions' ? 'Spending is all I enter, so money in and moves go on their page.' : `Those are added on the ${label} page.`, 'I have saved nothing.'], choices: [page(label, view)] }),
  },
  {
    id: 'spend',
    group: 'Money',
    examples: ['I spent $14 at Joe’s Diner', 'Log $30 for gas on my Gold card'],
    changes: true,
    hear: (_, { said, data, now }) => {
      if (!has(data)) return null
      if (START.test(said)) return { amount: null, words: '', thing: '' }
      if (/^(?:add|put) .*(?:on|to) (?:my |the )?(?:to ?-?do|task|calendar|grocery|list)/i.test(said)) return null
      const got = readSpending(said)
      if (got?.amount) return got
      // "I paid for dinner": how much is asked. (Things bought may be on the grocery list, so those are left to it.)
      const what = said.match(/^(?:i |we )(?:just )?(?:paid|spent (?:some )?money|spent some) ((?:for|at|on) [^\d$]+)$/i)
      if (what) return { amount: null, words: what[1], thing: '' }
      // "Groceries $80": only when it's a category or a place of yours.
      const short = digits(said).match(new RegExp(`^([^\\d$]{2,40}?)(?: for|:|,)? (?=\\$|\\S+ (?:dollars?|bucks)$)${AMT}$`, 'i'))
      return short && short[1].split(' ').length < 4 && (findPlace(short[1], data.budget, todayKey(now)) || categoriesFor(short[1], data.budget).length) ? { amount: amountOf(short[2], short[3]), words: '', thing: short[1] } : null
    },
    run: (asked, ctx) => {
      if (!asked.amount) return askSpending({ amount: null, words: asked.words }, ctx)
      const s = spendingFrom(asked, ctx)
      // "I paid $1,200 for the rent" was caught above; here the thing bought can still be a bill's name.
      const bill = asked.thing || /^(?:on|for) /i.test(asked.words) ? matching(asked.thing || readDetails(asked.words, ctx.data.budget, ctx.now).rest.replace(/^(?:on|for) /i, ''), liveBills(ctx.data, todayKey(ctx.now)), (b) => b.name, true)[0] : null
      if (!bill) {
        const first = askSpending(s, ctx)
        return asked.more ? { ...first, say: ['I take these one at a time, so here is the first.', ...first.say] } : first
      }
      return {
        say: [`Is that the ${bill.name} bill?`],
        choices: [
          { label: 'Yes, mark it paid', main: true, hear: (t) => /^(yes|yep|yeah|yes it is|it is|mark it paid)$/.test(t), run: (later) => askPaid(bill, { amount: s.amount, date: s.date, account: s.account }, later) },
          { label: 'No, just spending', hear: (t) => /^(no|nope|no it isn't|just spending)$/.test(t), run: (later) => askSpending(s, later) },
        ],
      }
    },
  },
  {
    id: 'left',
    group: 'Money',
    examples: ['How much is left to spend?', 'How much is left to eat out?'],
    changes: false,
    hear: (t, ctx) => {
      if (!has(ctx.data)) return null
      const sure = /\b(?:budget|spend|money)\b/.test(t)
      if (/^(?:how much|what)(?:'s| is| do i have| have i got| have i)?(?: money)?(?: is| do i have)?(?: still)? left(?: over)?(?: to spend)?(?: in (?:my |the )?budget)?(?: (?:this|for the|for this) month)?$/.test(t) && (sure || /^how much/.test(t))) return { all: true }
      if (/^(?:how much|what) (?:do i have|have i got) (?:left )?to spend(?: (?:this month|today))?$/.test(t)) return { all: true }
      if (/^(?:how much|what) (?:can|could|may) i (?:still )?spend(?: (?:this month|today|now))?$|^how much (?:more )?money do i have (?:left )?to spend(?: this month)?$/.test(t)) return { all: true }
      const m = t.match(/^(?:how much|what)(?:'s| is| do i have| have i got| have i)?(?: money)?(?: is)?(?: still)? left (?:over )?(?:to spend )?(?:on|for|in|to) (.+?)(?: budget)?(?: (?:this|for the|for this) month)?$/) ?? t.match(/^how much (?:more )?(?:can|could|may) i (?:still )?spend (?:on|for|at) (.+?)(?: this month)?$/) ?? t.match(/^(?:how much|what|how)(?:'s| is) (?:my |the )?(.+?) budget(?: (?:doing|looking))?$/) ?? t.match(/^(?:how much|what)(?:'s| is) (?:my |the )?budget (?:for|on) (.+)$/) ?? t.match(/^do i have (?:any |enough )?(?:money|budget)(?: left)? (?:for|to) (.+)$/) ?? t.match(/^can i (?:still )?afford (?:to )?(.+)$/) ?? t.match(/^how much (.+?) (?:money|budget) (?:is|do i have) left$/)
      return m && !/^(?:my|the)$/.test(m[1]) && ((sure && !/^can i|^do i/.test(t)) || categoriesFor(m[1], ctx.data.budget).length) ? { words: m[1] } : null
    },
    run: ({ all, words }, ctx) => (all ? leftInAll(ctx) : askLeft(words, ctx)),
  },
  {
    id: 'budget',
    group: 'Money',
    examples: ['Am I over budget?'],
    changes: false,
    hear: (t, { data }) => (has(data) && /^(?:am i (?:over|under|within|on)(?: my)? budget|how(?:'s| is| are) (?:my |the )?budgets?(?: (?:doing|looking|going))?|how am i doing (?:on|with) (?:my |the )?(?:budget|money|spending)|what(?:'s| is| am i) over budget|where am i over(?: budget)?|what am i overspending on|(?:did|have) i (?:go|gone) over(?: my)? budget)(?: (?:this month|today))?$/.test(t) ? {} : null),
    run: (_, ctx) => {
      const base = leftInAll(ctx)
      const rows = budgetAlerts(budgetMonth(ctx.data.budget, todayKey(ctx.now).slice(0, 7))).filter((r) => r.planned > 0)
      const over = rows.filter((r) => r.status === 'over')
      const near = rows.filter((r) => r.status === 'near')
      if (!base.panel) return base
      const names = (list) => someOf(list.map((r) => r.name))
      return {
        ...base,
        say: [base.say[0], ...(over.length ? [`${names(over)} ${over.length === 1 ? 'is' : 'are'} over.`] : []), ...(near.length ? [`${names(near)} ${near.length === 1 ? 'is' : 'are'} nearly used up.`] : []), ...(over.length || near.length ? [] : ['Every category is on track.'])],
        panel: { title: 'Budget', groups: [{ id: 'all', title: 'This month', rows: base.panel.rows }, ...(rows.length ? [{ id: 'look', title: 'Worth watching', rows: rows.slice(0, 8).map((r) => [r.name, r.remaining < 0 ? `${money(-r.remaining)} over` : `${money(r.remaining)} left`]) }] : [])] },
      }
    },
  },
  {
    id: 'card',
    group: 'Money',
    examples: ['Which card for groceries?', 'Which card should I use?'],
    changes: false,
    hear: (t, { said, data }) => {
      if (!has(data)) return null
      if (/^what(?:'s| is) (?:my |the )?card of the month$/.test(t)) return { month: true }
      const m = said.match(/^(?:which|what|what's (?:my |the )?best|what is (?:my |the )?best|best|the best)?(?:^| )(?:credit )?card(?: (?:should|do|can|would) i (?:use|pay with|swipe)| to use| is best| is the best| works best| do i use)?(?: (?:for|at|on|to buy|to pay for|when i buy|when buying|when i'm at) (.+))?$/i) ?? said.match(/^what (?:should|do) i (?:pay with|use to pay|swipe)(?: (?:for|at|on) (.+))?$/i) ?? said.match(/^what (?:card )?(?:should|do) i put (.+) on$/i)
      return m ? { words: m[1] ?? null } : null
    },
    run: ({ month, words }, ctx) => {
      if (!month) return askCard(words, ctx)
      const card = cardsNow(ctx).month
      return card ? { say: [`Your card of the month is the ${card}.`] } : { say: ['No card of the month is set.'], choices: [page('Card Guide', 'whichcard')] }
    },
  },
  {
    id: 'bills',
    group: 'Money',
    examples: ['What bills are coming up?'],
    changes: false,
    hear: (t, { now }) => {
      if (!/\bbills?\b/.test(t) || !/^(?:what|which|any|are there|do i have|how (?:much|many)|show me|tell me|when are)\b/.test(t) || /\b(?:spen[dt]|spending|cost|average|last|usually|did|paid)\b/.test(t) || !/\b(?:due|coming|upcoming|next|left|owe|late|overdue|today|tomorrow|week|month|have|pay|are)\b/.test(t)) return null
      const today = todayKey(now)
      if (/ (?:bill|payment)$/.test(t)) return null
      const [from, to, name] = SPANS.map(([re, make]) => (re.test(t) ? make(today) : null)).find(Boolean) ?? [today, addDays(today, 14), 'in the next two weeks']
      return { from, to, name, only: /\b(?:late|overdue)\b/.test(t) }
    },
    run: billsAhead,
  },
  {
    id: 'next-bill',
    group: 'Money',
    examples: ['What’s my next bill?'],
    changes: false,
    hear: (t) => (/^(?:what(?:'s| is)|when(?:'s| is)|which is) (?:my |the )?next bill(?: due)?$/.test(t) ? {} : null),
    run: (_, ctx) => {
      const today = todayKey(ctx.now)
      const next = liveBills(ctx.data, today).filter((b) => b.dueDate && b.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
      return next ? aboutBill(next, ctx) : { say: ['No bills are coming up.'], choices: [page('Bills', 'bills')] }
    },
  },
  {
    id: 'subscriptions',
    group: 'Money',
    examples: ['What do my subscriptions cost?'],
    changes: false,
    hear: (t) => (/^(?:what|how (?:much|many)|which|list|show me)\b.*\bsubscriptions\b/.test(t) && !/\b(?:did|spent|20\d\d|last)\b/.test(t) ? {} : null),
    run: (_, { data, now }) => {
      const { active, monthlyTotal, yearlyTotal } = subscriptionSummary(data.bills ?? [], todayKey(now))
      if (!active.length) return { say: ['There are no subscriptions on your list.'], choices: [page('Bills', 'bills')] }
      return { say: [[`You have ${plural(active.length, 'subscription')}: ${money(monthlyTotal)} a month, or ${money(yearlyTotal)} a year.`, `You have ${plural(active.length, 'subscription')}.`], ...(active.length > 1 && active[0].monthly != null ? [`${active[0].bill.name} costs the most.`] : [])], panel: { title: 'Subscriptions, a month', rows: active.map((r) => [r.bill.name, r.monthly == null ? 'no amount' : money(r.monthly)]) } }
    },
  },
  {
    id: 'payday',
    group: 'Money',
    examples: ['When is my next payday?'],
    changes: false,
    hear: (t) => (/^(?:when(?:'s| is| do i| will i)?|how (?:long|many days) (?:until|till)|how much(?:'s| is| will)?|what(?:'s| is)(?: the plan for)?|where(?:'s| is)|show me)(?: be)? (?:my |the )?(?:next |upcoming )?(?:payday|pay day|pay ?check|get paid(?: next)?|am i paid(?: next)?|plan for (?:my |the )?(?:next )?pay ?check)(?: (?:plan|going|be|going to be))?$/.test(t) ? {} : null),
    run: (_, ctx) => payday(ctx),
  },
  {
    id: 'networth',
    group: 'Money',
    examples: ['What’s my net worth?'],
    changes: false,
    hear: (t, { data }) => (has(data) && /^(?:what(?:'s| is)|how(?:'s| is| has)|how much is|tell me) (?:my |our )?net ?worth(?: (?:now|today|doing|looking|changed|change))*$|^how much am i worth$/.test(t) ? {} : null),
    run: (_, ctx) => netWorth(ctx),
  },
  {
    id: 'debt',
    group: 'Money',
    examples: ['When will I be debt-free?'],
    changes: false,
    hear: (t, ctx) => {
      if (!has(ctx.data)) return null
      if (/\bdebt free\b/.test(t) && !/^(?:add|open|remind)/.test(t)) return {}
      if (/^(?:how much|what) debt(?: (?:do i have|in total|in all|altogether|left|is left))*$|^(?:how much|what)(?:'s| is) my (?:total )?debt$/.test(t)) return {}
      const words = t.match(/^(?:when|how long|how much)\b.*?\b(?:will |until |till |is )?(?:the |my )?(.+?) (?:be |is |gets? )?(?:paid off|left to pay)$/)?.[1]?.trim().replace(/^(?:will|until|till|is) (?:the |my )?/, '') ?? t.match(/^(?:how much|what)(?:'s| is| do i have| do i owe)?(?: still)? left on (?:the |my )?(.+)$/)?.[1]
      return words && matching(words, moneyOf(ctx)?.debt?.debts ?? []).length ? { words } : null
    },
    run: ({ words }, ctx) => debtAnswer(words, ctx),
  },
  {
    id: 'goals',
    group: 'Money',
    examples: ['How are my savings goals?'],
    changes: false,
    hear: (t, ctx) => {
      const items = has(ctx.data) ? (moneyOf(ctx)?.goals?.items ?? []) : []
      if (/^(?:how|what|show me)\b.*\b(?:savings? goals?|my goals)\b/.test(t)) return { found: [] }
      const words = t.match(/^how(?:'s| is| are| close (?:am i to|is)| far (?:along )?(?:am i (?:on|with)|is)) (?:the |my )?(.+?)(?: (?:goal|fund))?(?: (?:doing|going|coming along|looking))?$/)?.[1] ?? t.match(/^how much (?:have i saved|is saved|do i have saved|did i save|have i put away|is) (?:for|in|toward|towards) (?:the |my )?(.+?)(?: goal)?$/)?.[1] ?? t.match(/^(?:what(?:'s| is)|how much is) (?:the |my )?(.+? (?:goal|fund))$/)?.[1]
      const found = words ? matching(words.replace(/ goal$/, ''), items) : []
      return found.length ? { found } : null
    },
    run: ({ found }, ctx) => {
      const all = moneyOf(ctx)?.goals?.items ?? []
      return all.length ? goalsAnswer(found, all) : { say: ['There are no savings goals yet.'], choices: [page('Savings', 'savings')] }
    },
  },
  {
    id: 'balance',
    group: 'Money',
    examples: ['What’s my checking balance?'],
    changes: false,
    hear: (t, ctx) => {
      if (!has(ctx.data)) return null
      if (/^(?:what(?:'s| are| is)|show me|tell me|how are|check) (?:all )?(?:of )?(?:my |the )?(?:account )?(?:balances|accounts)$|^how much money do i have$/.test(t)) return { found: openAccounts(moneyOf(ctx)), all: true }
      if (/^(?:how much|what) do i owe(?: (?:in total|in all|altogether|now|right now))?$/.test(t)) return { found: openAccounts(moneyOf(ctx)).filter(isOwed), all: true }
      if (/^(?:what|which) (?:credit )?cards do i have$/.test(t)) return { found: openAccounts(moneyOf(ctx)).filter((a) => a.group === 'cards'), all: true }
      const words = t.match(/^(?:what(?:'s| is)|show me|tell me|check) (?:the |my )?(.+?) balance$/)?.[1] ?? t.match(/^(?:what(?:'s| is) )?(?:the |my )?balances? (?:of|on|in|for) (.+)$/)?.[1] ?? t.match(/^(?:how much|what)(?:'s| is| do i have| money is| money do i have| cash is)? (?:in|on) (.+)$/)?.[1] ?? t.match(/^(?:how much|what) do i owe on (.+)$/)?.[1] ?? t.match(/^how much (cash|savings) do i have$/)?.[1] ?? t.match(/^how much are (?:the |my )?(.+?)(?: worth)?$/)?.[1]
      const found = words ? accountsFor(words, ctx) : []
      return found.length ? { found } : / balance$|\bi owe on\b/.test(t) && words ? { found, words } : null
    },
    run: ({ found, all, words }, ctx) => (found.length ? balancesOf(found, ctx) : { say: [all ? 'There are no accounts in the planner yet.' : `I can’t find an account called “${words}”.`], choices: [page('Net worth', 'networth')] }),
  },
  {
    id: 'charges',
    group: 'Money',
    examples: ['Any odd charges?'],
    changes: false,
    hear: (t, { data }) => (has(data) && (ODD.test(t) || /^did any (?:prices|subscriptions|bills) (?:go|went|gone) up$/.test(t)) ? {} : null),
    run: (_, { data, now }) => {
      const { alerts, found } = chargeAlerts(data.budget, data.bills ?? [], todayKey(now))
      if (!alerts.length && !found.length) return { say: ['Nothing looks out of place.'] }
      const place = (a) => a.title.split(' · ')[0]
      return {
        say: [...(alerts.length ? [`${alerts.length === 1 ? 'One charge is' : `${alerts.length} charges are`} worth a look: ${someOf([...new Set(alerts.map(place))])}.`] : ['No charge looks odd.']), ...(found.length ? [`${someOf(found.map((f) => f.name))} ${found.length === 1 ? 'looks like a subscription that isn’t' : 'look like subscriptions that aren’t'} on your list.`] : [])],
        panel: { title: 'Charges', groups: [{ id: 'alerts', title: 'Worth a look', rows: alerts.slice(0, 10).map((a) => [a.title, a.label]) }, { id: 'found', title: 'Not on your list', rows: found.slice(0, 10).map((f) => [f.name, `${money(f.amount)} a ${f.unit}`]) }].filter((g) => g.rows.length) },
        choices: [alerts.length ? page('Transactions', 'transactions') : page('Bills', 'bills')],
      }
    },
  },
  {
    id: 'bill',
    group: 'Money',
    examples: ['When is the rent due?'],
    changes: false,
    hear: (_, { said, data, now }) => {
      for (const re of ABOUT_BILL) {
        const m = said.match(re)
        if (!m) continue
        const sure = Boolean(m[2]) || /^how much|(?:bill|payment|subscription)\b/i.test(said)
        const found = matching(m[1], liveBills(data, todayKey(now)), (b) => b.name, !sure)
        if (found.length) return { found }
      }
      return null
    },
    run: ({ found }, ctx) => withOne(found, { label: (b) => b.name, run: (b, c = ctx) => aboutBill(b, c), none: null }),
  },
  {
    id: 'spent',
    group: 'Money',
    examples: ['What did I spend on gas last month?', 'What did I spend this week?'],
    changes: false,
    hear: (t, ctx) => {
      if (!has(ctx.data) || AHEAD.test(t) || !PAST.some((re) => re.test(t))) return null
      const got = pastSpending(t, ctx)
      return got.ok || RECORD.test(t) ? { got } : null
    },
    run: ({ got }) => sayPast(got),
  },
  {
    id: 'money-again', // "what about groceries?", after one of those questions
    group: 'Money',
    examples: [],
    changes: false,
    hear: (t, ctx) => {
      const words = ctx.it?.kind === 'money' ? t.match(/^(?:and |what about |how about |and what about |and for |for |at )+(?:the |my )?(.+)$/)?.[1] : null
      if (!words) return null
      if (ctx.it.ask === 'card') return purchaseOf(words, ctx) ? { words } : null
      const found = ctx.it.ask === 'left' ? categoriesFor(words, ctx.data.budget) : accountsFor(words, ctx)
      return found.length ? { words, found } : null
    },
    run: ({ words, found }, ctx) => (ctx.it.ask === 'card' ? askCard(words, ctx) : ctx.it.ask === 'left' ? askLeft(words, ctx) : balancesOf(found, ctx)),
  },
]
