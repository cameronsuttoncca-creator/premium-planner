// Merging two devices' changes (Step 125, audit A4).
//
// When this device and Drive both changed since the last sync, the app used to ask which whole
// copy to keep. Now it merges them, using the copy from the last sync (the "base") to tell who
// changed what:
//
//   - Something changed on only one side keeps that change.
//   - Lists of things with an id (tasks, bills, notes, habits, books…) are merged item by item:
//     added on either side → kept; deleted on either side → stays deleted; changed on both →
//     merged field by field.
//   - Simple lists (like the days a habit was done) keep what both sides added and drop what
//     either side removed.
//   - Only when the very same value changed on both sides does one win: the side whose item was
//     edited most recently (its updatedAt), or this device when there's no time to go by.
//
// Step 187: the same thing added on both devices is one thing (syncTwins.js); lists without ids are
// matched by their day, month or name; lists of text keep their order and their repeats; and values
// that only make sense together (WHOLE) are never mixed from two devices.

import { settle } from "./syncMoney";
import { findTwins, renameIds, step } from "./syncTwins";

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const hasIds = (list) =>
  list.length > 0 &&
  list.every(
    (x) => isObj(x) && (typeof x.id === "string" || typeof x.id === "number"),
  );
const isPlain = (list) =>
  list.every(
    (x) => x === null || ["string", "number", "boolean"].includes(typeof x),
  );

const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";
/** "Dec 2026" → a number that sorts by date. */
const monthOrder = (h) =>
  Number(String(h.month).slice(-4)) * 12 +
  MONTHS.indexOf(String(h.month).slice(0, 3)) / 3;

/** Lists whose items have no id, and what tells them apart. */
const LIST_KEYS = {
  "health.entries": "date",
  "budget.netWorth.history": "month",
  "travel.places.countries": "name",
};
/** Values taken whole from one side: half of each would be wrong. */
const WHOLE =
  /^(yearReviews\.\*\.frozen|learning\.timer|learning\.questions\[\]\.choices|recipes\.plan\.\w+\.\w+|paychecks\.leftoverRule|(tasks|bills)\[\]\.repeat)$/;
/** What was read from the spreadsheet: whole, from the device that read it last. */
const SHEET =
  /^budget\.(debt|savings|goals|investments|report|overview|income|expenses|annual|insights)$/;

/** "local" or "remote": which side's edit is newer, judged by updatedAt; `fallback` when it can't tell. */
function newerSide(l, r, fallback) {
  const lt = isObj(l) && typeof l.updatedAt === "string" ? l.updatedAt : null;
  const rt = isObj(r) && typeof r.updatedAt === "string" ? r.updatedAt : null;
  if (lt && rt && lt !== rt) return lt > rt ? "local" : "remote";
  return fallback;
}

const blank = (v) => v === undefined || v === null || v === "";

function mergeValue(base, local, remote, prefer, stats, path) {
  if (same(local, remote)) return local;
  if (same(base, local)) return remote;
  if (same(base, remote)) return local;

  // Both sides changed it.
  if (SHEET.test(path) || (path === "budget.netWorth" && !stats.app))
    return stats.sheet === "remote" ? remote : local;
  if (path === "learning.cards[].history" && local?.length && remote?.length)
    return mergeHistory(base ?? [], local, remote);
  if (WHOLE.test(path)) {
    // falls through to "the newer edit wins"
  } else if (Array.isArray(local) && Array.isArray(remote)) {
    const b = Array.isArray(base) ? base : [];
    const field = LIST_KEYS[path];
    if (field) {
      const out = mergeById(b, local, remote, prefer, stats, path, field);
      return field === "month"
        ? out.sort((x, y) => monthOrder(x) - monthOrder(y))
        : out;
    }
    // A week's workouts: always the same seven days, in order.
    if (path === "health.workout.days" && local.length === remote.length)
      return local.map((x, i) =>
        mergeValue(b[i], x, remote[i], prefer, stats, `${path}[]`),
      );
    if (
      (hasIds(local) || local.length === 0) &&
      (hasIds(remote) || remote.length === 0) &&
      (hasIds(b) || b.length === 0)
    ) {
      return mergeById(b, local, remote, prefer, stats, path);
    }
    if (isPlain(local) && isPlain(remote) && isPlain(b))
      return mergeText(b, local, remote);
  } else if (isObj(local) && isObj(remote)) {
    const side = newerSide(local, remote, prefer);
    const b = isObj(base) ? base : {};
    const out = {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      // updatedAt is settled below, not counted as a clash.
      const v =
        k === "updatedAt"
          ? (local[k] ?? remote[k])
          : mergeValue(b[k], local[k], remote[k], side, stats, step(path, k));
      if (v !== undefined) out[k] = v;
    }
    // The item's own "last changed" time is the newer of the two.
    if (
      typeof local.updatedAt === "string" &&
      typeof remote.updatedAt === "string"
    )
      out.updatedAt =
        local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt;
    return out;
  }
  // New on both sides, and only one of them filled it in.
  if (base === undefined && blank(local) !== blank(remote))
    return blank(local) ? remote : local;
  if (base === undefined && path.endsWith(".createdAt"))
    return local < remote ? local : remote;
  // The same value changed on both sides: the newer edit wins.
  stats.clashes += 1;
  return prefer === "remote" ? remote : local;
}

