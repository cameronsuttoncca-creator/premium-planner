// Phone only: the bar of tabs along the bottom of the screen, and the slim bar at the top.
// (On a computer these are hidden and the sidebar on the left is used instead.)
// "More" opens the full menu (the sidebar) as a panel that slides up from the bottom.

import { CloseIcon, GridIcon, HomeIcon, MenuIcon, PlusIcon, ReceiptIcon, SearchIcon, SunIcon } from './Icons'

const TABS = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'today', label: 'Today', Icon: SunIcon },
  { id: 'planner', label: 'Planner', Icon: GridIcon },
  { id: 'bills', label: 'Bills', Icon: ReceiptIcon },
]

export function TabBar({ view, counts, moreOpen, onSelect, onMore }) {
  const onTab = TABS.some((t) => t.id === view)
  return (
    <nav className="tab-bar" aria-label="Tabs">
      {TABS.map((tab) => {
        const { id, label, Icon } = tab
        const active = !moreOpen && view === id
        return (
          <button
            key={id}
            type="button"
            className={`tab ${active ? 'is-active' : ''}`}
            onClick={() => onSelect(id)}
            aria-current={active ? 'page' : undefined}
          >
            <span className="tab-icon">
              <Icon size={22} />
              {counts[id] > 0 && <span className="tab-badge">{counts[id]}</span>}
            </span>
            <span className="tab-label">{label}</span>
          </button>
        )
      })}
      <button
        type="button"
        className={`tab ${moreOpen || !onTab ? 'is-active' : ''}`}
        onClick={onMore}
        aria-expanded={moreOpen}
        aria-label="More pages"
      >
        <span className="tab-icon">
          <MenuIcon size={22} />
        </span>
        <span className="tab-label">More</span>
      </button>
    </nav>
  )
}

// The magnifying glass turns the bar into a search box; results show on the page as you type.
// Cancel closes it and goes back to the page you were on.
export function TopBar({ searching, query, onQueryChange, onSearch, onCancel, onNew }) {
  if (searching)
    return (
      <header className="top-bar is-searching">
        <form
          className="top-search-form"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            e.currentTarget.querySelector('input')?.blur() // hide the keyboard; the results stay
          }}
        >
          <SearchIcon size={18} />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && onCancel()}
            placeholder="Search tasks & notes"
            aria-label="Search tasks"
            maxLength={200}
            autoFocus
            enterKeyHint="search"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => onQueryChange('')} aria-label="Clear search">
              <CloseIcon size={12} />
            </button>
          )}
        </form>
        <button type="button" className="text-button top-cancel" onClick={onCancel}>
          Cancel
        </button>
      </header>
    )
  return (
    <header className="top-bar">
      <span className="top-brand">
        <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 3l11 13-11 13L5 16z" fill="var(--accent)" />
          <path d="M16 9l6 7-6 7-6-7z" fill="var(--bg)" opacity="0.55" />
        </svg>
        Premium Planner
      </span>
      {onNew && (
        <button type="button" className="icon-button top-new" onClick={onNew} aria-label="Add new" aria-haspopup="menu">
          <PlusIcon size={20} />
        </button>
      )}
      <button type="button" className="icon-button top-search" onClick={onSearch} aria-label="Search">
        <SearchIcon size={20} />
      </button>
    </header>
  )
}
