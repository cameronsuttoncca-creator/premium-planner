// Everything JARVIS can add or change besides tasks and events (Step 287): projects, books, habits, routines, important
// dates, the bucket list, notes, life moments, recipes, trips, and money. Each one is made by the same functions as
// the form on its own page.
//
//   saveThing(data, kind, input, how)   one of them. Only what's given changes; the rest stays as it was
//   saveMoney(data, input, how)         a bill, spending, money coming in, a move, a goal, a budget or an account. Never
//                                       saved without a yes: tools.js asks first
//
// Both give { data, words, item: { kind, id } }, or throw a Problem to be put right. words says all of it, because that's
// what you say yes to, and what you hear when it's done; for money, said is that without the amounts.

import { followTransactions } from '../accountBalances'
import { addAccount, editAccount } from '../accountsApp'
import { createBill, isCancelled, updateBill } from '../bills'
import { addBudgetCategory, planFor, setPlanned } from '../budget'
import { createBook, noteReadingDay, updateBook } from '../books'
import { money, monthName } from '../dashMoney'
import { addDays, daysBetween, isValidDateKey } from '../dates'
import { createHabit, normalizeHabit, pastTargets } from '../habits'
import { createDate, updateDate } from '../importantDates'
import { MOMENT_KINDS, saveMoment } from '../lifeTimeline'
import { addToGoal, loansFollowAccounts, saveGoal, seedMoneyPlans } from '../moneyPlans'
import { createNote, noteTitle } from '../notes'
import { createProject, toggleProject } from '../projects'
import { RECIPE_SECTIONS, createRecipe, normalizeRecipes, updateRecipe } from '../recipes'
import { describeRepeat } from '../repeat'
import { WEEKDAYS, createRoutine, describeDays, editRoutine } from '../routines'
import { createTask } from '../tasks'
import { accountChoices, addTransaction, categoryChoices, editTransaction, guessCategory } from '../transactions'
import { TRIP_STATUSES, createBucketItem, createTrip, emptyTravel, updateBucketItem, updateTrip } from '../travel'
import { newVoyage, normalizeVoyage } from '../voyage'
import { categoriesFor } from './money'
import { listed, plural, sayDay } from './next'
import { asTitle, matching, plainWords } from './words'

/** Something Claude should put right, or tell you. */
export class Problem extends Error {}

export const given = (v) => (v == null || v === '' ? null : String(v).trim() || null)
const LONGEST = 4000
const MOST_LINES = 100
const FURTHEST_BACK = 366 * 2

const lines = (v, name) => {
  if (v == null) return null
  if (!Array.isArray(v)) throw new Problem(`${name} must be a list.`)
  return v.map((x) => String(x?.title ?? x ?? '').trim()).filter(Boolean).slice(0, MOST_LINES)
}
const day = (v, name = 'day') => {
  if (!given(v)) return null
  if (!isValidDateKey(v)) throw new Problem(`${name} must be a real date, like 2027-03-05.`)
  return v
}
const number = (v, name, from, to) => {
  if (given(v) == null) return null
  const n = Number(v)
  if (!(n >= from && n <= to)) throw new Problem(`${name} must be a number from ${from} to ${to}.`)
  return n
}
const oneOf = (v, name, list) => {
  if (!given(v)) return null
  if (!list.includes(v)) throw new Problem(`${name} must be one of: ${list.join(', ')}.`)
  return v
}
/** Without what wasn't given, so that stays as it was. */
const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined))
const sameName = (a, b) => plainWords(a) === plainWords(b)
/** More is added below what's there: something you wrote is never written over. */
const below = (was, more) => (more ? [String(was ?? '').trimEnd(), more.slice(0, LONGEST)].filter(Boolean).join('\n') : null)
const change = (list, id, fn) => list.map((x) => (x.id === id ? fn(x) : x))
const title = (v) => (given(v) ? asTitle(String(v)).slice(0, 160) : null)

// ---------- Things ----------

export const BOOK_STATUS = { 'want to read': 'want', reading: 'reading', finished: 'finished' }
const BUCKET_STATUS = { 'not started': 'not-started', 'in progress': 'in-progress', done: 'done' }
const DAY_IDS = WEEKDAYS.map((d) => d.toLowerCase())
const TIMES = ['morning', 'afternoon', 'evening', 'any']

