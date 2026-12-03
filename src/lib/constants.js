// Fixed lists used throughout the app.
// To add a category later, add one line here (and it will appear everywhere).

// "id" is how a task remembers its category — never change an existing id,
// only the label or color, or saved tasks would lose their category.
export const CATEGORIES = [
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

export const PRIORITIES = [
  { id: 'critical', label: 'Critical', color: '#ff4d5e', rank: 0 },
  { id: 'high', label: 'High', color: '#ff9354', rank: 1 },
  { id: 'medium', label: 'Medium', color: '#f2c14e', rank: 2 },
  { id: 'low', label: 'Low', color: '#7f8ba6', rank: 3 },
]

// Task statuses. "Done" is the checkbox, not a status.
// Not started shows no label, to keep task rows uncluttered.
export const STATUSES = [
  { id: 'not-started', label: 'Not started', color: '#9aa8c7', showLabel: false },
  { id: 'in-progress', label: 'In progress', color: '#6cb6ff', showLabel: true },
  { id: 'waiting', label: 'Waiting', color: '#b794f6', showLabel: true },
  { id: 'cancelled', label: 'Cancelled', color: '#8f9bb3', showLabel: true },
]
export const DEFAULT_STATUS = 'not-started'

export function getStatus(id) {
  return STATUSES.find((s) => s.id === id) ?? STATUSES[0]
}

export const DEFAULT_CATEGORY = 'personal'
export const DEFAULT_PRIORITY = 'medium'

export function getCategory(id) {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0]
}

export function getPriority(id) {
  return PRIORITIES.find((p) => p.id === id) ?? PRIORITIES[2]
}
