// JARVIS and the Air Force page (Step 270): today's study and workout, ticking them off, scores, what's next, and
// the Job matcher's questions. How a command is written is in commands.js.

import { newAirforce } from '../airforce'
import { dueCards } from '../airforce/cards'
import { homeName, homeToday } from '../airforce/home'
import { LINES, LINE_NAMES, OPEN_JOBS, JOBS, changeJobs, fullJobs, goalFor, goalText, isOpen, needsText, nextStep, rankJobs, standing, standingText } from '../airforce/jobs'
import { minutesOf, titleOf } from '../airforce/looks'
import { PASS, PLAN, carryOver, tickedSteps, weakest } from '../airforce/plan'
import { finishItem, finishPart, finishWorkout, schedule } from '../airforce/schedule'
import { daysBetween, todayKey } from '../dates'
import { entryFor, isRestDay, plannedWorkout, saveEntry } from '../health'
import { studyWords } from './briefing'
import { listed, plural, sayDay, sayMinutes } from './next'
import { matching, plainWords, withOne } from './words'

const OPEN_IT = { label: 'Open Air Force', view: 'airforce' }
const NO_PLAN = { say: ['Your Air Force plan isn’t set up yet.'], choices: [OPEN_IT] }

/** The plan as the page sees it: { af, plan, today }, or null before it's set up. */
function planNow(data, now) {
  if (!data.airforce?.start) return null
  const af = carryOver(data.airforce)
  const today = todayKey(now)
  return { af, today, plan: schedule(af, today) }
}
const inAirforce = (make) => (d) => ({ ...d, airforce: make(carryOver(d.airforce ?? newAirforce())) })
const nextEntry = (plan, today, type) => plan.entries.filter((e) => !e.done && e.date >= today && (!type || e.type === type)).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
const nameOf = (e) => studyWords(homeName(e))

// ---------- Study ----------

