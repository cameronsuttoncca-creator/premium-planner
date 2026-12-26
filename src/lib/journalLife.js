// What the Journal look draws on the Life pages (Step 238): tally marks, a library's date slip and the trail
// through the Air Force book. Everything here is worked out from what is already saved; nothing new is stored.

/** 28 → [5, 5, 5, 5, 5, 3]: the strokes in each bundle of tally marks. More than 100 is left as a number. */
export function tallyBundles(n) {
  if (!Number.isInteger(n) || n < 1 || n > 100) return []
  return Array.from({ length: Math.ceil(n / 5) }, (_, i) => Math.min(5, n - i * 5))
}

const SLIP = 24
/**
 * The date slip for a year's reading: the books finished in it, oldest first, then empty places up to the goal.
 * Always an even number of places and never more than 24 (the newest books are kept when there are more).
 */
export function dateSlip(books, year, goal) {
  const done = books
    .filter((b) => b.status === 'finished' && b.finishedOn?.startsWith(year))
    .sort((a, b) => a.finishedOn.localeCompare(b.finishedOn))
    .slice(-SLIP)
  const wanted = Math.min(SLIP, Math.max(goal ?? 0, done.length, 6))
  return [...done, ...Array(wanted + (wanted % 2) - done.length).fill(null)]
}

/** The stops on the trail: each chapter and practice test, whether it is behind you, and the one you are at. */
export function studyTrail(chapters, exams, items, saved) {
  const settled = (id) => Boolean(saved[id]?.done || saved[id]?.skip)
  const stops = [
    ...chapters.map((c) => ({ key: `c${c.n}`, name: String(c.n), done: items.filter((x) => x.chapter === c.n).every((x) => settled(x.id)) })),
    ...exams.map((x, i) => ({ key: x.id, name: `Test ${i + 1}`, test: true, done: settled(x.id) })),
  ]
  const here = stops.findIndex((s) => !s.done)
  return stops.map((s, i) => ({ ...s, here: i === here }))
}
