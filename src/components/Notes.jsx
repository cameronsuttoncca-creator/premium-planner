// The Notes page (Step 80): a searchable list of notes on the left and the chosen note
// open as a page on the right. Notes can have a category (filter chips across the top),
// a day (they then also show on that day in the Planner), a pin, and can become a task.
// On a phone the list and the page are two screens.

import { useEffect, useRef, useState } from 'react'
import { fromDateKey, timeAgo, todayKey } from '../lib/dates'
import { filterNotes, noteCounts, notePreview, noteTitle, sortNotes } from '../lib/notes'
import { useCategories } from '../hooks/useCategories'
import { useBack } from '../hooks/useBack'
import { useJournalLook } from '../lib/journalLook'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { NoteIcon, PlusIcon, SearchIcon } from './Icons'
import { ConfirmDialog } from './Modal'
import { Spread } from './JournalMoney'

const dayText = (key, today) =>
  fromDateKey(key).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  })
const isEmpty = (n) => !n.title.trim() && !n.body.trim()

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
  const journal = useJournalLook().shown
  const categories = useCategories()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [selectedId, setSelectedId] = useState(() => initialId ?? (narrow ? null : sortNotes(notes)[0]?.id ?? null))
  const [toDelete, setToDelete] = useState(null)
  const titleRef = useRef(null)
  const [focusTitle, setFocusTitle] = useState(focusFirst)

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
    if (n && isEmpty(n)) actions.discard(id)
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

  const chips = (
    <div className="category-chips notes-chips" role="group" aria-label="Show category">
      {[{ id: 'all', label: 'All' }, ...categories.list.filter((c) => counts[c.id] || category === c.id)].map((c) => (
        <button
          key={c.id}
          type="button"
          className="category-chip"
          style={c.color ? { '--chip': c.color } : undefined}
          aria-pressed={category === c.id}
          onClick={() => setCategory(category === c.id && c.id !== 'all' ? 'all' : c.id)}
        >
          {c.color && <span className="category-chip-dot" aria-hidden="true" />}
          {c.label}
          <span className="category-chip-count">{counts[c.id] ?? 0}</span>
        </button>
      ))}
    </div>
  )

  // Step 244: in the book the notes are pinned to a board, so each shows a few of its lines.
  const lines = (n) => {
    const all = n.body.split('\n').map((l) => l.trim()).filter(Boolean)
    return (n.title.trim() ? all : all.slice(1)).slice(0, 5).join('\n')
  }

  const list = (
    <section className="dash-card notes-list-card" data-of="notes" aria-label="All notes">
      <div className="notes-search-row">
        <label className="notes-search">
          <SearchIcon size={15} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes" aria-label="Search notes" />
        </label>
        {narrow && (
          <select className="notes-cat-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Show category">
            {[{ id: 'all', label: 'All' }, ...categories.list.filter((c) => counts[c.id] || category === c.id)].map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} ({counts[c.id] ?? 0})
              </option>
            ))}
          </select>
        )}
      </div>
      {!narrow && notes.length > 0 && chips}
      {shown.length === 0 ? (
        <p className="notes-empty-list">
          {notes.length === 0 ? 'No notes yet.' : query.trim() ? 'No notes match.' : 'No notes in this category.'}
        </p>
      ) : (
        <ul className="notes-list">
          {shown.map((n) => {
            const cat = catOf(n)
            const preview = journal ? lines(n) : notePreview(n)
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
                    {journal && n.id === selectedId && <em>Open on the right</em>}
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
      {narrow && (
        <button type="button" className="button button-ghost button-small note-back" onClick={() => select(null)}>
          <span aria-hidden="true">‹</span> All notes
        </button>
      )}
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
          <span>{narrow ? 'Day in the Planner' : 'Planner day'}</span>
          <input type="date" value={selected.day ?? ''} onChange={(e) => edit({ day: e.target.value })} aria-label="Day in the Planner" />
        </label>
        {!narrow && selected.day && (
          <button type="button" className="note-day-chip" onClick={() => actions.openDay(selected.day)} data-testid="note-day-link">
            Open in the Planner
          </button>
        )}
      </div>
      {narrow && selected.day && (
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
      <header className={narrow ? 'view-header' : 'page-head nw-head'}>
        <div>
          <p className={narrow ? 'eyebrow' : 'nw-eyebrow'}>Planner</p>
          <h1>Notes</h1>
          <p className={narrow ? 'subtitle' : 'nw-updated'} data-testid="notes-subtitle">
            {notes.length === 0
              ? 'A place to jot things down.'
              : `${notes.length} ${notes.length === 1 ? 'note' : 'notes'}${pinnedCount ? ` · ${pinnedCount} pinned` : ''}`}
          </p>
        </div>
        {!narrow && (
          <button type="button" className="button button-primary" onClick={newNote}>
            <PlusIcon size={15} /> New note
          </button>
        )}
      </header>
      {narrow ? (
        selected ? page : list
      ) : journal ? (
        <Spread className="jq-notes" left={list} right={page} />
      ) : (
        <div className="notes-layout nt-desk">
          {list}
          {page}
        </div>
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this note?"
          message={`“${noteTitle(toDelete)}” will be deleted. You can get it back from Settings → Trash for 30 days.`}
          onConfirm={() => {
            actions.remove(toDelete.id)
            setSelectedId(null)
            setToDelete(null)
          }}
          onCancel={() => setToDelete(null)}
        />
      )}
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
