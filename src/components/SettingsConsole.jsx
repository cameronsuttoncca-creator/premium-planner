// Settings as a console (Step 120, design SE1; Meridian look on a computer). On a computer, "Find a setting" sits
// on top, the sections are listed on the left — each with its current state, like "2 of 4 on" or "No backup yet" —
// and the one you pick opens on the right, so the page never gets long. On a phone the list is the page; tapping a section opens it, with "‹ All settings" to go back.
// "Find a setting" filters the list by the settings inside each section.
//
// Every section stays on the page while you're in Settings (the others are hidden), so half-typed text and
// file pickers keep working when you switch.
import { useEffect, useMemo, useState } from 'react'
import { useBack } from '../hooks/useBack'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { SearchIcon } from './Icons'

const LAST_KEY = 'premium-planner:settings-section'

function readLast() {
  try {
    return localStorage.getItem(LAST_KEY)
  } catch {
    return null
  }
}
function saveLast(id) {
  try {
    localStorage.setItem(LAST_KEY, id)
  } catch {
    // private window: the choice just isn't remembered
  }
}

/** Which sections match the search words, and which of their settings. */
function matchSections(sections, query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return sections.map((s) => ({ ...s, hits: [] }))
  const has = (text) => words.every((w) => text.toLowerCase().includes(w))
  return sections
    .map((s) => ({ ...s, hits: s.settings.filter((t) => has(t)) }))
    .filter((s) => s.hits.length || has(`${s.title} ${s.settings.join(' ')}`))
}

function SectionButton({ s, on, onClick, narrow }) {
  return (
    <button type="button" className={`sc-nav-item ${on ? 'is-on' : ''}`} onClick={onClick} aria-current={on ? 'page' : undefined} data-testid="settings-section">
      <span className="sc-ico" style={{ background: s.color }} aria-hidden="true">
        {s.icon}
      </span>
      <span className="sc-nav-text">
        <b>{s.title}</b>
        <span className={s.warn ? 'is-warn' : ''}>{s.state}</span>
        {s.hits?.length > 0 && <span className="sc-hits">{s.hits.join(' · ')}</span>}
      </span>
      {s.warn && (
        <span className="sc-warn" aria-label="Needs a look" title="Needs a look">
          !
        </span>
      )}
      {narrow && (
        <span className="sc-chev" aria-hidden="true">
          ›
        </span>
      )}
    </button>
  )
}

/** A computer's section list: the name on the left, its state on the right (Meridian, mockup P-Settings-A). */
function WideSectionButton({ s, on, onClick }) {
  return (
    <button type="button" className={`st-nav-item ${on ? 'is-on' : ''}`} onClick={onClick} aria-current={on ? 'page' : undefined} data-testid="settings-section">
      <span className="st-nav-line">
        <b>{s.title}</b>
        <span className={`st-nav-state ${s.warn ? 'is-warn' : ''}`}>{s.state}</span>
      </span>
      {s.hits?.length > 0 && <span className="st-nav-hits">{s.hits.join(' · ')}</span>}
    </button>
  )
}

/**
 * `sections`: [{ id, title, icon, color, state, warn, blurb, settings: [names to search], content }].
 * `open` asks for a section from outside (e.g. the sync status opens "Connections"); `n` makes a repeat ask count.
 * `alias` maps the other layout's section names to this one's, so a link, the section you last had open and a
 * window that changes size all land on the section that now holds the same settings.
 */
export function SettingsConsole({ sections, open, alias = {}, message, footer }) {
  const narrow = useNarrowScreen()
  const ids = sections.map((s) => s.id)
  const here = (id) => [id, alias[id]].find((x) => x && ids.includes(x)) ?? null
  const [current, setCurrent] = useState(() => here(open?.id) ?? (narrow ? null : (here(readLast()) ?? ids[0])))
  const [query, setQuery] = useState('')
  useEffect(() => {
    if (here(open?.id)) setCurrent(open.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id, open?.n])
  // A computer always shows one section; on a phone "none" is the list.
  const shown = here(current) ?? (narrow ? null : ids[0])
  const pick = (id) => {
    setCurrent(id)
    saveLast(id)
    setQuery('')
    if (narrow) window.scrollTo?.(0, 0)
  }
  const list = useMemo(() => matchSections(sections, query), [sections, query])
  const sec = sections.find((s) => s.id === shown)
  const showList = !narrow || !sec
  useBack(narrow && Boolean(sec), () => setCurrent(null), { direct: true }) // Step 181

  if (!narrow) {
    return (
      <div className="view settings-view st is-wide" data-testid="settings-console">
        <header className="view-header st-head">
          <div>
            <p className="eyebrow">Settings</p>
            <h1>Settings</h1>
          </div>
          <label className="st-find">
            <SearchIcon size={15} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a setting" aria-label="Find a setting" />
          </label>
        </header>
        {message}
        <div className="st-grid">
          <nav className="st-nav" aria-label="Settings sections">
            {list.map((s) => (
              <WideSectionButton key={s.id} s={s} on={s.id === shown} onClick={() => pick(s.id)} />
            ))}
            {!list.length && <p className="st-none">No setting matches “{query.trim()}”.</p>}
          </nav>
          <div className="st-panes">
            {sections.map((s) => (
              <section key={s.id} className="st-pane" hidden={s.id !== shown} aria-label={s.title} data-testid={`settings-pane-${s.id}`}>
                <div className="st-pane-head">
                  <h2>{s.title}</h2>
                  {s.blurb && <p>{s.blurb}</p>}
                </div>
                {s.content}
              </section>
            ))}
            {footer}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="view settings-view sc is-phone" data-testid="settings-console">
      {!sec && (
        <header className="view-header">
          <div>
            <p className="eyebrow">Your app</p>
            <h1>Settings</h1>
          </div>
        </header>
      )}
      {message}
      <div className="sc-grid">
        {showList && (
          <nav className="sc-nav" aria-label="Settings sections">
            <input type="search" className="sc-find" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a setting" aria-label="Find a setting" />
            {list.map((s) => (
              <SectionButton key={s.id} s={s} on={false} narrow onClick={() => pick(s.id)} />
            ))}
            {!list.length && <p className="sc-none">No setting matches “{query.trim()}”.</p>}
            {footer}
          </nav>
        )}
        <div className="sc-panes">
          {sections.map((s) => (
            <section key={s.id} className="sc-pane" hidden={s.id !== shown} aria-label={s.title} data-testid={`settings-pane-${s.id}`}>
              <button type="button" className="sc-back" data-testid="settings-back" onClick={() => setCurrent(null)}>
                ‹ All settings
              </button>
              <div className="sc-pane-head">
                <h2>{s.title}</h2>
                {s.blurb && <p>{s.blurb}</p>}
              </div>
              {s.content}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
