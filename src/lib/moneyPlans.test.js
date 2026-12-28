import { describe, expect, it } from 'vitest'
import {
  addToGoal,
  appMoneyView,
  deleteGoal,
  normalizeMoneyPlans,
  parseMonthText,
  saveGoal,
  setInvestDetails,
  saveHolding,
  deleteLoan,
  saveLoan,
  seedMoneyPlans,
  setDebtPlan,
  setRotation,
  simulatePayoff,
  takeSheetDebts,
  payoffMilestones,
  setCardRewards,
  rewardsShown,
} from './moneyPlans'
import { emptyBudget, normalizeBudget } from './budget'

const TODAY = '2026-12-14'
const acct = (id, name, group, balance, extra = {}) => ({ id, name, group, balance, institution: 'Test Bank', type: group, updatedOn: TODAY, closed: false, ...extra })
const budgetWith = (list, more = {}) => ({ accounts: { totals: [], list, cardOfMonth: null }, overview: null, ...more })

describe('money plans (Step 104)', () => {
  it('reads month words and dates', () => {
    expect(parseMonthText('Jun 2027')).toBe('2027-06')
    expect(parseMonthText('June 2027')).toBe('2027-06')
    expect(parseMonthText('2027-06-30')).toBe('2027-06')
    expect(parseMonthText('6/30/2027')).toBe('2027-06')
    expect(parseMonthText('soon')).toBeNull()
  })

  it('starts from what was copied from the spreadsheet, matching by account name', () => {
    const b = budgetWith([acct('s', 'Test Savings', 'cash', 900), acct('c', 'Test Card', 'cards', 500), acct('r', 'Test Roth', 'investments', 3000)], {
      goals: { items: [{ name: 'Emergency', account: 'test savings', target: 1000, targetDate: 'Jun 2027', monthly: 50 }, { name: 'Trip', account: null, target: 2000, current: 300 }] },
      debt: { summary: { strategy: 'Snowball', extraPayment: 25 }, debts: [{ name: 'Test Card', apr: 20, minimum: 30 }] },
      investments: { accounts: [{ name: 'Test Roth', contributions: 600 }], holdings: [{ account: 'Test Roth', ticker: 'VTI', name: 'Total', shares: 2 }] },
      overview: { cards: [], cardOfMonth: 'Test Card' },
    })
    const p = seedMoneyPlans(b, TODAY)
    expect(p.goals.map((g) => [g.id, g.accountId, g.saved, g.targetMonth])).toEqual([
      ['seed-goal-0', 's', 0, '2027-06'],
      ['seed-goal-1', null, 300, null],
    ])
    expect(p.debt).toMatchObject({ strategy: 'snowball', extra: 25, details: { c: { apr: 20, minimum: 30, promoEnd: null, include: true } } })
    // Step 107: the debt list is the spreadsheet's (cards left out); here it only has a card, so it falls back to loan accounts (none).
    expect(p.debt.loans).toEqual([])
    expect(p.invest.r.contributions).toBe(600)
    expect(p.holdings).toEqual([{ id: 'seed-holding-0', accountId: 'r', ticker: 'VTI', name: 'Total', shares: 2 }])
    expect(p.rotation).toEqual({ 12: 'Test Card' })
    // Same ids every time until something is saved.
    expect(seedMoneyPlans(b, TODAY).goals[0].id).toBe('seed-goal-0')
  })

  it('goals follow their account; goals with no account take money added by hand', () => {
    let b = budgetWith([acct('s', 'Test Savings', 'cash', 600)])
    b = saveGoal(b, null, { name: 'Emergency', target: 1000, targetMonth: '2027-04', accountId: 's', monthly: 100 }, TODAY).budget
    b = saveGoal(b, null, { name: 'Trip', target: 500, monthly: '' }, TODAY).budget
    expect(saveGoal(b, null, { name: 'trip', target: 5 }, TODAY).error).toMatch(/already have a goal/)
    expect(saveGoal(b, null, { name: 'X', target: 0 }, TODAY).error).toMatch(/target/)
    const trip = b.moneyPlans.goals.find((g) => g.name === 'Trip')
    b = addToGoal(b, trip.id, 150, TODAY)
    b = addToGoal(b, trip.id, -500, TODAY) // never below $0
    b = addToGoal(b, trip.id, 40, TODAY)
    const v = appMoneyView(b, TODAY).goals
    const em = v.items.find((g) => g.name === 'Emergency')
    // $400 to go in 4 months (Dec → Apr) is $100 a month: on track, reached Apr 2027.
    expect([em.current, em.percent, em.needed, em.estimate, em.status, em.account]).toEqual([600, 60, 100, 'Apr 2027', 'On track', 'Test Savings'])
    expect(v.items.find((g) => g.name === 'Trip')).toMatchObject({ current: 40, status: 'Not funded', manual: true })
    expect([v.target, v.saved]).toEqual([1500, 640])
    // A check-in that lowers the balance makes it fall behind.
    b.accounts.list[0].balance = 300
    expect(appMoneyView(b, TODAY).goals.items[0].status).toBe('Behind')
    b = deleteGoal(b, trip.id, TODAY)
    expect(b.moneyPlans.goals.map((g) => g.name)).toEqual(['Emergency'])
  })

  it('pays debts in order, rolls freed-up money on, and shows what extra saves', () => {
    // An empty debt list saved already (otherwise the loan account itself is copied in as a debt).
    let b = budgetWith([acct('n', 'Test Nelnet Loans', 'loans', 9999, { institution: 'Test Nelnet' })], {
      moneyPlans: normalizeMoneyPlans({ debt: { loans: [] } }),
    })
    expect(seedMoneyPlans(budgetWith([acct('n', 'Test Nelnet Loans', 'loans', 9999)]), TODAY).debt.loans.map((l) => l.name)).toEqual(['Test Nelnet Loans'])
    b = saveLoan(b, null, { name: 'Group A', lender: 'Test Nelnet', balance: 1000, apr: 24, minimum: 50 }, TODAY).budget
    b = saveLoan(b, null, { name: 'Group B', lender: 'Test Nelnet', balance: 2000, apr: 6, minimum: 100 }, TODAY).budget
    expect(saveLoan(b, null, { name: 'group b', balance: 1 }, TODAY).error).toMatch(/already have a debt/)
    expect(saveLoan(b, null, { name: 'X', balance: -1 }, TODAY).error).toMatch(/still owe/)
    // The Nelnet account follows its groups.
    expect(b.accounts.list[0].balance).toBe(3000)
    let d = appMoneyView(b, TODAY).debt
    expect(d.debts.map((x) => [x.name, x.priority, x.payment])).toEqual([
      ['Group A', 1, 50],
      ['Group B', 2, 100],
    ])
    expect(d.summary.totalDebt).toBe(3000)
    expect(d.summary.monthlyPayment).toBe(150)
    const noExtra = Number(d.summary.monthsLeft)
    b = setDebtPlan(b, { extra: 100 }, TODAY)
    d = appMoneyView(b, TODAY).debt
    expect(d.debts[0]).toMatchObject({ payment: 150, extra: 100 })
    expect(Number(d.summary.monthsLeft)).toBeLessThan(noExtra)
    expect(d.savedByExtra.months).toBe(noExtra - Number(d.summary.monthsLeft))
    expect(d.savedByExtra.interest).toBeGreaterThan(0)
    const a = b.moneyPlans.debt.loans.find((l) => l.name === 'Group A')
    // A 0% offer moves it after the 6% group.
    expect(appMoneyView(saveLoan(b, a.id, { ...a, promoEnd: '2027-06' }, TODAY).budget, TODAY).debt.debts[0].name).toBe('Group B')
    // The same rate: the order they were added, whatever the balances or the saved strategy.
    b = saveLoan(b, a.id, { ...a, apr: 6 }, TODAY).budget
    b = setDebtPlan(b, { strategy: 'snowball' }, TODAY)
    const added = b.moneyPlans.debt.loans.map((l) => l.name)
    expect(appMoneyView(b, TODAY).debt.debts.map((x) => x.name)).toEqual(added)
    // Step 203: the spreadsheet's order when it has them.
    const sheet = { summary: {}, debts: [...added].reverse().map((name) => ({ name })) }
    expect(appMoneyView({ ...b, debt: sheet }, TODAY).debt.debts.map((x) => x.name)).toEqual([...added].reverse())
    // "Pay this one last" wins over the order.
    b = saveLoan(b, a.id, { ...a, apr: 24, last: true }, TODAY).budget
    d = appMoneyView(b, TODAY).debt
    expect(d.debts.map((x) => x.name)).toEqual(['Group B', 'Group A'])
    expect(d.debts[1].notes).toBe('Paid last')
    b = deleteLoan(b, a.id, TODAY)
    expect(appMoneyView(b, TODAY).debt.debts.map((x) => x.name)).toEqual(['Group B'])
  })

  it('copies the debt list from the spreadsheet once, keeping loan groups and leaving cards off', () => {
    const b = budgetWith([acct('c', 'Test Card', 'cards', 500), acct('n', 'Test Loans', 'loans', 3000)], {
      debt: {
        summary: {},
        debts: [
          { name: 'Group A', lender: 'Test Nelnet', type: 'Student Loan', balance: 1000, apr: 4, minimum: 20 },
          { name: 'Group B', lender: 'Test Nelnet', type: 'Student Loan', balance: 2000, apr: 3, minimum: 30 },
          { name: 'Auto', lender: 'Test Auto', type: 'Auto Loan', balance: 5000, apr: 14, minimum: 350 },
          { name: 'Test Card', lender: 'Test Bank', type: 'Credit Card', balance: 500, apr: 25, minimum: 25 },
        ],
      },
    })
    const v = appMoneyView(b, TODAY).debt
    expect(v.debts.map((x) => [x.name, x.type])).toEqual([
      ['Group A', 'Student Loan'],
      ['Group B', 'Student Loan'],
      ['Auto', 'Auto Loan'],
    ])
    // Plans saved before Step 107 (no loan list) get it copied on first use.
    const old = { ...b, moneyPlans: normalizeMoneyPlans({ goals: [], debt: { strategy: 'avalanche', extra: 0, details: {} } }) }
    expect(seedMoneyPlans(old, TODAY).debt.loans.map((l) => l.name)).toEqual(['Group A', 'Group B', 'Auto'])
  })

  it('says when payments never cover the interest', () => {
    const order = [{ a: { balance: 10000 }, d: { apr: 30 }, pay: 50 }]
    expect(simulatePayoff(order, '2026-12')).toBeNull()
    expect(simulatePayoff([{ a: { balance: 100 }, d: { apr: 0 }, pay: 50 }], '2026-12')).toEqual({ months: 2, payoff: [2], interest: [0], totals: [100, 50] })
  })

  it('starts what you put in this year again in a new year, and keeps last year (Step 258)', () => {
    let b = budgetWith([acct('r', 'Test Roth', 'investments', 3000)])
    b = setInvestDetails(b, 'r', { contributions: 600, notes: 'Max it' }, '2026-12-28')
    const shown = (today) => appMoneyView(b, today).investments.accounts[0]
    expect(shown('2026-12-31')).toMatchObject({ contributions: 600, notes: 'Max it' })
    expect(shown('2027-01-01')).toMatchObject({ contributions: null, earlier: { year: 2026, amount: 600 }, notes: 'Max it' })
    b = setInvestDetails(b, 'r', { contributions: null, notes: 'New note' }, '2027-01-02')
    expect(shown('2027-01-02')).toMatchObject({ earlier: { year: 2026, amount: 600 }, notes: 'New note' })
    b = setInvestDetails(b, 'r', { contributions: 50, notes: 'New note' }, '2027-01-02')
    expect(shown('2027-01-02').contributions).toBe(50)
    expect(normalizeMoneyPlans({ invest: { r: { contributions: 600 } } }).invest.r.year).toBe(2026)
  })
  it('lists holdings under investment accounts and picks the card of the month from the rotation', () => {
    let b = budgetWith([acct('r', 'Test Roth', 'investments', 3000), acct('c', 'Test Card', 'cards', 10), acct('k', 'Test Closed', 'cards', 0, { closed: true })])
    b = saveHolding(b, null, { accountId: 'r', ticker: 'vti', name: 'Total market', shares: '1.5' }, TODAY).budget
    expect(saveHolding(b, null, { accountId: 'r' }, TODAY).error).toMatch(/ticker/)
    b = setRotation(b, 12, 'Test Card', TODAY)
    b = setRotation(b, 1, 'Test Card', TODAY)
    b = setRotation(b, 1, null, TODAY)
    const v = appMoneyView(b, TODAY)
    expect(v.investments.holdings).toEqual([expect.objectContaining({ account: 'Test Roth', ticker: 'VTI', shares: 1.5 })])
    expect(v.investments.total).toBe(3000)
    expect(v.overview.cards.map((c) => c.card)).toEqual(['Test Card'])
    expect(v.overview.cardOfMonth).toBe('Test Card')
    expect(b.moneyPlans.rotation).toEqual({ 12: 'Test Card' })
  })

  it('is kept with the budget and cleans bad values', () => {
    expect(normalizeBudget({}).moneyPlans).toBeNull()
    const p = normalizeMoneyPlans({ goals: [{ name: 'G', target: -5, targetMonth: '2027-13' }], debt: { strategy: 'odd', extra: -1, details: { x: { apr: 500, minimum: -3 } } }, rotation: { 13: 'X', 2: 'Card' } })
    expect(p.goals[0]).toMatchObject({ target: 0, targetMonth: null })
    expect(p.debt).toEqual({ strategy: 'avalanche', extra: 0, details: { x: { apr: null, minimum: null, promoEnd: null, include: true } }, loans: null })
    expect(p.rotation).toEqual({ 2: 'Card' })
    expect(normalizeBudget({ moneyPlans: p }).moneyPlans).toEqual(p)
  })
})

