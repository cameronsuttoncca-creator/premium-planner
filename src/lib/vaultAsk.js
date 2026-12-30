// Questions about money in everyday words (Step 262, D290): "What did I spend on travel in 2026?"
// Fixed rules, not AI: the same words always get the same answer, nothing leaves the device and it works with no signal.
// Every answer says how the question was read, and comes with the rows behind it.

import { formatMoney } from './money'
import { addMonths, monthsBetween, plain, total } from './moneyVault'

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const pad = (n) => String(n).padStart(2, '0')
const cents = (n) => Math.round(n * 100) / 100
const lastDay = (m) => `${m}-${new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()}`
export const money = (n, whole = false) => formatMoney(n, { whole }).replace('-', '−')
export const monthName = (m, short = false) => `${cap(MONTHS[m.slice(5, 7) - 1]).slice(0, short ? 3 : undefined)} ${m.slice(0, 4)}`
export const dayName = (d) => `${cap(MONTHS[d.slice(5, 7) - 1])} ${Number(d.slice(8))}, ${d.slice(0, 4)}`

// Words for categories; the longest are tried first. `having`: the row itself has to say so too, when any does.
const WORDS = [
  { say: ['eating out', 'eat out', 'restaurants', 'restaurant', 'fast food', 'takeout', 'take out', 'dining out', 'dining', 'food delivery'], categories: ['Eating out'] },
  { say: ['lunch', 'lunches'], categories: ['Eating out'], having: ['lunch'] },
  { say: ['dinner', 'dinners'], categories: ['Eating out'], having: ['dinner'] },
  { say: ['groceries', 'grocery', 'household', 'supermarket'], categories: ['Groceries and household'] },
  { say: ['gas', 'fuel', 'gasoline'], categories: ['Gas'] },
  { say: ['parking', 'tolls', 'toll'], categories: ['Parking and tolls'] },
  { say: ['car repairs', 'car repair', 'car maintenance', 'car upkeep'], categories: ['Car upkeep'] },
  { say: ['oil change', 'oil changes'], categories: ['Car upkeep'], having: ['oil'] },
  { say: ['registration'], categories: ['Car upkeep'], having: ['registration', 'renewal'] },
  { say: ['car payment', 'car payments', 'car loan', 'auto loan', 'car note'], categories: ['Car loan'] },
  { say: ['student loan', 'student loans'], categories: ['Student loan'] },
  { say: ['car insurance', 'auto insurance', 'insurance'], categories: ['Car insurance', 'Insurance'] },
  { say: ['rent and utilities', 'utilities'], categories: ['Rent and utilities'] },
  { say: ['rent'], categories: ['Rent and utilities'], having: ['rent'] },
  { say: ['electricity', 'electric', 'power bill'], categories: ['Rent and utilities'], having: ['electric', 'energy', 'power'] },
  { say: ['water'], categories: ['Rent and utilities'], having: ['water'] },
  { say: ['internet', 'wifi'], categories: ['Rent and utilities'], having: ['internet', 'wifi'] },
  { say: ['storage'], categories: ['Storage and moving'], having: ['storage'] },
  { say: ['moving'], categories: ['Storage and moving'], having: ['moving', 'u-haul', 'truck'] },
  { say: ['furniture', 'apartment things', 'setting up home'], categories: ['Setting up home'] },
  { say: ['online shopping', 'shopping', 'clothes'], categories: ['Shopping'] },
  { say: ['fun', 'entertainment'], categories: ['Movies and fun'] },
  { say: ['movies', 'movie'], categories: ['Movies and fun'], having: ['movie', 'cinema', 'theater', 'theatre'] },
  { say: ['concerts', 'concert'], categories: ['Movies and fun'], having: ['concert', 'ticketmaster'], wide: true },
  { say: ['cruise', 'cruises'], categories: ['Travel'], having: ['cruise'], wide: true },
  { say: ['flights', 'flight'], categories: ['Travel'], having: ['flight', 'airline', 'airlines'], wide: true },
  { say: ['subscriptions', 'subscription', 'streaming'], categories: ['Subscriptions'] },
  { say: ['health', 'medical', 'doctor'], categories: ['Health'] },
  { say: ['dentist', 'dental'], categories: ['Health'], having: ['dental', 'dentist'] },
  { say: ['haircuts', 'haircut', 'barber'], categories: ['Haircuts'] },
  { say: ['travel', 'trips', 'trip', 'vacation', 'vacations'], categories: ['Travel'] },
  { say: ['gifts', 'gift', 'presents'], categories: ['Gifts'] },
  { say: ['rides', 'rideshare', 'taxis'], categories: ['Rides'] },
  { say: ['licenses', 'documents', 'exam fees'], categories: ['Licenses and documents'] },
  { say: ['passport'], categories: ['Licenses and documents'], having: ['passport'] },
  { say: ['my car', 'car', 'the car'], categories: ['Car loan', 'Car insurance', 'Gas', 'Parking and tolls', 'Car upkeep'] },
  { say: ['food'], categories: ['Eating out', 'Groceries and household'] },
  { say: ['debt', 'debts', 'loans'], categories: ['Car loan', 'Student loan', 'Debt Payments'] },
  { say: ['housing'], categories: ['Rent and utilities', 'Storage and moving'] },
]
/** The Vault's categories an everyday word means ("eat out", "my car"), or null. The longest word wins. */
export function topicOf(asked) {
  const q = ` ${plain(asked)} `
  const found = WORDS.flatMap((t) => t.say.filter((w) => q.includes(` ${w} `)).map((w) => [w.length, t.categories])).sort((a, b) => b[0] - a[0])[0]
  return found ? found[1] : null
}

