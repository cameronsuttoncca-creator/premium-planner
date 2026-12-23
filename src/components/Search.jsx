// Search. On a computer (Meridian) the sidebar's "Search or jump to" opens the CommandPalette: type to
// jump to a page, find anything, or start something new. "See all results" opens the SearchView page,
// which has its own search box on a computer; on a phone the box is in the top bar.

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDueLabel, todayKey } from "../lib/dates";
import {
  highlightParts,
  isSearchable,
  matchDestinations,
  pageDestinations,
  rankByTitle,
  readableSub,
  searchEverything,
  searchTasks,
} from "../lib/search";
import { isOpen } from "../lib/tasks";
import { TaskSection } from "./TaskItem";
import { filterNotes, notePreview, noteTitle, sortNotes } from "../lib/notes";
import { useNarrowScreen } from "../hooks/useNarrowScreen";
import { useBack } from "../hooks/useBack";
import { ArrowIcon, CloseIcon, PlusIcon, SearchIcon } from "./Icons";
import { NAV } from "./nav";
import { NEW_KINDS } from "./newKinds";

export function SearchView({
  tasks,
  notes = [],
  data = null,
  onOpenNote,
  onOpenPage,
  query,
  onQueryChange,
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
          <p className="eyebrow">{narrow ? "Search" : "Everything you have saved"}</p>
          <h1>{hasQuery ? `Results for “${query.trim()}”` : "Search"}</h1>
          {/* Computer: the page's own search box (the phone's is in its top bar). Results follow as you type; Esc clears. */}
          {!narrow && onQueryChange && (
            <form className="gl-search-field" role="search" onSubmit={(e) => e.preventDefault()}>
              <SearchIcon size={16} />
              <input
                type="search"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    onQueryChange("");
                  }
                }}
                placeholder="Search everything"
                aria-label="Search tasks"
                maxLength={200}
                autoFocus
              />
              {query && (
                <button type="button" className="gl-search-clear" onClick={() => onQueryChange("")} aria-label="Clear search">
                  <CloseIcon size={12} />
                </button>
              )}
            </form>
          )}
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
              : narrow
                ? "Type in the search box to search everything: tasks, notes, bills, important dates, transactions, money goals, projects, habits, routines, trips and their plans, places, your bucket list, books, recipes, groceries and health notes."
                : "Tasks, notes, bills, dates, transactions, goals, projects, habits, trips, books, recipes and health notes."}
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
                  {it.sub && <span>{narrow ? it.sub : readableSub(it.sub, today)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ---------- Meridian: the "Search or jump to" palette (computer) ----------

// Someday is one of Travel's own tabs, so the sidebar's map does not list it; the other words are the names pages used to have.
const PAGES = pageDestinations(NAV, {
  extra: [{ view: "bucket", label: "Someday", crumb: "Life › Travel", words: "someday bucket list travel life", after: "travel" }],
  alias: {
    dashboard: "wealth",
    fincal: "financial",
    savings: "savings",
    whichcard: "guide which",
    report: "monthly",
    completed: "completed finished",
    planner: "planner week month",
    dates: "important birthdays",
    upcoming: "upcoming",
    habits: "routines",
    travel: "trips places journal experiences",
    books: "reading",
    recipes: "groceries cooking meals",
  },
});
const NEW_ACTIONS = NEW_KINDS.map((k) => ({
  kind: k.kind,
  label: `New ${k.label.toLowerCase()}`,
  words: `new add create ${k.label} ${k.hint}`,
}));
const FIRST_ACTIONS = ["task", "transaction", "note", "bill"];
const MAX_FOUND = 7;

/** A title with the typed letters in bold. */
function Marked({ text, query }) {
  return highlightParts(text, query).map((p, i) =>
    p.match ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>,
  );
}

/**
 * The palette: a box in the middle of the page. Type to jump to a page, find anything (the same search
 * as the results page) or start something new. Up and down arrows move, Enter opens, Esc closes;
 * Ctrl/⌘ + Enter (or "See all results") opens the full results page.
 */
export function CommandPalette({
  tasks,
  notes = [],
  data,
  recent = [],
  now,
  onClose,
  onGo,
  onOpenNote,
  onEditTask,
  onNew,
  onSeeAll,
}) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const list = useRef(null);
  const opener = useRef(typeof document === "undefined" ? null : document.activeElement);
  useBack(true, onClose);
  const today = todayKey(now);
  const typed = q.trim();
  const searchable = isSearchable(q);

  // Closing without choosing puts the focus back where it was.
  const dismiss = () => {
    onClose();
    const el = opener.current;
    if (el instanceof HTMLElement && el !== document.body && document.contains(el)) el.focus({ preventScroll: true });
  };
  const run = (fn) => () => {
    onClose();
    fn();
  };

  const groups = useMemo(() => {
    const out = [];
    const pageRow = (p) => ({
      id: `go-${p.view}`,
      kind: "page",
      title: p.label,
      sub: p.crumb,
      mark: true,
      go: run(() => onGo(p.view)),
    });
    const actionRow = (a, title = a.label) => ({
      id: `new-${a.kind}`,
      kind: "action",
      title,
      go: run(() => onNew(a.kind, a.kind === "task" ? typed : "")),
    });

    if (!typed) {
      if (recent.length) out.push({ id: "recent", title: "Recent searches", items: recent.map((r) => ({ id: `recent-${r}`, kind: "recent", title: r, go: () => setQ(r) })) });
      out.push({ id: "actions", title: "Actions", items: FIRST_ACTIONS.map((k) => actionRow(NEW_ACTIONS.find((a) => a.kind === k))) });
      out.push({ id: "pages", title: "Go to", items: PAGES.map(pageRow) });
      return out;
    }

    const pages = matchDestinations(PAGES, q, 5);
    if (pages.length) out.push({ id: "pages", title: "Go to", items: pages.map(pageRow) });

    if (searchable) {
      const found = searchTasks(tasks, q);
      const foundNotes = filterNotes(sortNotes(notes), q, "all");
      const others = data ? searchEverything(data, q) : [];
      const taskRow = (t) => ({
        id: `task-${t.id}`,
        kind: "hit",
        tile: "T",
        tone: "task",
        title: t.title,
        mark: true,
        sub: ["Task", !isOpen(t) ? (t.status === "cancelled" ? "cancelled" : "done") : t.dueDate ? formatDueLabel(t.dueDate, today) : ""].filter(Boolean).join(" · "),
        go: run(() => onEditTask(t)),
      });
      const best = [
        ...found.open.map(taskRow),
        ...foundNotes.map((n) => ({
          id: `note-${n.id}`,
          kind: "hit",
          tile: "N",
          tone: "note",
          title: noteTitle(n),
          mark: true,
          sub: ["Note", notePreview(n)].filter(Boolean).join(" · "),
          go: run(() => onOpenNote(n.id)),
        })),
        ...others.flatMap((g) =>
          g.items.map((it) => ({
            id: `${g.id}-${it.id}`,
            kind: "hit",
            tile: g.title.slice(0, 1),
            tone: g.id,
            title: it.title,
            mark: true,
            sub: [g.title, readableSub(it.sub, today)].filter(Boolean).join(" · "),
            go: run(() => onGo(it.view ?? g.view)),
          })),
        ),
      ];
      const rows = [...rankByTitle(best, typed), ...found.closed.map(taskRow)]; // finished tasks stay last
      const total = rows.length;
      out.push({
        id: "found",
        title: total ? `Found · ${total}` : "Found",
        empty: total ? null : "Nothing matches. Try fewer or shorter words.",
        items: [
          ...rows.slice(0, MAX_FOUND),
          ...(total ? [{ id: "see-all", kind: "all", title: total > MAX_FOUND ? `See all ${total} results` : "See all results", go: run(() => onSeeAll(typed)) }] : []),
        ],
      });
    } else {
      out.push({ id: "found", title: "Found", empty: "Type at least 3 letters to search everything.", items: [] });
    }

    const newTask = NEW_ACTIONS.find((a) => a.kind === "task");
    const more = matchDestinations(NEW_ACTIONS, q, 4).filter((a) => a.kind !== "task");
    out.push({ id: "actions", title: "Actions", items: [actionRow(newTask, `New task “${typed}”`), ...more.map((a) => actionRow(a))] });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the callbacks are read when a row is picked
  }, [q, tasks, notes, data, recent, today]);

  const flat = groups.flatMap((g) => g.items);
  const at = Math.min(active, Math.max(flat.length - 1, 0));

  // Keep the chosen row in view.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [at, q]);

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      dismiss();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (flat.length) setActive((at + (e.key === "ArrowDown" ? 1 : flat.length - 1)) % flat.length);
    } else if (e.key === "Home" && flat.length && !typed) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if ((e.ctrlKey || e.metaKey) && searchable) return run(() => onSeeAll(typed))();
      flat[at]?.go();
    } else if (e.key === "Tab") {
      e.preventDefault(); // the box is the only thing to type in; arrows move through the list
    }
  };

  let n = -1;
  return (
    <div
      className="gl-cmd-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="gl-cmd" role="dialog" aria-modal="true" aria-label="Search or jump to" data-testid="command-palette" onKeyDown={onKeyDown}>
        <div className="gl-cmd-top">
          <SearchIcon size={18} />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="gl-cmd-list"
            aria-activedescendant={flat[at] ? `gl-cmd-${at}` : undefined}
            aria-label="Search or jump to"
            placeholder="Search, jump to a page, or start something new"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            maxLength={200}
            autoFocus
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="gl-key gl-cmd-esc" onClick={dismiss} tabIndex={-1} aria-label="Close">
            esc
          </button>
        </div>
        <div className="gl-cmd-list" id="gl-cmd-list" role="listbox" aria-label="Results" ref={list}>
          {groups.map((g) => (
            <div key={g.id} className="gl-cmd-group" role="group" aria-label={g.title} data-testid={`cmd-${g.id}`}>
              <p className="gl-cmd-heading">{g.title}</p>
              {g.empty && <p className="gl-cmd-empty">{g.empty}</p>}
              {g.items.map((it) => {
                n += 1;
                const i = n;
                const on = i === at;
                return (
                  <div
                    key={it.id}
                    id={`gl-cmd-${i}`}
                    role="option"
                    aria-selected={on}
                    className={`gl-cmd-item is-${it.kind} ${on ? "is-active" : ""}`}
                    onMouseMove={() => i !== at && setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={it.go}
                  >
                    <span className={`gl-cmd-tile ${it.tone ? `tone-${it.tone}` : ""}`} aria-hidden="true">
                      {it.kind === "page" ? <ArrowIcon size={14} /> : it.kind === "action" ? <PlusIcon size={14} /> : it.kind === "recent" || it.kind === "all" ? <SearchIcon size={14} /> : it.tile}
                    </span>
                    <span className="gl-cmd-title">{it.mark ? <Marked text={it.title} query={q} /> : it.title}</span>
                    {it.sub && <span className="gl-cmd-sub">{it.sub}</span>}
                    {on && (
                      <span className="gl-cmd-hint" aria-hidden="true">
                        {it.kind === "recent" ? "Search" : it.kind === "page" ? "Go" : "Open"} <kbd className="gl-key">↵</kbd>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="gl-cmd-foot" aria-hidden="true">
          <span>
            <kbd className="gl-key">↑</kbd>
            <kbd className="gl-key">↓</kbd> move
          </span>
          <span>
            <kbd className="gl-key">↵</kbd> open
          </span>
          <span>
            <kbd className="gl-key">ctrl</kbd>
            <kbd className="gl-key">↵</kbd> all results
          </span>
          <span className="gl-cmd-foot-end">Pages, everything you have saved, and new things</span>
        </div>
      </div>
    </div>
  );
}
