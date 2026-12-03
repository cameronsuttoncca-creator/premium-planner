// Rules for categories, which you can now edit in Settings.
//
// A category is stored like: { id: 'finance', label: 'Finance', color: '#5fd47f' }
// "id" never changes (tasks remember their category by id); label and color can.

/** The 11 categories every planner started with (approved by Cameron). */
export const DEFAULT_CATEGORIES = [
  { id: 'personal', label: 'Personal', color: '#6fa0f0' },
  { id: 'work', label: 'Work', color: '#a78bfa' },
  { id: 'school', label: 'Education', color: '#4fc4b8' },
  { id: 'health', label: 'Health & Fitness', color: '#ffa25e' },
  { id: 'finance', label: 'Finance', color: '#5fd47f' },
  { id: 'household', label: 'Household', color: '#aab4c0' },
  { id: 'errands', label: 'Errands', color: '#e6c14a' },
  { id: 'travel', label: 'Travel', color: '#f07fa6' },
  { id: 'admin', label: 'Administrative', color: '#c9a08e' },
  { id: 'air-force', label: 'Air Force Prep', color: '#7db8ff' },
  { id: 'other', label: 'Other', color: '#8f9bb3' },
]

/** Colors offered when adding or editing a category (they read well on dark navy). */
export const CATEGORY_COLORS = [
  '#6fa0f0', '#7db8ff', '#4fc4b8', '#5fd47f', '#a3cf5f', '#e6c14a',
  '#ffa25e', '#c9a08e', '#f07fa6', '#d98cf0', '#a78bfa', '#8f9bb3',
]

/** Finance feeds the Dashboard's "Bills & payments" card, so it can't be deleted. */
export const BILLS_CATEGORY_ID = 'finance'
export const MAX_CATEGORY_NAME = 40

const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)

function makeId() {
  if (globalThis.crypto?.randomUUID) return `cat-${crypto.randomUUID().slice(0, 8)}`
  return `cat-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/** Find a category; unknown ids show as a gray "Unknown" (should never happen after loading). */
export function findCategory(list, id) {
  return list.find((c) => c.id === id) ?? { id, label: 'Unknown', color: '#8f9bb3' }
}

/** Check a saved list. Returns a clean list, or the defaults if it's missing or empty. */
export function normalizeCategories(raw) {
  if (!Array.isArray(raw)) return DEFAULT_CATEGORIES.map((c) => ({ ...c }))
  const seen = new Set()
  const list = []
  for (const c of raw) {
    if (!c || typeof c.id !== 'string' || !c.id || seen.has(c.id)) continue
    if (typeof c.label !== 'string' || !c.label.trim()) continue
    seen.add(c.id)
    list.push({ id: c.id, label: c.label.trim().slice(0, MAX_CATEGORY_NAME), color: isColor(c.color) ? c.color : '#8f9bb3' })
  }
  return list.length ? list : DEFAULT_CATEGORIES.map((c) => ({ ...c }))
}

/** The default category for new tasks: the saved choice if it still exists, else Personal, else the first. */
export function resolveDefaultCategory(list, wanted) {
  if (list.some((c) => c.id === wanted)) return wanted
  if (list.some((c) => c.id === 'personal')) return 'personal'
  return list[0].id
}

/** Problems with a name, or null if it's fine. `exceptId` skips the category being renamed. */
export function categoryNameProblem(list, name, exceptId = null) {
  const clean = String(name ?? '').trim()
  if (!clean) return 'Please give the category a name.'
  if (list.some((c) => c.id !== exceptId && c.label.toLowerCase() === clean.toLowerCase())) {
    return 'You already have a category with this name.'
  }
  return null
}

export function addCategory(list, { label, color }) {
  return [...list, { id: makeId(), label: label.trim().slice(0, MAX_CATEGORY_NAME), color: isColor(color) ? color : CATEGORY_COLORS[0] }]
}

export function editCategory(list, id, { label, color }) {
  return list.map((c) =>
    c.id === id
      ? { ...c, label: label.trim().slice(0, MAX_CATEGORY_NAME), color: isColor(color) ? color : c.color }
      : c,
  )
}

/** Move a category up (-1) or down (+1) in the list. */
export function moveCategory(list, id, direction) {
  const i = list.findIndex((c) => c.id === id)
  const j = i + direction
  if (i < 0 || j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

/** Why a category can't be deleted, or null if it can. */
export function deleteProblem(list, id, defaultId) {
  if (id === BILLS_CATEGORY_ID) return 'Finance is used for Bills & payments on the Dashboard, so it can’t be deleted.'
  if (id === defaultId) return 'This is the default for new tasks. Choose another default first.'
  if (list.length <= 1) return 'You need at least one category.'
  return null
}

/**
 * Delete a category and move its tasks to another one.
 * Returns { categories, tasks } (unchanged if it isn't allowed).
 */
export function deleteCategory(list, tasks, id, moveTo, defaultId) {
  if (deleteProblem(list, id, defaultId) || moveTo === id || !list.some((c) => c.id === moveTo)) {
    return { categories: list, tasks }
  }
  const stamp = new Date().toISOString()
  return {
    categories: list.filter((c) => c.id !== id),
    tasks: tasks.map((t) => (t.category === id ? { ...t, category: moveTo, updatedAt: stamp } : t)),
  }
}
