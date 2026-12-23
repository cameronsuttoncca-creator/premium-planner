// Usual places (Step 190): when you add spending, the places you go most are one tap away, and
// picking one fills in the category and the account (usually a card) you used there last time.
//
// Worked out from your transactions each time the form opens; nothing new is saved.

import { placeKey } from './transactions'

const DAY = 86400000
const dayNumber = (key) => Math.round(Date.parse(`${key}T12:00:00Z`) / DAY)
const isSpending = (t) => t.amount < 0 && t.type !== 'transfer' && t.type !== 'bill' && t.origin !== 'bill'

/** A bank's "KROGER #0423" reads "Kroger"; names typed by hand stay as they are. */
export function tidyPlace(description) {
  const s = String(description ?? '').trim()
  const shouting = s === s.toUpperCase() && /[A-Z]{3}/.test(s)
  if (!shouting && !/[#*]/.test(s)) return s
  const short = s.replace(/[#*]\s?\d+|\b\d{3,}\b/g, ' ').replace(/[#*]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!short) return s
  return shouting ? short.toLowerCase().replace(/(^|[\s-])[a-z]/g, (c) => c.toUpperCase()) : short
}

/**
 * Every place you spent at in the last year, the most usual first (recent visits count for more).
 * [{ key, name, category, account, visits }]: category and account are from the last visit that had one.
 */
export function placesUsed(budget, today) {
  const now = dayNumber(today)
  const closed = new Set((budget.accounts?.list ?? []).filter((a) => a.closed).map((a) => a.name.toLowerCase()))
  const places = new Map()
  // Newest first; for the same day, the one added last.
  const list = budget.transactions
    .map((t, i) => ({ t, i, age: now - dayNumber(t.date) }))
    .filter(({ t, age }) => isSpending(t) && age <= 365)
    .sort((a, b) => a.age - b.age || b.i - a.i)
  for (const { t, age } of list) {
    const key = placeKey(t.description)
    if (!key) continue
    const p = places.get(key) ?? { key, name: '', typed: false, category: '', account: '', visits: 0, score: 0 }
    // The name you typed yourself reads better than the bank's.
    if (!p.name || (!p.typed && t.origin === 'manual')) {
      p.name = tidyPlace(t.description)
      p.typed = t.origin === 'manual'
    }
    p.category ||= t.category ?? ''
    if (!p.account && t.account && !closed.has(t.account.toLowerCase())) p.account = t.account
    p.visits++
    p.score += 0.5 ** (Math.max(0, age) / 30)
    places.set(key, p)
  }
  return [...places.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map(({ key, name, category, account, visits }) => ({ key, name, category, account, visits }))
}

/**
 * The places to offer: nothing typed (or one is picked) → those you've been to more than once;
 * while typing → any place with a word that starts like that.
 */
export function placesFor(places, typed = '', max = 6) {
  const q = placeKey(typed)
  if (!q || places.some((p) => p.key === q)) {
    const usual = places.filter((p) => p.visits > 1).slice(0, max)
    const picked = places.find((p) => p.key === q)
    return picked && !usual.includes(picked) ? [picked, ...usual].slice(0, max) : usual
  }
  return places.filter((p) => ` ${p.key}`.includes(` ${q}`)).slice(0, max)
}

/** The account new spending starts on: the one you last typed spending for, else the first account. */
export function lastSpendingAccount(budget, accounts) {
  const known = new Map(accounts.map((a) => [a.toLowerCase(), a]))
  for (const a of budget.accounts?.list ?? []) if (a.closed) known.delete(a.name.toLowerCase())
  for (let i = budget.transactions.length - 1; i >= 0; i--) {
    const t = budget.transactions[i]
    if (t.origin === 'manual' && isSpending(t) && known.has((t.account ?? '').toLowerCase())) return known.get(t.account.toLowerCase())
  }
  return accounts[0] ?? ''
}
