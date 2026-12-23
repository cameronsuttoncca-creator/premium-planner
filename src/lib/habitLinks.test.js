// Automatic checks for habits that tick themselves (Step 126). Run with: npm test

import { describe, expect, it } from "vitest";
import { linkedAmounts, withLinkedLogs } from "./habitLinks";
import { noteReadingDay, normalizeBooks } from "./books";
import { createHabit, migrateStudyHabits, normalizeHabit } from "./habits";
import { normalizeData } from "./storage";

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
    expect(createHabit({ name: "Run", link: "workout" }).link).toBe("workout");
    expect(createHabit({ name: "Study", link: "study" }).link).toBe(null);
    expect(normalizeHabit({ id: "h", name: "X", link: "nope" }).link).toBe(
      null,
    );
  });

  it("the removed study link no longer counts anything", () => {
    expect(linkedAmounts("study", "minutes", data)).toEqual({});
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

describe("habits that followed the removed Learning section", () => {
  const habit = (unit, log = {}) => ({
    id: `h-${unit || "days"}`,
    name: `Study ${unit}`,
    target: 1,
    unit,
    period: "day",
    link: "study",
    createdAt: "2026-11-01T00:00:00.000Z",
    log,
  });

  it("writes what the link counted into the habit's own log, on top of hand ticks, and takes the link off", () => {
    const [mins, hours, days] = migrateStudyHabits(
      [
        habit("minutes", { "2026-12-01": 5, "2026-12-09": 15 }),
        habit("hours"),
        habit("", { "2026-12-05": 1 }),
      ],
      data.learning,
    );
    expect(mins).toMatchObject({
      link: null,
      log: {
        "2026-12-01": 50,
        "2026-12-03": 30,
        "2026-12-04": 10,
        "2026-12-09": 15,
      },
    });
    expect(hours.log).toEqual({
      "2026-12-01": 0.75,
      "2026-12-03": 0.5,
      "2026-12-04": 0.17,
    });
    expect(days.log).toEqual({
      "2026-12-01": 1,
      "2026-12-03": 1,
      "2026-12-04": 1,
      "2026-12-05": 2,
    });
  });

  it("gives the same log the link used to show", () => {
    // What the app showed before: hand ticks plus what the link counted (45 + 30 + 10 minutes).
    const h = habit("minutes", { "2026-12-01": 5 });
    const [moved] = migrateStudyHabits([h], data.learning);
    expect(moved.log).toEqual({
      "2026-12-01": 50,
      "2026-12-03": 30,
      "2026-12-04": 10,
    });
    expect(h.log).toEqual({ "2026-12-01": 5 }); // what was passed in is not changed
  });

  it("happens once on load: loading again adds nothing, and the study records stay", () => {
    const raw = {
      version: 35,
      tasks: [],
      projects: [],
      habits: [
        habit("minutes", { "2026-12-01": 5 }),
        { id: "run", name: "Run", link: "workout", log: { "2026-12-02": 1 } },
      ],
      learning: data.learning,
    };
    const once = normalizeData(raw);
    expect(once.habits[0]).toMatchObject({
      link: null,
      log: { "2026-12-01": 50, "2026-12-03": 30, "2026-12-04": 10 },
    });
    expect(once.habits[1]).toMatchObject({
      link: "workout",
      log: { "2026-12-02": 1 },
    });
    const twice = normalizeData(JSON.parse(JSON.stringify(once)));
    expect(twice.habits).toEqual(once.habits);
    expect(twice.learning).toEqual(data.learning);
  });

  it("leaves other habits alone, and copes with no study records or damaged ones", () => {
    const plain = [{ id: "a", name: "Water", log: { "2026-12-01": 1 } }];
    expect(migrateStudyHabits(plain, data.learning)).toBe(plain);
    expect(migrateStudyHabits(undefined, null)).toBe(undefined);
    expect(
      migrateStudyHabits([habit("minutes", { "2026-12-01": 5 })], undefined)[0],
    ).toMatchObject({ link: null, log: { "2026-12-01": 5 } });
    const odd = {
      sessions: [null, { date: "nope", minutes: 10 }, { date: "2026-12-02", minutes: "x" }, { date: "2026-12-03", minutes: 20 }],
      results: "nope",
    };
    expect(migrateStudyHabits([habit("minutes")], odd)[0].log).toEqual({
      "2026-12-03": 20,
    });
  });
});
