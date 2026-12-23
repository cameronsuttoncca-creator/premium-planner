// Step 187: the same thing done on two devices before they sync is one thing, and nothing either of
// them did is lost. Every test starts both devices from the same data, does something on each with
// the app's own code, and merges the way sync (and two open tabs) does.
import { describe, expect, it } from 'vitest'
import { applyCheckIn } from './accountsApp'
import { addBankTransactions, addBillPayment, planBankImport } from './bankImport'
import { createBill, payBill, applyBillsImport, planBillsImport } from './bills'
import { applyBooksImport, planBooksImport } from './books'
import { replaceFinance } from './budget'
import { applyChoresImport, planChoresImport } from './chores'
import { createHabit, logHabit } from './habits'
import { saveEntry, setWorkoutDay } from './health'
import { applyDatesImport, planDatesImport } from './importantDates'
import { normalizeMoneyPlans } from './moneyPlans'
import { addLine, planMonth } from './paychecks'
import { applyRecipesImport, planRecipesImport } from './recipes'
import { normalizeData } from './storage'
import { mergeData } from './syncMerge'
import { createTask, toggleTaskCompletion } from './tasks'
import { addTransaction } from './transactions'
import { applyTravelImport, normalizePlaces, planTravelImport } from './travel'

const T = '2026-12-22'
const at = (hour) => new Date(`2026-12-22T${hour}:00:00Z`)
const saved = (d) => normalizeData(JSON.parse(JSON.stringify(d)))
const empty = saved({ version: 35, settings: { moneySource: 'app' }, tasks: [] })

/** Both devices start from `base`; `a` happens on this one and `b` on the other. */
function merged(base, a, b = a) {
  const [l, r] = [saved(a(base)), saved(b(base))]
  const out = saved(mergeData(base, l, r).data)
  // If this device's upload was lost and it merges again, nothing is added a second time.
  const again = saved(mergeData(base, l, out).data)
  for (const pick of [(d) => d.tasks, (d) => d.bills.flatMap((x) => x.payments), (d) => d.budget.transactions, (d) => d.dates, (d) => d.books.items])
    expect(pick(again).length).toBe(pick(out).length)
  return out
}
const inBudget = (fn) => (d) => ({ ...d, budget: fn(d.budget) })
const importBank = (rows) => inBudget((b) => addBankTransactions(b, planBankImport(b, rows), 'k', {}))
const type = (fields) => inBudget((b) => addTransaction(b, { type: 'expense', date: T, ...fields }))
const row = (description, amount, more = {}) => ({ date: T, description, amount, type: amount < 0 ? 'expense' : 'income', account: 'Checking', ...more })
const sum = (d) => Math.round(d.budget.transactions.reduce((n, t) => n + t.amount, 0) * 100) / 100

describe('tasks', () => {
  const trash = createTask({ title: 'Trash out', dueDate: T, repeat: { unit: 'week', interval: 1 }, subtasks: [{ title: 'Bin' }, { title: 'Bag' }] })
  const base = saved({ ...empty, tasks: [trash] })
  const tick = (id, hour) => (d) => ({ ...d, tasks: toggleTaskCompletion(d.tasks, id, T, at(hour)) })

  it('a repeating task ticked on both devices gets one next copy, with its steps once', () => {
    const d = merged(base, tick(trash.id, 10), tick(trash.id, 11))
    expect(d.tasks.map((t) => [t.completed, t.dueDate, t.subtasks.length])).toEqual([
      [true, '2026-12-22', 2],
      [false, '2026-12-29', 2],
    ])
    expect(d.tasks[0].nextTaskId).toBe(d.tasks[1].id)
  })

  it('ticked twice on one device and once on the other: the second tick counts', () => {
    const twice = (d) => {
      const one = tick(trash.id, 10)(d)
      return tick(one.tasks[1].id, 11)(one)
    }
    for (const [a, b] of [[twice, tick(trash.id, 12)], [tick(trash.id, 12), twice]])
      expect(merged(base, a, b).tasks.map((t) => t.completed)).toEqual([true, true, false])
  })

  it('different tasks added on each stay separate', () => {
    const add = (title) => (d) => ({ ...d, tasks: [...d.tasks, createTask({ title, dueDate: T })] })
    expect(merged(base, add('Call bank'), add('Buy milk')).tasks).toHaveLength(3)
  })
})

