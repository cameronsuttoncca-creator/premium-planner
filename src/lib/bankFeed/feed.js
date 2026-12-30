// The bank feed: turns what a bank reports each day into the planner's transactions, once each.
// It has only ever run with a made-up bank (Step 276): the online part isn't there yet, see bankfeed/README.md.
//
// A bank says the same thing more than once and in different words: a purchase is first "pending", then
// "posted", often under a new number and sometimes for another amount (a tip, a petrol hold). You may have
// typed it yourself already, marked its bill paid, or deleted it. So each row is looked up in this order:
//
//   1. its number is already on a transaction     → that one is brought up to date
//   2. you deleted it                             → it stays deleted
//   3. a pending one has gone and this is it now  → that one becomes final
//   4. you typed it yourself                      → yours is kept, and tied to the bank's
//   5. you typed it after it came in              → the same
//   6. anything else is new. Bills, moves between your accounts and categories go by the same rules as a
//      bank file (bankImport.js).
//
// What you changed on a transaction (its name, category, notes or amount) is never overwritten.
//
// Kept with the budget: transactions get `bankId` and, until final, `pending`; and
//   budget.bankFeed = { links: { [the bank's account]: { account, from } }, seen: [every row of the last months] }

import { followTransactions } from '../accountBalances'
import { addBankTransactions, isCardAccount, planBankImport, sameText, sharesWord } from '../bankImport'
import { addDays, daysBetween } from '../dates'
import { placeKey } from '../transactions'
import { tidyPlace } from '../usualPlaces'

const TYPED_DAYS = 5 // you typed it on the day, and the bank may date it some days later
const SETTLE_DAYS = 12 // a pending charge is final within this
const TIP = 1.3
const LOST_DAYS = 4 // a pending charge the bank no longer lists is given up on after this
const REMEMBERED = 120

const untied = { bankId: undefined, pending: undefined, lostOn: undefined, guess: undefined, bankText: undefined, bankDate: undefined }
const cents = (n) => Math.round(n * 100)
const lower = (s) => String(s ?? '').trim().toLowerCase()
const apart = (a, b) => Math.abs(daysBetween(a, b))
const samePlace = (a, b) => sameText(a, b) || sharesWord(a, b)

/** Tills and payment services put their own mark before a shop's name: "SQ *GULL COFFEE", "TST* LUNA". */
const withoutTill = (s) => String(s ?? '').replace(/^\s*(sq|tst|sp|py|pp|paypal|toast|dd|ic)\s*\*\s*/i, '')
/** The bank's words made readable. */
export const tidyName = (text) => tidyPlace(withoutTill(text)) || String(text ?? '').trim()

/** What you called this place, and how you sorted it, the last time the bank named it. */
function lastTime(transactions, text) {
  const key = placeKey(text)
  let best = null
  for (const t of transactions) if (t.bankText && t.type !== 'transfer' && placeKey(t.bankText) === key && (!best || t.date >= best.date)) best = t
  return best
}

export const emptyFeed = () => ({ links: {}, seen: [] })

/**
 * Takes in one day's report ({ rows, reached, unsure, since } from report.js). `reached` holds the bank
 * accounts that answered: the ones that didn't are left as they are. `since` is the first day it covers, and
 * `unsure` means a bank failed without saying which, so nothing is given up on. Returns { budget, news }, where news lists what
 * happened: [{ kind, id, ...}], kind being one of
 *   added, final, amount (changed by the bank), yours (tied to one you typed), bill, move, never (never charged)
 */
