// The health log by voice (Step 270; any day, effort and notes since Step 280): sleep, runs, strength, weight, energy,
// effort, a workout and a note, several of them in one go. "I ran 3 miles yesterday, effort 8, my knee was sore".
// It's read piece by piece. One piece it can't place, and it leaves all of it alone, so nothing is lost quietly.

import { addDays, daysBetween, fromDateKey, todayKey } from '../dates'
import { MAX_NOTES, entryFor, formatRunTime, normalizeHealth, parseRunTime, saveEntry, sleepHours } from '../health'
import { doneWorkout } from './force'
import { listed, plural, sayMinutes, sayTime } from './next'
import { lengthOf, minutesOf, numberOf, pastDay } from './when'
import { asTitle, plainWords } from './words'

const OPEN_IT = { label: 'Open Health', view: 'health' }
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const healthOf = (data) => data.health ?? normalizeHealth(null)

// ---------- One piece of what was said ----------

const COUNT = '(\\d{1,4}|[a-z]+)'
const SCORE = '(?:an? )?(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)(?: (?:out of|of) (?:10|ten))?'
/** More words after it are fine ("without stopping"), but not another number, and not a day still to come. */
const TAIL = "(?: (?!and\\b|but\\b|then\\b|tomorrow\\b|next\\b|every\\b)[a-z']+)*"
const inRange = (n, from, to) => (n >= from && n <= to ? n : null)
const score = (name) => [new RegExp(`^(?:log |set |record )?(?:with |at )?(?:my |an? )?${name}(?: level)?(?: is| was| at| of| to)? ?${SCORE}$`), new RegExp(`^(?:with |at )?${SCORE} (?:for |on )?${name}$`)]
const EFFORT = score('effort')
const ENERGY = score('energy')

const NIGHT = '(\\d{1,2})(?:[: ](\\d\\d))?(?: ?([ap])m)?'
const clockOf = (h, m, half) => (h > 23 || m > 59 || (half && (h > 12 || !h)) ? null : `${String(h > 12 ? h : (h % 12) + (half?.toLowerCase() === 'p' ? 12 : 0)).padStart(2, '0')}:${String(m).padStart(2, '0')}`)
const nightTime = (h, m, half) => clockOf(Number(h), Number(m ?? 0), half ?? (Number(h) === 12 || Number(h) < 5 ? 'a' : 'p'))
const morningTime = (h, m, half) => clockOf(Number(h), Number(m ?? 0), half ?? 'a')
const SLEPT = new RegExp(`^(?:i )?(?:slept|was asleep|log (?:my )?sleep|went to (?:bed|sleep)|sleep|got to bed)(?: from| at)? ${NIGHT}(?: (?:to|until|till|and (?:i )?(?:woke(?: up)?|got up|was up)(?: at)?),?| ?-) ?${NIGHT}$`, 'i')
const WOKE = new RegExp(`^(?:i )?(?:woke(?: up)?|got up|was up)(?: at)? ${NIGHT}$`, 'i')

/** The time a run took: "19:40", "27 minutes", "19 minutes and 40 seconds". In seconds. */
export function runTime(text) {
  const m = text.match(/^(\d{1,3}) ?min(?:ute)?s?(?:,? (?:and )?(\d{1,2}) ?sec(?:ond)?s?)?$/i)
  if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0)
  const minutes = lengthOf(text)
  return minutes ? minutes * 60 : parseRunTime(text)
}

