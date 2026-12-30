// A made-up bank and a made-up planner. Every name, number and amount here is invented.
//
// The bank answers in SimpleFIN's form. Its twelve days hold the things real banks do: charges that are
// pending first and come back under a new number, tips, a hold that's never charged, two fares alike on
// one day, moves seen from both sides, and a bank that needs you to sign in again.

import { emptyBudget, normalizeBudget } from '../src/lib/budget'
import { addBillPayment } from '../src/lib/bankImport'
import { addTransaction, deleteTransaction, editTransaction } from '../src/lib/transactions'

export const ZONE = 'America/Chicago'
export const FIRST_DAY = '2027-03-01'
export const DAYS = 12
export const dayNo = (n) => `2027-03-${String(n).padStart(2, '0')}`
const noon = (n) => Date.parse(`${dayNo(n)}T18:00:00Z`) / 1000

export const ACCOUNTS = [
  { id: 'ACT-checking', conn: 'CON-harbor', name: 'Everyday Checking (1001)', planner: 'Checking', opening: 2400 },
  { id: 'ACT-savings', conn: 'CON-pine', name: 'Pine Savings (2002)', planner: 'Savings', opening: 5000 },
  { id: 'ACT-card', conn: 'CON-harbor', name: 'Harbor Card (3003)', planner: 'Harbor Card', opening: -310.4 },
]
const BANKS = { 'CON-harbor': 'Harbor Bank', 'CON-pine': 'Pine Credit Union' }

// [account, day bought, words, amount, { pend: day first seen as pending, hold: amount while pending, post: day it's final (null: never), last: last day a never-charged one is listed, same: keeps its number }]
const STORY = [
  ['ACT-checking', 1, 'NORTHWIND PAYROLL DIR DEP', 1850, { post: 1 }],
  ['ACT-card', 1, 'FRESH FIELDS MKT #0231', -64.12, { post: 1 }],
  ['ACT-card', 1, 'SQ *GULL COFFEE', -5.75, { pend: 1, post: 3 }],
  ['ACT-card', 2, 'TST* LUNA CANTINA', -50.4, { pend: 2, hold: -42, post: 4 }],
  ['ACT-card', 2, 'SEASIDE INN HOLD', -150, { pend: 2, post: null, last: 5 }],
  ['ACT-card', 3, 'QUIK FUEL 1187', -38.16, { pend: 3, hold: -1, post: 5 }],
  ['ACT-card', 4, 'METRO FARE', -2.5, { post: 4 }],
  ['ACT-card', 4, 'METRO FARE', -2.5, { post: 4 }],
  ['ACT-checking', 5, 'CITY ELEC CO AUTOPAY', -88.2, { post: 5 }],
  ['ACT-checking', 6, 'ONLINE TRANSFER TO PINE CU', -200, { post: 6 }],
  ['ACT-savings', 7, 'ACH DEPOSIT HARBOR BANK', 200, { post: 7 }],
  ['ACT-card', 7, 'SQ *GULL COFFEE', -5.75, { pend: 7, post: 8, same: true }],
  ['ACT-checking', 8, 'HARBOR CARD AUTOPAY PYMT', -120, { post: 8 }],
  ['ACT-card', 8, 'PAYMENT THANK YOU', 120, { post: 9 }],
  ['ACT-card', 9, 'COBBLER LANE SHOES', 25, { post: 9 }],
  ['ACT-card', 10, 'ZEPHYR & CO 88213', -31, { pend: 10, post: 12 }],
  ['ACT-savings', 10, 'INTEREST PAID', 1.12, { post: 10 }],
].map(([account, day, words, amount, o], i) => ({ account, day, words, amount, ...o, id: `TRN-${100 + i}` }))

/** The days Pine Credit Union wants you to sign in again. */
export const BROKEN = [7, 8]