describe('bills and transactions', () => {
  const rent = createBill({ name: 'Rent', amount: 1200, dueDate: T, repeat: { unit: 'month', interval: 1 } })
  const base = saved({ ...empty, bills: [rent] })
  const pay = (hour, how = {}) => (d) => {
    const paid = payBill(d.bills[0], T, at(hour), how)
    return { ...d, bills: [paid], budget: addBillPayment(d.budget, d.bills[0], paid.payments.at(-1)) }
  }

  it('a bill marked paid on both devices is paid once', () => {
    const d = merged(base, pay(10), pay(11))
    expect(d.bills[0].payments).toHaveLength(1)
    expect(d.bills[0].dueDate).toBe('2027-01-22')
    expect(sum(d)).toBe(-1200)
  })

  it('paid on both with different amounts: the payment and its transaction agree', () => {
    for (const [a, b] of [[10, 11], [11, 10]]) {
      const d = merged(base, pay(a), pay(b, { amount: 1250 }))
      expect(d.bills[0].payments).toHaveLength(1)
      expect(sum(d)).toBe(-d.bills[0].payments[0].amount)
    }
  })

  it('paid a month ahead on one device: next due after that', () => {
    const ahead = (d) => pay(10)(pay(10)(d))
    const d = merged(base, ahead, pay(12))
    expect(d.bills[0].payments).toHaveLength(2)
    expect(d.bills[0].dueDate).toBe('2027-02-22')
    expect(sum(d)).toBe(-2400)
  })

  it('the same bank file added on both devices counts once, and its equal rows stay two', () => {
    const file = importBank([row('COFFEE', -5), row('COFFEE', -5), row('PAYROLL', 900)])
    const d = merged(empty, file)
    expect(d.budget.transactions).toHaveLength(3)
    expect(sum(d)).toBe(890)
  })

  it('files that overlap: the shared rows once, the others kept', () => {
    const d = merged(empty, importBank([row('COFFEE', -5), row('BOOKS', -20)]), importBank([row('COFFEE', -5), row('GAS', -40)]))
    expect(sum(d)).toBe(-65)
  })

  it('a bill paid on one device and its bank row added on the other counts once', () => {
    const bank = importBank([row('RENT PROPERTY CO', -1200, { date: '2026-12-23' })])
    for (const [a, b] of [[pay(10), bank], [bank, pay(10)]]) {
      const d = merged(base, a, b)
      expect(sum(d)).toBe(-1200)
      expect(d.budget.transactions[0].billPayment).toBe(d.bills[0].payments[0].id)
    }
  })

  it('spending typed on one device and brought in by the bank on the other counts once', () => {
    const typed = type({ description: 'Corner Cafe', amount: 5, category: 'Eating out' })
    const bank = importBank([row('CORNER CAFE', -5), row('GAS', -40)])
    for (const [a, b] of [[typed, bank], [bank, typed]]) {
      const d = merged(empty, a, b)
      expect(sum(d)).toBe(-45)
      expect(d.budget.transactions.find((t) => t.description === 'Corner Cafe').category).toBe('Eating out')
    }
  })

  it('two purchases you typed yourself are never joined', () => {
    expect(sum(merged(empty, type({ description: 'Coffee', amount: 5 })))).toBe(-10)
  })
})