describe('payoff works like the spreadsheet (Step 136)', () => {
  it('moves a paid-off loan\'s payment on from the next month, not the month it is paid off', () => {
    const order = [
      { a: { name: 'Loan A', balance: 70 }, d: { apr: 0 }, min: 50, pay: 50 },
      { a: { name: 'Loan B', balance: 330 }, d: { apr: 0 }, min: 50, pay: 50 },
    ]
    // Loan A is paid in month 2 with $30 to spare; that $30 isn't moved to Loan B that month.
    expect(simulatePayoff(order, '2027-01').payoff).toEqual([2, 5])
  })

  it('starts paying next month, so a loan paid in one payment is paid next month', () => {
    let b = budgetWith([], { moneyPlans: normalizeMoneyPlans({ debt: { loans: [] } }) })
    b = saveLoan(b, null, { name: 'Test Small Loan', balance: 50, apr: 0, minimum: 50 }, TODAY).budget
    expect(appMoneyView(b, TODAY).debt.debts[0]).toMatchObject({ months: '1', payoffDate: 'Jan 2027' })
  })
})

describe('payoff milestones (Step 122)', () => {
  it('lists loans in payoff order and rolls each payment into the next', () => {
    const order = [
      { a: { name: 'Loan A', balance: 100 }, d: { apr: 0 }, pay: 50 },
      { a: { name: 'Loan B', balance: 400 }, d: { apr: 0 }, pay: 50 },
    ]
    const run = simulatePayoff(order, '2026-12')
    const ms = payoffMilestones(order, run, '2026-12')
    expect(ms.map((m) => m.loan)).toEqual(['Loan A', 'Loan B'])
    expect(ms[0]).toMatchObject({ movesTo: 'Loan B', amount: 50, newPayment: 100 })
    expect(ms[1]).toMatchObject({ movesTo: 'Debt-free', amount: null })
    expect(payoffMilestones(order, null, '2026-12')).toEqual([])
  })
})

