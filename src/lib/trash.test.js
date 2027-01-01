// The trash (Step 214). Run with: npm test

import { describe, expect, it } from 'vitest'
import { TRASH_KINDS, daysLeft, dropExpired, emptyTrash, normalizeTrash, leftFromProjects, placeTaken, putInTrash, restoreFromTrash, takeOut, trashName, trashProjectAndTasks, trashTasks } from './trash'
import { emptyData, normalizeData } from './storage'
import { mergeData } from './syncMerge'
import { createTask } from './tasks'
import { createProject } from './projects'
import { createHabit } from './habits'
import { createRoutine } from './routines'
import { createBill } from './bills'
import { createRecipe, setPlanCell } from './recipes'
import { deleteBudgetCategory, setPlanned } from './budget'
import { deleteTransaction, makeTransaction, makeTransferPair } from './transactions'
import { deleteGoal, saveGoal, seedMoneyPlans } from './moneyPlans'

const at = '2026-12-24T12:00:00.000Z'
const now = new Date(at)
const base = () => normalizeData(emptyData())
const remove = (d, kind, id) => {
  const { get, set, key = 'id' } = TRASH_KINDS[kind]
  return putInTrash(d, set(d, get(d).filter((x) => x[key] !== id)), kind, at)
}
const back = (d, id) => restoreFromTrash(d, id, normalizeData)
const task = (title, more = {}) => createTask({ title, priority: 'medium', category: 'personal', ...more })

