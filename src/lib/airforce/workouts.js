// The Basic Training workout program (Step 225).
//
// Weeks 1 to 14 are the Air Force's own plan, "Get in Shape for Basic Training", exactly as printed:
// a 5-minute warm-up, sit-up/push-up intervals, a walk/jog block, a 3–5 minute walk and a 2-minute stretch,
// three to five times a week. What was added to it, and why, is in ADDED below and shown in the app.
//
// You move up a week only after three sessions that felt fine, never because time has passed.

import { addDays, daysBetween } from '../dates'
import { runTime } from './standards'

const j = (walk, jog) => [['walk', walk], ['jog', jog], ['walk', walk], ['jog', jog]]
/** strength = minutes of sit-up/push-up intervals; run = [what, minutes] in order. */
export const WEEKS = [
  { n: 1, strength: 2, run: j(5, 1) },
  { n: 2, strength: 2, run: j(5, 3) },
  { n: 3, strength: 2, run: j(4, 5) },
  { n: 4, strength: 4, run: j(4, 5) },
  { n: 5, strength: 4, run: j(4, 6) },
  { n: 6, strength: 4, run: j(4, 7) },
  { n: 7, strength: 6, run: j(4, 8) },
  { n: 8, strength: 6, run: j(4, 9) },
  { n: 9, strength: 4, run: [['walk', 4], ['run', 13]] },
  { n: 10, strength: 4, run: [['walk', 4], ['run', 15]] },
  { n: 11, strength: 2, run: [['walk', 4], ['run', 17]] },
  { n: 12, strength: 2, run: [['walk', 1], ['run', 17]] },
  { n: 13, strength: 2, run: [['walk', 2], ['jog', 2], ['run', 17]] },
  { n: 14, strength: 2, run: [['jog', 3], ['run', 17]] },
  // Added: from 17 minutes to a full 2 miles.
  { n: 15, strength: 4, run: [['jog', 3], ['run', 19]], added: true },
  { n: 16, strength: 4, run: [['jog', 3], ['run', 21]], added: true },
  { n: 17, strength: 4, run: [['jog', 3], ['run', 23]], added: true },
  { n: 18, strength: 4, run: [['jog', 3], ['run', 25]], added: true },
  { n: 19, strength: 4, run: [['walk', 3], ['run', 25]], miles: 2, added: true },
  { n: 20, strength: 4, run: [['walk', 3], ['run', 25]], miles: 2, added: true },
]
export const LAST_WEEK = WEEKS.length
export const weekPlan = (n) => WEEKS[Math.min(Math.max(n, 1), LAST_WEEK) - 1]

export const ADDED = [
  { what: 'The second day in a row is lighter', why: 'The Air Force’s plan doesn’t say how to space sessions. After a full session the day before, you get half the intervals and one shorter, easy jog, so three days together stay safe.' },
  { what: 'Rep targets', why: 'The plan gives interval lengths but no reps. Yours are about half of what you can do in a minute, for each 30 seconds, and only go up after a fitness check shows you’ve improved.' },
  { what: '30 seconds of rest after each pair', why: 'The plan doesn’t mention rest. This keeps your form good enough to count every rep.' },
  { what: 'Weeks 15 to 20', why: 'The plan was written for a 1.5-mile test and stops at a 17-minute run. The test is 2 miles now, so six more weeks build up to it, with one faster session a week.' },
  { what: 'A fitness check every four weeks', why: 'A minute of push-ups, a minute of sit-ups and a timed 2 miles, like the real test. It takes the place of one session.' },
  { what: 'You repeat a week when it was hard', why: 'A session marked “too hard” doesn’t count toward the three you need. After 10 days off you start the week again; after more than two weeks you go back one.' },
]

export const KINDS = {
  main: { name: 'Run and strength', short: 'Run + strength', category: 'Running and endurance' },
  light: { name: 'Lighter day', short: 'Lighter day', category: 'Easy running and form' },
  speed: { name: 'Faster intervals', short: 'Intervals', category: 'Interval training' },
  check: { name: 'Fitness check', short: 'Fitness check', category: 'Fitness assessment' },
}

const FORM = {
  pushups: 'Hands a little wider than your shoulders, body straight from head to heels. Lower until your elbows are at 90 degrees, then push all the way up. If your form goes, drop to your knees and keep moving.',
  situps: 'Knees bent at 90 degrees, feet flat and held down, arms crossed on your chest or hands by your head. Come up until your elbows touch your thighs, then lower until your shoulder blades touch the ground.',
  warm: 'Walk or march in place for 2 minutes, then arm circles, leg swings, slow squats and lunges. Finish with a gentle stretch of your calves, thighs and chest.',
  stretch: 'Calves, thighs, hamstrings, hips and chest. Hold each stretch 10 to 30 seconds. Don’t bounce.',
  jog: 'Easy pace: you could still speak in full sentences. Slow down before you stop.',
  run: 'Steady pace you can hold to the end. If you have to, walk for a minute and start again.',
  walk: 'Brisk walk, shoulders loose.',
}
const time = (min) => (min === 1 ? '1 minute' : `${min} minutes`)

