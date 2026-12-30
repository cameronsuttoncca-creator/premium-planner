// What Claude can look up in full once it's switched on (Step 277): notes and journal, money, and health. Like the
// other tools these answer on the device, and do all the sums here, so Claude never has to. Each gets the planner as
// Claude may know it (`seen` in tools.js), and gives back plain rows.

import { amountDue, billsBetween, isCancelled } from '../bills'
import { addMonths, budgetMonth } from '../budget'
import { money } from '../dashMoney'
import { addDays, daysBetween, fromDateKey, isValidDateKey, toDateKey } from '../dates'
import { formatRunTime, sleepHours } from '../health'
import { noteTitle, sortNotes } from '../notes'
import { nextPayday } from '../paychecks'
import { simplify } from '../search'
import { flowTotals } from '../transactions'
import { REFLECTION_FIELDS } from '../yearReview'
import { moneyOf } from './money'
import { sayTime } from './next'

const MOST_ROWS = 25
const MOST_NOTES = 5 // in full; the rest only by name
const LONGEST_NOTE = 4000
const MOST_DAYS = 31

/** Only what's filled in, so nothing is sent for what isn't there. */
export const filled = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false && !(Array.isArray(v) && !v.length)))
/** Those with all of the words in them, or else with any of the longer ones. */
function withWords(words, list, textOf) {
  const said = simplify(words).split(/\W+/).filter((w) => w.length > 1).map((w) => w.replace(/(?<=\w{3})s$/, ''))
  const there = list.map((x) => [x, simplify(textOf(x))])
  const all = there.filter(([, t]) => said.length && said.every((w) => t.includes(w)))
  return (all.length ? all : there.filter(([, t]) => said.some((w) => w.length > 3 && t.includes(w)))).map(([x]) => x)
}
const round = (n, to = 10) => Math.round(n * to) / to

// ---------- Notes and journal ----------

/** Notes, life moments and the words of each year's review, the newest first: { id, kind, title, day, text }. */
export function writings(d) {
  return [
    ...sortNotes(d.notes ?? []).map((n) => ({ id: n.id, kind: 'note', title: noteTitle(n), day: n.day ?? toDateKey(new Date(n.createdAt)), text: n.body })),
    ...(d.moments ?? []).map((m) => ({ id: m.id, kind: 'moment', title: m.title, day: m.date, text: m.note ?? '' })),
    ...Object.entries(d.yearReviews ?? {}).flatMap(([year, r]) => REFLECTION_FIELDS.filter((f) => r[f.id]).map((f) => ({ id: null, kind: 'year in review', title: `${f.label}, ${year}`, day: `${year}-12-31`, text: r[f.id] }))),
  ].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
}

/** idFor(kind, id): the short id Claude uses for it. */
export function readNotes(d, { words = '', from, to }, idFor) {
  const inTime = writings(d).filter((w) => (!from || w.day >= from) && (!to || w.day <= to))
  const found = words ? withWords(words, inTime, (w) => `${w.title} ${w.text} ${w.kind}`) : inTime
  const whole = words || from || to ? MOST_NOTES : 0
  return {
    found: found.slice(0, MOST_ROWS).map((w, i) => filled({ id: w.id && idFor(w.kind, w.id), kind: w.kind, title: w.title, day: w.day, text: i < whole ? w.text.slice(0, LONGEST_NOTE) : null, ...(i < whole && w.text.length > LONGEST_NOTE ? { cut_short: true } : {}) })),
    ...(found.length > MOST_ROWS ? { more: found.length - MOST_ROWS } : {}),
    ...(found.length ? {} : { note: words ? 'Nothing written has those words.' : 'Nothing is written there.' }),
  }
}

// ---------- Money ----------

const isSpending = (t) => t.type === 'expense' || t.type === 'bill'
const monthEnd = (day) => addDays(`${addMonths(day.slice(0, 7), 1)}-01`, -1)

/** The same number of days before these, or the whole month before when these are whole months. */
export function daysBefore(from, to) {
  if (from.endsWith('-01') && to === monthEnd(to)) {
    const months = Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7)) - Number(from.slice(0, 4)) * 12 - Number(from.slice(5, 7)) + 1
    return { from: `${addMonths(from.slice(0, 7), -months)}-01`, to: addDays(from, -1) }
  }
  return { from: addDays(from, -daysBetween(from, to) - 1), to: addDays(from, -1) }
}

function byName(list, nameOf) {
  const sums = new Map()
  for (const t of list) {
    const name = nameOf(t) || 'No category'
    sums.set(name, (sums.get(name) ?? 0) - Math.round(t.amount * 100))
  }
  return sums
}

