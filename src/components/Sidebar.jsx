// The navigation bar on the left side of the screen.

import { useState } from 'react'
import { ArchiveIcon, CalendarIcon, GearIcon, GridIcon, HomeIcon, PlusIcon, SunIcon } from './Icons'

const MAIN_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', Icon: HomeIcon },
  { id: 'today', label: 'Today', Icon: SunIcon },
  { id: 'upcoming', label: 'Upcoming', Icon: CalendarIcon },
  { id: 'planner', label: 'Planner', Icon: GridIcon },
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

export function Sidebar({ view, onSelect, counts, projects, projectCounts, onNewProject }) {
  const [showDone, setShowDone] = useState(false)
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
        <NavButton
          item={{ id: 'settings', label: 'Settings & Backup', Icon: GearIcon }}
          active={view === 'settings'}
          onSelect={onSelect}
        />
      </div>
    </aside>
  )
}
