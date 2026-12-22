// Step 92: the phone's section hubs (design NV1). On a phone the bottom bar is
// Home · Planner · Money · Life · Search; tapping a section opens its hub: a summary card on top,
// then one row per page with the one number that matters, so every page is two taps away.
// Everything here is worked out from what's already in the app; nothing new is stored.

import { formatMinutes, learningLine, timeTotals } from './learning'
import { addDays } from './dates'
import { formatMoney } from './money'
import { budgetMonth } from './budget'
import { budgetHeadline } from './budgetDesk'
import { billsBetween, monthSummary } from './bills'
import { nextPayday, paycheckMonth } from './paychecks'
import { needsCategory } from './transactions'
import { datesPanel, habitsPanel, healthPanel, tasksPanel } from './lifeDash'
import { journalStats } from './journal'
import { bookYear } from './books'
import { bucketSummary, nextTrip, tripCountdown } from './travel'
import { formatHours } from './health'
import { plannedTime } from './time'

const minutesText = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`)

/** Which hub each page belongs to (projects count as Planner pages). */
export const HUB_OF = {
  dashboard: 'money',
  safe: 'money', // Step 182
  budget: 'money',
  transactions: 'money',
  bills: 'money',
  paychecks: 'money',
  networth: 'money', // Step 160
  savings: 'money', // Step 161
  debt: 'money', // Step 162
  investments: 'money', // Step 163
  whichcard: 'money',
  fincal: 'money',
  finance: 'money',
  report: 'money',
  today: 'planner',
  upcoming: 'planner',
  planner: 'planner',
  projects: 'planner', // Step 177
  habits: 'planner',
  dates: 'planner',
  completed: 'planner',
  notes: 'planner',
  health: 'life',
  travel: 'life',
  bucket: 'life',
  books: 'life',
  recipes: 'life',
  learning: 'life',
  review: 'life',
  settings: 'life',
}

export const HUB_TITLES = { money: 'Wealth', planner: 'Planner', life: 'Life' }

/** The hub a view sits in: 'money' | 'planner' | 'life' | null (Home, Search). */
export function hubOf(view) {
  if (!view) return null
  if (view.startsWith('hub:')) return view.slice(4)
  if (view.startsWith('project:')) return 'planner'
  return HUB_OF[view] ?? null
}

const money = (n) => formatMoney(n, { whole: true })
const short = (n) => (Math.abs(n) >= 10000 ? `$${(n / 1000).toFixed(1)}k` : money(n))
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`
const monthLabel = (month) => new Date(`${month}-15T12:00:00`).toLocaleDateString('en-US', { month: 'long' })
const shortDate = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

