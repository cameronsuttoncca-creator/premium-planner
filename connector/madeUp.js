// A made-up planner for trying the connector. Nobody's real plans.
import { createEvent } from '../src/lib/calendarEvents'
import { addDays } from '../src/lib/dates'
import { emptyData } from '../src/lib/storage'
import { createTask } from '../src/lib/tasks'

/** Marks everything the connector must never pass on, so a test can look for it. */
export const PRIVATE = 'PRIVATE-7731'

export function madeUpPlanner(today, now = new Date()) {
  const day = (n) => addDays(today, n)
  const task = (id, title, dueDate, more = {}) => ({ ...createTask({ title, dueDate, notes: `${PRIVATE} task note`, subtasks: [{ id: `${id}-s`, title: `${PRIVATE} step`, done: false }], ...more }, now), id })
  const event = (id, title, date, more = {}) => createEvent({ id, title, date, notes: `${PRIVATE} event note`, ...more }, now)
  const planner = emptyData()
  return {
    ...planner,
    settings: { ...planner.settings, name: PRIVATE },
    tasks: [
      task('t-read', 'Read two chapters of the lighthouse book', day(0), { time: '19:00', duration: 40 }),
      task('t-plants', 'Water the plants', day(0), { repeat: { unit: 'week', interval: 1 } }),
      task('t-library', 'Return library books', day(-2)),
      task('t-oil', 'Book an oil change', day(3)),
      task('t-photos', 'Sort the garden photos', null),
    ],
    calendar: { categories: [], events: [event('e-pottery', 'Pottery class', day(1), { time: '18:00', endTime: '20:00', repeat: { unit: 'week', interval: 1 } }), event('e-sam', 'Lunch with Sam', day(4), { time: '12:30', endTime: '13:30' }), event('e-pay', 'Payday $1,234', day(2))], googleOff: true, copiedAt: null },
    notes: [{ id: 'n1', title: PRIVATE, text: PRIVATE, createdAt: now.toISOString(), updatedAt: now.toISOString() }],
    moments: [{ id: 'm1', text: PRIVATE }],
    fromClaude: [],
  }
}
