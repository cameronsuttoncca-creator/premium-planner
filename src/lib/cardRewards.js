// "Which card?" (Step 100): which of your credit cards earns the most for each kind of purchase.
// The card list comes from the Financial Overview tab (read-only). Each card's standard rates
// are pre-filled from a small catalogue of common cards, and you can correct any of them; your
// changes and this quarter's 5% categories are saved in the app only, never in the spreadsheet.

export const CATEGORIES = [
  { id: 'groceries', label: 'Groceries', icon: '🛒' },
  { id: 'dining', label: 'Dining', icon: '🍽' },
  { id: 'gas', label: 'Gas', icon: '⛽' },
  { id: 'online', label: 'Online shopping', icon: '📦' },
  { id: 'travel', label: 'Travel', icon: '✈' },
  { id: 'streaming', label: 'Streaming', icon: '📺' },
  { id: 'drugstore', label: 'Drugstore', icon: '💊' },
  { id: 'other', label: 'Everything else', icon: '💳' },
]
const CATEGORY_IDS = CATEGORIES.map((c) => c.id)

export const ROTATING_RATE = 5

/**
 * Standard rates for common cards, matched by a word in the card's name. Rates are % cash back,
 * or points per dollar when unit is 'x' (counted as 1¢ a point). A missing category earns the
 * card's 'other' rate. These are the usual published rates and can change; the app asks you to
 * check them.
 */
export const CATALOGUE = [
  { match: 'freedom unlimited', rates: { other: 1.5, dining: 3, drugstore: 3 }, notes: { travel: '5% only when booked through Chase Travel' } },
  {
    match: 'freedom flex',
    rotating: true,
    rates: { other: 1, dining: 3, drugstore: 3 },
    notes: { rotating: 'Up to $1,500 a quarter · activate first' },
    caps: { rotating: { amount: 1500, per: 'quarter' } },
  },
  { match: 'savor', rates: { other: 1, dining: 3, groceries: 3, streaming: 3 }, notes: { groceries: 'Not at superstores like Walmart or Target' } },
  { match: 'active cash', rates: { other: 2 } },
  { match: 'autograph', unit: 'x', rates: { other: 1, dining: 3, travel: 3, gas: 3, streaming: 3 } },
  {
    match: 'blue cash everyday',
    rates: { other: 1, groceries: 3, online: 3, gas: 3 },
    notes: { groceries: 'U.S. supermarkets, up to $6,000 a year', online: 'U.S. online stores, up to $6,000 a year', gas: 'U.S. gas stations, up to $6,000 a year' },
    caps: { groceries: { amount: 6000, per: 'year' }, online: { amount: 6000, per: 'year' }, gas: { amount: 6000, per: 'year' } },
  },
  { match: 'quicksilver', rates: { other: 1.5 } },
  { match: 'discover', rotating: true, rates: { other: 1 }, notes: { rotating: 'Up to $1,500 a quarter · activate first' }, caps: { rotating: { amount: 1500, per: 'quarter' } } },
  { match: 'double cash', rates: { other: 2 } },
  { match: 'venture', unit: 'x', rates: { other: 2 } },
  { match: 'sapphire preferred', unit: 'x', rates: { other: 1, dining: 3, streaming: 3, travel: 2 } },
]

const key = (name) => String(name ?? '').trim().toLowerCase()

/** The catalogue entry for a card name, or null when the card isn't one the app knows. */
export function catalogueFor(name) {
  const k = key(name)
  return CATALOGUE.find((c) => k.includes(c.match)) ?? null
}

/** "2026-Q4" for a "YYYY-MM-DD" date. */
export function currentQuarter(today) {
  const m = Number(today.slice(5, 7))
  return `${today.slice(0, 4)}-Q${Math.ceil(m / 3)}`
}