describe('accounts, plans and paychecks', () => {
  const read = inBudget((b) => replaceFinance(b, { accounts: { totals: [], list: [{ name: 'Checking', group: 'cash', balance: 100 }, { name: 'Visa', group: 'cards', balance: 40 }] } }))
  const base = saved(read(empty))
  const [cash, card] = base.budget.accounts.list
  const checkIn = (values, day = T) => inBudget((b) => applyCheckIn(b, values, day))

  it('accounts copied from the spreadsheet on both devices are there once', () => {
    expect(merged(empty, read).budget.accounts.list.map((a) => a.name)).toEqual(['Checking', 'Visa'])
  })

  it('what points to an account still does', () => {
    const plan = (d) => {
      const one = saved(read(d))
      const accountId = one.budget.accounts.list[0].id
      return { ...one, budget: { ...one.budget, moneyPlans: normalizeMoneyPlans({ goals: [{ name: 'Trip', target: 500, accountId }], debt: { details: { [accountId]: { apr: 3 } } } }) } }
    }
    const { accounts, moneyPlans } = merged(empty, plan).budget
    expect(moneyPlans.goals.map((g) => g.accountId)).toEqual([accounts.list[0].id])
    expect(Object.keys(moneyPlans.debt.details)).toEqual([accounts.list[0].id])
  })

  it('checking in a different account on each: both balances, and net worth from both', () => {
    const { accounts, netWorth } = merged(base, checkIn({ [cash.id]: 300 }), checkIn({ [card.id]: 50 })).budget
    expect(accounts.list.map((a) => a.balance)).toEqual([300, 50])
    expect(netWorth.history.map((h) => h.netWorth)).toEqual([250])
    expect(netWorth.netWorth).toBe(250)
  })

  it('check-ins in different months are all kept, in order', () => {
    const older = saved(checkIn({}, '2026-11-02')(base))
    const { history } = merged(older, checkIn({ [cash.id]: 300 }, '2027-01-02'), checkIn({ [cash.id]: 200 }, '2026-12-02')).budget.netWorth
    expect(history.map((h) => h.month)).toEqual(['Nov 2026', 'Dec 2026', 'Jan 2027'])
    expect(history.map((h) => h.change)).toEqual([null, 100, 100])
  })

  it('a month of paychecks planned on both is planned once, with lines from both', () => {
    const start = saved({ ...empty, paychecks: { months: { '2026-11': { edited: true, checks: [{ id: 'p', name: 'x', projected: 900, actual: 900, date: '2026-11-27', lines: [{ name: 'Rent', amount: 400 }] }] } } } })
    const plan = (name) => (d) => {
      const pc = planMonth(d.paychecks, '2026-12')
      return { ...d, paychecks: addLine(pc, '2026-12', pc.months['2026-12'].checks[0].id, { name, amount: 10 }) }
    }
    const { checks } = merged(start, plan('Gas'), plan('Phone')).paychecks.months['2026-12']
    expect(checks.map((c) => c.date)).toEqual(['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25'])
    expect(checks[0].lines.map((l) => l.name).sort()).toEqual(['Gas', 'Phone', 'Rent'])
  })
})

describe('import files opened on both devices', () => {
  const travel = { trips: [{ name: 'Lisbon', startDate: '2027-05-01', costs: [{ category: 'Flights', amount: 300 }] }], bucket: [{ title: 'See Petra' }], places: { states: [], countries: [] } }
  const cases = {
    bills: [(d) => ({ ...d, bills: applyBillsImport(d.bills, planBillsImport(d.bills, [{ name: 'Gas', amount: 4, dueDate: T, matchNames: ['Gas'] }])) }), (d) => d.bills],
    dates: [(d) => ({ ...d, dates: applyDatesImport(d.dates, planDatesImport(d.dates, [{ title: 'Tax', date: T, remindDays: 3 }])) }), (d) => d.dates],
    books: [(d) => ({ ...d, books: applyBooksImport(d.books, planBooksImport(d.books, { books: [{ title: 'Dune', author: 'Herbert' }], goals: {} })) }), (d) => d.books.items],
    recipes: [
      (d) => {
        const file = { recipes: [{ name: 'Soup', ingredients: ['Leek'], steps: ['Boil'] }], plan: {} }
        return { ...d, recipes: applyRecipesImport(d.recipes, planRecipesImport(d.recipes, file), file) }
      },
      (d) => d.recipes.items,
    ],
    trips: [(d) => ({ ...d, travel: applyTravelImport(d.travel, planTravelImport(d.travel, travel)) }), (d) => d.travel.trips],
    'bucket list': [(d) => ({ ...d, travel: applyTravelImport(d.travel, planTravelImport(d.travel, travel)) }), (d) => d.travel.bucket],
    chores: [(d) => ({ ...d, ...applyChoresImport(d, planChoresImport(d, { routines: [], tasks: [{ title: 'Mop', dueDate: T, repeat: null }] })) }), (d) => d.tasks],
    routines: [(d) => ({ ...d, ...applyChoresImport(d, planChoresImport(d, { routines: [{ name: 'Night', steps: ['Lock up', 'Lights'] }], tasks: [] })) }), (d) => d.routines.flatMap((r) => r.steps)],
  }
  for (const [name, [apply, pick]] of Object.entries(cases))
    it(`${name}: once`, () => {
      expect(pick(saved(apply(empty))).length).toBeGreaterThan(0)
      expect(pick(merged(empty, apply))).toHaveLength(pick(saved(apply(empty))).length)
    })
})

