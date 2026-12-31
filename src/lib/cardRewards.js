// "Which card?" (Step 100): which of your credit cards earns the most for each kind of purchase.
// The card list comes from the Financial Overview tab (read-only). Each card's standard rates
// are pre-filled from a small catalogue of common cards, and you can correct any of them; your
// changes are saved in the app only, never in the spreadsheet. Categories that change each quarter
// (like Discover's 5%) were taken out in Step 222.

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

/**
 * Standard rates for common cards, matched by a word in the card's name. Rates are % cash back,
 * or points per dollar when unit is 'x' (counted as 1¢ a point). A missing category earns the
 * card's 'other' rate. These are the usual published rates and can change; the app asks you to
 * check them. `abroad`: the % added to a purchase outside the US (Step 286).
 */
export const CATALOGUE = [
  { match: 'freedom unlimited', abroad: 3, rates: { other: 1.5, dining: 3, drugstore: 3 }, notes: { travel: '5% only when booked through Chase Travel' } },
  { match: 'freedom flex', abroad: 0, rates: { other: 1, dining: 3, drugstore: 3 } },
  { match: 'savor', abroad: 0, rates: { other: 1, dining: 3, groceries: 3, streaming: 3 }, notes: { groceries: 'Not at superstores like Walmart or Target' } },
  { match: 'active cash', abroad: 3, rates: { other: 2 } },
  { match: 'autograph', abroad: 0, unit: 'x', rates: { other: 1, dining: 3, travel: 3, gas: 3, streaming: 3 } },
  {
    match: 'blue cash everyday',
    abroad: 2.7,
    rates: { other: 1, groceries: 3, online: 3, gas: 3 },
    notes: { groceries: 'U.S. supermarkets, up to $6,000 a year', online: 'U.S. online stores, up to $6,000 a year', gas: 'U.S. gas stations, up to $6,000 a year' },
    caps: { groceries: { amount: 6000, per: 'year' }, online: { amount: 6000, per: 'year' }, gas: { amount: 6000, per: 'year' } },
  },
  { match: 'quicksilver', abroad: 0, rates: { other: 1.5 } },
  { match: 'discover', abroad: 0, rates: { other: 1 } },
  { match: 'double cash', abroad: 3, rates: { other: 2 } },
  { match: 'venture', abroad: 0, unit: 'x', rates: { other: 2 } },
  { match: 'sapphire preferred', abroad: 0, unit: 'x', rates: { other: 1, dining: 3, streaming: 3, travel: 2 } },
]

const key = (name) => String(name ?? '').trim().toLowerCase()

/** The catalogue entry for a card name, or null when the card isn't one the app knows. */
export function catalogueFor(name) {
  const k = key(name)
  return CATALOGUE.find((c) => k.includes(c.match)) ?? null
}

const cleanRate = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : null
}

// What was saved for the 5% categories before Step 222. Nothing reads it; it's kept rather than deleted.
const OLD_KEYS = ['byQuarter', 'activated', 'quarter', 'rotating']
const oldParts = (c) => Object.fromEntries(OLD_KEYS.filter((k) => c[k] && Object.keys(c[k]).length).map((k) => [k, c[k]]))

/** Saved "which card" data: { cards: { [card name, lower case]: { rates } }, checkedAt, matching }. */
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
      cards[key(name)] = { rates, ...oldParts(c) }
    }
  }
  const checkedAt = typeof raw?.checkedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.checkedAt) ? raw.checkedAt.slice(0, 10) : null
  // Step 128: your budget categories matched to a kind of purchase, where you changed the app's guess.
  const matching = {}
  if (raw?.matching && typeof raw.matching === 'object') {
    for (const [cat, id] of Object.entries(raw.matching)) if (cat && CATEGORY_IDS.includes(id)) matching[key(cat)] = id
  }
  const places = {}
  for (const [place, id] of Object.entries(objectOf(raw?.places)).slice(-300)) if (place && CATEGORY_IDS.includes(id)) places[place.slice(0, 120)] = id
  const plan = cleanPlan(raw?.plan)
  return { cards, checkedAt, matching, ...(Object.keys(places).length ? { places } : {}), ...(plan ? { plan } : {}) }
}

const objectOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const textMap = (raw) => Object.fromEntries(Object.entries(objectOf(raw)).filter(([k, v]) => k && k !== '__proto__' && typeof v === 'string' && v && v.length <= 100).slice(-100))

/**
 * Step 286: what you chose on the Card plan (lib/cardPlan.js), or null while you've chosen nothing.
 * { carry: [card] (the cards you picked over the suggestion), bills: { card: bill id or 'none' },
 *   moved: { card: bill id } (that bill is on that card now), tasks: { reminder: task id } }
 */
function cleanPlan(raw) {
  const carry = [...new Set((Array.isArray(raw?.carry) ? raw.carry : []).filter((n) => typeof n === 'string').map(key))].filter(Boolean).slice(0, 30)
  const parts = { bills: textMap(raw?.bills), moved: textMap(raw?.moved), tasks: textMap(raw?.tasks) }
  const plan = { ...(carry.length ? { carry } : {}), ...Object.fromEntries(Object.entries(parts).filter(([, v]) => Object.keys(v).length)) }
  return Object.keys(plan).length ? plan : null
}

