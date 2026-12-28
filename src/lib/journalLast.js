// Step 246: what the Heirloom's last pages are drawn from: the Air Force's gauges, road and scores, the year in
// words and tags, the string of moments, the suitcase and the settings' pockets. Only sums and shapes, no drawing.

import { scoresOf } from './study'
import { studyTrail } from './journalLife'

/* ---------- Air Force ---------- */

/** A gauge's needle: 0% points down left (−125°), 100% down right. */
export const needle = (pct) => -125 + Math.max(0, Math.min(100, pct || 0)) * 2.5

const ACROSS = 4
/**
 * The study road: the chapters and practice tests as stops that wind up the page, four to a row, the first at the
 * bottom: [{ …stop, id, title, x, y }], x and y in percent, and how many rows there are.
 */
export function studyRoad(chapters, exams, items, saved) {
  const byId = new Map(items.map((i) => [i.id, i]))
  const stops = studyTrail(chapters, exams, items, saved)
  const rows = Math.ceil(stops.length / ACROSS)
  const lean = [0, 0.16, 0.05, 0.2]
  return {
    rows,
    stops: stops.map((s, i) => {
      const row = Math.floor(i / ACROSS)
      const col = i % ACROSS
      const at = row % 2 ? ACROSS - 1 - col : col
      const item = s.test ? byId.get(s.key) : items.find((x) => x.chapter === Number(s.name))
      const chapter = !s.test && chapters.find((c) => String(c.n) === s.name)
      return {
        ...s,
        id: item?.id ?? null,
        title: s.test ? item?.title ?? s.name : chapter?.title ?? s.name,
        x: 12.5 + at * 25,
        y: ((rows - row - 0.62 - lean[at]) / rows) * 100,
      }
    }),
  }
}

/** Your practice AFQT scores, oldest first (at most the last `n`), as points on a chart from 0 to 100 percent of each side. */
export function scoreChart(study, n = 7) {
  const scores = scoresOf(study, 'afqt').slice(0, n).reverse()
  const values = [...scores.map((s) => s.value), ...(study.afqt ? [study.afqt] : [])]
  if (!scores.length) return null
  const low = Math.max(0, Math.min(...values) - 8)
  const high = Math.min(100, Math.max(...values) + 6)
  const y = (v) => ((high - v) / (high - low)) * 100
  return {
    goal: study.afqt ? { value: study.afqt, y: y(study.afqt) } : null,
    points: scores.map((s, i) => ({ id: s.id, date: s.date, value: s.value, x: scores.length === 1 ? 50 : 6 + (i / (scores.length - 1)) * 88, y: y(s.value) })),
  }
}

