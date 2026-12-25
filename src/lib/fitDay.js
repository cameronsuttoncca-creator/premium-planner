// How many things fit in one day of the month (Step 231), so the Calendar needs no scrolling.

/**
 * height: the room for a day's things in px; count: how many it has; line: one short row, tall: one with its
 * name on two lines (each with the gap under it), more: the "+N more" line. Returns { shown, roomy }: roomy when every row can be tall.
 */
export function fitDay(height, count, { line = 22, tall = 38, more = 16, gap = 3 } = {}) {
  if (count * tall - gap <= height) return { shown: count, roomy: true }
  if (count * line - gap <= height) return { shown: count, roomy: false }
  return { shown: Math.max(0, Math.min(count - 1, Math.floor((height + gap - more) / line))), roomy: false }
}

/** Share a day's rows between its dates, its other things (bills, events, trips) and its tasks. */
export function shareRows(rows, dates, extras, tasks) {
  const d = Math.min(dates, rows)
  const left = rows - d
  const kept = Math.min(extras, tasks ? Math.ceil(left / 2) : left) // bills never push every task out
  const t = Math.min(tasks, left - kept)
  return { dates: d, extras: Math.min(extras, left - t), tasks: t }
}
