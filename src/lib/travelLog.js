// Step 131: the Travel Log — every place you've been (one "stop" per place, grouped into trips by trip
// name, like the Travel History tab of your Travel Log spreadsheet) and the experiences you had there
// (like its Experiences tab). Shown on Travel as the Journal and Experiences tabs, and on place pages.
import { makeId } from "./tasks";
import { normalizeAmount } from "./money";
import { journalText } from "./voyage";

const MAX = 200;
const LONG = 2000;
export const STOP_NOTES = 12000; // Step 261: a trip's whole day-by-day journal lands here
const text = (v, max = MAX) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const low = (v) => text(v).toLowerCase();
const same = (a, b) => low(a) === low(b);
const round1 = (n) => Math.round(n * 10) / 10;

/** "2016-03" (month only) or "2016-03-05"; anything else is blank. */
export function cleanWhen(v) {
  const s = text(v, 10);
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return s;
  if (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)) return s;
  return "";
}
const MONTHS = [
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
/** "Mar 2016" or "Mar 5, 2016"; "" when there's no date. */
export function whenLabel(when) {
  if (!when) return "";
  const [y, m, d] = when.split("-");
  return d
    ? `${MONTHS[Number(m) - 1]} ${Number(d)}, ${y}`
    : `${MONTHS[Number(m) - 1]} ${y}`;
}
const rating = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.round(n) : null;
};
export const ANSWERS = ["yes", "maybe", "no"];
const answer = (v) => {
  const s = low(v);
  return ANSWERS.includes(s) ? s : "";
};

export const STOP_TEXT = [
  "trip",
  "destination",
  "city",
  "state",
  "country",
  "continent",
  "type",
  "purpose",
  "with",
  "transport",
  "stay",
  "highlights",
];

/** One place on one trip. */
export function normalizeStop(raw) {
  if (!raw || typeof raw !== "object") return null;
  const s = { id: typeof raw.id === "string" && raw.id ? raw.id : makeId() };
  for (const k of STOP_TEXT)
    s[k] = text(raw[k], k === "highlights" ? 600 : MAX);
  if (!s.trip || !(s.destination || s.city || s.state || s.country))
    return null;
  s.start = cleanWhen(raw.start);
  s.end = cleanWhen(raw.end);
  if (s.end && s.start && s.end < s.start) s.end = "";
  s.rating = rating(raw.rating);
  s.cost = normalizeAmount(raw.cost);
  s.visitAgain = answer(raw.visitAgain);
  s.notes = text(raw.notes, STOP_NOTES);
  return s;
}

// Batch 2 (item 4): the kinds an experience can be (your 13, plus Shopping, Sports & Events, Cruise).
export const EXPERIENCE_KINDS = [
  "Beach",
  "Landmark",
  "Theme Park",
  "Food & Dining",
  "Nightlife & Entertainment",
  "Tour",
  "Historical Site",
  "Museum",
  "National Park",
  "Natural Wonder",
  "Cultural Experience",
  "Outdoor Adventure",
  "Shopping",
  "Sports & Events",
  "Cruise",
  "Other",
];

/** Batch 2 (item 8): an experience's trips (it can belong to several); `trip` is the first. */
export function experienceTrips(e) {
  const out = [];
  for (const t of [...(Array.isArray(e?.trips) ? e.trips : []), e?.trip]) {
    const v = text(t);
    if (v && !out.some((x) => low(x) === low(v))) out.push(v);
  }
  return out.slice(0, 12);
}

/** A landmark, meal, tour or moment worth remembering, linked to one or more trips by name. */
export function normalizeExperience(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = text(raw.name);
  if (!name) return null;
  const trips = experienceTrips(raw);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : makeId(),
    name,
    trip: trips[0] ?? "",
    trips,
    venue: text(raw.venue),
    city: text(raw.city),
    state: text(raw.state),
    country: text(raw.country),
    category: text(raw.category, 60),
    date: cleanWhen(raw.date),
    rating: rating(raw.rating),
    favorite: raw.favorite === true,
    recommend: answer(raw.recommend),
    notes: text(raw.notes, LONG),
  };
}

const cleanList = (list, fn) => {
  const seen = new Set();
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const c = fn(x);
    if (c && !seen.has(c.id)) {
      seen.add(c.id);
      out.push(c);
    }
  }
  return out;
};
export const normalizeStops = (list) => cleanList(list, normalizeStop);
export const normalizeExperiences = (list) =>
  cleanList(list, normalizeExperience);

/** Where a stop or experience is, as one short line: "Denver, Colorado" / "Nassau, Bahamas". */
export function whereLabel(x) {
  const region =
    x.country && !same(x.country, "United States")
      ? x.country
      : x.state || x.country;
  const first = x.city || x.destination || x.venue || "";
  return [first, region]
    .filter((p, i, a) => p && (i === 0 || !same(p, a[0])))
    .join(", ");
}

