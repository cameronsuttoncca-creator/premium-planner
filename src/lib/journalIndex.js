// The covers and index pages of the Journal look (Step 242). Every figure is worked out from what is already
// saved, by the same rules as the pages it opens; nothing new is stored.

import { addDays, daysBetween, fromDateKey } from './dates'
import { startOfWeek } from './planner'
import { bookYear, sortBooks } from './books'
import { habitSquare, habitsSummary } from './habits'
import { formatHours, healthSummary } from './health'
import { nextDates } from './importantDates'
import { formatMoney } from './money'
import { noteTitle, sortNotes } from './notes'
import { projectsOverview } from './projects'
import { tasksPanel } from './lifeDash'
import { nextTrip, tripCountdown } from './travel'
import { overviewBand, haveAndOwe } from './wealthOverview'
import { billsBetween } from './bills'
import { nextPayday } from './paychecks'
import { isOpen } from './tasks'

const whole = (n) => formatMoney(n, { whole: true })
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const shortDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1)
const openDates = (d, today) => nextDates(d.dates, Infinity).filter((x) => (x.endDate ?? x.date) >= today)

/** The next bill: late ones first, then the soonest in the next 30 days. */
const nextBill = (d, today) => billsBetween(d.bills, today, addDays(today, 30), today, { includeOverdue: true })[0] ?? null

/** What each page holds right now, in a few words ('' when there is nothing to say). */
export function pageNote(id, d, today) {
  const month = today.slice(0, 7)
  const year = today.slice(0, 4)
  const money = d.budget
  const have = (part) => haveAndOwe(money?.accounts, money?.goals).find((x) => x.id === part)
  switch (id) {
    case 'planner': {
      const n = d.tasks.filter((t) => isOpen(t) && t.dueDate?.startsWith(month) && t.dueDate >= today).length
      return n ? `${count(n, 'task')} left this month` : ''
    }
    case 'upcoming': {
      const n = d.tasks.filter((t) => isOpen(t) && t.dueDate > today).length
      return n ? `${n} ahead` : ''
    }
    case 'dates': {
      const [next] = openDates(d, today)
      return next ? `${next.title}, ${shortDay(next.date)}` : ''
    }
    case 'dashboard': {
      const worth = money?.netWorth?.netWorth
      return worth == null ? '' : `${whole(worth)} net worth`
    }
    case 'budget': {
      const left = overviewBand(money, today).left
      return !left ? '' : left.remaining < 0 ? `${whole(-left.remaining)} over plan` : `${whole(left.remaining)} left`
    }
    case 'transactions': {
      const n = (money?.transactions ?? []).filter((t) => t.date?.startsWith(month)).length
      return n ? `${n} this month` : ''
    }
    case 'bills': {
      const b = nextBill(d, today)
      return !b ? '' : `${b.bill.name}, ${b.date < today ? 'late' : shortDay(b.date)}`
    }
    case 'paychecks': {
      const p = nextPayday(d.paychecks, today)
      return p ? `Next on ${shortDay(p.date)}` : ''
    }
    case 'networth': {
      const n = (money?.accounts?.list ?? []).filter((a) => !a.closed).length
      return n ? count(n, 'account') : ''
    }
    case 'savings': {
      const n = money?.goals?.items?.length ?? 0
      return n ? count(n, 'goal') : ''
    }
    case 'debt': {
      const n = money?.debt?.debts?.length ?? 0
      return n ? count(n, 'debt') : ''
    }
    case 'investments':
      return have('investments') ? whole(have('investments').value) : ''
    case 'whichcard': {
      const n = (money?.accounts?.list ?? []).filter((a) => !a.closed && a.group === 'cards').length
      return n ? count(n, 'card') : ''
    }
    case 'report':
      return fromDateKey(today).toLocaleDateString('en-US', { month: 'long' })
    case 'today': {
      const { left } = tasksPanel(d.tasks, today)
      return left ? `${left} left` : 'All clear'
    }
    case 'completed': {
      const { done } = tasksPanel(d.tasks, today)
      return done ? `${done} today` : ''
    }
    case 'projects': {
      const n = projectsOverview(d.projects, d.tasks, today).rows.length
      return n ? `${n} open` : ''
    }
    case 'habits': {
      const h = habitsSummary(d.habits, today)
      return h.total ? `${h.onTrack} of ${h.total} on target` : ''
    }
    case 'notes':
      return d.notes.length ? count(d.notes.length, 'note') : ''
    case 'travel': {
      const trip = nextTrip(d.travel?.trips ?? [], today)
      return trip ? `${trip.name}, ${lower(tripCountdown(trip, today).label)}` : ''
    }
    case 'bucket': {
      const n = (d.travel?.bucket ?? []).filter((x) => x.status !== 'done').length
      return n ? count(n, 'idea') : ''
    }
    case 'books': {
      const y = bookYear(d.books?.items ?? [], d.books?.goals ?? {}, today)
      return y.goal ? `${y.done} of ${y.goal} read` : y.done ? `${y.done} read this year` : (d.books?.items.length ? count(d.books.items.length, 'book') : '')
    }
    case 'recipes':
      return d.recipes?.items.length ? count(d.recipes.items.length, 'recipe') : ''
    case 'health': {
      const s = healthSummary(d.health?.entries ?? [], today)
      return s.avgSleep != null ? `${formatHours(s.avgSleep)} sleep a night` : ''
    }
    case 'airforce': {
      const n = d.airforce?.test ? daysBetween(today, d.airforce.test) : null
      return n == null || n < 0 ? '' : n === 0 ? 'Test today' : `Test in ${count(n, 'day')}`
    }
    case 'review':
      return year
    default:
      return ''
  }
}