/** Best recent numbers in one minute: the latest check with each, or what you started with. */
export function currentReps(af) {
  const checks = Object.entries(af.checks).sort(([a], [b]) => (a < b ? 1 : -1)).map(([, c]) => c)
  const latest = (k) => checks.find((c) => c[k] != null)?.[k] ?? af.base[k]
  return { pushups: latest('pushups'), situps: latest('situps') }
}
/** Reps to aim for in 30 seconds. */
export const targetReps = (max, light = false) => (max == null ? null : Math.max(2, Math.round(max * (light ? 0.4 : 0.5))))

function strengthSteps(minutes, reps, light) {
  const steps = []
  const aim = (k) => (targetReps(reps[k], light) ? `Aim for ${targetReps(reps[k], light)}` : 'As many good ones as you can')
  for (let i = 1; i <= minutes; i += 1) {
    steps.push({ type: 'situps', name: 'Sit-ups', seconds: 30, note: aim('situps'), set: `Set ${i} of ${minutes}` })
    steps.push({ type: 'pushups', name: 'Push-ups', seconds: 30, note: aim('pushups'), set: `Set ${i} of ${minutes}` })
    steps.push({ type: 'rest', name: 'Rest', seconds: 30, note: i === minutes ? 'Get ready to walk' : 'Shake out your arms' })
  }
  return steps
}
const runSteps = (blocks) => blocks.map(([type, min]) => ({ type, name: type[0].toUpperCase() + type.slice(1), seconds: min * 60, note: FORM[type] }))

/**
 * One session in full: its steps (which the timer runs), its written instructions and how long it takes.
 * `reps` = { pushups, situps } you can do in a minute.
 */
export function buildSession({ kind, week }, reps = {}) {
  const w = weekPlan(week)
  const warm = { type: 'warm', name: 'Warm-up', seconds: 300, note: FORM.warm }
  const cool = [{ type: 'cool', name: 'Cooldown walk', seconds: 240, note: 'Slow to an easy walk until you’re breathing normally.' }, { type: 'stretch', name: 'Stretch', seconds: 120, note: FORM.stretch }]
  const info = { kind, week: w.n, ...KINDS[kind], added: Boolean(w.added) }
  const finish = (middle, parts, more) => {
    const steps = [warm, ...middle, ...cool]
    return {
      ...info, steps,
      minutes: Math.round(steps.reduce((n, s) => n + (s.seconds ?? s.guess ?? 0), 0) / 60),
      parts: [
        { name: 'Warm-up', amount: '5 minutes', how: FORM.warm },
        ...parts,
        { name: 'Cooldown', amount: '4-minute walk, 2-minute stretch', how: FORM.stretch },
      ],
      ...more,
    }
  }
  if (kind === 'check')
    return finish(
      [
        { type: 'pushups', name: 'Push-ups', seconds: 60, note: 'As many as you can with good form. You may rest in the up position.' },
        { type: 'rest', name: 'Rest', seconds: 180, note: 'Write down your push-ups.' },
        { type: 'situps', name: 'Sit-ups', seconds: 60, note: 'As many as you can with good form.' },
        { type: 'rest', name: 'Rest', seconds: 300, note: 'Write down your sit-ups, then walk to your start line.' },
        { type: 'run', name: '2 miles', open: true, guess: 1500, note: 'Run what you can and walk when you need to. Tap Next when you finish the 2 miles.' },
      ],
      [
        { name: 'Push-ups', amount: '1 minute, as many as you can', how: FORM.pushups },
        { name: 'Rest', amount: '3 minutes' },
        { name: 'Sit-ups', amount: '1 minute, as many as you can', how: FORM.situps },
        { name: 'Rest', amount: '5 minutes' },
        { name: '2 miles, timed', amount: 'Run or walk', how: 'Measure your park loop once with a map or running app, so you know how many laps make 2 miles. Start slower than you want to.' },
      ],
      { title: 'Fitness check', recovery: 'Take the next day easy. Sore is fine; sharp pain isn’t.', complete: 'Enter your push-ups, sit-ups and 2-mile time.' },
    )

  const light = kind === 'light'
  const sets = light ? Math.max(1, Math.round(w.strength / 2)) : w.strength
  let run = w.run
  if (light) {
    const [type, min] = [...w.run].reverse().find(([t]) => t !== 'walk')
    // One easy jog. A single long run is cut to about 60 percent.
    run = w.run.length === 4 ? [['walk', w.run[0][1]], [type, min]] : [['walk', 4], ['jog', Math.max(8, Math.round(min * 0.6))]]
  } else if (kind === 'speed') {
    run = [['jog', 5], ...Array.from({ length: week >= 18 ? 6 : 5 }, () => [['fast', 1], ['walk', 2]]).flat()]
  }
  const strength = strengthSteps(sets, reps, light)
  const reps30 = (k) => targetReps(reps[k], light)
  const each = (k, word) => `${sets} × 30 seconds${reps30(k) ? `, about ${reps30(k)} ${word} each` : ''}`
  const steps = run.map(([type, min]) => (type === 'fast' ? { type, name: 'Fast', seconds: min * 60, note: 'Faster than your 2-mile pace, but under control.' } : runSteps([[type, min]])[0]))
  if (w.miles && kind === 'main') Object.assign(steps.at(-1), { name: `Run ${w.miles} miles`, open: true, guess: steps.at(-1).seconds, seconds: undefined, note: 'Run the whole 2 miles at a steady pace. Tap Next when you finish.' })
  const runText =
    kind === 'speed'
      ? `5-minute easy jog, then ${week >= 18 ? 6 : 5} × (1 minute fast, 2 minutes walking)`
      : w.miles && !light
        ? `${time(run[0][1])} walk, then ${w.miles} miles without stopping`
        : run.map(([t, m]) => `${t} ${m} min`).join(', ')
  return finish(
    [...strength, ...steps],
    [
      { name: 'Sit-ups', amount: each('situps', 'reps'), how: FORM.situps },
      { name: 'Push-ups', amount: each('pushups', 'reps'), how: FORM.pushups },
      { name: 'Rest', amount: '30 seconds after each pair' },
      { name: kind === 'speed' ? 'Intervals' : light ? 'Easy jog' : 'Run', amount: runText, how: kind === 'speed' ? 'Fast means faster than your 2-mile pace, but under control. Walk all of each 2 minutes.' : run.some(([t]) => t === 'run') ? FORM.run : FORM.jog },
    ],
    {
      title: `Week ${w.n}: ${kind === 'main' ? 'run and strength' : kind === 'light' ? 'lighter day' : 'faster intervals'}`,
      recovery: light ? 'This day is meant to feel easy. Drink water and sleep well.' : 'Drink water, eat something with protein, and sleep. If your shins, knees or feet hurt while you walk, rest until they don’t.',
      complete: 'Finish every part, walking or resting when you need to. Then say how it felt.',
    },
  )
}