describe('deleting and restoring', () => {
  it('puts everything back exactly as it was, in its place', () => {
    const tasks = ['a', 'b', 'c'].map((t) => task(t))
    const before = normalizeData({ ...base(), tasks, habits: [createHabit({ name: 'Walk' })], routines: [createRoutine({ name: 'Morning', steps: [{ title: 'Stretch' }] })], bills: [createBill({ name: 'Rent', amount: 1200, dueDate: '2027-01-01' })] })
    for (const [kind, item] of [['task', before.tasks[1]], ['habit', before.habits[0]], ['routine', before.routines[0]], ['bill', before.bills[0]]]) {
      const after = remove(before, kind, item.id)
      expect(TRASH_KINDS[kind].get(after)).not.toContainEqual(item)
      expect(after.trash).toHaveLength(1)
      expect(normalizeData(JSON.parse(JSON.stringify(after)))).toEqual(after)
      expect(back(after, `${kind}:${item.id}`)).toEqual(before)
    }
  })
  it('reaches every list, and names what is in it', () => {
    const item = { id: 'x', name: 'Thing', title: 'Thing', city: 'Thing', description: 'Thing', amount: -5, date: '2026-12-01', ticker: 'THG', body: 'Thing', text: 'Thing' }
    const start = { ...base(), budget: { ...base().budget, moneyPlans: seedMoneyPlans(base().budget, '2026-12-24') }, calendar: { categories: [], events: [] } }
    for (const kind of Object.keys(TRASH_KINDS)) {
      const { get, set, key = 'id' } = TRASH_KINDS[kind]
      expect(Array.isArray(get(start)), kind).toBe(true)
      const before = set(start, [item])
      const id = `${kind}:${item[key]}`
      const after = remove(before, kind, item[key])
      expect(after.trash.map((e) => e.id), kind).toEqual([id])
      expect(trashName(after.trash[0]), kind).toMatch(/Thing|THG|Dec 1/)
      expect(get(restoreFromTrash(after, id)), kind).toEqual([item])
    }
  })
  it('gives a project its tasks back, but not ones moved elsewhere since', () => {
    const [p, other] = [createProject({ name: 'Garden' }), createProject({ name: 'House' })]
    const tasks = [task('Dig', { projectId: p.id }), task('Plant', { projectId: p.id }), task('Paint')]
    const before = normalizeData({ ...base(), projects: [p, other], tasks })
    const gone = putInTrash(before, { ...before, projects: [other], tasks: before.tasks.map((t) => ({ ...t, projectId: null })) }, 'project', at)
    const moved = { ...gone, tasks: gone.tasks.map((t) => (t.title === 'Plant' ? { ...t, projectId: other.id } : t)) }
    expect(back(moved, `project:${p.id}`).tasks.map((t) => t.projectId)).toEqual([p.id, other.id, null])
  })
  it('deletes a project with its open tasks, and brings them back together (Step 294)', () => {
    const p = createProject({ name: 'Closet' })
    const tasks = [task('Loose'), task('Sort', { projectId: p.id }), task('Donate', { projectId: p.id }), { ...task('Measure', { projectId: p.id }), status: 'completed', completed: true, completedAt: at }]
    const before = normalizeData({ ...base(), projects: [p], tasks })
    const gone = trashProjectAndTasks(before, p.id, at)
    expect(gone.projects).toEqual([])
    expect(gone.tasks.map((t) => [t.title, t.projectId])).toEqual([['Loose', null], ['Measure', null]])
    expect(gone.trash.map(trashName)).toEqual(['Closet', 'Sort and 1 more'])
    expect(normalizeData(JSON.parse(JSON.stringify(gone)))).toEqual(gone)
    expect(back(gone, `project:${p.id}`)).toEqual(before)
    // The tasks first, then the project: they find each other again.
    const loose = back(gone, `task:${tasks[1].id}`)
    expect(loose.tasks.find((t) => t.title === 'Sort').projectId).toBeNull()
    expect(back(loose, `project:${p.id}`)).toEqual(before)
    // Nothing open: only the project goes.
    expect(trashProjectAndTasks({ ...before, tasks: [before.tasks[0], before.tasks[3]] }, p.id, at).trash).toHaveLength(1)
  })
  it('finds what stayed behind from deleted projects, and deletes it in one go (Step 294)', () => {
    const [p, q] = [createProject({ name: 'Closet' }), createProject({ name: 'Garage' })]
    const before = normalizeData({ ...base(), projects: [p, q], tasks: [task('Loose'), task('Sort', { projectId: p.id }), task('Donate', { projectId: p.id }), task('Sweep', { projectId: p.id })] })
    const kept = putInTrash(before, takeOut(before, 'project', p.id), 'project', at)
    const moved = { ...kept, tasks: kept.tasks.map((t) => (t.title === 'Sweep' ? { ...t, projectId: q.id } : t)) }
    const left = leftFromProjects(moved.tasks, moved.trash)
    expect(left).toEqual({ ids: [before.tasks[1].id, before.tasks[2].id], names: ['Closet'] })
    expect(leftFromProjects(before.tasks, undefined)).toEqual({ ids: [], names: [] })
    // Without the trash, only sessions of ready-made projects: the title and a step (Step 295).
    const session = task('Quick checks', { subtasks: [{ title: 'Change the air filter' }] })
    const own = [task('Quick checks'), task('Clothes', { subtasks: [{ title: 'Buy socks' }] }), { ...session, id: 'in', projectId: q.id }]
    expect(leftFromProjects([session, ...own])).toEqual({ ids: [session.id], names: ['Seasonal clean'] })
    const clean = trashTasks(moved, left.ids, '2026-12-25T12:00:00.000Z')
    expect(clean.tasks.map((t) => t.title)).toEqual(['Loose', 'Sweep'])
    expect(back(clean, `task:${left.ids[0]}`)).toEqual(moved)
  })
  it('puts a recipe back in the meals it was planned for', () => {
    const r = createRecipe({ name: 'Chili' })
    const d = base()
    let plan = setPlanCell(d.recipes.plan, 'mon', 'dinner', { recipeId: r.id })
    const before = normalizeData({ ...d, recipes: { ...d.recipes, items: [r], plan } })
    plan = setPlanCell(setPlanCell(plan, 'mon', 'dinner', { text: 'Chili' }), 'tue', 'dinner', { text: 'Chili' })
    const gone = putInTrash(before, { ...before, recipes: { ...before.recipes, items: [], plan } }, 'recipe', at)
    const after = back(gone, `recipe:${r.id}`)
    expect(after.recipes.plan.mon.dinner.recipeId).toBe(r.id)
    expect(after.recipes.plan.tue.dinner).toEqual({ recipeId: null, text: 'Chili' }) // typed by hand
  })
  it('gives a budget category its planned amounts back', () => {
    const d = base()
    const c = d.budget.categories[0]
    const before = normalizeData({ ...d, budget: setPlanned(d.budget, '2026-12', c.id, 250) })
    const gone = putInTrash(before, { ...before, budget: deleteBudgetCategory(before.budget, c.id) }, 'budgetCategory', at)
    expect(gone.budget.plans['2026-12'][c.id]).toBeUndefined()
    expect(back(gone, `budgetCategory:${c.id}`).budget).toEqual(before.budget)
  })
  it('restores both halves of a move, and lets a spreadsheet row be read again', () => {
    const d = base()
    const pair = makeTransferPair({ date: '2026-12-20', amount: 100, from: 'Checking', to: 'Savings', account: 'Checking', toAccount: 'Savings', type: 'transfer' }, ['p1', 'p2'])
    const row = { ...makeTransaction({ date: '2026-12-21', amount: 20, description: 'Shop', account: 'Card', type: 'expense' }), id: 'sheet-1', origin: 'sheet' }
    const before = normalizeData({ ...d, budget: { ...d.budget, transactions: [...pair, row] } })
    const del = (x, id) => putInTrash(x, { ...x, budget: deleteTransaction(x.budget, id) }, 'transaction', at)
    const gone = del(del(before, pair[1].id), 'sheet-1')
    expect(gone.budget.transactions).toEqual([])
    expect(gone.trash).toHaveLength(2)
    expect(gone.budget.sheetDeleted).toEqual(['sheet-1'])
    const after = gone.trash.reduceRight((x, e) => back(x, e.id), gone)
    expect(after).toEqual(before)
  })
  it('works for savings goals', () => {
    const d = base()
    const { budget } = saveGoal(d.budget, null, { name: 'Trip', target: 500, saved: 20 }, '2026-12-24')
    const before = normalizeData({ ...d, budget })
    const id = before.budget.moneyPlans.goals.at(-1).id
    const gone = putInTrash(before, { ...before, budget: deleteGoal(before.budget, id, '2026-12-24') }, 'goal', at)
    expect(gone.trash).toHaveLength(1)
    expect(back(gone, `goal:${id}`).budget.moneyPlans.goals).toEqual(before.budget.moneyPlans.goals)
  })
  it('copes when what an item pointed to is gone, and never replaces a newer health log', () => {
    const before = normalizeData({ ...base(), tasks: [task('Call')] })
    const gone = remove(before, 'task', before.tasks[0].id)
    gone.trash[0].items[0] = { ...gone.trash[0].items[0], category: 'not-there', projectId: 'nor-this' }
    const [t] = back(gone, gone.trash[0].id).tasks
    expect(t.projectId).toBeNull()
    expect(before.categories.some((c) => c.id === t.category)).toBe(true)

    const day = { ...base(), health: { ...base().health, entries: [{ date: '2026-12-01', notes: 'old' }] } }
    const without = remove(day, 'health', '2026-12-01')
    const again = { ...without, health: { ...without.health, entries: [{ date: '2026-12-01', notes: 'new' }] } }
    expect(placeTaken(again, again.trash[0])).toBe(true)
    expect(restoreFromTrash(again, 'health:2026-12-01')).toBe(again)
  })
})

