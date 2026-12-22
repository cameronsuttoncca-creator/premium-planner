// The computer's navigation: the navy top bar with its section menus, and the section tabs (Step 153).

import { forwardRef, useEffect, useRef, useState } from 'react'
import { CloseIcon, GearIcon, HomeIcon, PlusIcon, SearchIcon, StudyIcon } from './Icons'
import { SECTIONS, sectionOf } from './topNav'

const HOME_ITEM = { id: 'home', label: 'Home', Icon: HomeIcon }
const LEARNING_ITEM = { id: 'learning', label: 'Learning', Icon: StudyIcon }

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
        placeholder="Search everything"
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

const Chevron = () => (
  <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
)

/**
 * Step 153 (design D186): the navy bar across the top of the computer screen.
 * Home and Learning go straight to their page; Wealth, Planner and Life open a menu of their pages
 * (Planner's menu also holds Projects). Search, + New, sync and Settings sit on the right.
 * The menus stay in the page (hidden) so their counts can be read; only one is shown at a time.
 */
export function TopNav({ view, onSelect, counts, projects, projectCounts, onNewProject, onNew, newOpen = false, syncStatus, search }) {
  const [open, setOpen] = useState(null)
  const [showDone, setShowDone] = useState(false)
  const barRef = useRef(null)
  const section = sectionOf(view)

  useEffect(() => {
    if (!open) return
    const away = (e) => {
      if (!barRef.current?.contains(e.target)) setOpen(null)
    }
    const esc = (e) => e.key === 'Escape' && setOpen(null)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const go = (id) => {
    setOpen(null)
    onSelect(id)
  }

  return (
    <header className="topnav" ref={barRef}>
      <button type="button" className="topnav-brand" onClick={() => go('home')} aria-label="Premium Planner, Home">
        <span className="topnav-mono" aria-hidden="true">
          PP
        </span>
        <span className="brand-name">
          Premium <span className="brand-accent">Planner</span>
        </span>
      </button>

      <nav className="topnav-nav" aria-label="Main">
        <NavButton item={HOME_ITEM} active={view === 'home'} count={0} onSelect={go} />
        {SECTIONS.map((s) => (
          <div key={s.id} className={`topnav-section ${section === s.id ? 'is-current' : ''}`}>
            <button
              type="button"
              className={`topnav-link ${open === s.id ? 'is-open' : ''}`}
              onClick={() => setOpen((o) => (o === s.id ? null : s.id))}
              aria-expanded={open === s.id}
              aria-haspopup="true"
            >
              {s.title} <Chevron />
            </button>
            <div className={`topnav-menu ${open === s.id ? 'is-open' : ''}`}>
              <div className="nav-group" role="group" aria-label={s.title}>
                <p className="nav-heading">{s.title}</p>
                {s.pages.map((item) => (
                  <NavButton key={item.id} item={item} active={view === item.id} count={counts[item.id]} onSelect={go} />
                ))}
              </div>
              {s.id === 'planner' && (
                <nav className="nav-group nav-projects" aria-label="Projects">
                  <p className="nav-heading">Projects</p>
                  {projects.active.map((p) => (
                    <ProjectButton key={p.id} project={p} view={view} count={projectCounts[p.id]} onSelect={go} />
                  ))}
                  <button
                    type="button"
                    className="nav-item nav-add"
                    onClick={() => {
                      setOpen(null)
                      onNewProject()
                    }}
                  >
                    <PlusIcon size={16} />
                    <span>New project</span>
                  </button>
                  {projects.done.length > 0 && (
                    <>
                      <button type="button" className="nav-item nav-toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
                        {showDone ? 'Hide' : 'Show'} completed projects ({projects.done.length})
                      </button>
                      {showDone && projects.done.map((p) => <ProjectButton key={p.id} project={p} view={view} onSelect={go} done />)}
                    </>
                  )}
                </nav>
              )}
            </div>
          </div>
        ))}
        <NavButton item={LEARNING_ITEM} active={view === 'learning'} count={counts.learning} onSelect={go} />
      </nav>

      <div className="topnav-right">
        {search}
        {onNew && (
          <button type="button" className={`nav-new ${newOpen ? 'is-open' : ''}`} onClick={onNew} aria-haspopup="menu" aria-expanded={newOpen}>
            <PlusIcon size={13} /> New
          </button>
        )}
        <div className="topnav-sync">{syncStatus}</div>
        <button
          type="button"
          className={`nav-item nav-settings ${view.startsWith('settings') ? 'is-active' : ''}`}
          onClick={() => go('settings')}
          aria-current={view.startsWith('settings') ? 'page' : undefined}
          title="Settings"
        >
          <GearIcon size={18} />
          <span className="visually-hidden">Settings</span>
        </button>
      </div>
    </header>
  )
}

/** The row under the top bar: the current section's pages as tabs (empty on Home, Learning and Settings). */
export function SectionTabs({ view, onSelect }) {
  const s = SECTIONS.find((x) => x.id === sectionOf(view))
  if (!s) return null
  return (
    <nav className="section-tabs" aria-label={`${s.title} pages`}>
      <span className="section-tabs-title">{s.title}</span>
      {s.pages.map((p) => {
        const on = view === p.id || (p.id === 'projects' && view.startsWith('project:')) // Step 177: a project sits under Projects
        return (
          <button key={p.id} type="button" className={`section-tab ${on ? 'is-active' : ''}`} onClick={() => onSelect(p.id)} aria-current={on ? 'page' : undefined}>
            {p.short}
          </button>
        )
      })}
    </nav>
  )
}
