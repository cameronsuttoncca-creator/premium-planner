// Step 244: what the Heirloom's Plan pages say in drawings (the blueprint, the projects side by side, the habit
// quilt, the routines' squares). Pure and tested; nothing here is saved.

import { addDays, daysBetween, fromDateKey, isValidDateKey, toDateKey } from './dates'
import { bestStreak } from './habitHistory'
import { habitStreak, targetOn, totalBetween } from './habits'
import { addMonthsToKey, startOfMonth, startOfWeek } from './planner'
import { dayProgress, isScheduled } from './routines'

const short = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short' })

/** Of the finished projects that had a target date, how many made it: { onTime, of }, or null with none. */
export function finishedOnTime(finished) {
  const dated = finished.filter((r) => r.project.targetDate && r.on)
  return dated.length ? { onTime: dated.filter((r) => r.on <= r.project.targetDate).length, of: dated.length } : null
}

/**
 * The active projects as bars over the months they run in (places are 0 to 100). A bar starts the day the project was
 * made and ends on its target date, or at today when that has passed; with no target date it runs on, open, to the edge.
 * → { months: [{ key, label, at }], today, bars: [{ id, name, color, at, width, percent, open, late }] }, or null.
 */
export function sideBySide(rows, today) {
  if (!rows.length) return null
  const spans = rows.map((r) => {
    const made = r.project.createdAt ? toDateKey(new Date(r.project.createdAt)) : today
    const from = isValidDateKey(made) && made < today ? made : today
    const target = r.project.targetDate
    return { r, from, to: target && target > today ? target : target ? today : null, open: !target, late: Boolean(target && target < today && !r.project.ownPace) }
  })
  // Not more than three months back, so an old project doesn't squeeze the rest.
  const back = addMonthsToKey(startOfMonth(today), -3)
  const first = spans.map((s) => startOfMonth(s.from)).sort()[0]
  const start = first < back ? back : first
  const last = spans.map((s) => s.to ?? today).sort().at(-1)
  const end = addMonthsToKey(startOfMonth(last), 1)
  const days = daysBetween(start, end)
  const at = (key) => Math.max(0, Math.min(100, (daysBetween(start, key) / days) * 100))
  const months = []
  for (let k = start; k < end; k = addMonthsToKey(k, 1)) months.push({ key: k, label: short(k), at: at(k) })
  const every = Math.ceil(months.length / 8)
  return {
    months: months.filter((_, i) => i % every === 0),
    today: at(today),
    bars: spans.map(({ r, from, to, open, late }) => {
      const x = at(from)
      return { id: r.project.id, name: r.project.name, color: r.project.color, at: x, width: Math.max(1.5, (open ? 100 : at(to)) - x), percent: r.total ? Math.round((r.done / r.total) * 100) : 0, open, late }
    }),
  }
}

const MOST_BOARDS = 60

/**
 * The house on the blueprint: a board in its wall for every task, laid from the ground up, the done ones first.
 * → [{ x, y, w, h, done }] in a wall of 100 by 100; past 60 tasks a board stands for more than one.
 */
export function wallOf(done, total) {
  if (!total) return []
  const n = Math.min(total, MOST_BOARDS)
  const laid = done >= total ? n : Math.min(n - 1, Math.round((done / total) * n))
  const rows = Math.min(n, Math.max(3, Math.round(Math.sqrt(n / 1.6))))
  const h = 100 / rows
  const out = []
  let left = n
  for (let row = 0; row < rows; row++) {
    const inRow = Math.ceil(left / (rows - row))
    left -= inRow
    for (let i = 0; i < inRow; i++) out.push({ x: (i * 100) / inRow, y: 100 - (row + 1) * h, w: 100 / inRow, h, done: out.length < laid })
  }
  return out
}

const beganOn = (habit) => {
  const made = toDateKey(new Date(habit.createdAt))
  const logged = Object.keys(habit.log).sort()[0]
  return logged && logged < made ? logged : made
}

/**
 * How close a habit came to its target in each of the last `n` months, this one last: [{ key, label, ratio }], where
 * ratio is 0 to 1, or null for a month before the habit began. A daily habit: the share of its days that made the
 * day's target; a weekly one: its weeks (by the Monday they start on) against the week's; a monthly one: the month's.
 */
