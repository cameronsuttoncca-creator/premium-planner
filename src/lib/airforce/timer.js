// The workout timer's clockwork (Step 225). It goes by the time of day, not by counting ticks, so it's
// still right after the phone's screen was off. A step: { name, seconds } or { name, open: true }, which
// counts up until you tap Next.
//
// A timer: { i: which step, left: ms left in it (or ms gone by, when open), at: when that was, or null while paused }

export const length = (step) => (step.open ? 0 : step.seconds * 1000)
export const fresh = (steps) => ({ i: 0, left: length(steps[0]), at: null })
export const running = (t) => t.at !== null
export const finished = (t, steps) => t.i >= steps.length

/** Where the timer is at `now`, moving on through any steps that ended meanwhile. */
export function tick(t, steps, now) {
  if (!running(t) || finished(t, steps)) return t
  let { i, left, at } = t
  let gone = now - at
  while (i < steps.length) {
    if (steps[i].open) return { i, left: left + gone, at: now }
    if (gone < left) return { i, left: left - gone, at: now }
    gone -= left
    i += 1
    left = i < steps.length ? length(steps[i]) : 0
  }
  return { i, left: 0, at: null }
}
export const start = (t, now) => ({ ...t, at: now })
export const pause = (t, steps, now) => ({ ...tick(t, steps, now), at: null })
/** Jump to a step; keeps running if it was. */
export const goTo = (t, steps, i, now) => (i >= steps.length ? { i: steps.length, left: 0, at: null } : { i: Math.max(0, i), left: length(steps[Math.max(0, i)]), at: running(t) ? now : null })

/** "4:05"; time left is rounded up, so a step shows its last second until it ends. */
export function clock(ms, up = false) {
  const s = up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
/** What's left in all, in ms (open steps by their usual length). */
export const leftInAll = (t, steps) => steps.reduce((n, s, i) => n + (i > t.i ? (s.open ? (s.guess ?? 0) * 1000 : length(s)) : 0), finished(t, steps) || steps[t.i].open ? 0 : t.left)

/** Your own intervals: work and rest, a number of rounds. */
export function customSteps({ work, rest, rounds, ready = 10 }) {
  const out = ready ? [{ type: 'warm', name: 'Get ready', seconds: ready }] : []
  for (let i = 1; i <= rounds; i += 1) {
    out.push({ type: 'run', name: 'Work', seconds: work, set: `Round ${i} of ${rounds}` })
    if (rest && i < rounds) out.push({ type: 'rest', name: 'Rest', seconds: rest, set: `Round ${i} of ${rounds}` })
  }
  return out
}
