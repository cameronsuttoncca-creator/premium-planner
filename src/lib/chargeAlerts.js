// Charge alerts (Step 212): looks through your transactions for charges worth a second look, and for
// subscriptions that aren't on your Subscriptions list.
//
//   double: the same place, amount and account twice, on the same day or the day after
//   price:  a repeating charge costs more than last time (or more than the subscription says)
//   odd:    much more than you ever paid at a place where you usually pay about the same
//
// Worked out each time; only what you dismissed is saved (budget.chargesOk). It would rather miss
// something than cry wolf, so every rule wants a clear pattern.

import { yearlyEstimate } from './bills'
import { normalizeChargesOk } from './budget'
import { addDays, daysBetween, fromDateKey } from './dates'
import { findDoubles } from './doubles'
import { formatMoney } from './money'
import { stepDate } from './repeat'
import { placeKey } from './transactions'
import { tidyPlace } from './usualPlaces'

const RECENT = 30 // days a one-time alert stays
const ACTIVE = 45 // days since the last charge for a monthly one to count as still going
const SMALLEST = 500 // cents; two bus fares aren't news

const cents = (n) => Math.round(Math.abs(n) * 100)
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)]
const shortDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** Remember that an alert (or a found subscription) was looked at; `on: false` takes that back. */
export function setChargeOk(budget, id, on = true) {
  const rest = (budget.chargesOk ?? []).filter((x) => x !== id)
  const { chargesOk: _, ...others } = budget
  const next = normalizeChargesOk(on ? [...rest, id] : rest)
  return next.length ? { ...others, chargesOk: next } : others
}

/** Every place you paid in the last three years: Map of place → its charges, oldest first. */
function chargesByPlace(transactions, today) {
  const from = addDays(today, -1100)
  const places = new Map()
  for (const t of transactions) {
    if (!(t.amount < 0) || t.type === 'transfer' || t.date > today || t.date < from) continue
    const key = placeKey(t.description)
    if (key.length < 3) continue
    if (!places.has(key)) places.set(key, [])
    places.get(key).push({ t, c: cents(t.amount), date: t.date })
  }
  for (const list of places.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return places
}

/** The same charge a day apart is one, so a double charge doesn't hide a subscription. */
const oncePerDay = (list) => list.filter((x, i) => !i || x.c !== list[i - 1].c || daysBetween(list[i - 1].date, x.date) > 1)

/**
 * Charges that come back every month (three or more) or every year (two or more), at a price that
 * holds still between changes. 'month', 'year' or null.
 */
function rhythm(list) {
  const gaps = list.slice(1).map((x, i) => daysBetween(list[i].date, x.date))
  if (!gaps.length) return null
  const steps = list.slice(1).filter((x, i) => x.c !== list[i].c).length
  if (gaps.length >= 2) {
    const monthly = gaps.filter((g) => g >= 25 && g <= 36).length
    const missed = gaps.filter((g) => g >= 54 && g <= 68).length
    if (monthly + missed === gaps.length && missed <= 1 && steps <= Math.max(1, Math.floor(list.length / 6))) return 'month'
  }
  if (gaps.every((g) => g >= 350 && g <= 381) && list.every((x, i) => !i || Math.abs(x.c - list[i - 1].c) <= list[i - 1].c * 0.25)) return 'year'
  return null
}

const stillGoing = (last, every, today) => daysBetween(last.date, today) <= (every === 'month' ? ACTIVE : 380)

const words = (key) => ` ${key} `
/** Does a bill go by this place's name? "Netflix" and "netflix com" do. */
const sameName = (billKey, key) => billKey.length >= 3 && (words(key).includes(words(billKey)) || words(billKey).includes(words(key)))

const nameFor = (list) => tidyPlace((list.findLast((x) => x.t.origin === 'manual') ?? list.at(-1)).t.description)
const idsOf = (list) => list.map((x) => x.t.id)

function doubleCharges(key, list, today) {
  const groups = new Map()
  for (const x of list) {
    if (x.t.origin === 'bill') continue // a payment recorded from Bills has its own Undo there
    const g = `${x.c}|${(x.t.account ?? '').toLowerCase()}`
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g).push(x)
  }
  const refunds = (first) => (t) => t.amount > 0 && t.type !== 'transfer' && cents(t.amount) === first.c && t.date >= first.date && placeKey(t.description) === key
  const out = []
  for (const charges of groups.values()) {
    if (charges[0].c < SMALLEST) continue
    const runs = []
    for (const x of charges) {
      const run = runs.at(-1)
      if (run && daysBetween(run.at(-1).date, x.date) <= 1) run.push(x)
      else runs.push([x])
    }
    const run = runs.at(-1)
    // Something you do often (a daily coffee) isn't a double charge.
    if (run.length < 2 || run.length > 3 || runs.filter((r) => r.length > 1).length > 1) continue
    if (daysBetween(run.at(-1).date, today) > RECENT) continue
    const sameDay = run[0].date === run.at(-1).date
    const n = run.length
    out.push({
      id: `double|${key}|${run[0].c}|${run[0].date}|${n}`,
      kind: 'double',
      label: 'Possible double charge',
      title: `${nameFor(run)} · ${formatMoney(run[0].c / 100)} ${n === 2 ? 'twice' : `${n} times`}`,
      note: `Same place and amount${run[0].t.account ? ', same account' : ''}, ${sameDay ? `on ${shortDay(run[0].date)}` : `${shortDay(run[0].date)} and ${shortDay(run.at(-1).date)}`}.`,
      see: n === 2 ? 'See both' : `See all ${n}`,
      ok: n === 2 ? 'Both are right' : 'They’re right',
      ids: idsOf(run),
      date: run.at(-1).date,
      refunded: refunds(run[0]),
    })
  }
  return out
}

