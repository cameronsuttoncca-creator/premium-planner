// What adding a bank's file would do (Step 102, reworked in Step 180), so nothing is counted twice:
//
//   - A row that's already in the app is skipped.
//   - A row for a bill you already marked paid is linked to that payment instead of added.
//   - Money moved between your own accounts (transfers and card payments) is added as a move, so it
//     counts as neither income nor spending. When the other account's half is already in the app the
//     two become one linked move.
//
// The last two are shown for you to check before anything is added; `ordinary` holds the row numbers
// you said are not a match. Each row keeps the bank's own words (bankText), so the same row is
// recognised in a later file even after you rename it (bankDate: the bank's day, when it's another one).

import { bankLink } from './bankFeed/saved'
import { payBill } from './bills'
import { daysBetween } from './dates'
import { makeId } from './tasks'
import { guessCategory, makeTransaction, needsCategory, billTransaction, billTxId, placeKey } from './transactions'

const cents = (n) => Math.round(n * 100)
const lower = (s) => String(s ?? '').trim().toLowerCase()
const apart = (a, b) => Math.abs(daysBetween(a, b))
/** The bank may post a bill payment some days before or after the day you marked it paid. */
const BILL_DAYS = 5
/** The two halves of a move usually reach their accounts within three days. */
const MOVE_DAYS = 3

// ---------- Reading a bank's words ----------

const digits = (s) => String(s ?? '').replace(/[^0-9]+/g, ' ').trim()

/** The same place in the same words. Numbers must agree when both have them: check 1001 isn't check 1002. */
export function sameText(a, b) {
  if (lower(a) === lower(b)) return true
  if (placeKey(a) !== placeKey(b)) return false
  const [x, y] = [digits(a), digits(b)]
  return !x || !y || x === y
}

const PLAIN_WORDS = new Set(['payment', 'payments', 'pay', 'pmt', 'pymt', 'bill', 'bills', 'autopay', 'auto', 'online', 'the', 'and', 'inc', 'llc', 'company', 'card', 'debit', 'credit', 'ach', 'web', 'purchase', 'service', 'services'])
const wordsOf = (s) => placeKey(s).split(' ').filter((w) => w.length >= 3 && !PLAIN_WORDS.has(w))

/** Do a bill's name and the bank's words share a word ("Electric" and "CITY ELEC CO")? */
export function sharesWord(a, b) {
  const theirs = wordsOf(b)
  return wordsOf(a).some((w) => theirs.some((v) => v === w || (Math.min(v.length, w.length) >= 4 && (v.startsWith(w) || w.startsWith(v)))))
}

const PERSON = /zelle|venmo|cash ?app|paypal|western union/
const MOVE = /\b(transfer|xfer|tfr|trnsfr)\b|\b(to|from) (my )?(savings|checking|money market|brokerage)\b/
const PAYS = /payment|pymt|\bpmt\b|autopay|auto pay|e ?pay\b|crcardpmt/
const CARD = /\bcard\b|cardmember|crcardpmt|capital one|\bamex\b|american express|discover|synchrony|barclaycard|\bciti\b/

const accountOf = (budget, name) => (name ? (budget.accounts?.list ?? []).find((a) => lower(a.name) === lower(name)) : null)
export const isCardAccount = (budget, name) => accountOf(budget, name)?.group === 'cards'

/** Does the bank's own wording say this is a move? Returns the kind of move, or null. */
function moveWording(budget, t) {
  const words = placeKey(t.description)
  if (PERSON.test(words)) return null
  if (PAYS.test(words)) {
    // Money into a card, or the card's own "Payment, thank you".
    if (t.amount > 0 && (isCardAccount(budget, t.account) || /thank you/.test(words))) return 'Credit Card Payment'
    const cards = (budget.accounts?.list ?? []).filter((a) => a.group === 'cards')
    if (t.amount < 0 && !isCardAccount(budget, t.account) && (CARD.test(words) || cards.some((c) => sharesWord(c.name, words)))) return 'Credit Card Payment'
  }
  return MOVE.test(words) ? 'Account Transfer' : null
}

// ---------- The plan ----------

/**
 * What adding a bank file would do. Returns {
 *   fresh     rows to add (moves have type 'transfer'; `pairWith` is the id of the other half),
 *   already   how many are in the app already,
 *   links     [{ row, t, id, name }] rows that are a bill payment already in the app,
 *   moves     [{ row, t, other }] the moves among `fresh` (`other`: the other account, when known),
 *   known     [{ id, bankText, bankDate }] rows already in the app that didn't have the bank's words yet,
 *   guessed, missing
 * }
 * `allNew`: these rows are known not to be in the app yet (the bank feed goes by the bank's own numbers), so two
 * that look alike are two.
 */
