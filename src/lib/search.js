// Rules for Search and the category filter.

import { closedAt, compareTasks, isOpen } from "./tasks";
import { searchLearning } from "./learning";
import { toDateKey } from "./dates";

/** Lowercase and remove accents, so "Café" matches "cafe". */
export function simplify(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** The words of a search, e.g. "  pay  AMEX " → ["pay", "amex"]. */
/** Step 122: the search page only searches once at least 3 letters or digits are typed. */
export const MIN_SEARCH = 3;
export function isSearchable(query) {
  return simplify(query ?? "").replace(/[^a-z0-9]/g, "").length >= MIN_SEARCH;
}

// The last few searches, kept on this device only.
const RECENT_KEY = "premium-planner:recent-searches";
const RECENT_MAX = 5;
export function readRecentSearches(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list)
      ? list
          .filter((q) => typeof q === "string" && q.trim())
          .slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}
/** Put a search first in the recent list (no repeats, newest first). Returns the new list. */
export function addRecentSearch(query, storage = globalThis.localStorage) {
  const q = String(query ?? "").trim();
  const list = readRecentSearches(storage);
  if (!isSearchable(q)) return list;
  const next = [
    q,
    ...list.filter((x) => x.toLowerCase() !== q.toLowerCase()),
  ].slice(0, RECENT_MAX);
  try {
    storage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* not remembered */
  }
  return next;
}

export function searchWords(query) {
  return simplify(query).split(/\s+/).filter(Boolean);
}

/** Does a task match? Every word must appear somewhere in its title, notes or subtask steps. */
export function matchesSearch(task, words) {
  if (words.length === 0) return false;
  const haystack = simplify(
    [task.title, task.notes, ...(task.subtasks ?? []).map((s) => s.title)].join(
      "\n",
    ),
  );
  return words.every((w) => haystack.includes(w));
}

/** Does a task pass the category filter? 'all' lets everything through. */
export function matchesCategory(task, filter) {
  return !filter || filter === "all" || task.category === filter;
}

/**
 * Search results: { open, closed }.
 * Open tasks first (earliest due date first, undated last), then completed &
 * cancelled ones (most recently closed first).
 */
export function searchTasks(tasks, query, categoryFilter = "all") {
  const words = searchWords(query);
  const found = tasks.filter(
    (t) => matchesCategory(t, categoryFilter) && matchesSearch(t, words),
  );
  const open = found.filter(isOpen).sort((a, b) => {
    if (a.dueDate === b.dueDate) return compareTasks(a, b);
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  });
  const closed = found
    .filter((t) => !isOpen(t))
    .sort((a, b) => ((closedAt(a) ?? "") < (closedAt(b) ?? "") ? 1 : -1));
  return { open, closed };
}

// ---------- Step 107: searching everything, not just tasks and notes ----------

const hit = (words, ...fields) => {
  const hay = simplify(fields.filter(Boolean).join("\n"));
  return words.length > 0 && words.every((w) => hay.includes(w));
};
const signedMoney = (n) => `${n < 0 ? "-" : "+"}$${Math.abs(n).toFixed(2)}`;

/** The words in a trip's plan: where you're staying, what you're doing, flights and each day. */
const planText = (t) => {
  const it = t.itinerary ?? {};
  return [
    t.companions,
    t.stay,
    t.transport,
    t.nextStep,
    ...(t.excursions ?? []).flatMap((x) => [x.name, x.port]),
    it.airline,
    ...(it.transport ?? []).flatMap((g) => [g.heading, g.lines]),
    ...(it.flights ?? []).flatMap((f) => [f.route, f.reservation]),
    ...Object.values(it.days ?? {}).flatMap((day) => day.map((x) => x.text)),
  ];
};

/**
 * Everything else that matches a search, in groups: [{ id, title, view, items: [{ id, title, sub }] }].
 * `view` is the page a result opens. Empty groups are left out; transactions show the newest 20.
 */
