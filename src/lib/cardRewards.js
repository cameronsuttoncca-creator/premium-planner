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

/** Saved "which card" data: { cards: { [card name, lower case]: { rates, quarter, rotating } }, checkedAt }. */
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
      const quarter = typeof c.quarter === 'string' && /^\d{4}-Q[1-4]$/.test(c.quarter) ? c.quarter : null
      const rotating = Array.isArray(c.rotating) ? [...new Set(c.rotating.filter((id) => CATEGORY_IDS.includes(id)))] : []
      cards[key(name)] = { rates, quarter, rotating }
    }
  }
  const checkedAt = typeof raw?.checkedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.checkedAt) ? raw.checkedAt.slice(0, 10) : null
  return { cards, checkedAt }
}

/** Sets a card's own rates (replacing earlier changes). Blank values go back to the standard rate. */
export function setCardRates(saved, name, rates) {
  const cur = saved.cards[key(name)] ?? { rates: {}, quarter: null, rotating: [] }
  return normalizeCardRewards({ ...saved, cards: { ...saved.cards, [key(name)]: { ...cur, rates } } })
}

/** Sets a rotating card's 5% categories for a quarter. */
export function setRotating(saved, name, quarter, categories) {
  const cur = saved.cards[key(name)] ?? { rates: {}, quarter: null, rotating: [] }
  return normalizeCardRewards({ ...saved, cards: { ...saved.cards, [key(name)]: { ...cur, quarter, rotating: categories } } })
}

/** A card with everything the app needs: standard rates, your changes and this quarter's 5%. */
export function cardInfo(name, saved, today) {
  const cat = catalogueFor(name)
  const mine = saved.cards[key(name)] ?? { rates: {}, quarter: null, rotating: [] }
  const quarter = currentQuarter(today)
  const rotatingNow = cat?.rotating && mine.quarter === quarter ? mine.rotating : []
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
    rotatingSet: Boolean(cat?.rotating) && mine.quarter === quarter,
    rotatingNow,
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