/** Money hub: the month's budget left as the summary, then a row per money page. */
export function moneyHub({ budget, bills, paychecks, safe = null }, today) {
  const month = today.slice(0, 7)
  const m = budgetMonth(budget, month)
  const head = budgetHeadline(m, today)
  // Step 98: the phone has no Financial Dashboard row, so the month's came in · went out · kept
  // line moves into this summary (and stands alone when there's no budget plan yet).
  const kept = m.hasData ? `${money(m.income)} in · ${money(m.spent)} out · kept ${m.net < 0 ? '−' : ''}${money(Math.abs(m.net))}` : null
  const summary = m.planned
    ? {
        eyebrow: monthLabel(month),
        big: money(head.left),
        unit: head.left < 0 ? 'over plan' : 'left this month',
        pct: Math.min(100, Math.round((m.spent / m.planned) * 100)),
        line: `${money(m.spent)} of ${money(m.planned)} spent · ${plural(head.daysLeft, 'day')} to go`,
        line2: kept,
        tone: head.left < 0 ? 'danger' : null,
      }
    : m.hasData
      ? {
          eyebrow: monthLabel(month),
          big: `${m.net < 0 ? '−' : ''}${money(Math.abs(m.net))}`,
          unit: m.net < 0 ? 'more out than in' : 'kept this month',
          line: `${money(m.income)} came in · ${money(m.spent)} went out`,
          tone: m.net < 0 ? 'danger' : null,
        }
      : null

  const week = billsBetween(bills, today, addDays(today, 6), today, { includeOverdue: false })
  const late = billsBetween(bills, addDays(today, -400), addDays(today, -1), today).length
  const bs = monthSummary(bills, today)
  const pc = paycheckMonth(paychecks?.months?.[month], today)
  const next = nextPayday(paychecks, today)
  const nw = budget.netWorth?.netWorth ?? null
  const unsorted = needsCategory(budget.transactions).length

  const rows = [
    // Step 182: what's safe to spend until payday.
    {
      id: 'safe',
      sub: !safe?.ready ? 'Needs a cash account' : safe.needDays ? 'Add your card due days' : safe.short ? `Cash may run out ${shortDate(safe.short.date)}` : safe.until ? `Until ${shortDate(safe.until)}` : 'Next five weeks',
      value: safe?.ready && !safe.needDays ? money(Math.floor(safe.safe)) : null,
      tone: safe?.short ? 'danger' : null,
    },
    // Step 98: no Financial Dashboard row on a phone; it repeated this hub. It stays on the computer.
    {
      id: 'budget',
      sub: m.planned ? 'Everyday spending' : 'No plan for this month yet',
      value: m.planned ? `${money(Math.abs(head.everydayLeft))} ${head.everydayLeft < 0 ? 'over' : 'left'}` : null,
      tone: head.everydayLeft < 0 ? 'danger' : null,
    },
    // Step 102: Transactions, with how many this month and how many need a category.
    {
      id: 'transactions',
      sub: `${plural(budget.transactions.filter((t) => t.date.slice(0, 7) === month).length, 'transaction')} this month`,
      value: unsorted ? `${unsorted}` : null,
      valueSub: unsorted ? 'to sort' : null,
      valueTone: unsorted ? 'gold' : null,
    },
    {
      id: 'bills',
      sub: week.length ? `${plural(week.length, 'bill')} due this week` : bs.toPay ? `${money(bs.toPay)} still to pay this month` : 'Nothing due this week',
      value: week.length ? money(week.reduce((n, b) => n + (b.amount ?? 0), 0)) : null,
      valueSub: late ? `${late} late` : null,
      valueTone: late ? 'danger' : null,
    },
    {
      id: 'paychecks',
      sub: next ? `Next: ${shortDate(next.date)}` : pc ? `${money(pc.cameIn)} came in` : 'No paychecks this month',
      value: next ? money(next.amount) : null,
    },
    { id: 'whichcard', sub: 'Best card, rates, rewards and limits' },
    { id: 'fincal', sub: 'Bills, paydays & events by day' },
    {
      id: 'finance',
      sub: 'Accounts, savings, debt',
      value: nw !== null ? short(nw) : null,
      valueSub: nw !== null ? 'net worth' : null,
    },
    { id: 'report', sub: budget.report ? 'From your spreadsheet' : 'Month & year review' },
  ]
  return { summary, rows }
}

