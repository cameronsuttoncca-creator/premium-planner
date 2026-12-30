// The bank feed with a made-up bank, to try on the Bank feed page (Step 276). It runs on a made-up planner of its
// own, kept only while the page is open: nothing here reads or changes your data.

import { addBillPayment } from '../bankImport'
import { addTransaction } from '../transactions'
import { takeReport } from './desk'
import { bankSays, dayNo, DAYS, madeUpBudget, ZONE } from './madeUpBank'
import { readReport } from './report'

/** What each day is for, and what to look at. */
export const STORY = [
  ['The bank’s first report', 'Link the three accounts, and a payday, a coffee and the groceries come in. You had typed the groceries yourself, so they’re matched.'],
  ['A dinner and a hotel hold, both pending', 'Give the dinner a category, and see if it stays when the tip comes.'],
  ['The coffee is final, under a new number', 'It’s still one coffee. The gas station holds $1 until it knows the price.'],
  ['The tip arrives, and two fares look the same', 'You did ride twice, so both stay. You also mark the electric bill paid today.'],
  ['The electric bill, and the real price of the gas', 'The bank’s payment is matched to the bill you marked paid.'],
  ['Money leaves for savings', 'It’s a move between your own accounts, so it isn’t spending.'],
  ['One bank wants you to sign in again', 'It says so here, and the other two accounts keep coming in.'],
  ['The card payment leaves checking', 'That’s a move too. Savings still can’t be reached.'],
  ['Savings catches up', 'Both halves of each move are found. A sandwich you typed on March 2 never showed up at the bank, so it asks.'],
  ['The hotel hold was never charged', 'It’s taken out by itself. A new shop needs a category.'],
  ['A quiet day', 'The bank sent the same report again, so nothing was added.'],
  ['Everything is final', 'That was the last day. Start over to try it another way.'],
]
export const LAST_DAY = DAYS

const reportOn = (n) => readReport(bankSays(n), { zone: ZONE, today: dayNo(n) })
export const practiceDay = dayNo

/** Reads the day's report again, after you linked an account. */
export const readAgain = (budget, n) => takeReport(budget, reportOn(n), dayNo(n))

export function startPractice() {
  let b = madeUpBudget()
  b = { ...b, bankFeed: { ...b.bankFeed, on: true, links: {} } }
  b = addTransaction(b, { type: 'expense', amount: 64.12, description: 'Fresh Fields', category: 'Groceries', account: 'Harbor Card', date: dayNo(1) })
  return { n: 1, budget: readAgain(b, 1) }
}

export function nextDay({ n, budget }) {
  if (n >= DAYS) return { n, budget }
  let b = readAgain(budget, n + 1)
  if (n + 1 === 2) b = addTransaction(b, { type: 'expense', amount: 12, description: 'Corner Sandwiches', category: 'Eating out', account: 'Harbor Card', date: dayNo(2) })
  if (n + 1 === 4) b = addBillPayment(b, { name: 'City Electric' }, { id: 'march', paidOn: dayNo(4), amount: 88.2, account: 'Checking' }, 'Utilities')
  return { n: n + 1, budget: b }
}
