// The Card plan (Step 286): the few cards worth carrying, a small bill to keep each of the others in use, what to do
// about cards on a trip, and the year's reminders. Everything is worked out from your own purchases of the last year and
// the rates on the Card guide; what you choose instead is saved in data.cardRewards.plan (cleaned in cardRewards.js).

import { followTransactions } from './accountBalances'
import { isCancelled } from './bills'
import { bestByCategory, cardFor, cardInfo, catalogueFor, rewardTypeFor } from './cardRewards'
import { addDays, daysBetween } from './dates'
import { liveRow, NOT_SORTED, PAID_BACK, plain } from './moneyVault'
import { formatMoney } from './money'

/** One purchase this big (a cruise, a sofa) is left out, so it doesn't decide which cards you carry all year. */
export const BIG = 1000
const WORTH_CARRYING = 15 // dollars a year: a card that adds less than this stays home
const MOST_SUGGESTED = 4
const SMALL_BILL = 40
const TRIP_AHEAD = 120 // days
const IDLE = 150 // days without a purchase before a card needs one soon

const key = (name) => String(name ?? '').trim().toLowerCase()
const round = (n) => Math.round(n * 100) / 100
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const dayName = (d) => `${MONTHS[d.slice(5, 7) - 1]} ${Number(d.slice(8))}`
export const listed = (names) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)
/** "Test Card - Some Bank" is { short: 'Test Card', bank: 'Some Bank' }. */
export function cardName(name) {
  const [short, ...bank] = name.split(/\s+[-–—]\s+/)
  return { short: short.replace(/ credit card$/i, '').trim() || name, bank: bank.join(' - ').trim() }
}

// ---------- What a purchase counts as ----------

// Well-known places whose kind of purchase isn't what their name or your category says.
const PLACES = [
  ['other', /\b(?:vending|canteen|avanti|365 market|walmart|wal-mart|target|costco|dollar (?:tree|general)|family dollar|sams club)\b/],
  ['dining', /\b(?:uber eats|doordash|grubhub|dominos|pizza|mcdonalds|chick[- ]fil[- ]a|starbucks|dunkin|chipotle|wendys|whataburger|burger|taco|subway|popeyes|kfc|panera|diner|grill|cafe|coffee|restaurant|sushi|bbq|steakhouse|bakery)\b/],
  ['travel', /\b(?:uber|lyft|parking|tolls?|tolltag|txtag|ntta|e-?zpass|fastrak|sunpass|airlines?|airways|amtrak|hotel|marriott|hilton|hyatt|airbnb|vrbo|cruise)\b/],
  ['online', /\b(?:amazon|amzn|ebay|etsy|whatnot|zappos|temu|shein|aliexpress)\b/],
  ['streaming', /\b(?:netflix|spotify|hulu|disney plus|apple music|youtube (?:premium|music|tv)|paramount plus|peacock|sling|pandora|siriusxm)\b/],
  ['drugstore', /\b(?:walgreens|cvs|rite aid|pharmacy)\b/],
  ['groceries', /\b(?:kroger|albertsons|safeway|publix|aldi|h-?e-?b|trader joes|whole foods|wegmans|sprouts|food lion|winn-dixie)\b/],
]
// The Vault's own sorting, where it says what a card counts.
const SORTED = { 'Eating out': 'dining', Gas: 'gas', Travel: 'travel', 'Parking and tolls': 'travel', Rides: 'travel' }

/** The kind of purchase (a CATEGORIES id) something is: your word for the place, then for your category, then a guess. */
export function kindOf(name, own, sorted, saved) {
  const said = plain(name)
  if (saved.places?.[said]) return saved.places[said]
  if (saved.matching?.[key(own)]) return saved.matching[key(own)]
  const place = sorted === 'Gas' ? null : PLACES.find(([, re]) => re.test(said))
  if (place) return place[0]
  return SORTED[sorted] ?? rewardTypeFor(own, saved)
}

/**
 * What you bought with your cards in the year up to today: { rows, from, months, big }.
 * rows: { date, place, card, kind, spend } (money back is a minus); big: how many purchases were too big to count.
 */
export function cardSpending({ budget, vault = null, saved, names, today }) {
  const others = new Set((budget?.accounts?.list ?? []).filter((a) => a.group !== 'cards').map((a) => key(a.name)))
  const since = addDays(today, -364)
  const last = {} // card: the last day it was used
  const rows = []
  let big = 0
  for (const t of budget?.transactions ?? []) {
    if (!t.date || t.date > today || !t.amount) continue
    const card = cardFor(t.account, names, others)
    const row = card && t.type !== 'income' ? liveRow(t, vault?.past ?? null) : null
    if (!row || row.category === PAID_BACK) continue
    if (t.amount < 0 && !(last[card] > t.date)) last[card] = t.date
    if (t.date < since) continue
    if (Math.abs(t.amount) >= BIG) {
      big += 1
      continue
    }
    const sorted = vault?.byRow?.[row.id] ?? vault?.byName?.[row.name] ?? row.category
    rows.push({ date: t.date, place: row.name, card, kind: kindOf(row.name, t.category, sorted === NOT_SORTED ? '' : sorted, saved), spend: -t.amount })
  }
  const from = rows.reduce((d, r) => (r.date < d ? r.date : d), today)
  return { rows, from, months: Math.max(1, Math.round((daysBetween(from, today) + 1) / 30.4)), big, last }
}

