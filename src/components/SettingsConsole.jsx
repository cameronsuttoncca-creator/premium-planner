// Settings as a console (Step 120, design SE1). On a computer, the sections are listed on the left — each with
// its current state, like "Sync off" or "No backup yet" — and the one you pick opens on the right, so the page
// never gets long. On a phone the list is the page; tapping a section opens it, with "‹ All settings" to go back.
// "Find a setting" filters the list by the settings inside each section.
//
// Every section stays on the page while you're in Settings (the others are hidden), so half-typed text and
// file pickers keep working when you switch.
// In the book (Step 246) the open section is on the left page (Step 255: written on it) and the list is a page of kraft pockets.
import { useEffect, useMemo, useState } from 'react'
import { useBack } from '../hooks/useBack'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { useJournalLook } from '../lib/journalLook'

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

/**
 * `sections`: [{ id, title, icon, color, state, warn, blurb, settings: [names to search], content }].
 * `open` asks for a section from outside (e.g. the sync status opens "Devices & sync"); `n` makes a repeat ask count.
 * `basket(open)`: what lies under the pockets in the book.
 */
export function SettingsConsole({ sections, open, message, footer, basket }) {
  const { shown: journal } = useJournalLook()
  const narrow = useNarrowScreen()
  const ids = sections.map((s) => s.id)
  const [current, setCurrent] = useState(() => (open?.id && ids.includes(open.id) ? open.id : narrow ? null : ids.includes(readLast()) ? readLast() : ids[0]))
  const [query, setQuery] = useState('')
  useEffect(() => {
    if (open?.id && ids.includes(open.id)) setCurrent(open.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id, open?.n])
  // A computer always shows one section; on a phone "none" is the list.
  const shown = !narrow && !ids.includes(current) ? ids[0] : current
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

  return (
    <div className={`view settings-view sc ${narrow ? 'is-phone' : 'is-wide'} ${journal ? 'is-ink' : ''}`} data-testid="settings-console">
      {(!narrow || !sec) && (
        <header className="view-header">
          <div>
            <p className="eyebrow">Your app</p>
            <h1>Settings</h1>
          </div>
        </header>
      )}
      {message}
      <div data-one-size="right" className={`sc-grid ${journal ? 'jm-spread jz-settings' : ''}`}>
        {showList && (
          <nav className="sc-nav" aria-label="Settings sections">
            <input type="search" className="sc-find" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a setting" aria-label="Find a setting" />
            {list.map((s) => (
              <SectionButton key={s.id} s={s} on={!narrow && s.id === shown} narrow={narrow} onClick={() => pick(s.id)} />
            ))}
            {!list.length && <p className="sc-none">No setting matches “{query.trim()}”.</p>}
            {narrow && footer}
            {journal && !query.trim() && basket?.(() => pick('trash'))}
          </nav>
        )}
        <div className="sc-panes">
          {sections.map((s) => (
            <section key={s.id} className="sc-pane" data-stays data-of={s.id === 'categories' ? 'categories' : 'settings'} hidden={s.id !== shown} aria-label={s.title} data-testid={`settings-pane-${s.id}`}>
              {narrow && (
                <button type="button" className="sc-back" data-testid="settings-back" onClick={() => setCurrent(null)}>
                  ‹ All settings
                </button>
              )}
              <div className="sc-pane-head">
                <h2>{s.title}</h2>
                {s.blurb && <p>{s.blurb}</p>}
              </div>
              {s.content}
            </section>
          ))}
          {!narrow && footer}
        </div>
      </div>
    </div>
  )
}