/** Where a stop is, linked to its place page (state for the U.S., country elsewhere). */
export function placeOf(x) {
  if (x.country && x.country.toLowerCase() !== "united states")
    return { kind: "country", name: x.country };
  if (x.state) return { kind: "state", name: x.state };
  return x.country ? { kind: "country", name: x.country } : null;
}

const avg = (xs) =>
  xs.length ? round1(xs.reduce((n, x) => n + x, 0) / xs.length) : null;

/**
 * The Journal: one entry per trip name, newest first (undated last): { trip, start, end, stops,
 * experiences, rating (average of its stops), cost, facts: [type, transport, with], year }.
 */
export function journal(stops, experiences) {
  const byTrip = new Map();
  for (const s of stops) {
    const key = low(s.trip);
    if (!byTrip.has(key)) byTrip.set(key, { trip: s.trip, stops: [] });
    byTrip.get(key).stops.push(s);
  }
  const out = [...byTrip.values()].map((t) => {
    const dates = t.stops
      .map((s) => s.start)
      .filter(Boolean)
      .sort();
    const ends = t.stops
      .map((s) => s.end || s.start)
      .filter(Boolean)
      .sort();
    const first = t.stops[0];
    const costs = t.stops.map((s) => s.cost).filter((c) => c !== null);
    return {
      ...t,
      start: dates[0] ?? "",
      end: ends.at(-1) ?? "",
      year: (dates[0] ?? "").slice(0, 4),
      experiences: experiences.filter((e) => experienceTrips(e).some((x) => same(x, t.trip))),
      rating: avg(t.stops.map((s) => s.rating).filter((r) => r !== null)),
      cost: costs.length ? costs.reduce((n, c) => n + c, 0) : null,
      facts: [
        first.type,
        first.transport,
        first.with && `with ${first.with}`,
      ].filter(Boolean),
    };
  });
  return out.sort((a, b) =>
    a.start === b.start
      ? a.trip.localeCompare(b.trip)
      : !a.start
        ? 1
        : !b.start
          ? -1
          : a.start < b.start
            ? 1
            : -1,
  );
}

/** The figures beside the Journal. */
export function logFigures(stops, experiences) {
  const places = new Set(
    stops.map((s) => low(`${s.city || s.destination}|${s.state}|${s.country}`)),
  );
  const rated = stops.map((s) => s.rating).filter((r) => r !== null);
  const costs = stops.filter((s) => s.cost !== null);
  const costTrips = new Set(costs.map((s) => low(s.trip)));
  const years = stops
    .map((s) => s.start.slice(0, 4))
    .filter(Boolean)
    .sort();
  return {
    trips: new Set(stops.map((s) => low(s.trip))).size,
    places: places.size,
    countries: new Set(stops.map((s) => low(s.country)).filter(Boolean)).size,
    states: new Set(
      stops
        .filter((s) => same(s.country, "United States") || !s.country)
        .map((s) => low(s.state))
        .filter(Boolean),
    ).size,
    since: years[0] ?? null,
    rating: avg(rated),
    high: rated.filter((r) => r >= 9).length,
    experiences: experiences.length,
    favorites: experiences.filter((e) => e.favorite).length,
    spent: Math.round(costs.reduce((n, s) => n + s.cost, 0) * 100) / 100,
    costTrips: costTrips.size,
  };
}

/** "Would go back": stops you'd visit again or rated 9 or 10, best first. */
export function goBack(stops, n = 5) {
  // One row per place (a place you'd return to is listed once, with how many times you went).
  const place = (s) =>
    low(`${s.city || s.destination || ""}|${s.state || ""}|${s.country || ""}`);
  const visits = new Map();
  for (const s of stops) visits.set(place(s), (visits.get(place(s)) ?? 0) + 1);
  const seen = new Set();
  return stops
    .filter((s) => s.visitAgain === "yes" || (s.rating ?? 0) >= 9)
    .sort(
      (a, b) =>
        (b.rating ?? 0) - (a.rating ?? 0) || (b.start < a.start ? -1 : 1),
    )
    .filter((s) => {
      const k = place(s);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((s) => ({ ...s, visits: visits.get(place(s)) ?? 1 }))
    .slice(0, n);
}

const MONTH_WORDS =
  /\b(19|20)\d{2}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/i;

/** A stop's trip and date, without the date twice when the trip's name already holds it (e.g. "Beach week Mar 2025"). */
export function tripWhen(trip, start) {
  const when = whenLabel((start ?? "").slice(0, 7));
  if (trip && MONTH_WORDS.test(trip)) return trip;
  return [trip, when].filter(Boolean).join(" · ");
}

/** The Experiences tab's chips: [{ id, label, count }] — All, Favourites, then each kind (most first). */
export function experienceChips(experiences) {
  const kinds = new Map();
  for (const e of experiences)
    if (e.category) kinds.set(e.category, (kinds.get(e.category) ?? 0) + 1);
  return [
    { id: "all", label: "All", count: experiences.length },
    {
      id: "fav",
      label: "★ Favourites",
      count: experiences.filter((e) => e.favorite).length,
    },
    ...[...kinds]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k, n]) => ({ id: `kind:${k}`, label: k, count: n })),
  ];
}

