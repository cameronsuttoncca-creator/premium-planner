// Goals, debt and investments kept in the app (Step 104, Step D; designs GL1, DB1, IN1).
// On Money source App these are worked out from your accounts instead of the spreadsheet:
//   - a goal linked to an account counts that account's balance (from the monthly check-in);
//     a goal with no account keeps its own total that you add money to;
//   - the debt payoff plan uses each card's and loan's balance plus the rate and minimum you add
//     once, an order (highest interest first or smallest first) and an extra amount a month;
//   - investment accounts' balances come from the check-in, with holdings you list yourself;
//   - the card of the month comes from a 12-month rotation in Which card?.
// Everything you type is kept in budget.moneyPlans. The first time it's needed it starts from what
// was copied from the spreadsheet, so nothing has to be typed again.

import { makeId } from './tasks'
import { daysBetween } from './dates'
import { liveNetWorth } from './accountsApp'
import { followTransactions } from './accountBalances'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const cents = (n) => Math.round(n * 100) / 100
const num = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
const str = (v, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const isMonth = (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
const isDay = (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)
const lower = (s) => String(s ?? '').trim().toLowerCase()

export const REWARD_TYPES = ['Cash back', 'Points', 'Miles']

export const STRATEGIES = [
  { id: 'avalanche', label: 'Highest interest first' },
  { id: 'snowball', label: 'Smallest first' },
]

/** "2026-12" → "Dec 2026". */
/** "2027-12-12" → "Dec 12, 2027" */
export const dayText = (d) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`
export const monthText = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`
/** "2026-12" plus n months. */
export function addMonths(m, n) {
  const i = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
}
/** Whole months from a to b ("YYYY-MM"). */
export const monthsBetween = (a, b) => Number(b.slice(0, 4)) * 12 + Number(b.slice(5, 7)) - (Number(a.slice(0, 4)) * 12 + Number(a.slice(5, 7)))

/** "Jun 2027", "06/2027", "2027-06-30" or "6/30/2027" → "2027-06", else null. */
export function parseMonthText(v) {
  const s = String(v ?? '').trim()
  let m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/)
  if (m) {
    const i = MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase())
    return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, '0')}`
  }
  m = s.match(/^(\d{4})-(\d{2})(-\d{2})?$/)
  if (m) return isMonth(`${m[1]}-${m[2]}`) ? `${m[1]}-${m[2]}` : null
  m = s.match(/^(\d{1,2})\/(?:\d{1,2}\/)?(\d{4})$/)
  if (m) return isMonth(`${m[2]}-${m[1].padStart(2, '0')}`) ? `${m[2]}-${m[1].padStart(2, '0')}` : null
  return null
}

const openAccounts = (budget) => (budget?.accounts?.list ?? []).filter((a) => !a.closed)
const byName = (list, name) => list.find((a) => lower(a.name) === lower(name)) ?? null

// ---------- Saved data ----------

/** Cleans saved plans. null when nothing has been saved yet. */
export function normalizeMoneyPlans(raw) {
  if (!raw || typeof raw !== 'object') return null
  const goals = (Array.isArray(raw.goals) ? raw.goals : [])
    .filter((g) => g && str(g.name))
    .map((g) => ({
      id: str(g.id, 80) ?? makeId(),
      name: str(g.name, 80),
      target: Math.max(0, cents(num(g.target) ?? 0)),
      targetMonth: isMonth(g.targetMonth) ? g.targetMonth : null,
      accountId: str(g.accountId, 80),
      saved: num(g.saved) != null ? Math.max(0, cents(num(g.saved))) : 0,
      monthly: num(g.monthly) != null && num(g.monthly) > 0 ? cents(num(g.monthly)) : null,
      notes: str(g.notes, 200),
    }))
  const d = raw.debt && typeof raw.debt === 'object' ? raw.debt : {}
  const details = {}
  for (const [id, x] of Object.entries(d.details && typeof d.details === 'object' ? d.details : {})) {
    if (!x || typeof x !== 'object') continue
    const apr = num(x.apr)
    const minimum = num(x.minimum)
    details[id] = {
      apr: apr != null && apr >= 0 && apr <= 100 ? cents(apr) : null,
      minimum: minimum != null && minimum >= 0 ? cents(minimum) : null,
      promoEnd: isMonth(x.promoEnd) ? x.promoEnd : null,
      include: x.include !== false,
    }
  }
  const invest = {}
  for (const [id, x] of Object.entries(raw.invest && typeof raw.invest === 'object' ? raw.invest : {})) {
    if (!x || typeof x !== 'object') continue
    const contributions = num(x.contributions) != null ? cents(num(x.contributions)) : null
    // Step 258: what you put in is for one year. Amounts saved before that was kept were all typed in 2026.
    const year = Number.isInteger(x.year) ? x.year : 2026
    invest[id] = { contributions, year: contributions == null ? null : year, notes: str(x.notes, 200) }
  }
  const holdings = (Array.isArray(raw.holdings) ? raw.holdings : [])
    .filter((h) => h && str(h.accountId, 80) && (str(h.ticker, 12) || str(h.name, 80)))
    .map((h) => ({
      id: str(h.id, 80) ?? makeId(),
      accountId: str(h.accountId, 80),
      ticker: str(h.ticker, 12)?.toUpperCase() ?? null,
      name: str(h.name, 80),
      shares: num(h.shares) != null && num(h.shares) >= 0 ? Math.round(num(h.shares) * 10000) / 10000 : null,
    }))
  const rotation = {}
  for (const [k, v] of Object.entries(raw.rotation && typeof raw.rotation === 'object' ? raw.rotation : {})) {
    if (/^(1[0-2]|[1-9])$/.test(k) && str(v, 80)) rotation[k] = str(v, 80)
  }
  // Batch 2 item 1: card rewards typed by hand, by card name: { type, balance, value, updatedOn }.
  const rewards = {}
  for (const [k, x] of Object.entries(raw.rewards && typeof raw.rewards === 'object' ? raw.rewards : {})) {
    if (!x || typeof x !== 'object' || !lower(k)) continue
    const bal = num(x.balance)
    const val = num(x.value)
    rewards[lower(k).slice(0, 80)] = {
      type: REWARD_TYPES.includes(x.type) ? x.type : 'Cash back',
      balance: bal != null && bal >= 0 ? cents(bal) : null,
      value: val != null && val >= 0 ? cents(val) : null,
      updatedOn: typeof x.updatedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.updatedOn) ? x.updatedOn : null,
    }
  }
  const extra = num(d.extra)
  // Step 107: the debts are their own list (not your accounts), so loan groups stay separate and
  // credit cards stay off. null = not made yet (it's then copied from the spreadsheet once).
  const loans = Array.isArray(d.loans)
    ? d.loans
        .filter((l) => l && str(l.name, 80))
        .map((l) => {
          const apr = num(l.apr)
          const minimum = num(l.minimum)
          return {
            id: str(l.id, 80) ?? makeId(),
            name: str(l.name, 80),
            lender: str(l.lender, 80),
            type: str(l.type, 40),
            balance: Math.max(0, cents(Math.abs(num(l.balance) ?? 0))),
            apr: apr != null && apr >= 0 && apr <= 100 ? cents(apr) : null,
            minimum: minimum != null && minimum >= 0 ? cents(minimum) : null,
            promoEnd: isMonth(l.promoEnd) ? l.promoEnd : null,
            ...laterFields(l),
            last: l.last === true,
          }
        })
    : null
  return {
    goals,
    debt: { strategy: d.strategy === 'snowball' ? 'snowball' : 'avalanche', extra: extra != null && extra > 0 ? cents(extra) : 0, details, loans },
    invest,
    holdings,
    rotation,
    rewards,
  }
}

/**
 * The plans to start from: what's saved, or (the first time) built from what was copied from the
 * spreadsheet, matching goals, debts and investments to accounts by name. Ids made here are fixed
 * (seed-…) so the same item keeps the same id until it is first saved.
 */
const laterFields = (l) => {
  const laterApr = num(l.laterApr)
  const both = laterApr != null && laterApr >= 0 && laterApr <= 100 && isMonth(l.laterFrom)
  return { nextDue: isDay(l.nextDue) ? l.nextDue : null, laterApr: both ? cents(laterApr) : null, laterFrom: both ? l.laterFrom : null }
}

const isCard = (type) => /credit|card/i.test(type ?? '')

/** The debt list to start from: the spreadsheet's Debt Payoff Planner (cards left out), else your loan accounts. */
export function seedLoans(budget, details = {}) {
  const copied = (budget?.debt?.debts ?? []).filter((d) => !isCard(d.type) && Math.abs(d.balance ?? 0) > 0)
  if (copied.length) {
    return copied.map((d, i) => ({
      id: `seed-loan-${i}`,
      name: d.name,
      lender: d.lender ?? null,
      type: d.type ?? null,
      balance: Math.abs(d.balance),
      apr: d.apr ?? null,
      minimum: d.minimum ?? d.payment ?? null,
      promoEnd: null,
      ...laterFields(d),
      // Your spreadsheet keeps the auto loan last, so the extra goes to the student loans.
      last: /auto/i.test(d.type ?? d.name),
    }))
  }
  return openAccounts(budget)
    .filter((a) => a.group === 'loans' && Math.abs(a.balance ?? 0) > 0)
    .map((a, i) => ({
      id: `seed-loan-a${i}`,
      name: a.name,
      lender: a.institution ?? null,
      type: a.type ?? null,
      balance: Math.abs(a.balance),
      apr: details[a.id]?.apr ?? null,
      minimum: details[a.id]?.minimum ?? null,
      promoEnd: details[a.id]?.promoEnd ?? null,
      last: /auto/i.test(a.type ?? a.name),
    }))
}

const withLoans = (budget, plans) => (plans.debt.loans ? plans : { ...plans, debt: { ...plans.debt, loans: seedLoans(budget, plans.debt.details) } })

export function seedMoneyPlans(budget, today) {
  if (budget?.moneyPlans) return withLoans(budget, budget.moneyPlans)
  return withLoans(budget, firstPlans(budget, today))
}

function firstPlans(budget, today) {
  const accts = openAccounts(budget)
  const goals = (budget?.goals?.items ?? []).map((g, i) => {
    const acct = g.account ? byName(accts, g.account) : null
    return {
      id: `seed-goal-${i}`,
      name: g.name,
      target: g.target ?? 0,
      targetMonth: parseMonthText(g.targetDate),
      accountId: acct?.id ?? null,
      saved: acct ? 0 : (g.current ?? 0),
      monthly: g.monthly ?? null,
      notes: g.notes ?? null,
    }
  })
  const s = budget?.debt?.summary ?? {}
  const details = {}
  for (const d of budget?.debt?.debts ?? []) {
    const acct = byName(accts, d.name)
    if (acct) details[acct.id] = { apr: d.apr ?? null, minimum: d.minimum ?? d.payment ?? null, promoEnd: null, include: true }
  }
  const invest = {}
  const holdings = []
  for (const a of budget?.investments?.accounts ?? []) {
    const acct = byName(accts, a.name)
    if (!acct) continue
    invest[acct.id] = { contributions: a.contributions ?? null, year: Number((a.updated ?? '').slice(-4)) || yearNow(today), notes: a.notes ?? null }
  }
  ;(budget?.investments?.holdings ?? []).forEach((h, i) => {
    const acct = byName(accts, h.account)
    if (acct) holdings.push({ id: `seed-holding-${i}`, accountId: acct.id, ticker: h.ticker, name: h.name, shares: h.shares })
  })
  const rotation = {}
  const com = budget?.accounts?.cardOfMonth ?? budget?.overview?.cardOfMonth
  if (com && today) rotation[String(Number(today.slice(5, 7)))] = com
  return normalizeMoneyPlans({
    goals,
    debt: { strategy: /snowball|smallest/i.test(s.strategy ?? '') ? 'snowball' : 'avalanche', extra: s.extraPayment ?? 0, details },
    invest,
    holdings,
    rotation,
  })
}

const withPlans = (budget, plans) => ({ ...budget, moneyPlans: normalizeMoneyPlans(plans) })

// ---------- Changes ----------

/** Add (id null) or change a goal. Returns { budget } or { error }. */
export function saveGoal(budget, id, fields, today) {
  const plans = seedMoneyPlans(budget, today)
  const name = str(fields.name, 80)
  const target = num(fields.target)
  if (!name) return { error: 'Give the goal a name.' }
  if (!(target > 0)) return { error: 'Type a target above $0.' }
  if (plans.goals.some((g) => g.id !== id && lower(g.name) === lower(name))) return { error: `You already have a goal called "${name}".` }
  const accountId = str(fields.accountId, 80)
  if (accountId && !openAccounts(budget).some((a) => a.id === accountId)) return { error: 'That account was closed. Pick another.' }
  const goal = {
    name,
    target,
    targetMonth: isMonth(fields.targetMonth) ? fields.targetMonth : null,
    accountId,
    monthly: num(fields.monthly),
    notes: fields.notes,
  }
  const goals = id ? plans.goals.map((g) => (g.id === id ? { ...g, ...goal } : g)) : [...plans.goals, { id: makeId(), saved: 0, ...goal }]
  return { budget: withPlans(budget, { ...plans, goals }) }
}

export function deleteGoal(budget, id, today) {
  const plans = seedMoneyPlans(budget, today)
  return withPlans(budget, { ...plans, goals: plans.goals.filter((g) => g.id !== id) })
}

/** Add money to (or, with a negative amount, take it out of) a goal that has no account. */
export function addToGoal(budget, id, amount, today) {
  const plans = seedMoneyPlans(budget, today)
  const a = num(amount)
  if (a == null) return budget
  return withPlans(budget, { ...plans, goals: plans.goals.map((g) => (g.id === id && !g.accountId ? { ...g, saved: Math.max(0, cents(g.saved + a)) } : g)) })
}

export function setDebtPlan(budget, fields, today) {
  const plans = seedMoneyPlans(budget, today)
  return withPlans(budget, { ...plans, debt: { ...plans.debt, ...fields } })
}

export function setDebtDetails(budget, accountId, fields, today) {
  const plans = seedMoneyPlans(budget, today)
  return withPlans(budget, { ...plans, debt: { ...plans.debt, details: { ...plans.debt.details, [accountId]: { ...plans.debt.details[accountId], ...fields } } } })
}

/** Which debts each loan account stands for: Map(account → its debts). Unclear accounts are left out. */
function debtsByAccount(budget, loans) {
  const accounts = (budget.accounts?.list ?? []).filter((a) => !a.closed && a.group === 'loans')
  const out = new Map()
  const unclear = new Set()
  for (const l of loans) {
    const lender = lower(l.lender)
    let fits = lender ? accounts.filter((a) => lower(a.name).includes(lender) || lower(a.institution) === lender) : []
    if (!fits.length) fits = accounts.filter((a) => lower(a.name) === lower(l.name))
    if (!fits.length) continue
    let mine = fits[0]
    if (fits.length > 1) {
      const plain = new Set([...lender.split(/\W+/), 'loan', 'loans', ''])
      const words = lower(`${l.name} ${l.type ?? ''}`).split(/\W+/).filter((w) => !plain.has(w))
      const scored = fits.map((a) => ({ a, n: lower(a.name) === lower(l.name) ? 100 : lower(a.name).split(/\W+/).filter((w) => words.includes(w)).length })).sort((x, y) => y.n - x.n)
      if (!scored[0].n || scored[0].n === scored[1].n) {
        fits.forEach((a) => unclear.add(a))
        continue
      }
      mine = scored[0].a
    }
    out.set(mine, [...(out.get(mine) ?? []), l])
  }
  for (const a of unclear) out.delete(a)
  return out
}

/**
 * Step 194: the other way round. After a check-in or an edit, the debt an account stands for gets the
 * account's new balance, so the payoff plan uses it too. `ids` are the accounts you gave a balance.
 * When several debts share one account there's no telling which was paid, so those stay as they are.
 */
export function loansFollowAccounts(budget, ids, today) {
  if (!budget.accounts?.list) return budget
  const plans = seedMoneyPlans(budget, today)
  const next = new Map()
  for (const [a, mine] of debtsByAccount(budget, plans.debt.loans)) {
    const owed = cents(Math.abs(a.balance ?? 0))
    if (ids.includes(a.id) && mine.length === 1 && cents(mine[0].balance) !== owed) next.set(mine[0].id, owed)
  }
  if (!next.size) return budget
  return withPlans(budget, { ...plans, debt: { ...plans.debt, loans: plans.debt.loans.map((l) => (next.has(l.id) ? { ...l, balance: next.get(l.id) } : l)) } })
}

/**
 * Each loan account's balance follows the debts it stands for (e.g. the Nelnet groups add up to
 * "Nelnet Student Loans"). Step 180: a lender can hold several accounts (an auto loan and a mortgage),
 * so then each debt goes to the one account whose name fits it best. If that isn't clear, those
 * accounts keep the balances you gave them.
 */
function syncLoanAccounts(budget, loans) {
  if (!budget.accounts?.list) return budget
  const sums = new Map([...debtsByAccount(budget, loans)].map(([a, mine]) => [a, mine.reduce((n, l) => n + l.balance, 0)]))
  const list = budget.accounts.list.map((a) => {
    if (!sums.has(a)) return a
    const total = cents(sums.get(a))
    return { ...a, balance: (a.balance ?? 0) < 0 ? -total : total }
  })
  return { ...budget, accounts: { ...budget.accounts, list } }
}

/** Add (id null) or change a debt. Returns { budget } or { error }. */
export function saveLoan(budget, id, fields, today) {
  const plans = seedMoneyPlans(budget, today)
  const name = str(fields.name, 80)
  if (!name) return { error: 'Give the debt a name.' }
  const balance = num(fields.balance)
  if (balance == null || balance < 0) return { error: 'Type what you still owe (0 or more).' }
  if ((num(fields.laterApr) != null) !== isMonth(fields.laterFrom)) return { error: 'For a rate that changes later, fill in both the new rate and the month it starts.' }
  if (plans.debt.loans.some((l) => l.id !== id && lower(l.name) === lower(name))) return { error: `You already have a debt called "${name}".` }
  const loan = {
    name,
    lender: str(fields.lender, 80),
    type: str(fields.type, 40),
    balance,
    apr: num(fields.apr),
    minimum: num(fields.minimum),
    promoEnd: isMonth(fields.promoEnd) ? fields.promoEnd : null,
    ...laterFields(fields),
    last: fields.last === true,
  }
  const loans = id ? plans.debt.loans.map((l) => (l.id === id ? { ...l, ...loan } : l)) : [...plans.debt.loans, { id: makeId(), ...loan }]
  const next = withPlans(budget, { ...plans, debt: { ...plans.debt, loans } })
  return { budget: syncLoanAccounts(next, next.moneyPlans.debt.loans) }
}

/** "4.74% from Aug 2028" for a debt whose rate goes up later, else null (nothing once it has started). */
export const laterRateText = (d, today) => (d.laterApr != null && d.laterFrom && d.laterFrom > today.slice(0, 7) ? `${d.laterApr}% from ${monthText(d.laterFrom)}` : null)

/** "Next payment due Dec 12, 2027" while that day is still ahead, else null. */
export const nextDueText = (d, today) => (d.nextDue && d.nextDue >= today ? `Next payment due ${dayText(d.nextDue)}` : null)

// What "Use these numbers" takes from the spreadsheet's debts, and how each is shown.
const SHEET_LOAN_FIELDS = [
  ['balance', 'owed', (v) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2 })}`],
  ['apr', 'rate', (v) => `${v}%`],
  ['minimum', 'minimum', (v) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2 })}`],
  ['nextDue', 'next payment', (v) => dayText(v)],
  ['laterApr', 'later rate', (v) => `${v}%`],
  ['laterFrom', 'later rate starts', (v) => monthText(v)],
]

/** Step 202: how the spreadsheet's copied debts differ from the app's: [{ name, text }] (empty when they agree). */
export function sheetDebtChanges(budget, plans) {
  if (!budget?.debt?.debts?.length || !plans.debt.loans) return []
  const out = []
  for (const d of seedLoans(budget)) {
    const mine = plans.debt.loans.find((l) => lower(l.name) === lower(d.name))
    if (!mine) {
      out.push({ name: d.name, text: 'new' })
      continue
    }
    const parts = SHEET_LOAN_FIELDS.filter(([f]) => d[f] != null && d[f] !== mine[f]).map(([f, label, show]) => `${label} ${show(d[f])}`)
    if (parts.length) out.push({ name: mine.name, text: parts.join(', ') })
  }
  const extra = budget.debt.summary?.extraPayment
  if (extra != null && cents(extra) !== plans.debt.extra) out.push({ name: 'Extra each month', text: `$${extra.toFixed(2)}` })
  return out
}

/** Takes those numbers. Debts only in the app, and blanks in the spreadsheet, are left as they are. */
export function takeSheetDebts(budget, today) {
  const plans = seedMoneyPlans(budget, today)
  if (!sheetDebtChanges(budget, plans).length) return budget
  const loans = [...plans.debt.loans]
  for (const d of seedLoans(budget)) {
    const i = loans.findIndex((l) => lower(l.name) === lower(d.name))
    if (i < 0) loans.push({ ...d, id: makeId() })
    else loans[i] = { ...loans[i], ...Object.fromEntries(SHEET_LOAN_FIELDS.filter(([f]) => d[f] != null).map(([f]) => [f, d[f]])) }
  }
  const next = withPlans(budget, { ...plans, debt: { ...plans.debt, loans, extra: budget.debt.summary?.extraPayment ?? plans.debt.extra } })
  return syncLoanAccounts(next, next.moneyPlans.debt.loans)
}

export function deleteLoan(budget, id, today) {
  const plans = seedMoneyPlans(budget, today)
  return withPlans(budget, { ...plans, debt: { ...plans.debt, loans: plans.debt.loans.filter((l) => l.id !== id) } })
}

/** "Put in this year" is saved with this year; leaving it empty keeps an earlier year's amount as that year's. */
export function setInvestDetails(budget, accountId, { contributions = null, ...fields }, today) {
  const plans = seedMoneyPlans(budget, today)
  const old = plans.invest[accountId]
  const put = contributions == null && old?.year < yearNow(today) ? {} : { contributions, year: yearNow(today) }
  return withPlans(budget, { ...plans, invest: { ...plans.invest, [accountId]: { ...old, ...fields, ...put } } })
}

/** Add (id null) or change a holding. Returns { budget } or { error }. */
export function saveHolding(budget, id, fields, today) {
  const plans = seedMoneyPlans(budget, today)
  const ticker = str(fields.ticker, 12)
  const name = str(fields.name, 80)
  if (!ticker && !name) return { error: 'Type a ticker or a fund name.' }
  const shares = num(fields.shares)
  if (shares != null && shares < 0) return { error: 'Shares can’t be below 0.' }
  const h = { accountId: fields.accountId, ticker, name, shares }
  const holdings = id ? plans.holdings.map((x) => (x.id === id ? { ...x, ...h } : x)) : [...plans.holdings, { id: makeId(), ...h }]
  return { budget: withPlans(budget, { ...plans, holdings }) }
}

export function deleteHolding(budget, id, today) {
  const plans = seedMoneyPlans(budget, today)
  return withPlans(budget, { ...plans, holdings: plans.holdings.filter((h) => h.id !== id) })
}

/** Set (or clear, with null) the card of the month for a month 1-12. */
export function setRotation(budget, month, card, today) {
  const plans = seedMoneyPlans(budget, today)
  const rotation = { ...plans.rotation }
  if (card) rotation[String(month)] = card
  else delete rotation[String(month)]
  return withPlans(budget, { ...plans, rotation })
}

/** Type a card's rewards (balance, kind, what it's worth); null clears them. */
export function setCardRewards(budget, card, fields, today) {
  const plans = seedMoneyPlans(budget, today)
  const rewards = Object.fromEntries(Object.entries(plans.rewards ?? {}).filter(([k]) => k !== lower(card)))
  if (fields) rewards[lower(card)] = { ...fields, updatedOn: today }
  return withPlans(budget, normalizeMoneyPlans({ ...plans, rewards }))
}

/** A card's rewards as the money pages show them: typed ones first, else what was copied. */
export function rewardsShown(typed, copied, card) {
  if (!typed) return copied ?? null
  const cash = typed.type === 'Cash back'
  const balance = typed.balance == null ? null : cash ? `$${typed.balance.toFixed(2)}` : typed.balance.toLocaleString('en-US')
  return {
    card,
    account: copied?.account ?? card,
    type: typed.type,
    balance,
    value: typed.value ?? (cash ? typed.balance : null),
    month: copied?.month ?? null,
    updatedOn: typed.updatedOn,
    typed: true,
  }
}

// ---------- Worked out ----------

/** Each goal with its progress, what it needs a month, when it'll be reached and its status. */
export function goalsFrom(budget, plans, today) {
  const accts = openAccounts(budget)
  const now = today.slice(0, 7)
  // Step 207: goals sharing one account share its money. Each fills up in turn, in the list's order, and
  // the last one holds whatever is left, so together they never show more than the account has.
  const left = new Map(accts.map((a) => [a.id, Math.max(0, a.balance ?? 0)]))
  const sharing = (id) => plans.goals.filter((x) => x.accountId === id)
  const items = plans.goals.map((g) => {
    const acct = g.accountId ? accts.find((a) => a.id === g.accountId) : null
    const group = acct ? sharing(acct.id) : []
    const pot = acct ? left.get(acct.id) : 0
    const current = cents(!acct ? g.saved : g === group.at(-1) ? pot : Math.min(pot, g.target))
    if (acct) left.set(acct.id, pot - current)
    const remaining = cents(Math.max(0, g.target - current))
    const percent = g.target ? Math.round((current / g.target) * 100) : null
    const monthsLeft = g.targetMonth ? Math.max(1, monthsBetween(now, g.targetMonth)) : null
    const needed = monthsLeft && remaining > 0 ? Math.ceil(remaining / monthsLeft) : null
    const estimate = remaining > 0 && g.monthly ? monthText(addMonths(now, Math.ceil(remaining / g.monthly))) : null
    const status = remaining <= 0 ? 'Reached' : !g.monthly ? 'Not funded' : needed != null && needed > g.monthly ? 'Behind' : 'On track'
    return {
      id: g.id,
      accountId: g.accountId,
      name: g.name,
      account: acct?.name ?? null,
      sharedWith: group.filter((x) => x !== g).map((x) => x.name),
      target: g.target,
      current,
      remaining,
      monthly: g.monthly,
      targetDate: g.targetMonth ? monthText(g.targetMonth) : null,
      targetMonth: g.targetMonth,
      percent,
      estimate,
      needed,
      status,
      notes: g.notes,
      manual: !acct,
    }
  })
  const target = cents(items.reduce((s, g) => s + g.target, 0))
  const saved = cents(items.reduce((s, g) => s + Math.min(g.current, g.target), 0))
  return { items, target, saved, percent: target ? Math.round((saved / target) * 100) : null, behind: items.filter((g) => g.status === 'Behind').length }
}

/** The debts in the plan's order, with what each pays a month. Ones marked "pay last" go last. */
function debtOrder(budget, plans, extra) {
  const list = (plans.debt.loans ?? [])
    .filter((l) => l.balance > 0)
    .map((l) => ({ a: { id: l.id, name: l.name, institution: l.lender, type: l.type, balance: l.balance }, d: { apr: l.apr, minimum: l.minimum, promoEnd: l.promoEnd, nextDue: l.nextDue, laterApr: l.laterApr, laterFrom: l.laterFrom }, last: l.last }))
  const now = budget.__today
  const rateNow = (x) => (x.d.promoEnd && now && x.d.promoEnd >= now ? 0 : (x.d.apr ?? 0))
  // Step 203: with the same rate, the spreadsheet's order; debts it doesn't have come after, as added.
  const copied = (budget.debt?.debts ?? []).map((d) => lower(d.name))
  const place = (x) => (copied.includes(lower(x.a.name)) ? copied.indexOf(lower(x.a.name)) : copied.length)
  list.sort(
    (x, y) =>
      // Highest interest first. "Pay last" ones go last. (Equal ones stay in the order they were added.)
      Number(x.last) - Number(y.last) || rateNow(y) - rateNow(x) || place(x) - place(y),
  )
  return {
    left: [],
    order: list.map((x, i) => ({ ...x, min: cents(x.d.minimum ?? 0), pay: cents((x.d.minimum ?? 0) + (i === 0 ? extra : 0)) })),
  }
}

/**
 * Month-by-month payoff, worked out the same way as the spreadsheet's Debt Payoff Planner:
 * interest is added, every debt gets its minimum, and the extra goes to the first debt still open
 * in the order. When a debt is paid off, its minimum joins the extra from the next month on
 * (anything left over in the month it's paid off isn't moved). null when the payments don't
 * cover the interest.
 * Step 202, also like the spreadsheet: a loan paid ahead gets no minimum until the month its next
 * payment is due (that money goes to the first debt instead), and a later rate counts from its month.
 */
export function simulatePayoff(order, start, maxMonths = 600) {
  const left = order.map((x) => Math.abs(x.a.balance))
  const interest = order.map(() => 0)
  const done = order.map(() => null)
  const mins = order.map((x) => x.min ?? x.pay)
  let pool = order.reduce((s, x, k) => s + (x.pay - mins[k]), 0)
  if (!(order.reduce((s, x) => s + x.pay, 0) > 0)) return null
  let first = null
  const totals = [] // still owed at the start of each month (the chart)
  for (let i = 0; i < maxMonths; i++) {
    const total = left.reduce((a, b) => a + b, 0)
    if (total < 0.005) return { months: i, payoff: done, interest: interest.map(cents), totals }
    totals.push(cents(total))
    if (i === 0) first = total
    if (i === 12 && total >= first) return null
    const month = addMonths(start, i)
    order.forEach((x, k) => {
      if (left[k] <= 0) return
      const apr = x.d.promoEnd && month <= x.d.promoEnd ? 0 : ((x.d.laterFrom && month >= x.d.laterFrom ? x.d.laterApr : x.d.apr) ?? 0)
      const add = left[k] * (apr / 100 / 12)
      left[k] += add
      interest[k] += add
    })
    const target = left.findIndex((v) => v > 0.005)
    const freed = []
    const ahead = order.map((x) => Boolean(x.d.nextDue) && month < x.d.nextDue.slice(0, 7))
    const spare = pool + mins.reduce((s, m, k) => s + (ahead[k] && left[k] > 0.005 ? m : 0), 0)
    order.forEach((x, k) => {
      if (left[k] <= 0.005) return
      left[k] -= Math.min(left[k], (ahead[k] ? 0 : mins[k]) + (k === target ? spare : 0))
      if (left[k] < 0.005) {
        left[k] = 0
        done[k] = i + 1
        freed.push(k)
      }
    })
    freed.forEach((k) => {
      pool += mins[k]
    })
  }
  return null
}

/**
 * Payoff milestones like the spreadsheet's: each loan in the order it's paid off, and where its
 * monthly payment rolls once it's gone (the first loan still open). The last one says Debt-free.
 */
export function payoffMilestones(order, run, start) {
  if (!run) return []
  const when = order.map((x, k) => ({ k, m: run.payoff[k] })).filter((x) => x.m != null)
  when.sort((a, b) => a.m - b.m || a.k - b.k)
  // Step 202: a payment goes to the first loan still open in the order (where the plan really sends
  // it), which isn't always the next one to be paid off: a car loan can finish in between.
  const min = (k) => order[k].min ?? order[k].pay
  let pool = order.reduce((s, x, k) => s + (x.pay - min(k)), 0)
  const open = order.map((x, k) => k).filter((k) => run.payoff[k] != null)
  return when.map(({ k, m }) => {
    const amount = min(k) + (open[0] === k ? pool : 0)
    pool += min(k)
    open.splice(open.indexOf(k), 1)
    const next = open[0]
    return {
      loan: order[k].a.name,
      movesTo: next != null ? order[next].a.name : 'Debt-free',
      when: monthText(addMonths(start, m - 1)),
      amount: next != null ? cents(amount) : null,
      newPayment: next != null ? cents(pool + min(next)) : null,
    }
  })
}

/** The Debt tab's numbers, in the same shape as the spreadsheet's Debt Payoff Planner. */
export function debtFrom(budget, plans, today) {
  // Like the spreadsheet, payments start next month: this month's are already planned or paid.
  const start = addMonths(today.slice(0, 7), 1)
  const b = { ...budget, __today: today.slice(0, 7) }
  const extra = plans.debt.extra ?? 0
  const { order, left } = debtOrder(b, plans, extra)
  const run = simulatePayoff(order, start)
  const base = extra > 0 ? simulatePayoff(debtOrder(b, plans, 0).order, start) : null
  const totalDebt = cents([...order.map((x) => x.a), ...left].reduce((s, a) => s + Math.abs(a.balance ?? 0), 0))
  const missing = order.filter((x) => x.d.minimum == null || x.d.apr == null).map((x) => x.a.name)
  const debts = order.map((x, k) => ({
    id: x.a.id,
    name: x.a.name,
    lender: x.a.institution ?? null,
    type: x.a.type ?? 'Loan',
    last: x.last,
    balance: Math.abs(x.a.balance),
    apr: x.d.apr,
    minimum: x.d.minimum,
    extra: k === 0 && extra > 0 ? extra : null,
    payment: x.pay,
    priority: k + 1,
    months: run?.payoff[k] ? String(run.payoff[k]) : null,
    payoffDate: run?.payoff[k] ? monthText(addMonths(start, run.payoff[k] - 1)) : null,
    interest: run ? run.interest[k] : null,
    notes: [x.d.promoEnd && `0% until ${monthText(x.d.promoEnd)}`, x.last && 'Paid last'].filter(Boolean).join(' · ') || null,
    promoEnd: x.d.promoEnd,
    nextDue: x.d.nextDue ?? null,
    laterApr: x.d.laterApr ?? null,
    laterFrom: x.d.laterFrom ?? null,
  }))
  const projectedInterest = run ? cents(run.interest.reduce((a, c) => a + c, 0)) : null
  return {
    summary: {
      totalDebt,
      monthlyPayment: cents(order.reduce((s, x) => s + x.pay, 0)),
      debtFreeDate: run && order.length ? monthText(addMonths(start, run.months - 1)) : order.length ? null : 'Debt-free',
      projectedInterest,
      monthsLeft: run ? String(run.months) : null,
      strategy: 'Highest interest first',
      extraPayment: extra,
      projectionStarts: monthText(start),
    },
    debts,
    milestones: payoffMilestones(order, run, start),
    // Step 194: the chart is drawn from the same month-by-month plan as the figures above it.
    curve:
      run && order.length
        ? {
            months: run.totals.map((total, i) => ({ label: monthText(addMonths(start, i)), total })),
            paidOff: order
              .map((x, k) => ({ name: x.a.name, month: run.payoff[k] - 1, label: monthText(addMonths(start, run.payoff[k] - 1)) }))
              .sort((p, q) => p.month - q.month),
          }
        : null,
    sheetChanges: sheetDebtChanges(budget, plans),
    left: left.map((a) => ({ id: a.id, name: a.name })),
    missing,
    noPlan: order.length > 0 && !run,
    savedByExtra:
      run && base ? { interest: cents(Math.max(0, base.interest.reduce((a, c) => a + c, 0) - projectedInterest)), months: Math.max(0, base.months - run.months) } : null,
  }
}

const yearNow = (today) => (today ? Number(today.slice(0, 4)) : new Date().getFullYear())

/** What you put in this year, and what an earlier year came to (Step 258). */
function putIn(x, year) {
  if (x?.contributions == null) return { contributions: null }
  return x.year === year ? { contributions: x.contributions } : { contributions: null, earlier: { year: x.year, amount: x.contributions } }
}

/** Investment accounts (balances from the check-in) with the holdings you've listed. */
export function investmentsFrom(budget, plans, today) {
  const accts = openAccounts(budget).filter((a) => a.group === 'investments')
  const accounts = accts.map((a) => ({
    id: a.id,
    name: a.name,
    institution: a.institution ?? null,
    type: a.type ?? null,
    balance: a.balance ?? null,
    ...putIn(plans.invest[a.id], yearNow(today)),
    updated: a.updatedOn ? `${a.updatedOn.slice(5, 7)}/${a.updatedOn.slice(8, 10)}/${a.updatedOn.slice(0, 4)}` : null,
    notes: plans.invest[a.id]?.notes ?? null,
  }))
  const holdings = plans.holdings
    .filter((h) => accts.some((a) => a.id === h.accountId))
    .map((h) => ({ id: h.id, accountId: h.accountId, account: accts.find((a) => a.id === h.accountId).name, ticker: h.ticker, name: h.name, shares: h.shares }))
  return { accounts, holdings, total: cents(accounts.reduce((s, a) => s + (a.balance ?? 0), 0)) }
}

/** The card list (from your card accounts) and this month's card from the rotation. */
export function overviewFrom(budget, plans, today) {
  const cards = openAccounts(budget).filter((a) => a.group === 'cards')
  const was = budget?.overview?.cards ?? []
  return {
    ...(budget?.overview ?? { ratios: [] }),
    cards: cards.map((a) => {
      const copied = was.find((c) => lower(c.card) === lower(a.name)) ?? { card: a.name, account: a.name, type: 'Credit card', balance: null, value: null, month: null }
      return rewardsShown(plans.rewards?.[lower(a.name)], copied, copied.card)
    }),
    cardOfMonth: plans.rotation[String(Number(today.slice(5, 7)))] ?? null,
  }
}

/**
 * The budget as the money pages see it on App: goals, debt, investments and the card list worked
 * out from your accounts and plans. On Spreadsheet the budget is shown as it is.
 */
export function appMoneyView(saved, today) {
  if (!saved?.accounts) return saved
  const budget = followTransactions(saved, today) // Step 210: every page sees balances with your transactions in
  const plans = seedMoneyPlans(budget, today)
  const accounts = budget.accounts.list.map((a) => {
    const typed = a.group === 'cards' ? plans.rewards?.[lower(a.name)] : null
    const shown = typed ? rewardsShown(typed, a.rewards, a.name) : null
    const r = shown ? { ...a, rewards: { type: shown.type, balance: shown.balance, value: shown.value, month: shown.month, card: shown.card, updatedOn: shown.updatedOn } } : a
    return r.updatedOn ? { ...r, daysSince: daysBetween(r.updatedOn, today) } : r
  })
  const b = { ...budget, accounts: { ...budget.accounts, list: accounts } }
  const overview = overviewFrom(b, plans, today)
  return {
    ...b,
    accounts: { ...b.accounts, cardOfMonth: overview.cardOfMonth },
    netWorth: liveNetWorth(b, today),
    goals: goalsFrom(b, plans, today),
    debt: debtFrom(b, plans, today),
    investments: investmentsFrom(b, plans, today),
    overview,
    moneyPlans: plans,
  }
}
