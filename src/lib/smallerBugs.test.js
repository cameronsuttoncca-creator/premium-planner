// Automatic checks for the smaller bugs from the audit (Step 194). Made-up data only. Run with: npm test

import { describe, expect, it } from 'vitest'
import { appAnnual } from './appReport'
import { applyCheckIn } from './accountsApp'
import { appMoneyView, loansFollowAccounts, saveLoan, seedMoneyPlans, setDebtPlan } from './moneyPlans'
import { debtPayoff } from './financeOverview'
import { emptyBudget, planFor, setPlanned, transactionTotals } from './budget'
import { normalizeCardRewards, rewardsEarned, setCardRates } from './cardRewards'
import { phoneYear, yearMonths } from './reportView'
import { lifeTimeline } from './lifeTimeline'
import { emptyData } from './storage'
import { reviewYear } from './yearReview'
import { searchEverything } from './search'
import { autoMark, resultScore } from './exams'
import { gradeCard, queue, schedule, studyDay } from './flashcards'
import { parseReply } from './aiHelp'

const tx = (date, type, amount, more = {}) => ({ id: `${date}${type}${amount}`, date, type, amount, category: 'Shopping', description: 'Test', account: 'Test Card', notes: '', origin: 'sheet', ...more })

describe('reports', () => {
  it('compares part of a year with the same part of last year', () => {
    const transactions = ['01', '02', '03', '07'].map((m) => tx(`2025-${m}-10`, 'income', 1000)).concat(['01', '02', '03'].map((m) => tx(`2026-${m}-10`, 'income', 1000)), tx('2025-02-01', 'expense', -100), tx('2026-02-01', 'expense', -50))
    const y = appAnnual({ ...emptyBudget(), transactions }, 2026, '2026-03-31')
    expect(y.compare.rows[0].values).toEqual(['$3,000.00', '$3,000.00', '$0.00'])
    expect(phoneYear(y).inShort).toMatch(/earned the same as by this day last year and spent 50% less than by this day last year/)
    // A finished year is compared with the whole year before it.
    const done = appAnnual({ ...emptyBudget(), transactions }, 2026, '2027-02-01')
    expect(done.compare.rows[0].values[1]).toBe('$4,000.00')
    expect(done.toDate).toBeUndefined()
  })
  it('uses your transactions for a copied month you have added to', () => {
    const annual = { year: '2026', months: { columns: ['Oct', 'Nov'], rows: [{ label: 'Total income', values: ['$2,000', '$2,000'] }, { label: 'Total spending', values: ['$900', '$900'] }] } }
    const transactions = [tx('2026-10-02', 'expense', -900), tx('2026-11-02', 'expense', -900), tx('2026-11-03', 'expense', -5000, { origin: 'manual' })]
    const months = yearMonths(appAnnual({ ...emptyBudget(), annual, copiedAt: '2026-12-01T10:00:00Z', transactions }, 2026, '2026-12-14'))
    expect(months[9]).toMatchObject({ spending: 900, copied: true })
    expect(months[10].spending).toBe(5900)
    expect(months[10].copied).toBeUndefined()
  })
  it('leaves moves out of money in and out, and takes refunds off spending', () => {
    expect(transactionTotals([tx('2026-12-01', 'income', 100), tx('2026-12-01', 'expense', -50), tx('2026-12-02', 'expense', 20), tx('2026-12-03', 'transfer', -500), tx('2026-12-03', 'transfer', 500)])).toEqual({ count: 5, moneyIn: 100, moneyOut: 30 })
  })
  it('changing an old month’s plan leaves later months alone', () => {
    const b = setPlanned(emptyBudget(), '2026-01', 'gas', 100, '2026-01')
    const old = setPlanned(b, '2026-01', 'gas', 300, '2026-06')
    expect(['2026-01', '2026-02', '2026-06'].map((m) => planFor(old, m).gas)).toEqual([300, 100, 100])
    // This month's still carries on into the next.
    expect(planFor(setPlanned(b, '2026-06', 'gas', 200, '2026-06'), '2026-07').gas).toBe(200)
  })
  it('dates a project by your own day, and counts refunds in the year in review', () => {
    const late = new Date(2026, 11, 31, 21, 0).toISOString()
    const data = { ...emptyData(), projects: [{ id: 'p', name: 'Test', completed: true, completedAt: late }] }
    expect(lifeTimeline(data, '2027-01-05').find((e) => e.id === 'project:p').date).toBe('2026-12-31')
    const budget = { ...emptyBudget(), transactions: [tx('2026-03-01', 'expense', -100), tx('2026-03-02', 'expense', 40)] }
    expect(reviewYear({ ...emptyData(), budget }, 2026, '2026-12-01').money.spent).toBe(60)
  })
})

