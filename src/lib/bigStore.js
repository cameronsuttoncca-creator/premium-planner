// The "big store" (Step 124, audit A2): where your saved data and its safety copies live.
//
// Browsers give a site only about 5 MB of the simple storage the app used before (localStorage).
// IndexedDB, the browser's larger store, usually allows hundreds of megabytes, so the data moves
// there. To keep the rest of the app unchanged, this file offers the same small set of calls as
// localStorage (getItem, setItem, removeItem, key, length) on a copy kept in memory:
//
//   - On start-up, openBigStore() reads everything from IndexedDB into memory (before the app is
//     drawn), so reading is instant and works exactly as before.
//   - Every change is written to memory at once and then saved to IndexedDB in the background, in
//     order. If a save fails (for example the disk is full), onWriteResult listeners hear about it
//     and the app shows its red "not saved" bar.
//   - The first time (and whenever an older copy of the app or a test leaves data in localStorage),
//     the data and safety copies found there are moved across: copied, read back to check, and only
//     then removed from localStorage.
//   - If IndexedDB can't be used (some private windows block it), the store simply uses
//     localStorage, as before. Step 178: but never once your data has lived in IndexedDB. Then a
//     failed start says so and stops ("blocked"), because an empty app would look like lost data
//     and could sync that emptiness to your other devices.
//   - Step 178: two open tabs share this store. Each save first checks, in the same transaction,
//     whether another tab saved in the meantime; if so the two are merged instead of overwritten.
//     The other tabs are told, and show the change straight away.
//   - Step 216: while one save is being written, newer ones join into a single next save. If the app is
//     closed before they're done, the last words are put aside at once and picked up at the next start.
//     Step 219: they're put aside in localStorage, which is written on the spot. A write to IndexedDB waits
//     behind the save under way, and the browser drops both when the page goes.
//     A window that blocks storage altogether is "off": the app says so instead of showing nothing.

import { mergeData } from "./syncMerge";

const DB_NAME = "premium-planner";
const STORE = "kv";
const DATA_KEY = "premium-planner:data";
/** In localStorage: this browser's data lives in IndexedDB (Step 178). */
const MARKER_KEY = "premium-planner:in-big-store";
/** Step 178: the data IndexedDB held when newer data from localStorage took its place. */
export const REPLACED_COPY_KEY = "premium-planner:copy-before-replace";

/** Keys that live in the big store: the data itself and its safety copies. Everything else stays in localStorage. */
export function isBigKey(key) {
  return (
    key === DATA_KEY ||
    key === "premium-planner:unreadable-copy" ||
    key === "premium-planner:sync-base" ||
    key === "premium-planner:sync-base-before" ||
    key.startsWith("premium-planner:copy-before-")
  );
}

const memory = new Map();
const listeners = new Set();
let db = null;
let mode = "memory"; // 'idb' | 'local' | 'memory' (tests and node) | 'blocked' (Step 178) | 'off' (Step 216)
let startProblem = null; // 'missing' | 'replaced' | null, set by openBigStore
// Step 178, for tabs sharing the store: the saved text this tab's data came from, how many of its
// saves are still waiting, who to tell when another tab changed the data, and how tabs reach each other.
let known = null;
let waiting = 0;
let next = null; // the newest data not being written yet (Step 216)
let unsaved = null; // the newest data not known to be saved (Step 216)
const LEFT_KEY = "premium-planner:left:"; // + this tab's own name
let leftBehind = false;
const leftKey = LEFT_KEY + Math.random().toString(36).slice(2);
const outsideListeners = new Set();
let channel = null;
let queue = Promise.resolve();
let limit = 5 * 1024 * 1024;

function notify(ok, key, error) {
  const why = ok ? null : error?.name === "QuotaExceededError" ? "full" : "other";
  for (const fn of listeners) fn(ok, key, why);
}

function tx(kind, run) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, kind);
    const out = run(t.objectStore(STORE));
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error("aborted"));
  });
}

function setMarker(on) {
  try {
    if (on) globalThis.localStorage?.setItem(MARKER_KEY, "1");
    else globalThis.localStorage?.removeItem(MARKER_KEY);
  } catch {
    /* not critical */
  }
}