/** What to call something in a message. */
const nameOf = (x) =>
  String(x.title || x.name || x.description || x.text || "").slice(0, 60);

/** Reviews of a flashcard done on both devices: all of them, by day. */
function mergeHistory(base, local, remote) {
  const left = base.map((x) => JSON.stringify(x));
  const extra = remote.filter((x) => {
    const i = left.indexOf(JSON.stringify(x));
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
  return [...local, ...extra].sort((a, b) =>
    a.date === b.date ? 0 : a.date < b.date ? -1 : 1,
  );
}

/** Added on both devices and changed since on only one: that one is the newer. */
const untouched = (x) =>
  typeof x.createdAt === "string" && x.createdAt === x.updatedAt;
const twinBase = (l, r) =>
  untouched(l) ? l : untouched(r) ? r : undefined;

/**
 * Both sides' order in one: Drive's, with what only this device has put after whatever it followed
 * here. When only this device rearranged the list, its order is used instead.
 */
function mergeOrder(base, local, remote) {
  const [inL, inR] = [new Set(local), new Set(remote)];
  const both = base.filter((k) => inL.has(k) && inR.has(k));
  const shared = new Set(both);
  const kept = (list) => list.filter((k) => shared.has(k));
  const [first, second] =
    same(kept(remote), both) && !same(kept(local), both)
      ? [local, remote]
      : [remote, local];
  const known = first === local ? inL : inR;
  const other = first === local ? inR : inL;
  const out = [...first];
  second.forEach((k, i) => {
    if (known.has(k)) return;
    let at = i ? out.indexOf(second[i - 1]) + 1 : 0;
    // After anything the other side added in the same place.
    while (at < out.length && !other.has(out[at])) at += 1;
    out.splice(at, 0, k);
  });
  return out;
}

function mergeById(base, local, remote, prefer, stats, path, field = "id") {
  const key = (x) => String(x[field]);
  const B = new Map(base.map((x) => [key(x), x]));
  const L = new Map(local.map((x) => [key(x), x]));
  const R = new Map(remote.map((x) => [key(x), x]));
  const out = [];
  for (const id of mergeOrder([...B.keys()], [...L.keys()], [...R.keys()])) {
    const [b, l, r] = [B.get(id), L.get(id), R.get(id)];
    if (l && r) {
      out.push(
        mergeValue(
          b ?? twinBase(l, r),
          l,
          r,
          newerSide(l, r, prefer),
          stats,
          `${path}[]`,
        ),
      );
    } else if (b) {
      stats.deleted += 1; // deleted on one side: stays deleted
      const kept = l ?? r;
      if (kept && !same(kept, b)) stats.dropped.push(nameOf(kept)); // though it was changed on the other
    } else {
      out.push(l ?? r); // new on one side
    }
  }
  return out;
}

/** Lists of text or numbers. Two equal lines ("Mix", "Bake", "Mix") are the first and the second "Mix". */
function mergeText(base, local, remote) {
  const values = new Map();
  const keys = (list) => {
    const seen = new Map();
    return list.map((v) => {
      const n = (seen.get(String(v)) ?? 0) + 1;
      seen.set(String(v), n);
      const k = `${n}|${v}`;
      if (!values.has(k)) values.set(k, v);
      return k;
    });
  };
  const [b, l, r] = [keys(base), keys(local), keys(remote)];
  const [B, L, R] = [new Set(b), new Set(l), new Set(r)];
  return mergeOrder(b, l, r)
    .filter((k) => !B.has(k) || (L.has(k) && R.has(k)))
    .map((k) => values.get(k));
}

/**
 * Merge this device's data and Drive's, given the copy both had at the last sync.
 * Returns { data, clashes, deleted }: clashes = values changed on both sides (the newer kept).
 */
export function mergeData(base, local, remote) {
  const stats = { clashes: 0, deleted: 0, dropped: [] };
  const done = (data) => ({
    data,
    clashes: stats.clashes,
    deleted: stats.deleted,
    dropped: stats.dropped.filter(Boolean).slice(0, 10),
  });
  if (same(local, remote) || same(base, remote)) return done(local);
  if (same(base, local)) return done(remote);
  const read = (d) => d?.budget?.importedAt ?? "";
  stats.sheet = read(remote) > read(local) ? "remote" : "local";
  stats.app = local?.settings?.moneySource === "app";
  const twins = findTwins(base, local, remote);
  const theirs = renameIds(remote, twins);
  const merged = mergeValue(base, local, theirs, "local", stats, "");
  return done(settle(base, local, theirs, merged, twins));
}
