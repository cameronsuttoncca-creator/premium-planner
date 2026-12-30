// The Money Vault (Step 262, D290): every year of money in one place, to ask questions of.
//
// Your older years come from an import file and are kept apart from this year's money, as data.moneyVault, so no
// balance, budget or bill is ever worked out from them. The Vault puts them together with budget.transactions.
//
// data.moneyVault = null, or {
//   past: { through, rows, rules, accounts, words, checks, notes, importedAt } | null,   (what the file brought)
//   byName: { name: category }, byRow: { row id: category },                             (categories you changed)
// }
// past.rows:     { id, date, name, category, own, account, type: 'in' | 'bill' | 'out', amount, notes, from }
// past.rules:    { find: [words], type, note: [words], name, category, first }: how this year's rows get the same names
//                and categories as the older ones. They hold the names of people and stores, so they are in your file
//                and never in this code.
// past.accounts: { find: [words], name }
// past.words:    { say: [words], categories, having: [words] }: your own words for things in a question.
// past.checks:   { month, ok, inTab, outTab, inRows, outRows, note }: the older workbooks' own totals against their rows.

import { isValidDateKey } from './dates'
import { normalizeAmount } from './money'

export const NOT_SORTED = 'Not sorted'
export const PAID_BACK = 'Paid back and rewards'
/** What the Vault sorts spending into. Your own category names count too. */
export const VAULT_CATEGORIES = ['Rent and utilities', 'Storage and moving', 'Setting up home', 'Car loan', 'Car insurance', 'Car upkeep', 'Gas', 'Parking and tolls', 'Rides', 'Student loan', 'Groceries and household', 'Eating out', 'Shopping', 'Subscriptions', 'Movies and fun', 'Travel', 'Health', 'Haircuts', 'Gifts', 'Licenses and documents', PAID_BACK, NOT_SORTED]

const MAX_ROWS = 20000
const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const list = (v, max = 400) => (Array.isArray(v) ? v.slice(0, max) : [])
const words = (v) => list(v, 40).map((w) => plain(text(w, 80))).filter(Boolean)
const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)
const cents = (n) => Math.round(n * 100) / 100

/** Words as they are compared: small letters, no accents or apostrophes, one space between. */
export const plain = (s) =>
  String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9$.,-]+/g, ' ').trim()
/** Is `word` in `said`, starting at the start of a word? Both already `plain`. */
const starts = (said, word) => ` ${said}`.includes(` ${word}`)

const TYPES = ['in', 'bill', 'out']
function cleanRow(r, i) {
  const amount = normalizeAmount(Math.abs(Number(r?.amount)))
  if (!r || !isValidDateKey(r.date) || amount === null || !text(r.name) || !TYPES.includes(r.type)) return null
  return { id: text(r.id, 40) || `past-${i}`, date: r.date, name: text(r.name, 120), category: text(r.category, 60) || NOT_SORTED, own: text(r.own, 60), account: text(r.account, 60), type: r.type, amount: Number(r.amount) < 0 ? -amount : amount, notes: text(r.notes, 500), from: text(r.from, 120) }
}