export function takeIn(budget, report, today) {
  const { links, seen: before } = budget.bankFeed ?? emptyFeed()
  const seen = new Map(before.map((s) => [s.id, s]))
  const news = []
  let list = tidyTwins(budget.transactions)
  const at = (id) => list.findIndex((t) => t.id === id)
  const change = (id, more) => {
    list = list.map((t) => (t.id === id ? clean({ ...t, ...more }) : t))
  }

  for (const [bankAccount, { from }] of Object.entries(links)) {
    if (!report.reached.includes(bankAccount)) continue
    const rows = report.rows.filter((r) => r.bankAccount === bankAccount && r.date >= from && cents(r.amount) !== 0).sort((a, b) => a.date.localeCompare(b.date))
    const listed = new Set(rows.map((r) => r.bankId))
    const mine = new Map(list.filter((t) => t.bankId).map((t) => [t.bankId, t.id]))
    const fresh = []

    // 1 and 2: rows we know by number.
    for (const r of rows) {
      if (mine.has(r.bankId)) settle(mine.get(r.bankId), r)
      else if (!seen.has(r.bankId)) fresh.push(r)
    }

    // 3: rows under a new number. Same amount first, then (only for a pending one) the same place.
    // Getting this wrong between two charges at one place does no harm: the one left over is added or given up.
    // A final one can get a new number too (some banks do that to weeks of them at once), but keeps its day.
    const since = report.since ?? from
    const goneHere = () => list.filter((t) => t.bankId?.startsWith(`${bankAccount}/`) && !listed.has(t.bankId) && (t.pending || (t.bankDate || t.date) >= since))
    const goneDeleted = [...seen.values()].filter((s) => s.account === bankAccount && !mine.has(s.id) && !listed.has(s.id) && (s.pending || s.date >= since))
    for (const exact of [true, false]) {
      for (const r of [...fresh]) {
        const fits = ({ text, date, amount, pending }, deleted) =>
          apart(date, r.date) <= (pending ? SETTLE_DAYS : 1) &&
          samePlace(text, r.description) &&
          // A deleted one swallows only its own charge, or that with a tip: a different purchase must still show up.
          (exact ? cents(amount) === cents(r.amount) : pending && Math.sign(amount) === Math.sign(r.amount) && (!deleted || (Math.abs(r.amount) > Math.abs(amount) && Math.abs(r.amount) <= Math.abs(amount) * TIP)))
        const could = goneHere().filter((t) => fits({ text: t.bankText, date: t.bankDate || t.date, amount: seen.get(t.bankId)?.amount ?? t.amount, pending: t.pending }))
        const was = nearest(could.filter((t) => !t.pending), r) ?? nearest(could, r)
        if (was) settle(was.id, r)
        else {
          const i = goneDeleted.findIndex((s) => fits(s, true))
          if (i < 0) continue
          seen.delete(goneDeleted.splice(i, 1)[0].id)
        }
        fresh.splice(fresh.indexOf(r), 1)
      }
    }

    // 4 and 5: rows you typed yourself (or added from a bank file or the spreadsheet), those of the same day first.
    typedAfter(links[bankAccount].account)
    for (const days of [0, TYPED_DAYS]) {
      for (const r of [...fresh]) if (tieToYours(r, days)) fresh.splice(fresh.indexOf(r), 1)
    }

    // 6: new ones.
    addNew(fresh)

    // Pending charges the bank stopped listing.
    for (const t of report.unsure ? [] : goneHere().filter((x) => x.pending)) {
      // Too old for this report (the account wasn't read for a while): it may well have been charged, so it stays.
      if (!t.lostOn && report.since && (t.bankDate || t.date) < report.since) change(t.id, { pending: undefined, guess: undefined })
      else if (!t.lostOn) change(t.id, { lostOn: today })
      else if (daysBetween(t.lostOn, today) >= LOST_DAYS) {
        news.push({ kind: 'never', id: t.id, name: t.description, amount: t.amount, kept: t.origin !== 'bank' })
        seen.delete(t.bankId) // should it be charged after all, it's new again
        if (t.origin === 'bank') list = list.filter((x) => x.id !== t.id)
        else change(t.id, untied)
      }
    }
    for (const r of rows) seen.set(r.bankId, { id: r.bankId, account: bankAccount, amount: r.amount, date: r.date, text: r.description, ...(r.pending ? { pending: true } : {}) })
  }

  const oldest = addDays(today, -REMEMBERED)
  return { budget: { ...budget, transactions: list, bankFeed: { ...budget.bankFeed, links, seen: [...seen.values()].filter((s) => s.date >= oldest) } }, news }

  // ---------- The steps ----------

  /** Brings one of ours up to date with the bank's row. */
  function settle(id, r) {
    const t = list[at(id)]
    const said = seen.get(t.bankId)?.amount
    if (t.bankId !== r.bankId) seen.delete(t.bankId) // its old number is not one you deleted
    const wasPending = Boolean(t.pending)
    const differs = cents(t.amount) !== cents(r.amount)
    if (!r.pending && differs && t.guess && findYours(r)) {
      // It was a guess that this was the one with a tip. Another you typed fits it to the cent: that one it is.
      change(id, untied)
      tieToYours(r)
      return
    }
    const link = { bankId: r.bankId, bankText: r.description, bankDate: r.date, pending: r.pending || undefined, lostOn: undefined, guess: r.pending ? t.guess : undefined }
    if (!r.pending && wasPending && t.origin === 'bank' && said !== undefined && cents(said) !== cents(r.amount)) {
      // The amount only now became what you typed (a tip): keep yours, not both.
      const yours = findYours(r)
      if (yours) {
        list = list.filter((x) => x.id !== id)
        change(yours.id, link)
        news.push({ kind: 'yours', id: yours.id, name: yours.description, amount: yours.amount })
        return
      }
    }
    // The bank's amount counts, unless you changed it yourself after the bank last said it.
    const follow = differs && (t.origin !== 'bank' ? wasPending && !r.pending : said === undefined || cents(said) === cents(t.amount))
    if (follow) news.push({ kind: 'amount', id, name: t.description, from: t.amount, amount: r.amount })
    if (wasPending && !r.pending) news.push({ kind: 'final', id, name: t.description, amount: follow ? r.amount : t.amount })
    // The day follows the bank's too, unless you changed it.
    change(id, { ...link, ...(follow ? { amount: r.amount } : {}), ...(t.origin === 'bank' && t.date === (t.bankDate || t.date) ? { date: r.date } : {}) })
  }

  function findYours(r, days = TYPED_DAYS, tip = false) {
    const account = links[r.bankAccount].account
    const near = list.filter((t) => {
      if (t.bankId || t.origin === 'bill' || t.billPayment || Math.sign(t.amount) !== Math.sign(r.amount)) return false
      if (t.account ? lower(t.account) !== lower(account) : !samePlace(t.description, r.description)) return false
      // A row from a bank file is only the same one in the same words.
      if (t.bankText && !sameText(t.bankText, r.description)) return false
      if (tip) return r.pending && r.amount < 0 && t.type !== 'transfer' && cents(t.amount) < cents(r.amount) && t.amount >= r.amount * TIP && apart(t.date, r.date) <= 1
      return cents(t.amount) === cents(r.amount) && apart(t.date, r.date) <= days
    })
    if (tip) return nearest(near.filter((t) => samePlace(t.description, r.description)), r)
    const named = nearest(near.filter((t) => samePlace(t.description, r.description)), r)
    if (named) return named
    // "Dinner" for LUNA CANTINA: only when it's the one that fits, and isn't a place the bank knows by another name.
    const loose = near.filter((t) => apart(t.date, r.date) <= 1 && ![...list, ...report.rows.map((x) => ({ bankText: x.description }))].some((x) => x !== t && x.bankText && samePlace(t.description, x.bankText)))
    return loose.length === 1 ? loose[0] : null
  }

  function tieToYours(r, days) {
    const exact = findYours(r, days)
    const yours = exact ?? (days === 0 ? null : findYours(r, days, true))
    if (!yours) return false
    change(yours.id, { bankId: r.bankId, bankText: r.description, bankDate: r.date, pending: r.pending || undefined, guess: exact ? undefined : true, account: yours.account || links[r.bankAccount].account })
    news.push({ kind: 'yours', id: yours.id, name: yours.description, amount: yours.amount })
    return true
  }

  /**
   * You typed something the bank had already brought in: same place, amount and day. Yours is kept. Were it a
   * second purchase just like it, the bank's row for that one is still to come, and is then added.
   */
  function typedAfter(account) {
    const here = (t) => lower(t.account) === lower(account) && t.type !== 'transfer'
    for (const mine of list.filter((t) => here(t) && !t.bankId && !t.bankText && t.origin !== 'bill' && !t.billPayment)) {
      const theirs = list.find((t) => here(t) && t.origin === 'bank' && t.bankId && !t.billPayment && (t.date === mine.date || t.bankDate === mine.date) && cents(t.amount) === cents(mine.amount) && (samePlace(mine.description, t.bankText) || samePlace(mine.description, t.description)))
      if (!theirs) continue
      list = list.filter((t) => t !== theirs)
      change(mine.id, { bankId: theirs.bankId, bankText: theirs.bankText, bankDate: theirs.bankDate, pending: theirs.pending, category: mine.category || theirs.category, notes: mine.notes || theirs.notes })
      news.push({ kind: 'yours', id: mine.id, name: mine.description, amount: mine.amount })
    }
  }

  function addNew(rows) {
    if (!rows.length) return
    const now = { ...budget, transactions: list }
    const account = links[rows[0].bankAccount].account
    const card = isCardAccount(now, account)
    const byRow = new Map()
    const incoming = rows.map((r) => {
      const t = { date: r.date, description: r.description, category: '', type: r.amount > 0 && !card ? 'income' : 'expense', amount: r.amount, account, notes: '' }
      byRow.set(t, r)
      return t
    })
    const plan = planBankImport(now, incoming, new Set(), { allNew: true })
    const linked = new Map(plan.links.map((l) => [l.id, byRow.get(l.t)]))
    const moves = new Set(plan.moves.map((m) => m.row))
    const order = incoming.map((t, i) => i).filter((i) => !plan.links.some((l) => l.row === i))
    const had = list.length
    const after = addBankTransactions(now, plan, null, null).transactions
    // Names made from the bank's own numbers, so two devices that read the bank at once make the same rows.
    const pairs = new Map()
    const added = after.slice(had).map((t, i) => {
      const r = rows[order[i]]
      const id = `bank-${r.bankId}`
      if (t.pairId) pairs.set(t.pairId, `pair-${r.bankId}`)
      const move = moves.has(order[i])
      const last = move ? null : lastTime(list, r.description)
      const row = { ...t, id, bankId: r.bankId, bankText: r.description, bankDate: r.date, pending: r.pending || undefined, description: last?.description ?? tidyName(r.description) }
      // Money back on a card goes to where it was spent, not to income.
      if (!move && (r.amount < 0 || card)) row.category = last?.category || (r.amount < 0 ? t.category : guessFor(r)) || guessFor(r)
      news.push({ kind: move ? 'move' : 'added', id, name: row.description, amount: row.amount, category: row.category, pending: Boolean(r.pending) })
      return clean(row)
    })
    list = [...after.slice(0, had), ...added].map((t) => {
      const r = linked.get(t.id)
      if (r) news.push({ kind: 'bill', id: t.id, name: t.description, amount: t.amount })
      return clean({ ...t, ...(r ? { bankId: r.bankId, pending: r.pending || undefined } : {}), ...(pairs.has(t.pairId) ? { pairId: pairs.get(t.pairId) } : {}) })
    })
  }

  /** A place you've been to under a name of your own: "GULL COFFEE" is your "Gull Coffee". */
  function guessFor(r) {
    const text = withoutTill(r.description)
    const past = list.filter((t) => t.category && t.type !== 'transfer' && t.amount < 0)
    return (nearest(past.filter((t) => sameText(t.description, text)), r) ?? nearest(past.filter((t) => sharesWord(t.description, text)), r))?.category ?? ''
  }
}

