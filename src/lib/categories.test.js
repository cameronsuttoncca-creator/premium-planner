// Automatic checks for editable categories. Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CATEGORIES,
  addCategory,
  categoryNameProblem,
  deleteCategory,
  deleteProblem,
  editCategory,
  moveCategory,
  normalizeCategories,
  resolveDefaultCategory,
} from './categories'
import { STORAGE_KEY, loadData, normalizeData, parseBackupText, toBackupText } from './storage'

const list = () => DEFAULT_CATEGORIES.map((c) => ({ ...c }))

function memoryStorage(initial = {}) {
  const store = { ...initial }
  return { store, getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)) }
}

describe('upgrading saved data (version 2 → 3)', () => {
  const v2 = {
    version: 2,
    settings: { name: 'Cameron', lastBackupAt: null },
    projects: [],
    tasks: [
      { id: 'a', title: 'Pay rent', category: 'finance' },
      { id: 'b', title: 'Run', category: 'air-force' },
    ],
  }
  it('adds the original 11 categories and Personal as the default; tasks keep their category', () => {
    const d = normalizeData(v2)
    expect(d.version).toBeGreaterThanOrEqual(3)
    expect(d.categories.map((c) => c.label)).toEqual(DEFAULT_CATEGORIES.map((c) => c.label))
    expect(d.settings.defaultCategory).toBe('personal')
    expect(d.tasks.map((t) => t.category)).toEqual(['finance', 'air-force'])
  })
  it('keeps an untouched copy of the version 2 data', () => {
    const s = memoryStorage({ [STORAGE_KEY]: JSON.stringify(v2) })
    loadData(s)
    expect(JSON.parse(s.store['premium-planner:copy-before-upgrade-v2'])).toEqual(v2)
  })
  it('a task with a category that no longer exists moves to the default', () => {
    const d = normalizeData({ ...v2, version: 3, categories: [{ id: 'finance', label: 'Money', color: '#5fd47f' }, { id: 'x', label: 'X', color: '#123456' }], settings: { defaultCategory: 'x' } })
    expect(d.settings.defaultCategory).toBe('x')
    expect(d.tasks.map((t) => t.category)).toEqual(['finance', 'x'])
  })
  it('backups keep categories, renames and the default', () => {
    const d = normalizeData({ ...v2, version: 3, categories: editCategory(list(), 'finance', { label: 'Money', color: '#d98cf0' }), settings: { defaultCategory: 'work' } })
    const back = parseBackupText(toBackupText(d))
    expect(back.categories.find((c) => c.id === 'finance')).toEqual({ id: 'finance', label: 'Money', color: '#d98cf0' })
    expect(back.settings.defaultCategory).toBe('work')
  })
  it('an empty or broken list falls back to the original 11', () => {
    expect(normalizeCategories([])).toHaveLength(11)
    expect(normalizeCategories([{ id: '', label: 'x' }, { id: 'y', label: '  ' }])).toHaveLength(11)
  })
})

describe('editing categories', () => {
  it('adds with a new id; names are required and unique (ignoring capitals)', () => {
    const next = addCategory(list(), { label: ' Fitness goals ', color: '#a3cf5f' })
    expect(next).toHaveLength(12)
    expect(next.at(-1)).toMatchObject({ label: 'Fitness goals', color: '#a3cf5f' })
    expect(next.at(-1).id).toMatch(/^cat-/)
    expect(categoryNameProblem(list(), '  ')).toMatch(/name/)
    expect(categoryNameProblem(list(), 'errands')).toMatch(/already/)
    expect(categoryNameProblem(list(), 'Errands', 'errands')).toBeNull() // renaming to itself is fine
  })
  it('renames and recolors without changing the id', () => {
    const next = editCategory(list(), 'school', { label: 'School', color: '#e6c14a' })
    expect(next.find((c) => c.id === 'school')).toEqual({ id: 'school', label: 'School', color: '#e6c14a' })
  })
  it('moves up and down, staying inside the list', () => {
    const ids = (l) => l.map((c) => c.id)
    expect(ids(moveCategory(list(), 'work', -1)).slice(0, 2)).toEqual(['work', 'personal'])
    expect(ids(moveCategory(list(), 'personal', -1))).toEqual(ids(list()))
    expect(ids(moveCategory(list(), 'other', 1))).toEqual(ids(list()))
  })
})

describe('deleting categories', () => {
  const tasks = [
    { id: '1', category: 'errands' },
    { id: '2', category: 'errands' },
    { id: '3', category: 'work' },
  ]
  it('moves its tasks to the chosen category', () => {
    const r = deleteCategory(list(), tasks, 'errands', 'household', 'personal')
    expect(r.categories.some((c) => c.id === 'errands')).toBe(false)
    expect(r.tasks.map((t) => t.category)).toEqual(['household', 'household', 'work'])
  })
  it('Finance, the default and the last category cannot be deleted', () => {
    expect(deleteProblem(list(), 'finance', 'personal')).toMatch(/Bills/)
    expect(deleteProblem(list(), 'personal', 'personal')).toMatch(/default/)
    expect(deleteProblem([{ id: 'x', label: 'X' }], 'x', 'y')).toMatch(/at least one/)
    expect(deleteCategory(list(), tasks, 'finance', 'other', 'personal').categories).toHaveLength(11)
  })
  it('refuses to move tasks into the category being deleted or a missing one', () => {
    expect(deleteCategory(list(), tasks, 'errands', 'errands', 'personal').categories).toHaveLength(11)
    expect(deleteCategory(list(), tasks, 'errands', 'nope', 'personal').categories).toHaveLength(11)
  })
  it('the default falls back to Personal (or the first) if the saved one is gone', () => {
    expect(resolveDefaultCategory(list(), 'gone')).toBe('personal')
    expect(resolveDefaultCategory([{ id: 'z' }], 'gone')).toBe('z')
  })
})
