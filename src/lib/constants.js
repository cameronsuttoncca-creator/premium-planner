// Fixed lists used throughout the app.
// Categories are no longer here: you edit them in Settings (see lib/categories.js).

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

export const DEFAULT_PRIORITY = 'medium'

export function getPriority(id) {
  return PRIORITIES.find((p) => p.id === id) ?? PRIORITIES[2]
}