/** "Oct – Dec" for a quarter like "2026-Q4". */
export function quarterMonths(quarter) {
  const q = Number(quarter.slice(-1))
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${names[(q - 1) * 3]} – ${names[(q - 1) * 3 + 2]}`
}

const cleanRate = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : null
}

/** The quarter after "2026-Q4" ("2027-Q1"). */
export function nextQuarter(quarter) {
  const y = Number(quarter.slice(0, 4))
  const q = Number(quarter.slice(-1))
  return q === 4 ? `${y + 1}-Q1` : `${y}-Q${q + 1}`
}

/** The first day of a quarter, "2027-01-01". */
export function quarterStart(quarter) {
  const q = Number(quarter.slice(-1))
  return `${quarter.slice(0, 4)}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`
}

const QUARTER = /^\d{4}-Q[1-4]$/
const cleanCats = (list) => (Array.isArray(list) ? [...new Set(list.filter((id) => CATEGORY_IDS.includes(id)))] : [])

/**
 * Saved "which card" data: { cards: { [card name, lower case]: { rates, byQuarter, activated } }, checkedAt }.
 * Step 122: byQuarter holds the 5% categories for any quarter you've entered (so the year's calendar
 * can be typed once and the app switches by itself); activated lists quarters you've activated.
 * Older saves had one { quarter, rotating } pair, which becomes one byQuarter entry.
 */
export function normalizeCardRewards(raw) {
  const cards = {}
  if (raw && typeof raw.cards === 'object' && raw.cards) {
    for (const [name, c] of Object.entries(raw.cards)) {
      if (!name || !c || typeof c !== 'object') continue
      const rates = {}
      for (const id of CATEGORY_IDS) {
        const r = cleanRate(c.rates?.[id])
        if (r !== null) rates[id] = r
      }
      const byQuarter = {}
      if (c.byQuarter && typeof c.byQuarter === 'object') {
        for (const [q, list] of Object.entries(c.byQuarter)) if (QUARTER.test(q)) byQuarter[q] = cleanCats(list)
      }
      if (typeof c.quarter === 'string' && QUARTER.test(c.quarter) && !byQuarter[c.quarter]) byQuarter[c.quarter] = cleanCats(c.rotating)
      const activated = Array.isArray(c.activated) ? [...new Set(c.activated.filter((q) => typeof q === 'string' && QUARTER.test(q)))].sort() : []
      cards[key(name)] = { rates, byQuarter, activated }
    }
  }
  const checkedAt = typeof raw?.checkedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.checkedAt) ? raw.checkedAt.slice(0, 10) : null
  // Step 128: your budget categories matched to a kind of purchase, where you changed the app's guess.
  const matching = {}
  if (raw?.matching && typeof raw.matching === 'object') {
    for (const [cat, id] of Object.entries(raw.matching)) if (cat && CATEGORY_IDS.includes(id)) matching[key(cat)] = id
  }
  // Step 137: the 5% rotating categories are hidden unless you turn them on.
  return { cards, checkedAt, matching, showRotating: raw?.showRotating === true }
}

const blank = () => ({ rates: {}, byQuarter: {}, activated: [] })

/** Sets a card's own rates (replacing earlier changes). Blank values go back to the standard rate. */
export function setCardRates(saved, name, rates) {
  const cur = saved.cards[key(name)] ?? blank()
  return normalizeCardRewards({ ...saved, cards: { ...saved.cards, [key(name)]: { ...cur, rates } } })
}

/** Sets a rotating card's 5% categories for a quarter (null clears that quarter). */
export function setRotating(saved, name, quarter, categories) {
  const cur = saved.cards[key(name)] ?? blank()
  const byQuarter = { ...cur.byQuarter }
  if (categories == null) delete byQuarter[quarter]
  else byQuarter[quarter] = categories
  return normalizeCardRewards({ ...saved, cards: { ...saved.cards, [key(name)]: { ...cur, byQuarter } } })
}

/** Marks a quarter's 5% as activated (or not) on a card. */
export function setActivated(saved, name, quarter, on) {
  const cur = saved.cards[key(name)] ?? blank()
  const activated = on ? [...cur.activated, quarter] : cur.activated.filter((q) => q !== quarter)
  return normalizeCardRewards({ ...saved, cards: { ...saved.cards, [key(name)]: { ...cur, activated } } })
}

/**
 * Reminders for rotating 5% cards: activate this quarter's if you haven't, and from two weeks before
 * a new quarter, enter (if missing) and activate the next one. Newest-first is not needed: one per card.
 */
export function rotatingReminders(names, saved, today) {
  const out = []
  const q = currentQuarter(today)
  const nq = nextQuarter(q)
  const daysToNext = Math.round((new Date(`${quarterStart(nq)}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000)
  for (const name of names) {
    if (!catalogueFor(name)?.rotating) continue
    const mine = saved.cards[key(name)] ?? blank()
    if (!mine.activated.includes(q)) out.push({ card: name, quarter: q, kind: mine.byQuarter[q] ? 'activate' : 'enter', soon: false })
    else if (daysToNext <= 14) {
      if (!mine.byQuarter[nq]) out.push({ card: name, quarter: nq, kind: 'enter', soon: true, days: daysToNext })
      else if (!mine.activated.includes(nq)) out.push({ card: name, quarter: nq, kind: 'activate', soon: true, days: daysToNext })
    }
  }
  return out
}

