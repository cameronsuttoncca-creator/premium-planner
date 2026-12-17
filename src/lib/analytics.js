// The Learning & Education Center, Stage 5b (Step 118): study analytics, worked out (never stored) from
// study sessions, flashcard reviews, exam results, subjects and courses.
//   - time by subject per month (the top five subjects, the rest as "Other")
//   - flashcard memory per month (share of reviews, not first sightings, that weren't "Again") and exam scores
//   - this month's figures and the top subjects
//   - "needs attention": weak exam topics, overdue cards, subjects you're learning but haven't touched,
//     courses slipping, decks whose memory has dropped and topics under your score goal — each with what to do about it.
//   Book and outside scores you log (Step 146) join the exam scores, marked with their kind.
import { todayKey, addDays, daysBetween } from "./dates";
import { subjectOf, categoryOf, topicCode } from "./learning";
import { retention } from "./flashcards";
import { weakestTopics, resultScore, PASS_MARK } from "./exams";
import { courseSummary } from "./courses";
import { goalTable, scorePct, bookKind } from "./scores";

export const RANGES = [3, 6, 12];
export const IDLE_DAYS = 21; // a subject you're learning, untouched this long, needs attention
export const MEMORY_DROP = 10; // points down on last month's memory
export const MIN_REVIEWS = 10; // reviews needed in each 30-day window before memory counts

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const monthKey = (date) => date.slice(0, 7);
export const monthLabel = (key) => MONTH_NAMES[Number(key.slice(5, 7)) - 1];
const short = (key) => `${monthLabel(key)} ${Number(key.slice(8, 10))}`;

/** The last `n` month keys ("2026-07" …), oldest first, ending with this month. */
export function monthsBack(now = new Date(), n = 6) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/** Minutes per subject per month: { months, series: [{ id, name, color, values, total }], totals }. */
export function timeByMonth(l, now = new Date(), n = 6, top = 5) {
  const months = monthsBack(now, n);
  const idx = new Map(months.map((m, i) => [m, i]));
  const by = new Map();
  for (const s of l.sessions ?? []) {
    const i = idx.get(monthKey(s.date));
    if (i === undefined) continue;
    const v = by.get(s.subjectId) ?? Array(n).fill(0);
    v[i] += s.minutes;
    by.set(s.subjectId, v);
  }
  const all = [...by.entries()].map(([id, values]) => {
    const sub = subjectOf(l, id);
    return {
      id,
      name: sub?.name ?? "Removed subject",
      color: categoryOf(l, sub?.categoryId)?.color ?? "#8a857b",
      values,
      total: values.reduce((a, b) => a + b, 0),
    };
  });
  all.sort((a, b) => b.total - a.total);
  const series = all.slice(0, top);
  const rest = all.slice(top);
  if (rest.length) {
    const values = months.map((_, i) =>
      rest.reduce((a, s) => a + s.values[i], 0),
    );
    series.push({
      id: "other",
      name: `${rest.length} other${rest.length === 1 ? "" : "s"}`,
      color: "#a39d90",
      values,
      total: values.reduce((a, b) => a + b, 0),
    });
  }
  // Subjects in the same category share a colour; lighten repeats so they stay apart.
  const seen = new Map();
  for (const s of series) {
    const k = seen.get(s.color) ?? 0;
    seen.set(s.color, k + 1);
    if (k) s.shade = Math.min(0.6, k * 0.3);
  }
  return {
    months,
    series,
    totals: months.map((_, i) => series.reduce((a, s) => a + s.values[i], 0)),
  };
}