// ---------- Which cards to carry ----------

/** What an amount of one kind earns on a card, with its yearly limit. */
function earns(info, kind, spend) {
  const base = info.rates.other
  const rate = info.rates[kind]
  const cap = rate > base ? catalogueFor(info.name)?.caps?.[kind]?.amount : null
  return (cap && spend > cap ? cap * rate + (spend - cap) * base : spend * rate) / 100
}

function totalsOf(rows) {
  const out = {}
  for (const r of rows) out[r.kind] = (out[r.kind] ?? 0) + r.spend
  for (const k of Object.keys(out)) if (out[k] <= 0) delete out[k]
  return out
}

const worth = (totals, infos) => Object.entries(totals).reduce((n, [kind, spend]) => n + Math.max(...infos.map((i) => earns(i, kind, spend))), 0)

function* choose(list, n, from = 0) {
  if (!n) yield []
  else for (let i = from; i <= list.length - n; i++) for (const rest of choose(list, n - 1, i + 1)) yield [list[i], ...rest]
}

/** The best cards to carry, one, two, three and four at a time: [{ cards: [name], earned }]. */
export function bestSets(totals, infos) {
  const out = []
  for (let n = 1; n <= Math.min(MOST_SUGGESTED, infos.length); n++) {
    let best = null
    for (const set of choose(infos, n)) {
      const earned = worth(totals, set)
      if (!best || earned > best.earned + 0.005) best = { cards: set.map((i) => i.name), earned }
    }
    out.push(best)
  }
  return out
}

/** The bills small and regular enough to keep a card in use, the most frequent first. */
function smallBills(bills, saved, today) {
  const DAYS = { day: 1, week: 7, month: 30, year: 365 }
  return (bills ?? [])
    .filter((b) => b.repeat && !b.done && !isCancelled(b, today) && b.amount > 0 && b.amount <= SMALL_BILL)
    .map((b) => ({ id: b.id, name: b.name, amount: b.amount, next: b.dueDate, on: b.subscription?.account || [...(b.payments ?? [])].reverse().find((p) => p.account)?.account || '', kind: kindOf(b.name, '', '', saved), every: (DAYS[b.repeat.unit] ?? 30) * (b.repeat.interval ?? 1) }))
    .sort((a, b) => a.every - b.every || a.amount - b.amount)
}

/**
 * The whole plan: { year, names, spending, totals, spent, earned, would, sets, all, chosen, carry, home, bills }.
 * carry: [{ name, short, bank, unit, rate, kinds: [{ id, label, spend, rate, mostly }] }], what earns most first;
 * home:  [{ name, short, last, idle, owes, bill, there }], the ones that need a bill moved first.
 */