/** A card with everything the app needs: standard rates, your changes and this quarter's 5%. */
export function cardInfo(name, saved, today) {
  const cat = catalogueFor(name)
  const mine = saved.cards[key(name)] ?? blank()
  const quarter = currentQuarter(today)
  const set = Boolean(cat?.rotating) && Array.isArray(mine.byQuarter[quarter])
  const rotatingNow = set ? mine.byQuarter[quarter] : []
  const standard = (id) => cat?.rates[id] ?? cat?.rates.other ?? null
  const rates = {}
  const notes = {}
  for (const id of CATEGORY_IDS) {
    const own = mine.rates[id]
    let rate = own ?? standard(id) ?? (id === 'other' ? 1 : (mine.rates.other ?? 1))
    let note = own === undefined ? (cat?.notes?.[id] ?? null) : null
    if (rotatingNow.includes(id) && rate < ROTATING_RATE) {
      rate = ROTATING_RATE
      note = cat.notes?.rotating ?? null
    }
    rates[id] = rate
    notes[id] = note
  }
  return {
    name,
    known: Boolean(cat),
    unit: cat?.unit ?? '%',
    rotating: Boolean(cat?.rotating),
    rotatingSet: set,
    rotatingNow,
    byQuarter: mine.byQuarter,
    activated: cat?.rotating ? mine.activated.includes(quarter) : false,
    rates,
    notes,
    changed: Object.keys(mine.rates).length > 0,
  }
}

/** "3%" or "3x". */
export function rateText(rate, unit = '%') {
  return `${Number.isInteger(rate) ? rate : rate.toFixed(1).replace(/\.0$/, '')}${unit}`
}

/**
 * The cheat sheet: for each category, every card sorted best first (highest rate; ties keep the
 * spreadsheet's order). Points count as 1¢ each.
 */
export function bestByCategory(cardNames, saved, today) {
  const infos = cardNames.map((n) => cardInfo(n, saved, today))
  return CATEGORIES.map((c) => {
    const ranked = infos
      .map((info, i) => ({ card: info.name, rate: info.rates[c.id], unit: info.unit, note: info.notes[c.id], i }))
      .sort((a, b) => b.rate - a.rate || a.i - b.i)
    return { ...c, best: ranked[0] ?? null, ranked }
  })
}

// ---------- Step 128: what you've earned and limits used (design WC1) ----------

const GUESSES = [
  ['groceries', /grocer|supermarket|food at home/],
  ['dining', /dining|restaurant|eating out|eat out|takeout|take-out|fast food|coffee|food out/],
  ['gas', /^gas$|gasoline|fuel|gas station/],
  ['online', /amazon|online/],
  ['travel', /travel|flight|airline|hotel|vacation|trip/],
  ['streaming', /stream|netflix|spotify|hulu/],
  ['drugstore', /pharmac|drugstore|drug store|prescription/],
]

/** The kind of purchase a budget category counts as: your choice, or the app's guess by its name. */
export function rewardTypeFor(category, saved) {
  const k = key(category)
  if (saved?.matching?.[k]) return saved.matching[k]
  return GUESSES.find(([, re]) => re.test(k))?.[0] ?? 'other'
}

/** Step 188: a renamed budget category keeps what you said it counts as. */
export function renameMatching(saved, from, to) {
  const id = saved?.matching?.[key(from)]
  if (!id || !key(to) || key(from) === key(to)) return saved
  const { [key(from)]: _old, ...rest } = saved.matching
  return { ...saved, matching: { ...rest, [key(to)]: id } }
}

