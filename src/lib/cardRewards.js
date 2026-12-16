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
  },
  { match: 'savor', rates: { other: 1, dining: 3, groceries: 3, streaming: 3 }, notes: { groceries: 'Not at superstores like Walmart or Target' } },
  { match: 'active cash', rates: { other: 2 } },
  { match: 'autograph', unit: 'x', rates: { other: 1, dining: 3, travel: 3, gas: 3, streaming: 3 } },
  {
    match: 'blue cash everyday',
    rates: { other: 1, groceries: 3, online: 3, gas: 3 },
    notes: { groceries: 'U.S. supermarkets, up to $6,000 a year', online: 'U.S. online stores, up to $6,000 a year', gas: 'U.S. gas stations, up to $6,000 a year' },
  },
  { match: 'quicksilver', rates: { other: 1.5 } },
  { match: 'discover', rotating: true, rates: { other: 1 }, notes: { rotating: 'Up to $1,500 a quarter · activate first' } },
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
  return { cards, checkedAt }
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
