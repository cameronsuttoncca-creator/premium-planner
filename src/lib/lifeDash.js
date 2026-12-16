// Step 67: the numbers for the Planner & Life Dashboard ("Life areas").
// A navy greeting with the week in numbers, then six panels: Tasks, Habits, Health,
// Important dates, Travel and Projects. Everything here is worked out from what you've
// already entered in the app; nothing new is stored.

import { addDays, daysBetween } from './dates'
import { countCompletedThisWeek, getTodayGroups } from './tasks'
import { streak, waitingTasks } from './dashboard'
import { habitProgress, habitStreak, describeStreak } from './habits'
import { dailySeries, healthSummary, isRestDay, plannedWorkout, sleepHours } from './health'
import { bucketSummary, nextTrip, travelGoals, tripCountdown, tripMoney } from './travel'
import { dateStatus, lastDay, nextDates } from './importantDates'
import { projectProgress, splitProjects } from './projects'
import { billsComingUp, totalOf } from './bills'
import { dayProgress, routinesForDay } from './routines'
import { formatMoney } from './money'

const pct = (done, total) => (total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0)

/** Tasks: what's left today, what's done, and the next three (overdue first, then by time). */
export function tasksPanel(tasks, today) {
  const { overdue, dueToday, doneToday } = getTodayGroups(tasks, today)
  const left = overdue.length + dueToday.length
  const total = left + doneToday.length
  const next = [...overdue, ...dueToday].slice(0, 3).map((task) => ({ task, late: task.dueDate < today }))
  return { left, done: doneToday.length, overdue: overdue.length, total, pct: pct(doneToday.length, total), next }
}

/**
 * Habits: how many active habits have hit this period's target (a day, week or month),
 * the best current streak, and each habit's progress (up to `limit`).
 */
export function habitsPanel(habits, today, limit = 4) {
  const active = habits.filter((h) => !h.archived)
  const rows = active.map((h) => ({ habit: h, ...habitProgress(h, today), streak: habitStreak(h, today) }))
  const best = rows.reduce((b, r) => (r.streak > (b?.streak ?? 0) ? r : b), null)
  const met = rows.filter((r) => r.met).length
  return {
    met,
    total: rows.length,
    pct: pct(met, rows.length),
    best: best ? describeStreak(best.habit, best.streak) : null,
    rows: rows.slice(0, limit),
    more: Math.max(0, rows.length - limit),
  }
}

/** Routines scheduled today, with steps done (for the greeting line). */
export function routinesToday(routines, today) {
  return routinesForDay(routines, today)
    .flatMap((g) => g.routines)
    .map((r) => ({ routine: r, ...dayProgress(r, today) }))
}

/**
 * Health: last night's sleep, the last 7 nights for a small chart, the latest energy
 * this week, weight and today's planned workout (when the workout plan is switched on).
 */
export function healthPanel(health, today) {
  if (!health) return null
  const entries = health.entries ?? []
  const s = healthSummary(entries, today)
  const week = entries.filter((e) => e.date >= addDays(today, -6) && e.date <= today)
  const latestEnergy = [...week].sort((a, b) => (a.date < b.date ? 1 : -1)).find((e) => e.energy != null)
  const plan = health.workout?.enabled ? plannedWorkout(health.workout, today) : null
  const todayEntry = entries.find((e) => e.date === today)
  return {
    empty: entries.length === 0,
    lastNight: s.lastNight,
    avgSleep: s.avgSleep,
    nights: dailySeries(entries, today, 7, sleepHours),
    energy: latestEnergy?.energy ?? null,
    weight: s.weight?.value ?? null,
    workout: plan ? { title: plan.title || (isRestDay(plan) ? 'Rest day' : 'Workout'), done: Boolean(todayEntry?.workoutDone) } : null,
  }
}

/**
 * Important dates: the next one (today or later, or happening now), the two after it,
 * how many past dates are still open (not marked done), and what's waiting on others.
 */
export function datesPanel(dates, tasks, today) {
  const open = nextDates(dates, Infinity)
  const passed = open.filter((d) => lastDay(d) < today).length
  const coming = open
    .filter((d) => lastDay(d) >= today)
    .slice(0, 3)
    .map((d) => ({ item: d, status: dateStatus(d, today), days: Math.max(0, daysBetween(today, d.date)) }))
  const waiting = waitingTasks(tasks)
  return { next: coming[0] ?? null, more: coming.slice(1), passed, waiting: waiting.length, waitingFirst: waiting[0] ?? null }
}

/** Travel: the next trip with dates, its countdown and budget, plus how many travel goals are done. */
export function travelPanel(travel, today) {
  if (!travel) return null
  const trip = nextTrip(travel.trips, today)
  const bucket = bucketSummary(travelGoals(travel.bucket ?? [])) // Step 68: travel goals only
  if (!trip) return { trip: null, bucket }
  const money = tripMoney(trip)
  const total = trip.startDate && trip.endDate ? daysBetween(trip.startDate, trip.endDate) + 1 : 1
  const until = daysBetween(today, trip.startDate)
  return {
    trip,
    status: tripCountdown(trip, today),
    days: Math.max(0, until),
    // The ring: how far through the countdown (60 days out = empty), or full while on the trip.
    ringPct: until <= 0 ? 100 : Math.max(0, Math.round(((60 - Math.min(until, 60)) / 60) * 100)),
    length: total,
    budget: trip.budget,
    planned: money.estimated,
    bucket,
  }
}