export function searchEverything(data, query) {
  const words = searchWords(query);
  if (!words.length) return [];
  const groups = [];
  const add = (id, title, view, items) => {
    if (items.length) groups.push({ id, title, view, items });
  };

  // Step 194: projects, trip plans, the travel journal, health notes, recipe steps, groceries and moments.
  add(
    "projects",
    "Projects",
    "projects",
    (data.projects ?? [])
      .filter((p) => hit(words, p.name, p.description))
      .map((p) => ({
        id: p.id,
        title: p.name,
        sub: p.completed
          ? p.completedAt
            ? `Finished ${toDateKey(new Date(p.completedAt))}`
            : "Finished"
          : p.targetDate
            ? `Due ${p.targetDate}`
            : "Project",
        view: `project:${p.id}`,
      })),
  );
  add(
    "bills",
    "Bills",
    "bills",
    (data.bills ?? [])
      .filter((b) => hit(words, b.name, b.notes, b.category))
      .map((b) => ({
        id: b.id,
        title: b.name,
        sub: b.amount != null ? `$${b.amount.toFixed(2)}` : null,
      })),
  );
  add(
    "dates",
    "Important dates",
    "dates",
    (data.dates ?? [])
      .filter((d) => hit(words, d.title, d.notes, d.category))
      .map((d) => ({ id: d.id, title: d.title, sub: d.date ?? null })),
  );
  const tx = (data.budget?.transactions ?? []).filter((t) =>
    hit(words, t.description, t.category, t.account, t.notes),
  );
  add(
    "transactions",
    "Transactions",
    "transactions",
    [...tx]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 20)
      .map((t) => ({
        id: t.id,
        title: t.description || t.category || "Transaction",
        sub: [t.date, t.category, signedMoney(t.amount)]
          .filter(Boolean)
          .join(" · "),
      })),
  );
  const goals =
    data.budget?.moneyPlans?.goals ?? data.budget?.goals?.items ?? [];
  add(
    "goals",
    "Money goals",
    "finance",
    goals
      .filter((g) => hit(words, g.name, g.notes))
      .map((g, i) => ({
        id: g.id ?? `goal-${i}`,
        title: g.name,
        sub: g.target
          ? `Target $${Math.round(g.target).toLocaleString("en-US")}`
          : null,
      })),
  );
  add(
    "habits",
    "Habits",
    "habits",
    (data.habits ?? [])
      .filter((h) => hit(words, h.name, h.unit))
      .map((h) => ({ id: h.id, title: h.name, sub: "Habit" })),
  );
  add(
    "routines",
    "Routines",
    "habits",
    (data.routines ?? [])
      .filter((r) =>
        hit(
          words,
          r.name,
          ...(r.steps ?? []).map((s) => (typeof s === "string" ? s : s.title)),
        ),
      )
      .map((r) => ({ id: r.id, title: r.name, sub: "Routine" })),
  );
  const travel = data.travel ?? {};
  add(
    "trips",
    "Trips",
    "travel",
    (travel.trips ?? [])
      .filter((t) => hit(words, t.name, t.destination, t.notes, ...planText(t)))
      .map((t) => ({
        id: t.id,
        title: t.name,
        sub: [t.destination, t.startDate].filter(Boolean).join(" · ") || null,
      })),
  );
  const inJournal = [
    ...(travel.stops ?? [])
      .filter((s) =>
        hit(words, s.trip, s.destination, s.city, s.state, s.country, s.highlights, s.notes),
      )
      .map((s) => ({
        id: s.id,
        title: s.city || s.destination || s.state || s.country,
        sub: [s.trip, s.start].filter(Boolean).join(" · ") || null,
      })),
    ...(travel.experiences ?? [])
      .filter((e) =>
        hit(words, e.name, e.venue, e.city, e.state, e.country, e.category, e.notes, ...(e.trips ?? [])),
      )
      .map((e) => ({
        id: e.id,
        title: e.name,
        sub: [e.city || e.country, e.date].filter(Boolean).join(" · ") || null,
      })),
  ];
  add("journal", "Travel journal", "travel", inJournal.slice(0, 20));
  const places = [
    ...(travel.places?.states ?? []).map((s) => ({
      id: `state-${s}`,
      title: s,
      sub: "U.S. state you’ve been to",
    })),
    ...(travel.places?.countries ?? []).map((c) => ({
      id: `country-${c.name}`,
      title: c.name,
      sub: c.continent ? `Country · ${c.continent}` : "Country you’ve been to",
    })),
  ];
  add(
    "places",
    "Places",
    "travel",
    places.filter((p) => hit(words, p.title)),
  );
  add(
    "bucket",
    "Bucket list",
    "bucket",
    (travel.bucket ?? [])
      .filter((b) => hit(words, b.title, b.notes, b.category))
      .map((b) => ({ id: b.id, title: b.title, sub: b.category ?? null })),
  );
  add(
    "books",
    "Books",
    "books",
    (data.books?.items ?? [])
      .filter((b) => hit(words, b.title, b.author, b.notes))
      .map((b) => ({ id: b.id, title: b.title, sub: b.author ?? null })),
  );
  add(
    "recipes",
    "Recipes",
    "recipes",
    (data.recipes?.items ?? [])
      .filter((r) => hit(words, r.name, r.summary, ...(r.ingredients ?? []), ...(r.steps ?? [])))
      .map((r) => ({
        id: r.id,
        title: r.name,
        sub: r.summary ? r.summary.slice(0, 80) : null,
      })),
  );
  add(
    "groceries",
    "Grocery list",
    "recipes",
    (data.recipes?.grocery ?? [])
      .filter((g) => hit(words, g.text))
      .map((g) => ({ id: g.id, title: g.text, sub: g.done ? "Bought" : null })),
  );
  add(
    "health",
    "Health notes",
    "health",
    [...(data.health?.entries ?? [])]
      .filter((e) => hit(words, e.notes))
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 20)
      .map((e) => ({ id: e.date, title: e.notes.slice(0, 80), sub: e.date })),
  );
  add(
    "moments",
    "Life timeline",
    "review",
    (data.moments ?? [])
      .filter((m) => hit(words, m.title, m.kind, m.note))
      .map((m) => ({ id: m.id, title: m.title, sub: m.date })),
  );
  add(
    "learning",
    "Learning",
    "learning",
    searchLearning(data.learning, words).map((h) => ({
      id: h.id,
      title: h.title,
      sub: h.sub,
      view: `learning:${h.kind === "subject" || h.kind === "source" || h.kind === "note" || h.kind === "card" || h.kind === "question" || h.kind === "course" || h.kind === "timeline" || h.kind === "tree" ? h.kind : "topic"}:${h.topicId ?? h.id}`,
    })),
  );
  return groups;
}