/** Change (or clear, with null) what a budget category counts as. */
export function setMatching(saved, category, id) {
  const matching = { ...(saved.matching ?? {}) }
  if (id) matching[key(category)] = id
  else delete matching[key(category)]
  return normalizeCardRewards({ ...saved, matching })
}

/** The card in your list a transaction's account means (same name, or one name inside the other). */
function cardFor(account, names) {
  const a = key(account)
  if (!a) return null
  return names.find((n) => key(n) === a) ?? names.find((n) => key(n).includes(a) || a.includes(key(n))) ?? null
}

const periodOf = (date, per) => (per === 'quarter' ? currentQuarter(date) : date.slice(0, 4))

/**
 * Rewards earned this year from your transactions, worked out card by card with each purchase's
 * rate on its day (the 5% only in its quarter) and spending limits (past a limit, the card's base
 * rate). Money back takes spending down. Returns
 * { total, spent, cards: [{ name, spent, earned }], limits: [{ card, label, used, amount, per, category }] }
 * where limits are for the current quarter or year.
 */
export function rewardsEarned(transactions, names, saved, today) {
  const year = today.slice(0, 4)
  const byCard = new Map(names.map((n) => [n, { name: n, spent: 0, earned: 0 }]))
  const used = new Map() // "card|capKey|period" -> amount
  const list = (transactions ?? [])
    .filter((t) => t.date?.slice(0, 4) === year && t.date <= today && t.type !== 'transfer' && t.type !== 'income' && (t.amount < 0 || t.back))
    .sort((a, b) => a.date.localeCompare(b.date))
  for (const t of list) {
    const name = cardFor(t.account, names)
    if (!name) continue
    const cat = catalogueFor(name)
    const info = cardInfo(name, saved, t.date)
    const type = rewardTypeFor(t.category, saved)
    const spend = -t.amount // money back is a negative spend
    const row = byCard.get(name)
    row.spent += spend
    let rate = info.rates[type]
    const rotatingHere = info.rotatingNow.includes(type)
    const capKey = rotatingHere ? 'rotating' : cat?.caps?.[type] && info.rates[type] === (cat.rates[type] ?? null) ? type : null
    const cap = capKey ? cat.caps[capKey] : null
    if (cap && spend > 0) {
      const k = `${name}|${capKey}|${periodOf(t.date, cap.per)}`
      const before = used.get(k) ?? 0
      const inside = Math.max(0, Math.min(spend, cap.amount - before))
      used.set(k, before + spend)
      const base = info.rates.other
      row.earned += (inside * rate + (spend - inside) * base) / 100
    } else {
      row.earned += (spend * rate) / 100
    }
  }
  const limits = []
  for (const name of names) {
    const cat = catalogueFor(name)
    const info = cardInfo(name, saved, today)
    for (const [capKey, cap] of Object.entries(cat?.caps ?? {})) {
      if (capKey === 'rotating' && !info.rotatingSet) continue
      if (capKey !== 'rotating' && info.rates[capKey] !== (cat.rates[capKey] ?? null)) continue
      const label = capKey === 'rotating' ? '5%' : `${rateText(info.rates[capKey], info.unit)} ${CATEGORIES.find((c) => c.id === capKey).label.toLowerCase()}`
      limits.push({ card: name, key: capKey, label, used: Math.round(used.get(`${name}|${capKey}|${periodOf(today, cap.per)}`) ?? 0), amount: cap.amount, per: cap.per })
    }
  }
  const cards = [...byCard.values()].map((c) => ({ ...c, spent: Math.round(c.spent * 100) / 100, earned: Math.round(c.earned * 100) / 100 }))
  const total = Math.round(cards.reduce((n, c) => n + c.earned, 0) * 100) / 100
  const spent = Math.round(cards.reduce((n, c) => n + c.spent, 0) * 100) / 100
  return { total, spent, cards, limits }
}

/** The limit (if any) that applies to a card's rate for a kind of purchase today. */
export function limitFor(limits, card, typeId, info) {
  const k = info?.rotatingNow?.includes(typeId) ? 'rotating' : typeId
  return limits.find((l) => l.card === card && l.key === k) ?? null
}
