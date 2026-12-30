import { describe, expect, it } from "vitest";
import {
  SCHEMA_VERSION,
  IMPORT_COPY_KEY,
  STORAGE_KEY,
  emptyData,
  formatSize,
  keepImportCopy,
  loadData,
  normalizeData,
  parseBackupText,
  readImportCopy,
  saveData,
  storageUsage,
  tidyStorage,
  toBackupText,
} from "./storage";

/** A tiny stand-in for the browser's storage, with an optional size limit. */
function fakeStorage(limit = Infinity) {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem(k, v) {
      const size =
        [...map].reduce(
          (n, [key, val]) => n + (key === k ? 0 : key.length + val.length),
          0,
        ) +
        k.length +
        v.length;
      if (size > limit) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
    map,
  };
}

describe("Step 121: keeping storage tidy", () => {
  it("keeps only the newest before-upgrade copy and drops the old bills-move copy", () => {
    const s = fakeStorage();
    for (const v of [3, 12, 28, 9])
      s.setItem(`premium-planner:copy-before-upgrade-v${v}`, "{}");
    s.setItem("premium-planner:copy-before-bills-move", "{}");
    s.setItem("premium-planner:phone-size", "90");
    expect(tidyStorage(s)).toBe(4);
    expect([...s.map.keys()].sort()).toEqual([
      "premium-planner:copy-before-upgrade-v28",
      "premium-planner:phone-size",
    ]);
  });

  it("tidies when the app loads", () => {
    const s = fakeStorage();
    s.setItem(STORAGE_KEY, JSON.stringify(emptyData()));
    s.setItem("premium-planner:copy-before-upgrade-v5", "{}");
    s.setItem("premium-planner:copy-before-upgrade-v6", "{}");
    loadData(s);
    expect(s.getItem("premium-planner:copy-before-upgrade-v5")).toBe(null);
    expect(s.getItem("premium-planner:copy-before-upgrade-v6")).toBe("{}");
  });

  it("when storage is full, clears the safety copies and saves anyway", () => {
    const data = emptyData();
    const s = fakeStorage(JSON.stringify(data).length + 40 + 3000);
    s.setItem("premium-planner:copy-before-upgrade-v28", "x".repeat(2900));
    s.setItem(STORAGE_KEY, "{}");
    s.setItem(IMPORT_COPY_KEY, "y".repeat(50));
    expect(
      saveData({ ...data, notes: [{ id: "n", title: "z".repeat(400) }] }, s),
    ).toBe(true);
    expect(s.getItem("premium-planner:copy-before-upgrade-v28")).toBe(null);
    expect(s.getItem(IMPORT_COPY_KEY)).toBe(null);
  });

  it("reports false when even that is not enough room", () => {
    expect(saveData(emptyData(), fakeStorage(10))).toBe(false);
  });

  it("measures what is used, splitting your data from the safety copies", () => {
    const s = fakeStorage();
    s.setItem(STORAGE_KEY, "a".repeat(1000));
    s.setItem("premium-planner:copy-before-upgrade-v28", "b".repeat(500));
    s.setItem("other-site", "c".repeat(9999));
    const u = storageUsage(s);
    expect(u.data).toBe(STORAGE_KEY.length + 1000);
    expect(u.copies).toBe(
      "premium-planner:copy-before-upgrade-v28".length + 500,
    );
    expect(u.used).toBe(u.data + u.copies);
    expect(formatSize(1.84 * 1024 * 1024)).toBe("1.8 MB");
    expect(formatSize(20 * 1024)).toBe("20 KB");
  });

  it("keeps a copy from before an import and reads it back", () => {
    const s = fakeStorage();
    const data = { ...emptyData(), notes: [] };
    expect(
      keepImportCopy("Books", data, s, new Date("2026-12-16T15:40:00Z")),
    ).toBe(true);
    const copy = readImportCopy(s);
    expect(copy.label).toBe("Books");
    expect(copy.at).toBe("2026-12-16T15:40:00.000Z");
    expect(Array.isArray(copy.data.tasks)).toBe(true);
    expect(keepImportCopy("Books", data, fakeStorage(5))).toBe(false);
  });
});

describe("what the removed Learning section saved", () => {
  // Anything at all: the app no longer knows what is in here, and must not care.
  const learning = {
    subjects: [{ id: "s1", name: "Anatomy", extra: { deep: [1, 2, 3] } }],
    sessions: [{ id: "x", subjectId: "s1", date: "2026-06-01", minutes: 90 }],
    cards: [{ id: "c", front: "Q", back: "A", history: [{ date: "2026-06-02", grade: "good" }] }],
    images: { i1: "data:image/png;base64,AAAA" },
    timer: null,
    somethingNew: "kept too",
  };

  it("is kept exactly as it is when data is loaded, saved and loaded again", () => {
    const text = JSON.stringify(learning);
    const first = normalizeData({ version: 35, tasks: [], learning: JSON.parse(text) });
    expect(JSON.stringify(first.learning)).toBe(text);
    expect(Object.keys(first).indexOf("learning")).toBeGreaterThan(-1);
    const s = fakeStorage();
    expect(saveData(first, s)).toBe(true);
    const { data, problem } = loadData(s);
    expect(problem).toBe(null);
    expect(JSON.stringify(data.learning)).toBe(text);
    // Loaded and saved once more, its stored text is the same to the letter.
    saveData(data, s);
    expect(s.getItem(STORAGE_KEY)).toContain(`"learning":${text},`);
    expect(JSON.stringify(loadData(s).data.learning)).toBe(text);
  });

  it("goes into a backup file and comes back out of one", () => {
    const data = normalizeData({ version: 35, tasks: [], learning });
    const back = parseBackupText(toBackupText(data, new Date("2026-12-16T10:00:00Z")));
    expect(JSON.stringify(back.learning)).toBe(JSON.stringify(learning));
  });

  it("is not made for a new plan, and something that is not an object is dropped", () => {
    expect("learning" in emptyData()).toBe(false);
    expect("learning" in normalizeData({ version: 35, tasks: [] })).toBe(false);
    expect("learning" in normalizeData({ version: 35, tasks: [], learning: "nope" })).toBe(false);
    expect("learning" in normalizeData({ version: 35, tasks: [], learning: null })).toBe(false);
    expect(normalizeData(emptyData()).version).toBe(SCHEMA_VERSION);
  });
});

describe('old Study data (Step 123)', () => {
  it('is dropped when data is cleaned (the page it belonged to was replaced long ago)', () => {
    const d = normalizeData({ version: 29, tasks: [], study: { subjects: [{ id: 's', name: 'Old' }], decks: [], cards: [] } })
    expect(d.study).toBeUndefined()
    expect(d.version).toBeGreaterThanOrEqual(30)
  })
})

it('opens what version 0.256 or 0.257 saved, without the fields of the page removed in Step 278', () => {
  const t = { id: 't1', date: '2027-01-02', description: 'Test Diner', amount: -20, category: 'Eating out', account: 'Test Card', type: 'expense' }
  const plain = normalizeData({ version: 57, tasks: [], budget: { transactions: [t] } })
  expect(normalizeData({ version: 57, tasks: [], budget: { transactions: [{ ...t, bankId: 'B/1', pending: true }], bankFeed: { on: false } } })).toEqual(plain)
  expect(plain.budget.transactions).toHaveLength(1)
})
