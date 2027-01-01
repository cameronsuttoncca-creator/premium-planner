// The trash (Step 214): what you delete is kept for 30 days, so it can come back.
//
// data.trash: [{ id, kind, at, index, items, …extra }], oldest first. `items` is what the delete took out
// of its list (two rows for a move between accounts), `index` where it was, and the extra fields are what
// the delete changed elsewhere (a project's tasks, the meals a recipe was planned for).
//
// putInTrash compares the data before and after a delete, so the delete rules themselves don't know about
// the trash. An entry's id comes from the item's, so deleting the same thing on two devices is one entry.

import { addDays, daysBetween, fromDateKey, toDateKey } from './dates'
import { isOpen } from './tasks'
import { DAYS, MEALS, setPlanCell } from './recipes'
import { followKeys } from './tripSpending'
import { noteTitle } from './notes'
import { formatMoney } from './money'
import { deleteTransaction } from './transactions'
import { PROJECT_TEMPLATES } from './projectTemplates'

export const TRASH_DAYS = 30
const MAX_ENTRIES = 1000

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const inBudget = (d, patch) => ({ ...d, budget: { ...d.budget, ...patch } })
const inPlans = (d, patch) => inBudget(d, { moneyPlans: { ...d.budget.moneyPlans, ...patch } })
const inTravel = (key) => ({ get: (d) => d.travel?.[key], set: (d, list) => ({ ...d, travel: { ...d.travel, [key]: list } }) })
const top = (key) => ({ get: (d) => d[key], set: (d, list) => ({ ...d, [key]: list }) })

/** Each kind of thing: what it's called, where its list is, and the name shown in the trash. */
export const TRASH_KINDS = {
  task: { label: 'Task', ...top('tasks'), name: (x) => x.title },
  project: { label: 'Project', ...top('projects'), name: (x) => x.name },
  habit: { label: 'Habit', ...top('habits'), name: (x) => x.name },
  routine: { label: 'Routine', ...top('routines'), name: (x) => x.name },
  note: { label: 'Note', ...top('notes'), name: (x) => noteTitle(x) },
  date: { label: 'Date', ...top('dates'), name: (x) => x.title },
  event: { label: 'Event', get: (d) => d.calendar?.events, set: (d, events) => (d.calendar ? { ...d, calendar: { ...d.calendar, events } } : d), name: (x) => x.title },
  moment: { label: 'Life moment', ...top('moments'), name: (x) => x.title },
  bill: { label: 'Bill', ...top('bills'), name: (x) => x.name },
  transaction: {
    label: 'Transaction',
    get: (d) => d.budget?.transactions,
    set: (d, transactions) => inBudget(d, { transactions }),
    name: (x) => `${x.description || x.category || 'Transaction'} · ${formatMoney(Math.abs(x.amount))}`,
  },
  budgetCategory: { label: 'Budget category', get: (d) => d.budget?.categories, set: (d, categories) => inBudget(d, { categories }), name: (x) => x.name },
  goal: { label: 'Savings goal', get: (d) => d.budget?.moneyPlans?.goals, set: (d, goals) => inPlans(d, { goals }), name: (x) => x.name },
  loan: { label: 'Debt', get: (d) => d.budget?.moneyPlans?.debt?.loans, set: (d, loans) => inPlans(d, { debt: { ...d.budget.moneyPlans.debt, loans } }), name: (x) => x.name },
  holding: { label: 'Investment', get: (d) => d.budget?.moneyPlans?.holdings, set: (d, holdings) => inPlans(d, { holdings }), name: (x) => x.ticker || x.name },
  book: { label: 'Book', get: (d) => d.books?.items, set: (d, items) => ({ ...d, books: { ...d.books, items } }), name: (x) => x.title },
  recipe: { label: 'Recipe', get: (d) => d.recipes?.items, set: (d, items) => ({ ...d, recipes: { ...d.recipes, items } }), name: (x) => x.name },
  health: { label: 'Health log', key: 'date', get: (d) => d.health?.entries, set: (d, entries) => ({ ...d, health: { ...d.health, entries } }), name: (x) => fromDateKey(x.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) },
  trip: { label: 'Trip', ...inTravel('trips'), name: (x) => x.name },
  bucket: { label: 'Bucket list', ...inTravel('bucket'), name: (x) => x.name || x.title },
  stop: { label: 'Travel Log stop', ...inTravel('stops'), name: (x) => x.city || x.destination || x.trip },
  experience: { label: 'Experience', ...inTravel('experiences'), name: (x) => x.name },
}
const keyOf = (kind) => TRASH_KINDS[kind].key ?? 'id'