/** Flashcard memory per month (null when no reviews) and exam scores in range. */
export function memoryAndScores(l, now = new Date(), n = 6) {
  const months = monthsBack(now, n);
  const idx = new Map(months.map((m, i) => [m, i]));
  const counts = months.map(() => ({ n: 0, ok: 0 }));
  for (const c of l.cards ?? []) {
    c.history.forEach((h, i) => {
      if (i === 0) return; // a first sighting isn't a memory test
      const k = idx.get(monthKey(h.date));
      if (k === undefined) return;
      counts[k].n += 1;
      if (h.grade !== "again") counts[k].ok += 1;
    });
  }
  const memory = counts.map((x) =>
    x.n ? Math.round((x.ok / x.n) * 100) : null,
  );
  const exams = (l.results ?? [])
    .filter((r) => idx.has(monthKey(r.date)) && r.items.length)
    .map((r) => ({
      id: r.id,
      name: r.name,
      date: r.date,
      score: resultScore(r),
      month: idx.get(monthKey(r.date)),
      day: Number(r.date.slice(8, 10)),
      kind: "app",
    }))
    .concat(
      // Book and outside scores you logged (Step 146) count too, marked so the chart can tell them apart.
      (l.scores ?? [])
        .filter((s) => idx.has(monthKey(s.date)))
        .map((s) => ({
          id: s.id,
          name: s.name,
          date: s.date,
          score: scorePct(s),
          month: idx.get(monthKey(s.date)),
          day: Number(s.date.slice(8, 10)),
          kind: bookKind(s),
        })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  return { months, memory, reviews: counts.map((x) => x.n), exams };
}

/** This month's figures. */
export function monthFigures(l, now = new Date()) {
  const today = todayKey(now);
  const m = monthKey(today);
  const prev = monthsBack(now, 2)[0];
  const sess = l.sessions ?? [];
  const minutes = sess
    .filter((s) => monthKey(s.date) === m)
    .reduce((a, s) => a + s.minutes, 0);
  const lastMonth = sess
    .filter((s) => monthKey(s.date) === prev)
    .reduce((a, s) => a + s.minutes, 0);
  const days = new Set(
    sess.filter((s) => monthKey(s.date) === m).map((s) => s.date),
  ).size;
  const from = addDays(today, -29);
  let reviews = 0;
  for (const c of l.cards ?? [])
    reviews += c.history.filter((h) => h.date >= from).length;
  const results = (l.results ?? []).filter(
    (r) => monthKey(r.date) === m && r.items.length,
  );
  const scores = results.map(resultScore);
  return {
    minutes,
    change: minutes - lastMonth,
    days,
    memory: retention(l.cards ?? [], now),
    reviews,
    learned: (l.cards ?? []).filter((c) => c.state === "review").length,
    exams: results.length,
    examAvg: scores.length
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : null,
    best: scores.length ? Math.max(...scores) : null,
  };
}

/** Subjects by minutes over the range, most first. */
export function topSubjects(l, now = new Date(), n = 6, limit = 5) {
  return timeByMonth(l, now, n, 99)
    .series.filter((s) => s.total > 0)
    .slice(0, limit);
}

/** Memory in a 30-day window ending `end` (inclusive) for some cards. */
function windowMemory(cards, end) {
  const from = addDays(end, -29);
  let n = 0;
  let ok = 0;
  for (const c of cards) {
    c.history.forEach((h, i) => {
      if (i === 0 || h.date < from || h.date > end) return;
      n += 1;
      if (h.grade !== "again") ok += 1;
    });
  }
  return n >= MIN_REVIEWS ? Math.round((ok / n) * 100) : null;
}

/**
 * What needs attention, most urgent first: [{ id, level: 'high' | 'watch', kind, title, why, action, target }].
 * `target` says what the action opens: { kind: 'practice', questionIds } | { kind: 'review', deck } |
 * { kind: 'subject', id } | { kind: 'course', id }.
 */
export function attention(l, now = new Date()) {
  const today = todayKey(now);
  const out = [];

  // Weak exam topics: under the pass mark after at least two answers.
  for (const w of weakestTopics(l, 10)
    .filter((x) => x.pct < PASS_MARK)
    .slice(0, 3)) {
    const ids = new Set([
      w.topic.id,
      ...l.topics.filter((t) => t.parentId === w.topic.id).map((t) => t.id),
    ]);
    const questionIds = (l.questions ?? [])
      .filter((q) => ids.has(q.topicId))
      .map((q) => q.id);
    out.push({
      id: `weak:${w.topic.id}`,
      level: "high",
      kind: "weak",
      title: `${subjectOf(l, w.topic.subjectId)?.name ?? ""} · ${w.topic.name}`,
      why: `Exam score ${w.pct}% on this topic (${w.asked} answer${w.asked === 1 ? "" : "s"}) — under the ${PASS_MARK}% pass mark`,
      action: "Practise",
      target: {
        kind: "practice",
        questionIds,
        name: `${topicCode(l, w.topic)} ${w.topic.name} practice`,
      },
    });
  }

  // Topics below the score goal you set (Step 146).
  for (const g of goalTable(l))
    for (const r of g.rows) {
      if (r.status !== "below") continue;
      out.push({
        id: `goal:${r.topic.id}`,
        level: "watch",
        kind: "goal",
        title: `${r.name} · ${r.toGo} points under your goal`,
        why: `Latest score ${r.latest}% (${r.lastKind === "app" ? "app exam" : r.lastKind === "outside" ? "outside test" : "book"}), goal ${r.goal}%`,
        action: "See scores",
        target: { kind: "scores" },
      });
    }

  // Overdue cards, by subject (due before today).
  const overdue = new Map();
  for (const c of l.cards ?? []) {
    if (c.suspended || c.state === "new" || !c.due || c.due >= today) continue;
    const o = overdue.get(c.subjectId) ?? { n: 0, oldest: c.due };
    o.n += 1;
    if (c.due < o.oldest) o.oldest = c.due;
    overdue.set(c.subjectId, o);
  }
  for (const [subjectId, o] of [...overdue.entries()].sort(
    (a, b) => b[1].n - a[1].n,
  )) {
    out.push({
      id: `overdue:${subjectId}`,
      level: o.n >= 20 || daysBetween(o.oldest, today) >= 7 ? "high" : "watch",
      kind: "overdue",
      title: `${o.n} card${o.n === 1 ? "" : "s"} overdue in ${subjectOf(l, subjectId)?.name ?? "a removed subject"}`,
      why: `Oldest due ${daysBetween(o.oldest, today)} day${daysBetween(o.oldest, today) === 1 ? "" : "s"} ago · about ${Math.max(1, Math.round((o.n * 15) / 60))} min to clear`,
      action: "Review",
      target: { kind: "review", deck: { subjectId } },
    });
  }

  // Courses behind their target date, or on pace to miss it.
  for (const c of l.courses ?? []) {
    const s = courseSummary(l, c, now);
    if (!s.current) continue;
    const late =
      s.status === "behind"
        ? s.behind
        : s.estimate?.early != null && s.estimate.early < 0
          ? -s.estimate.early
          : 0;
    if (!late) continue;
    const left = s.current.items.length - s.current.doneCount;
    out.push({
      id: `course:${c.id}`,
      level: s.status === "behind" ? "high" : "watch",
      kind: "course",
      title: `${c.name} · module ${s.current.n} ${s.status === "behind" ? `${late} day${late === 1 ? "" : "s"} behind` : `due ${short(s.current.m.target)}`}`,
      why:
        s.status === "behind"
          ? `Target was ${short(s.current.m.target)} · ${left} item${left === 1 ? "" : "s"} left`
          : `At your pace you'd finish ${short(s.estimate.moduleBy)}, ${late} day${late === 1 ? "" : "s"} late · ${left} item${left === 1 ? "" : "s"} left`,
      action: "Open course",
      target: { kind: "course", id: c.id },
    });
  }

  // Subjects you're learning or reviewing that you haven't studied for a while.
  const last = new Map();
  for (const s of l.sessions ?? [])
    if (!last.has(s.subjectId) || s.date > last.get(s.subjectId))
      last.set(s.subjectId, s.date);
  for (const sub of l.subjects) {
    if (sub.status !== "le" && sub.status !== "re") continue;
    const since = last.get(sub.id) ?? sub.startDate;
    if (!since) continue;
    const days = daysBetween(since, today);
    if (days < IDLE_DAYS) continue;
    const open = l.topics
      .filter((t) => t.subjectId === sub.id)
      .reduce((a, t) => a + t.objectives.filter((o) => !o.done).length, 0);
    out.push({
      id: `idle:${sub.id}`,
      level: "watch",
      kind: "idle",
      title: `${sub.name} · not studied for ${days} days`,
      why: `${last.has(sub.id) ? `Last studied ${short(since)}` : `Started ${short(since)}, no study logged`}${open ? ` · ${open} open objective${open === 1 ? "" : "s"}` : ""}`,
      action: "Open",
      target: { kind: "subject", id: sub.id },
    });
  }

  // Decks whose memory dropped: last 30 days vs the 30 before, both with enough reviews.
  for (const sub of l.subjects) {
    const cards = (l.cards ?? []).filter((c) => c.subjectId === sub.id);
    if (!cards.length) continue;
    const nowM = windowMemory(cards, today);
    const before = windowMemory(cards, addDays(today, -30));
    if (nowM == null || before == null || before - nowM < MEMORY_DROP) continue;
    out.push({
      id: `memory:${sub.id}`,
      level: "watch",
      kind: "memory",
      title: `${sub.name} deck · memory down to ${nowM}%`,
      why: `From ${before}% the 30 days before`,
      action: "Review",
      target: { kind: "review", deck: { subjectId: sub.id } },
    });
  }

  return out.sort((a, b) =>
    a.level === b.level ? 0 : a.level === "high" ? -1 : 1,
  );
}
