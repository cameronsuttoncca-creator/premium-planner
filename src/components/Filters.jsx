// The shared category filter shown at the top of task pages.

import { useCategories } from '../hooks/useCategories'
import { CloseIcon } from './Icons'

export function CategoryFilter({ value, onChange }) {
  const categories = useCategories()
  const active = value && value !== 'all' ? categories.get(value) : null
  return (
    <div className="filter-bar">
      {active && (
        <span className="filter-chip" style={{ '--chip': active.color }} data-testid="filter-chip">
          Showing: {active.label}
          <button type="button" onClick={() => onChange('all')} aria-label="Clear category filter" title="Show all categories">
            <CloseIcon size={12} />
          </button>
        </span>
      )}
      <select
        className="filter-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Category filter"
      >
        <option value="all">All categories</option>
        {categories.list.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** The Planner's category filter (Step 76): a row of chips, one per category, each in its colour. */
export function CategoryChips({ value, onChange }) {
  const categories = useCategories()
  const chip = (id, label, color) => (
    <button
      key={id}
      type="button"
      className="category-chip"
      style={color ? { '--chip': color } : undefined}
      aria-pressed={value === id}
      onClick={() => onChange(value === id && id !== 'all' ? 'all' : id)}
    >
      {color && <span className="category-chip-dot" aria-hidden="true" />}
      {label}
    </button>
  )
  return (
    <div className="category-chips" role="group" aria-label="Show category">
      {chip('all', 'All')}
      {categories.list.map((c) => chip(c.id, c.label, c.color))}
    </div>
  )
}