const STEP_WORDS = [
  ['read', /\bread(?:ing)?\b/],
  ['notes', /\bnotes?\b/],
  ['problems', /\b(?:practice )?(?:problems?|questions|exercises)\b/],
  ['videos', /\bvideos?\b|\bgrammar hero\b|\bwatch(?:ing)?\b/],
  ['answers', /\banswers?\b/],
]
/** The chapter or practice test meant: by its number, else today's, else the next one. */
function itemOf(words, { af, plan, today }, steps = []) {
  const n = Number(words.match(/\b(?:chapter|ch)\.? ?(\d{1,2})\b/)?.[1] ?? 0)
  if (n) return PLAN.find((x) => x.chapter === n || (x.id === 'tips' && n >= 28 && n <= 30)) ?? null
  if (/\b(?:exam|practice test|test)\b/.test(words)) {
    const asked = PLAN.filter((x) => x.kind === 'exam' && plainWords(x.title).split(' ').every((w) => words.split(' ').includes(w)))
    if (asked.length === 1) return asked[0]
    const next = plan.entries.find((e) => e.type === 'study' && !e.done && e.item.kind === 'exam')
    return next?.item ?? null
  }
  const open = plan.entries.filter((e) => e.type === 'study' && !e.done && e.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  // "The notes" are the first ones still to do.
  return (steps.length ? open.find((e) => leftIn(af, e.item).some((s) => steps.includes(s.word))) : open[0])?.item ?? null
}

/** What's still to do of an assignment. */
const leftIn = (af, item) => item.steps.filter((s) => !tickedSteps(af, item).includes(s))

const askScore = (item) => ({
  say: [`Well done with chapter ${item.chapter}.`, `How many of its ${item.questions} questions did you get right?`],
  reply: (t, ctx) => {
    const right = t.match(/^(?:i (?:got|had) |about )?(\d{1,3})(?: (?:right|correct))?(?: (?:out )?of (?:the )?(\d{1,3}))?(?: right| correct)?$/)
    if (right) return saveScore(item, Number(right[1]), right[2] ? Number(right[2]) : null, ctx)
    return /^(?:skip( it)?|no|not now|later|i don't know|none of your business)$/.test(t) ? { say: ['Very good.', 'It stays open until it has a score.'] } : null
  },
})

function saveScore(item, right, of, { now }) {
  const today = todayKey(now)
  if (of && of !== item.questions) return { ...askScore(item), say: [`${item.title} has ${item.questions} questions.`, 'How many of those were right?'] }
  if (right > item.questions) return { ...askScore(item), say: [`There are only ${item.questions} questions in it.`, 'How many were right?'] }
  const pct = Math.round((right / item.questions) * 100)
  return {
    say: [`${right} of ${item.questions}, which is ${pct} percent.`, pct >= PASS ? `${item.title} is done. Well done.` : `${item.title} is done, but that is under ${PASS} percent, so have a look at what you missed.`],
    change: { make: inAirforce((af) => finishItem(af, item.id, today, { right, total: item.questions })), back: `${item.title} is open again.` },
  }
}

/** Tick steps of a chapter; the last one finishes it, as on its page. */
function tick(item, keys, { data, now }) {
  const { af, today } = planNow(data, now)
  const left = leftIn(af, item)
  const mine = left.filter((s) => keys.includes(s.key))
  const what = `${item.title} (${listed([...new Set(mine.map((s) => s.word))])})`
  if (mine.length < left.length) {
    const next = left.find((s) => !keys.includes(s.key))
    return {
      say: [`Done.`, `Next in ${item.short.replace(/^Ch /, 'chapter ')}: ${next.name.charAt(0).toLowerCase()}${next.name.slice(1)}, about ${sayMinutes(next.minutes)}.`],
      change: { make: inAirforce((x) => finishPart(x, item.id, mine.map((s) => s.key), today)), back: `${what} is open again.` },
    }
  }
  if (item.questions) return askScore(item)
  if (item.parts) return { say: ['A practice test has a score for each part, so please put those in on its page.'], choices: [OPEN_IT] }
  return { say: ['Done.', `${item.title} is finished.`], change: { make: inAirforce((x) => finishItem(x, item.id, today)), back: `${item.title} is open again.` } }
}

const STUDY = /\b(?:chapter|ch\.? ?\d|study|studying|studies|asvab|exam|practice test)\b/
const WORKOUT = /\b(?:workout|work out|training|exercise)\b/

/** "I finished the reading", "…chapter 5", "…my workout": the answer, or null when it's something else. */
export function finishStudy(said, ctx) {
  const words = plainWords(said)
  if (WORKOUT.test(words)) return doneWorkout(words, ctx)
  const steps = STEP_WORDS.filter(([, re]) => re.test(words)).map(([w]) => w)
  const only = words.replace(/\b(?:the|my|today's|for|in|of|this)\b/g, ' ').replace(/\bchapter ?\d{1,2}\b|\bch ?\d{1,2}\b/g, ' ')
  // "The notes" can be the chapter's; "the notes for Pat" isn't.
  const rest = STEP_WORDS.reduce((t, [, re]) => t.replace(re, ' '), only.replace(STUDY, ' ')).replace(/\b(?:and|practice|chapter|studying)\b/g, ' ').trim()
  if (rest || (!steps.length && !STUDY.test(words))) return null
  const at = planNow(ctx.data, ctx.now)
  if (!at) return STUDY.test(words) ? NO_PLAN : null
  const item = itemOf(words, at, steps)
  if (!item) return { say: ['I can’t find that in your study plan.'], choices: [OPEN_IT] }
  const left = leftIn(at.af, item)
  if (at.af.items[item.id]?.done) return { say: [`${item.title} is already done.`] }
  const today = (at.plan.days.get(at.today) ?? []).find((e) => e.type === 'study' && !e.done && e.item.id === item.id)
  // The whole chapter when it was named, else today's share of it.
  const keys = steps.length ? left.filter((s) => steps.includes(s.word)).map((s) => s.key) : /\bch(?:apter)?\b/.test(words) || !today ? left.map((s) => s.key) : today.keys
  if (!item.steps.some((s) => !steps.length || steps.includes(s.word))) return { say: [`${item.title} has no ${steps[0] === 'read' ? 'reading' : steps[0]} to tick off.`] }
  if (!keys.length) return { say: [`That part of ${item.title} is already ticked off.`] }
  return tick(item, keys, ctx)
}

// ---------- Workouts ----------

const FELT = { easy: /\b(?:easy|too easy|light)\b/, hard: /\b(?:hard|too hard|tough|brutal|difficult)\b/, good: /\b(?:good|great|fine|ok|okay|right|well)\b/ }
const feltIn = (t) => Object.keys(FELT).find((k) => FELT[k].test(t)) ?? null

const todaysWorkout = (at) => (at ? ((at.plan.days.get(at.today) ?? []).find((e) => e.type === 'workout') ?? null) : null)

export function doneWorkout(t, { data, now }) {
  const today = todayKey(now)
  const at = planNow(data, now)
  const e = todaysWorkout(at)
  if (e?.done) return { say: ['Today’s workout is already in your plan as done.'] }
  if (e?.session.kind === 'check') return { say: ['Today is a fitness check, so please put in your results on its page.'], choices: [{ label: 'Open the fitness check', view: 'airforce:workout' }] }
  if (!e) {
    const entry = entryFor(data.health?.entries ?? [], today)
    if (entry?.workoutDone) return { say: ['Today’s workout is already in your health log.'] }
    return {
      say: ['Well done.', 'Your workout is in today’s health log.'],
      change: { make: (d) => ({ ...d, health: { ...d.health, entries: saveEntry(d.health.entries, today, { ...entryFor(d.health.entries, today), workoutDone: true }, now) } }), back: 'The workout is off your health log.' },
    }
  }
  const save = (felt) => () => ({
    say: [felt === 'hard' ? 'Noted, and well done for finishing it.' : 'Well done.', felt === 'hard' ? 'A hard one doesn’t count toward moving up a week.' : `${e.session.title} is done.`],
    change: { make: inAirforce((af) => finishWorkout(af, today, { kind: e.session.kind, week: e.session.week, felt })), back: 'Today’s workout is open again.' },
  })
  const felt = feltIn(t)
  if (felt) return save(felt)()
  return { say: ['Well done.', 'How did it feel?'], choices: [['Easy', 'easy'], ['Good', 'good'], ['Too hard', 'hard']].map(([label, k]) => ({ label, run: save(k), hear: (x) => feltIn(x) === k })) }
}

function tellWorkout(data, now) {
  const at = planNow(data, now)
  const today = todayKey(now)
  const e = todaysWorkout(at)
  if (e) {
    const rows = e.session.parts.map((p) => [p.name, p.amount])
    if (e.done) return { say: ['Today’s workout is done.'], panel: { title: e.session.title, rows } }
    return { say: [`${e.session.title.replace(/^Week (\d+): /, 'Week $1, ')}, about ${sayMinutes(e.session.minutes)}.`], panel: { title: e.session.title, rows }, choices: [{ label: 'Open the workout', view: 'airforce:workout' }] }
  }
  if (at) {
    const next = nextEntry(at.plan, today, 'workout')
    return { say: ['Today is a rest day.', ...(next ? [`The next workout is ${sayDay(next.date, today)}: ${next.session.short.toLowerCase().replace(' + ', ' and ')}.`] : [])] }
  }
  const mine = data.health?.workout?.enabled ? plannedWorkout(data.health.workout, today) : null
  if (!mine) return { say: ['No workout is planned today.'], choices: [{ label: 'Open Health', view: 'health' }] }
  if (isRestDay(mine)) return { say: ['Today is a rest day.'] }
  return { say: [`Today’s workout is ${mine.title || mine.run || 'on your list'}.`], panel: { title: mine.title || 'Today’s workout', rows: [...(mine.run ? [[mine.run, '']] : []), ...mine.exercises.map((x) => (typeof x === 'string' ? [x, ''] : [x.name, x.detail ?? x.sets ?? '']))] }, choices: [{ label: 'Open Health', view: 'health' }] }
}

// ---------- Jobs ----------

const jobName = (job) => job.title.replace(/ \([^)]*(?:verify|title per)[^)]*\)/, '')
const OTHER_NAMES = { firefighter: 'fire protection', fireman: 'fire protection', cop: 'security forces', police: 'security forces', 'police officer': 'security forces', medic: 'aerospace medical service', 'drone pilot': 'remotely piloted', hacker: 'cyber warfare operations', weatherman: 'weather', lawyer: 'paralegal', eod: 'explosive ordnance', 'bomb squad': 'explosive ordnance', loadmaster: 'mobility force aviator', recruiter: 'talent acquisition', sere: 'survival evasion resistance' }
/** The jobs some words mean: by code, or by name. */
function jobsNamed(words, jobs = JOBS) {
  const said = plainWords(words).replace(/\b(?:job|career|afsc|field)\b/g, '').trim()
  const t = OTHER_NAMES[said] ?? said
  const code = t.replace(/ /g, '').toUpperCase()
  const exact = jobs.filter((j) => j.code === code || (code.length >= 4 && j.code.startsWith(code) && /\d/.test(code)))
  return exact.length ? exact : matching(t, jobs, (j) => jobName(j).replace(/[/&(),-]/g, ' '))
}
const LINE_WORDS = { M: 'mechanical', A: 'admin(?:istrative|istration)?', G: 'general', E: 'electronics?|electrical' }
const lineIn = (t) => LINES.find((k) => new RegExp(`\\b(?:${LINE_WORDS[k]})\\b`).test(t)) ?? null
const label = (j) => `${jobName(j)} (${j.code})`

function howItStands(job, scores) {
  if (!isOpen(job)) return `It is ${standingText(job, {}).charAt(0).toLowerCase()}${standingText(job, {}).slice(1)}.`
  const s = standing(job, scores)
  if (s.is === 'yes') return 'Your scores meet that.'
  if (s.is === 'near') return `You are ${plural(s.more, 'point')} short on ${LINE_NAMES[s.line]}${s.extra ? ', and it takes another test' : ''}.`
  if (s.is === 'test') return 'Your line scores meet it, but it takes another test.'
  return s.is === 'no' ? 'Your scores aren’t there yet.' : 'I don’t have all of your line scores yet.'
}

const jobPanel = (j) => ({
  title: `${jobName(j)} (${j.code})`,
  rows: [['Needs', needsText(j) || 'no line score'], ['Tech school', plural(j.weeks, 'week')], ['Civilian pay later', `$${j.pay[0]}k to $${j.pay[1]}k`], ['Civilian jobs', j.civilian ?? ''], ['Clearance', j.clearance ?? '']].filter(([, v]) => v),
})
const OPEN_JOBS_PAGE = { label: 'Open the Job matcher', view: 'airforce:jobs' }

function askJob({ about, words }, { data }) {
  const scores = fullJobs(data.airforce?.jobs).scores
  return withOne(jobsNamed(words), {
    label,
    none: { say: [`I can’t find a job called “${words}”.`], choices: [OPEN_JOBS_PAGE] },
    run: (j) => ({
      say: about ? [j.does.replace(/ \([^)]*\)/g, '').replace(/\.?$/, '.'), `Tech school takes ${plural(j.weeks, 'week')}.`, howItStands(j, scores)] : [`${jobName(j)} needs ${needsText(j) || 'no line score'}.`, howItStands(j, scores)],
      panel: jobPanel(j),
      choices: [OPEN_JOBS_PAGE],
    }),
  })
}

function openJobs({ data }) {
  const mine = fullJobs(data.airforce?.jobs)
  if (!LINES.some((k) => mine.scores[k] != null)) return { say: ['I don’t have your line scores yet.', 'Tell me one, such as “my Electronics score is 60”.'], choices: [OPEN_JOBS_PAGE] }
  const stands = OPEN_JOBS.map((j) => [j, standing(j, mine.scores).is])
  const met = stands.filter(([, is]) => is === 'yes').map(([j]) => j)
  const near = stands.filter(([, is]) => is === 'near').length
  const best = rankJobs(met, mine).slice(0, 10)
  return {
    say: [`Your scores meet the minimums for ${met.length} of ${OPEN_JOBS.length} jobs.`, ...(best.length ? [`The best matches are ${listed(best.slice(0, 3).map((x) => jobName(x.job)))}.`] : []), ...(near ? [`${plural(near, 'more')} ${near === 1 ? 'is' : 'are'} one score away.`.replace('mores', 'more')] : [])],
    panel: best.length ? { title: 'Best matches', rows: best.map((x) => [jobName(x.job), x.job.code]) } : null,
    choices: [OPEN_JOBS_PAGE],
  }
}

export const FORCE = [
  {
    id: 'job-scores',
    group: 'Air Force',
    examples: ['My Electronics score is 60'],
    changes: true,
    hear: (t) => {
      const line = lineIn(t)
      const n = t.match(/\b(?:is|was|of|got|to|a|an|score)(?: an?)? (\d{1,2})\b/)?.[1]
      if (!line || !n || !/^(?:my |i (?:got|scored|have) |set my |log |the )/.test(t) || /\b(?:chapter|out of|questions?)\b/.test(t)) return null
      return new RegExp(`^(?:my |i (?:got|scored|have) |set my |log |the )[a-z0-9 ]{0,24}(?:${LINE_WORDS[line]})[a-z0-9 ]{0,24}$`).test(t) ? { line, value: Number(n) } : null
    },
    run: ({ line, value }, { data }) => {
      const mine = fullJobs(data.airforce?.jobs)
      const scores = { ...mine.scores, [line]: value }
      const met = OPEN_JOBS.filter((j) => standing(j, scores).is === 'yes').length
      return {
        say: [`${LINE_NAMES[line]} is now ${value}.`, `Your scores meet ${plural(met, 'job')} of ${OPEN_JOBS.length}.`],
        change: { make: inAirforce((af) => changeJobs(af, (j) => ({ scores: { ...j.scores, [line]: value } }))), back: mine.scores[line] == null ? `${LINE_NAMES[line]} is empty again.` : `${LINE_NAMES[line]} is ${mine.scores[line]} again.` },
      }
    },
  },
  {
    id: 'score',
    group: 'Air Force',
    examples: ['I got 12 out of 15 on chapter 5'],
    changes: true,
    hear: (t) => {
      const m = t.match(/\b(\d{1,3}) (?:right |correct )?(?:out )?of (?:the )?(\d{1,3})\b(.*)$/) ?? t.match(/\b(\d{1,3}) (?:right|correct)\b()(.*)$/)
      return m && /^(?:i (?:got|scored|had)|log|my score|score|chapter|ch) /.test(t) ? { right: Number(m[1]), of: m[2] ? Number(m[2]) : null, words: t.replace(m[0], m[3] ?? '') } : null
    },
    run: ({ right, of, words }, ctx) => {
      const at = planNow(ctx.data, ctx.now)
      if (!at) return NO_PLAN
      const item = itemOf(words, at)
      if (!item) return { say: ['Which chapter was that?'], reply: (t, next) => (/\d/.test(t) ? FORCE.find((c) => c.id === 'score').run({ right, of, words: /ch/.test(t) ? t : `chapter ${t}` }, next) : null) }
      if (item.parts) return { say: ['A practice test has a score for each part, so please put those in on its page.'], choices: [OPEN_IT] }
      if (!item.questions) return { say: [`${item.title} has no questions to score.`] }
      return saveScore(item, right, of, ctx)
    },
  },
  {
    id: 'workout-done',
    group: 'Air Force',
    examples: ['I did my workout'],
    changes: true,
    hear: (t) => (/^(?:i )?(?:just )?(?:did|finished|completed|log|logged|done with|worked out|mark)\b.*(?:\bworkout\b|\btraining\b|^i (?:just )?worked out\b)[a-z' ]*$/.test(t) || /^(?:i )?(?:just )?worked out( today)?$/.test(t) ? { t } : null),
    run: ({ t }, ctx) => doneWorkout(t, ctx),
  },
  {
    id: 'workout-open',
    group: 'Air Force',
    examples: ['Open today’s workout'],
    changes: false,
    hear: (t) => (/^(?:open|start|show(?: me)?|begin) (?:my |the |today's |this )*(?:workout|training)( today)?$/.test(t) ? { go: true } : /^(?:what's|whats|what is) (?:my |the |today's |for )*(?:workout|training)( today)?$|^(?:do i have a )?workout today$|^(?:am i|do i) (?:working out|work out) today$/.test(t) ? { go: false } : null),
    run: ({ go }, { data, now }) => {
      const e = todaysWorkout(planNow(data, now))
      if (go && e && !e.done) return { say: [`Opening ${e.session.kind === 'check' ? 'the fitness check' : e.session.title.replace(/^Week (\d+): /, 'week $1, ')}.`], go: 'airforce:workout' }
      return tellWorkout(data, now)
    },
  },
  {
    id: 'study',
    group: 'Air Force',
    examples: ['What am I studying today?', 'What’s next to study?'],
    changes: false,
    hear: (t) =>
      /^what (?:am i|should i be|do i) (?:studying|study)\b.*$|^what (?:should|do|can) i study\b.*$|^(?:what's|what is) (?:my |today's |the |next |on )*(?:study|studying|asvab|air force|to study)\b.*$|^(?:study|asvab|air force) (?:plan )?(?:today|next)$|^(?:what's|what is) (?:next|left) (?:to study|in my study plan|for (?:the )?(?:asvab|air force))$/.test(t) ? { next: /\bnext|tomorrow\b/.test(t) } : null,
    run: ({ next }, { data, now }) => {
      const at = planNow(data, now)
      if (!at) return NO_PLAN
      const { af, plan, today } = at
      const { left, line } = homeToday(af, plan, today)
      const cards = dueCards(af, today).length
      const ahead = plan.entries.filter((e) => !e.done && e.date > today).sort((a, b) => a.date.localeCompare(b.date))
      if (next && ahead.length) {
        const then = ahead.filter((e) => e.date === ahead[0].date)
        return { say: [...(left.length ? [`First, today’s: ${listed(left.map(nameOf))}.`] : []), `${left.length ? 'Then' : 'Next'}, ${sayDay(ahead[0].date, today)}: ${listed(then.map(nameOf))}.`], panel: { title: 'Coming up', rows: [...left, ...ahead].slice(0, 8).map((e) => [homeName(e), e.date === today ? 'today' : sayDay(e.date, today).replace(/^on /, '')]) }, choices: [OPEN_IT] }
      }
      if (!left.length) return { say: [`${studyWords(line)}.`.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\w{3}) (\d+)\b/g, (_, d) => ({ Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' })[d])], choices: [OPEN_IT] }
      const study = left.filter((e) => e.type === 'study')
      const minutes = left.reduce((n, e) => n + minutesOf(e), 0)
      const rows = left.flatMap((e) => (e.type === 'study' ? e.item.steps.filter((s) => e.keys.includes(s.key)).map((s) => [`${e.item.short}: ${s.name}`, `${s.minutes} min`]) : [[titleOf(e), `${e.session.minutes} min`]]))
      return {
        say: [`Today is ${listed(left.map(nameOf))}, about ${sayMinutes(minutes)}.`, ...(study[0] ? [`Start with ${study[0].item.steps.find((s) => s.key === study[0].keys[0]).text.replace(/\.$/, '').replace(/^Pages? /, 'page ').replace(/^page (\d+)–(\d+)/, 'pages $1 to $2').replace(/^Your/, 'your').replace(/^Questions/, 'questions').replace(/\. .*$/, '')}.`] : []), ...(cards ? [`${plural(cards, 'flashcard')} ${cards === 1 ? 'is' : 'are'} due too.`] : [])],
        panel: { title: 'Today’s orders', rows },
        choices: [OPEN_IT],
      }
    },
  },
  {
    id: 'force-dates',
    group: 'Air Force',
    examples: ['When is my ASVAB?'],
    changes: false,
    hear: (t) => {
      const m = t.match(/^(?:when (?:is|do i|will i)|when's|how (?:long|many days)(?: is it)?(?: until| till| to)?|how long before) (?:is )?(?:the |my |i |take )*(asvab|test day|ship(?: out| date)?|leave for basic(?: training)?|basic(?: training)?|(?:be )?(?:done|finished|finish) (?:with )?(?:studying|my study plan)|study plan (?:done|end|over))\b/)
      return m ? { what: /asvab|test/.test(m[1]) ? 'test' : /stud/.test(m[1]) ? 'finish' : 'ship' } : null
    },
    run: ({ what }, { data, now }) => {
      const at = planNow(data, now)
      if (!at) return NO_PLAN
      const date = what === 'finish' ? at.plan.finish : at.af[what]
      const name = { test: 'Your ASVAB', ship: 'Basic Training', finish: 'The end of your study plan' }[what]
      if (!date) return { say: [what === 'finish' ? 'Your study plan is all done.' : `${name} has no date in your plan yet.`], choices: [OPEN_IT] }
      const days = daysBetween(at.today, date)
      return { say: [days < 0 ? `${name} was ${sayDay(date, at.today)}.` : `${name} is ${sayDay(date, at.today)}${days > 1 ? `, in ${days} days` : ''}.`, ...(what === 'test' && at.plan.finish ? [`Your study plan ends ${sayDay(at.plan.finish, at.today)}.`] : [])] }
    },
  },
  {
    id: 'weakest',
    group: 'Air Force',
    examples: ['What’s my weakest subject?'],
    changes: false,
    hear: (t) => (/^(?:what's|what is|what are|which is|which are) my (?:weakest|worst|weak) (?:asvab )?(?:subjects?|areas?|spots?)$|^what (?:do i need|should i) (?:to )?(?:work|focus) on$|^how (?:is|are) my (?:asvab )?(?:scores?|studying|study plan)(?: going)?$|^how am i doing (?:on|with|in) (?:the |my )?(?:asvab|studying|studies)$/.test(t) ? {} : null),
    run: (_, { data, now }) => {
      const at = planNow(data, now)
      if (!at) return NO_PLAN
      const list = weakest(at.af)
      if (!list.length) return { say: ['There are no scores to go by yet.', 'Give me one after a chapter’s practice problems.'] }
      return { say: [`${list[0].name} is the lowest, at ${list[0].pct} percent${list[0].pct >= PASS ? ', which is still a pass' : ''}.`, ...(list[1] ? [`Then ${listed(list.slice(1).map((s) => `${s.name} at ${s.pct}`))}.`] : [])], panel: { title: 'Work on these', rows: list.map((s) => [s.name, `${s.pct}%`]) }, choices: [OPEN_IT] }
    },
  },
  {
    id: 'job-open',
    group: 'Air Force',
    examples: ['What jobs can I get?'],
    changes: false,
    hear: (t) => (/^(?:what|which|how many) (?:air force )?jobs (?:can i (?:get|have|do)|do i qualify for|am i qualified for|do my scores (?:open|meet|get me)|are open(?: to me)?|fit me|match(?: me)?|would i (?:like|get))(?: now| best)?$|^what (?:do my scores open|can i qualify for|do i qualify for)$|^(?:what's|what is|what are) my best (?:job )?match(?:es)?$/.test(t) ? {} : null),
    run: (_, ctx) => openJobs(ctx),
  },
  {
    id: 'job-aim',
    group: 'Air Force',
    examples: ['What scores should I aim for?'],
    changes: false,
    hear: (t) => (/^what (?:line |asvab )?scores? (?:should i (?:aim|go) for|do i need(?: for (?:my|the) (?:top choices|top jobs|jobs i want|jobs i marked))?)$|^what (?:are|do) my top (?:choices|jobs)(?: need)?$|^(?:which|what) score should i (?:raise|work on|improve)$/.test(t) ? {} : null),
    run: (_, { data }) => {
      const mine = fullJobs(data.airforce?.jobs)
      const marked = OPEN_JOBS.filter((j) => mine.marks[j.code])
      const tops = marked.filter((j) => mine.marks[j.code] === 2)
      const jobs = tops.length ? tops : marked
      const goal = goalFor(jobs)
      const step = LINES.map((k) => ({ k, ...nextStep(k, mine.scores) })).filter((s) => s.jobs).sort((a, b) => b.jobs.length / b.more - a.jobs.length / a.more)[0]
      const more = step ? [`${plural(step.more, 'more point')} on ${LINE_NAMES[step.k]} would open ${plural(step.jobs.length, 'more job')}.`] : []
      if (!goal) return { say: ['Mark the jobs you want first, and I can tell you what they need.', ...more], choices: [OPEN_JOBS_PAGE] }
      return { say: [`Aim for ${goalText(goal)}.`, `That meets ${jobs.length === 1 ? jobName(jobs[0]) : `all ${jobs.length} ${tops.length ? 'of your top choices' : 'jobs you marked'}`}.`, ...more], panel: { title: tops.length ? 'Your top choices' : 'Jobs you marked', rows: jobs.map((j) => [jobName(j), needsText(j)]) }, choices: [OPEN_JOBS_PAGE] }
    },
  },
  {
    id: 'job',
    group: 'Air Force',
    examples: ['What do I need for Cybersecurity?', 'Tell me about Air Traffic Control'],
    changes: false,
    hear: (t) => {
      const needs = t.match(/^(?:what (?:scores? )?(?:do i need|does it take|do you need|is needed)(?: to (?:be|get|become|do))?(?: for)?|what does|can i (?:be|get|do|become)|do i qualify for|what scores? (?:for|does)) (?:an? |the )?(.+?)(?: need| take)?$/)?.[1]
      const about = needs ? null : t.match(/^(?:tell me about|what does|describe) (?:an? |the )?(.+?)(?: do| like)?$/)?.[1]
      const words = needs ?? about
      return words && jobsNamed(words).length && jobsNamed(words).length <= 12 ? { words, about: Boolean(about) } : null
    },
    run: askJob,
  },
]
