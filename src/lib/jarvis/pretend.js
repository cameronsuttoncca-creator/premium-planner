// A made-up planner to talk to in the tests (Step 270). It keeps what was said and undone the way App and
// Jarvis.jsx do, so a test can hold a whole conversation.

import { newAirforce } from '../airforce'
import { createBill } from '../bills'
import { normalizeBudget } from '../budget'
import { createEvent, emptyCalendar } from '../calendarEvents'
import { normalizeCardRewards } from '../cardRewards'
import { addDays, todayKey } from '../dates'
import { createHabit } from '../habits'
import { normalizeHealth } from '../health'
import { createDate } from '../importantDates'
import { normalizePaychecks } from '../paychecks'
import { createRecipe, normalizeRecipes, setPlanCell } from '../recipes'
import { createTask } from '../tasks'
import { createTrip } from '../travel'
import { normalizeVoyage } from '../voyage'
import { changesBetween, makeChanges, takeBack } from './changes'
import { answer } from './commands'

export const NOW = new Date('2027-03-03T10:00:00') // a Wednesday
export const TODAY = todayKey(NOW)
const at = (n) => addDays(TODAY, n)
const task = (id, more = {}) => ({ ...createTask({ title: id, dueDate: TODAY, ...more }, NOW), id })
const event = (id, more = {}) => ({ ...createEvent({ title: id, date: TODAY, ...more }, NOW), id })

const lasagna = { ...createRecipe({ name: 'Lasagna', totalMin: 75, ingredients: ['Sauce:', '1 jar tomato sauce', '1 lb ground beef', '12 noodles'], steps: ['Boil the noodles.', 'Brown the beef.', 'Layer it and bake.'] }, NOW), id: 'lasagna' }
const tacos = { ...createRecipe({ name: 'Fish Tacos', ingredients: ['1 lb cod'], steps: ['Fry the fish.'] }, NOW), id: 'tacos' }

/** Made-up money: a budget, five accounts, two cards, a loan, a goal and two paychecks. */
export function pretendMoney() {
  let n = 0
  const t = (day, description, category, amount, account = 'Blue Card', more = {}) => ({ id: `t${++n}`, date: day, description, category, type: 'expense', amount: -amount, account, origin: 'manual', ...more })
  const account = (id, name, group, balance, more = {}) => ({ id, name, group, balance, updatedOn: at(-2), start: { amount: balance, date: at(-2) }, ...more })
  return {
    budget: normalizeBudget({
      categories: [
        { id: 'rent', name: 'Housing', group: 'fixed' },
        { id: 'food', name: 'Groceries', group: 'variable' },
        { id: 'dining', name: 'Dining', group: 'variable' },
        { id: 'gas', name: 'Gas', group: 'variable' },
        { id: 'fun', name: 'Entertainment', group: 'variable' },
      ],
      plans: { '2027-03': { rent: 1200, food: 400, dining: 100, gas: 80, fun: 50 } },
      transactions: [
        t('2027-03-02', 'Corner Market', 'Groceries', 60),
        t('2027-03-02', 'Joe’s Diner', 'Dining', 90, 'Gold Card'),
        t('2027-03-01', 'City Cinema', 'Entertainment', 65),
        t('2027-03-03', 'Fuel Stop', 'Gas', 40),
        t('2027-02-20', 'Joe’s Diner', 'Dining', 24, 'Gold Card'),
        t('2027-02-12', 'Fuel Stop', 'Gas', 38),
        t('2027-02-10', 'Corner Market', 'Groceries', 82.5),
        t('2027-02-05', 'Corner Market', 'Groceries', 70),
        t('2026-11-20', 'Sample Shoes', 'Shopping', 120),
        t('2027-02-26', 'Paycheck', 'Salary', -900, 'Checking', { type: 'income' }),
      ],
      accounts: { list: [account('c', 'Checking', 'cash', 1500), account('s', 'Savings', 'cash', 4000), account('b', 'Blue Card', 'cards', 200, { limit: 5000 }), account('g', 'Gold Card', 'cards', 350, { limit: 3000 }), account('car', 'Car Loan', 'loans', 6000)] },
      moneyPlans: { goals: [{ id: 'trip', name: 'Beach Trip', target: 1000, saved: 250, targetMonth: '2027-12', monthly: 100 }, { id: 'rainy', name: 'Rainy Day Fund', target: 5000, accountId: 's' }], debt: { loans: [{ id: 'car', name: 'Car Loan', balance: 6000, apr: 5, minimum: 300 }] }, rotation: { 3: 'Gold Card' } },
    }),
    cardRewards: normalizeCardRewards({ cards: { 'blue card': { rates: { groceries: 3, gas: 2, other: 1 } }, 'gold card': { rates: { dining: 4, other: 1.5 } } } }),
    paychecks: normalizePaychecks({ months: { '2027-03': { checks: [{ name: 'Paycheck 1', projected: 900, date: '2027-03-12', lines: [{ name: 'Rent', amount: 600 }, { name: 'Savings', amount: 200 }] }, { name: 'Paycheck 2', projected: 900, date: '2027-03-26', lines: [] }] } } }),
    moneyVault: null,
  }
}