export function cardPlan({ budget, bills = [], vault = null, cardRewards: saved, today }) {
  const names = (budget?.overview?.cards ?? []).map((c) => c.card)
  const infos = names.map((n) => cardInfo(n, saved))
  const spending = cardSpending({ budget, vault, saved, names, today })
  const totals = totalsOf(spending.rows)
  const info = new Map(infos.map((i) => [i.name, i]))
  const sets = names.length ? bestSets(totals, infos) : []
  const plan = saved.plan ?? {}
  const own = names.filter((n) => plan.carry?.includes(key(n)))
  const perYear = 12 / Math.min(12, spending.months)
  let count = 1
  while (sets[count] && (sets[count].earned - sets[count - 1].earned) * perYear >= WORTH_CARRYING) count += 1
  const suggested = spending.rows.length ? (sets[count - 1]?.cards ?? []) : []
  const picked = own.length ? own : suggested
  const pickedInfos = picked.map((n) => info.get(n))
  const sheet = picked.length ? bestByCategory(picked, saved) : []

  const accounts = followTransactions(budget, today)?.accounts?.list ?? []
  const owes = (name) => Math.max(0, accounts.find((a) => a.group === 'cards' && key(a.name) === key(name))?.balance ?? 0)
  const small = smallBills(bills, saved, today)
  const cardOf = (account) => cardFor(account, names, new Set())
  const places = placesOf({ spending })

  const carry = picked
    .map((name) => {
      const i = info.get(name)
      const mine = sheet.filter((c) => c.best.card === name)
      const kinds = mine.map((c) => ({ id: c.id, label: c.label, spend: totals[c.id] ?? 0, rate: i.rates[c.id], mostly: places.filter((p) => p.kind === c.id).slice(0, 2).map((p) => p.name) })).sort((a, b) => b.spend - a.spend || b.rate - a.rate)
      return { name, ...cardName(name), unit: i.unit, rate: Math.max(...(kinds.length ? kinds.map((k) => k.rate) : [i.rates.other])), kinds, earned: kinds.reduce((n, k) => n + earns(i, k.id, k.spend), 0) }
    })
    .sort((a, b) => b.earned - a.earned)

  // The cards that stay home. A small bill already on a card stays there; the rest go to the cards unused the longest.
  const homeNames = names.filter((n) => picked.length && !picked.includes(n))
  const there = (b, name) => plan.moved?.[key(name)] === b.id || cardOf(b.on) === name
  const taken = new Set()
  const billFor = new Map()
  const give = (name, bill) => bill && !taken.has(bill.id) && (billFor.set(name, bill), taken.add(bill.id))
  for (const n of homeNames) give(n, small.find((b) => b.id === plan.bills?.[key(n)]))
  const waiting = homeNames.filter((n) => !billFor.has(n) && plan.bills?.[key(n)] !== 'none').sort((a, b) => (spending.last[a] ?? '').localeCompare(spending.last[b] ?? ''))
  for (const n of waiting) give(n, [...small].sort((a, b) => (b.kind === 'other') - (a.kind === 'other')).find((b) => !taken.has(b.id) && there(b, n)))
  for (const n of waiting) if (!billFor.has(n)) give(n, small.find((b) => !taken.has(b.id) && b.kind === 'other' && !homeNames.some((h) => h !== n && there(b, h))))
  const home = homeNames
    .map((name) => {
      const bill = billFor.get(name) ?? null
      return { name, ...cardName(name), last: spending.last[name] ?? null, idle: !(spending.last[name] >= addDays(today, -IDLE)), owes: owes(name), bill, there: Boolean(bill && there(bill, name)) }
    })
    .sort((a, b) => a.there - b.there || (a.last ?? '').localeCompare(b.last ?? ''))

  return {
    year: Number(today.slice(0, 4)) + (today.slice(5, 7) === '12' ? 1 : 0),
    names, infos, spending, totals, sets, carry, home, bills: small, suggested,
    chosen: own.length > 0,
    spent: round(Object.values(totals).reduce((n, v) => n + v, 0)),
    earned: round(spending.rows.reduce((n, r) => n + (r.spend * info.get(r.card).rates[r.kind]) / 100, 0)),
    would: round(pickedInfos.length ? worth(totals, pickedInfos) : 0),
    all: round(infos.length ? worth(totals, infos) : 0),
  }
}

/** What some cards would earn on the same purchases. */
export const wouldEarn = (plan, cards) => {
  const infos = plan.infos.filter((i) => cards.includes(i.name))
  return infos.length ? round(worth(plan.totals, infos)) : 0
}

/** Where the money went, biggest first, and what each place counts as: [{ id, name, kind, spend }]. */
export function placesOf(plan) {
  const by = new Map()
  for (const r of plan.spending.rows) {
    const id = plain(r.place)
    const p = by.get(id) ?? { id, name: r.place, kind: r.kind, spend: 0 }
    p.spend += r.spend
    by.set(id, p)
  }
  return [...by.values()].filter((p) => p.id && p.spend > 0).sort((a, b) => b.spend - a.spend)
}

// ---------- Trips, and the year's reminders ----------

/** Which cards add nothing to a purchase outside the US, and which add something. */
export function abroad(plan) {
  const fee = (name) => catalogueFor(name)?.abroad ?? null
  const good = (list) => list.filter((c) => fee(c.name) === 0)
  const eating = (c) => plan.infos.find((i) => i.name === c.name).rates.dining
  const take = [...good(plan.carry), ...good(plan.home).sort((a, b) => eating(b) - eating(a))][0] ?? null
  return { take, leave: [...plan.carry, ...plan.home].filter((c) => fee(c.name) > 0) }
}

/** Trips that are on now or start within four months, soonest first. */
export const tripsAhead = (travel, today) =>
  (travel?.trips ?? [])
    .filter((t) => t.startDate && !['idea', 'cancelled', 'completed'].includes(t.status) && (t.endDate ?? t.startDate) >= today && t.startDate <= addDays(today, TRIP_AHEAD))
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

/** "January 8 to 16", or "January 30 to February 6". */
export const tripDays = (t) => (!t.endDate || t.endDate === t.startDate ? dayName(t.startDate) : `${dayName(t.startDate)} to ${t.endDate.slice(0, 7) === t.startDate.slice(0, 7) ? Number(t.endDate.slice(8)) : dayName(t.endDate)}`)

