// The Travel page (Step 44): Trips (with each trip's budget, cost lines and planned excursions,
// like the Trip Costs sheets) and Places you've been. Also the "Next trip" card and the import preview.
// Step 71: the Places tab shows the four U.S. regions (been / still to go), continents and countries.
// Step 70: the Bucket List page has a navy summary and one card ("room") per category, each with a ring.
// Step 69: the Trips tab is laid out like a passport (passport card, country stamps and travel goals
// on the left; an itinerary and "Been there" on the right). The old "Next trip" side card is gone.
// Step 68: the bucket list moved to its own page (BucketListView, under Life). Its travel goals
// (a category that mentions travel) also show on Travel, in a "Travel goals" card.

import { useState } from "react";
import { niceTicks } from "../lib/chart";
import { daysBetween, formatLongDate, fromDateKey, todayKey } from "../lib/dates";
import { formatMoney, parseAmount } from "../lib/money";
import {
  BUCKET_CATEGORIES,
  BUCKET_PRIORITIES,
  BUCKET_STATUSES,
  CONTINENTS,
  SOVEREIGN_COUNTRIES,
  TRIP_STATUSES,
  CONTINENT_CODES,
  continentCounts,
  regionProgress,
  bucketHeadline,
  bucketSummary,
  excursionCost,
  groupBucket,
  groupTrips,
  nextTrip,
  placesSummary,
  tripCostBar,
  tripCountdown,
  tripDays,
  tripMoney,
  travelGoals,
  travelYear,
} from "../lib/travel";
import { useNarrowScreen, wideScreen } from "../hooks/useNarrowScreen";
import { CloseIcon, PlusIcon } from "./Icons";
import { ConfirmDialog, Modal } from "./Modal";
import { ItineraryView } from "./Itinerary";

const fmt = (key, options) =>
  fromDateKey(key).toLocaleDateString(undefined, options);
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const money = (n) => formatMoney(n);
const label = (list, id) => list.find((x) => x.id === id)?.label ?? id;

/** "Jan 23 – 30, 2027", "Aug 27 – Sep 2, 2026", or "Jan 23, 2027" */
function tripDates(trip) {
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

const TABS = [
  { id: "trips", label: "Trips" },
  { id: "places", label: "Places" },
];

/** `actions`: { addTrip, editTrip, deleteTrip, toggleItem, toggleState, addCountry, removeCountry } */
export function TravelView({ travel, now, actions, onOpenBucket, google, name = "", startAdding = false }) {
  const today = todayKey(now);
  const narrow = useNarrowScreen();
  const [tab, setTab] = useState("trips");
  const [tripForm, setTripForm] = useState(startAdding ? {} : null); // null | {} | { trip }
  const [toDelete, setToDelete] = useState(null); // { kind, id, name }
  const [itineraryId, setItineraryId] = useState(null); // Step 86: the trip whose itinerary is open
  const next = nextTrip(travel.trips, today);
  const itineraryTrip = itineraryId && travel.trips.find((t) => t.id === itineraryId);
  if (itineraryTrip)
    return <ItineraryView trip={itineraryTrip} actions={actions} google={google} now={now} onBack={() => setItineraryId(null)} />;
  const goalsCard = (
    <TravelGoalsCard items={travel.bucket} onToggle={actions.toggleItem} onOpenBucket={onOpenBucket} />
  );

  return (
    <div className={`view travel-view ${narrow ? "" : "is-wide"}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Travel</h1>
          <p className="subtitle" data-testid="travel-subtitle">
            {next
              ? `Next trip: ${next.name}, ${tripCountdown(next, today).label.toLowerCase()}.`
              : "Trips with their budgets, and the places you’ve been."}
          </p>
        </div>
        {tab === "trips" && (
          <button
            type="button"
            className="button button-primary fab"
            onClick={() => setTripForm({})}
          >
            <PlusIcon size={16} /> <span className="fab-label">Add trip</span>
          </button>
        )}
      </header>

      <div className="view-switch finance-tabs" role="group" aria-label="Show">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "trips" ? (
        <div className={`passport-layout ${narrow ? "is-narrow" : ""}`}>
          <div className="passport-side">
            <PassportCard places={travel.places} trips={travel.trips} today={today} name={name} />
            {!narrow && <StampsCard places={travel.places} onAdd={() => setTab("places")} />}
            {!narrow && goalsCard}
          </div>
          <div className="passport-main">
            <TripsTab
              trips={travel.trips}
              today={today}
              onEdit={(trip) => setTripForm({ trip })}
              onItinerary={(trip) => setItineraryId(trip.id)}
            />
            {narrow && <StampsCard places={travel.places} onAdd={() => setTab("places")} />}
            {narrow && goalsCard}
          </div>
        </div>
      ) : (
        <PlacesTab places={travel.places} actions={actions} />
      )}

      {tripForm && (
        <TripForm
          trip={tripForm.trip}
          onClose={() => setTripForm(null)}
          onSave={(fields) => {
            if (tripForm.trip) actions.editTrip(tripForm.trip.id, fields);
            else actions.addTrip(fields);
            setTripForm(null);
          }}
          onDelete={() => {
            setToDelete({
              kind: "trip",
              id: tripForm.trip.id,
              name: tripForm.trip.name,
            });
            setTripForm(null);
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this trip?"
          message={`"${toDelete.name}" will be deleted, with its costs and excursions. This can't be undone.`}
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            actions.deleteTrip(toDelete.id);
            setToDelete(null);
          }}
        />
      )}
    </div>
  );
}