const WEEKS = 5
/**
 * The squares on the Habits cover: the last five weeks, Monday first, each day with the share of the daily and
 * other habits that were marked (0 to 1; null for a day still to come).
 */
export function habitCover(habits, today) {
  const active = habits.filter((h) => !h.archived)
  const from = addDays(startOfWeek(today), -7 * (WEEKS - 1))
  return Array.from({ length: WEEKS * 7 }, (_, i) => {
    const key = addDays(from, i)
    if (key > today) return null
    return active.length ? active.filter((h) => habitSquare(h, key, today).state === 'met').length / active.length : 0
  })
}

/** The bottom of an index page: the last thing put away in that journal, sticking out of its pocket. */
export function pocketSlip(section, d, today) {
  if (section === 'wealth') {
    const t = (d.budget?.transactions ?? [])
      .filter((x) => x.date <= today && x.amount < 0 && x.type !== 'transfer')
      .reduce((a, b) => (!a || b.date >= a.date ? b : a), null)
    return t ? { text: `${t.description}, ${formatMoney(-t.amount)}`, note: shortDay(t.date), view: 'transactions' } : null
  }
  if (section === 'planner') {
    const [n] = sortNotes(d.notes)
    return n ? { text: noteTitle(n), note: 'Note', view: 'notes' } : null
  }
  const [b] = sortBooks((d.books?.items ?? []).filter((x) => x.status === 'reading'))
  return b ? { text: b.title, note: b.progress == null ? 'Reading' : `Reading, ${b.progress}%`, view: 'books' } : null
}

/** The days ahead in Life: important dates and trips, soonest first. */
export function lifeAhead(d, today, n = 5) {
  const trips = (d.travel?.trips ?? []).filter((t) => t.startDate >= today && t.status !== 'completed' && t.status !== 'cancelled')
  return [...openDates(d, today).map((x) => ({ id: x.id, date: x.date, name: x.title, view: 'dates' })), ...trips.map((t) => ({ id: t.id, date: t.startDate, name: t.name, view: 'travel' }))]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, n)
    .map((x) => ({ ...x, days: Math.max(0, daysBetween(today, x.date)) }))
}