/** Every transaction between two days, added up, and next to the time before it. */
export function readSpending(ctx, { from, to, words = '' }, idFor) {
  const budget = moneyOf(ctx)
  if (!budget) return { note: 'There is no money in the planner yet.' }
  const all = words ? withWords(words, budget.transactions, (t) => `${t.description} ${t.category} ${t.account ?? ''} ${t.notes ?? ''}`) : budget.transactions
  const within = (a, b) => all.filter((t) => t.date >= a && t.date <= b)
  const list = within(from, to)
  const prior = daysBefore(from, to)
  const was = within(prior.from, prior.to)
  const spent = list.filter(isSpending)
  const [now, then] = [spent, was.filter(isSpending)].map((l) => byName(l, (t) => t.category))
  const totals = flowTotals(list)
  const rows = (list.length > MOST_ROWS ? [...spent].sort((a, b) => a.amount - b.amount) : [...list].sort((a, b) => (a.date < b.date ? 1 : -1))).slice(0, MOST_ROWS)
  return {
    from,
    to,
    spent: money(totals.moneyOut),
    ...(totals.moneyIn ? { came_in: money(totals.moneyIn) } : {}),
    transactions: list.length,
    time_before: { from: prior.from, to: prior.to, spent: money(flowTotals(was).moneyOut) },
    by_category: [...new Set([...now.keys(), ...then.keys()])]
      .map((name) => ({ name, cents: now.get(name) ?? 0, before: then.get(name) ?? 0 }))
      .filter((c) => c.cents || c.before)
      .sort((a, b) => b.cents - a.cents)
      .slice(0, MOST_ROWS)
      .map((c) => ({ name: c.name, spent: money(c.cents / 100), before: money(c.before / 100), change: money((c.cents - c.before) / 100) })),
    [list.length > MOST_ROWS ? 'biggest' : 'all']: rows.map((t) => filled({ id: idFor('transaction', t.id), day: t.date, place: t.description, category: t.category, amount: money(Math.abs(t.amount)), kind: t.type === 'expense' ? null : t.type, money_back: isSpending(t) && t.amount > 0, account: t.account, note: t.notes })),
  }
}

/** Where the money stands: accounts, net worth, debts, goals, bills, the budget and the next payday. */
export function readMoney(ctx, { month }, idFor) {
  const { data, today } = ctx
  const budget = moneyOf(ctx)
  if (!budget) return { note: 'There is no money in the planner yet.' }
  const m = budgetMonth(budget, month)
  const pay = data.paychecks ? nextPayday(data.paychecks, today) : null
  const open = (budget.accounts?.list ?? []).filter((a) => !a.closed && a.name)
  const owed = open.filter((a) => a.group === 'cards' || a.group === 'loans')
  const some = (v) => (v == null ? null : money(v))
  return filled({
    accounts: open.map((a) => filled({ name: a.name, kind: a.group, [owed.includes(a) ? 'owed' : 'balance']: some(a.balance), limit: some(a.limit), from: a.updatedOn })),
    owed_in_all: owed.length ? money(owed.reduce((sum, a) => sum + Math.round((a.balance ?? 0) * 100), 0) / 100) : null,
    net_worth: some(budget.netWorth?.netWorth),
    invested: budget.investments?.accounts?.length ? some(budget.investments.total) : null,
    debts: (budget.debt?.debts ?? []).map((d) => filled({ name: d.name, balance: some(d.balance), interest_rate: d.apr != null ? `${d.apr}%` : null, minimum: some(d.minimum), paid_off: d.payoffDate })),
    debt_free: budget.debt?.summary?.debtFreeDate,
    goals: (budget.goals?.items ?? []).map((g) => filled({ name: g.name, saved: some(g.current), target: some(g.target), each_month: some(g.monthly), by: g.targetDate, status: g.status })),
    bills_next_30_days: billsBetween(data.bills ?? [], today, addDays(today, 30), today).map((b) => filled({ id: idFor('bill', b.bill.id), name: b.bill.name, due: b.date, amount: money(b.amount), autopay: b.bill.autopay })),
    other_bills: (data.bills ?? []).filter((b) => !b.done && !isCancelled(b, today) && (!b.dueDate || b.dueDate > addDays(today, 30))).map((b) => filled({ id: idFor('bill', b.id), name: b.name, due: b.dueDate, amount: money(amountDue(b)) })),
    next_payday: pay?.date ?? null,
    budget: filled({ month, planned: money(m.planned), spent: money(m.spent), left: money(m.remaining), came_in: money(m.income), categories: [...m.groups.flatMap((g) => g.rows), ...m.unbudgeted].filter((r) => r.planned || r.spent).map((r) => filled({ name: r.name, planned: some(r.planned), spent: money(r.spent), left: r.planned ? money(r.remaining) : null })) }),
  })
}