/** Projects: active ones with their task progress, plus bills due in the next 7 days. */
export function projectsPanel(projects, tasks, bills, today) {
  const rows = splitProjects(projects).active.map((p) => ({ project: p, ...projectProgress(tasks, p.id) }))
  const done = rows.reduce((n, r) => n + r.done, 0)
  const total = rows.reduce((n, r) => n + r.total, 0)
  const due = billsComingUp(bills, today, 7)
  return {
    active: rows.length,
    done,
    total,
    pct: pct(done, total),
    rows: rows.slice(0, 3),
    more: Math.max(0, rows.length - 3),
    bills: { count: due.length, total: totalOf(due), someMissing: due.some((b) => b.amount == null) },
  }
}

/** The greeting box: the one-line summary and the three numbers on the right. */
export function heroFacts({ tasks, habits, routines, travel }, today) {
  const t = tasksPanel(tasks, today)
  const h = habitsPanel(habits, today)
  const trip = travel ? nextTrip(travel.trips, today) : null
  const r = routinesToday(routines, today)
  return {
    tasks: t,
    habits: h,
    routinesLeft: r.filter((x) => x.total > 0 && x.done < x.total).length,
    doneWeek: countCompletedThisWeek(tasks, today),
    streak: streak(tasks, today),
    tripDays: trip?.startDate ? Math.max(0, daysBetween(today, trip.startDate)) : null,
  }
}

/** "5 tasks left today (1 overdue) · 2 of 4 habits on target · 1 routine to finish" */
export function heroLine(f) {
  const parts = []
  const { left, overdue, total } = f.tasks
  if (total === 0) parts.push('No tasks due today')
  else if (left === 0) parts.push('Every task for today is done')
  else parts.push(`${left} ${left === 1 ? 'task' : 'tasks'} left today${overdue ? ` (${overdue} overdue)` : ''}`)
  if (f.habits.total) parts.push(`${f.habits.met} of ${f.habits.total} habits on target`)
  if (f.routinesLeft) parts.push(`${f.routinesLeft} ${f.routinesLeft === 1 ? 'routine' : 'routines'} to finish`)
  return parts.join(' · ')
}

/**
 * The Dashboard's Reading line (Step 84), at the bottom of the Travel panel: the book you're
 * furthest through (and how many others you're reading) and this year's count against the goal.
 * null when there are no books.
 */
export function readingLine(books, today) {
  const items = books?.items ?? []
  if (items.length === 0) return null
  const reading = items.filter((b) => b.status === 'reading').sort((a, b) => (b.progress ?? -1) - (a.progress ?? -1))
  const year = today.slice(0, 4)
  const done = items.filter((b) => b.status === 'finished' && b.finishedOn?.startsWith(year)).length
  const goal = books.goals?.[year] ?? null
  const first = reading[0]
  const now = first
    ? `${first.title}${first.progress !== null ? ` (${first.progress}%)` : ''}${reading.length > 1 ? ` +${reading.length - 1} more` : ''}`
    : 'nothing right now'
  return `${now} · ${goal ? `${done} of ${goal}` : done} this year`
}

/**
 * Phone Home (Step 97, HM1 "plain list"): the line under the greeting in the navy band.
 * Tasks left are a number in the band, so this line covers habits, routines and anything overdue.
 */
export function phoneBandLine(f) {
  const parts = []
  if (f.tasks.overdue) parts.push(`${f.tasks.overdue} overdue`)
  if (f.habits.total) parts.push(`${f.habits.met} of ${f.habits.total} habits on target`)
  if (f.routinesLeft) parts.push(`${f.routinesLeft} ${f.routinesLeft === 1 ? 'routine' : 'routines'} to finish`)
  return parts.length ? parts.join(' · ') : 'Nothing else needs you today'
}

/**
 * Phone Home's "Coming up" list: important dates (next three), bills due in the next 7 days
 * as one line, and the next trip. Each row says which page it opens. Past dates that are
 * still open come back separately as `passed`, shown as a red line at the top.
 */
export function phoneComingUp(dp, pp, tp, balancesDue = null, cardDue = null, reviewReady = null) {
  const rows = []
  // Step 134: from Dec 15 to Jan 15, the year in review is ready.
  if (reviewReady) rows.push({ id: 'year-review', label: `Your ${reviewReady.year} in review is ready`, value: reviewReady.line, view: 'review', tone: 'gold' })
  // Step 103: when money is kept in the app and balances are over 30 days old.
  if (balancesDue) rows.push({ id: 'balances', label: 'Check in your balances', value: balancesDue.age == null ? 'Not done yet' : `${balancesDue.age} days old`, view: 'finance:accounts', tone: 'gold' })
  if (cardDue) rows.push({ id: 'card-5', label: cardDue.label, value: cardDue.value, view: 'whichcard', tone: 'gold' })
  if (dp.next) rows.push({ id: `date-${dp.next.item.id}`, label: dp.next.item.title, value: dp.next.status.label, view: 'dates' })
  for (const m of dp.more) rows.push({ id: `date-${m.item.id}`, label: m.item.title, value: m.status.label, view: 'dates' })
  if (pp.bills.count > 0) {
    const n = pp.bills.count
    rows.push({ id: 'bills', label: `${n} ${n === 1 ? 'bill' : 'bills'} due${pp.bills.total > 0 ? ` · ${formatMoney(pp.bills.total)}` : ''}`, value: 'Next 7 days', view: 'bills' })
  }
  if (tp?.trip) rows.push({ id: 'trip', label: tp.trip.name, value: tp.status.label, view: 'travel' })
  return { passed: dp.passed, rows }
}

