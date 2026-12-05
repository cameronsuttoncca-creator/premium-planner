// The Search results page. The search box itself lives in the sidebar.

import { todayKey } from '../lib/dates'
import { searchTasks, searchWords } from '../lib/search'
import { TaskSection } from './TaskItem'
import { useNarrowScreen } from '../hooks/useNarrowScreen'

export function SearchView({ tasks, query, categoryFilter, now, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const hasQuery = searchWords(query).length > 0
  const { open, closed } = searchTasks(tasks, query, categoryFilter)
  const total = open.length + closed.length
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
                ? 'No tasks match.'
                : `${total} ${total === 1 ? 'task matches' : 'tasks match'}.`
              : 'Type in the search box to find tasks. It looks through titles, notes and subtasks.'}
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
    </div>
  )
}
