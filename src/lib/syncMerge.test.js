// Automatic checks for merging two devices' changes (Step 125). Run with: npm test

import { describe, expect, it } from "vitest";
import { mergeData } from "./syncMerge";

const task = (id, title, extra = {}) => ({ id, title, done: false, ...extra });

describe("mergeData", () => {
  const base = {
    settings: { name: "Sam", look: "navy" },
    tasks: [
      task("a", "Call bank"),
      task("b", "Buy milk"),
      task("c", "Pay rent"),
    ],
  };

  it("keeps changes made on only one side", () => {
    const local = { ...base, settings: { ...base.settings, name: "Sammy" } };
    const remote = { ...base, settings: { ...base.settings, look: "cream" } };
    expect(mergeData(base, local, remote).data.settings).toEqual({
      name: "Sammy",
      look: "cream",
    });
  });

  it("merges lists item by item: adds from both, deletions stay deleted", () => {
    const local = {
      ...base,
      tasks: [
        ...base.tasks.filter((t) => t.id !== "b"),
        task("d", "Phone added"),
      ],
    };
    const remote = {
      ...base,
      tasks: [
        ...base.tasks.map((t) => (t.id === "c" ? { ...t, done: true } : t)),
        task("e", "Laptop added"),
      ],
    };
    const { data, deleted } = mergeData(base, local, remote);
    expect(data.tasks.map((t) => t.id)).toEqual(["a", "c", "e", "d"]);
    expect(data.tasks.find((t) => t.id === "c").done).toBe(true);
    expect(deleted).toBe(1);
  });

  it("merges different fields of the same item", () => {
    const local = {
      ...base,
      tasks: base.tasks.map((t) =>
        t.id === "a" ? { ...t, title: "Call the bank" } : t,
      ),
    };
    const remote = {
      ...base,
      tasks: base.tasks.map((t) => (t.id === "a" ? { ...t, done: true } : t)),
    };
    const a = mergeData(base, local, remote).data.tasks.find(
      (t) => t.id === "a",
    );
    expect(a).toEqual(task("a", "Call the bank", { done: true }));
  });

  it("when the same value changed on both, the newer edit wins", () => {
    const b = {
      tasks: [task("a", "Old", { updatedAt: "2026-12-01T10:00:00Z" })],
    };
    const local = {
      tasks: [task("a", "Phone title", { updatedAt: "2026-12-02T09:00:00Z" })],
    };
    const remote = {
      tasks: [task("a", "Laptop title", { updatedAt: "2026-12-02T11:00:00Z" })],
    };
    const r = mergeData(b, local, remote);
    expect(r.data.tasks[0].title).toBe("Laptop title");
    expect(r.data.tasks[0].updatedAt).toBe("2026-12-02T11:00:00Z");
    expect(r.clashes).toBe(1);
    // With no times to go by, this device's edit is kept.
    const r2 = mergeData({ x: 1 }, { x: 2 }, { x: 3 });
    expect(r2.data.x).toBe(2);
  });

  it("merges simple lists like done days", () => {
    const b = { habits: [{ id: "h", days: ["2026-12-01", "2026-12-02"] }] };
    const local = {
      habits: [{ id: "h", days: ["2026-12-01", "2026-12-02", "2026-12-03"] }],
    };
    const remote = {
      habits: [{ id: "h", days: ["2026-12-02", "2026-12-04"] }],
    };
    expect(mergeData(b, local, remote).data.habits[0].days).toEqual([
      "2026-12-02",
      "2026-12-04",
      "2026-12-03",
    ]);
  });

  it("an item deleted on one side and edited on the other stays deleted", () => {
    const local = { ...base, tasks: base.tasks.filter((t) => t.id !== "a") };
    const remote = {
      ...base,
      tasks: base.tasks.map((t) => (t.id === "a" ? { ...t, done: true } : t)),
    };
    expect(
      mergeData(base, local, remote).data.tasks.some((t) => t.id === "a"),
    ).toBe(false);
  });

  it("keeps a home set on one device and a place moved on the other (Step 289)", () => {
    const start = { travel: { atlas: { home: null, pins: {} } } };
    const local = { travel: { atlas: { home: { name: "Dayton", at: [-84.19, 39.76] }, pins: { a: { at: [1, 2] } } } } };
    const remote = { travel: { atlas: { home: null, pins: { a: { at: [3, 4] }, b: { at: [5, 6] } } } } };
    const { atlas } = mergeData(start, local, remote).data.travel;
    expect(atlas.home).toEqual({ name: "Dayton", at: [-84.19, 39.76] });
    expect(atlas.pins.b).toEqual({ at: [5, 6] });
    // Moved on both: one whole position, never half of each.
    expect([[1, 2], [3, 4]]).toContainEqual(atlas.pins.a.at);
  });
});