/**
 * Each kind: its list, what it's called, and save(was, input, { data, now, today }) → { item, words } with, when it
 * changes more than its own list, data(d) → the planner. was: the one that's changed, or null for a new one.
 */
const THINGS = {
  project: {
    list: (d) => d.projects ?? [],
    put: (d, projects) => ({ ...d, projects }),
    nameOf: (x) => x.name,
    save(was, c, { data, now, today }) {
      const f = some({ name: title(c.name), description: below(was?.description, given(c.about)), targetDate: day(c.day) })
      let item = was ? { ...was, ...f, updatedAt: now.toISOString() } : createProject(f, now)
      if (typeof c.done === 'boolean' && c.done !== item.completed) item = toggleProject(item, now)
      const steps = lines(c.steps, 'steps') ?? []
      const tasks = steps.map((t) => createTask({ title: asTitle(t).slice(0, 200), projectId: item.id, category: data.settings?.defaultCategory }, now))
      return {
        item,
        words: [f.targetDate && `to finish ${sayDay(f.targetDate, today)}`, c.done === true && 'finished', c.done === false && was && 'open again', steps.length && `with ${plural(steps.length, 'task')}: ${listed(tasks.map((t) => t.title))}`],
        more: tasks.length,
        ...(tasks.length && { data: (d) => ({ ...d, tasks: [...d.tasks, ...tasks] }) }),
      }
    },
  },
  book: {
    list: (d) => d.books?.items ?? [],
    put: (d, items) => ({ ...d, books: { goals: {}, ...d.books, items } }),
    nameOf: (x) => x.title,
    save(was, c, { today }) {
      const status = BOOK_STATUS[oneOf(c.status, 'status', Object.keys(BOOK_STATUS))] ?? (given(c.rating) ? 'finished' : given(c.percent) ? 'reading' : null)
      const f = some({ title: title(c.name), author: given(c.author), status, progress: number(c.percent, 'percent', 0, 100), rating: number(c.rating, 'rating', 1, 5), pages: number(c.pages, 'pages', 1, 9999), finishedOn: status === 'finished' ? day(c.day) : null, notes: below(was?.notes, given(c.about)) })
      if (f.finishedOn > today) throw new Problem('A finished book needs a day that isn’t ahead.')
      const item = was ? updateBook(was, f, today) : createBook(f, today)
      return {
        item,
        words: [f.author && `by ${f.author}`, status && `${Object.keys(BOOK_STATUS).find((k) => BOOK_STATUS[k] === status)}`, item.status === 'reading' && f.progress != null && `${item.progress}% read`, item.rating && f.rating && `${item.rating} of 5 stars`],
        data: (d) => ({ ...d, books: noteReadingDay(d.books, was, item.status === 'want' ? null : item, today) }),
      }
    },
  },
  habit: {
    list: (d) => d.habits ?? [],
    put: (d, habits) => ({ ...d, habits }),
    nameOf: (x) => x.name,
    save(was, c, { now, today }) {
      const f = some({ name: title(c.name), target: number(c.times, 'times', 1, 10000), period: oneOf(c.each, 'each', ['day', 'week', 'month']) ?? (was ? null : 'day'), unit: given(c.unit) })
      const item = was ? normalizeHabit({ ...was, ...f, was: pastTargets(was, { target: was.target, ...f }, today) }) : createHabit(f, now)
      return { item, words: [`${item.target === 1 && !item.unit ? 'once' : `${item.target} ${item.unit || 'times'}`} a ${item.period}`] }
    },
  },
  routine: {
    list: (d) => d.routines ?? [],
    put: (d, routines) => ({ ...d, routines }),
    nameOf: (x) => x.name,
    save(was, c, { now, today }) {
      const days = lines(c.days, 'days')?.map((d) => DAY_IDS.indexOf(d.toLowerCase().slice(0, 3)))
      if (days?.includes(-1)) throw new Problem(`days must be from: ${DAY_IDS.join(', ')}.`)
      const steps = lines(c.steps, 'steps')
      if (!was && !steps?.length) throw new Problem('A routine needs its steps. Ask what they are, or suggest some.')
      // A step that stays keeps its tick.
      const f = { name: title(c.name) ?? was?.name, timeOfDay: oneOf(c.part_of_day, 'part_of_day', TIMES) ?? was?.timeOfDay ?? 'any', days: days ?? was?.days, steps: steps ? steps.map((t) => ({ title: asTitle(t), id: was?.steps.find((s) => sameName(s.title, t))?.id })) : was?.steps }
      const item = was ? editRoutine(was, f, today) : createRoutine(f, now)
      return { item, words: [(!was || days) && describeDays(item.days).toLowerCase(), (!was || c.part_of_day) && item.timeOfDay !== 'any' && `in the ${item.timeOfDay}`, steps && `with ${listed(item.steps.map((s) => s.title))}`] }
    },
  },
  'important date': {
    kind: 'date',
    list: (d) => d.dates ?? [],
    put: (d, dates) => ({ ...d, dates }),
    nameOf: (x) => x.title,
    save(was, c, { now, today }) {
      const f = some({ title: title(c.name), date: day(c.day), endDate: day(c.last_day, 'last_day'), yearly: typeof c.yearly === 'boolean' ? c.yearly : null, remindDays: number(c.remind_days, 'remind_days', 0, 365), category: given(c.category), notes: below(was?.notes, given(c.about)) })
      if (!was && !f.date) throw new Problem('An important date needs its day.')
      const item = was ? updateDate(was, f, now) : createDate(f, now)
      return { item, words: [(f.date || !was) && sayDay(item.date, today), f.endDate && item.endDate && `until ${sayDay(item.endDate, today).replace(/^on /, '')}`, f.yearly && 'every year', f.remindDays != null && `with a reminder ${plural(item.remindDays, 'day')} before`] }
    },
  },
  'bucket list': {
    kind: 'bucket',
    list: (d) => d.travel?.bucket ?? [],
    put: (d, bucket) => ({ ...d, travel: { ...emptyTravel(), ...d.travel, bucket } }),
    nameOf: (x) => x.title,
    save(was, c, { now, today }) {
      const status = c.done === true ? 'done' : BUCKET_STATUS[oneOf(c.status, 'status', Object.keys(BUCKET_STATUS))]
      const f = some({ title: title(c.name), status, category: given(c.category), location: given(c.place), priority: oneOf(c.priority, 'priority', ['high', 'medium', 'low']), doneOn: status === 'done' ? (day(c.day) ?? today) : null, notes: below(was?.notes, given(c.about)) })
      const item = was ? updateBucketItem(was, f) : createBucketItem(f, now)
      return { item, words: [f.location && `in ${f.location}`, status && Object.keys(BUCKET_STATUS).find((k) => BUCKET_STATUS[k] === status), f.priority && `${f.priority} priority`] }
    },
  },
  note: {
    list: (d) => d.notes ?? [],
    put: (d, notes) => ({ ...d, notes }),
    nameOf: noteTitle,
    unnamed: true,
    save(was, c, { now }) {
      if (!given(c.about)) throw new Problem('A note needs its words, in about.')
      return { item: createNote({ title: title(c.name) ?? '', body: String(c.about).slice(0, LONGEST * 2) }, now), words: [] }
    },
  },
  'life moment': {
    kind: 'moment',
    list: (d) => d.moments ?? [],
    put: (d, moments) => ({ ...d, moments }),
    nameOf: (x) => x.title,
    save(was, c, { data, now, today }) {
      const f = some({ title: title(c.name), date: day(c.day), kind: oneOf(c.category, 'category', MOMENT_KINDS), note: below(was?.note, given(c.about)) })
      if (!was && !f.date) throw new Problem('A life moment needs the day it happened.')
      if (f.date > today) throw new Problem('A life moment has already happened. For something ahead use an important date.')
      const all = saveMoment(data.moments ?? [], was ? { ...was, ...f } : f, now)
      return { item: was ? all.find((m) => m.id === was.id) : all.at(-1), words: [f.date && sayDay(f.date, today)] }
    },
  },
  recipe: {
    list: (d) => d.recipes?.items ?? [],
    put: (d, items) => ({ ...d, recipes: { ...(d.recipes ?? normalizeRecipes(null)), items } }),
    nameOf: (x) => x.name,
    save(was, c, { now }) {
      const f = some({ name: title(c.name), section: RECIPE_SECTIONS.find((s) => s.label.toLowerCase() === oneOf(c.meal, 'meal', RECIPE_SECTIONS.map((x) => x.label.toLowerCase())))?.id, summary: given(c.summary), ingredients: lines(c.ingredients, 'ingredients'), steps: lines(c.steps, 'steps'), serves: given(c.serves), prepMin: number(c.prep_minutes, 'prep_minutes', 0, 10000), cookMin: number(c.cook_minutes, 'cook_minutes', 0, 10000), tip: given(c.tip), favorite: typeof c.favorite === 'boolean' ? c.favorite : null, notes: below(was?.notes, given(c.note)) })
      if (!was && !(f.ingredients?.length && f.steps?.length)) throw new Problem('A new recipe needs its ingredients and steps. Fill in what you know, and ask only for what they have to decide.')
      // The total is worked out again when a part of it changes.
      const total = f.prepMin != null || f.cookMin != null ? { totalMin: null } : {}
      const item = was ? updateRecipe(was, { ...f, ...total }, now) : createRecipe(f, now)
      return { item, words: [f.section && `under ${RECIPE_SECTIONS.find((s) => s.id === f.section).label}`, f.ingredients && plural(f.ingredients.length, 'ingredient'), f.steps && plural(f.steps.length, 'step'), (f.prepMin != null || f.cookMin != null) && item.totalMin && `${item.totalMin} minutes`, f.favorite && 'a favorite'] }
    },
  },
  trip: {
    list: (d) => d.travel?.trips ?? [],
    put: (d, trips) => ({ ...d, travel: { ...emptyTravel(), ...d.travel, trips } }),
    nameOf: (x) => x.name,
    save(was, c, { now, today }) {
      const [from, to] = [day(c.from, 'from'), day(c.to, 'to')]
      const start = from ?? was?.startDate
      if (from && !to && was?.endDate && was.startDate) c = { ...c, to: addDays(from, daysBetween(was.startDate, was.endDate)) } // moved as a whole
      const end = day(c.to, 'to') ?? was?.endDate
      if (start && end && end < start) throw new Problem('to must be on or after from.')
      const status = oneOf(c.status, 'status', TRIP_STATUSES.map((s) => s.id))
      const plans = c.plans == null ? [] : c.plans
      if (!Array.isArray(plans)) throw new Problem('plans must be a list.')
      const fresh = plans.filter((p) => given(p?.name)).map((p) => ({ name: title(p.name), day: day(p.day), time: given(p.time) ?? '', booked: p.booked === true }))
      const pack = (lines(c.to_pack, 'to_pack') ?? []).map((t) => ({ text: asTitle(t) })).filter((p) => !was?.voyage?.packing?.some((x) => sameName(x.text, p.text)))
      const f = some({ name: title(c.name), destination: given(c.place), startDate: from, endDate: day(c.to, 'to'), status, companions: given(c.with), stay: given(c.stay), transport: given(c.travel_by), nextStep: given(c.next_step), notes: below(was?.notes, given(c.about)) })
      const plansNow = fresh.length ? { excursions: [...(was?.excursions ?? []), ...fresh] } : {}
      let item = was ? updateTrip(was, { ...f, ...plansNow }, now) : createTrip({ ...f, ...plansNow }, now)
      if (pack.length) {
        const voyage = item.voyage ?? newVoyage(item)
        item = { ...item, voyage: normalizeVoyage({ ...voyage, packing: [...voyage.packing, ...pack] }) }
      }
      return {
        item,
        words: [f.destination && !sameName(f.destination, item.name) && `to ${f.destination}`, f.startDate && `${sayDay(item.startDate, today)}${item.endDate ? ` until ${sayDay(item.endDate, today).replace(/^on /, '')}` : ''}`, !f.startDate && f.endDate && `until ${sayDay(item.endDate, today).replace(/^on /, '')}`, f.companions && `with ${f.companions}`, status && status, f.stay && `staying at ${f.stay}`, f.transport && `getting there: ${f.transport}`, f.nextStep && `next: ${f.nextStep}`, fresh.length && `planning ${listed(fresh.map((p) => p.name))}`, pack.length && `packing ${listed(pack.map((p) => p.text))}`],
      }
    },
  },
}
/** The kinds save_item takes; recipes and trips have tools of their own. */
export const ITEM_KINDS = Object.keys(THINGS).filter((k) => k !== 'recipe' && k !== 'trip')
/** The names these go by in the rest of the planner. */
export const SAVED_KINDS = Object.entries(THINGS).map(([k, t]) => t.kind ?? k).filter((k) => k !== 'note')
const CALLED = { 'bucket list': 'to the bucket list', recipe: 'to your recipes', book: 'to your books' }

