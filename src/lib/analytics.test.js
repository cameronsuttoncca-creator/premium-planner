import { describe, expect, it } from "vitest";
import { startingLearning } from "./learning";
import {
  monthsBack,
  timeByMonth,
  memoryAndScores,
  monthFigures,
  topSubjects,
  attention,
} from "./analytics";

const NOW = new Date(2026, 11, 15, 12); // Dec 15, 2026

// Made-up study history across two subjects.
function sample() {
  const l = startingLearning();
  const [a, b] = l.subjects;
  a.status = "le";
  b.status = "le";
  const hist = (dates, grades) =>
    dates.map((date, i) => ({ date, grade: grades[i] ?? "good", interval: 1 }));
  // 12 cards in subject a: first seen Oct 1, reviewed in Nov (all good) and in Dec (half again).
  const cards = Array.from({ length: 12 }, (_, i) => ({
    id: `c${i}`,
    subjectId: a.id,
    topicId: "t1",
    state: "review",
    suspended: false,
    due: i < 3 ? "2026-12-01" : "2027-01-10",
    history: hist(
      ["2026-10-01", "2026-11-10", "2026-12-10"],
      ["good", "good", i % 2 ? "again" : "good"],
    ),
  }));
  return {
    ...l,
    topics: [
      {
        id: "t1",
        subjectId: a.id,
        parentId: null,
        num: 1,
        name: "Bones",
        objectives: [],
      },
    ],
    questions: [
      { id: "q1", topicId: "t1" },
      { id: "q2", topicId: "t1" },
    ],
    results: [
      {
        id: "r1",
        name: "Bone test",
        date: "2026-12-05",
        items: [
          { questionId: "q1", correct: false },
          { questionId: "q2", correct: true },
          { questionId: "q1", correct: false },
        ],
      },
    ],
    cards,
    sessions: [
      { id: "s1", subjectId: a.id, date: "2026-12-02", minutes: 60 },
      { id: "s2", subjectId: a.id, date: "2026-11-10", minutes: 90 },
      { id: "s3", subjectId: b.id, date: "2026-10-01", minutes: 30 },
    ],
  };
}

describe("Study analytics (Step 118)", () => {
  it("lists the last months, oldest first", () => {
    expect(monthsBack(NOW, 3)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(monthsBack(new Date(2027, 0, 5), 2)).toEqual(["2026-12", "2027-01"]);
  });

  it("adds up minutes by subject and month, biggest subject first", () => {
    const l = sample();
    const t = timeByMonth(l, NOW, 3);
    expect(t.series[0].id).toBe(l.subjects[0].id);
    expect(t.series[0].values).toEqual([0, 90, 60]);
    expect(t.series[1].values).toEqual([30, 0, 0]);
    expect(t.totals).toEqual([30, 90, 60]);
    // With room for only one subject, the rest becomes "Other".
    expect(timeByMonth(l, NOW, 3, 1).series[1].name).toBe("1 other");
    expect(topSubjects(l, NOW, 3).map((s) => s.total)).toEqual([150, 30]);
  });

  it("works out monthly memory from reviews (not first sightings) and lists exam scores", () => {
    const m = memoryAndScores(sample(), NOW, 3);
    expect(m.memory).toEqual([null, 100, 50]);
    expect(m.reviews).toEqual([0, 12, 12]);
    expect(m.exams).toHaveLength(1);
    expect(m.exams[0]).toMatchObject({ score: 33, month: 2, day: 5 });
  });

  it("gives this month's figures", () => {
    const f = monthFigures(sample(), NOW);
    expect(f).toMatchObject({
      minutes: 60,
      change: -30,
      days: 1,
      exams: 1,
      examAvg: 33,
      best: 33,
      learned: 12,
    });
    expect(f.memory).toBe(50); // only the Dec 10 reviews fall in the last 30 days
  });

  it("flags weak topics, overdue cards, idle subjects and a memory drop, most urgent first", () => {
    const l = sample();
    const items = attention(l, NOW);
    const kinds = items.map((x) => x.kind);
    expect(kinds).toContain("weak");
    expect(kinds).toContain("overdue");
    expect(kinds).toContain("idle"); // the second subject, last studied Oct 1
    expect(kinds).toContain("memory"); // 100% before, 50% now
    expect(items[0].level).toBe("high");
    const weak = items.find((x) => x.kind === "weak");
    expect(weak.target).toMatchObject({
      kind: "practice",
      questionIds: ["q1", "q2"],
    });
    const overdue = items.find((x) => x.kind === "overdue");
    expect(overdue.title).toMatch(/^3 cards overdue/);
    expect(overdue.level).toBe("high"); // oldest 14 days ago
    expect(items.find((x) => x.kind === "idle").why).toBe("Last studied Oct 1");
  });

  it("says nothing needs attention for a fresh library", () => {
    expect(attention(startingLearning(), NOW)).toEqual([]);
    expect(timeByMonth(startingLearning(), NOW).series).toEqual([]);
  });
});
