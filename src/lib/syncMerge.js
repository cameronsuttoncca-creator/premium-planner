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

/** "local" or "remote": which side's edit is newer, judged by updatedAt; `fallback` when it can't tell. */
function newerSide(l, r, fallback) {
  const lt = isObj(l) && typeof l.updatedAt === "string" ? l.updatedAt : null;
  const rt = isObj(r) && typeof r.updatedAt === "string" ? r.updatedAt : null;
  if (lt && rt && lt !== rt) return lt > rt ? "local" : "remote";
  return fallback;
}

function mergeValue(base, local, remote, prefer, stats) {
  if (same(local, remote)) return local;
  if (same(base, local)) return remote;
  if (same(base, remote)) return local;

  // Both sides changed it.
  if (Array.isArray(local) && Array.isArray(remote)) {
    const b = Array.isArray(base) ? base : [];
    if (
      (hasIds(local) || local.length === 0) &&
      (hasIds(remote) || remote.length === 0) &&
      (hasIds(b) || b.length === 0)
    ) {
      return mergeById(b, local, remote, prefer, stats);
    }
    if (isPlain(local) && isPlain(remote) && isPlain(b))
      return mergeSet(b, local, remote);
  } else if (isObj(local) && isObj(remote)) {
    const side = newerSide(local, remote, prefer);
    const b = isObj(base) ? base : {};
    const out = {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      // updatedAt is settled below, not counted as a clash.
      const v =
        k === "updatedAt"
          ? (local[k] ?? remote[k])
          : mergeValue(b[k], local[k], remote[k], side, stats);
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
  // The same value changed on both sides: the newer edit wins.
  stats.clashes += 1;
  return prefer === "remote" ? remote : local;
}

function mergeById(base, local, remote, prefer, stats) {
  const key = (x) => String(x.id);
  const B = new Map(base.map((x) => [key(x), x]));
  const L = new Map(local.map((x) => [key(x), x]));
  const R = new Map(remote.map((x) => [key(x), x]));
  const out = [];
  const seen = new Set();
  // Drive's order first, then anything only this device has, in this device's order.
  for (const id of [...R.keys(), ...L.keys()]) {
    if (seen.has(id)) continue;
    seen.add(id);
    const inB = B.has(id);
    const inL = L.has(id);
    const inR = R.has(id);
    if (inL && inR) {
      out.push(
        mergeValue(
          B.get(id),
          L.get(id),
          R.get(id),
          newerSide(L.get(id), R.get(id), prefer),
          stats,
        ),
      );
    } else if (inB) {
      stats.deleted += 1; // deleted on one side: stays deleted
    } else {
      out.push(inL ? L.get(id) : R.get(id)); // new on one side
    }
  }
  return out;
}

function mergeSet(base, local, remote) {
  const b = new Set(base.map(String));
  const removed = new Set(
    [...b].filter(
      (x) => !local.map(String).includes(x) || !remote.map(String).includes(x),
    ),
  );
  const out = [];
  const seen = new Set();
  for (const v of [...remote, ...local]) {
    const k = String(v);
    if (seen.has(k) || removed.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

/**
 * Merge this device's data and Drive's, given the copy both had at the last sync.
 * Returns { data, clashes, deleted }: clashes = values changed on both sides (the newer kept).
 */
export function mergeData(base, local, remote) {
  const stats = { clashes: 0, deleted: 0 };
  const data = mergeValue(base, local, remote, "local", stats);
  return { data, clashes: stats.clashes, deleted: stats.deleted };
}
