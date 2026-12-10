// The Travel page (Step 44): Trips (with each trip's budget, cost lines and planned excursions,
// like the Trip Costs sheets) and Places you've been. Also the "Next trip" card and the import preview.
// Step 68: the bucket list moved to its own page (BucketListView, under Life). Its travel goals
// (a category that mentions travel) also show on Travel, in a "Travel goals" card.

import { useState } from "react";
import { formatLongDate, fromDateKey, todayKey } from "../lib/dates";
import { formatMoney, parseAmount } from "../lib/money";
import {
  BUCKET_CATEGORIES,
  BUCKET_PRIORITIES,
  BUCKET_STATUSES,
  CONTINENTS,
  SOVEREIGN_COUNTRIES,
  TRIP_STATUSES,
  US_STATES,
  bucketSummary,
  excursionCost,
  groupBucket,
  groupTrips,
  nextTrip,
  placesSummary,
  tripCountdown,
  tripDays,
  tripMoney,
  travelGoals,
} from "../lib/travel";
import { useNarrowScreen, wideScreen } from "../hooks/useNarrowScreen";
import { Stat } from "./Budget";
import { CloseIcon, PlusIcon } from "./Icons";
import { ConfirmDialog, Modal } from "./Modal";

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
export function TravelView({ travel, now, actions, onOpenBucket }) {
  const today = todayKey(now);
  const narrow = useNarrowScreen();
  const [tab, setTab] = useState("trips");
  const [tripForm, setTripForm] = useState(null); // null | {} | { trip }
  const [toDelete, setToDelete] = useState(null); // { kind, id, name }
  const next = nextTrip(travel.trips, today);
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

      <div className={narrow ? undefined : "budget-layout"}>
        <div className="budget-main">
          {tab === "trips" && (
            <TripsTab
              trips={travel.trips}
              today={today}
              onEdit={(trip) => setTripForm({ trip })}
            />
          )}
          {tab === "trips" && narrow && goalsCard}
          {tab === "places" && (
            <PlacesTab places={travel.places} actions={actions} />
          )}
        </div>
        {!narrow && (
          <aside className="budget-side" aria-label="Travel at a glance">
            <NextTripCard
              trip={next}
              today={today}
              bucket={travel.bucket}
              places={travel.places}
            />
            {goalsCard}
          </aside>
        )}
      </div>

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
      <BucketTab items={items} onEdit={(item) => setItemForm({ item })} onToggle={actions.toggleItem} />
      {itemForm && (
        <BucketForm
          item={itemForm.item}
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

function TripsTab({ trips, today, onEdit }) {
  const { upcoming, past } = groupTrips(trips);
  return (
    <>
      <section
        className="task-section"
        aria-labelledby="trips-upcoming-title"
        data-testid="trips-upcoming"
      >
        <h2 className="section-title" id="trips-upcoming-title">
          Planned <span className="section-count">{upcoming.length}</span>
        </h2>
        {upcoming.length === 0 ? (
          <p className="empty-state">
            No trips planned. Add one to track its dates, budget and costs.
          </p>
        ) : (
          <div className="trip-list">
            {upcoming.map((t) => (
              <TripCard
                key={t.id}
                trip={t}
                today={today}
                onEdit={() => onEdit(t)}
              />
            ))}
          </div>
        )}
      </section>
      {past.length > 0 && (
        <section
          className="task-section"
          aria-labelledby="trips-past-title"
          data-testid="trips-past"
        >
          <h2 className="section-title" id="trips-past-title">
            Past <span className="section-count">{past.length}</span>
          </h2>
          <div className="trip-list">
            {past.map((t) => (
              <TripCard
                key={t.id}
                trip={t}
                today={today}
                onEdit={() => onEdit(t)}
              />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** Budget, what's planned and what's left; once the final cost is in, that instead. */
function TripMoneyLine({ trip }) {
  const m = tripMoney(trip);
  if (trip.budget === null && m.estimated === 0 && m.final === null)
    return null;
  const spent = m.final ?? m.estimated;
  const left = m.final !== null ? m.leftAtFinal : m.left;
  const pct = trip.budget ? Math.min(100, (spent / trip.budget) * 100) : 0;
  const over = left !== null && left < 0;
  return (
    <div className="trip-money" data-testid="trip-money">
      <dl className="trip-figures">
        <div>
          <dt>Budget</dt>
          <dd>{trip.budget === null ? "—" : money(trip.budget)}</dd>
        </div>
        <div>
          <dt>{m.final !== null ? "Final cost" : "Estimated"}</dt>
          <dd>{money(spent)}</dd>
        </div>
        {left !== null && (
          <div>
            <dt>{over ? "Over budget" : "Left in budget"}</dt>
            <dd className={over ? "tone-danger" : "tone-success"}>
              {money(Math.abs(left))}
            </dd>
          </div>
        )}
      </dl>
      {trip.budget ? (
        <span
          className={`budget-meter is-${over ? "over" : "ok"}`}
          aria-hidden="true"
        >
          <span style={{ width: `${pct}%` }} />
        </span>
      ) : null}
    </div>
  );
}

function TripCard({ trip, today, onEdit }) {
  const status = tripCountdown(trip, today);
  const days = tripDays(trip);
  const m = tripMoney(trip);
  return (
    <article
      className={`card trip-card is-${status.key}`}
      data-testid="trip-card"
    >
      <header className="trip-head">
        <div className="trip-name-block">
          <button type="button" className="trip-name" onClick={onEdit}>
            {trip.name}
          </button>
          <p className="trip-sub">
            {[trip.destination, tripDates(trip), days && plural(days, "day")]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="trip-chips">
          <span className="trip-status">
            {label(TRIP_STATUSES, trip.status)}
          </span>
          {!["done", "cancelled", "no-date"].includes(status.key) && (
            <span
              className={`date-countdown is-${status.key === "soon" || status.key === "now" ? "soon" : status.key === "past" ? "overdue" : "later"}`}
              data-testid="trip-countdown"
            >
              {status.label}
            </span>
          )}
        </div>
      </header>
      <TripMoneyLine trip={trip} />
      {trip.nextStep && trip.status !== "completed" && (
        <p className="trip-next">
          <strong>Next step:</strong> {trip.nextStep}
        </p>
      )}
      {(trip.costs.length > 0 || trip.excursions.length > 0) && (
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
                      {plural(trip.excursions.length, "planned excursion")},
                      below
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
              <table
                className="bill-table trip-table"
                data-testid="trip-excursions"
              >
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
                      {m.excursions.discount
                        ? `−${money(m.excursions.discount)}`
                        : "—"}
                    </td>
                    <td className="num">{money(m.excursions.cost)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </details>
      )}
      {trip.notes && <p className="trip-notes">{trip.notes}</p>}
    </article>
  );
}

/** Side card (computer) and the Dashboard card: the next trip, the bucket list and places. */
export function NextTripCard({
  trip,
  today,
  bucket,
  places,
  dashboard = false,
}) {
  const status = trip ? tripCountdown(trip, today) : null;
  const m = trip ? tripMoney(trip) : null;
  const b = bucketSummary(travelGoals(bucket));
  const p = placesSummary(places);
  return (
    <section
      className={dashboard ? undefined : "dash-card budget-side-card"}
      aria-label="Next trip"
      data-testid={dashboard ? undefined : "next-trip-card"}
    >
      {!dashboard && (
        <header className="dash-card-head">
          <h2>Next trip</h2>
        </header>
      )}
      {trip ? (
        <div className="dash-hero">
          <span className="dash-hero-label">{trip.name}</span>
          <span className="dash-hero-value" data-testid="next-trip-countdown">
            {status.label}
          </span>
          <span className="dash-hero-caption">{tripDates(trip)}</span>
        </div>
      ) : (
        <p className="dash-empty">No trip planned with dates.</p>
      )}
      <dl className="finance-facts">
        {trip && trip.budget !== null && (
          <div className="finance-fact" data-testid="stat-trip-left">
            <dt>{m.left < 0 ? "Over budget" : "Left in budget"}</dt>
            <dd className={m.left < 0 ? "tone-danger" : undefined}>
              {money(Math.abs(m.left))}{" "}
              <span className="health-change">
                of {formatMoney(trip.budget, { whole: true })}
              </span>
            </dd>
          </div>
        )}
        <div className="finance-fact" data-testid="stat-bucket">
          <dt>Travel goals</dt>
          <dd>
            {b.done} of {b.total} done{b.total ? ` (${b.percent}%)` : ""}
          </dd>
        </div>
        <div className="finance-fact" data-testid="stat-places">
          <dt>Places</dt>
          <dd>
            {p.states} of 50 states ·{" "}
            {plural(p.countries, "country", "countries")} ·{" "}
            {p.continents.length} of 7 continents
          </dd>
        </div>
      </dl>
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

function BucketTab({ items, onEdit, onToggle }) {
  const s = bucketSummary(items);
  return (
    <>
      <section className="bill-stats bucket-stats" aria-label="Bucket list at a glance">
        <Stat label="Goals" value={s.total} testId="stat-bucket-total" />
        <Stat
          label="Done"
          value={s.done}
          tone="success"
          testId="stat-bucket-done"
        />
        <Stat
          label="In progress"
          value={s.inProgress}
          testId="stat-bucket-progress"
        />
        <Stat
          label="Complete"
          value={`${s.percent}%`}
          testId="stat-bucket-percent"
        />
      </section>
      {items.length === 0 ? (
        <p className="empty-state">
          No goals yet. Add experiences, places and milestones you want to
          reach.
        </p>
      ) : (
        groupBucket(items).map((g) => (
          <section
            key={g.name}
            className="task-section"
            aria-label={g.name}
            data-testid="bucket-group"
          >
            <h2 className="section-title">
              {g.name} <span className="section-count">{g.items.length}</span>
            </h2>
            <div className="bill-table-wrap">
              <ul className="bill-list">
                {g.items.map((item) => (
                  <li
                    key={item.id}
                    className={`bill-row bucket-row ${item.status === "done" ? "is-paid" : ""}`}
                    data-testid="bucket-row"
                  >
                    <input
                      type="checkbox"
                      className="bucket-check"
                      checked={item.status === "done"}
                      onChange={() => onToggle(item.id)}
                      aria-label={`Done: ${item.title}`}
                    />
                    <span className="sub-name">
                      <button
                        type="button"
                        className="bill-name"
                        onClick={() => onEdit(item)}
                      >
                        {item.title}
                      </button>
                      <span className="sub-detail">
                        {[
                          item.status === "in-progress" && "In progress",
                          item.location,
                          item.doneOn &&
                            `Done ${fmt(item.doneOn, { month: "short", day: "numeric", year: "numeric" })}`,
                          item.notes,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className={`bucket-priority is-${item.priority}`}>
                      {label(BUCKET_PRIORITIES, item.priority)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))
      )}
    </>
  );
}

function BucketForm({ item, today, onSave, onDelete, onClose }) {
  const editing = Boolean(item);
  const [f, setF] = useState(() => ({
    title: item?.title ?? "",
    category: item?.category ?? "",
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

function PlacesTab({ places, actions }) {
  const s = placesSummary(places);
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
  return (
    <>
      <section className="bill-stats" aria-label="Places at a glance">
        <Stat
          label="U.S. states"
          value={`${s.states} of 50`}
          testId="stat-states"
        />
        <Stat
          label="Countries"
          value={`${s.countries} of ${SOVEREIGN_COUNTRIES}`}
          testId="stat-countries"
        />
        <Stat
          label="Continents"
          value={`${s.continents.length} of 7`}
          testId="stat-continents"
        />
      </section>

      <section
        className="task-section"
        aria-labelledby="places-countries-title"
        data-testid="places-countries"
      >
        <h2 className="section-title" id="places-countries-title">
          Countries &amp; territories{" "}
          <span className="section-count">{places.countries.length}</span>
        </h2>
        <p className="card-text">
          {s.continents.length
            ? `Continents: ${s.continents.join(", ")}.`
            : "No countries yet."}
          {s.territories
            ? ` Territories (like the Cayman Islands) count as places, not countries: ${s.territories}.`
            : ""}
        </p>
        {places.countries.length > 0 && (
          <ul className="place-chips">
            {places.countries.map((c) => (
              <li
                key={c.name}
                className="place-chip"
                data-testid="country-chip"
              >
                <span>
                  {c.name}
                  <span className="place-chip-sub">
                    {c.territory ? `${c.continent} · territory` : c.continent}
                  </span>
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

      <section
        className="task-section"
        aria-labelledby="places-states-title"
        data-testid="places-states"
      >
        <h2 className="section-title" id="places-states-title">
          U.S. states <span className="section-count">{s.states}</span>
        </h2>
        <p className="card-text">Tap a state to mark it visited (or not).</p>
        <div className="state-grid">
          {US_STATES.map((st) => (
            <button
              key={st}
              type="button"
              className={`state-chip ${places.states.includes(st) ? "is-visited" : ""}`}
              aria-pressed={places.states.includes(st)}
              onClick={() => actions.toggleState(st)}
            >
              {st}
            </button>
          ))}
        </div>
      </section>
    </>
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
