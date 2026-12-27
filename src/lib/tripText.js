// Small words and sums about trips that the Travel page, the trip cards and the book's trip pages share (Step 246; they
// were at the top of Travel.jsx).

import { fromDateKey } from "./dates";
import { formatMoney } from "./money";
import { US_REGIONS, tripCostBar, tripMoney } from "./travel";
import { tripSpent, tripSuggestions } from "./tripSpending";

export const fmt = (key, options) =>
  fromDateKey(key).toLocaleDateString(undefined, options);
export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
export const money = (n) => formatMoney(n);
export const usd = (n) => formatMoney(n, { whole: true }); // Step 99: whole dollars on the phone
export const label = (list, id) => list.find((x) => x.id === id)?.label ?? id;

/** "Jan 23 – 30, 2027", "Aug 27 – Sep 2, 2026", or "Jan 23, 2027" */
export function tripDates(trip) {
  if (!trip.startDate) return "No dates yet";
  const s = fromDateKey(trip.startDate);
  if (!trip.endDate || trip.endDate === trip.startDate)
    return fmt(trip.startDate, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const e = fromDateKey(trip.endDate);
  const sameYear = s.getFullYear() === e.getFullYear();
  const start = fmt(trip.startDate, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  const end =
    s.getMonth() === e.getMonth() && sameYear
      ? String(e.getDate())
      : fmt(trip.endDate, { month: "short", day: "numeric" });
  return `${start} – ${end}, ${e.getFullYear()}`;
}

/** A trip with no dates, costs or spending yet: one short row (Step 174). */
export const isIdea = (trip, spend) => !trip.startDate && !trip.nextStep.trim() && tripCostBar(trip).total === 0 && trip.budget === null && !tripSpent(trip, spend.transactions).items.length;

/** Whether TripSpending has anything to show. */
export const hasSpending = (trip, spend) => tripSpent(trip, spend.transactions).items.length > 0 || tripSuggestions(trip, spend.transactions, spend.trips).length > 0;


/** What a finished trip came to: { items, toCheck, spent, note, left }; `left` is null without a budget. */
export function pastFigures(trip, spend) {
  const sp = tripSpent(trip, spend.transactions);
  const m = tripMoney(trip, sp.spent);
  return {
    items: sp.items.length,
    toCheck: trip.status === "cancelled" ? 0 : tripSuggestions(trip, spend.transactions, spend.trips).length,
    spent: m.final ?? m.estimated,
    note: trip.finalCost === null && m.final !== null ? "spent" : m.final !== null ? "final cost" : "estimated",
    left: m.final !== null ? m.leftAtFinal : m.left,
  };
}

/** The states and countries that the Places cards list by themselves, so "Also in your Travel Log" leaves them out. */
export const shownPlaces = (places) => new Set([...US_REGIONS.flatMap((r) => r.states).map((st) => `state|${st.toLowerCase()}`), ...places.countries.map((c) => `country|${c.name.toLowerCase()}`)]);