/**
 * how: { id (of the one to change, or null), now, today }. In the answer `more` is how many other things came with it
 * (a project's tasks).
 */
export function saveThing(data, kind, input, { id = null, now, today }) {
  const thing = THINGS[kind]
  if (!thing) throw new Problem(`kind must be one of: ${ITEM_KINDS.join(', ')}.`)
  const list = thing.list(data)
  const was = id ? (list.find((x) => x.id === id) ?? null) : null
  if (id && !was) throw new Problem('That one is gone.')
  const name = title(input.name)
  if (!was && !name && !thing.unnamed) throw new Problem('Something new needs a name.')
  if (name && !thing.unnamed && list.some((x) => x.id !== id && !x.archived && sameName(thing.nameOf(x), name))) throw new Problem(`There is already ${kind === 'important date' ? 'an' : 'a'} ${kind === 'bucket list' ? 'bucket list item' : kind} called ${name}. Look it up and change that one with its id, or give this one another name.`)
  const done = thing.save(was, input, { data, now, today })
  const { item } = done
  if (was && JSON.stringify({ ...was, updatedAt: 0 }) === JSON.stringify({ ...item, updatedAt: 0 }) && !done.more) throw new Problem('It is already like that, so nothing would change.')
  let next = thing.put(data, was ? change(list, id, () => item) : [...list, item])
  if (done.data) next = done.data(next)
  const facts = done.words.filter(Boolean)
  const called = thing.nameOf(item)
  const start = !was ? (CALLED[kind] ? `Added ${called} ${CALLED[kind]}` : `Added the ${kind} ${called}`) : name && !sameName(name, thing.nameOf(was)) ? `The ${kind === 'bucket list' ? 'bucket list item' : kind} ${thing.nameOf(was)} is now ${called}` : `Changed ${called}`
  return { data: next, words: `${start}${facts.length ? `: ${facts.join(', ')}` : ''}`, item: { kind: thing.kind ?? kind, id: item.id }, more: done.more ?? 0 }
}

