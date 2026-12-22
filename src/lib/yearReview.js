// Step 134 (D1, design YR1): Year in review — one look back at a year across the whole app.
// Everything is worked out from what the app already holds; the only thing saved is your own
// reflection for each year: data.yearReviews = { "2026": { highlights, lessons, goals, updatedAt } }.
import { addDays, isValidDateKey, toDateKey } from './dates'
import { targetOn } from './habits'
import { sleepHours } from './health'
import { dayProgress, isScheduled } from './routines'
import { resultScore } from './exams'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const money = (n) => Math.round(n * 100) / 100
const low = (s) => (typeof s === 'string' ? s.trim().toLowerCase() : '')
const inYear = (key, year) => typeof key === 'string' && key.slice(0, 4) === String(year)
const monthIndex = (key) => Number(key.slice(5, 7)) - 1
const blank12 = () => Array.from({ length: 12 }, () => 0)
const PASS = 70
const REFLECT_MAX = 4000

/** Spending counts expenses and bills (money back takes off); transfers and income don't. */
const isSpend = (t) => t.type !== 'transfer' && t.type !== 'income' && (t.amount < 0 || t.back)

function moneyYear(data, year, today) {
  const budget = data.budget ?? {}
  const tx = (budget.transactions ?? []).filter((t) => inYear(t.date, year) && t.date <= today)
  const income = blank12()
  const spent = blank12()
  const hasTx = blank12()
  const cats = new Map()
  for (const t of tx) {
    const m = monthIndex(t.date)
    hasTx[m] = 1
    if (t.type === 'income') income[m] += t.amount
    else if (isSpend(t)) {
      spent[m] -= t.amount
      const name = t.category || 'No category'
      cats.set(name, (cats.get(name) ?? 0) - t.amount)
    }
  }
  const months = MONTHS.map((name, i) => ({ name, income: money(income[i]), spent: money(spent[i]), kept: money(income[i] - spent[i]), has: hasTx[i] === 1 }))
  const used = months.filter((m) => m.has)
  const top = [...cats.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const best = used.length ? used.reduce((a, b) => (b.kept > a.kept ? b : a)) : null

  // Net worth and debt: first and last balance check-in in that year.
  const hist = (budget.netWorth?.history ?? []).filter((h) => typeof h.month === 'string' && h.month.endsWith(String(year)))
  hist.sort((a, b) => MONTHS.indexOf(a.month.slice(0, 3)) - MONTHS.indexOf(b.month.slice(0, 3)))
  const first = hist[0]
  const last = hist[hist.length - 1]
  const netWorthChange = hist.length >= 2 ? money(last.netWorth - first.netWorth) : null
  const debtPaid = hist.length >= 2 && Number.isFinite(first.liabilities) && Number.isFinite(last.liabilities) ? money(Math.max(0, Math.abs(first.liabilities) - Math.abs(last.liabilities))) : null

  const totalIn = money(income.reduce((a, b) => a + b, 0))
  const totalOut = money(spent.reduce((a, b) => a + b, 0))
  return {
    has: used.length > 0,
    income: totalIn,
    spent: totalOut,
    kept: money(totalIn - totalOut),
    months,
    best: best ? { name: best.name, kept: best.kept } : null,
    topCategory: top.length ? { name: top[0][0], amount: money(top[0][1]) } : null,
    categories: top.slice(0, 5).map(([name, amount]) => ({ name, amount: money(amount) })),
    netWorthChange,
    debtPaid,
  }
}

/** Longest run of days in the year a day-habit hit its target: { name, days }. */
function longestHabitRun(habits, year, today) {
  let bestRun = null
  for (const h of habits) {
    if (h.period !== 'day') continue
    let run = 0
    let top = 0
    let key = `${year}-01-01`
    const end = String(year) === today.slice(0, 4) ? today : `${year}-12-31`
    while (key <= end) {
      if ((h.log?.[key] ?? 0) >= targetOn(h, key)) top = Math.max(top, ++run)
      else run = 0
      key = addDays(key, 1)
    }
    if (top > 0 && (!bestRun || top > bestRun.days)) bestRun = { name: h.name, days: top }
  }
  return bestRun
}

function plannerYear(data, year, today) {
  const months = blank12()
  let done = 0
  for (const t of data.tasks ?? []) {
    if (!t.completed || !t.completedAt) continue
    const key = toDateKey(new Date(t.completedAt))
    if (!inYear(key, year) || key > today) continue
    done++
    months[monthIndex(key)]++
  }
  const habits = data.habits ?? []
  const daysLogged = habits
    .map((h) => ({ name: h.name, days: Object.keys(h.log ?? {}).filter((k) => inYear(k, year) && k <= today).length }))
    .filter((h) => h.days > 0)
    .sort((a, b) => b.days - a.days)

  let kept = 0
  let scheduled = 0
  const end = String(year) === today.slice(0, 4) ? today : `${year}-12-31`
  for (const r of data.routines ?? []) {
    const created = r.createdAt ? toDateKey(new Date(r.createdAt)) : `${year}-01-01`
    let key = created > `${year}-01-01` ? created : `${year}-01-01`
    while (key <= end) {
      if (isScheduled(r, key)) {
        const complete = dayProgress(r, key).complete
        if (key !== today || complete) {
          scheduled++
          if (complete) kept++
        }
      }
      key = addDays(key, 1)
    }
  }
  const busiest = done ? months.indexOf(Math.max(...months)) : -1
  return {
    has: done > 0 || daysLogged.length > 0 || kept > 0,
    tasksDone: done,
    months,
    busiestMonth: busiest >= 0 ? MONTHS[busiest] : null,
    longestStreak: longestHabitRun(habits, year, today),
    mostKeptHabit: daysLogged[0] ?? null,
    routinesKept: scheduled ? Math.round((kept / scheduled) * 100) : null,
  }
}

const isUS = (s) => !s.country || low(s.country) === 'united states'

function travelYear(data, year, today) {
  const travel = data.travel ?? {}
  const stops = travel.stops ?? []
  const here = stops.filter((s) => inYear(s.start, year))
  const before = stops.filter((s) => s.start && s.start.slice(0, 4) < String(year))
  const tripNames = new Map()
  for (const s of here) tripNames.set(low(s.trip), s.trip)
  for (const t of travel.trips ?? []) {
    if (!inYear(t.startDate, year) || t.startDate > today || t.status === 'cancelled' || t.status === 'idea') continue
    if (![...tripNames.keys()].includes(low(t.name))) tripNames.set(low(t.name), t.name)
  }
  const oldStates = new Set(before.filter(isUS).map((s) => low(s.state)).filter(Boolean))
  const oldCountries = new Set(before.filter((s) => !isUS(s)).map((s) => low(s.country)))
  const newStates = new Set(here.filter(isUS).map((s) => s.state).filter((s) => s && !oldStates.has(low(s))))
  const newCountries = new Set(here.filter((s) => !isUS(s)).map((s) => s.country).filter((c) => !oldCountries.has(low(c))))
  const rated = here.filter((s) => s.rating !== null && s.rating !== undefined).sort((a, b) => b.rating - a.rating)
  const goals = (travel.bucket ?? []).filter((b) => b.status === 'done' && inYear(b.doneOn, year))
  const experiences = (travel.experiences ?? []).filter((e) => inYear(e.date, year))
  return {
    has: tripNames.size > 0 || goals.length > 0 || experiences.length > 0,
    trips: tripNames.size,
    tripNames: [...tripNames.values()],
    newStates: newStates.size,
    newCountries: newCountries.size,
    goalsDone: goals.length,
    goalNames: goals.map((g) => g.title),
    experiences: experiences.length,
    topStop: rated[0] ? { name: rated[0].city || rated[0].destination || rated[0].state || rated[0].country, rating: rated[0].rating } : null,
  }
}

function growthYear(data, year, today) {
  const books = (data.books?.items ?? []).filter((b) => b.status === 'finished' && inYear(b.finishedOn, year) && b.finishedOn <= today)
  const fav = [...books].filter((b) => b.rating).sort((a, b) => b.rating - a.rating || (b.finishedOn ?? '').localeCompare(a.finishedOn ?? ''))[0]
  const l = data.learning ?? {}
  const sessions = (l.sessions ?? []).filter((s) => inYear(s.date, year) && s.date <= today)
  const minutes = sessions.reduce((n, s) => n + s.minutes, 0)
  const bySubject = new Map()
  for (const s of sessions) bySubject.set(s.subjectId, (bySubject.get(s.subjectId) ?? 0) + s.minutes)
  const topSub = [...bySubject.entries()].sort((a, b) => b[1] - a[1])[0]
  const subject = topSub ? (l.subjects ?? []).find((s) => s.id === topSub[0]) : null
  const reviews = (l.cards ?? []).reduce((n, c) => n + (c.history ?? []).filter((h) => inYear(h.date, year) && h.date <= today).length, 0)
  const passed = (l.results ?? []).filter((r) => inYear(r.date, year) && resultScore(r) >= PASS).length
  const entries = (data.health?.entries ?? []).filter((e) => inYear(e.date, year) && e.date <= today)
  const sleeps = entries.map(sleepHours).filter((h) => h !== null)
  const workouts = entries.filter((e) => e.workoutDone || e.runMiles || e.pushups || e.situps || e.plankSeconds).length
  return {
    has: books.length > 0 || minutes > 0 || reviews > 0 || entries.length > 0,
    booksFinished: books.length,
    favouriteBook: fav ? { title: fav.title, rating: fav.rating } : null,
    studyHours: Math.round((minutes / 60) * 10) / 10,
    topSubject: subject ? { name: subject.name, hours: Math.round((topSub[1] / 60) * 10) / 10 } : null,
    cardsReviewed: reviews,
    examsPassed: passed,
    avgSleep: sleeps.length ? Math.round((sleeps.reduce((a, b) => a + b, 0) / sleeps.length) * 10) / 10 : null,
    workouts,
  }
}

/** All the figures for one year. */
export function reviewYear(data, year, today) {
  const m = moneyYear(data, year, today)
  const p = plannerYear(data, year, today)
  const t = travelYear(data, year, today)
  const g = growthYear(data, year, today)
  return { year: Number(year), money: m, planner: p, travel: t, growth: g, has: m.has || p.has || t.has || g.has }
}

/** Years the app has anything for, newest first (always includes the current year). */
export function reviewYears(data, today) {
  const ys = new Set([today.slice(0, 4)])
  const add = (k) => {
    if (typeof k === 'string' && /^\d{4}/.test(k) && k.slice(0, 10) <= today) ys.add(k.slice(0, 4))
  }
  for (const t of data.budget?.transactions ?? []) add(t.date)
  for (const t of data.tasks ?? []) if (t.completed && t.completedAt) add(toDateKey(new Date(t.completedAt)))
  for (const b of data.books?.items ?? []) add(b.finishedOn)
  for (const s of data.learning?.sessions ?? []) add(s.date)
  for (const s of data.travel?.stops ?? []) add(s.start)
  for (const e of data.health?.entries ?? []) add(e.date)
  return [...ys].sort().reverse().map(Number)
}

/**
 * The review for a year plus last year's figures to compare with:
 * { year, now, last (null when last year has nothing), six: [{ key, label, value, change }] }.
 */
export function yearReview(data, year, today) {
  const now = reviewYear(data, year, today)
  const prev = reviewYear(data, year - 1, today)
  const last = prev.has ? prev : null
  const diff = (a, b, area) => (last && last[area].has && a !== null && b !== null ? Math.round((a - b) * 100) / 100 : null)
  const six = [
    { key: 'kept', label: 'kept after spending', kind: 'money', value: now.money.has ? now.money.kept : null, change: diff(now.money.kept, last?.money.kept ?? null, 'money') },
    { key: 'worth', label: 'net worth growth', kind: 'money', value: now.money.netWorthChange, change: diff(now.money.netWorthChange, last?.money.netWorthChange ?? null, 'money') },
    { key: 'tasks', label: 'tasks done', kind: 'count', value: now.planner.tasksDone, change: diff(now.planner.tasksDone, last?.planner.tasksDone ?? null, 'planner') },
    { key: 'trips', label: 'trips · new states', kind: 'pair', value: now.travel.trips, extra: now.travel.newStates, change: diff(now.travel.trips, last?.travel.trips ?? null, 'travel') },
    { key: 'books', label: 'books finished', kind: 'count', value: now.growth.booksFinished, change: diff(now.growth.booksFinished, last?.growth.booksFinished ?? null, 'growth') },
    { key: 'study', label: 'hours studied', kind: 'count', value: now.growth.studyHours, change: diff(now.growth.studyHours, last?.growth.studyHours ?? null, 'growth') },
  ]
  return { year: Number(year), now, last, six }
}

/**
 * The Home line shows from Dec 15 to Jan 15: in December for this year, in January for last year.
 * Returns the year to show, or null outside those dates.
 */
export function reviewReadyYear(today) {
  if (!isValidDateKey(today)) return null
  const md = today.slice(5)
  const y = Number(today.slice(0, 4))
  if (md >= '12-15') return y
  if (md <= '01-15') return y - 1
  return null
}

// ---------- Your reflection (saved) ----------

const text = (v) => (typeof v === 'string' ? v.slice(0, REFLECT_MAX) : '')

// Item 17: a finished year's figures are frozen (kept as they were) so later changes to old
// transactions can't change them: { at, review } next to the reflection.
const cleanFrozen = (f) =>
  f && typeof f === 'object' && typeof f.at === 'string' && f.review && typeof f.review === 'object' && f.review.now && Array.isArray(f.review.six) ? { at: f.at, review: f.review } : null

export function normalizeYearReviews(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [y, r] of Object.entries(raw)) {
    if (!/^\d{4}$/.test(y) || !r || typeof r !== 'object') continue
    const clean = { highlights: text(r.highlights), lessons: text(r.lessons), goals: text(r.goals), updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : null }
    const frozen = cleanFrozen(r.frozen)
    if (frozen) clean.frozen = frozen
    if (clean.highlights || clean.lessons || clean.goals || frozen) out[y] = clean
  }
  return out
}

