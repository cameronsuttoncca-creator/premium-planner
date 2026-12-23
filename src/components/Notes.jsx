// The Notes page (Step 80): a searchable list of notes on the left and the chosen note
// open as a page on the right. On a computer (Meridian) a quick capture box sits on top:
// type, press Enter, and it is a note (its first line is the title). Notes can have a category (filter chips across the top),
// a day (they then also show on that day in the Planner), a pin, and can become a task.
// On a phone the list and the page are two screens.

import { useEffect, useRef, useState } from 'react'
import { addDays, fromDateKey, timeAgo, todayKey } from '../lib/dates'
import { filterNotes, noteCounts, notePreview, noteTitle, sortNotes } from '../lib/notes'
import { useCategories } from '../hooks/useCategories'
import { useBack } from '../hooks/useBack'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { NoteIcon, PlusIcon, SearchIcon, TrashIcon } from './Icons'
import { ConfirmDialog } from './Modal'

const dayText = (key, today) =>
  fromDateKey(key).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  })
const isEmpty = (n) => !n.title.trim() && !n.body.trim()
/** "Today", "Yesterday" or "Dec 19": when a note was last edited, for the list. */
const shortWhen = (iso, today) => {
  const key = todayKey(new Date(iso))
  if (key === today) return 'Today'
  if (key === addDays(today, -1)) return 'Yesterday'
  return fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
}