/** What a file brought, cleaned; null when it has no rows. */
function cleanPast(raw) {
  const seen = new Set()
  const rows = list(raw?.rows, MAX_ROWS).map(cleanRow).filter((r) => r && !seen.has(r.id) && seen.add(r.id))
  if (!rows.length) return null
  const last = rows.reduce((d, r) => (r.date > d ? r.date : d), '')
  return {
    through: isValidDateKey(raw.through) && raw.through >= last ? raw.through : last,
    rows,
    rules: list(raw.rules).map((r) => ({ find: words(r?.find), type: r?.type === 'in' || r?.type === 'out' ? r.type : null, note: words(r?.note), name: text(r?.name, 120), category: text(r?.category, 60), first: r?.first === true })).filter((r) => (r.find.length || r.note.length) && (r.name || r.category)),
    accounts: list(raw.accounts, 60).map((a) => ({ find: words(a?.find), name: text(a?.name, 60) })).filter((a) => a.find.length && a.name),
    words: list(raw.words, 100).map((w) => ({ say: words(w?.say), categories: list(w?.categories, 10).map((c) => text(c, 60)).filter(Boolean), having: words(w?.having) })).filter((w) => w.say.length && w.categories.length),
    checks: list(raw.checks, 240).filter((c) => isMonth(c?.month)).map((c) => ({ month: c.month, ok: c.ok === true, ...Object.fromEntries(['inTab', 'outTab', 'inRows', 'outRows'].map((k) => [k, Number.isFinite(c[k]) ? cents(c[k]) : 0])), note: text(c.note, 400) })),
    notes: list(raw.notes, 20).map((n) => text(n, 500)).filter(Boolean),
    importedAt: typeof raw.importedAt === 'string' ? raw.importedAt.slice(0, 30) : null,
  }
}

const cleanMap = (raw) => Object.fromEntries(Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}).map(([k, v]) => [k.slice(0, 120), text(v, 60)]).filter(([k, v]) => k && v && k !== '__proto__'))

/** The saved Vault, cleaned; null while nothing is in it. */
export function normalizeVault(raw) {
  if (!raw || typeof raw !== 'object') return null
  const vault = { past: cleanPast(raw.past), byName: cleanMap(raw.byName), byRow: cleanMap(raw.byRow) }
  return vault.past || Object.keys(vault.byName).length || Object.keys(vault.byRow).length ? vault : null
}

/** Read an import file of older years: { past } or { error }. */
export function parseVaultFile(raw) {
  let file
  try {
    file = JSON.parse(raw)
  } catch {
    return { error: 'This file could not be read. Choose an older years import (.json) file.' }
  }
  if (!file || file.app !== 'premium-planner' || file.kind !== 'money-vault') return { error: 'This is not a Premium Planner older years file.' }
  const past = cleanPast(file)
  if (!past) return { error: 'This file has no rows to import.' }
  const left = list(file.rows, Infinity).length - past.rows.length
  return left > 0 ? { error: `${left} of this file’s rows can’t be read, so nothing was imported.` } : { past }
}

/** Put a file's older years in the Vault. They replace any older years already there; the categories you changed stay. */
export const applyVaultImport = (vault, file, now = new Date()) => ({ byName: {}, byRow: {}, ...vault, past: { ...file.past, importedAt: now.toISOString() } })

/** Give a row's category, or every row's with that name. */
export function setVaultCategory(vault, row, category, everyOne) {
  const v = { past: null, byName: {}, byRow: {}, ...vault }
  const others = { ...v.byRow }
  delete others[row.id]
  return everyOne ? { ...v, byName: { ...v.byName, [row.name]: category }, byRow: others } : { ...v, byRow: { ...v.byRow, [row.id]: category } }
}

// The planner's own categories, in the Vault's words. The strong ones say enough by themselves; the weak ones only count
// when no rule knows the name.
const STRONG = { 'eating out': 'Eating out', gas: 'Gas', groceries: 'Groceries and household', 'household supplies': 'Groceries and household', haircuts: 'Haircuts', gifts: 'Gifts', travel: 'Travel', subscriptions: 'Subscriptions', 'tolls & parking': 'Parking and tolls', rideshare: 'Rides', entertainment: 'Movies and fun', storage: 'Storage and moving', utilities: 'Rent and utilities' }
const WEAK = { 'online shopping': 'Shopping', 'housing & phone': 'Rent and utilities', miscellaneous: NOT_SORTED, 'n/a': NOT_SORTED }
/** What the Vault calls one of your own spending categories. */
export const sortedAs = (own) => STRONG[own.toLowerCase()] ?? WEAK[own.toLowerCase()] ?? own
const INCOME = { paycheck: 'Paychecks', paychecks: 'Paychecks', salary: 'Paychecks', interest: 'Interest', gift: 'Gifts received', gifts: 'Gifts received', reimbursement: 'Paid back', 'tax refund': 'Tax refund' }