// ---------- Which session comes next ----------

export const FIRST = { n: 1, count: 0, start: null, last: null, lastKind: null, check: false }

/** Where the program stands on `date`, before that day's session: moves up, repeats or steps back a week. */
export function onDay(state, date, af) {
  let s = state
  if (af?.week && af.week.from <= date && s.set !== af.week.from) s = { ...FIRST, n: af.week.n, set: af.week.from, last: s.last, lastKind: s.lastKind }
  const gap = s.last ? daysBetween(s.last, date) : 0
  if (gap > 14) return { ...s, n: Math.max(1, s.count >= 3 ? s.n : s.n - 1), count: 0, start: null, check: false }
  if (gap >= 10 && s.count < 3) return { ...s, count: 0, start: null }
  // Three good sessions, and at least 6 days since the first of them.
  if (s.count >= 3 && s.start && daysBetween(s.start, date) >= 6) return { ...s, n: Math.min(LAST_WEEK, s.n + 1), count: 0, start: null, check: s.n % 4 === 0 }
  return s
}
/** Which kind of session fits on `date`. */
export function kindFor(s, date) {
  const dayAfterHard = s.last === addDays(date, -1) && s.lastKind !== 'light'
  if (dayAfterHard) return 'light'
  if (s.check) return 'check'
  return s.n > 14 && s.count > 0 && s.lastKind === 'light' ? 'speed' : 'main'
}
export function afterSession(s, date, { kind, felt }) {
  return { ...s, count: s.count + (felt === 'hard' ? 0 : 1), start: s.start ?? date, last: date, lastKind: kind, check: kind === 'check' ? false : s.check }
}

/** Where every session done so far leaves the program. */
export function progress(af) {
  return Object.entries(af.workouts)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .reduce((s, [date, w]) => afterSession(onDay(s, date, af), date, w), FIRST)
}

/** Would a workout on `date` be too much? `has(date)` tells which other days have one. Returns why, or null. */
export function tooMuch(date, has) {
  let run = 0
  for (let d = addDays(date, -1); has(d); d = addDays(d, -1)) run += 1
  if (run >= 3) return 'three days in a row already'
  let week = 0
  for (let i = 1; i < 7; i += 1) if (has(addDays(date, -i))) week += 1
  return week >= 5 ? 'five workouts in a week already' : null
}

// ---------- Records ----------

/** Your best numbers and when: { pushups, situps, run, longest }. */
export function records(af) {
  const best = {}
  const take = (k, value, date, better) => value != null && (!best[k] || better(value, best[k].value)) && (best[k] = { value, date })
  const more = (a, b) => a > b
  for (const [date, c] of Object.entries(af.checks).sort(([a], [b]) => (a < b ? -1 : 1))) {
    take('pushups', c.pushups, date, more)
    take('situps', c.situps, date, more)
    take('run', c.run, date, (a, b) => a < b)
  }
  for (const [date, w] of Object.entries(af.workouts).sort(([a], [b]) => (a < b ? -1 : 1))) take('miles', w.miles, date, more)
  return best
}
export const paceText = (seconds, miles = 2) => `${runTime(Math.round(seconds / miles))} a mile`
