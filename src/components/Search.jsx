// The Search results page. The search box itself lives in the sidebar.

import { todayKey } from '../lib/dates'
import { searchTasks, searchWords } from '../lib/search'
import { TaskSection } from './TaskItem'
import { filterNotes, notePreview, noteTitle, sortNotes } from '../lib/notes'
import { useNarrowScreen } from '../hooks/useNarrowScreen'

export function SearchView({ tasks, notes = [], onOpenNote, query, categoryFilter, now, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const hasQuery = searchWords(query).length > 0
  const { open, closed } = searchTasks(tasks, query, categoryFilter)
  const foundNotes = hasQuery ? filterNotes(sortNotes(notes), query, categoryFilter) : []
  const taskTotal = open.length + closed.length
  const total = taskTotal + foundNotes.length
  const narrow = useNarrowScreen()

  return (
    <div className={`view search-view ${narrow ? '' : 'is-wide compact-tasks'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">Search</p>
          <h1>{hasQuery ? `Results for “${query.trim()}”` : 'Search'}</h1>
          <p className="subtitle">
            {hasQuery
              ? total === 0
                ? 'No tasks or notes match.'
                : [
                    taskTotal > 0 && `${taskTotal} ${taskTotal === 1 ? 'task' : 'tasks'}`,
                    foundNotes.length > 0 && `${foundNotes.length} ${foundNotes.length === 1 ? 'note' : 'notes'}`,
                  ]
                    .filter(Boolean)
                    .join(' and ') + (total === 1 ? ' matches.' : ' match.')
              : 'Type in the search box to find tasks and notes. It looks through titles, notes, subtasks and your Notes page.'}
          </p>
        </div>
      </header>
      {toolbar}

      {hasQuery && total === 0 && (
        <p className="empty-state">
          Try fewer or shorter words{categoryFilter !== 'all' ? ', or clear the category filter' : ''}.
        </p>
      )}
      <TaskSection title="Open" tasks={open} today={today} {...itemProps} />
      <TaskSection title="Completed & cancelled" tone="success" tasks={closed} today={today} {...itemProps} />
      {foundNotes.length > 0 && (
        <section className="task-section" data-testid="search-notes">
          <h2 className="section-title">
            Notes <span className="section-count">{foundNotes.length}</span>
          </h2>
          <ul className="search-notes">
            {foundNotes.map((n) => (
              <li key={n.id}>
                <button type="button" className="search-note" onClick={() => onOpenNote?.(n.id)}>
                  <strong>{noteTitle(n)}</strong>
                  {notePreview(n) && <span>{notePreview(n)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