/* ---------- The Year ---------- */

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const pair = (n) => (n < 20 ? ONES[n] : [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join('-'))

/** 7 → "seven", 0 → "none"; from thirteen on it stays in figures. */
export const inWords = (n) => (n === 0 ? 'none' : n > 0 && n < 13 ? pair(n) : String(n))

/** 2026 → "Twenty twenty-six"; a year that doesn't read that way stays in figures. */
export function yearWords(year) {
  const n = Number(year)
  if (!Number.isInteger(n) || n < 1910 || n > 2099 || n % 100 < 10) return String(year)
  const words = `${pair(Math.floor(n / 100))} ${pair(n % 100)}`
  return words[0].toUpperCase() + words.slice(1)
}

/* ---------- The string of moments ---------- */

/** The timeline's moments, newest first, `per` to a string: years share a string, and `first` marks where one begins. */
export function strings(years, per = 3) {
  const all = years.flatMap((y) => y.events.map((e, i) => ({ ...e, first: i === 0 })))
  return Array.from({ length: Math.ceil(all.length / per) }, (_, i) => all.slice(i * per, i * per + per))
}

const YEAR_MONTH = /^([A-Z][a-z]+) (\d{4}) (?=\S)/
/** A moment's name on a card that has its date already: "March 2022 Miami" in March 2022 is "Miami". */
export function nameOn(title, date) {
  const [start, month, year] = title.match(YEAR_MONTH) ?? []
  return start && year === date.slice(0, 4) && MONTH_NAMES.indexOf(month) === Number(date.slice(5, 7)) - 1 ? title.slice(start.length) : title
}

/* ---------- Travels ---------- */

const VIEWS = [
  ['beach', /\b(beach|island|coast|florida|hawaii|bahamas|caribbean|miami|cancun|key west|ocean|sea|surf|cruise|savannah|charleston|san diego)\b/i],
  ['desert', /\b(utah|arizona|zion|moab|canyon|desert|nevada|vegas|sedona|bryce|new mexico|texas|arches)\b/i],
  ['lake', /\b(lake|cabin|camp|camping|river|fishing|kentucky|minnesota|michigan|creek|springs)\b/i],
  ['music', /\b(nashville|music|concert|festival|memphis|new orleans|austin)\b/i],
  ['mountain', /\b(mountains?|colorado|denver|ski|smok(y|ies)|gatlinburg|tennessee|montana|wyoming|yellowstone|alps|hike|hiking|yosemite|national park|asheville|alaska|vermont|switzerland)\b/i],
]
/** Which little drawing goes with a trip, by the words in its name and place: a city when nothing else fits. */
export const viewOf = (...words) => VIEWS.find(([, re]) => re.test(words.join(' ')))?.[0] ?? 'city'

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2026-07" or "2026-07-06" → "July 2026"; "" when there's no date. */
export const monthOf = (when) => (when ? `${MONTH_NAMES[Number(when.slice(5, 7)) - 1]} ${when.slice(0, 4)}` : '')

const SHAPES = ['oval', 'box', 'peak', 'ring']
/**
 * The passport's stamps: every state and country you've been to, the last visited first and those without a date after
 * them: [{ kind, name, when, line, shape, ink }]. `line` is where you stopped there. Long names only go on wide stamps.
 */
export function passport(places, stops) {
  const list = [...places.countries.filter((c) => c.name.toLowerCase() !== 'united states').map((c) => ({ kind: 'country', name: c.name, line: c.territory ? 'Territory' : c.continent })), ...places.states.map((name) => ({ kind: 'state', name, line: '' }))]
  const been = (p) =>
    stops
      .filter((s) => (s[p.kind] ?? '').toLowerCase() === p.name.toLowerCase())
      .sort((a, b) => b.start.localeCompare(a.start))
  return list
    .map((p) => {
      const last = been(p)[0]
      return { ...p, date: last?.start ?? '', when: monthOf(last?.start), line: last?.city || last?.destination || p.line }
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((p, i) => ({ ...p, shape: p.name.length > 8 ? SHAPES[i % 2] : SHAPES[i % 4], ink: i % 6 }))
}

/** A list cut in two so both pages weigh about the same; `weight` says how tall one is, `first` what the left page holds already. */
export function twoPages(list, weight = () => 1, first = 0) {
  const total = first + list.reduce((n, x) => n + weight(x), 0)
  let used = first
  let at = 0
  while (at < list.length && used + weight(list[at]) / 2 <= total / 2) used += weight(list[at++])
  return [list.slice(0, at), list.slice(at)]
}

/** A trip's days as words: 1 → "Day one", 25 → "Day twenty-five". */
export const dayWords = (n) => `Day ${n > 0 && n < 100 ? pair(n) : n}`

/** The seams of a flight's route: "CMH → SLC" → ["CMH", "SLC"]; null when it doesn't read as two places. */
export function fromTo(route) {
  const parts = route.split(/\s*(?:→|->|–|—|>)\s*|\s+to\s+|\s+-\s+/i).map((x) => x.trim()).filter(Boolean)
  return parts.length === 2 ? parts : null
}

/* ---------- The important dates ---------- */

/** The twelve months from this one, each day with the dates that are on it: [{ key, label, name, from, days: [{ key, items }] }]. `from`: the column its 1st is in. */
export function yearAhead(dates, today) {
  const [year, month] = today.split('-').map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const y = year + Math.floor((month - 1 + i) / 12)
    const m = (month - 1 + i) % 12
    const key = `${y}-${String(m + 1).padStart(2, '0')}`
    return {
      key,
      name: `${MONTH_NAMES[m]} ${y}`,
      label: MONTH_NAMES[m].slice(0, 3) + (i && !m ? ` ${y}` : ''),
      from: new Date(y, m, 1).getDay() + 1,
      days: Array.from({ length: new Date(y, m + 1, 0).getDate() }, (__, d) => {
        const day = `${key}-${String(d + 1).padStart(2, '0')}`
        return { key: day, items: dates.filter((x) => x.date && x.date <= day && day <= (x.endDate || x.date)) }
      }),
    }
  })
}