/** Experiences for a chip, favourites then best rated first. */
export function filterExperiences(experiences, chip = "all") {
  const list =
    chip === "fav"
      ? experiences.filter((e) => e.favorite)
      : chip.startsWith("kind:")
        ? experiences.filter((e) => e.category === chip.slice(5))
        : experiences;
  return [...list].sort(
    (a, b) =>
      Number(b.favorite) - Number(a.favorite) ||
      (b.rating ?? 0) - (a.rating ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

/** Places whose name holds another place's name. */
const LONGER_NAMES = [
  "west virginia",
  "new mexico",
  "south sudan",
  "papua new guinea",
  "equatorial guinea",
  "guinea-bissau",
  "washington dc",
  "washington, dc",
  "washington d.c.",
  "washington, d.c.",
];
/** Does a text name this place? "West Virginia" doesn't name Virginia, and "Arkansas" doesn't name Kansas. */
export function mentionsPlace(s, name) {
  const wanted = low(name);
  let rest = low(s);
  for (const longer of LONGER_NAMES)
    if (longer !== wanted && longer.includes(wanted))
      rest = rest.replaceAll(longer, " ");
  const exact = wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${exact}($|[^\\p{L}])`, "u").test(rest);
}

/**
 * A place page (a U.S. state or a country): its stops, experiences, the trips they were on,
 * your planned trips heading there and bucket list goals that mention it.
 */
export function placePage(travel, place) {
  const isState = place.kind === "state";
  const hit = (x) =>
    isState ? same(x.state, place.name) : same(x.country, place.name);
  const stops = (travel.stops ?? [])
    .filter(hit)
    .sort((a, b) => (a.start < b.start ? 1 : -1));
  // An experience with no place of its own counts where its trip stopped.
  const tripsHere = new Set(stops.map((s) => low(s.trip)));
  const experiences = (travel.experiences ?? []).filter(
    (e) =>
      hit(e) ||
      (!e.state && !e.country && experienceTrips(e).some((x) => tripsHere.has(low(x)))),
  );
  const mentions = (s) => mentionsPlace(s, place.name);
  return {
    stops,
    experiences,
    trips: new Set(stops.map((s) => low(s.trip))).size,
    rating: avg(stops.map((s) => s.rating).filter((r) => r !== null)),
    planned: travel.trips.filter(
      (t) =>
        t.status !== "completed" &&
        t.status !== "cancelled" &&
        mentions(`${t.name} ${t.destination}`),
    ),
    bucket: travel.bucket.filter(
      (b) => b.status !== "done" && mentions(`${b.title} ${b.notes ?? ""}`),
    ),
  };
}

// ---------- Changes ----------

export const addStop = (travel, fields) => {
  const s = normalizeStop({ ...fields, id: makeId() });
  return s ? { ...travel, stops: [...(travel.stops ?? []), s] } : travel;
};
/**
 * Change a stop. Step 207: a trip is its name, so typing a new name renames the whole trip (its other
 * stops and its experiences). Typing the name of another trip moves just this stop there.
 */
export function editStop(travel, id, fields) {
  const stops = travel.stops ?? [];
  const old = stops.find((s) => s.id === id);
  const next = old && normalizeStop({ ...old, ...fields, id });
  if (!next) return travel;
  const changed = stops.map((s) => (s.id === id ? next : s));
  if (!old.trip || old.trip === next.trip) return { ...travel, stops: changed };
  const others = stops.filter((s) => s.id !== id);
  const moves =
    !same(old.trip, next.trip) && others.some((s) => same(s.trip, next.trip));
  if (moves && others.some((s) => same(s.trip, old.trip)))
    return { ...travel, stops: changed };
  const name = (t) => (same(t, old.trip) ? next.trip : t);
  return {
    ...travel,
    stops: changed.map((s) =>
      same(s.trip, old.trip) ? { ...s, trip: next.trip } : s,
    ),
    experiences: (travel.experiences ?? []).map((e) =>
      experienceTrips(e).some((t) => same(t, old.trip))
        ? (normalizeExperience({
            ...e,
            trip: name(e.trip),
            trips: experienceTrips(e).map(name),
          }) ?? e)
        : e,
    ),
  };
}
export const deleteStop = (travel, id) => ({
  ...travel,
  stops: (travel.stops ?? []).filter((s) => s.id !== id),
});
export const addExperience = (travel, fields) => {
  const e = normalizeExperience({ ...fields, id: makeId() });
  return e
    ? { ...travel, experiences: [...(travel.experiences ?? []), e] }
    : travel;
};
export const editExperience = (travel, id, fields) => ({
  ...travel,
  experiences: (travel.experiences ?? []).map((e) =>
    e.id === id ? (normalizeExperience({ ...e, ...fields, id }) ?? e) : e,
  ),
});
export const deleteExperience = (travel, id) => ({
  ...travel,
  experiences: (travel.experiences ?? []).filter((e) => e.id !== id),
});

// ---------- Batch 2 (item 9): a completed trip joins the Journal ----------

/** True when the Journal already has a trip with this name. */
export const inJournal = (travel, name) =>
  (travel.stops ?? []).some((s) => same(s.trip, name));

/**
 * What a completed trip would add to the Travel Log: { stop, activities } from its plan (where,
 * dates, how you got there, where you stayed, its activities), or null if it's already there.
 */
export function journalDraft(travel, trip) {
  if (!trip?.name || inJournal(travel, trip.name)) return null;
  return {
    stop: {
      trip: trip.name,
      destination: trip.destination || trip.name,
      start: trip.startDate ?? "",
      end: trip.endDate ?? "",
      transport: trip.transport ?? "",
      stay: trip.stay ?? "",
      with: trip.companions ?? "",
      notes: journalText(trip), // Step 261: what you wrote day by day
    },
    activities: (trip.excursions ?? [])
      .filter((x) => x.name)
      .map((x) => ({ id: x.id, name: x.name, date: x.day ?? "" })),
  };
}

/** Add a completed trip's stop and the chosen activities as experiences (never twice). */
export function addTripToLog(travel, stop, experiences = []) {
  if (inJournal(travel, stop.trip)) return travel;
  const s = normalizeStop({ ...stop, id: makeId() });
  if (!s) return travel;
  const have = new Set((travel.experiences ?? []).map(expKey));
  const exps = experiences
    .map((e) => normalizeExperience({ ...e, trip: s.trip, trips: [s.trip], id: makeId() }))
    .filter((e) => e && !have.has(expKey(e)));
  return {
    ...travel,
    stops: [...(travel.stops ?? []), s],
    experiences: [...(travel.experiences ?? []), ...exps],
  };
}

// ---------- Import (the travel file can also carry stops and experiences) ----------

const stopKey = (s) =>
  low(
    `${s.trip}|${s.destination}|${s.city}|${s.state}|${s.country}|${s.start}`,
  );
const expKey = (e) => low(`${e.trip}|${e.name}`);

/** Which of a file's stops and experiences are new: { stops, experiences, skip }. */
export function planLogImport(travel, file) {
  const haveS = new Set((travel.stops ?? []).map(stopKey));
  const haveE = new Set((travel.experiences ?? []).map(expKey));
  const stops = [];
  const experiences = [];
  let skip = 0;
  for (const s of file.stops ?? []) {
    const k = stopKey(s);
    if (haveS.has(k)) skip++;
    else {
      haveS.add(k);
      stops.push(s);
    }
  }
  for (const e of file.experiences ?? []) {
    const k = expKey(e);
    if (haveE.has(k)) skip++;
    else {
      haveE.add(k);
      experiences.push(e);
    }
  }
  return { stops, experiences, skip };
}

export const applyLogImport = (travel, plan) => ({
  ...travel,
  stops: [
    ...(travel.stops ?? []),
    ...plan.stops
      .map((s) => normalizeStop({ ...s, id: makeId() }))
      .filter(Boolean),
  ],
  experiences: [
    ...(travel.experiences ?? []),
    ...plan.experiences
      .map((e) => normalizeExperience({ ...e, id: makeId() }))
      .filter(Boolean),
  ],
});

/** Where a stop is: the state for the U.S., the country elsewhere ({ kind, name } or null). */
export function stopPlace(x) {
  if (x.country && x.country.toLowerCase() !== "united states") return { kind: "country", name: x.country };
  if (x.state) return { kind: "state", name: x.state };
  return x.country ? { kind: "country", name: x.country } : null;
}

/** Stops per place in your Travel Log: Map of "kind|name" (name lowercased) to { kind, name, n }. */
export function loggedCounts(stops) {
  const counts = new Map();
  for (const s of stops) {
    const p = stopPlace(s);
    if (!p) continue;
    const key = `${p.kind}|${p.name.toLowerCase()}`;
    counts.set(key, { ...p, n: (counts.get(key)?.n ?? 0) + 1 });
  }
  return counts;
}