/** Planner hub: today's count as the summary, then a row per planner page and the projects. */
export function plannerHub({ tasks, habits, dates, notes }, today, { upcoming = 0 } = {}) {
  const t = tasksPanel(tasks, today)
  const planned = plannedTime(tasks.filter((x) => !x.completed && x.dueDate && x.dueDate <= today)).planned
  const h = habitsPanel(habits, today)
  const d = datesPanel(dates, tasks, today)
  const j = journalStats(tasks, today)
  const pinned = notes.filter((n) => n.pinned).length
  const weekEnd = addDays(today, 7)
  const next7 = tasks.filter((x) => !x.completed && x.dueDate && x.dueDate > today && x.dueDate <= weekEnd).length

  const summary = {
    eyebrow: `Today · ${shortDate(today)}`,
    big: String(t.left),
    unit: t.left === 1 ? 'task left' : 'tasks left',
    badge: t.overdue ? `${t.overdue} late` : null,
    line: t.total ? `${t.done} of ${t.total} done${planned ? ` · ${minutesText(planned)} planned` : ''}` : 'Nothing due today',
  }
  const nextDate = d.next
    ? `${d.next.item.title} ${d.next.days === 0 ? 'today' : d.next.days === 1 ? 'tomorrow' : `in ${d.next.days} days`}`
    : 'Nothing coming up'
  const rows = [
    { id: 'today', sub: `${t.done} done${t.overdue ? ` · ${t.overdue} late` : ''}`, value: t.left ? `${t.left} left` : null, valueTone: t.overdue ? 'danger' : null },
    { id: 'upcoming', sub: `${next7} in the next 7 days`, value: upcoming ? String(upcoming) : null },
    { id: 'planner', sub: 'Week & month' },
    { id: 'habits', sub: h.total ? `${h.met} of ${h.total} on target` : 'No habits yet', value: h.total ? `${h.pct}%` : null },
    { id: 'dates', sub: nextDate, value: d.passed ? `${d.passed} open` : null, valueTone: d.passed ? 'danger' : null },
    { id: 'completed', sub: `${j.today} today · last 7 days`, value: String(j.week) },
    { id: 'notes', sub: pinned ? `${pinned} pinned` : notes.length ? 'Jot something down' : 'No notes yet', value: notes.length ? String(notes.length) : null },
  ]
  return { summary, rows }
}

/** Step 110: the Learning row: what you're studying and time this week, or how big the library is. */
function learningRow(learning, now) {
  const line = learning ? learningLine(learning, now) : null
  if (!line) return { id: 'learning', sub: learning ? `${learning.subjects.length} subjects · start studying` : 'Your subject library', value: null }
  const t = timeTotals(learning.sessions, now)
  return { id: 'learning', sub: line.running ? `Studying now: ${line.what}` : line.what, value: formatMinutes(t.week) }
}

/** Life hub: a row per life page (no summary card) and Settings on its own. */
export function lifeHub({ health, travel, books, recipes, learning }, today, { syncOn = false, now = new Date() } = {}) {
  const hp = healthPanel(health, today)
  const healthSub = hp && !hp.empty
    ? [hp.lastNight != null ? `Slept ${formatHours(hp.lastNight)}` : null, hp.energy != null ? `energy ${hp.energy}` : null].filter(Boolean).join(' · ') || 'Log today'
    : 'Log sleep, energy & runs'
  const trips = (travel?.trips ?? []).filter((x) => x.status !== 'completed' && x.status !== 'cancelled')
  const trip = nextTrip(travel?.trips ?? [], today)
  const tripSub = trip ? `${trip.name} · ${tripCountdown(trip, today).label.toLowerCase()}` : 'No trips planned'
  const bucket = bucketSummary(travel?.bucket ?? [])
  const items = books?.items ?? []
  const by = bookYear(items, books?.goals ?? {}, today)
  const reading = items.find((b) => b.status === 'reading')
  const recipeCount = recipes?.items?.length ?? 0
  const favs = (recipes?.items ?? []).filter((r) => r.favorite).length
  const rows = [
    { id: 'health', sub: healthSub },
    { id: 'travel', sub: tripSub, value: trips.length ? plural(trips.length, 'trip') : null },
    { id: 'bucket', sub: bucket.total ? `${bucket.done} of ${bucket.total} done` : 'Add your first goal', value: bucket.total ? `${bucket.percent}%` : null },
    {
      id: 'books',
      sub: reading ? `Reading: ${reading.title}` : items.length ? 'Nothing on the go' : 'Add a book',
      value: by.goal ? `${by.done} / ${by.goal}` : by.done ? String(by.done) : null,
    },
    { id: 'recipes', sub: favs ? `${favs} favourites` : recipeCount ? 'Your cookbook' : 'Add or import recipes', value: recipeCount ? String(recipeCount) : null },
    learningRow(learning, now),
    { id: 'review', sub: `Your ${today.slice(0, 4)} so far`, value: null },
  ]
  return { summary: null, rows, settings: { id: 'settings', sub: syncOn ? 'Sync on · backup & import' : 'Backup, import & sync' } }
}
