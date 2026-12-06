// The navigation bar on the left side of the screen.

import { forwardRef, useRef, useState } from 'react'
import { ArchiveIcon, CalendarIcon, CloseIcon, GearIcon, GridIcon, HeartPulseIcon, HomeIcon, PlaneIcon, NoteIcon, PlusIcon, SearchIcon, ReceiptIcon, StarDateIcon, SunIcon, TargetIcon, TrendIcon, WalletIcon } from './Icons'

const MAIN_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', Icon: HomeIcon },
  { id: 'today', label: 'Today', Icon: SunIcon },
  { id: 'upcoming', label: 'Upcoming', Icon: CalendarIcon },
  { id: 'planner', label: 'Planner', Icon: GridIcon },
  { id: 'habits', label: 'Habits & Routines', Icon: TargetIcon },
  { id: 'dates', label: 'Important Dates', Icon: StarDateIcon },
  { id: 'health', label: 'Health', Icon: HeartPulseIcon },
  { id: 'travel', label: 'Travel', Icon: PlaneIcon },
  { id: 'bills', label: 'Bills', Icon: ReceiptIcon },
  { id: 'budget', label: 'Budget', Icon: WalletIcon },
  { id: 'finance', label: 'Other Financials', Icon: TrendIcon },
  { id: 'report', label: 'Monthly Report', Icon: NoteIcon },
  { id: 'completed', label: 'Completed', Icon: ArchiveIcon },
]

// These have their own tab on a phone, so the phone's "More" menu leaves them out.
const TABBED = ['dashboard', 'today', 'planner', 'bills']

function NavButton({ item, active, count, onSelect }) {
  const { Icon } = item
  return (
    <button
      type="button"
      className={`nav-item ${active ? 'is-active' : ''} ${TABBED.includes(item.id) ? 'has-tab' : ''}`}
      onClick={() => onSelect(item.id)}
      aria-current={active ? 'page' : undefined}
    >
      <Icon />
      <span>{item.label}</span>
      {count > 0 && <span className="nav-count">{count}</span>}
    </button>
  )
}

function ProjectButton({ project, view, count, onSelect, done }) {
  const id = `project:${project.id}`
  const active = view === id
  return (
    <button
      type="button"
      className={`nav-item nav-project ${active ? 'is-active' : ''} ${done ? 'is-done' : ''}`}
      onClick={() => onSelect(id)}
      aria-current={active ? 'page' : undefined}
      style={{ '--project': project.color }}
    >
      <span className="diamond" aria-hidden="true" />
      <span className="nav-label" title={project.name}>
        {project.name}
      </span>
      {count > 0 && <span className="nav-count">{count}</span>}
    </button>
  )
}

/** The search box. Press Enter to see results; Esc clears it. "/" anywhere jumps here. */
export const SearchBox = forwardRef(function SearchBox({ query, onChange, onSubmit }, ref) {
  return (
    <form
      className="search-box"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <SearchIcon size={16} />
      <input
        ref={ref}
        type="search"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onChange('')
            e.currentTarget.blur()
          }
        }}
        placeholder="Search tasks"
        aria-label="Search tasks"
        maxLength={200}
      />
      {query ? (
        <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="Clear search">
          <CloseIcon size={12} />
        </button>
      ) : (
        <kbd className="search-key" title='Press "/" to search'>
          /
        </kbd>
      )}
    </form>
  )
})

export function Sidebar({ view, onSelect, counts, projects, projectCounts, onNewProject, syncStatus, open = false, onClose }) {
  const [showDone, setShowDone] = useState(false)
  const swipeFrom = useRef(null)
  return (
    // On a phone, `open` shows this as the "More" menu: a panel that slides up from the bottom.
    // Swiping down on its top (the grab bar and title) closes it.
    <aside className={`sidebar ${open ? 'is-open' : ''}`} aria-label={open ? 'More pages' : undefined}>
      <div
        className="brand"
        onTouchStart={(e) => (swipeFrom.current = e.touches[0].clientY)}
        onTouchEnd={(e) => {
          if (open && swipeFrom.current != null && e.changedTouches[0].clientY - swipeFrom.current > 60) onClose?.()
          swipeFrom.current = null
        }}
      >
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

      <div className="nav-scroll">
        <nav className="nav" aria-label="Projects">
          <p className="nav-heading">Projects</p>
          {projects.active.map((p) => (
            <ProjectButton key={p.id} project={p} view={view} count={projectCounts[p.id]} onSelect={onSelect} />
          ))}
          <button type="button" className="nav-item nav-add" onClick={onNewProject}>
            <PlusIcon size={16} />
            <span>New project</span>
          </button>
          {projects.done.length > 0 && (
            <>
              <button
                type="button"
                className="nav-item nav-toggle"
                onClick={() => setShowDone((v) => !v)}
                aria-expanded={showDone}
              >
                {showDone ? 'Hide' : 'Show'} completed projects ({projects.done.length})
              </button>
              {showDone &&
                projects.done.map((p) => <ProjectButton key={p.id} project={p} view={view} onSelect={onSelect} done />)}
            </>
          )}
        </nav>
      </div>

      <div className="nav nav-bottom">
        {syncStatus}
        <NavButton
          item={{ id: 'settings', label: 'Settings & Backup', Icon: GearIcon }}
          active={view === 'settings'}
          onSelect={onSelect}
        />
      </div>
    </aside>
  )
}