/** True when a year's reflection has any words in it. */
export const hasReflection = (r) => Boolean(r && (r.highlights || r.lessons || r.goals))

/** A finished year (after Jan 15 of the next year) that has no frozen copy yet. */
export function yearsToFreeze(reviews, years, today) {
  const ty = Number(today.slice(0, 4))
  return years.filter((y) => y < ty && today >= `${y + 1}-01-15` && !reviews?.[String(y)]?.frozen)
}

/** Keep a copy of a year's figures as they are now. */
export function freezeYear(reviews, year, review, now = new Date()) {
  const y = String(year)
  const cur = reviews?.[y] ?? { highlights: '', lessons: '', goals: '', updatedAt: null }
  return normalizeYearReviews({ ...reviews, [y]: { ...cur, frozen: { at: now.toISOString(), review: JSON.parse(JSON.stringify(review)) } } })
}

export const REFLECTION_FIELDS = [
  { id: 'highlights', label: 'Highlights', hint: 'What went well this year?' },
  { id: 'lessons', label: 'Lessons', hint: 'What did you learn?' },
  { id: 'goals', label: 'Goals for next year', hint: 'What do you want next year to hold?' },
]

/** Save one box of a year's reflection. Empty years are dropped. */
export function setReflection(reviews, year, field, value, now = new Date()) {
  if (!REFLECTION_FIELDS.some((f) => f.id === field)) return reviews
  const y = String(year)
  const cur = reviews[y] ?? { highlights: '', lessons: '', goals: '' }
  return normalizeYearReviews({ ...reviews, [y]: { ...cur, [field]: value, updatedAt: now.toISOString() } })
}

/** Save all three boxes at once (the reflection window's Save). */
export function saveReflection(reviews, year, values, now = new Date()) {
  const y = String(year)
  const cur = reviews?.[y] ?? {}
  const next = { ...cur, updatedAt: now.toISOString() }
  for (const f of REFLECTION_FIELDS) next[f.id] = typeof values?.[f.id] === 'string' ? values[f.id] : (cur[f.id] ?? '')
  return normalizeYearReviews({ ...reviews, [y]: next })
}