describe('nothing either device did is lost', () => {
  const log = (day, n) => (d) => ({ ...d, habits: d.habits.map((h) => logHabit(h, day, n, T)) })
  const withHabit = (fields, was) => saved({ ...empty, habits: [{ ...createHabit(fields), log: was ? { [T]: was } : {} }] })

  it('habits: other days are kept, glasses add up, and one gym visit stays one', () => {
    const water = { name: 'Water', target: 8, unit: 'glasses', period: 'day' }
    expect(merged(withHabit(water), log('2026-12-20', 1), log('2026-12-21', 1)).habits[0].log).toEqual({ '2026-12-20': 1, '2026-12-21': 1 })
    expect(merged(withHabit(water, 2), log(T, 1), log(T, 3)).habits[0].log[T]).toBe(6)
    expect(merged(withHabit({ name: 'Gym', target: 3, period: 'week' }), log(T, 1)).habits[0].log[T]).toBe(1)
  })

  it('health: different days, and different parts of the same day', () => {
    const entry = (day, v) => (d) => ({ ...d, health: { ...d.health, entries: saveEntry(d.health.entries, day, v) } })
    expect(merged(empty, entry('2026-12-20', { weight: 150 }), entry(T, { pushups: 20 })).health.entries.map((e) => e.date)).toEqual([T, '2026-12-20'])
    expect(merged(empty, entry(T, { weight: 150 }), entry(T, { pushups: 20 })).health.entries).toMatchObject([{ weight: 150, pushups: 20 }])
  })

  it('workout plans for different weekdays', () => {
    const plan = (i) => (d) => ({ ...d, health: { ...d.health, workout: setWorkoutDay(d.health.workout, i, { title: `Day ${i}`, run: '', exercises: ['Squats'] }) } })
    expect(merged(empty, plan(1), plan(3)).health.workout.days.map((x) => x.title)).toEqual(['', 'Day 1', '', 'Day 3', '', '', ''])
  })

  it('countries visited', () => {
    const visit = (name) => (d) => ({ ...d, travel: { ...d.travel, places: normalizePlaces({ ...d.travel.places, countries: [...d.travel.places.countries, { name, continent: 'Europe' }] }) } })
    expect(merged(empty, visit('France'), visit('Spain')).travel.places.countries.map((c) => c.name).sort()).toEqual(['France', 'Spain'])
  })

  it('recipe steps keep their order and their repeats', () => {
    const list = (l) => ({ list: l })
    const go = (b, l, r) => mergeData(list(b), list(l), list(r)).data.list
    expect(go(['Mix', 'Bake', 'Mix'], ['Mix', 'Bake', 'Mix', 'Cool'], ['Heat', 'Mix', 'Bake', 'Mix'])).toEqual(['Heat', 'Mix', 'Bake', 'Mix', 'Cool'])
    expect(go(['A', 'B', 'C'], ['A', 'x', 'B', 'C'], ['A', 'B'])).toEqual(['A', 'x', 'B'])
    expect(go(['A', 'B', 'C'], ['C', 'B', 'A'], ['A', 'B', 'C', 'D'])).toEqual(['C', 'D', 'B', 'A'])
  })

  // The Learning section was removed; what it saved is carried along as one piece, never read.
  describe('what the removed Learning section saved', () => {
    const learning = { subjects: [{ id: 's1', name: 'Anatomy' }], sessions: [{ id: 'x', subjectId: 's1', date: '2026-06-01', minutes: 90 }], cards: [{ id: 'c', history: [{ date: '2026-06-02', grade: 'good' }] }], timer: null, images: { i1: 'data:image/png;base64,AAAA' } }
    const text = JSON.stringify(learning)
    const plan = (more = {}) => saved({ version: 35, settings: { moneySource: 'app' }, tasks: [], ...more })

    it('is kept when both devices have it and other things changed on each', () => {
      const base = plan({ learning })
      const l = saved({ ...base, tasks: [createTask({ title: 'Here' }, at('10'))] })
      const r = saved({ ...base, notes: [{ id: 'n1', title: 'There', body: '', createdAt: at('11').toISOString(), updatedAt: at('11').toISOString() }] })
      const out = saved(mergeData(base, l, r).data)
      expect(JSON.stringify(out.learning)).toBe(text)
      expect(out.tasks.length).toBe(1)
      expect(out.notes.length).toBe(1)
    })

    it('is kept when the other device has none (a new plan), whichever side that is, with or without a last sync', () => {
      const [withIt, without] = [plan({ learning, tasks: [createTask({ title: 'A' }, at('10'))] }), plan({ tasks: [createTask({ title: 'B' }, at('11'))] })]
      for (const base of [undefined, plan(), plan({ learning })]) {
        expect(JSON.stringify(mergeData(base, withIt, without).data.learning)).toBe(text)
        expect(JSON.stringify(mergeData(base, without, withIt).data.learning)).toBe(text)
      }
      expect('learning' in mergeData(plan(), plan({ tasks: [createTask({ title: 'A' }, at('10'))] }), plan({ tasks: [createTask({ title: 'B' }, at('11'))] })).data).toBe(false)
    })

    it('changed on one device only (one still running an older version) takes that change whole', () => {
      const newer = { ...learning, sessions: [...learning.sessions, { id: 'y', subjectId: 's1', date: '2026-06-03', minutes: 30 }] }
      const base = plan({ learning })
      const here = saved({ ...base, tasks: [createTask({ title: 'Here' }, at('10'))] })
      expect(mergeData(base, here, plan({ learning: newer })).data.learning).toEqual(newer)
      expect(mergeData(base, saved({ ...here, learning: newer }), base).data.learning).toEqual(newer)
    })

    it('changed on both is never mixed: this device\'s copy is kept whole', () => {
      const mine = { ...learning, sessions: [] }
      const theirs = { ...learning, cards: [] }
      const out = mergeData(plan({ learning }), plan({ learning: mine }), plan({ learning: theirs }))
      expect(out.data.learning).toEqual(mine)
    })

    it('is not touched when the same thing was added on both devices and ids are matched up', () => {
      const base = plan({ learning })
      const add = (id) => saved({ ...base, tasks: [{ ...createTask({ title: 'Same task', dueDate: T }, at('10')), id }] })
      const out = mergeData(base, add('task-here'), add('task-there')).data
      expect(out.tasks.length).toBe(1)
      expect(JSON.stringify(out.learning)).toBe(text)
    })
  })

  it('spreadsheet pages come whole from the device that read it last', () => {
    const d = (importedAt, value) => ({ budget: { importedAt, annual: { columns: ['1', '1'], rows: [{ label: 'x', values: [value, value] }] } } })
    expect(mergeData(d('1', 1), d('2', 2), d('3', 3)).data.budget.annual.rows[0].values).toEqual([3, 3])
  })
})
