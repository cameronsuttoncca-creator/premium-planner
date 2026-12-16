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
//     localStorage, as before.

const DB_NAME = "premium-planner";
const STORE = "kv";

/** Keys that live in the big store: the data itself and its safety copies. Everything else stays in localStorage. */
export function isBigKey(key) {
  return (
    key === "premium-planner:data" ||
    key === "premium-planner:unreadable-copy" ||
    key === "premium-planner:sync-base" ||
    key.startsWith("premium-planner:copy-before-")
  );
}

const memory = new Map();
const listeners = new Set();
let db = null;
let mode = "memory"; // 'idb' | 'local' | 'memory' (tests and node)
let queue = Promise.resolve();
let limit = 5 * 1024 * 1024;

function notify(ok, key) {
  for (const fn of listeners) fn(ok, key);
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
    .catch(() => notify(false, key));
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
    persist(key, String(value));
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

/**
 * Open IndexedDB, read everything into memory and move anything left in localStorage across.
 * Never throws: if anything goes wrong the app falls back to localStorage.
 */
export async function openBigStore() {
  const local = globalThis.localStorage;
  if (!globalThis.indexedDB) {
    mode = local ? "local" : "memory";
    return mode;
  }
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
    keys.forEach((k, i) => memory.set(String(k), values[i]));

    // Move the data and safety copies still in localStorage (localStorage wins: it is newer).
    const moving = local ? Object.keys(local).filter(isBigKey) : [];
    if (moving.length) {
      const items = moving.map((k) => [k, local.getItem(k)]);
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
  } catch {
    db = null;
    memory.clear();
    mode = local ? "local" : "memory";
  }
  if (typeof window !== "undefined") window.premiumPlannerStore = bigStore; // lets the browser checks read saved data
  return mode;
}

/** For unit tests only: start again with an empty store held in memory. */
export function resetBigStoreForTests() {
  memory.clear();
  mode = "memory";
  db = null;
}