export function planBankImport(budget, incoming, ordinary = new Set(), { allNew = false } = {}) {
  const used = new Set()
  const done = new Map() // row number → what it is
  const links = []
  const known = []
  const byAmount = new Map()
  for (const x of budget.transactions) {
    const k = cents(x.amount)
    if (!byAmount.has(k)) byAmount.set(k, [])
    byAmount.get(k).push(x)
  }
  /** The closest unused transaction of this amount, within `days`, that passes the test. */
  const nearest = (amount, date, days, test, dateOf = (x) => x.date) => {
    let best = null
    for (const x of byAmount.get(cents(amount)) ?? []) {
      if (used.has(x.id) || !test(x)) continue
      const d = apart(dateOf(x), date)
      if (d <= days && (!best || d < best.d)) best = { x, d }
    }
    return best?.x ?? null
  }
  const remember = (x, t) => {
    used.add(x.id)
    if (!x.bankText && t.description) known.push({ id: x.id, bankText: t.description, bankDate: t.date })
  }

  // 1. The same row, already in the app. All rows first, so nothing below takes their match.
  if (!allNew) incoming.forEach((t, row) => {
    const x = nearest(t.amount, t.date, 0, (o) => sameText(o.bankText || o.description, t.description), (o) => o.bankDate || o.date)
    if (!x) return
    remember(x, t)
    done.set(row, 'already')
  })

  // 2. One half of a move you entered yourself: that account's half is already there.
  if (!allNew) incoming.forEach((t, row) => {
    if (done.has(row) || !t.account) return
    const x = nearest(t.amount, t.date, MOVE_DAYS, (o) => o.type === 'transfer' && !o.bankText && o.origin !== 'bank' && lower(o.account) === lower(t.account))
    if (!x) return
    remember(x, t)
    done.set(row, 'already')
  })

  // 3. Bills already marked paid: those that share a word first, then by amount and date alone
  // (unless you've used the place before for something else).
  for (const byName of [true, false]) {
    incoming.forEach((t, row) => {
      if (done.has(row) || ordinary.has(row) || t.amount >= 0) return
      const place = guessCategory(budget.transactions, t.description)
      const x = nearest(t.amount, t.date, BILL_DAYS, (o) => {
        if (o.origin !== 'bill' || o.bankText || (o.account && t.account && lower(o.account) !== lower(t.account))) return false
        return byName ? sharesWord(o.description, t.description) : !place || lower(place.category) === lower(o.category)
      })
      if (!x) return
      used.add(x.id)
      links.push({ row, t, id: x.id, name: x.description, date: x.date })
      done.set(row, 'link')
    })
  }

  // 4. Everything else is added: as a move, or as spending or income.
  const fresh = []
  const moves = []
  let guessed = 0
  incoming.forEach((t, row) => {
    if (done.has(row)) return
    const kept = { ...t, bankText: t.description }
    if (!ordinary.has(row)) {
      const wording = moveWording(budget, t)
      // The other account's half: the opposite amount, in a different account, not linked yet. Without
      // move wording on either side, only two bank rows count, never something you typed yourself.
      const other = t.account
        ? nearest(-t.amount, t.date, MOVE_DAYS, (o) => {
            if (o.pairId || !o.account || lower(o.account) === lower(t.account)) return false
            if (o.type === 'transfer') return true
            if (o.origin !== 'bank') return false
            return Boolean(wording) || Boolean(moveWording(budget, { ...o, description: o.bankText || o.description })) || !(o.type === 'expense' && o.amount > 0)
          })
        : null
      if (wording || other) {
        if (other) used.add(other.id)
        const card = [t.account, other?.account].some((a) => isCardAccount(budget, a)) || wording === 'Credit Card Payment'
        const move = { ...kept, type: 'transfer', category: card ? 'Credit Card Payment' : 'Account Transfer', ...(other && t.amount < 0 ? { toAccount: other.account } : {}) }
        // A spreadsheet row can't be linked: the next read would put it back as it was.
        fresh.push(other && other.origin !== 'sheet' ? { ...move, pairWith: other.id } : move)
        moves.push({ row, t, other: other?.account ?? null })
        return
      }
    }
    // Batch 1 (item 14): store rules are retired; the last time you used the place fills it.
    const g = t.amount < 0 ? guessCategory(budget.transactions, t.description) : null
    if (g) guessed++
    fresh.push({ ...kept, category: g?.category ?? (t.amount > 0 ? 'Income' : '') })
  })
  links.sort((a, b) => a.row - b.row)
  return { fresh, already: incoming.length - links.length - fresh.length, links, moves, known, guessed, missing: needsCategory(fresh).length }
}