// ---------- Money ----------

export const MONEY_KINDS = ['bill', 'subscription', 'spending', 'income', 'move', 'goal', 'add to goal', 'budget', 'account']
const ACCOUNT_KINDS = { cash: 'cash', card: 'cards', loan: 'loans', investment: 'investments' }
export const ACCOUNT_TYPES = Object.keys(ACCOUNT_KINDS)
export const BILL_REPEATS = { weekly: { unit: 'week', interval: 1 }, 'every two weeks': { unit: 'week', interval: 2 }, monthly: { unit: 'month', interval: 1 }, 'every three months': { unit: 'month', interval: 3 }, 'every six months': { unit: 'month', interval: 6 }, yearly: { unit: 'year', interval: 1 }, once: null }

const amountIn = (v, name = 'amount') => {
  if (given(v) == null) return null
  const n = Math.round(Number(String(v).replace(/[$,]/g, '')) * 100) / 100
  if (!(n > 0 && n < 10_000_000)) throw new Problem(`${name} must be a number above 0.`)
  return n
}
const needed = (v, what) => {
  if (v == null) throw new Problem(`${what} Ask them, and never guess.`)
  return v
}

/** One of your accounts by name. */
function accountIn(words, budget, name = 'account') {
  if (!given(words)) return null
  const all = accountChoices(budget)
  const found = matching(String(words).replace(/^(?:my|the) | (?:account|card|credit card)$/gi, ''), all, (a) => a)
  if (found.length === 1) return found[0]
  throw new Problem(`${name}: ${found.length ? 'that could be any of' : 'they have no account like that. They have'} ${(found.length ? found : all).slice(0, 20).join(', ')}.`)
}
/** One of your categories. A bill or spending may go without. */
function categoryIn(words, budget, type, today) {
  if (!given(words)) return null
  const all = categoryChoices(budget, type, today)
  const found = type === 'income' ? matching(words, all, (c) => c) : categoriesFor(String(words), budget)
  if (found.length === 1) return found[0]
  throw new Problem(`category: ${found.length ? 'that could be any of' : 'they have no category like that. They have'} ${(found.length ? found : all).slice(0, 30).join(', ')}. Leave it out if none fits.`)
}

