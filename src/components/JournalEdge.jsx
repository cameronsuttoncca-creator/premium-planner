// Step 241: the coloured tabs along the edge of a book in the Journal look: the section's other pages, as on the
// first design concepts (under the ledger for Wealth, beside the page of dots for Planner).

import { NAV } from './nav'

export function EdgeTabs({ section, view, onSelect }) {
  const group = NAV.find((g) => g.id === section)
  const items = section === 'planner' ? [...group.items, NAV.find((g) => g.id === 'calendar').items[0]] : group.items
  return (
    <nav className="je-tabs" aria-label={`${group.title} pages`}>
      {items.map((item) => (
        <button key={item.id} type="button" aria-current={item.id === view ? 'page' : undefined} onClick={() => item.id !== view && onSelect(item.id)}>
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  )
}