describe('card rewards typed by hand (Batch 2)', () => {
  const b = budgetWith([acct('c', 'Test Card', 'cards', 500)])
  it('saves, shows and clears a card’s rewards', () => {
    const typed = setCardRewards(b, 'Test Card', { type: 'Cash back', balance: 12.5, value: null }, TODAY)
    const r = normalizeMoneyPlans(typed.moneyPlans).rewards['test card']
    expect(r).toMatchObject({ type: 'Cash back', balance: 12.5, updatedOn: TODAY })
    const shown = rewardsShown(r, { account: 'Test Card', type: 'Points', balance: '900', month: 'Nov' }, 'Test Card')
    expect([shown.balance, shown.value, shown.type, shown.typed]).toEqual(['$12.50', 12.5, 'Cash back', true])
    const pts = rewardsShown({ type: 'Points', balance: 12000, value: 120, updatedOn: TODAY }, null, 'Test Card')
    expect([pts.balance, pts.value]).toEqual(['12,000', 120])
    expect(rewardsShown(null, { balance: '900' }, 'Test Card')).toEqual({ balance: '900' })
    expect(normalizeMoneyPlans(setCardRewards(typed, 'Test Card', null, TODAY).moneyPlans).rewards).toEqual({})
  })
})

describe('several loans at one lender (Step 180)', () => {
  const at = (...names) =>
    normalizeBudget({ ...emptyBudget(), accounts: { totals: [], cardOfMonth: null, list: names.map((name, i) => ({ id: `a${i}`, name, institution: 'Test Bank', group: 'loans', balance: [8000, 200000][i] })) } })
  const loan = (b, name, balance) => saveLoan(b, null, { name, lender: 'Test Bank', balance, apr: 5, minimum: 50 }, '2026-12-14').budget
  const balances = (b) => b.accounts.list.map((a) => a.balance)
  const none = (b) => ({ ...b, moneyPlans: { ...b.moneyPlans, debt: { ...b.moneyPlans?.debt, loans: [] } } })

  it('each account follows its own loan, never the lender total', () => {
    let b = none(at('Test Bank Auto Loan', 'Test Bank Mortgage'))
    b = loan(b, 'Auto', 7500)
    b = loan(b, 'Mortgage', 199000)
    expect(balances(b)).toEqual([7500, 199000])
  })
  it("keeps the balances when it isn't clear which account a loan is", () => {
    const b = loan(none(at('Test Bank Auto Loan', 'Test Bank Mortgage')), 'Boat', 3000)
    expect(balances(b)).toEqual([8000, 200000])
  })
})

