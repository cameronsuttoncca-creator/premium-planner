// The Habits page's History view: how each habit went over the last weeks, read from its log.
// Nothing here changes a habit; it only adds up what is already saved.

import { addDays, todayKey } from './dates'
import { addMonthsToKey, startOfMonth, startOfWeek } from './planner'
import { isScheduled, dayProgress } from './routines'
import { habitStreak, periodRange, targetOn, totalBetween } from './habits'

const round = (n) => Math.round(n * 100) / 100

/** How dark a week's square is: 0 (nothing) to 4 (target reached). */
export const heatLevel = (ratio) => (ratio <= 0 ? 0 : ratio >= 1 ? 4 : ratio >= 0.67 ? 3 : ratio >= 0.34 ? 2 : 1)

/**
 * One habit across the last `weeks` calendar weeks (Monday first), the week with today in it last.
 *
 * → {
 *   weeks: [{ start, end, done, ratio (0 to 1: how close to the target), level (0 to 4), counted,
 *             days: [{ key, amount, state: 'met' | 'part' | 'empty', future, before }] }],
 *   kept:     the average closeness over the counted weeks, as a whole percent (null with none),
 *   onTarget: counted weeks that reached the target, counted: weeks that count,
 *   total:    everything logged in those weeks,
 *   current:  the streak running now (in the habit's own periods), best: the longest there has been
 * }
 *
 * A week counts from the one the habit was made in (or first logged in). How close a week came:
 *   a daily habit: the share of its days (up to today) that hit the day's target;
 *   a weekly habit: that week's amount against the week's target;
 *   a monthly habit: the amount logged in the month that week starts in, against the month's target.
 */
export function habitHeat(habit, today, weeks = 12) {
  const created = todayKey(new Date(habit.createdAt))
  const firstLog = Object.keys(habit.log).sort()[0]
  const began = firstLog && firstLog < created ? firstLog : created
  const thisMonday = startOfWeek(today)
  const out = []
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(thisMonday, -7 * i)
    const end = addDays(start, 6)
    const days = Array.from({ length: 7 }, (_, d) => {
      const key = addDays(start, d)
      const amount = habit.log[key] ?? 0
      const hit = habit.period === 'day' ? amount >= targetOn(habit, key) : amount > 0
      return { key, amount, state: hit ? 'met' : amount > 0 ? 'part' : 'empty', future: key > today, before: key < began }
    })
    const done = round(days.reduce((n, d) => n + d.amount, 0))
    const counted = end >= began
    let ratio = 0
    if (habit.period === 'day') {
      const live = days.filter((d) => !d.future && !d.before)
      ratio = live.length ? live.filter((d) => d.state === 'met').length / live.length : 0
    } else if (habit.period === 'week') {
      ratio = Math.min(1, done / targetOn(habit, start))
    } else {
      const month = startOfMonth(start)
      ratio = Math.min(1, totalBetween(habit, month, addDays(addMonthsToKey(month, 1), -1)) / targetOn(habit, month))
    }
    out.push({ start, end, done, ratio, level: counted ? heatLevel(ratio) : 0, counted, days })
  }
  const counted = out.filter((w) => w.counted)
  const current = habitStreak(habit, today)
  return {
    weeks: out,
    kept: counted.length ? Math.round((counted.reduce((n, w) => n + w.ratio, 0) / counted.length) * 100) : null,
    onTarget: counted.filter((w) => w.ratio >= 1).length,
    counted: counted.length,
    total: round(out.reduce((n, w) => n + w.done, 0)),
    current,
    best: Math.max(current, bestStreak(habit, today, began)),
  }
}

/** The longest run of periods in a row that hit the target, from the habit's first day to now. */
export function bestStreak(habit, today, began = todayKey(new Date(habit.createdAt))) {
  let best = 0
  let run = 0
  let range = periodRange(habit.period, today)
  let guard = 0
  while (range.end >= began && guard++ < 5000) {
    const done = habit.period === 'day' ? (habit.log[range.start] ?? 0) : totalBetween(habit, range.start, range.end)
    if (done >= targetOn(habit, range.start)) {
      run++
      if (run > best) best = run
    } else if (range.end < today) {
      // the period still running doesn't break a streak until it is over
      run = 0
    }
    range = periodRange(habit.period, addDays(range.start, -1))
  }
  return best
}

/**
 * A routine over the last `weeks` calendar weeks: of its scheduled days since it was made,
 * how many had every step ticked. Today only counts once it is complete.
 * → { done, total }
 */
export function routineKept(routine, today, weeks = 12) {
  const created = todayKey(new Date(routine.createdAt))
  const from = addDays(startOfWeek(today), -7 * (weeks - 1))
  let done = 0
  let total = 0
  for (let key = from > created ? from : created; key <= today; key = addDays(key, 1)) {
    if (!isScheduled(routine, key)) continue
    const complete = dayProgress(routine, key).complete
    if (key === today && !complete) continue
    total++
    if (complete) done++
  }
  return { done, total }
}