export function pretend(more = {}) {
  const recipes = normalizeRecipes(null)
  return {
    settings: { defaultCategory: 'Personal', moneySource: 'app' },
    tasks: [
      task('Laundry'),
      task('Call the bank', { dueDate: at(1) }),
      task('Gym', { time: '18:00' }),
      task('Pay Pat $40', { dueDate: at(2) }),
      task('Water the plants', { repeat: { unit: 'week', interval: 1 } }),
      task('Return the drill', { dueDate: at(-3) }),
    ],
    calendar: { ...emptyCalendar(), events: [event('Dentist', { date: at(2), time: '15:00', endTime: '16:00' }), event('Book club', { date: at(1), time: '19:00', repeat: { unit: 'week', interval: 1 } }), event('Lunch with Pat', { date: at(1), time: '12:00', endTime: '13:00' }), event('Lunch with Alex', { date: at(5), time: '12:00' })] },
    dates: [{ ...createDate({ title: 'Pat’s birthday', date: '2027-05-04', yearly: true }, NOW), id: 'pat' }, { ...createDate({ title: 'Renew the tags', date: at(20) }, NOW), id: 'tags' }],
    notes: [],
    habits: [{ ...createHabit({ name: 'Drink water', target: 8, period: 'day' }, NOW), id: 'water' }, { ...createHabit({ name: 'Stretch', target: 1, period: 'day' }, NOW), id: 'stretch' }],
    routines: [],
    bills: [{ ...createBill({ name: 'Rent', amount: 1200, dueDate: at(2), type: 'bill', repeat: { unit: 'month', interval: 1 }, budgetCategory: 'rent' }, NOW), id: 'rent' }, { ...createBill({ name: 'Electric', amount: 85.5, dueDate: at(9), type: 'bill', repeat: { unit: 'month', interval: 1 }, autopay: true }, NOW), id: 'electric' }, { ...createBill({ name: 'Movie Channel', amount: 15.99, dueDate: at(12), type: 'subscription', repeat: { unit: 'month', interval: 1 }, subscription: { status: 'active' } }, NOW), id: 'movies' }, { ...createBill({ name: 'Song Box', amount: 9.99, dueDate: at(20), type: 'subscription', repeat: { unit: 'month', interval: 1 }, subscription: { status: 'active' } }, NOW), id: 'songs' }],
    projects: [],
    ...pretendMoney(),
    airforce: { ...newAirforce(), start: TODAY, test: '2027-07-01', ship: '2027-09-01' },
    recipes: { ...recipes, items: [lasagna, tacos], plan: setPlanCell(setPlanCell(recipes.plan, 'wed', 'dinner', { recipeId: 'lasagna' }), 'thu', 'dinner', { text: 'Leftovers' }) },
    health: normalizeHealth(null),
    books: { items: [{ id: 'dune', title: 'Dune', author: '', status: 'reading', progress: 20, createdAt: '' }, { id: 'emma', title: 'Emma', author: '', status: 'want', progress: null, createdAt: '' }], goals: {}, days: [] },
    travel: { trips: [{ ...createTrip({ name: 'Sample Cruise', startDate: at(40), endDate: at(47), status: 'booked' }, NOW), id: 'cruise' }] },
    ...more,
  }
}

/** The same planner, in port on a cruise: Nassau, due aboard at 4:30 PM by the ship's clock. */
export const inPort = () => {
  const trip = { ...createTrip({ name: 'Sample Cruise', startDate: at(-1), endDate: at(4), status: 'booked', excursions: [{ name: 'Snorkeling', listPrice: 50, discount: 0, day: TODAY, time: '11:00 AM', duration: '2 hours', booked: true }] }, NOW), id: 'cruise' }
  const stop = (place, more = {}) => ({ place, arrive: '', leave: '', aboard: '', notes: '', ...more })
  return pretend({ travel: { trips: [{ ...trip, voyage: normalizeVoyage({ clock: -NOW.getTimezoneOffset(), stops: { [TODAY]: stop('Nassau', { arrive: '08:00', leave: '17:00', aboard: '16:30' }), [at(1)]: stop('At sea'), [at(2)]: stop('Cozumel', { arrive: '09:00', leave: '18:00', aboard: '17:30' }) } }) }] } })
}

/** Start talking: say(text) gives the answer; `data` is the planner as it is after it. */
export function conversation(data = pretend(), { now = NOW, name = '', parts = [] } = {}) {
  const talk = { data, last: {}, did: [], now }
  talk.say = (said) => {
    const top = () => {
      while (talk.did.length) {
        const { changes, back } = talk.did.at(-1)
        const left = takeBack(talk.data, changes).length
        if (left) return { back, part: left < changes.length }
        talk.did.pop()
      }
      return null
    }
    const out = answer(said, { data: talk.data, now: talk.now, places: [{ view: 'budget', label: 'Budget' }], name, parts, last: top(), ...talk.last })
    talk.last = { choices: out.choices ?? null, reply: out.reply ?? null, silent: out.aloud ? talk.last.silent : out.show.some((s, i) => s !== out.say[i]) ? out.show : null, it: out.it === undefined ? talk.last.it : out.it, cook: out.cook === undefined ? talk.last.cook : out.cook }
    if (out.change) {
      const changes = changesBetween(talk.data, out.change.make(talk.data))
      talk.data = makeChanges(talk.data, changes)
      talk.did.push({ changes, back: out.change.back })
    }
    if (out.undo) talk.data = makeChanges(talk.data, takeBack(talk.data, talk.did.pop().changes))
    return out
  }
  return talk
}
