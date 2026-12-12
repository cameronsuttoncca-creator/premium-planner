// The navigation bar on the left side of the screen.

import { forwardRef, useRef, useState } from 'react'
import { ArchiveIcon, BookIcon, RecipeIcon, FlagIcon, HomeIcon, CalendarIcon, MoneyCalendarIcon, CloseIcon, GaugeIcon, GearIcon, GridIcon, HeartPulseIcon, PlaneIcon, NoteIcon, PaycheckIcon, PencilIcon, PlusIcon, SearchIcon, ReceiptIcon, StarDateIcon, SunIcon, TargetIcon, TrendIcon, WalletIcon } from './Icons'

// Step 51: grouped like the Dashboard design: Money, Planner, Life (Settings is in Life).
// Step 66: the Dashboard is now the Financial Dashboard, first under Money.
// Step 67: a Planner & Life Dashboard ("home") takes the top spot, above the groups.
// Step 68: the Bucket List has its own page under Life.
// Step 85: Paychecks under Money, after Bills.
const GROUPS = [
  {
    title: 'Money',
    items: [
      { id: 'dashboard', label: 'Financial Dashboard', Icon: GaugeIcon },
      { id: 'budget', label: 'Budget', Icon: WalletIcon },
      { id: 'bills', label: 'Bills', Icon: ReceiptIcon },
      { id: 'paychecks', label: 'Paychecks', Icon: PaycheckIcon },
      { id: 'fincal', label: 'Financial Calendar', Icon: MoneyCalendarIcon },
      { id: 'finance', label: 'Other Financials', Icon: TrendIcon },
      { id: 'report', label: 'Monthly Report', Icon: NoteIcon },
    ],
  },
  {
    title: 'Planner',
    items: [
      { id: 'today', label: 'Today', Icon: SunIcon },
      { id: 'upcoming', label: 'Upcoming', Icon: CalendarIcon },
      { id: 'planner', label: 'Planner', Icon: GridIcon },
      { id: 'habits', label: 'Habits & Routines', Icon: TargetIcon },
      { id: 'dates', label: 'Important Dates', Icon: StarDateIcon },
      { id: 'completed', label: 'Completed', Icon: ArchiveIcon },
      { id: 'notes', label: 'Notes', Icon: PencilIcon },
    ],
  },
  {
    title: 'Life',
    items: [
      { id: 'health', label: 'Health', Icon: HeartPulseIcon },
      { id: 'travel', label: 'Travel', Icon: PlaneIcon },
      { id: 'bucket', label: 'Bucket List', Icon: FlagIcon },
      { id: 'books', label: 'Books', Icon: BookIcon },
      { id: 'recipes', label: 'Recipes', Icon: RecipeIcon },
      { id: 'settings', label: 'Settings', Icon: GearIcon },
    ],
  },
]

// These have their own tab on a phone, so the phone's "More" menu leaves them out.
const TABBED = ['home', 'today', 'planner', 'bills']
const HOME_ITEM = { id: 'home', label: 'Dashboard', Icon: HomeIcon }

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
        placeholder="Search tasks & notes"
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

export function Sidebar({ view, onSelect, counts, projects, projectCounts, onNewProject, onNew, newOpen = false, syncStatus, open = false, onClose }) {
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
        <span className="brand-name">
          Premium <span className="brand-accent">Planner</span>
        </span>
      </div>

      {/* Computer only: add a task from any page. */}
      {onNew && (
        <button type="button" className={`nav-new ${newOpen ? 'is-open' : ''}`} onClick={onNew} aria-haspopup="menu" aria-expanded={newOpen}>
          <PlusIcon size={13} /> New
        </button>
      )}

      <div className="nav-scroll">
        <nav className="nav" aria-label="Main">
          <NavButton item={HOME_ITEM} active={view === 'home'} count={counts.home} onSelect={onSelect} />
          {GROUPS.map((g) => (
            <div key={g.title} className="nav-group" role="group" aria-label={g.title}>
              <p className="nav-heading">{g.title}</p>
              {g.items.map((item) => (
                <NavButton key={item.id} item={item} active={view === item.id} count={counts[item.id]} onSelect={onSelect} />
              ))}
            </div>
          ))}
        </nav>

        <nav className="nav nav-projects" aria-label="Projects">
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

      <div className="nav nav-bottom">{syncStatus}</div>
    </aside>
  )
}