const plainly = (d, kind, id) => {
  const { get, set } = TRASH_KINDS[kind]
  return set(d, get(d).filter((x) => x[keyOf(kind)] !== id))
}
/** What deleting one of these also changes elsewhere. Budget categories and money plans have rules of their own. */
const outOf = {
  /** Its tasks are kept, and become "No project". */
  project: (d, id) => ({ ...plainly(d, 'project', id), tasks: d.tasks.map((t) => (t.projectId === id ? { ...t, projectId: null } : t)) }),
  /** Meals that used it keep its name as plain text. */
  recipe: (d, id) => {
    const name = d.recipes.items.find((x) => x.id === id)?.name ?? ''
    let { plan } = d.recipes
    for (const day of DAYS) for (const m of MEALS) if (plan[day.id][m.id].recipeId === id) plan = setPlanCell(plan, day.id, m.id, { text: name })
    const next = plainly(d, 'recipe', id)
    return { ...next, recipes: { ...next.recipes, plan } }
  },
  transaction: (d, id) => {
    const budget = deleteTransaction(d.budget, id)
    const trips = followKeys(d.travel.trips, d.budget.transactions, budget.transactions)
    return { ...d, budget, ...(trips === d.travel.trips ? {} : { travel: { ...d.travel, trips } }) }
  },
}
/** The planner without one thing, by every rule for deleting it. putInTrash then puts it in the trash. */
export const takeOut = (data, kind, id) => (outOf[kind] ?? ((d) => plainly(d, kind, id)))(data, id)

/** What the delete changed besides taking the item out, for undoing it. */
const extras = {
  project: (before, [p]) => ({ taskIds: before.tasks.filter((t) => t.projectId === p.id).map((t) => t.id) }),
  recipe: (before, [r]) => ({ meals: DAYS.flatMap((d) => MEALS.filter((m) => before.recipes.plan[d.id][m.id].recipeId === r.id).map((m) => `${d.id}.${m.id}`)) }),
  budgetCategory: (before, [c]) => ({ planned: Object.fromEntries(Object.entries(before.budget.plans).filter(([, plan]) => c.id in plan).map(([month, plan]) => [month, plan[c.id]])) }),
}

/** Clean a saved trash. What's inside each item is checked when it's put back. */
export function normalizeTrash(raw) {
  const byId = new Map()
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!isObj(e) || typeof e.id !== 'string' || !Object.hasOwn(TRASH_KINDS, e.kind) || Number.isNaN(Date.parse(e.at))) continue
    const items = (Array.isArray(e.items) ? e.items : []).filter((x) => isObj(x) && typeof x[keyOf(e.kind)] === 'string')
    if (items.length) byId.set(e.id, { ...e, index: Number.isInteger(e.index) && e.index >= 0 ? e.index : 0, items })
  }
  return [...byId.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(-MAX_ENTRIES)
}

const withTrash = (data, entries) => {
  const { trash: _, ...rest } = data
  return entries.length ? { ...rest, trash: entries } : rest // no empty list, so data that never had one stays the same
}

/** Days until an entry is gone for good (0 = today). */
export const daysLeft = (entry, now = new Date()) => daysBetween(toDateKey(now), addDays(toDateKey(new Date(entry.at)), TRASH_DAYS))

/** Take out what's been there for 30 days. The same object back when nothing is. */
export function dropExpired(data, now = new Date()) {
  const trash = data.trash ?? []
  const keep = trash.filter((e) => daysLeft(e, now) > 0)
  return keep.length === trash.length ? data : withTrash(data, keep)
}

/** After a delete: whatever is no longer in `kind`'s list goes in the trash. */
export function putInTrash(before, after, kind, at = new Date().toISOString()) {
  const { get } = TRASH_KINDS[kind]
  const key = keyOf(kind)
  const list = get(before) ?? []
  const left = new Set((get(after) ?? []).map((x) => x[key]))
  const items = list.filter((x) => !left.has(x[key]))
  if (!items.length) return after
  const id = `${kind}:${items[0][key]}`
  const entry = { id, kind, at, index: list.indexOf(items[0]), items, ...extras[kind]?.(before, items) }
  return withTrash(after, [...(dropExpired(after, new Date(at)).trash ?? []).filter((e) => e.id !== id), entry].slice(-MAX_ENTRIES))
}

/** Several tasks at once, as one entry in the trash (Step 294). */
export function trashTasks(data, ids, at = new Date().toISOString()) {
  const gone = new Set(ids)
  return putInTrash(data, { ...data, tasks: data.tasks.filter((t) => !gone.has(t.id)) }, 'task', at)
}

/**
 * Delete a project along with its open tasks (Step 294). Finished ones are kept, as part of what you've done. The tasks
 * are an entry of their own with the same time, and come back when the project does.
 */
export function trashProjectAndTasks(data, id, at = new Date().toISOString()) {
  const after = putInTrash(data, takeOut(data, 'project', id), 'project', at)
  const open = new Set(data.tasks.filter((t) => t.projectId === id && isOpen(t)).map((t) => t.id))
  // From the tasks as they were, so that the trash keeps their link to the project.
  const { trash } = trashTasks({ ...after, tasks: data.tasks }, open, at)
  return { ...after, tasks: after.tasks.filter((t) => !open.has(t.id)), ...(trash && { trash }) }
}

/** The ready-made project a task is a session of: the same title, and a step in common (Step 295). */
const readyMade = (t) => PROJECT_TEMPLATES.find((p) => p.sessions.some((s) => s.title === t.title && s.steps.some((step) => t.subtasks?.some((x) => x.title === step))))