/** Another tab saved `theirs` since this tab last looked: combine it with this tab's `mine`. */
function combine(baseText, mine, theirs) {
  let base = {};
  try {
    base = JSON.parse(baseText) ?? {};
  } catch {
    /* this tab started from data it couldn't read: keep what both have */
  }
  const local = JSON.parse(mine);
  const other = JSON.parse(theirs);
  // Saved by a newer version of the app: this older one must not write over it.
  if (other.version > local.version) throw new Error("newer version");
  return JSON.stringify(mergeData(base, local, other).data);
}

/** Save the data, merging with whatever another tab saved since. Resolves to the text saved. */
function writeData(text) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");
    const s = t.objectStore(STORE);
    let saved = text;
    let failure = null;
    const r = s.get(DATA_KEY);
    r.onsuccess = () => {
      try {
        const current = r.result;
        if (current !== undefined && current !== known && current !== text)
          saved = combine(known, text, current);
        s.put(saved, DATA_KEY);
        s.delete(leftKey);
      } catch (e) {
        failure = e;
        t.abort();
      }
    };
    t.oncomplete = () => resolve(saved);
    t.onerror = () => reject(failure ?? t.error);
    t.onabort = () =>
      reject(failure ?? t.error ?? new Error("save was stopped"));
  });
}

/** Hand data saved by another tab to this tab's app. If it can't be used, nothing changes here. */
function takeIn(text) {
  const before = [known, memory.get(DATA_KEY)];
  known = text;
  memory.set(DATA_KEY, text);
  if ([...outsideListeners].every((fn) => fn(text))) return;
  known = before[0];
  memory.set(DATA_KEY, before[1]);
}

function persistData(text) {
  if (mode !== "idb") return;
  unsaved = text;
  const joined = next !== null;
  next = text;
  if (joined) return;
  waiting += 1;
  queue = queue
    .then(async () => {
      const text = next;
      next = null;
      let saved;
      try {
        if (bigStore.failWrites)
          throw new DOMException("full", "QuotaExceededError"); // used by the browser checks
        saved = await writeData(text);
      } finally {
        waiting -= 1;
      }
      setMarker(true);
      if (unsaved === text) unsaved = null;
      if (leftBehind && unsaved === null) {
        leftBehind = false; // it was only put away, and this save has it all
        dropLeft([leftKey]);
        await tx("readwrite", (s) => s.delete(leftKey));
      }
      known = text;
      // With another save waiting, that one does the merging (it is compared with `known` again).
      if (saved !== text && waiting === 0) takeIn(saved);
      channel?.postMessage("saved");
      notify(true, DATA_KEY);
    })
    .catch((e) => notify(false, DATA_KEY, e));
}

/**
 * Step 216: the app is being closed or put away with a save still waiting. Put the newest data aside in
 * one step that doesn't need this page any more; the next start adds it (pickUpLeft).
 */
export function saveBeforeLeaving() {
  if (mode !== "idb" || unsaved === null || bigStore.failWrites) return;
  leftBehind = true;
  try {
    globalThis.localStorage.setItem(leftKey, JSON.stringify({ text: unsaved, from: known }));
    return;
  } catch {
    /* no room there: try IndexedDB */
  }
  try {
    const t = db.transaction(STORE, "readwrite");
    t.objectStore(STORE).put({ text: unsaved, from: known }, leftKey);
    t.commit?.();
  } catch {
    /* the ordinary save may still finish */
  }
}

/** What was put aside in localStorage (Step 219), as [key, { text, from }]. */
function leftInLocal(local) {
  const keys = local ? Object.keys(local).filter((k) => k.startsWith(LEFT_KEY)) : [];
  return keys.map((k) => {
    try {
      return [k, JSON.parse(local.getItem(k))];
    } catch {
      return [k, null];
    }
  });
}

function dropLeft(keys) {
  try {
    keys.forEach((k) => globalThis.localStorage?.removeItem(k));
  } catch {
    /* it is skipped at the next start, because the saved data already has it */
  }
}

/** Add what closing the app left behind to the saved data. */
async function pickUpLeft(left) {
  let current = memory.get(DATA_KEY);
  for (const [, item] of left) {
    if (typeof item?.text !== "string" || item.text === current) continue;
    try {
      current =
        current === undefined || current === item.from
          ? item.text
          : combine(item.from, item.text, current);
    } catch {
      /* can't be read: the saved data stays as it is */
    }
  }
  await tx("readwrite", (s) => {
    if (current !== undefined) s.put(current, DATA_KEY);
    left.forEach(([k]) => s.delete(k));
  });
  dropLeft(left.map(([k]) => k)); // only once it is safely saved
  if (current !== undefined) memory.set(DATA_KEY, current);
}

