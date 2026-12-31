// The same thing added on two devices (Step 187).
//
// Everything you add gets a random id. So when both devices did the same thing before they synced
// (ticked the same repeating task, marked the same bill paid, imported the same file), each made its
// own copy with its own id, and merging kept both. Here, before merging, the other device's copy is
// given this device's id, everywhere it's used, so the two merge as one thing.
//
// Only things that are new on BOTH sides since the last sync are ever matched, one to one, so two
// equal rows in one bank file stay two rows. Things that can honestly happen twice (a transaction you
// typed yourself) are never matched.

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const low = (...parts) =>
  parts
    .map((s) =>
      String(s ?? "")
        .trim()
        .toLowerCase(),
    )
    .join("|");
const idList = (v) =>
  Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === "string");

const never = () => null;
const byName = (x) => low(x.name);
const byTitle = (x) => low(x.title);

/** What makes two new things the same, for each list. `id` turns the other device's ids into this one's. */
const KEYS = {
  tasks: (x, id) => low(x.title, x.dueDate, id(x.projectId)),
  "tasks[].subtasks": byTitle,
  projects: byName,
  categories: byName,
  habits: byName,
  routines: byName,
  "routines[].steps": byTitle,
  bills: byName,
  // One payment settles a due date. Part payments must match exactly.
  "bills[].payments": (x) =>
    x.partial
      ? low("part", x.dueDate, x.paidOn, x.amount)
      : low("full", x.dueDate),
  "bills[].subscription.prices": never,
  dates: (x) => low(x.title, x.date),
  "airforce.breaks": (x) => low(x.name, x.start, x.end),
  "airforce.files": (x) => low(x.fileId),
  "airforce.myCards": (x) => low(x.front, x.back),
  moments: (x) => low(x.title, x.date),
  "calendar.categories": byName,
  "calendar.events": (x, id) => low(x.title, x.date, x.time, id(x.category)),
  trash: never,
  fromClaude: never,
  jarvisMemory: (x) => low(x.text),
  jarvisTalks: (x) => low(x.date, x.text),
  "fromClaude[].undo.tasks": never,
  "fromClaude[].undo.events": never,
  "trash[].items": never,
  "books.items": (x) => low(x.title, x.author),
  "recipes.items": byName,
  "recipes.grocery": (x) => low(x.text),
  "budget.categories": byName,
  "budget.accounts.list": byName,
  "budget.transactions": (x) =>
    x.origin === "bank"
      ? low(
          x.bankDate || x.date,
          x.bankText || x.description,
          x.amount,
          x.account,
        )
      : null,
  "budget.moneyPlans.goals": byName,
  "budget.moneyPlans.debt.loans": (x) => low(x.name, x.lender),
  "budget.moneyPlans.holdings": (x, id) =>
    low(x.ticker, x.name, id(x.accountId)),
  "paychecks.months.*.checks": (x) => (x.date ? low(x.date) : byName(x)),
  "paychecks.months.*.checks[].lines": byName,
  "travel.trips": (x) => low(x.name, x.startDate),
  "travel.trips[].costs": (x) => low(x.category),
  "travel.trips[].excursions": byName,
  "travel.bucket": byTitle,
  "travel.stops": (x) =>
    low(x.trip, x.destination, x.city, x.state, x.country, x.start),
  "travel.experiences": (x) => low(x.trip, x.name),
};
// Read before the rest, because other things point to them.
const FIRST = ["categories", "accounts"];

/** "paychecks.months.2026-12.checks" → "paychecks.months.*.checks" */
export const step = (path, key) =>
  `${path}${path ? "." : ""}${/^\d{4}/.test(key) ? "*" : key}`;

/** Anything without its own rule must be the same in every detail, apart from ids and times. */
const wholeKey = (x, id) =>
  JSON.stringify(x, (k, v) =>
    ["id", "createdAt", "updatedAt", "readAt"].includes(k)
      ? undefined
      : typeof v === "string"
        ? id(v)
        : v,
  );

/** The ids of the other device's copies: Map(its id → this device's id). */
export function findTwins(base, local, remote) {
  const ids = new Map();
  const mine = (id) => id;
  const theirs = (id) => ids.get(id) ?? id;

  const lists = (path, b, l, r) => {
    const B = new Map((idList(b) ? b : []).map((x) => [x.id, x]));
    const L = new Map(l.map((x) => [x.id, x]));
    const R = new Map(r.map((x) => [x.id, x]));
    const newL = new Map(
      l.filter((x) => !B.has(x.id) && !R.has(x.id)).map((x) => [x.id, x]),
    );
    const newR = new Map(
      r.filter((x) => !B.has(x.id) && !L.has(x.id)).map((x) => [x.id, x]),
    );
    const pairs = [];
    const pair = (x, y) => {
      ids.set(y.id, x.id);
      newL.delete(x.id);
      newR.delete(y.id);
      pairs.push([undefined, x, y]);
    };
    if (newL.size && newR.size) {
      if (path === "tasks") {
        // The next copy of the same repeating task, and the copies after that.
        for (const t of l) {
          let x = t;
          let y = R.get(t.id);
          while (x && y) {
            x = newL.get(x.nextTaskId);
            y = newR.get(y.nextTaskId);
            if (x && y) pair(x, y);
          }
        }
      }
      const key = KEYS[path] ?? wholeKey;
      const waiting = new Map();
      for (const x of newL.values()) {
        const k = key(x, mine);
        if (k !== null) waiting.set(k, [...(waiting.get(k) ?? []), x]);
      }
      for (const y of [...newR.values()]) {
        const k = key(y, theirs);
        const x = k === null ? null : waiting.get(k)?.shift();
        if (x) pair(x, y);
      }
    }
    for (const x of l)
      if (R.has(x.id)) pairs.push([B.get(x.id), x, R.get(x.id)]);
    for (const [bb, x, y] of pairs) walk(`${path}[]`, bb, x, y);
  };

  function walk(path, b, l, r) {
    if (l === r) return;
    // What the removed Learning section saved is merged as one piece (syncMerge.js), never matched.
    if (path === "learning") return;
    if (idList(l) && idList(r)) return lists(path, b, l, r);
    if (!isObj(l) || !isObj(r)) return;
    const keys = Object.keys(l).filter((k) => k in r);
    keys.sort((x, y) => rank(x) - rank(y));
    for (const k of keys) walk(step(path, k), b?.[k], l[k], r[k]);
  }
  walk("", base, local, remote);
  return ids;
}
const rank = (k) => (FIRST.includes(k) ? FIRST.indexOf(k) : FIRST.length);

/** The data with every id in `ids` changed, wherever it's used (also "bill-<payment id>"). */
export function renameIds(value, ids) {
  if (!ids.size) return value;
  const name = (s) =>
    ids.get(s) ??
    (s.startsWith("bill-") && ids.has(s.slice(5))
      ? `bill-${ids.get(s.slice(5))}`
      : s);
  const go = (v) => {
    if (typeof v === "string") return name(v);
    if (Array.isArray(v)) return v.map(go);
    if (!isObj(v)) return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [name(k), go(x)]),
    );
  };
  return go(value);
}
