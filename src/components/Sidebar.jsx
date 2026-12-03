// The navigation bar on the left side of the screen.

import { ArchiveIcon, CalendarIcon, GearIcon, SunIcon } from './Icons'

const MAIN_ITEMS = [
  { id: 'today', label: 'Today', Icon: SunIcon },
  { id: 'upcoming', label: 'Upcoming', Icon: CalendarIcon },
  { id: 'completed', label: 'Completed', Icon: ArchiveIcon },
]

function NavButton({ item, active, count, onSelect }) {
  const { Icon } = item
  return (
    <button
      type="button"
      className={`nav-item ${active ? 'is-active' : ''}`}
      onClick={() => onSelect(item.id)}
      aria-current={active ? 'page' : undefined}
    >
      <Icon />
      <span>{item.label}</span>
      {count > 0 && <span className="nav-count">{count}</span>}
    </button>
  )
}

export function Sidebar({ view, onSelect, counts }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 3l11 13-11 13L5 16z" fill="var(--accent)" />
          <path d="M16 9l6 7-6 7-6-7z" fill="var(--bg)" opacity="0.55" />
        </svg>
        <span>Premium Planner</span>
      </div>

      <nav className="nav" aria-label="Main">
        <p className="nav-heading">Tasks</p>
        {MAIN_ITEMS.map((item) => (
          <NavButton key={item.id} item={item} active={view === item.id} count={counts[item.id]} onSelect={onSelect} />
        ))}
      </nav>

      <div className="nav nav-bottom">
        <NavButton
          item={{ id: 'settings', label: 'Settings & Backup', Icon: GearIcon }}
          active={view === 'settings'}
          onSelect={onSelect}
        />
      </div>
    </aside>
  )
}