const INCOME_WORDS = [
  { say: ['tax refund', 'tax refunds'], categories: ['Tax refund'] },
  { say: ['paychecks', 'paycheck', 'salary', 'wages'], categories: ['Paychecks'] },
  { say: ['interest'], categories: ['Interest'] },
  { say: ['birthday money'], categories: ['Gifts received'] },
]
const COMMON = new Set(
  'a about across again ago all altogether amount an and any anything are as at average back be been before best biggest between bill bills both bought bring brought buy by came can card cash category categories change changed charge charges cheap cheapest combined come compare compared cost costs day days deposit deposits did different do does dollars down during each earn earned end ended ending ever every everything expense expenses expensive far first five for from gave get give go goes going gone got had has have highest how i if in income into is it its just keep kept largest last least left leftover list low lowest made make many me money month monthly months more most much my net normally not now of often on one only or order ordered orders other others out over overall owe paid past pay paying payment payments per place places purchase purchases put quarter recent recently row rows same save saved saving savings second show since single small smallest so some something spend spending spent start started store stores still ten than that the them then there these they this those three through ticket tickets time times to today together top total transaction transactions trend trends twelve two typical typically under until up us use used using usually versus very visit visited visits vs was we week weeks went were what whats when where which while who why with worst year yearly years you'.split(' '),
)
const NUMBER = { two: 2, three: 3, four: 4, five: 5, six: 6, nine: 9, ten: 10, twelve: 12 }
const MONTH_WORD = `(${MONTHS.map((m) => `${m}|${m.slice(0, 3)}${m === 'september' ? '|sept' : ''}`).join('|')})`