/** Look for data saved by another tab, and show it here (Step 178). */
export function checkOtherTabs() {
  if (mode !== "idb" || !outsideListeners.size) return queue;
  queue = queue
    .then(async () => {
      if (waiting) return; // the waiting save merges by itself
      const current = (await tx("readonly", (s) => s.get(DATA_KEY))).result;
      if (waiting || current === undefined || current === known) return;
      takeIn(current);
    })
    .catch(() => {});
  return queue;
}

/** Hear when another tab changed the data: fn(text) returns whether it could be used. Returns a function that stops listening. */
export function onOutsideChange(fn) {
  outsideListeners.add(fn);
  checkOtherTabs();
  return () => outsideListeners.delete(fn);
}

function persist(key, value) {
  if (mode !== "idb") return;
  queue = queue
    .then(async () => {
      if (bigStore.failWrites)
        throw new DOMException("full", "QuotaExceededError"); // used by the browser checks
      await tx("readwrite", (s) =>
        value === null ? s.delete(key) : s.put(value, key),
      );
      notify(true, key);
    })
    .catch((e) => notify(false, key, e));
}

/** The same calls as localStorage, for the big keys. */
export const bigStore = {
  failWrites: false,
  get length() {
    return mode === "local" ? globalThis.localStorage.length : memory.size;
  },
  key(i) {
    return mode === "local"
      ? globalThis.localStorage.key(i)
      : ([...memory.keys()][i] ?? null);
  },
  keys() {
    return mode === "local"
      ? Object.keys(globalThis.localStorage).filter(isBigKey)
      : [...memory.keys()];
  },
  getItem(key) {
    if (mode === "local") return globalThis.localStorage.getItem(key);
    return memory.has(key) ? memory.get(key) : null;
  },
  setItem(key, value) {
    if (mode === "local") return globalThis.localStorage.setItem(key, value);
    memory.set(key, String(value));
    if (key === DATA_KEY) persistData(String(value));
    else persist(key, String(value));
  },
  removeItem(key) {
    if (mode === "local") return globalThis.localStorage.removeItem(key);
    memory.delete(key);
    persist(key, null);
  },
  /** Remove everything in the big store; resolves once it's gone from IndexedDB too. */
  clear() {
    if (mode === "local") {
      Object.keys(globalThis.localStorage)
        .filter(isBigKey)
        .forEach((k) => globalThis.localStorage.removeItem(k));
      return Promise.resolve();
    }
    memory.clear();
    unsaved = null;
    dropLeft([leftKey]);
    setMarker(false);
    if (mode === "idb")
      queue = queue
        .then(() => tx("readwrite", (s) => s.clear()))
        .catch(() => {});
    return queue;
  },
  /** Roughly how much this browser lets the app keep, in characters. */
  get limit() {
    return mode === "idb" ? limit : 5 * 1024 * 1024;
  },
  get mode() {
    return mode;
  },
  /** Step 178: 'missing' (saved data was here before but is gone), 'replaced' (see REPLACED_COPY_KEY) or null. */
  get startProblem() {
    return startProblem;
  },
};