const blank = () => ({ rates: {} })

/** Sets a card's own rates (replacing earlier changes). Blank values go back to the standard rate. */
export function setCardRates(saved, name, rates) {
  const cur = saved.cards[key(name)] ?? blank()
  return normalizeCardRewards({ ...saved, cards: { ...saved.cards, [key(name)]: { ...cur, rates } } })
}

/** A card with everything the app needs: standard rates and your changes. */
export function cardInfo(name, saved) {
  const cat = catalogueFor(name)
  const mine = saved.cards[key(name)] ?? blank()
  const standard = (id) => cat?.rates[id] ?? cat?.rates.other ?? null
  const rates = {}
  const notes = {}
  for (const id of CATEGORY_IDS) {
    const own = mine.rates[id]
    rates[id] = own ?? standard(id) ?? (id === 'other' ? 1 : (mine.rates.other ?? 1))
    notes[id] = own === undefined ? (cat?.notes?.[id] ?? null) : null
  }
  return {
    name,
    known: Boolean(cat),
    unit: cat?.unit ?? '%',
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
export function bestByCategory(cardNames, saved) {
  const infos = cardNames.map((n) => cardInfo(n, saved))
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

/**
 * The card in your list a transaction's account means: the same name, or the only card whose name is
 * part of it (or the other way round). Step 194: never one of your other accounts (`others`, like a
 * savings account at the same bank), and null when two cards fit.
 */
export function cardFor(account, names, others) {
  const a = key(account)
  if (!a) return null
  const exact = names.find((n) => key(n) === a)
  if (exact) return exact
  if (others.has(a)) return null
  const fits = names.filter((n) => key(n).includes(a) || a.includes(key(n)))
  return fits.length === 1 ? fits[0] : null
}

/**
 * Which limit a purchase counts toward. Step 194: a card keeps its limit when you type your own rate for
 * it, as long as the rate is still above the card's everyday one.
 */
function capFor(info, cat, type) {
  return cat?.caps?.[type] && info.rates[type] > info.rates.other ? type : null
}

/**
 * Rewards earned this year from your transactions, worked out card by card with each purchase's
 * rate and spending limits (past a limit, the card's base rate). Money back takes spending down (Step 194: refunds from a bank file or spreadsheet too, and it
 * frees up the limit it used). Returns
 * { total, spent, cards: [{ name, spent, earned }], limits: [{ card, label, used, amount, per, category }] }
 * where limits are for this year.
 */
export function rewardsEarned(transactions, names, saved, today, otherAccounts = []) {
  const others = new Set(otherAccounts.map(key))
  const year = today.slice(0, 4)
  const byCard = new Map(names.map((n) => [n, { name: n, spent: 0, earned: 0 }]))
  const used = new Map() // "card|capKey" -> amount
  const list = (transactions ?? [])
    .filter((t) => t.date?.slice(0, 4) === year && t.date <= today && t.type !== 'transfer' && t.type !== 'income' && t.amount !== 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  for (const t of list) {
    const name = cardFor(t.account, names, others)
    if (!name) continue
    const cat = catalogueFor(name)
    const info = cardInfo(name, saved)
    const type = rewardTypeFor(t.category, saved)
    const spend = -t.amount // money back is a negative spend
    const row = byCard.get(name)
    row.spent += spend
    const rate = info.rates[type]
    const capKey = capFor(info, cat, type)
    const cap = capKey ? cat.caps[capKey] : null
    if (cap) {
      const k = `${name}|${capKey}`
      const before = used.get(k) ?? 0
      const after = Math.max(0, before + spend)
      // The part inside the limit, for a purchase or (as a minus) for a refund.
      const inside = Math.min(after, cap.amount) - Math.min(before, cap.amount) + Math.min(0, before + spend)
      used.set(k, after)
      const base = info.rates.other
      row.earned += (inside * rate + (spend - inside) * base) / 100
    } else {
      row.earned += (spend * rate) / 100
    }
  }
  const limits = []
  for (const name of names) {
    const cat = catalogueFor(name)
    const info = cardInfo(name, saved)
    for (const [capKey, cap] of Object.entries(cat?.caps ?? {})) {
      if (!(info.rates[capKey] > info.rates.other)) continue
      const label = `${rateText(info.rates[capKey], info.unit)} ${CATEGORIES.find((c) => c.id === capKey).label.toLowerCase()}`
      limits.push({ card: name, key: capKey, label, used: Math.round(used.get(`${name}|${capKey}`) ?? 0), amount: cap.amount, per: cap.per })
    }
  }
  const cards = [...byCard.values()].map((c) => ({ ...c, spent: Math.round(c.spent * 100) / 100, earned: Math.round(c.earned * 100) / 100 }))
  const total = Math.round(cards.reduce((n, c) => n + c.earned, 0) * 100) / 100
  const spent = Math.round(cards.reduce((n, c) => n + c.spent, 0) * 100) / 100
  return { total, spent, cards, limits }
}

/** The limit (if any) that applies to a card's rate for a kind of purchase today. */
export function limitFor(limits, card, typeId) {
  return limits.find((l) => l.card === card && l.key === typeId) ?? null
}
