// Phone only: the bar of tabs along the bottom of the screen, and the slim bar at the top.
// (On a computer these are hidden and the navy top bar is used instead.)

import { CloseIcon, DollarIcon, HeartIcon, HomeIcon, PlusIcon, SearchIcon, StudyIcon, SunIcon } from './Icons'
import { hubOf, HUB_TITLES } from '../lib/phoneHubs'

// Step 92 (design NV1), Step 153 (design D186): Home · Wealth · Planner · Life · Learning.
// Each section tab opens its hub; tapping it again while on one of its pages goes back to the hub.
// Search is the magnifying glass in the top bar.
const TABS = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'hub:money', label: 'Wealth', Icon: DollarIcon, hub: 'money' },
  { id: 'hub:planner', label: 'Planner', Icon: SunIcon, hub: 'planner' },
  { id: 'hub:life', label: 'Life', Icon: HeartIcon, hub: 'life' },
  { id: 'learning', label: 'Learning', Icon: StudyIcon },
]

export function TabBar({ view, counts, searching, onSelect }) {
  const section = hubOf(view)
  return (
    <nav className="tab-bar" aria-label="Tabs">
      {TABS.map((tab) => {
        const { id, label, Icon } = tab
        const active = !searching && (tab.hub ? section === tab.hub && view !== 'learning' : view === id)
        const badge = tab.hub === 'planner' ? counts.today : 0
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
              {badge > 0 && <span className="tab-badge">{badge}</span>}
            </span>
            <span className="tab-label">{label}</span>
          </button>
        )
      })}
    </nav>
  )
}

// The magnifying glass turns the bar into a search box; results show on the page as you type.
// Cancel closes it and goes back to the page you were on.
export function TopBar({ view, searching, query, onQueryChange, onCancel, onNew, onBack, onSearch, alert = null }) {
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
            placeholder="Search everything"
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
  // Home shows the app's name; a hub shows its title; a page shows "‹ Money" to go back to its hub.
  const section = view === 'learning' ? null : hubOf(view)
  const onHub = view?.startsWith('hub:')
  return (
    <header className="top-bar">
      {onHub ? (
        <h2 className="top-title">{HUB_TITLES[section]}</h2>
      ) : section ? (
        <button type="button" className="top-back" onClick={() => onBack(`hub:${section}`)} aria-label={`Back to ${HUB_TITLES[section]}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
          {HUB_TITLES[section]}
        </button>
      ) : (
        <span className="top-brand">
          <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M16 3l11 13-11 13L5 16z" fill="var(--accent)" />
            <path d="M16 9l6 7-6 7-6-7z" fill="var(--bg)" opacity="0.55" />
          </svg>
          Premium Planner
        </span>
      )}
      {alert}
      {onSearch && (
        <button type="button" className="icon-button top-search" onClick={onSearch} aria-label="Search">
          <SearchIcon size={20} />
        </button>
      )}
      {onNew && (
        <button type="button" className="icon-button top-new" onClick={onNew} aria-label="Add new" aria-haspopup="menu">
          <PlusIcon size={20} />
        </button>
      )}
    </header>
  )
}