/**
 * Which of these tasks look left over from deleted projects, and those projects' names (Step 294). The trash knows, for
 * 30 days or until it's emptied; after that, sessions of ready-made projects are still recognized (Step 295).
 */
export function leftFromProjects(tasks, trash = []) {
  const from = new Map(trash.filter((e) => e.kind === 'project').flatMap((e) => (Array.isArray(e.taskIds) ? e.taskIds : []).map((id) => [id, trashName(e)])))
  const left = tasks.filter((t) => !t.projectId).map((t) => [t.id, from.get(t.id) ?? readyMade(t)?.name]).filter(([, name]) => name)
  return { ids: left.map(([id]) => id), names: [...new Set(left.map(([, name]) => name))] }
}

const putBack = {
  project: (d, e) => ({ ...d, tasks: d.tasks.map((t) => (!t.projectId && e.taskIds?.includes(t.id) ? { ...t, projectId: e.items[0].id } : t)) }),
  recipe: (d, e) => {
    const { id, name } = e.items[0]
    let { plan } = d.recipes
    for (const meal of Array.isArray(e.meals) ? e.meals : []) {
      const [day, m] = String(meal).split('.')
      const cell = plan[day]?.[m]
      if (cell && !cell.recipeId && cell.text === name.trim()) plan = setPlanCell(plan, day, m, { recipeId: id })
    }
    return { ...d, recipes: { ...d.recipes, plan } }
  },
  budgetCategory: (d, e) => {
    const plans = { ...d.budget.plans }
    for (const [month, amount] of Object.entries(isObj(e.planned) ? e.planned : {})) if (plans[month]) plans[month] = { [e.items[0].id]: amount, ...plans[month] }
    return inBudget(d, { plans })
  },
  transaction: (d, e, before) => {
    // A spreadsheet row may be read again, and trips keep pointing to the same transactions.
    const back = new Set(e.items.map((x) => x.id))
    const { sheetDeleted = [], ...budget } = d.budget
    const still = sheetDeleted.filter((id) => !back.has(id))
    const trips = followKeys(d.travel.trips, before.budget.transactions, budget.transactions)
    return { ...d, budget: still.length ? { ...budget, sheetDeleted: still } : budget, ...(trips === d.travel.trips ? {} : { travel: { ...d.travel, trips } }) }
  },
}

/** Is something in its place already (a health log written again for that day)? Then it can't be put back. */
export function placeTaken(data, entry) {
  if (entry.kind !== 'health') return false
  const have = new Set((TRASH_KINDS.health.get(data) ?? []).map((x) => x.date))
  return entry.items.some((x) => have.has(x.date))
}

/**
 * Put an entry back where it was. `clean` checks the result (normalizeData), because what an item points
 * to, like its category or project, may be gone by now.
 */
export function restoreFromTrash(data, id, clean = (d) => d) {
  const entry = (data.trash ?? []).find((e) => e.id === id)
  if (!entry || placeTaken(data, entry)) return data
  if (entry.kind === 'project') {
    const its = data.trash.find((e) => e.kind === 'task' && e.at === entry.at && e.items.every((t) => t.projectId === entry.items[0].id))
    if (its) data = restoreFromTrash(data, its.id)
  }
  const { get, set } = TRASH_KINDS[entry.kind]
  const key = keyOf(entry.kind)
  const list = get(data) ?? []
  const have = new Set(list.map((x) => x[key]))
  const items = entry.items.filter((x) => !have.has(x[key]))
  let next = withTrash(data, data.trash.filter((e) => e.id !== id))
  if (items.length) {
    if (['goal', 'loan', 'holding'].includes(entry.kind) && !next.budget.moneyPlans) return data
    const at = Math.min(entry.index, list.length)
    next = set(next, [...list.slice(0, at), ...items, ...list.slice(at)])
    next = putBack[entry.kind]?.(next, entry, data) ?? next
  }
  return clean(next)
}

/** Delete for good: one entry, or (no id) everything. */
export const emptyTrash = (data, id = null) => (data.trash?.length ? withTrash(data, id === null ? [] : data.trash.filter((e) => e.id !== id)) : data)

export const trashName = (entry) =>
  String(TRASH_KINDS[entry.kind].name(entry.items[0]) || TRASH_KINDS[entry.kind].label) + (entry.kind === 'task' && entry.items.length > 1 ? ` and ${entry.items.length - 1} more` : '')

/**
 * After merging two devices: something deleted on one but changed on the other stays deleted, and the
 * trash keeps the changed version (`kept`: Map(id → item)).
 */
export function keepNewerInTrash(data, kept) {
  if (!data.trash?.length || !kept.size) return data
  let changed = false
  const trash = data.trash.map((e) => {
    if (!e.items.some((x) => kept.has(x.id))) return e
    changed = true
    return { ...e, items: e.items.map((x) => kept.get(x.id) ?? x) }
  })
  return changed ? { ...data, trash } : data
}