/** One piece: the fields it's about, or null. `minutes` is a length of sleep, `wake` alone when they got up. */
function readPiece(said) {
  const t = plainWords(said)
  let m = said.match(/^(?:i (?:weigh|weighed)(?: in at)?|(?:log |set |record )?my weight(?: is| was| at| as| to)?|(?:log|record) (?:a )?weight(?: of)?|weight(?: of)?) (\d{2,3}(?:\.\d)?)(?: ?(?:pounds|lbs?))?$/i)
  if (m) return inRange(Number(m[1]), 50, 700) && { weight: Number(m[1]) }
  for (const [key, forms] of [['effort', EFFORT], ['energy', ENERGY]]) {
    m = forms.map((f) => t.match(f)).find(Boolean)
    if (m) return inRange(numberOf(m[1]), 1, 10) && { [key]: numberOf(m[1]) }
  }
  m = said.match(/^(?:i |log |record )?(?:just )?(?:ran|jogged|a run of|run|a) ?(\d+(?:\.\d+)?|[a-z]+) ?(?:-| )?(?:miles?|mi)\b(?: run)?(?: (?:in|at) (.+))?$/i)
  if (m && /ran|jog|run/i.test(said)) {
    const runMiles = inRange(numberOf(m[1]), 0.01, 200)
    const runSeconds = m[2] ? runTime(m[2]) : null
    return runMiles && (!m[2] || runSeconds) ? { runMiles, ...(runSeconds ? { runSeconds } : {}) } : null
  }
  for (const [key, name] of [['pushups', 'push ?ups?'], ['situps', 'sit ?ups?']]) {
    m = t.match(new RegExp(`^(?:i |log |record )?(?:just )?(?:did |got |managed )?${COUNT} ${name}${TAIL}$`))
    const n = m && numberOf(m[1])
    if (n != null && n <= 1000) return { [key]: n }
  }
  m = t.match(/^(?:i |log |record )?(?:just )?(?:held |did )?(?:an? )?(?:plank (?:for |of )?)?(\d{1,3}|[a-z]+) (second|minute)s?(?: (?:and )?(\d{1,2}) seconds?)? ?(?:plank)?$/)
  if (m && /plank/.test(t) && numberOf(m[1])) return { plankSeconds: numberOf(m[1]) * (m[2] === 'minute' ? 60 : 1) + Number(m[3] ?? 0) }
  m = said.match(SLEPT)
  if (m) {
    const [bedtime, wake] = [nightTime(m[1], m[2], m[3]), morningTime(m[4], m[5], m[6])]
    return bedtime && wake ? { bedtime, wake } : null
  }
  m = said.match(WOKE)
  if (m) return morningTime(m[1], m[2], m[3]) && { wake: morningTime(m[1], m[2], m[3]) }
  m = said.match(/^(?:i )?(?:slept|got)(?: for)?(?: about| around)? (.+?)(?: of sleep)?$/i)
  const minutes = m && /slept|sleep/i.test(said) ? lengthOf(m[1]) : null
  if (minutes >= 60 && minutes <= 1080) return { minutes }
  if (/^(?:i )?(?:just )?(?:did|finished|completed|log|logged) (?:(?:my|the|a) )?(?:[a-z]+ )?workout$|^(?:i )?(?:just )?worked out$/.test(t)) return { workoutDone: true }
  return null
}

// ---------- All of it ----------

const BETWEEN = /(\s*[,;]\s+(?:(?:and|but|with|then) )*|\.\s+|\s+(?:and then|and|but|with|then)\s+|\s+(?=at (?:an? )?(?:effort|energy)\b))/i
/** How the body felt is a note; an order or a question isn't. */
const FELT = /\b(?:sore|hurts?|hurting|ach(?:e|es|ed|ing|y)|pain(?:ful)?|tired|stiff|tight|felt|feels?|feeling|sick|ill|headache|cramps?|cramped|injur\w+|pulled|twisted|swollen|rested|exhausted|strong|weak|hard|easy|tough|slow|fast|dizzy|restless|nightmares?|kept waking|knees?|ankles?|shins?|back|shoulders?|legs?)\b/i
const ORDER = /^(?:please |can |could |would |will |what|when|where|how|why|who|which|is |are |was that|was it|do |does |did |should |add |remind|move|open|show|tell|find|search|put |set |schedule|buy |call |make |delete|undo|start |cancel|mark )/i
const NOTE = /^(?:(?:and |also )?(?:add )?(?:a )?note(?: that| saying)?[: ,]+)(.+)$/i

const HEADER = /^(?:please )?(?:add|put|write|note|log|save|enter)(?: (?:this|that|it|(?:a |this )?note))?(?: down)? (?:to|in|into|on|for) (.*?)\bhealth (?:log|notes?|page)\b[\s:,]*(.*)$/i
const TRAILER = /^(?:please )?(?:add|put|write|note|log|save|enter) (.+?) (?:to|in|into|on) (.*?)\bhealth (?:log|notes?|page)$/i
const HEALTH_NOTE = /^(?:(?:add |write |make )?(?:a )?health note)\b[\s:,]*(.*)$/i
const OWNER = /^(?:(?:my|the)\s*)*$/i

/**
 * What was said about the body: { day, fields, minutes, note }, or null when it's about something else.
 * day is the day of the log. A night belongs to the day they woke up, as on the Health page.
 */