describe('keeping it tidy', () => {
  const d = remove(normalizeData({ ...base(), tasks: [task('x')] }), 'task', undefined)
  it('leaves nothing behind when nothing was deleted, or when it is emptied', () => {
    expect('trash' in d).toBe(false)
    const one = remove(d, 'task', d.tasks[0].id)
    expect('trash' in emptyTrash(one)).toBe(false)
    expect('trash' in emptyTrash(one, one.trash[0].id)).toBe(false)
    expect('trash' in normalizeData(one)).toBe(true)
  })
  it('lets go after 30 days', () => {
    const one = remove(d, 'task', d.tasks[0].id)
    expect(daysLeft(one.trash[0], now)).toBe(30)
    expect(dropExpired(one, new Date('2027-01-22T12:00:00Z'))).toBe(one)
    expect('trash' in dropExpired(one, new Date('2027-01-23T12:00:00Z'))).toBe(false)
  })
  it('skips damaged entries', () => {
    expect(normalizeTrash([null, { id: 'a', kind: 'constructor', at, items: [{ id: 'x' }] }, { id: 'a', kind: 'task', at: 'soon', items: [{ id: 'x' }] }, { id: 'a', kind: 'task', at, items: [3] }])).toEqual([])
  })
})

describe('two devices', () => {
  const start = normalizeData({ ...base(), tasks: [task('One'), task('Two')] })
  const id = start.tasks[0].id
  const merge = (b, l, r) => normalizeData(mergeData(b, l, r).data)
  it('deleted on both is one entry; deleted on one reaches the other', () => {
    const gone = remove(start, 'task', id)
    const both = merge(start, gone, { ...remove(start, 'task', id) })
    expect(both.trash).toHaveLength(1)
    const other = merge(start, gone, { ...start, tasks: [...start.tasks, task('Three')] })
    expect(other.tasks.map((t) => t.title)).toEqual(['Two', 'Three'])
    expect(other.trash).toHaveLength(1)
  })
  it('restored on one, with other changes on the other, is back once', () => {
    const gone = remove(start, 'task', id)
    const changed = remove(gone, 'task', start.tasks[1].id)
    for (const [l, r] of [[back(gone, `task:${id}`), changed], [changed, back(gone, `task:${id}`)]]) {
      const m = merge(gone, l, r)
      expect(m.tasks.map((t) => t.title)).toEqual(['One'])
      expect(m.trash.map((e) => e.id)).toEqual([`task:${start.tasks[1].id}`])
    }
    const twice = merge(gone, back(gone, `task:${id}`), back(gone, `task:${id}`))
    expect(twice).toEqual(back(gone, `task:${id}`))
  })
  it('keeps the changed version when one device deleted it and the other changed it', () => {
    const edited = { ...start, tasks: start.tasks.map((t) => (t.id === id ? { ...t, notes: 'Bring the keys', updatedAt: '2026-12-25T00:00:00.000Z' } : t)) }
    for (const [l, r] of [[remove(start, 'task', id), edited], [edited, remove(start, 'task', id)]]) {
      const m = merge(start, l, r)
      expect(m.tasks).toHaveLength(1)
      expect(back(m, `task:${id}`).tasks[0].notes).toBe('Bring the keys')
    }
  })
})
