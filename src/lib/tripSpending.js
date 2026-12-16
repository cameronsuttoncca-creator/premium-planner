// Step 129: real spending on a trip, from your transactions.
// A trip remembers which transactions belong to it by a steady key (day, amount, place), not by id,
// because transactions copied from the spreadsheet get a new id each time they're read.
import { isMoneyBack, placeKey } from "./transactions";

const cents = (n) => Math.round(n * 100) / 100;
const MAX_KEYS = 400;
const TRAVEL_WORDS =
  /travel|flight|airline|air fare|airfare|hotel|lodging|vacation|trip|rental car|car rental|airbnb|cruise|resort/i;
const BEFORE_DAYS = 60;

/** The key a trip remembers a transaction by. */
export const txKey = (t) =>
  `${t.date}|${Math.round(Math.abs(t.amount) * 100)}|${placeKey(t.description)}`;

const keyList = (v) =>
  Array.isArray(v)
    ? [
        ...new Set(
          v.filter(
            (k) => typeof k === "string" && k.length > 0 && k.length < 200,
          ),
        ),
      ].slice(-MAX_KEYS)
    : [];

/** A trip's spending links, cleaned: { linked: [key], dismissed: [key] }. */
export function normalizeTripSpending(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  return { linked: keyList(r.linked), dismissed: keyList(r.dismissed) };
}

/** Spending a trip could hold: expenses and bills (money back too), never moves or income. */
const isSpending = (t) => t.type === "expense" || t.type === "bill";

/** What a transaction adds to a trip's spent total (money back takes it down). */
const spentBy = (t) =>
  isMoneyBack(t) ? -Math.abs(t.amount) : Math.abs(t.amount);

const addDays = (key, n) => {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The transactions linked to a trip, newest first, and what they add up to: { items, spent }. */
export function tripSpent(trip, transactions) {
  const linked = new Set(normalizeTripSpending(trip.spending).linked);
  if (!linked.size) return { items: [], spent: 0 };
  const items = transactions
    .filter((t) => isSpending(t) && linked.has(txKey(t)))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { items, spent: cents(items.reduce((n, t) => n + spentBy(t), 0)) };
}

/**
 * Spending that might be for a trip, newest first: dated during the trip, or travel-type spending
 * (flights, hotels…) in the 60 days before it. Leaves out anything linked to any trip or set aside
 * for this one. Trips with no start date get none.
 */
export function tripSuggestions(trip, transactions, trips = []) {
  if (!trip.startDate || trip.status === "cancelled") return [];
  const end = trip.endDate ?? trip.startDate;
  const early = addDays(trip.startDate, -BEFORE_DAYS);
  const own = normalizeTripSpending(trip.spending);
  const taken = new Set(own.dismissed);
  for (const t of trips)
    for (const k of normalizeTripSpending(t.spending).linked) taken.add(k);
  for (const k of own.linked) taken.add(k);
  return transactions
    .filter((t) => {
      if (!isSpending(t) || !t.date || taken.has(txKey(t))) return false;
      if (t.date >= trip.startDate && t.date <= end) return true;
      return (
        t.date >= early &&
        t.date < trip.startDate &&
        TRAVEL_WORDS.test(`${t.category ?? ""} ${t.description ?? ""}`)
      );
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** The trip a transaction is linked to, or null. */
export function tripOf(trips, t) {
  const k = txKey(t);
  return (
    trips.find((trip) =>
      normalizeTripSpending(trip.spending).linked.includes(k),
    ) ?? null
  );
}

/** Link a key to one trip (taking it off any other); tripId null just unlinks it. */
export function linkKey(trips, key, tripId) {
  return trips.map((trip) => {
    const s = normalizeTripSpending(trip.spending);
    const has = s.linked.includes(key);
    if (trip.id === tripId) {
      if (has) return trip;
      return {
        ...trip,
        spending: {
          linked: [...s.linked, key],
          dismissed: s.dismissed.filter((k) => k !== key),
        },
      };
    }
    return has
      ? {
          ...trip,
          spending: { ...s, linked: s.linked.filter((k) => k !== key) },
        }
      : trip;
  });
}

/** "Not this trip": stop suggesting a key for one trip. */
export function dismissKey(trips, key, tripId) {
  return trips.map((trip) => {
    if (trip.id !== tripId) return trip;
    const s = normalizeTripSpending(trip.spending);
    return s.dismissed.includes(key)
      ? trip
      : { ...trip, spending: { ...s, dismissed: [...s.dismissed, key] } };
  });
}

/** When a transaction changes, a trip linked to its old key follows it to the new one. */
export function moveKey(trips, oldKey, newKey) {
  if (oldKey === newKey) return trips;
  return trips.map((trip) => {
    const s = normalizeTripSpending(trip.spending);
    if (!s.linked.includes(oldKey)) return trip;
    return {
      ...trip,
      spending: {
        ...s,
        linked: [
          ...s.linked.filter((k) => k !== oldKey && k !== newKey),
          newKey,
        ],
      },
    };
  });
}