/** Hear whether each background save worked (true) or failed (false), with its key. Returns a function that stops listening. */
export function onWriteResult(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Resolves once every change so far has been saved (or failed). */
export function flushBigStore() {
  return queue;
}

function hasMarker(local) {
  try {
    return Boolean(local?.getItem(MARKER_KEY));
  } catch {
    return false;
  }
}

/**
 * True when this browser's data is known to live in IndexedDB: the marker, or (from before the
 * marker existed) a finished sync with no data in localStorage.
 */
function livesInBigStore(local) {
  try {
    if (hasMarker(local)) return true;
    const sync = JSON.parse(local.getItem("premium-planner:sync") ?? "null");
    return Boolean(sync?.lastPrint) && local.getItem(DATA_KEY) === null;
  } catch {
    return false;
  }
}

/**
 * Open IndexedDB, read everything into memory and move anything left in localStorage across.
 * Never throws: if anything goes wrong the app falls back to localStorage, unless the data is known
 * to be in IndexedDB. Then it tries again, and if that fails too the result is "blocked".
 */
export async function openBigStore({ tries = 3, wait = 400 } = {}) {
  let local;
  try {
    local = globalThis.localStorage;
  } catch {
    // Step 216: cookies and site data are blocked here, so nothing at all could be kept.
    return (mode = "off");
  }
  const expected = Boolean(local) && livesInBigStore(local);
  let ok = false;
  for (let i = 0; !ok && i < (expected ? tries : 1); i++) {
    if (i) await new Promise((r) => setTimeout(r, wait));
    ok = await tryOpen(local);
  }
  if (!ok) {
    db = null;
    memory.clear();
    mode = expected ? "blocked" : local ? "local" : "memory";
    if (mode === "local" && !canKeep(local)) mode = "off";
  } else {
    known = memory.get(DATA_KEY) ?? null;
    if (known !== null) setMarker(true);
    else if (hasMarker(local)) startProblem = "missing";
    if (globalThis.BroadcastChannel) {
      channel = new BroadcastChannel("premium-planner");
      channel.onmessage = () => checkOtherTabs();
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", saveBeforeLeaving);
      document.addEventListener(
        "visibilitychange",
        () => document.visibilityState === "hidden" && saveBeforeLeaving(),
      );
    }
  }
  if (typeof window !== "undefined") window.premiumPlannerStore = bigStore; // lets the browser checks read saved data
  return mode;
}

/** Is there data here already, or at least room to keep some? */
function canKeep(local) {
  const probe = "premium-planner:probe";
  try {
    if (local.getItem(DATA_KEY) !== null) return true;
    local.setItem(probe, "1");
    local.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

async function tryOpen(local) {
  if (!globalThis.indexedDB) return false;
  try {
    db = await new Promise((resolve, reject) => {
      const r = globalThis.indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error("blocked"));
    });
    // Requests finish before their transaction does, so their results are ready once it completes.
    const [keys, values] = await tx("readonly", (s) => [
      s.getAllKeys(),
      s.getAll(),
    ]).then((rs) => rs.map((r) => r.result));
    memory.clear();
    const left = leftInLocal(local);
    keys.forEach((k, i) => {
      if (String(k).startsWith(LEFT_KEY)) left.push([k, values[i]]);
      else memory.set(String(k), values[i]);
    });
    if (left.length) await pickUpLeft(left);

    // Move the data and safety copies still in localStorage (localStorage wins: it is newer).
    const moving = local ? Object.keys(local).filter(isBigKey) : [];
    if (moving.length) {
      const items = moving.map((k) => [k, local.getItem(k)]);
      // Step 178: never write over different data without keeping a copy of it.
      const old = memory.get(DATA_KEY);
      if (old && moving.includes(DATA_KEY) && old !== local.getItem(DATA_KEY)) {
        await tx("readwrite", (s) => s.put(old, REPLACED_COPY_KEY));
        memory.set(REPLACED_COPY_KEY, old);
        startProblem = "replaced";
      }
      await tx("readwrite", (s) => items.forEach(([k, v]) => s.put(v, k)));
      const back = await tx("readonly", (s) =>
        items.map(([k]) => s.get(k)),
      ).then((rs) => rs.map((r) => r.result));
      if (back.every((v, i) => v === items[i][1])) {
        items.forEach(([k, v]) => {
          memory.set(k, v);
          local.removeItem(k);
        });
      } else throw new Error("copy did not match");
    }
    mode = "idb";
    // Ask the browser not to clear this store when space runs low, and find out how much room there is.
    try {
      globalThis.navigator?.storage?.persist?.();
      const est = await globalThis.navigator?.storage?.estimate?.();
      if (est?.quota) limit = Math.floor(est.quota / 2); // characters take about 2 bytes
    } catch {
      /* not critical */
    }
    return true;
  } catch {
    return false;
  }
}

/** For unit tests only: start again with an empty store held in memory. */
export function resetBigStoreForTests() {
  memory.clear();
  mode = "memory";
  db = null;
  startProblem = null;
  unsaved = next = null;
}

/**
 * Step 216: has the browser promised to keep this data? Without that it may clear it when space runs low.
 * True, false, or null when it can't be asked.
 */
export async function isKeptForGood() {
  try {
    return (await globalThis.navigator.storage.persisted()) === true;
  } catch {
    return null;
  }
}