/** Which time the question is about, and what is left of it. */
function readPeriod(q, v) {
  const thisMonth = v.today.slice(0, 7)
  const year = Number(v.today.slice(0, 4))
  const span = (a, b, name, more) => ({ from: `${a}-01`, to: lastDay(b), name, ...more })
  const number = (s) => MONTHS.findIndex((m) => m.startsWith(s.slice(0, 3))) + 1
  const key = (y, m) => `${y}-${pad(m)}`
  const latest = (m) => (key(year, m) <= thisMonth ? year : year - 1)
  const tries = [
    [new RegExp(`\\b(?:from|between)\\s+${MONTH_WORD}\\s*(20\\d\\d)?\\s+(?:to|and|through|until)\\s+${MONTH_WORD}\\s*(20\\d\\d)?\\b`), (m) => {
      const [a, b] = [number(m[1]), number(m[3])]
      const yb = Number(m[4] ?? m[2] ?? latest(b))
      const ya = Number(m[2] ?? (a > b ? yb - 1 : yb))
      return key(ya, a) <= key(yb, b) ? span(key(ya, a), key(yb, b), `${monthName(key(ya, a))} to ${monthName(key(yb, b))}`) : null
    }],
    [new RegExp(`\\bsince\\s+(?:${MONTH_WORD}\\s*)?(20\\d\\d)?\\b`), (m) => {
      if (!m[1] && !m[2]) return null
      const a = m[1] ? key(m[2] ?? latest(number(m[1])), number(m[1])) : `${m[2]}-01`
      return span(a, thisMonth, `${monthName(a)} until now`)
    }],
    [new RegExp(`\\b${MONTH_WORD}\\s+(?:of\\s+)?(20\\d\\d)\\b`), (m) => span(key(m[2], number(m[1])), key(m[2], number(m[1])), monthName(key(m[2], number(m[1]))))],
    [/\bq([1-4])\s*(?:of\s*)?(20\d\d)?\b/, (m) => {
      const [a, b] = [key(m[2] ?? year, m[1] * 3 - 2), key(m[2] ?? year, m[1] * 3)]
      return span(a, b, `${monthName(a)} to ${monthName(b)}`)
    }],
    [/\b(?:last|past) (\d{1,2}|two|three|four|five|six|nine|ten|twelve) months\b/, (m) => {
      const a = addMonths(thisMonth, 1 - Number(NUMBER[m[1]] ?? m[1]))
      return span(a, thisMonth, `${monthName(a)} to ${monthName(thisMonth)}`)
    }],
    [/\blast month\b/, () => span(addMonths(thisMonth, -1), addMonths(thisMonth, -1), monthName(addMonths(thisMonth, -1)))],
    [/\bthis month\b/, () => span(thisMonth, thisMonth, monthName(thisMonth))],
    [/\b(?:(?:in )?each of )?(?:the |my )?(?:last|past) (three|3|two|2|few) years\b/, (m) => {
      const a = /two|2/.test(m[1]) ? year - 1 : year - 2
      return span(`${a}-01`, `${year}-12`, `${a} to ${year}`)
    }],
    [/\b(20\d\d)\s*(to|and|vs|versus|through|-|or|with|,)\s*(20\d\d)\b/, (m) => {
      const [a, b] = [m[1], m[3]].sort()
      return span(`${a}-01`, `${b}-12`, `${a} ${b - a === 1 ? 'and' : 'to'} ${b}`)
    }],
    [/\blast year\b/, () => span(`${year - 1}-01`, `${year - 1}-12`, String(year - 1))],
    [/\bthis year\b/, () => span(`${year}-01`, `${year}-12`, String(year))],
    [/\b(20\d\d)\b/, (m) => span(`${m[1]}-01`, `${m[1]}-12`, m[1])],
    [new RegExp(`\\b(?:in|during|for|last|this)\\s+${MONTH_WORD}\\b`), (m) => span(key(latest(number(m[1])), number(m[1])), key(latest(number(m[1])), number(m[1])), monthName(key(latest(number(m[1])), number(m[1]))))],
  ]
  for (const [re, make] of tries) {
    const m = re.exec(q)
    const p = m && make(m)
    if (p) return [p, q.replace(m[0], ' ')]
  }
  return [{ from: `${v.first}-01`, to: v.today, name: 'all your records' }, q]
}