export function readBody(said, now) {
  const today = todayKey(now)
  let words = said
  let day = null
  let night = false
  let clash = false
  const dayIn = (text) => {
    const found = pastDay(text, today)
    if (!found) return text
    if (day && (day !== found.day || night !== found.night)) clash = true
    ;({ day, night } = found)
    return found.rest
  }

  // Said to go in the health log: whatever it is, it belongs there.
  let forLog = false
  const head = words.match(HEADER)
  const tail = head ? null : words.match(TRAILER) ?? pastDay(words, today)?.rest.match(TRAILER)
  const own = head ?? tail
  if (own) {
    if (!OWNER.test(dayIn(own[head ? 1 : 2]))) return null
    if (tail && !words.match(TRAILER)) dayIn(words)
    forLog = true
    words = own[head ? 2 : 1]
  } else if (HEALTH_NOTE.test(words)) {
    forLog = true
    words = words.match(HEALTH_NOTE)[1]
  }
  if (forLog) {
    const lead = words.match(/^(?:for|on) (?:yesterday|today|last night|[a-z]+day|[a-z]+ \d{1,2}(?:st|nd|rd|th)?|the \d{1,2}(?:st|nd|rd|th)?)\b[\s:,]*/i)
    if (lead && !dayIn(lead[0].replace(/[\s:,]+$/, ''))) words = words.slice(lead[0].length)
    words = words.replace(/^(?:that|saying)\s+/i, '')
    if (!words) return null
  }

  const parts = words.split(BETWEEN)
  const fields = {}
  const notes = []
  let minutes = null
  let measured = 0
  for (let i = 0; i < parts.length; ) {
    // The longest run of pieces that is one thing: "went to bed at 11 and woke up at 7".
    let next = null
    for (let to = Math.min(parts.length, i + 5); to > i && !next; to -= 2) {
      const text = parts.slice(i, to).join('').trim()
      const found = pastDay(text, today)
      const got = readPiece(found ? found.rest.trim() : text) ?? (found && !found.rest.trim() ? {} : null)
      if (got) next = { to, got, text, found }
    }
    if (next) {
      if (next.found) dayIn(next.text)
      const { minutes: long, ...rest } = next.got
      if (long) minutes = long
      if (Object.keys(rest).some((k) => k in fields)) return null // two runs in one go, or two days
      Object.assign(fields, rest)
      measured += Object.keys(next.got).length
      i = next.to + 1
      continue
    }
    const text = parts[i].trim()
    const note = text.match(NOTE)
    if (note || (!ORDER.test(text) && (FELT.test(text) || forLog || notes.length))) {
      // What follows a note goes on with it: "my knee was sore and swollen".
      const last = notes.at(-1)
      if (last?.next === i && !note) last.text += `${parts[i - 1]}${text}`
      else notes.push({ text: note ? note[1] : text })
      notes.at(-1).next = i + 2
      i += 2
      continue
    }
    return null
  }
  if (clash || (!measured && !forLog)) return null
  if (fields.wake && !fields.bedtime && !minutes) return null
  if (fields.wake && minutes) {
    fields.bedtime = before(fields.wake, minutes)
    minutes = null
  }
  // Today's workout by itself has its own answer, which also ticks it off in the Air Force plan.
  if (fields.workoutDone && measured === 1 && !notes.length && (!day || day === today)) return null
  const slept = Boolean(fields.bedtime || minutes)
  const on = !day ? today : slept && night ? addDays(day, 1) : day
  if (on > today) return null
  return { day: on, fields, minutes, note: notes.map((n) => asTitle(n.text)).join('. ') }
}

const before = (wake, minutes) => {
  const bed = (minutesOf(wake) - minutes + 1440) % 1440
  return `${String(Math.floor(bed / 60)).padStart(2, '0')}:${String(bed % 60).padStart(2, '0')}`
}

// ---------- Saving it ----------

const weekday = (day) => fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long' })
/** "today’s health log", "Monday’s health log", "the health log for March 1". */
export function logOf(day, today) {
  const ago = daysBetween(day, today)
  if (ago === 0) return 'today’s health log'
  if (ago === 1) return 'yesterday’s health log'
  if (ago < 7) return `${weekday(day)}’s health log`
  return `the health log for ${fromDateKey(day).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })}`
}

/** What some fields come to, in words: ["3 miles in 27:00", "effort 8"]. */
function inWords(f) {
  const night = f.bedtime && f.wake ? `${sayMinutes(Math.round(sleepHours(f) * 60))} of sleep` : f.bedtime ? `in bed at ${sayTime(f.bedtime)}` : f.wake ? `up at ${sayTime(f.wake)}` : null
  const plank = f.plankSeconds
  return [
    night,
    f.weight && `${f.weight} pounds`,
    f.runMiles ? `${plural(f.runMiles, 'mile')}${f.runSeconds ? ` in ${formatRunTime(f.runSeconds)}` : ''}` : f.runSeconds && `a run of ${formatRunTime(f.runSeconds)}`,
    f.pushups != null && plural(f.pushups, 'push-up'),
    f.situps != null && plural(f.situps, 'sit-up'),
    plank && `a ${plank % 60 ? `${plank}-second` : `${plank / 60}-minute`} plank`,
    f.workoutDone && 'your workout',
    f.energy && `energy ${f.energy}`,
    f.effort && `effort ${f.effort}`,
  ].filter(Boolean)
}

