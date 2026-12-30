// A made-up planner to talk to in the tests (Step 270). It keeps what was said and undone the way App and
// Jarvis.jsx do, so a test can hold a whole conversation.

import { newAirforce } from '../airforce'
import { createBill } from '../bills'
import { createEvent, emptyCalendar } from '../calendarEvents'
import { addDays, todayKey } from '../dates'
import { createHabit } from '../habits'
import { normalizeHealth } from '../health'
import { createDate } from '../importantDates'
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

export function pretend(more = {}) {
  const recipes = normalizeRecipes(null)
  return {
    settings: { defaultCategory: 'Personal' },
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
    bills: [{ ...createBill({ name: 'Rent', amount: 1200, dueDate: at(2), type: 'bill', repeat: { unit: 'month', interval: 1 } }, NOW), id: 'rent' }],
    projects: [],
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
    talk.last = { choices: out.choices ?? null, reply: out.reply ?? null, it: out.it === undefined ? talk.last.it : out.it, cook: out.cook === undefined ? talk.last.cook : out.cook }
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