const appGoals = (data) => {
  if (data.settings?.moneySource !== 'app') throw new Problem('Their money is read from a spreadsheet, so goals and accounts are changed there.')
}

const MONEY = {
  bill(data, c, { was, now, today }) {
    const { budget } = data
    const repeat = c.repeat ? BILL_REPEATS[oneOf(c.repeat, 'repeat', Object.keys(BILL_REPEATS))] : undefined
    const isSub = c.kind === 'subscription' || Boolean(was?.subscription)
    const amount = amountIn(c.amount)
    const due = day(c.day)
    if (!was) {
      if (!title(c.name)) throw new Problem('A bill needs a name.')
      needed(amount, 'How much is it?')
      needed(due, 'When is it due next?')
      if (repeat === undefined) throw new Problem('repeat is missing: how often does it come? Use monthly when they gave a day of the month, and once for a single bill.')
    }
    const category = categoryIn(c.category, budget ?? { categories: [], transactions: [] }, 'expense', today)
    const f = {
      ...some({ name: title(c.name), amount, dueDate: due, autopay: typeof c.autopay === 'boolean' ? c.autopay : null, budgetCategory: category ? budget?.categories.find((x) => x.name === category)?.id : null, notes: below(was?.notes, given(c.note)) }),
      ...(repeat !== undefined && { repeat }),
      ...(isSub && (!was || c.cancelled != null) && { subscription: { category: '', account: '', started: '', ...was?.subscription, endedOn: c.cancelled === true ? (due ?? today) : null } }),
    }
    if (c.cancelled != null && !isSub) throw new Problem('Only a subscription can be cancelled. A bill that is over can be deleted on its page.')
    if (c.cancelled === true) delete f.dueDate
    const item = was ? updateBill(was, f, now) : createBill(f, now)
    const facts = [amount && money(amount), (amount || repeat !== undefined) && (item.repeat ? describeRepeat(item.repeat).toLowerCase() : 'once'), f.dueDate && `next due ${sayDay(item.dueDate, today)}`, f.autopay === true && 'paid automatically', f.autopay === false && was && 'not paid automatically', f.budgetCategory && `under ${category}`, c.cancelled === true && `cancelled from ${sayDay(item.subscription.endedOn, today).replace(/^on /, '')}`, c.cancelled === false && was && 'going again']
    return { data: { ...data, bills: was ? change(data.bills, was.id, () => item) : [...(data.bills ?? []), item] }, facts, item: { kind: 'bill', id: item.id }, name: `${was ? 'The' : 'New'} ${isSub ? 'subscription' : 'bill'} ${was?.name ?? item.name}${was && item.name !== was.name ? `, now called ${item.name}` : ''}` }
  },
  /** Spending and income. With an id: put right. */
  spending(data, c, { was, today }) {
    const { budget } = data
    const income = was ? was.type === 'income' : c.kind === 'income'
    if (was && was.type !== 'expense' && was.type !== 'income') throw new Problem('That one can only be changed on the Transactions page.')
    const on = day(c.day) ?? was?.date ?? today
    if (on > today) throw new Problem('That day is still ahead. Only what has happened goes in.')
    if (daysBetween(on, today) > FURTHEST_BACK) throw new Problem('That is too long ago. It can be added on the Transactions page.')
    const place = title(c.name) ?? was?.description
    if (!place) throw new Problem(income ? 'name is missing: who is it from?' : 'name is missing: where was it?')
    const amount = amountIn(c.amount) ?? (was ? Math.abs(was.amount) : needed(null, 'How much was it?'))
    const usual = was ? { category: was.category, account: was.account } : guessCategory(income ? budget.transactions.filter((t) => t.type === 'income') : budget.transactions.filter((t) => t.type !== 'income'), place)
    const fields = {
      type: income ? 'income' : 'expense', amount, date: on, description: place, notes: below(was?.notes, given(c.note)) ?? was?.notes ?? '',
      category: categoryIn(c.category, budget, income ? 'income' : 'expense', today) ?? usual?.category ?? (income ? 'Income' : ''),
      account: accountIn(c.account, budget) ?? usual?.account ?? '',
      ...(was && was.amount > 0 && !income && { back: true }),
    }
    const next = was ? editTransaction(budget, was.id, fields) : addTransaction(budget, fields)
    const item = was ? next.transactions.find((t) => t.id === was.id) : next.transactions.at(-1)
    return { data: { ...data, budget: next }, facts: [money(amount), fields.category ? `under ${fields.category}` : 'no category', fields.account ? `${income ? 'into' : 'from'} ${fields.account}` : 'no account', sayDay(on, today)], item: { kind: 'transaction', id: item.id }, name: `${was ? 'Changed' : income ? 'Money in from' : 'Spent at'} ${place}` }
  },
  move(data, c, { today }) {
    const { budget } = data
    const amount = needed(amountIn(c.amount), 'How much was moved?')
    const on = day(c.day) ?? today
    if (on > today) throw new Problem('That day is still ahead. Only what has happened goes in.')
    const from = needed(accountIn(c.account, budget), 'account is missing: where did it come from?')
    const to = needed(accountIn(c.to_account, budget, 'to_account'), 'to_account is missing: where did it go?')
    if (from === to) throw new Problem('account and to_account are the same.')
    const next = addTransaction(budget, { type: 'transfer', pair: true, amount, from, to, date: on, notes: given(c.note) ?? '' })
    return { data: { ...data, budget: next }, facts: [money(amount), sayDay(on, today)], item: { kind: 'transaction', id: next.transactions.at(-1).id }, name: `Moved from ${from} to ${to}` }
  },
  goal(data, c, { today }) {
    appGoals(data)
    const { goals } = seedMoneyPlans(data.budget, today)
    const was = goals.find((g) => given(c.name) && sameName(g.name, c.name)) ?? null
    const month = given(c.month)
    if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Problem('month must be like 2027-12.')
    const accountName = accountIn(c.account, data.budget)
    const f = { ...was, ...some({ name: title(c.name), target: amountIn(c.amount), targetMonth: month, monthly: amountIn(c.each_month, 'each_month'), accountId: accountName && data.budget.accounts?.list.find((a) => a.name === accountName)?.id, notes: below(was?.notes, given(c.note)) }) }
    if (!f.target) throw new Problem('amount is missing: how much do they want to save? Ask them, and never guess.')
    const { budget, error } = saveGoal(data.budget, was?.id ?? null, f, today)
    if (error) throw new Problem(error)
    const item = budget.moneyPlans.goals.find((g) => sameName(g.name, f.name))
    return { data: { ...data, budget }, facts: [money(item.target), month && `by ${monthName(month)}`, item.monthly && c.each_month != null && `${money(item.monthly)} a month`, accountName && `kept in ${accountName}`], item: { kind: 'goal', id: item.id }, name: `${was ? 'The' : 'New'} goal ${item.name}` }
  },
  'add to goal'(data, c, { today }) {
    appGoals(data)
    const { goals } = seedMoneyPlans(data.budget, today)
    const found = matching(String(c.name ?? ''), goals)
    if (found.length !== 1) throw new Problem(`Which goal? They have: ${goals.map((g) => g.name).join(', ') || 'none'}.`)
    const [goal] = found
    if (goal.accountId) throw new Problem(`${goal.name} follows the balance of an account, so it grows by itself when money is moved there. Use move, or change the account’s balance.`)
    const amount = needed(amountIn(c.amount), 'How much?')
    const budget = addToGoal(data.budget, goal.id, amount, today)
    return { data: { ...data, budget }, facts: [money(amount), `making ${money(budget.moneyPlans.goals.find((g) => g.id === goal.id).saved)} of ${money(goal.target)}`], item: { kind: 'goal', id: goal.id }, name: `Put toward ${goal.name}` }
  },
  budget(data, c, { today }) {
    const month = given(c.month) ?? today.slice(0, 7)
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Problem('month must be like 2027-03.')
    const name = title(c.name)
    if (!name) throw new Problem('name is missing: which category?')
    const amount = needed(amountIn(c.amount), 'How much a month?')
    const words = plainWords(name.replace(/ (?:budget|category)$/i, ''))
    const { categories } = data.budget
    const had = categories.filter((x) => plainWords(x.name) === words)
    const close = had.length ? had : categories.filter((x) => categoriesFor(name, data.budget).includes(x.name))
    if (close.length > 1) throw new Problem(`That could be any of: ${close.map((x) => x.name).join(', ')}.`)
    let { budget } = data
    let [category] = close
    if (!category) {
      const added = addBudgetCategory(budget, { name, group: 'variable' })
      if (added.error) throw new Problem(added.error)
      budget = added.budget
      category = budget.categories.at(-1)
    }
    const before = close.length ? (planFor(budget, month)[category.id] ?? null) : null
    return { data: { ...data, budget: setPlanned(budget, month, category.id, amount, today.slice(0, 7)) }, facts: [money(amount), `for ${monthName(month)} and the months after it that have no plan of their own`, before != null && `it was ${money(before)}`], item: { kind: 'budgetCategory', id: category.id }, name: `${close.length ? 'The budget for' : 'A new budget category,'} ${category.name}` }
  },
  account(data, c, { today }) {
    appGoals(data)
    const { budget } = data
    const open = (budget.accounts?.list ?? []).filter((a) => !a.closed)
    const balance = given(c.amount) == null ? null : Number(String(c.amount).replace(/[$,]/g, ''))
    if (balance == null || !Number.isFinite(balance)) throw new Problem('amount is missing: what is the balance, or for a card or loan what is owed? Ask them, and never guess.')
    const type = oneOf(c.type, 'type', ACCOUNT_TYPES)
    const found = matching(String(c.name ?? '').replace(/^(?:my|the) | (?:account)$/gi, ''), open)
    if (type) {
      if (!title(c.name)) throw new Problem('An account needs a name.')
      const added = addAccount(budget, { name: title(c.name), group: ACCOUNT_KINDS[type], balance, institution: given(c.note) }, today)
      if (added.error) throw new Problem(`${added.error} Leave type out to change its balance.`)
      const item = added.budget.accounts.list.at(-1)
      return { data: { ...data, budget: added.budget }, facts: [type, `${type === 'card' || type === 'loan' ? 'owing ' : ''}${money(item.balance)}`], item: { kind: 'account', id: item.id }, name: `New account ${item.name}` }
    }
    if (found.length !== 1) throw new Problem(`Which account? They have: ${open.map((a) => a.name).join(', ')}. For a new one give its type too.`)
    const changed = editAccount(budget, found[0].id, { balance }, today)
    if (changed.error) throw new Problem(changed.error)
    const next = loansFollowAccounts(changed.budget, [found[0].id], today)
    // (As it's shown, with what was entered since the last balance counted in.)
    const shown = (b) => followTransactions(b, today).accounts.list.find((a) => a.id === found[0].id)
    const item = shown(next)
    if (item.balance === shown(budget).balance) throw new Problem('It is already like that, so nothing would change.')
    return { data: { ...data, budget: next }, facts: [`${item.group === 'cards' || item.group === 'loans' ? 'owing ' : ''}${money(item.balance)} as of today`], item: { kind: 'account', id: item.id }, name: `The balance of ${item.name}` }
  },
}
MONEY.subscription = MONEY.bill
MONEY.income = MONEY.spending