/** Add what a plan says and remember the file's layout. */
export function addBankTransactions(budget, plan, layoutKey, layout) {
  const changes = new Map()
  for (const k of plan.known ?? []) changes.set(k.id, { bankText: k.bankText, bankDate: k.bankDate })
  for (const l of plan.links ?? []) changes.set(l.id, { bankText: l.t.description, bankDate: l.t.date, account: l.t.account })
  const added = plan.fresh.map(({ pairWith, ...t }) => {
    const row = { ...t, id: makeId(), origin: 'bank' }
    if (!pairWith) return row
    const pairId = makeId()
    changes.set(pairWith, { type: 'transfer', category: t.category, pairId, ...(t.amount > 0 ? { toAccount: t.account } : {}) })
    return { ...row, pairId }
  })
  return {
    ...budget,
    transactions: [
      ...budget.transactions.map((x) => {
        const c = changes.get(x.id)
        return c ? { ...x, ...c, account: x.account || c.account || '' } : x
      }),
      ...added,
    ],
    bankMaps: layoutKey ? { ...budget.bankMaps, [layoutKey]: layout } : budget.bankMaps,
  }
}

// ---------- Paying a bill that the bank file already brought in ----------

/**
 * Add a bill's payment to the transactions, once: when the bank's row for it is already there (same
 * amount, within a few days, sharing a word with the bill's name), that row becomes the payment.
 */
export function addBillPayment(budget, bill, payment, categoryName = '') {
  const t = billTransaction(bill, payment, categoryName)
  if (!t || budget.transactions.some((x) => x.id === t.id || x.billPayment === payment.id)) return budget
  const match = budget.transactions
    .filter(
      (x) =>
        x.origin === 'bank' &&
        x.type === 'expense' &&
        !x.billPayment &&
        cents(x.amount) === cents(t.amount) &&
        apart(x.date, t.date) <= BILL_DAYS &&
        (!x.account || !t.account || lower(x.account) === lower(t.account)) &&
        (sharesWord(bill.name, x.bankText || x.description) || sharesWord(bill.name, x.description)),
    )
    .sort((a, b) => apart(a.date, t.date) - apart(b.date, t.date))[0]
  if (!match) return { ...budget, transactions: [...budget.transactions, t] }
  return { ...budget, transactions: budget.transactions.map((x) => (x === match ? { ...x, type: 'bill', category: x.category || t.category, billPayment: payment.id } : x)) }
}

/**
 * Mark a bill paid, in all of the planner's data. pay = { amount, date, account }, all optional. When money is kept
 * in the app its payment is also added to Transactions, in the bill's budget category (Step 102). Never two
 * transactions for one payment (Step 180: also when a bank file brought it in first).
 */
export function payBillIn(data, id, pay, today, now = new Date()) {
  const bill = data.bills.find((b) => b.id === id)
  if (!bill) return data
  const paid = payBill(bill, today, now, pay)
  const next = { ...data, bills: data.bills.map((b) => (b.id === id ? paid : b)) }
  const payment = paid.payments.length > bill.payments.length ? paid.payments.at(-1) : null
  if (data.settings.moneySource !== 'app' || !payment) return next
  const category = data.budget.categories.find((c) => c.id === bill.budgetCategory)?.name ?? ''
  return { ...next, budget: addBillPayment(data.budget, bill, payment, category) }
}

/** Undo a bill's payment: what the app added goes; a bank row goes back to ordinary spending. */
export function undoBillPayment(budget, paymentId) {
  const added = billTxId(paymentId)
  return {
    ...budget,
    transactions: budget.transactions.flatMap((x) => {
      if (x.billPayment === paymentId) return [{ ...x, type: 'expense', billPayment: '' }]
      if (x.id !== added) return [x]
      // Linked to a row of a bank file: the money did leave the account, so that row stays.
      return x.bankText ? [{ ...makeTransaction({ ...x, id: makeId(), type: 'expense', description: x.bankText }, 'bank'), bankText: x.bankText, bankDate: x.bankDate, ...bankLink(x) }] : []
    }),
  }
}