describe('debt', () => {
  const today = '2026-12-14'
  const acct = (id, name, balance) => ({ id, name, group: 'loans', balance, institution: 'Test Lender', type: 'Loan', closed: false })
  const start = (loans, list) => loans.reduce((b, l) => saveLoan(b, null, l, today).budget, { ...emptyBudget(), accounts: { totals: [], list }, moneyPlans: { goals: [], debt: { loans: [], extra: 0, details: {} }, holdings: [], invest: {}, rotation: {} } })
  const loan = (name, balance, more) => ({ name, lender: 'Test Lender', balance, apr: 6, minimum: 200, ...more })

  it('draws the chart from the same plan as the figures', () => {
    let b = start([loan('One', 3000), loan('Two', 5000, { apr: 9, promoEnd: '2027-06' })], [])
    b = setDebtPlan(b, { extra: 150 }, today)
    const { debt } = appMoneyView(b, today)
    const chart = debtPayoff(debt, today)
    expect(String(chart.months.length)).toBe(debt.summary.monthsLeft)
    expect(chart.months[0].total).toBe(8000)
    expect(chart.paidOff.at(-1).label).toBe(debt.summary.debtFreeDate)
    expect(chart.paidOff.map((p) => p.label).sort()).toEqual(debt.debts.map((d) => d.payoffDate).sort())
  })
  it('a check-in on a loan account updates the payoff plan', () => {
    const b = start([loan('Test Car', 8000)], [acct('a', 'Test Car', -8000)])
    const next = loansFollowAccounts(applyCheckIn(b, { a: 5000 }, today), ['a'], today)
    expect(seedMoneyPlans(next, today).debt.loans[0].balance).toBe(5000)
    expect(appMoneyView(next, today).debt.summary.totalDebt).toBe(5000)
    // Left out of the check-in: nothing changes.
    expect(loansFollowAccounts(next, [], today)).toBe(next)
  })
  it('leaves debts alone when several share one account', () => {
    const b = start([loan('Group A', 1000), loan('Group B', 2000)], [acct('a', 'Test Lender Loans', -3000)])
    expect(loansFollowAccounts(applyCheckIn(b, { a: 2500 }, today), ['a'], today).moneyPlans.debt.loans.map((l) => l.balance)).toEqual([1000, 2000])
  })
})

describe('card rewards', () => {
  const none = normalizeCardRewards(null)
  const earned = (list, names, saved = none, others = []) => rewardsEarned(list, names, saved, '2026-12-16', others)
  it('takes a refund off, however it was recorded, and frees up the limit', () => {
    const card = 'Blue Cash Everyday'
    const buy = (date, amount) => tx(date, 'expense', amount, { category: 'Groceries', account: card })
    expect(earned([buy('2026-03-01', -100), buy('2026-03-02', 100)], [card]).total).toBe(0)
    const over = earned([buy('2026-03-01', -6200), buy('2026-03-02', 300)], [card])
    expect(over.total).toBe(177) // the same as spending $5,900 at 3%
    expect(over.limits.find((l) => l.key === 'groceries').used).toBe(5900)
  })
  it('keeps a limit when you type your own rate', () => {
    const card = 'Blue Cash Everyday'
    const r = earned([tx('2026-03-01', 'expense', -7000, { category: 'Groceries', account: card })], [card], setCardRates(none, card, { groceries: 4 }))
    expect(r.total).toBe(250) // $6,000 at 4%, $1,000 at 1%
  })
  it('never counts another account, or guesses between two cards', () => {
    const at = (account) => [tx('2026-03-01', 'expense', -100, { account })]
    expect(earned(at('Test Bank Quicksilver Savings'), ['Quicksilver'], none, ['Test Bank Quicksilver Savings']).total).toBe(0)
    expect(earned(at('Test Bank'), ['Test Bank Quicksilver', 'Test Bank Savor']).total).toBe(0)
    expect(earned(at('Quicksilver'), ['Test Bank Quicksilver', 'Test Bank Savor']).total).toBe(1.5)
  })
})