/** One of the planner's transactions as a row of the Vault (null for moves between your own accounts). */
export function liveRow(t, past = null) {
  if (t.type === 'transfer') return null
  const type = t.type === 'income' ? 'in' : t.type === 'bill' ? 'bill' : 'out'
  const side = type === 'in' ? 'in' : 'out'
  const said = plain(t.description)
  const note = plain(t.notes)
  const own = text(t.category, 60)
  const fits = (past?.rules ?? []).filter((r) => (!r.type || r.type === side) && (!r.find.length || r.find.some((f) => starts(said, f))) && (!r.note.length || r.note.some((n) => starts(note, n))))
  const name = fits.find((r) => r.name)?.name ?? (text(t.description, 120) || 'No name')
  const account = plain(t.account)
  const sorted = fits.filter((r) => r.category)
  const key = own.toLowerCase()
  const category =
    type === 'in'
      ? (sorted.find((r) => r.type === 'in')?.category ?? INCOME[key] ?? (own || 'Other income'))
      : t.amount > 0 && !/refund/i.test(`${t.description} ${t.notes}`)
        ? PAID_BACK
        : (sorted.find((r) => r.note.length || r.first)?.category ?? STRONG[key] ?? sorted[0]?.category ?? WEAK[key] ?? (own || NOT_SORTED))
  return { id: t.id, date: t.date, name, category, own, account: past?.accounts.find((a) => a.find.some((f) => starts(account, f)))?.name ?? text(t.account, 60), type, amount: t.amount, notes: text(t.notes, 500), from: '' }
}

/**
 * Every row there is, newest first: the older years, then the planner's own transactions, with the categories you changed.
 * (`said`: the row's own words, to look things up in.) A transaction from the older years' time is left out when the older years have that same row.
 */