/** how: { item: { kind, id } of the bill or transaction to change, or null, now, today }. */
export function saveMoney(data, input, { item = null, now, today }) {
  const kind = item?.kind === 'bill' ? 'bill' : item?.kind === 'transaction' ? 'spending' : input.kind
  if (!Object.hasOwn(MONEY, kind ?? '')) throw new Problem(`kind must be one of: ${MONEY_KINDS.join(', ')}.`)
  if (item && item.kind !== 'bill' && item.kind !== 'transaction') throw new Problem('Only the id of a bill or a transaction can go with this.')
  if (!data.budget && kind !== 'bill' && kind !== 'subscription') throw new Problem('There is no money in the planner yet.')
  const was = item ? (item.kind === 'bill' ? data.bills : data.budget.transactions).find((x) => x.id === item.id) : null
  if (item && !was) throw new Problem('That one is gone.')
  if (!item && (kind === 'bill' || kind === 'subscription') && given(input.name)) {
    const had = (data.bills ?? []).find((b) => !b.done && !isCancelled(b, today) && sameName(b.name, input.name))
    if (had) throw new Problem(`There is already a ${had.subscription ? 'subscription' : 'bill'} called ${had.name}. Change that one with its id from money_now.`)
  }
  const done = MONEY[kind](data, input, { was, now, today })
  if (JSON.stringify(done.data) === JSON.stringify(data)) throw new Problem('It is already like that, so nothing would change.')
  const facts = done.facts.filter(Boolean)
  const line = (list) => `${done.name}${list.length ? `: ${list.join(', ')}` : ''}`
  return { data: done.data, words: line(facts), said: line(facts.filter((f) => !f.includes('$'))), facts, name: done.name, item: done.item }
}