function readQuestion(asked, v) {
  const s = { measure: 'spent', stat: 'sum', by: null, top: null, min: null, max: null, topics: [], names: [], cards: [], bills: false, rewards: false, extra: [] }
  let q = ` ${plain(asked)} `
  const has = (re) => re.test(q)
  const take = (re) => {
    const m = re.exec(q)
    if (m) q = q.replace(m[0], ' ')
    return m
  }
  const eat = (w) => take(new RegExp(`(?<=\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[\\s,.]|$)`))
  const amount = (m) => Number(m[1].replace(/,/g, ''))
  const over = take(/\b(?:over|above|more than|at least) \$? ?((?!20\d\d\b)\d[\d,]*(?:\.\d+)?)(?! *(?:times|months|years))/)
  const under = take(/\b(?:under|below|less than) \$? ?((?!20\d\d\b)\d[\d,]*(?:\.\d+)?)(?! *(?:times|months|years))/)
  if (over) s.min = amount(over)
  if (under) s.max = amount(under)
  const top = take(/\btop (\d+|three|five|ten)\b/)
  if (top) {
    s.top = Math.min(40, Number(NUMBER[top[1]] ?? top[1]))
    q += ' top '
  }
  ;[s.period, q] = readPeriod(q, v)

  // What to add up.
  if (has(/\b(?:pay|pays|paid|given|gave|give) (?:me )?back\b|\bcash ?back\b|\brewards?\b/)) s.measure = 'back'
  else if (has(/\b(save|saved|saving|savings|net|left ?over|kept?|surplus|more than i (?:made|earned))\b/) && !has(/\binterest\b/)) s.measure = 'net'
  else if (has(/\b(earn|earned|income|made|make|salary|wages|paychecks?|tax refunds?|bring home|brought in|bring in|came in|birthday money|interest|pay me|paid me|paid by)\b/)) s.measure = 'income'
  // "My best month" is the one that left the most, not the one that cost the most.
  else if (has(/\b(?:best|worst) (?:\w+ )?(?:month|year)s?\b/) && !has(/\b(?:spen[dt]|spending)\b/)) s.measure = 'net'
  if (s.measure === 'back') s.rewards = Boolean(take(/\bcash ?back\b|\b(?:card )?rewards?\b/))

  // How to show it.
  if (has(/\b(how many times|how often|number of|count)\b/)) s.stat = 'count'
  else if (has(/\b(per month|a month|monthly|average|typical month|normally|usually)\b/)) s.stat = 'average'
  if (has(/\b(when did i last|last time|most recent|latest)\b/)) s.stat = 'last'
  else if (has(/\b(when did i first|first time|first)\b/)) s.stat = 'first'
  const most = has(/\b(most|top|biggest|largest|highest)\b/)
  if (has(/\b(categories|category|money go|what do i spend|what did i spend (?:the )?most|what on)\b/)) s.by = 'category'
  else if (has(/\b(where|stores|places|who|which (?:store|place|restaurant)s?)\b/)) s.by = 'name'
  else if (has(/\b(?:which|what) months?\b|\b(?:highest|best|worst|lowest|cheapest|biggest|most expensive)(?: \w+){0,2} months?\b/)) {
    s.by = 'month'
    s.stat = has(/\b(lowest|cheapest|least)\b/) || (s.measure !== 'spent' && has(/\bworst\b/)) ? 'lowest' : 'highest'
  } else if (has(/\b(which|what|best|worst) year\b/)) {
    s.by = 'year'
    s.stat = has(/\b(lowest|cheapest|least)\b/) || (s.measure !== 'spent' && has(/\bworst\b/)) ? 'lowest' : 'highest'
  } else if ((most && s.measure !== 'net') || has(/\bmost expensive\b/)) s.stat = 'biggest'
  else if (has(/\b(by month|each month|every month|month by month|over time|trend)\b/)) s.by = 'month'

  // What it was for: a card, a name, then a category.
  const income = s.measure === 'income'
  const longest = (all) => all.flatMap((x) => x.say.map((w) => [w, x])).filter(([w]) => w.length > 1).sort((a, b) => b[0].length - a[0].length)
  for (const [w, c] of longest(v.cards)) if (eat(w) && !s.cards.includes(c.name)) s.cards.push(c.name)
  const topics = [...v.words, ...(income ? INCOME_WORDS : WORDS), ...v.categories.map((c) => ({ say: [plain(c)], categories: [c] }))]
  // The Vault's own words come before the general ones, and a name that is also a category's word is the category.
  const general = new Set(income ? [] : topics.flatMap((t) => t.say))
  if (income) for (const [w, t] of longest(INCOME_WORDS)) if (eat(w)) s.topics.push({ ...t, word: w })
  for (const [w, n] of longest(v.names.filter((n) => s.measure === 'net' || n.income === income))) if ((s.measure === 'back' || !general.has(w)) && eat(w) && !s.names.includes(n.name)) s.names.push(n.name)
  if (!income && s.measure !== 'back') {
    for (const [w, t] of longest(topics)) if (eat(w)) s.topics.push({ ...t, word: w })
    if (/\bbills\b/.test(q) && !s.topics.length && !s.names.length) s.bills = true
  }
  s.extra = [...new Set(q.split(/[\s,.]+/).filter((w) => w.length > 2 && !COMMON.has(w) && !MONTHS.includes(w) && !/^[\d$-]+$/.test(w)))]
  return s
}

