// Step 201: the computer's sidebar and the row of tabs at the top of a page.
// The sidebar never changes: brand, search, + New, Home and the Calendar, then Wealth, Planner and Life, with sync and
// Settings at the foot. The page you are on is marked; nothing opens or folds away.

import { useState, Fragment } from 'react'
import { BookIcon, GearIcon, HomeIcon, PlusIcon } from './Icons'
import { NAV, navCount, navItemOf, pageTabs } from './nav'
import { useJournalLook } from '../lib/journalLook'

// Step 240: in the Journal look the Calendar's Month, Week and Hours are tabs of their own, and Today has two of them.
const MODE_TABS = [
  { id: 'month', label: 'Month', mode: 'month' },
  { id: 'week', label: 'Week', mode: 'week' },
  { id: 'hours', label: 'Hours', mode: 'hours' },
]
const bookTabs = (item, tabs) => (item.id === 'planner' ? [...MODE_TABS, ...tabs.slice(1)] : item.id === 'today' ? [...tabs, MODE_TABS[1], MODE_TABS[0]] : tabs)

function NavButton({ item, active, count, onSelect }) {
  const { Icon } = item
  return (
    <button type="button" className={`nav-item ${active ? 'is-active' : ''}`} onClick={() => onSelect(item.id)} aria-current={active ? 'page' : undefined}>
      <Icon size={16} />
      <span className="nav-label">{item.label}</span>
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

const HOME_ITEM = { id: 'home', label: 'Home', Icon: HomeIcon }
const COVERS_ITEM = { id: 'covers', label: 'All journals', Icon: BookIcon } // Step 242: in the Journal look only

export function SideNav({ view, onSelect, counts, projects, projectCounts, onNewProject, onNew, newOpen = false, syncStatus, search }) {
  const [showDone, setShowDone] = useState(false)
  const journal = useJournalLook().shown
  const current = navItemOf(view)
  const inProjects = current?.id === 'projects'

  return (
    <aside className="sidenav">
      <button type="button" className="sidenav-brand" onClick={() => onSelect('home')} aria-label="Premium Planner, Home">
        <span className="sidenav-mark" aria-hidden="true">
          PP
        </span>
        <span className="brand-name">
          Premium <span className="brand-accent">Planner</span>
        </span>
      </button>

      <div className="sidenav-tools">
        {search}
        {onNew && (
          <button type="button" className={`nav-new ${newOpen ? 'is-open' : ''}`} onClick={onNew} aria-haspopup="menu" aria-expanded={newOpen}>
            <PlusIcon size={13} /> New
          </button>
        )}
      </div>

      <nav className="sidenav-nav" aria-label="Main">
        <NavButton item={HOME_ITEM} active={view === 'home'} count={0} onSelect={onSelect} />
        {NAV.filter((g) => g.alone).flatMap((g) => g.items).map((item) => (
          <NavButton key={item.id} item={item} active={current?.id === item.id} count={navCount(item, counts)} onSelect={onSelect} />
        ))}
        {journal && <NavButton item={COVERS_ITEM} active={view === 'covers'} count={0} onSelect={onSelect} />}
        {NAV.filter((g) => !g.alone).map((g) => (
          <div key={g.id} className="nav-group" role="group" aria-label={g.title}>
            <p className="nav-heading">
              {journal ? (
                <button type="button" onClick={() => onSelect(`index:${g.id}`)} aria-label={`${g.title}, the index`} aria-current={view === `index:${g.id}` ? 'page' : undefined}>
                  {g.title}
                </button>
              ) : (
                g.title
              )}
            </p>
            {g.items.map((item) => (
              <Fragment key={item.id}>
                <NavButton item={item} active={current?.id === item.id} count={navCount(item, counts)} onSelect={onSelect} />
                {item.id === 'projects' && inProjects && (
                  <nav className="nav-projects" aria-label="Projects">
                    {projects.active.map((p) => (
                      <ProjectButton key={p.id} project={p} view={view} count={projectCounts[p.id]} onSelect={onSelect} />
                    ))}
                    <button type="button" className="nav-item nav-add" onClick={onNewProject}>
                      <PlusIcon size={14} />
                      <span>New project</span>
                    </button>
                    {projects.done.length > 0 && (
                      <>
                        <button type="button" className="nav-item nav-toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
                          {showDone ? 'Hide' : 'Show'} completed projects ({projects.done.length})
                        </button>
                        {showDone && projects.done.map((p) => <ProjectButton key={p.id} project={p} view={view} onSelect={onSelect} done />)}
                      </>
                    )}
                  </nav>
                )}
              </Fragment>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidenav-foot">
        <div className="sidenav-sync">{syncStatus}</div>
        <button
          type="button"
          className={`nav-item nav-settings ${view.startsWith('settings') ? 'is-active' : ''}`}
          onClick={() => onSelect('settings')}
          aria-current={view.startsWith('settings') ? 'page' : undefined}
        >
          <GearIcon size={16} />
          <span className="nav-label">Settings</span>
        </button>
      </div>
    </aside>
  )
}

/**
 * The row at the top of a page that shares its sidebar entry with other views (empty for a page on its own).
 * A tab shows what is waiting on its view (tasks ahead on Agenda, dates to note on Dates); the entry's
 * first view has its number in the sidebar already.
 */
export function PageTabs({ view, onSelect, counts, calendarMode, onCalendarMode }) {
  const journal = useJournalLook().shown
  const tabs = pageTabs(view)
  if (tabs.length < 2) return null
  const item = navItemOf(view)
  const id = view.split(':')[0]
  return (
    <nav className="section-tabs" aria-label={`${item.label} views`}>
      {(journal ? bookTabs(item, tabs) : tabs).map((t) => {
        const on = t.mode ? id === 'planner' && calendarMode === t.mode : id === t.id
        return (
          <button key={t.id} type="button" className={`section-tab ${on ? 'is-active' : ''}`} onClick={() => (t.mode ? onCalendarMode(t.mode) : onSelect(t.id))} aria-current={on ? 'page' : undefined}>
            <span className="tab-label">{t.label}</span>
            {t.id !== item.id && counts?.[t.id] > 0 && (
              <span className="nav-count">
                {counts[t.id]}
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )
}
