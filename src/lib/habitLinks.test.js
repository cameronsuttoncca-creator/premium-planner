// Automatic checks for habits that tick themselves (Step 126). Run with: npm test

import { describe, expect, it } from "vitest";
import { linkedAmounts, withLinkedLogs } from "./habitLinks";
import { noteReadingDay, normalizeBooks } from "./books";
import { createHabit, normalizeHabit } from "./habits";

const data = {
  learning: {
    sessions: [
      { date: "2026-12-01", minutes: 20 },
      { date: "2026-12-01", minutes: 25 },
      { date: "2026-12-03", minutes: 30 },
    ],
    results: [{ date: "2026-12-04", seconds: 600 }],
    cards: [{ history: [{ date: "2026-12-05" }] }],
  },
  health: {
    entries: [
      { date: "2026-12-01", runMiles: 3.1 },
      { date: "2026-12-02", energy: 7 },
      { date: "2026-12-03", workoutDone: true },
    ],
  },
  books: { days: ["2026-12-06"] },
};

describe("habits that tick themselves", () => {
  it("a habit keeps its link, and drops one it does not know", () => {
    expect(createHabit({ name: "Study", link: "study" }).link).toBe("study");
    expect(normalizeHabit({ id: "h", name: "X", link: "nope" }).link).toBe(
      null,
    );
  });

  it("study counts minutes, hours or days depending on the unit", () => {
    expect(linkedAmounts("study", "minutes", data)).toEqual({
      "2026-12-01": 45,
      "2026-12-03": 30,
      "2026-12-04": 10,
    });
    expect(linkedAmounts("study", "hours", data)["2026-12-03"]).toBe(0.5);
    expect(linkedAmounts("study", "", data)).toEqual({
      "2026-12-01": 1,
      "2026-12-03": 1,
      "2026-12-04": 1,
      "2026-12-05": 1,
    });
  });

  it("workouts, any health log and reading", () => {
    expect(linkedAmounts("workout", "miles", data)).toEqual({
      "2026-12-01": 3.1,
    });
    expect(linkedAmounts("workout", "", data)).toEqual({
      "2026-12-01": 1,
      "2026-12-03": 1,
    });
    expect(Object.keys(linkedAmounts("health", "", data))).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(linkedAmounts("reading", "", data)).toEqual({ "2026-12-06": 1 });
  });

  it("what you tick by hand is added on top, and saved data is not changed", () => {
    const h = {
      ...createHabit({ name: "Run", link: "workout" }),
      log: { "2026-12-01": 1, "2026-12-09": 1 },
    };
    const [shown] = withLinkedLogs([h], data);
    expect(shown.log).toEqual({
      "2026-12-01": 2,
      "2026-12-03": 1,
      "2026-12-09": 1,
    });
    expect(shown.manualLog).toBe(h.log);
    expect(h.log).toEqual({ "2026-12-01": 1, "2026-12-09": 1 });
    const plain = createHabit({ name: "Water" });
    expect(withLinkedLogs([plain], data)[0]).toBe(plain);
  });

  it("books remember the days you read", () => {
    const b = normalizeBooks({
      items: [],
      days: ["2026-12-01", "bad", "2026-12-01"],
    });
    expect(b.days).toEqual(["2026-12-01"]);
    const before = { status: "reading", progress: 10 };
    expect(
      noteReadingDay(
        b,
        before,
        { status: "reading", progress: 25 },
        "2026-12-02",
      ).days,
    ).toEqual(["2026-12-01", "2026-12-02"]);
    expect(
      noteReadingDay(
        b,
        before,
        { status: "reading", progress: 10 },
        "2026-12-02",
      ),
    ).toBe(b);
    expect(
      noteReadingDay(
        b,
        before,
        { status: "finished", progress: 100 },
        "2026-12-03",
      ).days,
    ).toContain("2026-12-03");
  });
});