/**
 * Puts it in a day's health log and leaves the rest of that day as it was. A note is added to the ones there.
 * Gives { words, where, replaced: [field], make, back }, or { problem }.
 */
export function logBody(data, { day, fields, note = '' }, now) {
  const today = todayKey(now)
  const was = entryFor(healthOf(data).entries, day)
  const notesOf = (e) => (e?.notes?.trim() ? `${e.notes.trimEnd()}\n${note}` : note)
  if (note && notesOf(was).length > MAX_NOTES) return { problem: 'There is no room for that in the notes of that day.' }
  const where = logOf(day, today)
  return {
    words: [...inWords(fields), ...(note ? [`the note “${note}”`] : [])],
    where,
    replaced: Object.keys(fields).filter((k) => was?.[k] != null && was[k] !== false && was[k] !== fields[k]),
    make: (d) => {
      const health = healthOf(d)
      const entry = entryFor(health.entries, day)
      return { ...d, health: { ...health, entries: saveEntry(health.entries, day, { ...entry, ...fields, ...(note ? { notes: notesOf(entry) } : {}) }, now) } }
    },
    back: `${cap(where)} is as it was.`,
  }
}

/** Was there a workout in the Air Force plan that day, not ticked off? */
const waiting = (af, day) => Boolean(af?.start && day >= af.start && !af.workouts?.[day] && af.workoutDays?.includes(String(fromDateKey(day).getDay())))

/** JARVIS's answer to it. */
function save({ day, fields, note }, { data, now }) {
  const isToday = day === todayKey(now)
  // Today's workout can be the Air Force plan's. Then it's ticked off there, which asks how it felt.
  const workout = fields.workoutDone && isToday ? doneWorkout('', { data, now }) : null
  const inPlan = workout && data.airforce?.start && !workout.change
  const rest = inPlan ? Object.fromEntries(Object.entries(fields).filter(([k]) => k !== 'workoutDone')) : fields
  if (inPlan && !Object.keys(rest).length && !note) return workout
  const log = logBody(data, { day, fields: rest, note }, now)
  if (log.problem) return { say: [log.problem, 'I have left it as it was.'], choices: [OPEN_IT] }
  return {
    say: [
      'Noted.',
      `${cap(listed(log.words))} ${log.words.length === 1 ? 'is' : 'are'} in ${log.where}.`,
      ...(rest.wake && !isToday ? [`That is the night you woke up from ${daysBetween(day, todayKey(now)) === 1 ? 'yesterday' : `on ${weekday(day)}`}.`] : []),
      ...(log.replaced.length ? ['That takes the place of what was there.'] : []),
      ...(inPlan ? [workout.choices?.some((c) => c.run) ? 'How did the workout feel?' : workout.say.at(-1)] : []),
      ...(rest.workoutDone && waiting(data.airforce, day) ? ['In your Air Force plan I can only finish today’s.'] : []),
    ],
    change: { make: log.make, back: log.back },
    ...(inPlan && workout.choices ? { choices: workout.choices } : {}),
  }
}

const AT = new RegExp(`^(?:i woke up |i got up |at |around |about )*${NIGHT}$`, 'i')

export const BODY = [
  {
    id: 'sleep',
    group: 'Life',
    examples: ['I slept from 11 to 6:30'],
    changes: true,
    hear: (_, { said, now }) => {
      const got = readBody(said, now)
      return got && (got.minutes || got.fields.bedtime) ? got : null
    },
    run: (got, ctx) => {
      if (!got.minutes) return save(got, ctx)
      return {
        say: ['What time did you wake up?'],
        reply: (_, next) => {
          const m = next.said.match(AT)
          const wake = m && morningTime(m[1], m[2], m[3])
          return wake ? save({ ...got, fields: { ...got.fields, bedtime: before(wake, got.minutes), wake } }, next) : null
        },
      }
    },
  },
  {
    id: 'health-log',
    group: 'Life',
    examples: ['I ran 2 miles in 19:40', 'I ran 3 miles yesterday, effort 8, my knee was sore', 'I did 40 push-ups', 'My energy is 7', 'Add to my health log: slept badly'],
    changes: true,
    hear: (_, { said, now }) => readBody(said, now),
    run: save,
  },
]
