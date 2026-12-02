// Fixed lists used throughout the app.
// To add a category later, add one line here (and it will appear everywhere).

export const CATEGORIES = [
  { id: 'personal', label: 'Personal', color: '#8b9cff' },
  { id: 'finance', label: 'Finance', color: '#4fd1a5' },
  { id: 'air-force', label: 'Air Force Prep', color: '#6cb6ff' },
  { id: 'school', label: 'School', color: '#e0a7ff' },
  { id: 'health', label: 'Health', color: '#ffb86b' },
]

export const PRIORITIES = [
  { id: 'high', label: 'High', color: '#ff6b7a', rank: 0 },
  { id: 'medium', label: 'Medium', color: '#f5b544', rank: 1 },
  { id: 'low', label: 'Low', color: '#7f8ba6', rank: 2 },
]

export const DEFAULT_CATEGORY = 'personal'
export const DEFAULT_PRIORITY = 'medium'

export function getCategory(id) {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0]
}

export function getPriority(id) {
  return PRIORITIES.find((p) => p.id === id) ?? PRIORITIES[1]
}