export function habitMonths(habit, today, n = 12) {
  const began = beganOn(habit)
  return Array.from({ length: n }, (_, i) => {
    const key = addMonthsToKey(startOfMonth(today), i - n + 1)
    const last = addDays(addMonthsToKey(key, 1), -1)
    const to = last < today ? last : today
    let ratio = null
    if (last >= began) {
      const each = []
      if (habit.period === 'month') each.push(totalBetween(habit, key, last) / targetOn(habit, key))
      else if (habit.period === 'week') {
        for (let w = startOfWeek(key) < key ? addDays(startOfWeek(key), 7) : key; w <= to; w = addDays(w, 7))
          if (addDays(w, 6) >= began) each.push(totalBetween(habit, w, addDays(w, 6)) / targetOn(habit, w))
      } else for (let d = key > began ? key : began; d <= to; d = addDays(d, 1)) each.push((habit.log[d] ?? 0) >= targetOn(habit, d) ? 1 : 0)
      ratio = each.length ? each.reduce((sum, r) => sum + Math.min(1, r), 0) / each.length : null
    }
    return { key, label: short(key), ratio }
  })
}

/** The habits' longest runs, longest first: [{ habit, best, now }], those with none left out. */
export function longestRuns(habits, today) {
  const inDays = { day: 1, week: 7, month: 30 }
  return habits
    .map((habit) => {
      const now = habitStreak(habit, today)
      return { habit, now, best: Math.max(now, bestStreak(habit, today, beganOn(habit))) }
    })
    .filter((r) => r.best > 0)
    .sort((a, b) => b.best * inDays[b.habit.period] - a.best * inDays[a.habit.period])
}

/** A routine's last `n` scheduled days, oldest first: [{ key, state: 'met' | 'part' | 'empty' }]. */
export function routineDays(routine, today, n = 26) {
  const from = toDateKey(new Date(routine.createdAt))
  const out = []
  for (let key = today, guard = 0; key >= from && out.length < n && guard < 400; key = addDays(key, -1), guard++) {
    if (!isScheduled(routine, key)) continue
    const p = dayProgress(routine, key)
    out.unshift({ key, state: p.complete ? 'met' : p.done > 0 ? 'part' : 'empty' })
  }
  return out
}

/**
 * What the quilt says in words, one short sentence each: the habit kept best this month, the one that grew most since
 * the month before, and the best month of all. `kept`: this month's average over the habits, in percent, or null.
 */
export function quiltWords(rows) {
  const name = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'long' })
  const pct = (r) => Math.round(r * 100)
  const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)
  if (!rows.length) return { kept: null, words: [] }
  const months = rows[0].months.map((m, i) => ({ key: m.key, all: mean(rows.map((r) => r.months[i].ratio).filter((x) => x != null)) }))
  const now = months.at(-1)
  const words = []
  const here = rows.filter((r) => r.months.at(-1).ratio != null).sort((a, b) => b.months.at(-1).ratio - a.months.at(-1).ratio)
  const top = here[0]
  if (top && top.months.at(-1).ratio > 0 && here.length > 1) words.push(`${top.name} is kept best this month, at ${pct(top.months.at(-1).ratio)}%.`)
  const grown = here
    .filter((r) => r.months.at(-2)?.ratio != null)
    .map((r) => ({ name: r.name, by: pct(r.months.at(-1).ratio) - pct(r.months.at(-2).ratio) }))
    .sort((a, b) => b.by - a.by)[0]
  if (grown?.by >= 5) words.push(`${grown.name} grew the most, up ${grown.by} points on ${name(months.at(-2).key)}.`)
  const known = months.filter((m) => m.all != null)
  const best = [...known].sort((a, b) => b.all - a.all)[0]
  if (known.length > 1 && best.all > 0) words.push(best.key === now.key ? 'This is your best month so far.' : `${name(best.key)} is the month to beat, at ${pct(best.all)}%.`)
  return { kept: now.all == null ? null : pct(now.all), words }
}