/** The Travel page's "Travel goals" card: bucket list goals whose category mentions travel. */
function TravelGoalsCard({ items, onToggle, onOpenBucket }) {
  const goals = travelGoals(items);
  const done = goals.filter((g) => g.status === "done").length;
  const shown = goals.slice(0, 6);
  return (
    <section className="dash-card budget-side-card" aria-label="Travel goals" data-testid="travel-goals-card">
      <header className="dash-card-head">
        <h2>Travel goals</h2>
        {goals.length > 0 && (
          <span className="section-count" data-testid="travel-goals-count">
            {done} of {goals.length} done
          </span>
        )}
      </header>
      {goals.length === 0 ? (
        <p className="dash-empty">
          No travel goals yet. Add one on the Bucket List with a category like “Travel &amp; Unique Journeys”.
        </p>
      ) : (
        <ul className="travel-goals">
          {shown.map((item) => (
            <li key={item.id} className={`travel-goal ${item.status === "done" ? "is-done" : ""}`} data-testid="travel-goal">
              <input
                type="checkbox"
                className="bucket-check"
                checked={item.status === "done"}
                onChange={() => onToggle(item.id)}
                aria-label={`Done: ${item.title}`}
              />
              <span className="travel-goal-title">{item.title}</span>
              {item.location && <span className="travel-goal-place">{item.location}</span>}
            </li>
          ))}
          {goals.length > shown.length && <li className="dash-more">+{goals.length - shown.length} more</li>}
        </ul>
      )}
      <button type="button" className="dash-link" onClick={onOpenBucket}>
        Open Bucket List →
      </button>
    </section>
  );
}

/** Step 68: the Bucket List page (under Life): every goal, grouped by category. */
export function BucketListView({ items, now, actions }) {
  const today = todayKey(now);
  const narrow = useNarrowScreen();
  const [itemForm, setItemForm] = useState(null); // null | {} | { item }
  const [toDelete, setToDelete] = useState(null); // { id, name }
  return (
    <div className={`view bucket-view ${narrow ? "" : "is-wide"}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Bucket List</h1>
          <p className="subtitle">Experiences, places and milestones you want to reach.</p>
        </div>
        <button type="button" className="button button-primary fab" onClick={() => setItemForm({})}>
          <PlusIcon size={16} /> <span className="fab-label">Add goal</span>
        </button>
      </header>
      <BucketTab
        items={items}
        onEdit={(item) => setItemForm({ item })}
        onToggle={actions.toggleItem}
        onAdd={(category) => setItemForm({ category })}
      />
      {itemForm && (
        <BucketForm
          item={itemForm.item}
          category={itemForm.category}
          today={today}
          onClose={() => setItemForm(null)}
          onSave={(fields) => {
            if (itemForm.item) actions.editItem(itemForm.item.id, fields);
            else actions.addItem(fields);
            setItemForm(null);
          }}
          onDelete={() => {
            setToDelete({ id: itemForm.item.id, name: itemForm.item.title });
            setItemForm(null);
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this goal?"
          message={`"${toDelete.name}" will be deleted. This can't be undone.`}
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            actions.deleteItem(toDelete.id);
            setToDelete(null);
          }}
        />
      )}
    </div>
  );
}

// ---------- Trips ----------