const quoted = (ws, last) => ws.map((w) => `“${w}”`).join(ws.length > 2 ? ', ' : ` ${last} `)

/** The closest names to a word nothing matched. */
function near(word, v) {
  const pairs = (s) => new Set([...s].slice(1).map((c, i) => s[i] + c))
  const a = pairs(word)
  return [...new Set([...v.names.map((n) => n.name), ...v.categories])]
    .map((name) => {
      const b = pairs(plain(name))
      return [name, (2 * [...a].filter((x) => b.has(x)).length) / (a.size + b.size || 1)]
    })
    .filter(([, n]) => n > 0.45)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 4)
    .map(([name]) => name)
}

/**
 * The answer to a question: { ok, read, big, line, notes, bars, kind, rows }, or { ok: false, missing, near } when
 * nothing in the records fits. `bars`: [{ key, label, value, extra, mark }]; `kind`: 'months', 'count' or 'money'.
 */
export function askVault(asked, v) {
  if (!/[a-z0-9]{2}/i.test(asked)) return { ok: false, missing: [], near: [] }
  const s = readQuestion(asked, v)
  const { period } = s
  const notes = []
  const isIn = (r) => r.type === 'in'
  const said = (r) => r.said
  const rewardish = (r) => /reward|cash ?back/i.test(r.name + r.notes)
  let pool = v.rows.filter((r) => (s.measure === 'net' ? true : s.measure === 'back' ? r.amount > 0 && /^Paid back/.test(r.category) && rewardish(r) === s.rewards : isIn(r) === (s.measure === 'income')))

  // The rows a word stands for.
  const having = (t, r) => t.having.some((w) => ` ${said(r)}`.includes(` ${w}`))
  const forTopic = (t) => {
    const own = pool.filter((r) => t.categories.includes(r.category))
    if (!t.having?.length) return own
    const close = (t.wide ? pool : own).filter((r) => having(t, r))
    return close.length ? close : t.wide ? [] : own
  }
  const chosen = s.topics.length || s.names.length ? new Set([...s.topics.flatMap(forTopic), ...pool.filter((r) => s.names.includes(r.name))]) : null

  let looked = [] // words found on the rows themselves
  let byWords = false
  if (s.extra.length) {
    const hit = s.extra.filter((w) => pool.some((r) => said(r).includes(w)))
    const missing = s.extra.filter((w) => !hit.includes(w))
    if (!hit.length && !chosen && !s.cards.length) return { ok: false, missing, near: near(missing[0], v) }
    if (hit.length) {
      const fits = (r, ws) => ws.every((w) => said(r).includes(w))
      const both = pool.filter((r) => (!chosen || chosen.has(r)) && fits(r, hit))
      // "chairs for Sam": the chairs were bought in a store, and Sam is in the note.
      const named = [...hit, ...s.names.map((n) => plain(n).split(' ')[0])]
      const loose = s.names.length && !s.topics.length ? pool.filter((r) => fits(r, named)) : []
      if (both.length) [pool, looked] = [both, hit]
      else if (loose.length) [pool, looked, byWords] = [loose, named, true]
      else notes.push(`I left out ${quoted(hit, 'and')}, because nothing matches it together with the rest.`)
    }
    if (missing.length) notes.push(`I didn’t use ${quoted(missing, 'or')}, because nothing in your records matches.`)
  }
  if (chosen && !byWords) pool = pool.filter((r) => chosen.has(r))
  if (s.cards.length) pool = pool.filter((r) => s.cards.includes(r.account))
  if (s.bills) pool = pool.filter((r) => r.type === 'bill')
  if (s.min !== null) pool = pool.filter((r) => Math.abs(r.amount) > s.min)
  if (s.max !== null) pool = pool.filter((r) => Math.abs(r.amount) < s.max)
  // "Purchases under $20" are purchases: a small refund isn't one.
  if (s.measure === 'spent' && (s.min !== null || s.max !== null)) pool = pool.filter((r) => r.amount < 0)
  const rows = pool.filter((r) => r.date >= period.from && r.date <= period.to)

  const sign = s.measure === 'spent' ? -1 : 1
  const value = (r) => sign * r.amount
  const sum = (rs) => cents(sign * total(rs)) || 0 // (never −0)
  const all = sum(rows)
  const months = monthsBetween(period.from.slice(0, 7) > v.first ? period.from.slice(0, 7) : v.first, period.to < v.today ? period.to.slice(0, 7) : v.today.slice(0, 7))
  const years = [...new Set(months.map((m) => m.slice(0, 4)))]

  const about = [byWords ? '' : s.names.join(' and '), [...new Set(s.topics.map((t) => t.word))].join(' and '), looked.length ? quoted(looked, 'and') : ''].filter(Boolean).join(' and ')
  const title = s.bills ? 'Bills' : { spent: 'Money spent', income: 'Money in', net: 'Money in minus money out', back: s.rewards ? 'Card rewards' : 'Money paid back to you' }[s.measure]
  const read = `${title}${about ? `${s.measure === 'income' || s.measure === 'back' ? ' from' : ' on'} ${about}` : ''}${s.cards.length ? `, with ${s.cards.join(' and ')}` : ''}${s.min !== null ? `, over ${money(s.min, true)} each` : ''}${s.max !== null ? `, under ${money(s.max, true)} each` : ''}, ${period.name}.`
  const out = { ok: true, read, measure: s.measure, notes, rows, bars: [], kind: 'money', line: '' }

  if (!months.length || !v.rows.length) return { ...out, big: 'No records', line: v.rows.length ? `Your records run from ${monthName(v.first)} to ${monthName(v.today.slice(0, 7))}.` : 'There is no money in your planner yet.', rows: [] }
  if (!rows.length) return { ...out, big: 'Nothing found', line: pool.length ? `There ${pool.length === 1 ? 'is one' : `are ${pool.length}`} at another time, the latest on ${dayName(pool[0].date)}.` : 'No rows match.' }

  const counted = rows.filter((r) => (s.measure === 'net' ? true : value(r) > 0)) // a refund isn't another purchase
  const n = counted.length || rows.length
  const times = (k) => `${k} ${{ income: k === 1 ? 'deposit' : 'deposits', net: k === 1 ? 'row' : 'rows', back: k === 1 ? 'credit' : 'credits', spent: k === 1 ? 'purchase or payment' : 'purchases or payments' }[s.measure]}`
  const group = (key) => rows.reduce((g, r) => g.set(key(r), [...(g.get(key(r)) ?? []), r]), new Map())
  const byMonth = () => {
    const g = group((r) => r.date.slice(0, 7))
    return months.map((m) => ({ key: m, label: monthName(m, true), value: sum(g.get(m) ?? []) }))
  }
  const byYear = () => {
    if (months[0] === v.first && !v.first.endsWith('-01')) notes.push(`Your records start in ${monthName(v.first)}, so ${v.first.slice(0, 4)} isn’t a full year.`)
    const g = group((r) => r.date.slice(0, 4))
    return years.map((y) => {
      const k = months.filter((m) => m.startsWith(y)).length
      const x = sum(g.get(y) ?? [])
      return { key: y, label: y, value: x, average: cents(x / k), extra: `${money(x / k, true)} a month${k < 12 ? ` over ${k} ${k === 1 ? 'month' : 'months'}` : ''}` }
    })
  }
  const byKey = (key) => [...group((r) => r[key])].map(([label, rs]) => ({ key: label, label, value: sum(rs), extra: times(rs.length) })).filter((b) => b.value > 0).sort((a, b) => b.value - a.value)
  const usual = () => {
    if (s.by === 'month') return { kind: 'months', bars: byMonth() }
    if (years.length > 1) return { bars: byYear() }
    if (months.length > 1) return { kind: 'months', bars: byMonth() }
    return { bars: s.names.length === 1 ? [] : byKey(chosen || looked.length ? 'name' : 'category').slice(0, 8) }
  }

  if (s.stat === 'last' || s.stat === 'first') {
    const r = s.stat === 'last' ? (counted[0] ?? rows[0]) : (counted.at(-1) ?? rows.at(-1))
    return { ...out, ...usual(), big: dayName(r.date), line: `${r.name}, ${money(Math.abs(r.amount))}${r.notes ? ` (${r.notes})` : ''}.` }
  }
  if (s.stat === 'biggest' && !s.by) {
    const biggest = [...rows].sort((a, b) => value(b) - value(a))
    const r = biggest[0]
    return { ...out, rows: biggest, big: money(value(r)), line: `${r.name} on ${dayName(r.date)}${r.notes ? `: ${r.notes}` : ''}.`, bars: biggest.slice(0, s.top ?? 8).map((x) => ({ key: x.id, label: x.name, value: value(x), extra: dayName(x.date) })) }
  }
  if (s.by === 'name' || s.by === 'category') {
    const bars = byKey(s.by)
    if (s.stat === 'count') bars.sort((a, b) => parseInt(b.extra) - parseInt(a.extra))
    if (bars.length) return { ...out, big: bars[0].label, line: `${money(bars[0].value)}, ${bars[0].extra}.${all > 0 && bars.length > 1 ? ` That’s ${Math.round((100 * bars[0].value) / all)}% of ${money(all)}.` : ''}`, bars: bars.slice(0, s.top ?? 10) }
  }
  if (s.stat === 'highest' || s.stat === 'lowest') {
    const bars = s.by === 'year' ? byYear() : byMonth()
    const pick = [...bars].sort((a, b) => (s.stat === 'lowest' ? a.value - b.value : b.value - a.value))[0]
    return { ...out, kind: s.by === 'year' ? 'money' : 'months', big: s.by === 'year' ? pick.label : monthName(pick.key), line: `${money(pick.value)}. The average month was ${money(all / months.length)}.`, bars: bars.map((b) => ({ ...b, mark: b === pick })) }
  }
  if (s.stat === 'count') {
    const long = years.length > 1
    const g = counted.reduce((m, r) => m.set(r.date.slice(0, long ? 4 : 7), (m.get(r.date.slice(0, long ? 4 : 7)) ?? 0) + 1), new Map())
    return { ...out, kind: 'count', big: `${n} ${n === 1 ? 'time' : 'times'}`, line: `${money(all)} in all, about ${money(all / n)} each time.${n < rows.length ? ' Refunds aren’t counted as times.' : ''}`, bars: (long ? years : months).map((k) => ({ key: k, label: long ? k : monthName(k, true), value: g.get(k) ?? 0 })) }
  }
  if (s.stat === 'average') return { ...out, kind: years.length > 1 ? 'money' : 'months', big: `${money(all / months.length)} a month`, line: `${money(all)} over ${months.length} ${months.length === 1 ? 'month' : 'months'}, ${times(n)}.`, bars: years.length > 1 ? byYear().map((b) => ({ ...b, value: b.average, extra: `${money(b.value, true)} in all` })) : byMonth() }
  if (s.measure === 'net') {
    const came = total(rows.filter(isIn))
    const went = cents(-total(rows.filter((r) => !isIn(r))))
    notes.push('Moves between your own accounts don’t count as money in or out.')
    return { ...out, ...usual(), big: money(all), line: `${money(came)} came in and ${money(went)} went out, so ${all >= 0 ? 'you kept the difference' : 'more went out than came in'}.` }
  }
  const active = new Set(rows.map((r) => r.date.slice(0, 7))).size
  const pace = months.length < 2 ? '' : active === months.length ? `, about ${money(all / months.length)} a month` : active === 1 ? ', all in one month' : `, in ${active} of the ${months.length} months. That’s about ${money(all / active)} in each of those`
  return { ...out, ...usual(), big: money(all), line: `${times(n)}${pace}.` }
}