/** What the service would send on a day, for the last `back` days. */
export function bankSays(n) {
  const broken = BROKEN.includes(n)
  const upTo = (account) => (broken && account.conn === 'CON-pine' ? BROKEN[0] - 1 : n)
  return {
    errors: [],
    errlist: broken ? [{ code: 'con.auth', msg: 'Pine Credit Union needs you to sign in again.', conn_id: 'CON-pine' }] : [],
    connections: Object.entries(BANKS).map(([conn_id, name]) => ({ conn_id, name, org_id: conn_id.replace('CON', 'ORG') })),
    accounts: ACCOUNTS.map((a) => {
      const day = upTo(a)
      const mine = STORY.filter((s) => s.account === a.id)
      const final = mine.filter((s) => s.post && s.post <= day)
      const waiting = mine.filter((s) => s.pend && s.pend <= day && (s.post ? s.post > day : s.last >= day))
      return {
        id: a.id,
        conn_id: a.conn,
        name: a.name,
        currency: 'USD',
        balance: (a.opening + final.reduce((sum, s) => sum + s.amount, 0)).toFixed(2),
        'balance-date': noon(day),
        transactions: [
          ...final.map((s) => ({ id: s.id, posted: noon(s.post), transacted_at: noon(s.day), amount: s.amount.toFixed(2), description: s.words })),
          ...waiting.map((s) => ({ id: s.same ? s.id : `${s.id}-P`, posted: 0, transacted_at: noon(s.day), amount: (s.hold ?? s.amount).toFixed(2), description: s.words, pending: true })),
        ],
      }
    }),
  }
}

/** The planner on the day the feed starts: accounts, a few weeks of spending, and the three accounts linked. */
export function madeUpBudget() {
  const past = [
    ['2027-02-12', 'Gull Coffee', 'Eating out', -5.25],
    ['2027-02-15', 'Fresh Fields', 'Groceries', -58.9],
    ['2027-02-18', 'Quik Fuel', 'Gas', -35.02],
    ['2027-02-20', 'Metro Fare', 'Transport', -2.5],
    ['2027-02-22', 'Cobbler Lane', 'Shopping', -74],
  ].map(([date, description, category, amount], i) => ({ id: `past-${i}`, date, description, category, amount, type: 'expense', account: 'Harbor Card', origin: 'manual' }))
  const list = ACCOUNTS.map((a) => {
    const group = a.id === 'ACT-card' ? 'cards' : 'cash'
    const balance = Math.abs(a.opening)
    return { id: a.planner, name: a.planner, group, balance, start: { balance, on: '2027-02-28', seen: [] } }
  })
  const budget = normalizeBudget({ ...emptyBudget(), accounts: { totals: [], cardOfMonth: null, list }, transactions: past })
  return { ...budget, bankFeed: { links: Object.fromEntries(ACCOUNTS.map((a) => [a.id, { account: a.planner, from: FIRST_DAY }])), seen: [] } }
}

const find = (b, test) => b.transactions.find(test)
/** What you do in the planner yourself, after that day's report came in: day → [what it is, the change]. */
export const YOU = {
  0: ['You typed the groceries yourself', (b) => addTransaction(b, { type: 'expense', amount: 64.12, description: 'Fresh Fields', category: 'Groceries', account: 'Harbor Card', date: dayNo(1) })],
  2: ['You renamed Luna Cantina and gave it a category', (b) => {
    const t = find(b, (x) => /luna/i.test(x.bankText ?? ''))
    const next = editTransaction(b, t.id, { description: 'Dinner with Sam', category: 'Eating out' })
    // The planner's own editing knows nothing of the feed's fields yet: they are put back here.
    return { ...next, transactions: next.transactions.map((x) => (x.id === t.id ? { ...x, bankId: t.bankId, pending: t.pending } : x)) }
  }],
  4: ['You marked the electric bill paid', (b) => addBillPayment(b, { name: 'City Electric' }, { id: 'march', paidOn: dayNo(4), amount: 88.2, account: 'Checking' }, 'Utilities')],
  7: ['You deleted the second coffee', (b) => deleteTransaction(b, find(b, (x) => /gull/i.test(x.bankText ?? '') && x.date === dayNo(7)).id)],
}