function TripsTab({ trips, today, onEdit, onItinerary }) {
  const { upcoming, past } = groupTrips(trips);
  return (
    <>
      <section
        className="dash-card itinerary"
        aria-labelledby="trips-upcoming-title"
        data-testid="trips-upcoming"
      >
        <header className="dash-card-head">
          <h2 id="trips-upcoming-title">Itinerary</h2>
          <span className="section-count">
            {upcoming.length ? `${plural(upcoming.length, "trip")} · soonest first` : ""}
          </span>
        </header>
        {upcoming.length === 0 ? (
          <p className="dash-empty">
            No trips planned. Add one to track its dates, budget and costs.
          </p>
        ) : (
          <div className="itin-list">
            {upcoming.map((t) => (
              <TripRow key={t.id} trip={t} today={today} onEdit={() => onEdit(t)} onItinerary={() => onItinerary(t)} />
            ))}
          </div>
        )}
      </section>
      {past.length > 0 && (
        <section
          className="dash-card been-there"
          aria-labelledby="trips-past-title"
          data-testid="trips-past"
        >
          <header className="dash-card-head">
            <h2 id="trips-past-title">Been there</h2>
            <span className="section-count">{plural(past.length, "trip")}</span>
          </header>
          <ul className="been-list">
            {past.map((t) => (
              <PastRow key={t.id} trip={t} onEdit={() => onEdit(t)} onItinerary={() => onItinerary(t)} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** The date block on the left of an itinerary row: "18 / Dec 2026", or "— / no date". */
function DateBlock({ trip }) {
  if (!trip.startDate)
    return (
      <span className="itin-date is-none" aria-hidden="true">
        <b>—</b>
        <span>no date</span>
      </span>
    );
  const d = fromDateKey(trip.startDate);
  return (
    <span className="itin-date" aria-hidden="true">
      <b>{d.getDate()}</b>
      <span>{fmt(trip.startDate, { month: "short", year: "numeric" })}</span>
    </span>
  );
}

/**
 * Step 82 ("labels inside the bar"): the trip's planned costs as one bar on a $0-to-budget scale, with
 * names and amounts written inside the bigger pieces and the small ones listed under it.
 */
function CostBar({ trip }) {
  const bar = tripCostBar(trip);
  if (bar.budget === null && bar.total === 0) return null;
  const whole = Math.max(bar.budget ?? 0, bar.total) || 1;
  const costs = bar.pieces.filter((p) => p.kind !== "left");
  const over = bar.left !== null && bar.left < 0;
  const shade = (p, i) => (p.kind === "cost" ? `is-cost is-c${i % 4}` : `is-${p.kind}`);
  const fits = (p) => p.amount / whole >= 0.12;
  const small = costs.filter((p) => !fits(p));
  const ticks = niceTicks(0, whole, 3).filter((t) => t <= whole + 0.5);
  return (
    <div className="trip-money" data-testid="trip-money">
      <p className="cost-head">
        <span>
          {bar.total > 0 ? (
            <>
              Planned so far <b>{money(bar.total)}</b>
              {bar.budget !== null ? <> of {money(bar.budget)} budget</> : " · no budget set"}
            </>
          ) : (
            <>No costs yet · {money(bar.budget)} budget</>
          )}
        </span>
        {over ? (
          <b className="tone-danger">{money(-bar.left)} over</b>
        ) : (
          bar.left !== null && bar.total > 0 && <b className="tone-success">{money(bar.left)} left</b>
        )}
      </p>
      <div className="cost-bar" role="img" aria-label={`${money(bar.total)} of ${bar.budget === null ? "no budget" : money(bar.budget)}: ${costs.map((p) => `${p.label} ${money(p.amount)}`).join(", ")}`}>
        {bar.pieces.map((p, i) => (
          <span key={`${p.label}-${i}`} className={`cost-piece ${shade(p, i)}`} style={{ flexGrow: p.amount / whole }} title={`${p.label} ${money(p.amount)}`}>
            {p.kind === "left" ? fits(p) && `${money(p.amount)} left` : fits(p) && `${p.label} ${money(p.amount)}`}
          </span>
        ))}
        {over && <span className="cost-budget-line" style={{ left: `${(bar.budget / whole) * 100}%` }} aria-hidden="true" />}
      </div>
      {ticks.length > 1 && (
        <div className="cost-scale" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} style={{ left: `${(t / whole) * 100}%` }}>
              {money(t).replace(/\.00$/, "")}
            </span>
          ))}
        </div>
      )}
      {costs.length > 0 && (
        <p className={`cost-small${small.length ? "" : " is-phone-only"}`} data-testid="cost-small">
          {costs.map((p, i) => (
            <span key={`${p.label}-${i}`} className={fits(p) ? "is-phone-only" : undefined}>
              <i className={`cost-dot ${shade(p, i)}`} aria-hidden="true" />
              {p.label} <b>{money(p.amount)}</b>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function TripRow({ trip, today, onEdit, onItinerary }) {
  const status = tripCountdown(trip, today);
  const days = tripDays(trip);
  const m = tripMoney(trip);
  const until = trip.startDate ? daysBetween(today, trip.startDate) : null;
  const facts = [
    trip.destination,
    days && plural(days, "day"),
    trip.transport,
    trip.stay,
    trip.companions && `with ${trip.companions}`,
  ].filter(Boolean);
  return (
    <article className={`itin-row is-${status.key}`} data-testid="trip-card">
      <DateBlock trip={trip} />
      <div className="itin-body">
        <div className="itin-title">
          <button type="button" className="trip-name" onClick={onEdit}>
            {trip.name}
          </button>
          <span className={`trip-status is-${trip.status}`}>
            {label(TRIP_STATUSES, trip.status)}
          </span>
        </div>
        <p className="trip-sub">
          {trip.startDate ? `${tripDates(trip)}${facts.length ? " · " : ""}` : ""}
          {facts.join(" · ")}
        </p>
        {trip.nextStep && (
          <p className="trip-next">
            <span>Next:</span> {trip.nextStep}
          </p>
        )}
        <CostBar trip={trip} />
        {(trip.costs.length > 0 || trip.excursions.length > 0) && (
          <TripCostTables trip={trip} m={m} />
        )}
        {trip.notes && <p className="trip-notes">{trip.notes}</p>}
        <ItineraryButton trip={trip} onClick={onItinerary} />
      </div>
      <div className="itin-count" data-testid="trip-countdown">
        {status.key === "soon" || status.key === "later" ? (
          <>
            <b>{until}</b>
            <span>{until === 1 ? "day to go" : "days to go"}</span>
          </>
        ) : status.key === "no-date" ? null : (
          <span className={`itin-count-label is-${status.key}`}>{status.label}</span>
        )}
      </div>
    </article>
  );
}

/** Step 86: opens the trip's itinerary (or starts one). */
function ItineraryButton({ trip, onClick }) {
  return (
    <button type="button" className="text-button trip-itin-button" onClick={onClick} aria-label={`${trip.itinerary ? "Open" : "Start"} itinerary for ${trip.name}`}>
      {trip.itinerary ? "Itinerary ›" : "+ Itinerary"}
    </button>
  );
}

/** A finished (or cancelled) trip in "Been there". */
function PastRow({ trip, onEdit, onItinerary }) {
  const m = tripMoney(trip);
  const spent = m.final ?? m.estimated;
  const left = m.final !== null ? m.leftAtFinal : m.left;
  const cancelled = trip.status === "cancelled";
  return (
    <li className="been-row" data-testid="trip-card">
      <span className="been-name">
        <button type="button" className="trip-name" onClick={onEdit}>
          {trip.name}
        </button>
        <span className="trip-sub">
          {[trip.destination, trip.startDate && tripDates(trip)].filter(Boolean).join(" · ")}
        </span>
        {trip.itinerary && <ItineraryButton trip={trip} onClick={onItinerary} />}
      </span>
      {cancelled ? (
        <span className="chip-tag">Cancelled</span>
      ) : (
        <>
          <span className="been-cost">
            {spent > 0 ? money(spent) : ""}
            {spent > 0 && (
              <span className="been-cost-note">{m.final !== null ? "final cost" : "estimated"}</span>
            )}
          </span>
          {left !== null && spent > 0 ? (
            <span className={`chip-tag ${left < 0 ? "is-bad" : "is-ok"}`}>
              {left < 0 ? `${money(-left)} over` : `${money(left)} under`}
            </span>
          ) : (
            <span className="chip-tag">Completed</span>
          )}
        </>
      )}
    </li>
  );
}

/** The cost lines and planned excursions, folded away under each trip. */
function TripCostTables({ trip, m }) {
  return (
    <details className="trip-details">
      <summary>
        Costs
        {trip.excursions.length
          ? ` and ${plural(trip.excursions.length, "excursion")}`
          : ""}
      </summary>
      <div className="trip-table-wrap">
        <table className="bill-table trip-table" data-testid="trip-costs">
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col" className="num">
                Amount
              </th>
              <th scope="col">Notes</th>
            </tr>
          </thead>
          <tbody>
            {trip.costs.map((c) => (
              <tr key={c.id}>
                <td>{c.category}</td>
                <td className="num">{money(c.amount)}</td>
                <td className="muted">{c.notes}</td>
              </tr>
            ))}
            {trip.excursions.length > 0 && (
              <tr>
                <td>Excursions</td>
                <td className="num">{money(m.excursions.cost)}</td>
                <td className="muted">
                  {plural(trip.excursions.length, "planned excursion")}, below
                </td>
              </tr>
            )}
            <tr className="trip-total">
              <th scope="row">Total estimated cost</th>
              <td className="num">{money(m.estimated)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      {trip.excursions.length > 0 && (
        <div className="trip-table-wrap">
          <table className="bill-table trip-table" data-testid="trip-excursions">
            <caption className="trip-caption">Planned excursions</caption>
            <thead>
              <tr>
                <th scope="col">Excursion</th>
                <th scope="col" className="num">
                  Price
                </th>
                <th scope="col" className="num">
                  Discount
                </th>
                <th scope="col" className="num">
                  Your cost
                </th>
              </tr>
            </thead>
            <tbody>
              {trip.excursions.map((x) => (
                <tr key={x.id}>
                  <td>
                    {x.name}
                    <span className="trip-port">
                      {[x.port, x.duration].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td className="num">{money(x.listPrice)}</td>
                  <td className="num">
                    {x.discount ? `−${money(x.discount)}` : "—"}
                  </td>
                  <td className="num">{money(excursionCost(x))}</td>
                </tr>
              ))}
              <tr className="trip-total">
                <th scope="row">Total</th>
                <td className="num">{money(m.excursions.list)}</td>
                <td className="num">
                  {m.excursions.discount ? `−${money(m.excursions.discount)}` : "—"}
                </td>
                <td className="num">{money(m.excursions.cost)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

/** The navy passport card: states, countries, continents, and this year's finished trips. */
function PassportCard({ places, trips, today, name }) {
  const p = placesSummary(places);
  const year = travelYear(trips, today);
  const who = name.trim();
  return (
    <section className="passport-card" aria-label="Passport" data-testid="travel-passport">
      <p className="passport-eyebrow">Passport</p>
      <h2 className="passport-title">{who ? `${who}’s travels` : "Your travels"}</h2>
      <div className="passport-row" data-testid="passport-states">
        <span>U.S. states</span>
        <b>
          {p.states}
          <small> / 50</small>
        </b>
      </div>
      <span className="passport-bar" aria-hidden="true">
        <span style={{ width: `${(p.states / 50) * 100}%` }} />
      </span>
      <div className="passport-row" data-testid="passport-countries">
        <span>
          Countries
          {p.territories > 0 && <em> + {plural(p.territories, "territory", "territories")}</em>}
        </span>
        <b>
          {p.countries}
          <small> / {SOVEREIGN_COUNTRIES}</small>
        </b>
      </div>
      <span className="passport-bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (p.countries / SOVEREIGN_COUNTRIES) * 100)}%` }} />
      </span>
      <div className="passport-row" data-testid="passport-continents">
        <span>Continents</span>
        <b>
          {p.continents.length}
          <small> / 7</small>
        </b>
      </div>
      <ul className="passport-continents" aria-label="Continents visited">
        {CONTINENTS.map((c) => {
          const been = p.continents.includes(c);
          return (
            <li
              key={c}
              className={been ? "is-on" : undefined}
              title={c}
              aria-label={`${c}: ${been ? "visited" : "not yet"}`}
            >
              {CONTINENT_CODES[c]}
            </li>
          );
        })}
      </ul>
      <p className="passport-year" data-testid="passport-year">
        {year.completed
          ? `Trips this year: ${year.completed} completed · ${money(year.spent)} spent`
          : "No trips completed this year yet"}
      </p>
    </section>
  );
}

/** One stamp per country (and territory) you've been to, plus an "Add" stamp that opens Places. */
function StampsCard({ places, onAdd }) {
  const p = placesSummary(places);
  return (
    <section className="dash-card budget-side-card" aria-label="Stamps" data-testid="travel-stamps">
      <header className="dash-card-head">
        <h2>Stamps</h2>
        <span className="section-count">
          {[
            plural(p.countries, "country", "countries"),
            p.territories > 0 && plural(p.territories, "territory", "territories"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </header>
      <ul className="stamps">
        {places.countries.map((c, i) => (
          <li key={c.name} className={`stamp is-${i % 5}`} data-testid="travel-stamp">
            <b>{c.name}</b>
            <span>{c.territory ? "Territory" : c.continent}</span>
          </li>
        ))}
        <li>
          <button type="button" className="stamp is-add" onClick={onAdd}>
            <PlusIcon size={14} /> Add
          </button>
        </li>
      </ul>
    </section>
  );
}

// ---------- Trip form ----------

const amountText = (n) => (n === null || n === undefined ? "" : String(n));
const blankCost = () => ({
  key: Math.random(),
  category: "",
  amount: "",
  notes: "",
});
const blankExcursion = () => ({
  key: Math.random(),
  port: "",
  name: "",
  listPrice: "",
  discount: "",
  duration: "",
});

function TripForm({ trip, onSave, onDelete, onClose }) {
  const editing = Boolean(trip);
  const [f, setF] = useState(() => ({
    name: trip?.name ?? "",
    destination: trip?.destination ?? "",
    startDate: trip?.startDate ?? "",
    endDate: trip?.endDate ?? "",
    status: trip?.status ?? "idea",
    budget: amountText(trip?.budget),
    finalCost: amountText(trip?.finalCost),
    companions: trip?.companions ?? "",
    transport: trip?.transport ?? "",
    stay: trip?.stay ?? "",
    nextStep: trip?.nextStep ?? "",
    notes: trip?.notes ?? "",
  }));
  const [costs, setCosts] = useState(() =>
    (trip?.costs ?? []).map((c) => ({
      ...c,
      key: c.id,
      amount: amountText(c.amount),
    })),
  );
  const [excursions, setExcursions] = useState(() =>
    (trip?.excursions ?? []).map((x) => ({
      ...x,
      key: x.id,
      listPrice: amountText(x.listPrice),
      discount: x.discount ? amountText(x.discount) : "",
    })),
  );
  const [error, setError] = useState("");
  const set = (key) => (e) => {
    setF((old) => ({ ...old, [key]: e.target.value }));
    setError("");
  };
  const editRow = (setList, key, field) => (e) => {
    const value = e.target.value;
    setList((list) =>
      list.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );
    setError("");
  };
  const num = (t) => {
    const n = parseAmount(t);
    return Number.isNaN(n) ? 0 : (n ?? 0);
  };
  const estimate =
    costs.reduce((n, c) => n + num(c.amount), 0) +
    excursions.reduce(
      (n, x) => n + Math.max(0, num(x.listPrice) - num(x.discount)),
      0,
    );

  const submit = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError("Please give the trip a name.");
    if (f.startDate && f.endDate && f.endDate < f.startDate)
      return setError("The end date is before the start date.");
    const amounts = [
      ["Budget", f.budget],
      ["Final cost", f.finalCost],
      ...costs.map((c) => [
        `The amount for "${c.category || "a cost"}"`,
        c.amount,
      ]),
      ...excursions.flatMap((x) => [
        [`The price of "${x.name || "an excursion"}"`, x.listPrice],
        [`The discount on "${x.name || "an excursion"}"`, x.discount],
      ]),
    ];
    const bad = amounts.find(([, t]) => Number.isNaN(parseAmount(t)));
    if (bad) return setError(`${bad[0]} isn't a valid amount.`);
    if (costs.some((c) => !c.category.trim() && c.amount !== ""))
      return setError("Each cost needs a category.");
    if (excursions.some((x) => !x.name.trim() && x.listPrice !== ""))
      return setError("Each excursion needs a name.");
    onSave({
      ...f,
      startDate: f.startDate || null,
      endDate: f.endDate || null,
      budget: parseAmount(f.budget),
      finalCost: parseAmount(f.finalCost),
      costs: costs.map((c) => ({
        id: c.id,
        category: c.category,
        amount: parseAmount(c.amount) ?? 0,
        notes: c.notes,
      })),
      excursions: excursions.map((x) => ({
        id: x.id,
        port: x.port,
        name: x.name,
        listPrice: parseAmount(x.listPrice) ?? 0,
        discount: parseAmount(x.discount) ?? 0,
        duration: x.duration,
      })),
    });
  };

  return (
    <Modal
      title={editing ? "Edit trip" : "New trip"}
      onClose={onClose}
      width={720}
      labelledBy="trip-form-title"
    >
      <form
        onSubmit={submit}
        className="task-form trip-form"
        noValidate
        data-testid="trip-form"
      >
        <label className="field">
          <span className="field-label">Trip name</span>
          <input
            type="text"
            value={f.name}
            onChange={set("name")}
            maxLength={200}
            placeholder="e.g. Spring beach trip"
            autoFocus={wideScreen()}
          />
        </label>
        <label className="field">
          <span className="field-label">Destination (optional)</span>
          <input
            type="text"
            value={f.destination}
            onChange={set("destination")}
            maxLength={200}
            placeholder="e.g. Cozumel · Roatán"
          />
        </label>
        <div className="field-row trip-row-3">
          <label className="field">
            <span className="field-label">Start date</span>
            <input
              type="date"
              value={f.startDate}
              onChange={set("startDate")}
              aria-label="Start date"
            />
          </label>
          <label className="field">
            <span className="field-label">End date</span>
            <input
              type="date"
              value={f.endDate}
              onChange={set("endDate")}
              aria-label="End date"
            />
          </label>
          <label className="field">
            <span className="field-label">Status</span>
            <select
              value={f.status}
              onChange={set("status")}
              aria-label="Status"
            >
              {TRIP_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="field-row trip-row-3">
          <label className="field">
            <span className="field-label">With</span>
            <input
              type="text"
              value={f.companions}
              onChange={set("companions")}
              maxLength={200}
              placeholder="e.g. Solo"
              aria-label="Travelling with"
            />
          </label>
          <label className="field">
            <span className="field-label">Getting there</span>
            <input
              type="text"
              value={f.transport}
              onChange={set("transport")}
              maxLength={200}
              placeholder="e.g. Plane + Cruise"
              aria-label="Getting there"
            />
          </label>
          <label className="field">
            <span className="field-label">Staying at</span>
            <input
              type="text"
              value={f.stay}
              onChange={set("stay")}
              maxLength={200}
              placeholder="e.g. Hotel"
              aria-label="Staying at"
            />
          </label>
        </div>

        <fieldset className="health-group">
          <legend>Budget</legend>
          <div className="field-row">
            <label className="field">
              <span className="field-label">Trip budget ($)</span>
              <input
                type="text"
                inputMode="decimal"
                value={f.budget}
                onChange={set("budget")}
                placeholder="0.00"
                aria-label="Trip budget"
              />
            </label>
            <label className="field">
              <span className="field-label">
                Final cost ($, after the trip)
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={f.finalCost}
                onChange={set("finalCost")}
                placeholder="0.00"
                aria-label="Final cost"
              />
            </label>
          </div>

          <div className="trip-lines" data-testid="trip-cost-lines">
            <p className="trip-lines-title">Costs</p>
            {costs.map((c) => (
              <div key={c.key} className="trip-line">
                <input
                  type="text"
                  value={c.category}
                  onChange={editRow(setCosts, c.key, "category")}
                  placeholder="Category, e.g. Hotel"
                  aria-label="Cost category"
                  maxLength={200}
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={c.amount}
                  onChange={editRow(setCosts, c.key, "amount")}
                  placeholder="0.00"
                  aria-label="Cost amount"
                  className="trip-amount"
                />
                <input
                  type="text"
                  value={c.notes}
                  onChange={editRow(setCosts, c.key, "notes")}
                  placeholder="Notes"
                  aria-label="Cost notes"
                  maxLength={500}
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() =>
                    setCosts((l) => l.filter((r) => r.key !== c.key))
                  }
                  aria-label={c.category ? `Remove cost ${c.category}` : 'Remove this cost'}
                >
                  <CloseIcon size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => setCosts((l) => [...l, blankCost()])}
            >
              <PlusIcon size={14} /> Add cost
            </button>
          </div>

          <div className="trip-lines" data-testid="trip-excursion-lines">
            <p className="trip-lines-title">Planned excursions</p>
            {excursions.map((x) => (
              <div key={x.key} className="trip-line is-excursion">
                <input
                  type="text"
                  value={x.name}
                  onChange={editRow(setExcursions, x.key, "name")}
                  placeholder="Excursion"
                  aria-label="Excursion"
                  maxLength={200}
                />
                <input
                  type="text"
                  value={x.port}
                  onChange={editRow(setExcursions, x.key, "port")}
                  placeholder="Port / place"
                  aria-label="Port"
                  maxLength={200}
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={x.listPrice}
                  onChange={editRow(setExcursions, x.key, "listPrice")}
                  placeholder="Price"
                  aria-label="List price"
                  className="trip-amount"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={x.discount}
                  onChange={editRow(setExcursions, x.key, "discount")}
                  placeholder="Discount"
                  aria-label="Discount"
                  className="trip-amount"
                />
                <input
                  type="text"
                  value={x.duration}
                  onChange={editRow(setExcursions, x.key, "duration")}
                  placeholder="Length"
                  aria-label="Duration"
                  maxLength={40}
                  className="trip-amount"
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() =>
                    setExcursions((l) => l.filter((r) => r.key !== x.key))
                  }
                  aria-label={x.name ? `Remove excursion ${x.name}` : 'Remove this excursion'}
                >
                  <CloseIcon size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => setExcursions((l) => [...l, blankExcursion()])}
            >
              <PlusIcon size={14} /> Add excursion
            </button>
          </div>
          <p className="field-hint" data-testid="trip-form-estimate">
            Estimated cost: {money(Math.round(estimate * 100) / 100)}
            {parseAmount(f.budget) > 0 &&
              ` · ${parseAmount(f.budget) - estimate >= 0 ? "left" : "over"}: ${money(Math.abs(Math.round((parseAmount(f.budget) - estimate) * 100) / 100))}`}
          </p>
        </fieldset>

        <label className="field">
          <span className="field-label">Next step (optional)</span>
          <input
            type="text"
            value={f.nextStep}
            onChange={set("nextStep")}
            maxLength={200}
            placeholder="e.g. Book the excursions"
          />
        </label>
        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea
            value={f.notes}
            onChange={set("notes")}
            rows={2}
            maxLength={2000}
          />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button
              type="button"
              className="button button-danger-ghost form-delete"
              onClick={onDelete}
            >
              Delete
            </button>
          )}
          <button
            type="button"
            className="button button-ghost"
            onClick={onClose}
          >
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? "Save" : "Add trip"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Bucket list ----------

/** A progress ring (for the Bucket List): the percent in the middle. */
function Ring({ pct, size = 58, stroke = 6, className = "" }) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  return (
    <svg
      className={`bucket-ring ${className}`}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
    >
      <circle className="bucket-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
      {pct > 0 && (
        <circle
          className="bucket-ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(len * Math.min(pct, 100)) / 100} ${len}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
      <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle" fontSize={size / 4.2}>
        {pct}%
      </text>
    </svg>
  );
}

const monthYear = (key) => fmt(key, { month: "short", year: "numeric" });

/** Step 70: a navy summary, then one card ("room") per category with its own ring. */
function BucketTab({ items, onEdit, onToggle, onAdd }) {
  const s = bucketSummary(items);
  const h = bucketHeadline(items);
  const line = [
    h.latest && `Latest: ${h.latest.title} (${monthYear(h.latest.doneOn)})`,
    h.next && `next up: ${h.next.title} (high priority)`,
  ].filter(Boolean);
  return (
    <>
      <section className="bucket-hero" aria-label="Bucket list at a glance" data-testid="bucket-hero">
        <span className="bucket-hero-ring" data-testid="stat-bucket-percent">
          <Ring pct={s.percent} size={96} stroke={9} />
        </span>
        <div className="bucket-hero-text">
          <p className="bucket-hero-eyebrow">Your bucket list</p>
          <h2 className="bucket-hero-title" data-testid="bucket-hero-title">
            {s.total === 0
              ? "Nothing on your list yet"
              : s.done === s.total
                ? `All ${plural(s.total, "goal")} crossed off`
                : `${plural(s.done, "goal")} crossed off, ${s.total - s.done} to go`}
          </h2>
          {line.length > 0 && (
            <p className="bucket-hero-line" data-testid="bucket-hero-line">
              {line.join(" · ")}
            </p>
          )}
        </div>
        <dl className="bucket-hero-stats">
          <div data-testid="stat-bucket-progress">
            <dt>in progress</dt>
            <dd>{s.inProgress}</dd>
          </div>
          <div data-testid="stat-bucket-high">
            <dt>high priority</dt>
            <dd>{h.highOpen}</dd>
          </div>
        </dl>
      </section>
      {items.length === 0 && (
        <p className="empty-state">
          No goals yet. Add experiences, places and milestones you want to
          reach.
        </p>
      )}
      <div className="bucket-rooms">
        {groupBucket(items).map((g, gi) => {
          const done = g.items.filter((i) => i.status === "done").length;
          const pct = Math.round((done / g.items.length) * 100);
          return (
            <section
              key={g.name}
              className={`dash-card bucket-room is-c${gi % 5}`}
              aria-label={g.name}
              data-testid="bucket-group"
            >
              <header className="bucket-room-head">
                <Ring pct={pct} />
                <div className="bucket-room-title">
                  <h2>{g.name}</h2>
                  <span className="section-count" data-testid="bucket-group-count">
                    {done} of {g.items.length} done
                  </span>
                </div>
              </header>
              <ul className="bucket-room-list">
                {g.items.map((item) => (
                  <li
                    key={item.id}
                    className={`bucket-row ${item.status === "done" ? "is-done" : ""}`}
                    data-testid="bucket-row"
                  >
                    <input
                      type="checkbox"
                      className="bucket-check"
                      checked={item.status === "done"}
                      onChange={() => onToggle(item.id)}
                      aria-label={`Done: ${item.title}`}
                    />
                    <span className="bucket-row-name">
                      <button
                        type="button"
                        className="bill-name"
                        onClick={() => onEdit(item)}
                      >
                        {item.title}
                      </button>
                      {item.location && <span className="bucket-row-place">{item.location}</span>}
                    </span>
                    {item.status === "done" ? (
                      item.doneOn && <span className="bucket-row-when">{monthYear(item.doneOn)}</span>
                    ) : item.status === "in-progress" ? (
                      <span className="chip-tag is-soon">In progress</span>
                    ) : item.priority === "high" ? (
                      <span className="chip-tag is-bad">High</span>
                    ) : null}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="bucket-room-add"
                onClick={() => onAdd(g.name === "Other" ? "" : g.name)}
              >
                + Add to {g.name}
              </button>
            </section>
          );
        })}
        <button type="button" className="bucket-room-new" onClick={() => onAdd("")}>
          <span>+ New category</span>
          <small>Type any category when you add a goal</small>
        </button>
      </div>
    </>
  );
}

function BucketForm({ item, category = "", today, onSave, onDelete, onClose }) {
  const editing = Boolean(item);
  const [f, setF] = useState(() => ({
    title: item?.title ?? "",
    category: item?.category ?? category,
    priority: item?.priority ?? "medium",
    status: item?.status ?? "not-started",
    location: item?.location ?? "",
    doneOn: item?.doneOn ?? "",
    notes: item?.notes ?? "",
  }));
  const [error, setError] = useState("");
  const set = (key) => (e) => {
    const value = e.target.value;
    setF((old) => ({
      ...old,
      [key]: value,
      ...(key === "status" && value === "done" && !old.doneOn
        ? { doneOn: today }
        : {}),
    }));
    setError("");
  };
  const submit = (e) => {
    e.preventDefault();
    if (!f.title.trim()) return setError("Please give the goal a name.");
    onSave({ ...f, doneOn: f.doneOn || null });
  };
  return (
    <Modal
      title={editing ? "Edit goal" : "New bucket list goal"}
      onClose={onClose}
      labelledBy="bucket-form-title"
    >
      <form
        onSubmit={submit}
        className="task-form"
        noValidate
        data-testid="bucket-form"
      >
        <label className="field">
          <span className="field-label">Goal</span>
          <input
            type="text"
            value={f.title}
            onChange={set("title")}
            maxLength={200}
            placeholder="e.g. Ride in a hot air balloon"
            autoFocus={wideScreen()}
          />
        </label>
        <label className="field">
          <span className="field-label">Category (optional)</span>
          <input
            type="text"
            list="bucket-categories"
            value={f.category}
            onChange={set("category")}
            maxLength={60}
            aria-label="Category"
          />
          <datalist id="bucket-categories">
            {BUCKET_CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Priority</span>
            <select
              value={f.priority}
              onChange={set("priority")}
              aria-label="Priority"
            >
              {BUCKET_PRIORITIES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Status</span>
            <select
              value={f.status}
              onChange={set("status")}
              aria-label="Status"
            >
              {BUCKET_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Where (optional)</span>
            <input
              type="text"
              value={f.location}
              onChange={set("location")}
              maxLength={200}
              aria-label="Where"
            />
          </label>
          {f.status === "done" && (
            <label className="field">
              <span className="field-label">Date done</span>
              <input
                type="date"
                value={f.doneOn}
                onChange={set("doneOn")}
                aria-label="Date done"
              />
            </label>
          )}
        </div>
        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea
            value={f.notes}
            onChange={set("notes")}
            rows={2}
            maxLength={2000}
          />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button
              type="button"
              className="button button-danger-ghost form-delete"
              onClick={onDelete}
            >
              Delete
            </button>
          )}
          <button
            type="button"
            className="button button-ghost"
            onClick={onClose}
          >
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? "Save" : "Add goal"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Places ----------

/** Step 71: "what's left": the four U.S. regions (tap a state to mark it), then continents and countries. */
function PlacesTab({ places, actions }) {
  const s = placesSummary(places);
  const regions = regionProgress(places.states);
  const continents = continentCounts(places.countries);
  const [name, setName] = useState("");
  const [continent, setContinent] = useState(CONTINENTS[0]);
  const [territory, setTerritory] = useState(false);
  const [error, setError] = useState("");
  const add = (e) => {
    e.preventDefault();
    if (!name.trim()) return setError("Type a country name.");
    if (
      places.countries.some(
        (c) => c.name.toLowerCase() === name.trim().toLowerCase(),
      )
    )
      return setError(`${name.trim()} is already on your list.`);
    actions.addCountry({ name, continent, territory });
    setName("");
    setTerritory(false);
    setError("");
  };
  const stateButton = (st, been) => (
    <li key={st}>
      <button
        type="button"
        className={`place-state ${been ? "is-visited" : ""}`}
        aria-pressed={been}
        onClick={() => actions.toggleState(st)}
      >
        {st}
      </button>
    </li>
  );
  return (
    <div className="places-tab">
      <p className="places-intro" data-testid="places-intro">
        <span data-testid="stat-states">{s.states} of 50 states</span> ·{" "}
        <span data-testid="stat-countries">
          {s.countries} of {SOVEREIGN_COUNTRIES} countries
          {s.territories ? ` + ${plural(s.territories, "territory", "territories")}` : ""}
        </span>{" "}
        · <span data-testid="stat-continents">{s.continents.length} of 7 continents</span>. Tap a state to mark it
        visited, or tap it again to take it off.
      </p>
      <div className="places-regions" data-testid="places-states">
        {regions.map((r, i) => (
          <section
            key={r.name}
            className={`dash-card place-region is-r${i}`}
            aria-label={r.name}
            data-testid="place-region"
          >
            <header className="place-region-head">
              <Ring pct={r.percent} size={72} stroke={7} />
              <div>
                <h2>{r.name}</h2>
                <span className="section-count" data-testid="place-region-count">
                  {r.been.length} of {r.total} states
                </span>
              </div>
            </header>
            <p className="place-region-label">Been</p>
            {r.been.length ? (
              <ul className="place-states" data-testid="place-region-been">
                {r.been.map((st) => stateButton(st, true))}
              </ul>
            ) : (
              <p className="place-none">None yet</p>
            )}
            <p className="place-region-label">
              {r.left.length ? `Still to go · ${r.left.length}` : "Every state visited"}
            </p>
            {r.left.length > 0 && (
              <ul className="place-states" data-testid="place-region-left">
                {r.left.map((st) => stateButton(st, false))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <div className="places-world">
        <section className="dash-card" aria-labelledby="places-continents-title" data-testid="places-continents">
          <header className="dash-card-head">
            <h2 id="places-continents-title">Continents</h2>
            <span className="section-count">{s.continents.length} of 7</span>
          </header>
          <ul className="place-continents">
            {continents.map((c) => {
              const been = c.countries + c.territories > 0;
              return (
                <li key={c.name} className={been ? "is-on" : undefined} data-testid="place-continent">
                  <span className="place-continent-code" aria-hidden="true">{c.code}</span>
                  <span className="place-continent-name">{c.name}</span>
                  <span className="place-continent-count">
                    {been
                      ? [
                          c.countries && plural(c.countries, "country", "countries"),
                          c.territories && plural(c.territories, "territory", "territories"),
                        ]
                          .filter(Boolean)
                          .join(" + ")
                      : "still to go"}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="dash-card" aria-labelledby="places-countries-title" data-testid="places-countries">
          <header className="dash-card-head">
            <h2 id="places-countries-title">Countries</h2>
            <span className="section-count">
              {s.countries} of {SOVEREIGN_COUNTRIES}
              {s.territories ? ` · ${plural(s.territories, "territory", "territories")}` : ""}
            </span>
          </header>
          {places.countries.length > 0 ? (
            <ul className="place-chips">
              {places.countries.map((c) => (
                <li key={c.name} className="place-chip" data-testid="country-chip">
                  <span>
                    {c.name}
                    <span className="place-chip-sub">{c.territory ? "Territory" : c.continent}</span>
                  </span>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => actions.removeCountry(c.name)}
                    aria-label={`Remove ${c.name}`}
                  >
                    <CloseIcon size={12} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dash-empty">No countries yet. Add the first one below.</p>
          )}
          <form className="place-add" onSubmit={add} noValidate>
            <input
              type="text"
              value={name}
              onChange={(e) => (setName(e.target.value), setError(""))}
              placeholder="Country visited"
              aria-label="Country visited"
              maxLength={80}
            />
            <select
              value={continent}
              onChange={(e) => setContinent(e.target.value)}
              aria-label="Continent"
            >
              {CONTINENTS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={territory}
                onChange={(e) => setTerritory(e.target.checked)}
              />{" "}
              Territory
            </label>
            <button type="submit" className="button button-ghost button-small">
              <PlusIcon size={14} /> Add
            </button>
          </form>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------- Import ----------

/** Shows exactly what a travel file will do, before anything changes. */
export function TravelImportDialog({ plan, onCancel, onConfirm }) {
  const { trips, bucket, states, countries } = plan;
  const nothing =
    trips.add.length +
      trips.update.length +
      bucket.add.length +
      states.length +
      countries.length ===
    0;
  return (
    <Modal
      title="Import travel?"
      onClose={onCancel}
      width={600}
      labelledBy="travel-import-title"
    >
      <p className="modal-message">
        Nothing is removed. A trip with the same name is updated from the file
        (its name stays as you spelled it).
      </p>
      {nothing && (
        <p className="modal-message">
          Everything in this file is already in the app.
        </p>
      )}
      {(trips.add.length > 0 || trips.update.length > 0) && (
        <section className="import-group" data-testid="travel-import-trips">
          <h3 className="routine-group-title">Trips</h3>
          <ul className="import-list">
            {trips.update.map(({ entry, trip }) => (
              <li key={trip.id}>
                <span>Update: {trip.name}</span>
                <span className="import-detail">{describeTrip(entry)}</span>
              </li>
            ))}
            {trips.add.map((t) => (
              <li key={t.name}>
                <span>Add: {t.name}</span>
                <span className="import-detail">{describeTrip(t)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {bucket.add.length > 0 && (
        <section className="import-group" data-testid="travel-import-bucket">
          <h3 className="routine-group-title">
            Add {plural(bucket.add.length, "bucket list goal")}
          </h3>
          <p className="import-detail">
            {bucket.add.filter((b) => b.status === "done").length} already done:{" "}
            {bucket.add.map((b) => b.title).join(", ")}
          </p>
        </section>
      )}
      {bucket.skip.length > 0 && (
        <p className="modal-message">
          Already on your bucket list, so skipped: {bucket.skip.join(", ")}.
        </p>
      )}
      {(states.length > 0 || countries.length > 0) && (
        <section className="import-group" data-testid="travel-import-places">
          <h3 className="routine-group-title">Places visited</h3>
          {states.length > 0 && (
            <p className="import-detail">States: {states.join(", ")}</p>
          )}
          {countries.length > 0 && (
            <p className="import-detail">
              Countries &amp; territories:{" "}
              {countries.map((c) => c.name).join(", ")}
            </p>
          )}
        </section>
      )}
      <div className="modal-actions">
        <button
          type="button"
          className="button button-ghost"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="button button-primary"
          onClick={onConfirm}
          disabled={nothing}
        >
          Import travel
        </button>
      </div>
    </Modal>
  );
}

function describeTrip(t) {
  const m = tripMoney(t);
  return [
    tripDates(t),
    label(TRIP_STATUSES, t.status),
    t.budget !== null && `budget ${formatMoney(t.budget)}`,
    (t.costs.length || t.excursions.length) &&
      `estimated ${formatMoney(m.estimated)}`,
    t.finalCost !== null && `final ${formatMoney(t.finalCost)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
