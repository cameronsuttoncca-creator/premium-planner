// Phone only: the header at the top, the row of page buttons under it, and the bar along the bottom.
// (On a computer these are hidden and the sidebar is used instead.)
//
// Step 206 (design A, "center + button"): Home · Wealth · + · Planner · Life. A section opens straight on
// its first page, and the other pages of that section are one tap away in the row under the title. The
// pages, their order and their names come from nav.js, so the phone and the computer always match.

import { useEffect, useRef } from 'react'
import { CalendarIcon, CloseIcon, DollarIcon, GearIcon, HeartIcon, HomeIcon, PlusIcon, SearchIcon, SunIcon } from './Icons'
import { NAV, navItemOf, sectionOf } from './nav'
import { greetingFor } from '../lib/dates'

const TABS = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'wealth', label: 'Wealth', Icon: DollarIcon },
  { id: 'planner', label: 'Planner', Icon: SunIcon },
  { id: 'life', label: 'Life', Icon: HeartIcon },
]
const group = (id) => NAV.find((g) => g.id === id)

/** The page a tab opens: Home, or the first page of its section. */
const firstPage = (id) => group(id)?.items[0].id ?? 'home'

export function TabBar({ view, counts, searching, onSelect, onNew, newOpen = false }) {
  const section = searching ? null : sectionOf(view)
  const tab = (item) => {
    const { id, label, Icon } = item
    const active = section === id
    const badge = id === 'planner' ? counts.today : 0
    return (
      <button key={id} type="button" className={`tab ${active ? 'is-active' : ''}`} onClick={() => onSelect(firstPage(id))} aria-current={active ? 'page' : undefined}>
        <span className="tab-icon">
          <Icon size={22} />
          {badge > 0 && <span className="tab-badge">{badge}</span>}
        </span>
        <span className="tab-label">{label}</span>
      </button>
    )
  }
  return (
    <nav className="tab-bar" aria-label="Tabs">
      {TABS.slice(0, 2).map(tab)}
      <button type="button" className="tab-add" onClick={onNew} aria-label="Add new" aria-haspopup="menu" aria-expanded={newOpen}>
        <PlusIcon size={26} />
      </button>
      {TABS.slice(2).map(tab)}
    </nav>
  )
}

/** The pages of the section you're in, as a row that slides sideways. Nothing on Home, Search and Settings. */
export function PageChips({ view, onSelect }) {
  const row = useRef(null)
  const items = group(sectionOf(view))?.items
  const current = navItemOf(view)?.id
  // The open page's button is always in sight.
  useEffect(() => {
    const el = row.current
    const on = el?.querySelector('.is-active')
    if (on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
  }, [current])
  if (!items || items.length < 2) return null
  return (
    <nav className="page-chips" aria-label={`${group(sectionOf(view)).title} pages`} ref={row}>
      {items.map((i) => (
        <button key={i.id} type="button" className={`page-chip ${current === i.id ? 'is-active' : ''}`} onClick={() => onSelect(i.id)} aria-current={current === i.id ? 'page' : undefined}>
          {i.short ?? i.label}
        </button>
      ))}
    </nav>
  )
}

// The magnifying glass turns the header into a search box; results show on the page as you type.
// Cancel closes it and goes back to the page you were on.
export function TopBar({ view, name, now, searching, query, onQueryChange, onCancel, onSearch, onCalendar, onSettings, alert = null }) {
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
  const section = sectionOf(view)
  return (
    <header className="top-bar">
      {section === 'home' ? (
        <h1 className="top-title">
          {greetingFor(now)}
          {name ? `, ${name}` : ''}
        </h1>
      ) : (
        <p className="top-title">{section === 'settings' ? 'Settings' : (group(section)?.title ?? 'Search')}</p>
      )}
      {alert}
      {/* Step 234: the Calendar is in no section, so it's one tap away from every page. */}
      <button type="button" className={`icon-button top-search top-calendar ${section === 'calendar' ? 'is-active' : ''}`} onClick={onCalendar} aria-label="Calendar" aria-current={section === 'calendar' ? 'page' : undefined}>
        <CalendarIcon size={21} />
      </button>
      <button type="button" className="icon-button top-search" onClick={onSearch} aria-label="Search">
        <SearchIcon size={21} />
      </button>
      {section === 'home' && (
        <button type="button" className="icon-button top-settings" onClick={onSettings} aria-label="Settings">
          <GearIcon size={21} />
        </button>
      )}
    </header>
  )
}
