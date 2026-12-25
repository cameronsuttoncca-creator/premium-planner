// Rules for Search and the category filter.

import { repeatText } from './calendarEvents'
import { closedAt, compareTasks, isOpen } from "./tasks";
import { finishedDay } from "./projects";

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
            ? `Finished ${finishedDay(p)}`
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
  add(
    "events",
    "Events",
    "planner",
    (data.calendar?.events ?? [])
      .filter((e) => hit(words, e.title, e.notes))
      .map((e) => ({ id: e.id, title: e.title, sub: repeatText(e.repeat, e.date) || e.date })),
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
  return groups;
}

// ---------- The "Search or jump to" palette ----------

/**
 * Every place the palette can jump to, from the sidebar's map (src/components/nav.js is passed in):
 * Home, each sidebar page, each of a page's tab views ("Net worth › Goals"), Search and Settings.
 * [{ view, label, crumb, words }] where `words` is what typing is matched against.
 * `extra` adds views the sidebar's map does not list as tabs ({ view, label, crumb, words, after }); `alias`
 * gives a view more words to be found by (the names pages used to have).
 */
export function pageDestinations(nav, { extra = [], alias = {} } = {}) {
  const out = [{ view: "home", label: "Home", crumb: "", words: "home dashboard start" }];
  for (const group of nav) {
    for (const item of group.items) {
      // (the name of the page's own first tab finds the page too: "To do" finds Today)
      const own = (item.tabs ?? []).find((t) => t.id === item.id)?.label ?? "";
      out.push({ view: item.id, label: item.label, crumb: group.alone ? "" : group.title, words: `${item.label} ${group.title} ${own}` });
      for (const tab of item.tabs ?? []) {
        if (tab.id === item.id) continue; // the page's first view is the page itself
        out.push({
          view: tab.id,
          label: tab.label,
          crumb: group.alone ? item.label : `${group.title} › ${item.label}`,
          words: `${tab.label} ${item.label} ${group.title}`,
        });
      }
    }
  }
  for (const { after, ...entry } of extra) {
    const at = out.findIndex((p) => p.view === after);
    out.splice(at < 0 ? out.length : at + 1, 0, entry);
  }
  out.push({ view: "search", label: "Search", crumb: "All results", words: "search find results recent" });
  out.push({ view: "settings", label: "Settings", crumb: "", words: "settings preferences options look backup" });
  return out.map((p) => (alias[p.view] ? { ...p, words: `${p.words} ${alias[p.view]}` } : p));
}

/**
 * The entries (anything with `label` and optional `words`) that match what was typed, best first:
 * a label that starts with it, then a word in the label that starts with it, then a match anywhere
 * in the label, then the start of one of its other words. Every typed word must match. Nothing typed: none.
 */
export function matchDestinations(list, query, limit = Infinity) {
  const words = searchWords(query);
  if (words.length === 0) return [];
  const q = words.join(" ");
  const scored = [];
  list.forEach((entry, i) => {
    const label = simplify(entry.label);
    // A typed word may sit anywhere in the label, but must start one of the other words
    // (so "ren" does not find Settings through "preferences").
    const extra = simplify(entry.words ?? "").split(/[^a-z0-9]+/);
    if (!words.every((w) => label.includes(w) || extra.some((x) => x.startsWith(w)))) return;
    const score = label.startsWith(q)
      ? 0
      : label.split(/[^a-z0-9]+/).some((part) => part.startsWith(words[0]))
        ? 1
        : words.every((w) => label.includes(w))
          ? 2
          : 3;
    scored.push({ entry, score, i });
  });
  return scored
    .sort((a, b) => a.score - b.score || a.i - b.i)
    .slice(0, limit)
    .map((s) => s.entry);
}

/**
 * A piece of text cut at what was typed, for showing the match in bold:
 * [{ text, match }] (the first place the first typed word appears; accents and case are ignored).
 */
export function highlightParts(text, query) {
  const str = String(text ?? "");
  const word = searchWords(query)[0];
  if (!word) return [{ text: str, match: false }];
  // Compare letter by letter so the cut lands in the right place even when accents are removed.
  const plain = [...str].map((ch) => simplify(ch) || ch);
  const flat = plain.join("");
  const at = flat.indexOf(word);
  if (at < 0 || flat.length !== [...str].length) return [{ text: str, match: false }];
  const chars = [...str];
  return [
    { text: chars.slice(0, at).join(""), match: false },
    { text: chars.slice(at, at + word.length).join(""), match: true },
    { text: chars.slice(at + word.length).join(""), match: false },
  ].filter((p) => p.text);
}

/**
 * Found things in the best order for a short list: a title that starts with what was typed, then one with
 * a word that starts with it, then the rest. Otherwise the order they came in (open tasks first) is kept.
 */
export function rankByTitle(rows, query) {
  const q = simplify(query ?? "").trim();
  if (!q) return rows;
  const score = (title) => {
    const t = simplify(title);
    if (t.startsWith(q)) return 0;
    const at = t.indexOf(q);
    if (at < 0) return 3;
    return /[^a-z0-9]/.test(t[at - 1]) ? 1 : 2;
  };
  return rows
    .map((row, i) => ({ row, i, s: score(row.title) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.row);
}

/**
 * The small text beside a result, easier to read: "2026-12-31" as "Dec 31" (with the year when it
 * isn't this one) and "$1450.00" as "$1,450.00".
 */
export function readableSub(text, today) {
  if (!text) return text;
  return String(text)
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y, m, d) => {
      const date = new Date(Number(y), Number(m) - 1, Number(d));
      if (Number.isNaN(date.getTime()) || date.getMonth() !== Number(m) - 1) return all;
      const year = y === today.slice(0, 4) ? {} : { year: "numeric" };
      return date.toLocaleDateString(undefined, { month: "short", day: "numeric", ...year });
    })
    .replace(/\$(\d{4,})(?=\.\d{2}\b)/g, (_, n) => "$" + n.replace(/\B(?=(\d{3})+$)/g, ","));
}
