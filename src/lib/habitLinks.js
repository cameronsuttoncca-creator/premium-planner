// Habits that tick themselves (Step 126, audit B5).
//
// A habit can follow something you already log elsewhere in the app. On a day that thing happens,
// the habit counts it by itself, so you don't log the same thing twice. What you tick by hand is
// kept separately and added on top.
//
//   workout  a run, push-ups, sit-ups, a plank or "Workout done" in the health log
//   reading  a day you update a book's progress or finish one (Books)
//   health   anything logged in Health that day
//
// The amount follows the habit's unit: "miles" counts miles run, anything else counts 1 per day.

import { todayKey } from "./dates";

export const HABIT_LINKS = [
  { id: "workout", label: "Workout or run (Health)", short: "workouts" },
  { id: "reading", label: "Reading (Books)", short: "Books" },
  { id: "health", label: "Any health log (Health)", short: "Health" },
];

export const linkLabel = (id) =>
  HABIT_LINKS.find((l) => l.id === id)?.short ?? null;

function unitKind(unit) {
  const u = String(unit ?? "")
    .trim()
    .toLowerCase();
  if (/^(mi|mile|miles)$/.test(u)) return "miles";
  return "days";
}

const round = (n) => Math.round(n * 100) / 100;
const add = (out, day, n) => {
  if (day && n > 0) out[day] = round((out[day] ?? 0) + n);
};
const once = (out, day) => {
  if (day) out[day] = 1;
};

/** { 'YYYY-MM-DD': amount } for what a link logged, in the habit's unit. */
export function linkedAmounts(link, unit, data) {
  const kind = unitKind(unit);
  const out = {};
  if (link === "workout") {
    for (const e of data.health?.entries ?? []) {
      const worked =
        e.runMiles || e.pushups || e.situps || e.plankSeconds || e.workoutDone;
      if (!worked) continue;
      if (kind === "miles") add(out, e.date, e.runMiles ?? 0);
      else once(out, e.date);
    }
  } else if (link === "reading") {
    for (const day of data.books?.days ?? []) once(out, day);
  } else if (link === "health") {
    for (const e of data.health?.entries ?? []) once(out, e.date);
  }
  return out;
}

/**
 * The habits as shown: for a linked habit, `log` is what you ticked by hand plus what the link
 * logged. `manualLog` and `autoLog` keep the two parts apart. Saved data is never changed.
 */
export function withLinkedLogs(habits, data, today = todayKey()) {
  return habits.map((h) => {
    if (!h.link) return h;
    const autoLog = linkedAmounts(h.link, h.unit, data);
    const log = { ...h.log };
    // Step 206: something dated ahead doesn't count until its day comes.
    for (const day of Object.keys(autoLog)) if (day > today) delete autoLog[day];
    for (const [day, n] of Object.entries(autoLog))
      log[day] = round((log[day] ?? 0) + n);
    return { ...h, log, manualLog: h.log, autoLog };
  });
}
