// What the bank feed keeps with your data (Step 276). Only there once the feed is on.
//
// On a transaction:
//   bankId   the bank's own number for it
//   pending  true until the bank says it's final
//   lostOn   the day a pending one was first missing from the bank's report
//   guess    true while it's only thought to be the bank's (yours has the tip in it, the bank's doesn't yet)
//
// In budget.bankFeed:
//   on        the switch
//   links     { [the bank's account]: { account, from } }: your account's name, and the first day to take in
//   out       the bank's accounts you left out
//   seen      every row the bank sent in the last months, so a deleted one stays deleted
//   accounts  [{ id, name, bank, balance, on }] as the last report had them
//   problems  what the last report said was wrong
//   at        the day of the last report
//   news      [{ id, day, kind, tx, name, amount, from, category, pending, kept }] what came in, newest last
//   fine      transactions you said are right, though the bank doesn't show them
//
// Never here: the address that reads your bank. That's a secret, and stays in the service.

import { isValidDateKey } from '../dates'

const NEWS = 200
const SEEN = 5000
const KINDS = new Set(['added', 'final', 'amount', 'yours', 'bill', 'move', 'never'])
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)
const text = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const amount = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null)
const list = (raw, one) => (Array.isArray(raw) ? raw : []).map(one).filter(Boolean)
const names = (raw, max) => [...new Set((Array.isArray(raw) ? raw : []).filter((x) => typeof x === 'string' && x && x.length <= 300))].slice(-max)

/** What ties a transaction to the bank, only when there is any. */
export function bankLink(t) {
  if (typeof t?.bankId !== 'string' || !t.bankId) return {}
  return { bankId: t.bankId.slice(0, 300), ...(t.pending === true ? { pending: true, ...(isValidDateKey(t.lostOn) ? { lostOn: t.lostOn } : {}), ...(t.guess === true ? { guess: true } : {}) } : {}) }
}

export function normalizeFeed(raw) {
  if (!isObj(raw)) return null
  const links = {}
  for (const [id, l] of Object.entries(isObj(raw.links) ? raw.links : {})) if (id && id.length <= 200 && isObj(l) && text(l.account, 60) && isValidDateKey(l.from)) links[id] = { account: text(l.account, 60), from: l.from }
  return {
    on: raw.on === true,
    links,
    out: names(raw.out, 100),
    seen: list(raw.seen, (s) => isObj(s) && text(s.id, 300) && isValidDateKey(s.date) && amount(s.amount) !== null && { id: text(s.id, 300), account: text(s.account, 200), amount: amount(s.amount), date: s.date, text: text(s.text), ...(s.pending === true ? { pending: true } : {}) }).slice(-SEEN),
    accounts: list(raw.accounts, (a) => isObj(a) && text(a.id, 200) && { id: text(a.id, 200), name: text(a.name, 80), bank: text(a.bank, 80), balance: amount(a.balance), on: isValidDateKey(a.on) ? a.on : null }).slice(0, 100),
    problems: names(raw.problems, 10),
    at: isValidDateKey(raw.at) ? raw.at : null,
    news: list(raw.news, (n) => isObj(n) && text(n.id, 400) && KINDS.has(n.kind) && isValidDateKey(n.day) && amount(n.amount) !== null && {
      id: text(n.id, 400), day: n.day, kind: n.kind, tx: text(n.tx, 300), name: text(n.name), amount: amount(n.amount),
      ...(amount(n.from) !== null ? { from: amount(n.from) } : {}), ...(text(n.category, 60) ? { category: text(n.category, 60) } : {}), ...(n.pending === true ? { pending: true } : {}), ...(n.kept === true ? { kept: true } : {}),
    }).slice(-NEWS),
    fine: names(raw.fine, 500),
  }
}