describe('paid ahead, later rates and the spreadsheet\'s numbers (Step 202)', () => {
  it('skips the minimum until the next payment is due, sending it to the first debt', () => {
    const order = [
      { a: { name: 'A', balance: 200 }, d: { apr: 0 }, min: 50, pay: 50 },
      { a: { name: 'B', balance: 100 }, d: { apr: 0, nextDue: '2027-03-12' }, min: 50, pay: 50 },
    ]
    // Jan and Feb: A gets 100 a month (paid in Feb). March: B gets its 50 and A's 50.
    expect(simulatePayoff(order, '2027-01')).toMatchObject({ payoff: [2, 3], totals: [300, 200, 100] })
  })

  it('uses the later rate from its month on', () => {
    const order = [{ a: { name: 'A', balance: 1200 }, d: { apr: 0, laterApr: 12, laterFrom: '2027-02' }, min: 600, pay: 600 }]
    // January has no interest; February's is 1% of $600; March's is 1% of the $6 left.
    expect(simulatePayoff(order, '2027-01')).toMatchObject({ months: 3, interest: [6.06] })
  })

  it('milestones follow the money when a "pay last" loan finishes in between', () => {
    const order = [
      { a: { name: 'A', balance: 500 }, d: { apr: 0 }, min: 50, pay: 60 },
      { a: { name: 'Car', balance: 300 }, d: { apr: 0 }, min: 100, pay: 100 },
    ]
    const ms = payoffMilestones(order, simulatePayoff(order, '2027-01'), '2027-01')
    expect(ms[0]).toMatchObject({ loan: 'Car', movesTo: 'A', when: 'Mar 2027', amount: 100, newPayment: 160 })
    expect(ms[1]).toMatchObject({ loan: 'A', movesTo: 'Debt-free' })
  })

  it('offers the spreadsheet\'s newer numbers, and takes them only when asked', () => {
    const start = budgetWith([], {
      moneyPlans: normalizeMoneyPlans({ debt: { extra: 10, loans: [{ id: 'x', name: 'Group A', balance: 900, apr: 4, minimum: 20, last: true }, { id: 'y', name: 'Mine', balance: 5 }] } }),
      debt: {
        summary: { extraPayment: 25 },
        debts: [
          { name: 'group a', type: 'Student Loan', balance: 800, apr: 4, minimum: 20, nextDue: '2027-12-12', laterApr: 4.75, laterFrom: '2028-08' },
          { name: 'Group B', type: 'Student Loan', balance: 100, apr: 3, minimum: 10 },
        ],
      },
    })
    const view = appMoneyView(start, TODAY).debt
    expect(view.debts.find((d) => d.name === 'Group A').balance).toBe(900)
    expect(view.sheetChanges).toEqual([
      { name: 'Group A', text: 'owed $800.00, next payment Dec 12, 2027, later rate 4.75%, later rate starts Aug 2028' },
      { name: 'Group B', text: 'new' },
      { name: 'Extra each month', text: '$25.00' },
    ])
    const next = takeSheetDebts(start, TODAY)
    expect(next.moneyPlans.debt.extra).toBe(25)
    expect(next.moneyPlans.debt.loans.map((l) => l.name)).toEqual(['Group A', 'Mine', 'Group B'])
    expect(next.moneyPlans.debt.loans[0]).toMatchObject({ id: 'x', balance: 800, nextDue: '2027-12-12', laterApr: 4.75, last: true })
    expect(appMoneyView(next, TODAY).debt.sheetChanges).toEqual([])
    expect(takeSheetDebts(next, TODAY)).toBe(next)
  })

  it('needs both halves of a later rate', () => {
    const b = budgetWith([], { moneyPlans: normalizeMoneyPlans({ debt: { loans: [] } }) })
    expect(saveLoan(b, null, { name: 'A', balance: 1, laterApr: 5 }, TODAY).error).toMatch(/both the new rate/)
  })
})