export function vaultRows(vault, transactions) {
  const past = vault?.past ?? null
  const same = new Map()
  for (const r of past?.rows ?? []) same.set(`${r.date}|${r.amount}`, (same.get(`${r.date}|${r.amount}`) ?? 0) + 1)
  const live = transactions.map((t) => liveRow(t, past)).filter((r) => {
    const key = r && `${r.date}|${r.amount}`
    if (!r || !same.get(key)) return Boolean(r)
    same.set(key, same.get(key) - 1)
    return false
  })
  return [...live, ...(past?.rows ?? [])]
    .map((r) => {
      const chosen = vault?.byRow[r.id] ?? (r.type !== 'in' && r.category !== PAID_BACK ? vault?.byName[r.name] : null)
      return { ...r, category: chosen ?? r.category, said: plain(`${r.name} ${r.notes} ${r.own}`) }
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

const monthIndex = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
export const addMonths = (m, n) => {
  const t = monthIndex(m) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}
export function monthsBetween(from, to) {
  const out = []
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m)
  return out
}

/** Everything the page and its questions need, worked out once. */
export function openVault(vault, transactions, today) {
  const rows = vaultRows(vault, transactions).filter((r) => r.date <= today)
  const past = vault?.past ?? null
  const first = rows.at(-1)?.date.slice(0, 7) ?? today.slice(0, 7)
  const months = monthsBetween(first, today.slice(0, 7))
  const names = new Map()
  for (const r of rows) {
    const key = `${r.name}|${r.type === 'in'}`
    if (!names.has(key)) names.set(key, { name: r.name, income: r.type === 'in', say: new Set([plain(r.name)]) })
  }
  for (const rule of past?.rules ?? []) if (rule.name && !rule.note.length) for (const income of [true, false]) if (!rule.type || (rule.type === 'in') === income) rule.find.forEach((f) => names.get(`${rule.name}|${income}`)?.say.add(f))
  const cards = new Map()
  for (const r of rows) if (r.account && !cards.has(r.account)) cards.set(r.account, new Set([plain(r.account), plain(r.account.split(' - ')[0])]))
  for (const a of past?.accounts ?? []) a.find.forEach((f) => cards.get(a.name)?.add(f))
  return {
    rows, today, first, months,
    latest: rows[0]?.date.slice(0, 4) ?? today.slice(0, 4), // the last year with something in it: on January 1 that is the old one
    years: [...new Set(months.map((m) => m.slice(0, 4)))],
    names: [...names.values()].map((n) => ({ ...n, say: [...n.say] })),
    cards: [...cards].map(([name, say]) => ({ name, say: [...say] })),
    categories: [...new Set(rows.filter((r) => r.type !== 'in').map((r) => r.category))],
    words: past?.words ?? [],
    past,
  }
}

/** Add up rows: money out counts as a minus. */
export const total = (rows) => cents(rows.reduce((n, r) => n + r.amount, 0))

/** The figures under the page's charts. */
export function vaultFigures(v) {
  const by = new Map(v.months.map((m) => [m, { month: m, in: 0, out: 0 }]))
  for (const r of v.rows) {
    const m = by.get(r.date.slice(0, 7))
    if (r.type === 'in') m.in += r.amount
    else m.out -= r.amount
  }
  let run = 0
  const months = [...by.values()].map((m) => {
    const net = cents(m.in - m.out)
    run = cents(run + net)
    return { month: m.month, in: cents(m.in), out: cents(m.out), net, run }
  })
  const years = v.years.map((year) => {
    const own = months.filter((m) => m.month.startsWith(year))
    const sum = (k) => cents(own.reduce((n, m) => n + m[k], 0))
    return { year, months: own.length, in: sum('in'), out: sum('out'), net: sum('net') }
  })
  return { months, years }
}

/** Spending by 'category' or 'name', most first: [{ label, value, times }]. `year` '' is all of them. */
export function spendingBy(v, key, year = '') {
  const g = new Map()
  for (const r of v.rows) {
    if (r.type === 'in' || !r.date.startsWith(year)) continue
    const x = g.get(r[key]) ?? { label: r[key], value: 0, times: 0 }
    x.value -= r.amount
    if (r.amount < 0) x.times += 1
    g.set(r[key], x)
  }
  return [...g.values()].map((x) => ({ ...x, value: cents(x.value) })).sort((a, b) => b.value - a.value)
}

/** How the average month of two years differs, by category: [{ label, before, after, value }], most change first. */
export function yearChange(v, before, after) {
  const { years } = vaultFigures(v)
  const months = (y) => years.find((x) => x.year === y)?.months || 1
  const a = new Map(spendingBy(v, 'category', before).map((x) => [x.label, x.value / months(before)]))
  const b = new Map(spendingBy(v, 'category', after).map((x) => [x.label, x.value / months(after)]))
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((c) => c !== PAID_BACK && c !== NOT_SORTED)
    .map((c) => ({ label: c, before: cents(a.get(c) ?? 0), after: cents(b.get(c) ?? 0), value: cents((b.get(c) ?? 0) - (a.get(c) ?? 0)) }))
    .sort((x, y) => Math.abs(y.value) - Math.abs(x.value))
}

/** Every row as a spreadsheet file. (A cell that would start a formula is made plain text.) */
export function vaultCsv(rows) {
  const q = (s) => `"${(/^[=+@\-\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
  const type = { in: 'Income', bill: 'Bill', out: 'Expense' }
  const head = ['Date', 'Amount', 'Name', 'Category', 'Your category', 'Account', 'Type', 'Notes', 'Where it came from']
  return [head.map(q).join(','), ...rows.map((r) => [q(r.date), r.amount, q(r.name), q(r.category), q(r.own), q(r.account), q(type[r.type]), q(r.notes), q(r.from || 'Your planner')].join(','))].join('\r\n')
}