export function abroadWords({ take, leave }) {
  const names = listed(leave.map((c) => c.short))
  return [take && `Outside the US, pay with ${take.short}: it adds no fee.`, leave.length && `Leave ${names} at home: ${leave.length === 1 ? 'it adds' : 'they add'} about 3% abroad.`].filter(Boolean).join(' ')
}

// Offers with an end date that come with a card. Checked Dec 30, 2026.
const OFFERS = [{ id: 'dashpass', card: /freedom/i, year: 2027, day: '12-01', title: 'Start DashPass with a Freedom card', text: 'Six free months of DoorDash’s DashPass, if you haven’t had them. The last day to start is December 31, 2027. Turn off the renewal once it’s on.' }]

/** The year's reminders that are still ahead, or that you put on your to-do list: [{ id, date, title, text, task }]. */
export function cardReminders(plan, { budget, travel, tasks = [], saved, today }) {
  if (!plan.carry.length) return []
  const y = plan.year
  const all = []
  const add = (id, date, title, text) => all.push({ id, date, title, text })
  const trip = abroad(plan)
  if (trip.take || trip.leave.length) for (const t of tripsAhead(travel, today)) add(`trip-${t.id}`, addDays(t.startDate, -1) < today ? today : addDays(t.startDate, -1), `Pack the right card for ${t.name}`, abroadWords(trip))
  const move = plan.home.filter((c) => c.bill && !c.there)
  if (move.length) add(`${y}-bills`, `${y}-02-01`, move.length === 1 ? 'Move a small bill to your spare card' : 'Move small bills to your spare cards', `${listed(move.map((c) => `${c.bill.name} to ${c.short}`))}.`)
  const waiting = (budget?.overview?.cards ?? []).map((c) => (/point|mile/i.test(c.type ?? '') ? 0 : Number(String(c.balance ?? '').replace(/[$,\s]/g, '')))).filter((n) => n > 0)
  const cash = waiting.length ? `${formatMoney(waiting.reduce((n, v) => n + v, 0))} is waiting on ${waiting.length === 1 ? 'one card' : `${waiting.length} cards`}, by the balances you typed.` : 'Look at what’s waiting on each card.'
  add(`${y}-cash-1`, `${y}-03-01`, 'Cash in your card rewards', cash)
  add(`${y}-rates`, `${y}-06-01`, 'Check your card rates', 'Banks change them during the year. The Card guide has every rate the planner uses.')
  add(`${y}-cash-2`, `${y}-09-01`, 'Cash in your card rewards again', 'Look at what’s waiting on each card.')
  const has = (id) => plan.carry.find((c) => c.kinds.some((k) => k.id === id))
  const [online, rest] = [has('online'), has('other')]
  add(`${y}-gifts`, `${y}-11-01`, 'Use the right card for gifts', online && rest && online !== rest ? `Online stores on ${online.short}, anything in person on ${rest.short}.` : `Put them on ${(rest ?? plan.carry[0]).short}.`)
  for (const o of OFFERS) if (o.year === y && plan.names.some((n) => o.card.test(n))) add(`${y}-${o.id}`, `${y}-${o.day}`, o.title, o.text)
  return all
    .map((r) => ({ ...r, task: tasks.find((t) => t.id === saved.plan?.tasks?.[r.id] && t.status !== 'cancelled') ?? null }))
    .filter((r) => r.date >= today || r.task)
    .sort((a, b) => a.date.localeCompare(b.date))
}

// ---------- What you choose ----------

const withPlan = (saved, changes) => ({ ...saved, plan: { ...saved.plan, ...changes } })
const without = (map, k) => Object.fromEntries(Object.entries(map ?? {}).filter(([x]) => x !== k))

export const planActions = {
  /** Carry these cards; none goes back to the suggestion. */
  carry: (saved, names) => withPlan(saved, { carry: names?.length ? names.map(key) : undefined }),
  /** Keep a card in use with this bill ('none' for no bill, null for the suggestion). */
  bill: (saved, card, id) => withPlan(saved, { bills: id ? { ...without(saved.plan?.bills, key(card)), [key(card)]: id } : without(saved.plan?.bills, key(card)) }),
  /** The bill is on the card now (null: it isn't). */
  moved: (saved, card, id) => withPlan(saved, { moved: id ? { ...saved.plan?.moved, [key(card)]: id } : without(saved.plan?.moved, key(card)) }),
  /** The to-do items made from reminders: { reminder: task id }. */
  tasks: (saved, ids) => withPlan(saved, { tasks: { ...saved.plan?.tasks, ...ids } }),
  /** What a place counts as. */
  place: (saved, id, kind) => ({ ...saved, places: { ...saved.places, [id]: kind } }),
}