/** Going up, from the last price to this one; null when it isn't a real rise. */
function rise(from, to) {
  return to - from >= 50 && to <= from * 1.6 ? to - from : null
}

function priceAlert(key, list, every, bill, today) {
  const last = list.at(-1)
  if (last.t.origin === 'bill' || daysBetween(last.date, today) > ACTIVE) return null
  let from = null
  let perYear = null
  if (bill) {
    from = cents(bill.amount)
    // The old price was charged around the same time too: another plan from the same company.
    if (list.some((x) => x !== last && x.c === from && daysBetween(x.date, last.date) < 20)) return null
    perYear = yearlyEstimate({ ...bill, amount: (last.c - from) / 100 })
  } else if (every && list.length > 1) {
    from = list.at(-2).c
    perYear = ((last.c - from) / 100) * (every === 'month' ? 12 : 1)
  }
  if (from == null || !rise(from, last.c)) return null
  return {
    id: `price|${key}|${last.c}`,
    kind: 'price',
    label: 'Price went up',
    title: `${bill?.name ?? nameFor(list)} · ${formatMoney(from / 100)} → ${formatMoney(last.c / 100)}`,
    note: perYear ? `About ${formatMoney(perYear, { whole: true })} more a year.` : `Charged ${shortDay(last.date)}.`,
    see: 'See charges',
    ok: 'Got it',
    ...(bill ? { billId: bill.id, amount: last.c / 100 } : {}),
    ids: idsOf(list),
    date: last.date,
  }
}

function oddCharge(key, list, today) {
  // The latest recent one that stands out from what came before it. The list is in date order, so days are
  // compared as they're written; counting the days between every two charges was slow (Step 221).
  const recent = addDays(today, -RECENT)
  for (let i = list.length - 1; i >= 3 && list[i].date >= recent; i--) {
    const x = list[i]
    const from = addDays(x.date, -400)
    const before = []
    for (let k = i - 1; k >= 0 && list[k].date >= from; k--) before.push(list[k].c)
    if (before.length < 3) continue
    const most = Math.max(...before)
    const least = Math.min(...before)
    // Only where you usually pay about the same: at a big store any amount is normal.
    if (most > least * 3 || x.c < most * 1.4 || x.c < median(before) * 1.6 || x.c - most < 2000) continue
    const usual = [least, most].map((c) => formatMoney(c / 100, { whole: true }))
    return {
      id: `odd|${key}|${x.date}|${x.c}`,
      kind: 'odd',
      label: 'More than usual',
      title: `${nameFor([x])} · ${formatMoney(x.c / 100)}`,
      note: usual[0] === usual[1] ? `It’s usually about ${usual[0]}.` : `It’s usually ${usual[0]} to ${usual[1]}.`,
      see: 'See charges',
      ok: 'That’s right',
      ids: idsOf(list),
      date: x.date,
    }
  }
  return null
}