/** The pin mark: a small filled pin. */
function PinMark({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="note-pin-mark">
      <path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * `actions`: { add, edit, remove, makeTask, openTask, openDay }
 * `taskIds`: ids of tasks that still exist (a note's "Open task" link hides once its task is deleted).
 */
export function NotesView({ notes, now, taskIds, initialId, actions, focusTitle: focusFirst = false }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const categories = useCategories()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [selectedId, setSelectedId] = useState(() => initialId ?? (narrow ? null : sortNotes(notes)[0]?.id ?? null))
  const [toDelete, setToDelete] = useState(null)
  const titleRef = useRef(null)
  const [focusTitle, setFocusTitle] = useState(focusFirst)
  const [draft, setDraft] = useState('') // the computer's quick capture box
  const [draftCategory, setDraftCategory] = useState(null) // null: follow the category being shown

  const sorted = sortNotes(notes)
  const shown = filterNotes(sorted, query, category)
  const counts = noteCounts(notes)
  const selected = notes.find((n) => n.id === selectedId) ?? null
  const pinnedCount = notes.filter((n) => n.pinned).length

  // A new, still-empty note is thrown away when you move on from it.
  const latest = useRef({ notes, selectedId })
  latest.current = { notes, selectedId }
  const dropIfEmpty = (id) => {
    const n = latest.current.notes.find((x) => x.id === id)
    if (n && isEmpty(n)) actions.remove(id)
  }
  useEffect(
    () => () => {
      const { selectedId: id } = latest.current
      if (id) dropIfEmpty(id)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useEffect(() => {
    if (focusTitle && titleRef.current) {
      titleRef.current.focus()
      setFocusTitle(false)
    }
  }, [focusTitle, selectedId])

  const select = (id) => {
    if (selectedId && selectedId !== id) dropIfEmpty(selectedId)
    setSelectedId(id)
  }
  useBack(narrow && Boolean(selected), () => select(null), { direct: true }) // Step 181
  const newNote = () => {
    if (selected && isEmpty(selected)) {
      setFocusTitle(true)
      return
    }
    const note = actions.add({ category: category !== 'all' ? category : null })
    select(note.id)
    setFocusTitle(true)
  }
  const edit = (fields) => selected && actions.edit(selected.id, fields)

  const catOf = (n) => (n.category ? categories.get(n.category) : null)

  const shownCats = [{ id: 'all', label: 'All' }, ...categories.list.filter((c) => counts[c.id] || category === c.id)]
  const subtitle =
    notes.length === 0 ? 'A place to jot things down.' : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}${pinnedCount ? ` · ${pinnedCount} pinned` : ''}`

  const confirm = toDelete && (
    <ConfirmDialog
      title="Delete this note?"
      message={`“${noteTitle(toDelete)}” will be deleted. This can't be undone.`}
      onConfirm={() => {
        actions.remove(toDelete.id)
        setSelectedId(null)
        setToDelete(null)
      }}
      onCancel={() => setToDelete(null)}
    />
  )

  // ---------------------------------------------------------------- Computer (Meridian)
  if (!narrow) {
    // Quick capture: the first line becomes the title, the rest the text.
    const draftCat = draftCategory ?? (category !== 'all' ? category : '')
    const capture = (e) => {
      e?.preventDefault()
      const lines = draft.split('\n')
      const first = lines.findIndex((l) => l.trim())
      if (first < 0) return
      const note = actions.add({ title: lines[first].trim(), body: lines.slice(first + 1).join('\n').trim(), category: draftCat || null })
      setDraft('')
      setDraftCategory(null)
      select(note.id)
    }
    const hasTask = (n) => Boolean(n.taskId && taskIds.has(n.taskId))
    const item = (n) => {
      const cat = catOf(n)
      const preview = notePreview(n)
      const meta = [cat?.label, n.day && `on ${dayText(n.day, today)}`, hasTask(n) && 'has a task'].filter(Boolean).join(' · ')
      return (
        <li key={n.id}>
          <button
            type="button"
            className={`pb-note ${n.id === selectedId ? 'is-selected' : ''}`}
            aria-current={n.id === selectedId ? 'true' : undefined}
            onClick={() => select(n.id)}
            data-testid="note-item"
          >
            <span className="pb-note-top">
              <span className="pb-note-title">
                {n.pinned && <span className="visually-hidden">Pinned: </span>}
                {noteTitle(n)}
                {n.pinned && <PinMark size={12} />}
              </span>
              <span className="pb-note-when">{shortWhen(n.updatedAt, today)}</span>
            </span>
            {preview && <span className="pb-note-preview">{preview}</span>}
            {meta && <span className="pb-note-meta">{meta}</span>}
          </button>
        </li>
      )
    }
    const pinned = shown.filter((n) => n.pinned)
    const rest = shown.filter((n) => !n.pinned)

    return (
      <div className="view notes-view is-wide pb-page">
        <header className="pb-head">
          <div className="pb-head-title">
            <p className="pb-crumb" data-testid="notes-subtitle">
              {subtitle}
            </p>
            <h1>Notes</h1>
          </div>
          <div className="pb-head-actions">
            <label className="pb-search">
              <SearchIcon size={15} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes" aria-label="Search notes" />
            </label>
            <button type="button" className="pb-btn is-primary" onClick={newNote}>
              New note
            </button>
          </div>
        </header>

        <form className="pb-capture" onSubmit={capture} aria-label="Capture a note">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) capture(e)
            }}
            rows={2}
            placeholder="Jot something down. Enter saves it as a note."
            aria-label="Quick note"
          />
          <div className="pb-capture-foot">
            <select className="pb-chip-select" value={draftCat} onChange={(e) => setDraftCategory(e.target.value)} aria-label="Category for the new note">
              <option value="">No category</option>
              {categories.list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <span className="pb-capture-hint">Title comes from the first line · Shift+Enter for a new line</span>
            <button type="submit" className="pb-btn is-primary" disabled={!draft.trim()}>
              Save note
            </button>
          </div>
        </form>

        {notes.length > 0 && (
          <div className="pb-chips pb-note-chips" role="group" aria-label="Show category">
            {shownCats.map((c) => (
              <button key={c.id} type="button" className="pb-filter" aria-pressed={category === c.id} onClick={() => setCategory(category === c.id && c.id !== 'all' ? 'all' : c.id)}>
                {c.label}
                <span>{counts[c.id] ?? 0}</span>
              </button>
            ))}
          </div>
        )}

        <div className="pb-notes">
          <section className="pb-card is-flush pb-notes-list" aria-label="All notes">
            {shown.length === 0 ? (
              <p className="pb-notes-none">{notes.length === 0 ? 'No notes yet.' : query.trim() ? 'No notes match.' : 'No notes in this category.'}</p>
            ) : (
              <>
                {pinned.length > 0 && (
                  <>
                    <h2 className="pb-label pb-notes-label">Pinned</h2>
                    <ul>{pinned.map(item)}</ul>
                    {rest.length > 0 && <h2 className="pb-label pb-notes-label">Everything else</h2>}
                  </>
                )}
                {rest.length > 0 && <ul>{rest.map(item)}</ul>}
              </>
            )}
          </section>

          {selected ? (
            <article className="pb-card pb-note-page" aria-label={`Note: ${noteTitle(selected)}`} data-testid="note-page">
              <div className="pb-note-bar">
                <select className="pb-chip-select" value={selected.category ?? ''} onChange={(e) => edit({ category: e.target.value })} aria-label="Category">
                  <option value="">No category</option>
                  {categories.list.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <label className={`pb-note-day ${selected.day ? 'is-set' : ''}`}>
                  <span>{selected.day ? 'Linked to' : 'Link to a day'}</span>
                  <input type="date" value={selected.day ?? ''} onChange={(e) => edit({ day: e.target.value })} aria-label="Day in the Planner" />
                </label>
                {selected.day && (
                  <button type="button" className="pb-link" onClick={() => actions.openDay(selected.day)} data-testid="note-day-link">
                    Open in the calendar
                  </button>
                )}
                <div className="pb-note-tools" data-testid="note-meta">
                  <button
                    type="button"
                    className={`pb-btn is-small ${selected.pinned ? 'is-on' : ''}`}
                    aria-pressed={selected.pinned}
                    aria-label={selected.pinned ? 'Unpin' : 'Pin to top'}
                    onClick={() => edit({ pinned: !selected.pinned })}
                  >
                    <PinMark size={13} /> {selected.pinned ? 'Pinned' : 'Pin'}
                  </button>
                  {hasTask(selected) ? (
                    <button type="button" className="pb-btn is-small" onClick={() => actions.openTask(selected.taskId)}>
                      Open task
                    </button>
                  ) : (
                    <button type="button" className="pb-btn is-small" onClick={() => actions.makeTask(selected)} disabled={isEmpty(selected)}>
                      Make a task
                    </button>
                  )}
                  <button type="button" className="pb-btn is-small is-icon" onClick={() => setToDelete(selected)} aria-label="Delete" title="Delete this note">
                    <TrashIcon size={15} />
                  </button>
                </div>
              </div>
              <input
                ref={titleRef}
                className="pb-note-title-input"
                value={selected.title}
                onChange={(e) => edit({ title: e.target.value })}
                placeholder="Title"
                aria-label="Note title"
              />
              <textarea className="pb-note-body" value={selected.body} onChange={(e) => edit({ body: e.target.value })} placeholder="Write anything…" aria-label="Note text" />
              <p className="pb-note-foot">Plain text · saves as you type · edited {timeAgo(selected.updatedAt, now)}</p>
            </article>
          ) : (
            <section className="pb-card pb-note-page is-empty" aria-label="No note open">
              <NoteIcon size={28} />
              <p>{notes.length === 0 ? 'Jot down anything: ideas, lists, things to remember.' : 'Pick a note on the left, or start a new one.'}</p>
              <button type="button" className="pb-btn is-primary" onClick={newNote}>
                New note
              </button>
            </section>
          )}
        </div>
        {confirm}
      </div>
    )
  }

  // ---------------------------------------------------------------- Phone (unchanged)
  const list = (
    <section className="dash-card notes-list-card" aria-label="All notes">
      <div className="notes-search-row">
        <label className="notes-search">
          <SearchIcon size={15} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes" aria-label="Search notes" />
        </label>
        <select className="notes-cat-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Show category">
          {shownCats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} ({counts[c.id] ?? 0})
            </option>
          ))}
        </select>
      </div>
      {shown.length === 0 ? (
        <p className="notes-empty-list">
          {notes.length === 0 ? 'No notes yet.' : query.trim() ? 'No notes match.' : 'No notes in this category.'}
        </p>
      ) : (
        <ul className="notes-list">
          {shown.map((n) => {
            const cat = catOf(n)
            const preview = notePreview(n)
            return (
              <li key={n.id}>
                <button
                  type="button"
                  className={`note-item ${n.id === selectedId ? 'is-selected' : ''}`}
                  style={cat ? { '--note': cat.color } : undefined}
                  aria-current={n.id === selectedId ? 'true' : undefined}
                  onClick={() => select(n.id)}
                  data-testid="note-item"
                >
                  <span className="note-item-title">
                    {n.pinned && (
                      <>
                        <PinMark size={12} />
                        <span className="visually-hidden">Pinned: </span>
                      </>
                    )}
                    {noteTitle(n)}
                  </span>
                  {preview && <span className="note-item-preview">{preview}</span>}
                  <span className="note-item-meta">
                    Edited {timeAgo(n.updatedAt, now)}
                    {n.day && <> · {dayText(n.day, today)}</>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )

  const page = selected ? (
    <article className="dash-card note-page" aria-label={`Note: ${noteTitle(selected)}`} data-testid="note-page">
      <button type="button" className="button button-ghost button-small note-back" onClick={() => select(null)}>
        <span aria-hidden="true">‹</span> All notes
      </button>
      <p className="note-page-meta" data-testid="note-meta">
        {selected.pinned && (
          <span className="note-pinned-tag">
            <PinMark size={12} /> Pinned
          </span>
        )}
        <span>Edited {timeAgo(selected.updatedAt, now)}</span>
      </p>
      <input
        ref={titleRef}
        className="note-title-input"
        value={selected.title}
        onChange={(e) => edit({ title: e.target.value })}
        placeholder="Title"
        aria-label="Note title"
      />
      <div className="note-fields">
        <label className="note-field">
          <span>Category</span>
          <select value={selected.category ?? ''} onChange={(e) => edit({ category: e.target.value })} aria-label="Category">
            <option value="">No category</option>
            {categories.list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="note-field">
          <span>Day in the Planner</span>
          <input type="date" value={selected.day ?? ''} onChange={(e) => edit({ day: e.target.value })} aria-label="Day in the Planner" />
        </label>
      </div>
      {selected.day && (
        <p className="note-day-line">
          <button type="button" className="note-day-chip" onClick={() => actions.openDay(selected.day)} data-testid="note-day-link">
            <span aria-hidden="true">📅</span> On {dayText(selected.day, today)} in the Planner
          </button>
        </p>
      )}
      <textarea
        className="note-body-input"
        value={selected.body}
        onChange={(e) => edit({ body: e.target.value })}
        placeholder="Write anything…"
        aria-label="Note text"
      />
      <div className="note-actions">
        {selected.taskId && taskIds.has(selected.taskId) ? (
          <button type="button" className="button button-ghost button-small" onClick={() => actions.openTask(selected.taskId)}>
            ✓ Task made · Open task
          </button>
        ) : (
          <button type="button" className="button button-primary button-small" onClick={() => actions.makeTask(selected)} disabled={isEmpty(selected)}>
            Make a task
          </button>
        )}
        <button type="button" className="button button-ghost button-small" aria-pressed={selected.pinned} onClick={() => edit({ pinned: !selected.pinned })}>
          <PinMark size={13} /> {selected.pinned ? 'Unpin' : 'Pin to top'}
        </button>
        <button type="button" className="button button-ghost button-small note-delete" onClick={() => setToDelete(selected)}>
          Delete
        </button>
      </div>
    </article>
  ) : (
    <section className="dash-card note-page is-empty" aria-label="No note open">
      <NoteIcon size={28} />
      <p>{notes.length === 0 ? 'Jot down anything: ideas, lists, things to remember.' : 'Pick a note on the left, or start a new one.'}</p>
      <button type="button" className="button button-primary" onClick={newNote}>
        <PlusIcon size={15} /> New note
      </button>
    </section>
  )

  return (
    <div className="view notes-view is-wide">
      <header className="view-header">
        <div>
          <p className="eyebrow">Planner</p>
          <h1>Notes</h1>
          <p className="subtitle" data-testid="notes-subtitle">
            {subtitle}
          </p>
        </div>
        <button type="button" className="button button-primary" onClick={newNote}>
          <PlusIcon size={15} /> New note
        </button>
      </header>
      {selected ? page : list}
      {confirm}
    </div>
  )
}

/** A note on a day in the Planner (week columns and the month's day panel). */
export function NoteMarker({ note, onOpen }) {
  return (
    <li className="note-marker" data-testid="note-marker">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onOpen?.(note.id)
        }}
        title={noteTitle(note)}
      >
        <NoteIcon size={12} />
        <span className="note-marker-text">
          <span className="visually-hidden">Note: </span>
          {noteTitle(note)}
        </span>
      </button>
    </li>
  )
}