/** Signing in to a bank again can give an account a new number: what's known of the old one goes to the new one. */
export function relink(budget, oldId, newId) {
  const { links, seen } = budget.bankFeed
  const { [oldId]: link, ...others } = links
  if (!link || links[newId]) return budget
  const renamed = (id) => (id.startsWith(`${oldId}/`) ? `${newId}/${id.slice(oldId.length + 1)}` : id)
  return {
    ...budget,
    transactions: budget.transactions.map((t) => (t.bankId ? { ...t, bankId: renamed(t.bankId) } : t)),
    bankFeed: { ...budget.bankFeed, links: { ...others, [newId]: link }, seen: seen.map((s) => (s.account === oldId ? { ...s, id: renamed(s.id), account: newId } : s)) },
  }
}

const nearest = (list, r) => list.reduce((best, t) => (!best || apart(t.date, r.date) < apart(best.date, r.date) ? t : best), null)

/** Leaves out what isn't there, so a transaction looks as it always did. */
const clean = (t) => Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined))

/** Two devices may each have made a transaction for the same bank row: the one you did more with stays. */
function tidyTwins(list) {
  const kept = new Map()
  for (const t of list) {
    if (!t.bankId) continue
    const other = kept.get(t.bankId)
    const weight = (x) => (x.origin !== 'bank' ? 4 : 0) + (x.notes ? 2 : 0) + (x.category ? 1 : 0)
    if (!other || weight(t) > weight(other)) kept.set(t.bankId, t)
  }
  return list.filter((t) => !t.bankId || kept.get(t.bankId) === t)
}

/** What you typed in a linked account that the bank hasn't shown after a week: a slip, or in twice. Yours to check. */
export function notSeen(budget, today) {
  const links = Object.values(budget.bankFeed?.links ?? {})
  return budget.transactions.filter((t) => !t.bankId && links.some((l) => lower(l.account) === lower(t.account) && t.date >= l.from) && daysBetween(t.date, today) >= 7)
}

/** Each linked account's balance: the planner's, without what's still pending, beside the bank's. */
export function compareBalances(budget, report, today) {
  const final = followTransactions({ ...budget, transactions: budget.transactions.filter((t) => !t.pending) }, today)
  return Object.entries(budget.bankFeed?.links ?? {}).flatMap(([id, { account }]) => {
    const theirs = report.accounts.find((a) => a.id === id)
    const ours = final.accounts.list.find((a) => lower(a.name) === lower(account))
    if (!theirs || !ours || ours.balance == null) return []
    const bank = ours.group === 'cards' ? -theirs.balance : theirs.balance
    return [{ account, bank, planner: ours.balance, off: (cents(bank) - cents(ours.balance)) / 100 }]
  })
}