function foundSubscription(id, list, every, today) {
  const last = list.at(-1)
  const first = fromDateKey(list[0].date)
  const year = first.getFullYear() === fromDateKey(today).getFullYear() ? undefined : 'numeric'
  const since = first.toLocaleDateString('en-US', { month: 'long', year })
  return {
    id,
    name: nameFor(list),
    amount: last.c / 100,
    unit: every,
    account: last.t.account ?? '',
    note: [last.t.account, every === 'month' ? `about every month since ${since}` : `once a year, last on ${shortDay(last.date)}`].filter(Boolean).join(' · '),
    category: last.t.category ?? '',
    started: first.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    lastDate: last.date,
  }
}

/** { alerts, found }: what's worth a look (most important first) and subscriptions not on your list. */
export function chargeAlerts(budget, bills, today) {
  const ok = new Set(budget.chargesOk ?? [])
  const places = chargesByPlace(budget.transactions, today)
  const live = bills.filter((b) => b.repeat && !b.done && !(b.subscription?.endedOn && b.subscription.endedOn <= today))
  const named = live.map((b) => ({ b, key: placeKey(b.name) }))
  const billCents = new Set(live.filter((b) => b.amount != null).map((b) => cents(b.amount)))
  // Rows that came in twice from the spreadsheet have their own notice on Transactions.
  const cameTwice = Boolean(findDoubles(budget.transactions))
  const alerts = []
  const found = []

  for (const [key, all] of places) {
    if (!cameTwice) {
      for (const { refunded, ...a } of doubleCharges(key, all, today)) if (!budget.transactions.some(refunded)) alerts.push(a)
    }
    const list = oncePerDay(all)
    const every = rhythm(list)
    const mine = named.filter((n) => sameName(n.key, key)).sort((a, b) => b.key.length - a.key.length)
    const sub = mine.find((n) => n.b.subscription && n.b.amount != null)?.b ?? null
    // With a bill of that name that isn't a subscription (power, water), amounts may vary: no price alert.
    const price = sub || !mine.length ? priceAlert(key, list, every, sub, today) : null
    if (price) alerts.push(price)
    else if (!sub) {
      const odd = oddCharge(key, list, today)
      if (odd) alerts.push(odd)
    }

    if (every) {
      if (!mine.length && !billCents.has(list.at(-1).c) && list.at(-1).t.origin !== 'bill' && stillGoing(list.at(-1), every, today)) found.push(foundSubscription(`sub|${key}`, list, every, today))
    } else {
      // Several plans billed under one name (an app store): each amount on its own.
      const byAmount = Map.groupBy ? Map.groupBy(list, (x) => x.c) : list.reduce((m, x) => m.set(x.c, [...(m.get(x.c) ?? []), x]), new Map())
      for (const [c, same] of byAmount) {
        if (same.length < 3 || billCents.has(c) || rhythm(same) !== 'month' || same.at(-1).t.origin === 'bill' || !stillGoing(same.at(-1), 'month', today)) continue
        found.push(foundSubscription(`sub|${key}|${c}`, same, 'month', today))
      }
    }
  }

  const rank = { double: 0, price: 1, odd: 2 }
  return {
    alerts: alerts.filter((a) => !ok.has(a.id)).sort((a, b) => rank[a.kind] - rank[b.kind] || (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? -1 : 1)),
    found: found.filter((f) => !ok.has(f.id)).sort((a, b) => a.name.localeCompare(b.name)),
  }
}

/** The bill to add for a found subscription. */
export function billFromFound(f, budgetCategories, today) {
  const repeat = { unit: f.unit, interval: 1, anchorDay: Number(f.lastDate.slice(8, 10)) }
  let dueDate = stepDate(f.lastDate, repeat)
  while (dueDate < today) dueDate = stepDate(dueDate, repeat)
  return {
    name: f.name,
    amount: f.amount,
    dueDate,
    repeat: { unit: f.unit, interval: 1 },
    autopay: true, // it's charged to a card or account by itself
    notes: '',
    budgetCategory: budgetCategories.find((c) => c.name.toLowerCase() === f.category.toLowerCase())?.id ?? null,
    subscription: { category: '', account: f.account, started: f.started, endedOn: null },
  }
}