// ---------- Health ----------

const MEASURES = [
  ['sleep_hours', sleepHours, 10],
  ['energy', (e) => e.energy, 10],
  ['weight', (e) => e.weight, 10],
  ['miles_run', (e) => e.runMiles, 100],
  ['pushups', (e) => e.pushups, 1],
  ['situps', (e) => e.situps, 1],
  ['plank_seconds', (e) => e.plankSeconds, 1],
  ['effort', (e) => e.effort, 10],
]

/** The health log between two days, with averages and the lowest and highest of everything. */
export function readHealth(health, { from, to }, { notes }, idFor) {
  const list = (health?.entries ?? []).filter((e) => e.date >= from && e.date <= to).sort((a, b) => (a.date < b.date ? 1 : -1))
  const { workout } = health ?? {}
  const plan = workout?.enabled ? workout.days.map((d, i) => filled({ weekday: fromDateKey(addDays('2024-01-01', i)).toLocaleDateString('en-US', { weekday: 'long' }), workout: d.title, run: d.run, exercises: d.exercises })).filter((d) => Object.keys(d).length > 1) : []
  return {
    from,
    to,
    days_logged: list.length,
    summary: Object.fromEntries(
      MEASURES.flatMap(([name, of, to]) => {
        const values = list.map(of).filter((v) => v !== null && v !== undefined)
        if (!values.length) return []
        return [[name, { average: round(values.reduce((a, b) => a + b, 0) / values.length, to), lowest: round(Math.min(...values), to), highest: round(Math.max(...values), to), first: round(values.at(-1), to), latest: round(values[0], to), days: values.length }]]
      }),
    ),
    workouts_done: list.filter((e) => e.workoutDone).length,
    days: list.slice(0, MOST_DAYS).map((e) => filled({ id: idFor('health', e.date), day: e.date, bedtime: e.bedtime && sayTime(e.bedtime), woke: e.wake && sayTime(e.wake), ...Object.fromEntries(MEASURES.map(([name, of, to]) => { const v = of(e); return [name, v == null ? null : round(v, to)] })), run_time: e.runSeconds ? formatRunTime(e.runSeconds) : null, workout_done: e.workoutDone, note: notes ? e.notes : null })),
    ...(list.length > MOST_DAYS ? { more_days: list.length - MOST_DAYS } : {}),
    ...(plan.length ? { workout_plan: plan } : {}),
  }
}

// ---------- The rest of the planner ----------

/** One trip, as far as it's filled in. written(text): the text if Claude may read it, or null. */
export function tripFor(t, { money: withMoney }, written) {
  const costs = Array.isArray(t.costs) ? t.costs : []
  return filled({
    name: t.name,
    where: t.destination,
    from: t.startDate,
    to: t.endDate,
    status: t.status,
    with: t.companions,
    next_step: t.nextStep,
    flights: (t.itinerary?.flights ?? []).map((f) => filled({ date: f.date, route: f.route, depart: f.depart, arrive: f.arrive })).filter((f) => Object.keys(f).length),
    stay: t.stay,
    check_in: t.itinerary?.checkIn,
    check_out: t.itinerary?.checkOut,
    travel_by: t.transport,
    plans: (Array.isArray(t.excursions) ? t.excursions : []).filter((x) => x?.name).map((x) => filled({ name: x.name, day: x.day, time: x.time, duration: x.duration, booked: x.booked })),
    stops: Object.entries(t.voyage?.stops ?? {}).map(([day, s]) => filled({ day, place: s.place, arrive: s.arrive && sayTime(s.arrive), leave: s.leave && sayTime(s.leave), back_aboard: s.aboard && sayTime(s.aboard) })),
    still_to_pack: (t.voyage?.packing ?? []).filter((p) => !p.done).map((p) => p.text).slice(0, 60),
    ...(withMoney && { budget: t.budget != null ? money(t.budget) : null, costs: costs.filter((c) => c?.amount).map((c) => `${c.category || 'Other'}: ${money(c.amount)}`) }),
    notes: written(t.notes),
    journal: Object.entries(t.voyage?.journal ?? {}).map(([day, j]) => ({ day, text: written(j.text) })).filter((j) => j.text),
  })
}

/** from and to as real days in order, or what's wrong with them. */
export function wrongDays({ from, to }) {
  if (!isValidDateKey(from) || !isValidDateKey(to) || to < from) return 'from and to must be days like 2027-03-05, in order.'
  return daysBetween(from, to) > 1100 ? 'That is more than three years. Ask for less at once.' : null
}
