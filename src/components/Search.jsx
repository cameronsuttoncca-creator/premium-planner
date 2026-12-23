// The Search results page. The search box itself lives in the sidebar.

import { todayKey } from "../lib/dates";
import { isSearchable, searchEverything, searchTasks } from "../lib/search";
import { TaskSection } from "./TaskItem";
import { filterNotes, notePreview, noteTitle, sortNotes } from "../lib/notes";
import { useNarrowScreen } from "../hooks/useNarrowScreen";

export function SearchView({
  tasks,
  notes = [],
  data = null,
  onOpenNote,
  onOpenPage,
  query,
  recent = [],
  onPickRecent,
  categoryFilter,
  now,
  toolbar,
  ...itemProps
}) {
  const today = todayKey(now);
  // Step 122: one or two letters match almost everything, so search starts at three.
  const hasQuery = isSearchable(query);
  const tooShort = !hasQuery && (query ?? "").trim().length > 0;
  const { open, closed } = hasQuery
    ? searchTasks(tasks, query, categoryFilter)
    : { open: [], closed: [] };
  const foundNotes = hasQuery
    ? filterNotes(sortNotes(notes), query, categoryFilter)
    : [];
  const taskTotal = open.length + closed.length;
  // Step 107: everything else (bills, dates, money, trips, books, recipes…), in groups.
  const others = hasQuery && data ? searchEverything(data, query) : [];
  const otherTotal = others.reduce((n, g) => n + g.items.length, 0);
  const total = taskTotal + foundNotes.length + otherTotal;
  const narrow = useNarrowScreen();

  return (
    <div
      className={`view search-view ${narrow ? "" : "is-wide compact-tasks"}`}
    >
      <header className="view-header">
        <div>
          <p className="eyebrow">Search</p>
          <h1>{hasQuery ? `Results for “${query.trim()}”` : "Search"}</h1>
          <p className="subtitle">
            {hasQuery
              ? total === 0
                ? "Nothing matches."
                : `${total} ${total === 1 ? "result" : "results"}: ${[
                    taskTotal > 0 &&
                      `${taskTotal} ${taskTotal === 1 ? "task" : "tasks"}`,
                    foundNotes.length > 0 &&
                      `${foundNotes.length} ${foundNotes.length === 1 ? "note" : "notes"}`,
                    ...others.map(
                      (g) => `${g.items.length} in ${g.title.toLowerCase()}`,
                    ),
                  ]
                    .filter(Boolean)
                    .join(", ")}.`
              : "Type in the search box to search everything: tasks, notes, bills, important dates, transactions, money goals, projects, habits, routines, trips and their plans, places, your bucket list, books, recipes, groceries and health notes."}
          </p>
        </div>
      </header>
      {toolbar}

      {tooShort && (
        <p className="empty-state" data-testid="search-too-short">
          Type at least 3 letters to search.
        </p>
      )}
      {!hasQuery && !tooShort && recent.length > 0 && (
        <div className="search-recent" data-testid="search-recent">
          <span>Recent</span>
          {recent.map((q) => (
            <button
              key={q}
              type="button"
              className="chip"
              onClick={() => onPickRecent?.(q)}
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {hasQuery && total === 0 && (
        <p className="empty-state">
          Try fewer or shorter words
          {categoryFilter !== "all" ? ", or clear the category filter" : ""}.
        </p>
      )}
      <TaskSection title="Open" tasks={open} today={today} {...itemProps} />
      <TaskSection
        title="Completed & cancelled"
        tone="success"
        tasks={closed}
        today={today}
        {...itemProps}
      />
      {foundNotes.length > 0 && (
        <section className="task-section" data-testid="search-notes">
          <h2 className="section-title">
            Notes <span className="section-count">{foundNotes.length}</span>
          </h2>
          <ul className="search-notes">
            {foundNotes.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className="search-note"
                  onClick={() => onOpenNote?.(n.id)}
                >
                  <strong>{noteTitle(n)}</strong>
                  {notePreview(n) && <span>{notePreview(n)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {others.map((g) => (
        <section
          key={g.id}
          className="task-section"
          data-testid={`search-${g.id}`}
        >
          <h2 className="section-title">
            {g.title} <span className="section-count">{g.items.length}</span>
          </h2>
          <ul className="search-notes">
            {g.items.map((it) => (
              <li key={it.id}>
                <button
                  type="button"
                  className="search-note"
                  onClick={() => onOpenPage?.(it.view ?? g.view)}
                  data-testid="search-hit"
                >
                  <strong>{it.title}</strong>
                  {it.sub && <span>{it.sub}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