describe('search', () => {
  it('finds projects, trip plans, the journal, health notes, recipe steps, groceries and moments', () => {
    const data = {
      ...emptyData(),
      projects: [{ id: 'p1', name: 'Zebra shed' }],
      travel: { trips: [{ id: 't', name: 'Test trip', itinerary: { days: { '2026-05-01': [{ text: 'Zebra tour' }] } } }], stops: [{ id: 's', trip: 'Old trip', city: 'Test City', highlights: 'zebras' }], experiences: [{ id: 'e', name: 'Zebra ride' }] },
      health: { entries: [{ date: '2026-05-02', notes: 'zebra dream' }] },
      recipes: { items: [{ id: 'r', name: 'Test cake', ingredients: [], steps: ['Draw a zebra'] }], grocery: [{ id: 'g', text: 'zebra pasta' }] },
      moments: [{ id: 'm', title: 'Saw a zebra', date: '2026-05-03' }],
    }
    const found = searchEverything(data, 'zebra')
    expect(found.map((g) => [g.id, g.items.length])).toEqual([['projects', 1], ['trips', 1], ['journal', 2], ['recipes', 1], ['groceries', 1], ['health', 1], ['moments', 1]])
    expect(found[0].items[0].view).toBe('project:p1')
  })
})

describe('Learning', () => {
  const result = (right, n) => ({ items: Array.from({ length: n }, (_, i) => ({ correct: i < right })) })
  it('does not round a fail up to a pass', () => {
    expect([resultScore(result(16, 23)), resultScore(result(7, 10)), resultScore(result(17, 23))]).toEqual([69, 70, 74])
  })
  it('accepts thousands commas, and a hair either side of 0', () => {
    const calc = (answer, tolerance = null) => ({ type: 'calc', answer, tolerance })
    expect([autoMark(calc(1000), '1,000'), autoMark(calc(0), '0.005'), autoMark(calc(0), '0.5'), autoMark(calc(15), '1,5'), autoMark(calc(0, 0), '0.005')]).toEqual([true, true, false, false, false])
  })
  it('the study day ends at 4 am, not midnight', () => {
    expect([studyDay(new Date(2026, 11, 24, 0, 1)), studyDay(new Date(2026, 11, 24, 4, 0)), studyDay(new Date(2027, 0, 1, 3, 59))]).toEqual(['2026-12-23', '2026-12-24', '2026-12-31'])
    const l = { cards: [{ id: 'c', state: 'new', ease: 2.5, interval: 0, reps: 0, lapses: 0, history: [] }] }
    const after = gradeCard(l, 'c', 'good', new Date(2026, 11, 23, 23, 59))
    expect(queue(after, {}, new Date(2026, 11, 24, 0, 1))).toEqual([])
    expect(queue(after, {}, new Date(2026, 11, 24, 8, 0)).length).toBe(1)
  })
  it('gives credit for a card you still knew late', () => {
    const card = { state: 'review', interval: 10, ease: 2.5, lapses: 0, due: '2026-10-01' }
    const days = (grade, today) => schedule(card, grade, today).interval
    expect([days('good', '2026-10-01'), days('good', '2026-10-21'), days('hard', '2026-10-21')]).toEqual([25, 50, 12])
    expect(days('easy', '2026-10-21')).toBeGreaterThan(days('good', '2026-10-21'))
  })
  it('reads a plain list, and an answer given in its own words', () => {
    const q = { type: 'mcq', prompt: 'One and one?', choices: ['1', '2', '3', '4'], answer: '2' }
    const read = (text) => parseReply('questions', text)
    expect(read(`Here you go: ${JSON.stringify([q])}`).items[0].answer).toBe(1)
    expect(read(JSON.stringify([q, { ...q, answer: 2 }, { ...q, answer: 'A' }])).items.map((x) => x.answer)).toEqual([1, 2, 0])
    expect(read(`See [1]: ${JSON.stringify({ questions: [q] })}`).items.length).toBe(1)
  })
})
