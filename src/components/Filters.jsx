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
