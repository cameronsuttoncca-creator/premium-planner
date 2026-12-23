// The Travel page (Step 44): Trips (with each trip's budget, cost lines and planned excursions,
// like the Trip Costs sheets) and Places you've been. Also the "Next trip" card and the import preview.
// Step 71: the Places tab shows the four U.S. regions (been / still to go), continents and countries.
// Step 70: the Bucket List page has a navy summary and one card ("room") per category, each with a ring.
// Step 69: the Trips tab is laid out like a passport (passport card, country stamps and travel goals
// on the left; an itinerary and "Been there" on the right). The old "Next trip" side card is gone.
// Step 99: on a phone, Travel is TR1 "next trip first" and the Bucket List is BK1 "categories as rows".
// Step 174: the computer's Travel (TV1) and Bucket List (BK1) follow the shared page pattern: headline, figure
// strip, one main column and a side column. The passport card, stamp drawings and category rings are gone.
// Step 68: the bucket list moved to its own page (BucketListView, under Life). Its travel goals
// (a category that mentions travel) also show on Travel, in a "Travel goals" card.

import { useEffect, useState } from "react";
import { formatLongDate, fromDateKey, todayKey } from "../lib/dates";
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
  US_REGIONS,
  bucketCategoryRows,
  bucketHeadline,
  bucketSummary,
  bucketUpNext,
  otherTrips,
  groupBucket,
  groupTrips,
  nextTrip,
  placesSummary,
  placeLinks,
  regionOf,
  US_STATES,
  tripCostBar,
  tripCountdown,
  tripDays,
  tripMoney,
  travelGoals,
  travelYear,
} from "../lib/travel";
import { useBack } from "../hooks/useBack";
import { useNarrowScreen, wideScreen } from "../hooks/useNarrowScreen";
import { CloseIcon, PlusIcon } from "./Icons";
import { ConfirmDialog, Modal } from "./Modal";
import { ItineraryView } from "./Itinerary";
import { makeId } from "../lib/tasks";
import { PhoneRow, Rows, GroupTitle } from "./MoneyPhone";
import { tripSpent, tripSuggestions, txKey } from "../lib/tripSpending";
import { ExperiencesTab, JournalTab, LogDialogs, LoggedPlaces, PhoneExperiences, PhoneJournal, PlaceLog, PlaceLogModal, Score, TripToLogPanel } from "./TravelLog";
import { journal, journalDraft, loggedCounts, whenLabel } from "../lib/travelLog";

const fmt = (key, options) =>
  fromDateKey(key).toLocaleDateString(undefined, options);
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const money = (n) => formatMoney(n);
const usd = (n) => formatMoney(n, { whole: true }); // Step 99: whole dollars on the phone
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

// Meridian: Travel has ONE row of tabs, its own. The last one, Someday, is the bucket list page (the `bucket`
// view), which shows this same row with Someday on and comes back here for the others.
const TABS = [
  { id: "trips", label: "Trips" },
  { id: "places", label: "Places" },
  { id: "journal", label: "Journal" },
  { id: "experiences", label: "Experiences" },
  { id: "someday", label: "Someday" },
];
// The tab Travel opens on when you come back from Someday (set by its switch; Trips otherwise).
let openOn = null;

function TravelTabs({ current, onPick }) {
  return (
    <nav className="section-tabs la-tabs" aria-label="Travel views">
      {TABS.map((t) => {
        const on = t.id === current;
        return (
          <button key={t.id} type="button" className={`section-tab ${on ? "is-active" : ""}`} aria-current={on ? "page" : undefined} onClick={() => onPick(t.id)}>
            <span className="tab-label">{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** `actions`: { addTrip, editTrip, deleteTrip, toggleItem, toggleState, addCountry, removeCountry } */
export function TravelView({ travel, now, actions, onOpenBucket, google, startAdding = false, transactions = [] }) {
  const today = todayKey(now);
  // Step 129: real spending from Transactions, linked to trips.
  const spend = {
    transactions,
    trips: travel.trips,
    link: (key, id) => actions.linkSpending?.(key, id),
    dismiss: (key, id) => actions.dismissSpending?.(key, id),
  };
  const narrow = useNarrowScreen();
  const [tab, setTab] = useState(() => (wideScreen() && openOn) || "trips");
  useEffect(() => {
    openOn = null;
  }, []);
  const pickTab = (id) => (id === "someday" ? onOpenBucket() : setTab(id));
  const [placesStart, setPlacesStart] = useState(null); // Step 108: which list the phone's Places opens on
  const [tripForm, setTripForm] = useState(startAdding ? {} : null); // null | {} | { trip }
  const [toDelete, setToDelete] = useState(null); // { kind, id, name }
  const [itineraryId, setItineraryId] = useState(null); // Step 86: the trip whose itinerary is open
  const [logEdit, setLogEdit] = useState(null); // Step 131: { kind: 'stop' | 'experience', item }
  const [logPlace, setLogPlace] = useState(null); // Step 131: a place page { kind, name }
  const [logOffer, setLogOffer] = useState(null); // Batch 2: a trip just completed, offered to the Journal
  const logEls = (
    <>
      <LogDialogs travel={travel} edit={logEdit} setEdit={setLogEdit} actions={actions} />
      {logOffer && (
        <TripToLogPanel
          trip={logOffer}
          draft={journalDraft(travel, logOffer)}
          onAdd={(stop, exps) => {
            actions.addTripToLog(stop, exps);
            setLogOffer(null);
            setTab("journal");
          }}
          onClose={() => setLogOffer(null)}
        />
      )}
      {logPlace && (
        <PlaceLogModal
          travel={travel}
          place={logPlace}
          onClose={() => setLogPlace(null)}
          onPlan={(t) => (setLogPlace(null), setItineraryId(t.id))}
        />
      )}
    </>
  );
  const editStop = (item) => setLogEdit({ kind: "stop", item });
  const editExperience = (item) => setLogEdit({ kind: "experience", item });
  const next = nextTrip(travel.trips, today);
  const itineraryTrip = itineraryId && travel.trips.find((t) => t.id === itineraryId);
  // Step 181: the phone's Back button does the same as the ‹ links.
  useBack(narrow && tab !== "trips", () => setTab("trips"));
  useBack(Boolean(itineraryTrip), () => setItineraryId(null));
  const tripFormEl = tripForm && (
    <TripForm
      trip={tripForm.trip}
      onClose={() => setTripForm(null)}
      onSave={(fields) => {
        if (tripForm.trip) {
          actions.editTrip(tripForm.trip.id, fields);
          // Batch 2 (item 9): completing a trip offers to add it to the Journal (once).
          const t = { ...tripForm.trip, ...fields };
          if (fields.status === "completed" && tripForm.trip.status !== "completed" && actions.addTripToLog && journalDraft(travel, t)) setLogOffer(t);
        } else {
          // Step 88: a new trip opens its trip plan, where its details are filled in.
          const id = makeId();
          actions.addTrip({ ...fields, id });
          setItineraryId(id);
        }
        setTripForm(null);
      }}
      onDelete={() => {
        setToDelete({ kind: "trip", id: tripForm.trip.id, name: tripForm.trip.name });
        setTripForm(null);
      }}
    />
  );
  const deleteEl = toDelete && (
    <ConfirmDialog
      title="Delete this trip?"
      message={`"${toDelete.name}" will be deleted, with its trip plan, costs and activities. This can't be undone.`}
      onCancel={() => setToDelete(null)}
      onConfirm={() => {
        actions.deleteTrip(toDelete.id);
        if (toDelete.id === itineraryId) setItineraryId(null);
        setToDelete(null);
      }}
    />
  );
  if (itineraryTrip) {
    // The trip's own page: what was spent on it (from Transactions) sits under Costs.
    const sp = tripSpent(itineraryTrip, transactions);
    const sugg = tripSuggestions(itineraryTrip, transactions, travel.trips);
    const note = [sp.items.length > 0 && `${money(sp.spent)} spent so far`, sugg.length > 0 && `${plural(sugg.length, "transaction")} might be for this trip`].filter(Boolean).join(" · ");
    return (
      <>
        <ItineraryView
          trip={itineraryTrip}
          actions={actions}
          google={google}
          now={now}
          today={today}
          spending={sp.items.length || sugg.length ? <TripSpending trip={itineraryTrip} spend={spend} /> : null}
          spendingNote={note || null}
          onBack={() => setItineraryId(null)}
          onEditTrip={() => setTripForm({ trip: itineraryTrip })}
        />
        {tripFormEl}
        {deleteEl}
        {logEls}
      </>
    );
  }

  if (!narrow)
    return (
      <div className="view travel-view is-wide la-page la-travel">
        <header className="la-head">
          <div className="la-head-main">
            <p className="la-crumb">
              <span>Life</span>
              <span aria-hidden="true">/</span>
              <span>Travel</span>
            </p>
            <h1 data-testid="travel-subtitle">{next ? `Next trip: ${next.name}, ${tripCountdown(next, today).label.toLowerCase()}` : "Where to next?"}</h1>
          </div>
          <div className="la-head-actions">
            {tab === "places" && (
              <button type="button" className="la-btn" onClick={() => editStop({})}>
                Log a past trip
              </button>
            )}
            {(tab === "trips" || tab === "places") && (
              <button type="button" className="la-btn is-primary" onClick={() => setTripForm({})}>
                New trip
              </button>
            )}
            {tab === "journal" && (
              <button type="button" className="la-btn is-primary" onClick={() => editStop({})}>
                Log a past trip
              </button>
            )}
            {tab === "experiences" && (
              <button type="button" className="la-btn is-primary" onClick={() => editExperience({})}>
                Add an experience
              </button>
            )}
          </div>
        </header>
        <TravelTabs current={tab} onPick={pickTab} />

        {tab === "journal" ? (
          <JournalTab travel={travel} onAddStop={editStop} onEditStop={editStop} onEditExperience={editExperience} onPlace={setLogPlace} />
        ) : tab === "experiences" ? (
          <ExperiencesTab
            experiences={travel.experiences}
            onAdd={() => editExperience({})}
            onEdit={editExperience}
            onToggleFavorite={(e) => actions.editExperience(e.id, { favorite: !e.favorite })}
          />
        ) : tab === "places" ? (
          <PlacesTab travel={travel} actions={actions} onPlace={setLogPlace} onTab={setTab} onAddStop={() => editStop({})} />
        ) : (
          <TripsTab
            travel={travel}
            today={today}
            spend={spend}
            onEdit={(trip) => setTripForm({ trip })}
            onItinerary={(trip) => setItineraryId(trip.id)}
            onNew={() => setTripForm({})}
            onTab={setTab}
            onOpenBucket={onOpenBucket}
          />
        )}

        {tripFormEl}
        {deleteEl}
        {logEls}
      </div>
    );

  // The phone (Step 99 and after): unchanged.
  return (
    <div className="view travel-view">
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
          <button type="button" className="button button-primary fab" onClick={() => setTripForm({})}>
            <PlusIcon size={16} /> <span className="fab-label">Add trip</span>
          </button>
        )}
      </header>

      {tab === "journal" ? (
        <PhoneJournal travel={travel} onAddStop={editStop} onEditStop={editStop} onEditExperience={editExperience} onBack={() => setTab("trips")} />
      ) : tab === "experiences" ? (
        <PhoneExperiences experiences={travel.experiences} onAdd={() => editExperience({})} onEdit={editExperience} onBack={() => setTab("trips")} />
      ) : tab === "places" ? (
        <PhonePlaces
          key={placesStart ?? "home"}
          travel={travel}
          actions={actions}
          start={placesStart}
          onExit={() => setTab("trips")}
          onPlan={(trip) => setItineraryId(trip.id)}
        />
      ) : (
        <PhoneTravel
          travel={travel}
          today={today}
          next={next}
          spend={spend}
          onPlan={(trip) => setItineraryId(trip.id)}
          onNew={() => setTripForm({})}
          onPlaces={(list = null) => {
            setPlacesStart(list);
            setTab("places");
          }}
          onToggleGoal={actions.toggleItem}
          onOpenBucket={onOpenBucket}
          onLog={setTab}
        />
      )}

      {tripFormEl}
      {deleteEl}
      {logEls}
    </div>
  );
}

/** Step 68: the Bucket List page (under Life): every goal, grouped by category. */
export function BucketListView({ items, now, actions, onOpenTravel }) {
  const today = todayKey(now);
  const narrow = useNarrowScreen();
  const [itemForm, setItemForm] = useState(null); // null | {} | { item }
  const [toDelete, setToDelete] = useState(null); // { id, name }
  return (
    <div className={`view bucket-view ${narrow ? "" : "is-wide la-page la-bucket"}`}>
      {narrow ? (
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
      ) : (
        <>
          <header className="la-head">
            <div className="la-head-main">
              <p className="la-crumb">
                <span>Life</span>
                <span aria-hidden="true">/</span>
                <span>Travel</span>
              </p>
              <h1 data-testid="bucket-hero-title">{bucketTitle(items)}</h1>
              <p className="la-head-sub" data-testid="bucket-summary">
                {bucketSentence(items)}
              </p>
            </div>
            <div className="la-head-actions">
              <button type="button" className="la-btn is-quiet" onClick={() => setItemForm({ category: "" })} title="Type any category when you add a goal">
                New category
              </button>
              <button type="button" className="la-btn is-primary" onClick={() => setItemForm({})}>
                Add a goal
              </button>
            </div>
          </header>
          <TravelTabs
            current="someday"
            onPick={(id) => {
              if (id === "someday") return;
              openOn = id;
              onOpenTravel?.();
            }}
          />
        </>
      )}
      {narrow ? (
        <PhoneBucket
          items={items}
          onEdit={(item) => setItemForm({ item })}
          onToggle={actions.toggleItem}
          onAdd={(category) => setItemForm(category ? { category } : {})}
        />
      ) : (
        <SomedayList
          items={items}
          onEdit={(item) => setItemForm({ item })}
          onToggle={actions.toggleItem}
          onAdd={(category) => setItemForm({ category })}
          onQuickAdd={(title) => actions.addItem({ title, category: "", priority: "medium", status: "not-started", location: "", doneOn: null, notes: "" })}
        />
      )}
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

// ---------- Phone (Step 99) ----------

/** TR1: the next trip in a rounded navy card, then other trips, Places as three numbers, travel goals. */
function PhoneTravel({ travel, today, next, spend, onPlan, onNew, onPlaces, onToggleGoal, onOpenBucket, onLog }) {
  const [spendingFor, setSpendingFor] = useState(null);
  const others = otherTrips(travel.trips, next);
  const p = placesSummary(travel.places);
  const goals = travelGoals(travel.bucket);
  const goalsDone = goals.filter((g) => g.status === "done").length;
  const openGoals = goals.filter((g) => g.status !== "done").slice(0, 3);
  const nextSpent = next ? tripSpent(next, spend.transactions) : null;
  const nextSugg = next ? tripSuggestions(next, spend.transactions, spend.trips) : [];
  const bar = next && tripCostBar(next, nextSpent.spent);
  const whole = bar ? Math.max(bar.budget ?? 0, bar.total) || 1 : 1;
  return (
    <div className="travel-phone">
      {spendingFor && (
        <SpendingModal trip={spend.trips.find((t) => t.id === spendingFor)} spend={spend} onClose={() => setSpendingFor(null)} />
      )}
      {next ? (
        <section className="phone-summary trip-phone-next" aria-label="Next trip" data-testid="trip-phone-next">
          <span className="phone-eyebrow">Next trip · {tripCountdown(next, today).label.toLowerCase()}</span>
          <h2 className="trip-phone-name">{next.name}</h2>
          <p className="phone-summary-line">
            {[tripDates(next), next.destination, label(TRIP_STATUSES, next.status)].filter(Boolean).join(" · ")}
          </p>
          {bar && (bar.total > 0 || bar.budget !== null) && (
            <>
              <div className="trip-phone-bar" aria-hidden="true">
                {bar.pieces.map((piece, i) => (
                  <span
                    key={`${piece.label}-${i}`}
                    className={`cost-piece ${piece.kind === "cost" ? `is-cost is-c${i % 4}` : `is-${piece.kind}`}`}
                    style={{ width: `${(piece.amount / whole) * 100}%` }}
                  />
                ))}
              </div>
              <p className="phone-summary-line" data-testid="trip-phone-money">
                {usd(bar.total)} planned{bar.budget !== null ? ` of ${usd(bar.budget)}` : ""}
                {bar.left !== null && bar.total > 0 && (
                  <b className={bar.left < 0 ? "trip-phone-over" : "trip-phone-left"}>
                    {" · "}
                    {bar.left < 0 ? `${usd(-bar.left)} over` : `${usd(bar.left)} left`}
                  </b>
                )}
              </p>
            </>
          )}
          {(nextSpent.spent !== 0 || nextSugg.length > 0) && (
            <button type="button" className="trip-phone-spent" onClick={() => setSpendingFor(next.id)} data-testid="trip-phone-spent">
              Spent so far <b>{usd(nextSpent.spent)}</b>
              {nextSugg.length > 0 && ` · ${nextSugg.length} might be for this trip`} ›
            </button>
          )}
          <button type="button" className="phone-gold-button" onClick={() => onPlan(next)}>
            Open trip plan →
          </button>
        </section>
      ) : (
        <section className="phone-summary" aria-label="Next trip" data-testid="trip-phone-next">
          <span className="phone-eyebrow">Next trip</span>
          <p className="phone-summary-line">No trip with dates yet. Add one, then plan it in its trip plan.</p>
          <button type="button" className="phone-gold-button" onClick={onNew}>
            + New trip
          </button>
        </section>
      )}

      <div className="phone-group-head">
        <GroupTitle>Trips</GroupTitle>
        <button type="button" className="text-button phone-group-link" onClick={onNew}>
          + New trip
        </button>
      </div>
      {others.length ? (
        <Rows label="Other trips" testId="trip-phone-rows">
          {others.map((t) => {
            const m = tripMoney(t, tripSpent(t, spend.transactions).spent);
            const total = m.final ?? m.estimated;
            const left = m.final !== null ? m.leftAtFinal : m.left;
            return (
              <PhoneRow
                key={t.id}
                title={t.name}
                sub={`${label(TRIP_STATUSES, t.status)} · ${t.startDate ? tripDates(t) : "no dates yet"}`}
                num={total > 0 ? usd(total) : null}
                numSub={left !== null && left < 0 && total > 0 ? `${usd(-left)} over` : null}
                numTone={left !== null && left < 0 && total > 0 ? "danger" : null}
                onClick={() => onPlan(t)}
                testId="trip-phone-row"
              />
            );
          })}
        </Rows>
      ) : (
        <p className="phone-empty">{next ? "No other trips." : "No trips yet."}</p>
      )}

      <GroupTitle>Travel Log</GroupTitle>
      <Rows label="Travel Log" testId="trip-phone-log">
        <PhoneRow
          title="Journal"
          sub="Past trips, places and ratings"
          num={new Set(travel.stops.map((s) => s.trip.toLowerCase())).size || null}
          onClick={() => onLog("journal")}
          testId="trip-phone-journal"
        />
        <PhoneRow
          title="Experiences"
          sub="Tours, meals and moments"
          num={travel.experiences.length || null}
          onClick={() => onLog("experiences")}
          testId="trip-phone-experiences"
        />
      </Rows>

      <div className="phone-group-head">
        <GroupTitle>Places</GroupTitle>
        <button type="button" className="text-button phone-group-link" onClick={() => onPlaces()}>
          Places ›
        </button>
      </div>
      <Rows label="Places" testId="trip-phone-places">
        <PhoneRow title="U.S. states" num={`${p.states} of 50`} onClick={() => onPlaces("states")} chevron={false} />
        <PhoneRow
          title="Countries"
          num={`${p.countries}${p.territories ? ` + ${plural(p.territories, "territory", "territories")}` : ""}`}
          onClick={() => onPlaces("countries")}
          chevron={false}
        />
        <PhoneRow title="Continents" num={`${p.continents.length} of 7`} onClick={() => onPlaces("continents")} chevron={false} />
      </Rows>

      <div className="phone-group-head">
        <GroupTitle>Travel goals</GroupTitle>
        <button type="button" className="text-button phone-group-link" onClick={onOpenBucket}>
          {goals.length ? `${goalsDone} of ${goals.length} done ›` : "Bucket List ›"}
        </button>
      </div>
      {openGoals.length ? (
        <ul className="phone-list phone-checks" aria-label="Travel goals" data-testid="travel-goals-card">
          {openGoals.map((g) => (
            <li key={g.id} className="phone-check" data-testid="travel-goal">
              <input type="checkbox" className="bucket-check" checked={false} onChange={() => onToggleGoal(g.id)} aria-label={`Done: ${g.title}`} />
              <span className="phone-check-title">{g.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="phone-empty" data-testid="travel-goals-card">
          {goals.length ? "Every travel goal is crossed off." : "No travel goals yet. Add one on the Bucket List."}
        </p>
      )}
    </div>
  );
}

/** BK1: a navy summary, one row per category (tap to see and tick its goals), and "Up next". */
function PhoneBucket({ items, onEdit, onToggle, onAdd }) {
  const s = bucketSummary(items);
  const h = bucketHeadline(items);
  const rows = bucketCategoryRows(items);
  const upNext = bucketUpNext(items);
  const [open, setOpen] = useState(null); // a category name
  const openItems = open ? groupBucket(items).find((g) => g.name === open)?.items ?? [] : [];
  const checkRow = (item, sub) => (
    <li key={item.id} className={`phone-check ${item.status === "done" ? "is-done" : ""}`} data-testid="bucket-phone-goal">
      <input
        type="checkbox"
        className="bucket-check"
        checked={item.status === "done"}
        onChange={() => onToggle(item.id)}
        aria-label={`Done: ${item.title}`}
      />
      <button type="button" className="phone-check-text" onClick={() => onEdit(item)}>
        <span className="phone-check-title">{item.title}</span>
        {sub && <span className="phone-check-sub">{sub}</span>}
      </button>
    </li>
  );
  const statusOf = (i) => (i.status === "in-progress" ? "In progress" : i.priority === "high" ? "High" : "");
  return (
    <div className="bucket-phone">
      <section className="phone-summary" aria-label="Bucket list at a glance" data-testid="bucket-hero">
        <span className="phone-eyebrow">Your bucket list</span>
        <p className="phone-big" data-testid="bucket-hero-title">
          {s.done} of {s.total} <span className="phone-big-unit">crossed off · {s.percent}%</span>
        </p>
        <div className="phone-progress" aria-hidden="true">
          <span style={{ width: `${s.percent}%` }} />
        </div>
        <p className="phone-summary-line" data-testid="bucket-hero-line">
          {s.total === 0
            ? "Nothing on your list yet."
            : [h.next && `Up next: ${h.next.title}`, s.inProgress > 0 && `${s.inProgress} in progress`].filter(Boolean).join(" · ") ||
              "Every goal is crossed off."}
        </p>
      </section>

      {rows.length > 0 && (
        <>
          <GroupTitle>Categories</GroupTitle>
          <ul className="phone-list" aria-label="Categories" data-testid="bucket-phone-categories">
            {rows.map((r) => (
              <li key={r.name}>
                <button type="button" className="phone-row bucket-phone-cat" onClick={() => setOpen(r.name)} data-testid="bucket-phone-category">
                  <Ring pct={r.percent} size={40} stroke={4} />
                  <span className="phone-row-text">
                    <span className="phone-row-title">{r.name}</span>
                    <span className="phone-row-sub">
                      {r.done} of {r.total}
                      {r.next && r.done < r.total ? ` · ${r.next} next` : ""}
                    </span>
                  </span>
                  <span className="phone-row-chevron" aria-hidden="true">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {upNext.length > 0 && (
        <>
          <div className="phone-group-head">
            <GroupTitle>Up next</GroupTitle>
            <span className="phone-group-note">High priority &amp; in progress</span>
          </div>
          <ul className="phone-list phone-checks" aria-label="Up next" data-testid="bucket-phone-next">
            {upNext.map((i) => checkRow(i, [i.category || "Other", statusOf(i)].filter(Boolean).join(" · ")))}
          </ul>
        </>
      )}

      <button type="button" className="button button-primary phone-wide-button" onClick={() => onAdd()}>
        <PlusIcon size={15} /> Add goal
      </button>

      {open && (
        <Modal title={open} onClose={() => setOpen(null)} labelledBy="bucket-cat-title">
          <ul className="phone-list phone-checks is-flat" aria-label={`${open} goals`}>
            {openItems.map((i) => checkRow(i, i.status === "done" ? (i.doneOn ? `Done ${monthYear(i.doneOn)}` : "Done") : statusOf(i)))}
          </ul>
          <button
            type="button"
            className="button button-ghost phone-wide-button"
            onClick={() => {
              const c = open;
              setOpen(null);
              onAdd(c === "Other" ? "" : c);
            }}
          >
            <PlusIcon size={15} /> Add a goal to {open}
          </button>
        </Modal>
      )}
    </div>
  );
}

// ---------- Trips ----------

/** A trip with no dates, costs or spending yet: one short row (Step 174). */
const isIdea = (trip, spend) => !trip.startDate && !trip.nextStep.trim() && tripCostBar(trip).total === 0 && trip.budget === null && !tripSpent(trip, spend.transactions).items.length;

const PAST_SHOWN = 6;

/**
 * Meridian (P-Travel-A): upcoming trips as calm cards (countdown, one money bar, the next step), ideas as short
 * rows, past trips as a compact list, and one line of figures for where you've been. A trip's costs, plan facts
 * and spending are on its own page ("Open plan").
 */
function TripsTab({ travel, today, spend, onEdit, onItinerary, onNew, onTab, onOpenBucket }) {
  const { upcoming, past } = groupTrips(travel.trips);
  const planned = upcoming.filter((t) => !isIdea(t, spend));
  const ideas = upcoming.filter((t) => isIdea(t, spend));
  const year = travelYear(travel.trips, today);
  const [allPast, setAllPast] = useState(false);
  const shownPast = allPast ? past : past.slice(0, PAST_SHOWN);
  return (
    <>
      <section className="la-upcoming" aria-label="Upcoming trips" data-testid="trips-upcoming">
        {upcoming.length === 0 ? (
          <div className="la-card la-empty-card">
            <p>No trips planned. Add one, then plan its dates, costs and activities in its trip plan.</p>
            <button type="button" className="la-btn" onClick={onNew}>
              Plan a trip
            </button>
          </div>
        ) : (
          <>
            {planned.length > 0 && (
              <div className="la-trip-grid">
                {planned.map((t) => (
                  <TripCard key={t.id} trip={t} today={today} spend={spend} onEdit={() => onEdit(t)} onItinerary={() => onItinerary(t)} />
                ))}
              </div>
            )}
            {ideas.length > 0 && (
              <section className="la-card is-flush la-ideas" aria-label="Ideas" data-testid="trip-ideas">
                <header className="la-card-head">
                  <h2>Ideas</h2>
                  <span className="la-sub">{plural(ideas.length, "trip")} with no dates yet</span>
                </header>
                <ul className="la-rows">
                  {ideas.map((t) => (
                    <IdeaRow key={t.id} trip={t} onEdit={() => onEdit(t)} onItinerary={() => onItinerary(t)} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </section>

      {past.length > 0 && (
        <section className="la-card is-flush la-past" aria-labelledby="trips-past-title" data-testid="trips-past">
          <header className="la-card-head">
            <h2 id="trips-past-title">Been there</h2>
            <span className="la-sub">
              {plural(past.length, "trip")}
              {year.completed > 0 ? ` · ${year.completed} this year` : ""}
            </span>
            <button type="button" className="la-link la-more" onClick={() => onTab("journal")}>
              Open Journal
            </button>
          </header>
          <ul className="la-rows">
            {shownPast.map((t) => (
              <PastRow key={t.id} trip={t} spend={spend} onEdit={() => onEdit(t)} onItinerary={() => onItinerary(t)} />
            ))}
          </ul>
          {past.length > PAST_SHOWN && (
            <button type="button" className="la-link la-show-all" onClick={() => setAllPast((v) => !v)}>
              {allPast ? "Show fewer" : `Show all ${past.length} trips`}
            </button>
          )}
        </section>
      )}

      <TravelStrip travel={travel} today={today} onPlaces={() => onTab("places")} onOpenBucket={onOpenBucket} />
    </>
  );
}

/** One upcoming trip (P-Travel-A): status and countdown on a tinted top, then its money as one bar and the next step. */
function TripCard({ trip, today, spend, onEdit, onItinerary }) {
  const status = tripCountdown(trip, today);
  const days = tripDays(trip);
  const sp = tripSpent(trip, spend.transactions);
  const sugg = tripSuggestions(trip, spend.transactions, spend.trips);
  const bar = tripCostBar(trip);
  // Real spending (linked transactions) once there is some; until then, what the plan adds up to.
  const spentMode = sp.items.length > 0;
  const figure = spentMode ? sp.spent : bar.total;
  const left = spentMode ? (trip.budget === null ? null : Math.round((trip.budget - sp.spent) * 100) / 100) : bar.left;
  const whole = Math.max(trip.budget ?? 0, figure) || 1;
  const hasMoney = spentMode || bar.total > 0 || trip.budget !== null;
  const over = left !== null && left < 0;
  const facts = [trip.startDate ? tripDates(trip) : "No dates yet", days && plural(days, "day"), trip.destination.trim(), trip.companions.trim() && `with ${trip.companions.trim()}`].filter(Boolean);
  return (
    <article className={`la-card is-flush la-trip-card is-${trip.status === "booked" ? "teal" : "violet"}`} data-testid="trip-card">
      <div className="la-trip-top">
        <div className="la-trip-top-row">
          <span className="la-chip is-plain">{label(TRIP_STATUSES, trip.status)}</span>
          <span className="la-trip-count" data-testid="trip-countdown">
            {status.key === "no-date" ? "" : status.label}
          </span>
        </div>
        <div>
          <h2 className="la-trip-name">{trip.name}</h2>
          <p className="la-trip-facts">{facts.join(" · ")}</p>
        </div>
      </div>
      <div className="la-trip-body">
        {hasMoney ? (
          <>
            <p className="la-money-line" data-testid="trip-money">
              <b data-testid={spentMode ? "trip-spent" : undefined}>{money(figure)}</b>
              <span>
                {spentMode ? "spent" : "planned"}
                {trip.budget !== null ? ` of ${money(trip.budget)} budget` : spentMode ? " so far" : " · no budget set"}
              </span>
              {left !== null && (figure > 0 || spentMode) && <em className={over ? "is-over" : ""}>{over ? `${money(-left)} over` : `${money(left)} left`}</em>}
            </p>
            <div className="la-bar" aria-hidden="true">
              <i className={over ? "is-over" : ""} style={{ width: `${Math.min(100, (Math.max(0, figure) / whole) * 100)}%` }} />
            </div>
          </>
        ) : (
          <p className="la-money-line is-empty" data-testid="trip-money">
            <span>No budget or costs yet</span>
          </p>
        )}
        {sugg.length > 0 && (
          <button type="button" className="la-link la-trip-sugg" onClick={onItinerary} data-testid="trip-maybe">
            {plural(sugg.length, "transaction")} might be for this trip
          </button>
        )}
        <div className="la-trip-foot">
          <div className="la-trip-next">
            <span className="la-label">Next step</span>
            <span className={trip.nextStep.trim() ? "la-trip-step" : "la-trip-step is-none"}>{trip.nextStep.trim() || "Nothing noted yet"}</span>
          </div>
          <button type="button" className="la-link" onClick={onEdit} aria-label={`Edit trip ${trip.name}`}>
            Edit
          </button>
          <PlanButton trip={trip} onClick={onItinerary} />
        </div>
      </div>
    </article>
  );
}

function IdeaRow({ trip, onEdit, onItinerary }) {
  return (
    <li className="la-row la-idea" data-testid="trip-card">
      <span className="la-row-main">
        <button type="button" className="la-row-title" onClick={onEdit} aria-label={`Edit trip ${trip.name}`}>
          {trip.name}
        </button>
        {trip.destination.trim() && <span className="la-sub">{trip.destination.trim()}</span>}
      </span>
      <span className={`la-chip is-${trip.status}`}>{label(TRIP_STATUSES, trip.status)}</span>
      <PlanButton trip={trip} onClick={onItinerary} small />
    </li>
  );
}

/** Step 129: one transaction in a trip's spending list. */
function SpendRow({ t, children }) {
  return (
    <li className="trip-spend-row">
      <span className="trip-spend-what">
        <b>{t.description || t.category || "Spending"}</b>
        <span>
          {fmt(t.date, { month: "short", day: "numeric" })}
          {t.category ? ` · ${t.category}` : ""}
        </span>
      </span>
      <span className="trip-spend-amount">{t.amount > 0 ? `−${money(t.amount)}` : money(-t.amount)}</span>
      {children}
    </li>
  );
}

/**
 * Step 129 (B4): what you've really spent on a trip, from Transactions. A "Spent so far" bar against the
 * budget, the linked transactions, and "Might be for this trip" suggestions to Add or set aside.
 */
function TripSpending({ trip, spend, all = false }) {
  const [more, setMore] = useState(all);
  const sp = tripSpent(trip, spend.transactions);
  const sugg = tripSuggestions(trip, spend.transactions, spend.trips);
  if (!sp.items.length && !sugg.length) return null;
  const budget = trip.budget;
  const whole = Math.max(budget ?? 0, sp.spent) || 1;
  const left = budget === null ? null : budget - sp.spent;
  const items = more ? sp.items : sp.items.slice(0, 3);
  const maybe = more ? sugg : sugg.slice(0, 3);
  const hidden = sp.items.length - items.length + sugg.length - maybe.length;
  return (
    <div className="trip-spending" data-testid="trip-spending">
      {sp.items.length > 0 && (
        <>
          <p className="cost-head">
            <span>
              Spent so far <b data-testid="trip-spent">{money(sp.spent)}</b>
              {budget !== null ? <> of {money(budget)} budget</> : ""} · {plural(sp.items.length, "transaction")}
            </span>
            {left !== null &&
              (left < 0 ? <b className="tone-danger">{money(-left)} over</b> : <b className="tone-success">{money(left)} left</b>)}
          </p>
          <div className="spent-bar" aria-hidden="true">
            <span className={left !== null && left < 0 ? "is-over" : ""} style={{ width: `${Math.min(100, (Math.max(0, sp.spent) / whole) * 100)}%` }} />
          </div>
          <ul className="trip-spend-list" aria-label="Spent on this trip">
            {items.map((t) => (
              <SpendRow key={t.id} t={t}>
                <button type="button" className="text-button" onClick={() => spend.link(txKey(t), null)} aria-label={`Take ${t.description || "this"} off ${trip.name}`}>
                  Remove
                </button>
              </SpendRow>
            ))}
          </ul>
        </>
      )}
      {maybe.length > 0 && (
        <>
          <p className="trip-maybe-head" data-testid="trip-maybe-head">
            Might be for this trip <span>· {plural(sugg.length, "transaction")}</span>
          </p>
          <ul className="trip-spend-list is-maybe" aria-label="Might be for this trip">
            {maybe.map((t) => (
              <SpendRow key={t.id} t={t}>
                <span className="trip-maybe-actions">
                  <button type="button" className="button button-small" onClick={() => spend.link(txKey(t), trip.id)} aria-label={`Add ${t.description || "this"} to ${trip.name}`}>
                    Add
                  </button>
                  <button type="button" className="text-button" onClick={() => spend.dismiss(txKey(t), trip.id)} aria-label={`${t.description || "This"} is not for ${trip.name}`}>
                    Not this trip
                  </button>
                </span>
              </SpendRow>
            ))}
          </ul>
        </>
      )}
      {hidden > 0 && (
        <button type="button" className="text-button trip-spend-more" onClick={() => setMore(true)}>
          Show {hidden} more
        </button>
      )}
    </div>
  );
}

/** Step 129: a trip's spending in a window (finished trips and the phone). */
function SpendingModal({ trip, spend, onClose }) {
  if (!trip) return null;
  return (
    <Modal title={`${trip.name}: spending`} onClose={onClose}>
      <TripSpending trip={trip} spend={spend} all />
      {!tripSpent(trip, spend.transactions).items.length && !tripSuggestions(trip, spend.transactions, spend.trips).length && (
        <p className="dash-empty">Nothing linked to this trip.</p>
      )}
    </Modal>
  );
}

/** Step 88: the trip card's main button, which opens (or starts) the trip plan. */
function PlanButton({ trip, onClick, small = false }) {
  const verb = trip.itinerary ? "Open" : "Start";
  return (
    <button type="button" className={small ? "la-link" : "la-btn"} onClick={onClick} aria-label={`${verb} trip plan for ${trip.name}`}>
      {small ? "Plan" : `${verb} plan`}
    </button>
  );
}

/** A finished (or cancelled) trip in "Been there": one line. */
function PastRow({ trip, spend, onEdit, onItinerary }) {
  const [open, setOpen] = useState(false);
  const sp = tripSpent(trip, spend.transactions);
  const sugg = trip.status === "cancelled" ? [] : tripSuggestions(trip, spend.transactions, spend.trips);
  const m = tripMoney(trip, sp.spent);
  const fromTx = trip.finalCost === null && m.final !== null;
  const spent = m.final ?? m.estimated;
  const left = m.final !== null ? m.leftAtFinal : m.left;
  const cancelled = trip.status === "cancelled";
  const days = tripDays(trip);
  return (
    <li className="la-row la-past-row" data-testid="trip-card">
      <span className="la-past-when">{trip.startDate ? fmt(trip.startDate, { month: "short", year: "numeric" }) : "No date"}</span>
      <span className="la-row-main">
        <button type="button" className="la-row-title" onClick={onEdit} aria-label={`Edit trip ${trip.name}`}>
          {trip.name}
        </button>
        <span className="la-sub">{[trip.destination.trim(), days && plural(days, "day")].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="la-past-links">
        {trip.itinerary && <PlanButton trip={trip} onClick={onItinerary} small />}
        {(sp.items.length > 0 || sugg.length > 0) && (
          <button type="button" className="la-link" onClick={() => setOpen(true)} data-testid="been-spending">
            Spending{sugg.length > 0 ? ` · ${sugg.length} to check` : ""}
          </button>
        )}
        {open && <SpendingModal trip={trip} spend={spend} onClose={() => setOpen(false)} />}
      </span>
      {cancelled ? (
        <span className="la-chip">Cancelled</span>
      ) : (
        <>
          <span className="la-past-cost">
            {spent > 0 && <b>{money(spent)}</b>}
            {spent > 0 && <small>{fromTx ? "spent" : m.final !== null ? "final cost" : "estimated"}</small>}
          </span>
          {left !== null && spent > 0 ? (
            <span className={`la-chip ${left < 0 ? "is-bad" : "is-ok"}`}>{left < 0 ? `${money(-left)} over` : `${money(left)} under`}</span>
          ) : (
            <span className="la-chip">Completed</span>
          )}
        </>
      )}
    </li>
  );
}

/** One line of figures (it was a strip, and before that a passport card): states, countries, continents, this year, travel goals. */
function TravelStrip({ travel, today, onPlaces, onOpenBucket }) {
  const p = placesSummary(travel.places);
  const year = travelYear(travel.trips, today);
  const goals = travelGoals(travel.bucket);
  const goalsDone = goals.filter((g) => g.status === "done").length;
  return (
    <section className="la-card la-strip" aria-label="Where I've been" data-testid="travel-passport">
      <span className="la-label">Where I&rsquo;ve been</span>
      <span data-testid="passport-states">
        <b>{p.states}</b> of 50 states
      </span>
      <span data-testid="passport-countries">
        <b>{p.countries}</b> {p.countries === 1 ? "country" : "countries"}
        {p.territories > 0 ? ` + ${plural(p.territories, "territory", "territories")}` : ""}
      </span>
      <span data-testid="passport-continents">
        <b>{p.continents.length}</b> of 7 continents
      </span>
      <span data-testid="passport-year">
        <b>{year.completed}</b> {year.completed === 1 ? "trip" : "trips"} this year{year.completed > 0 ? ` · ${money(year.spent)} spent` : ""}
      </span>
      <button type="button" className="la-link la-more" onClick={onPlaces}>
        Open Places
      </button>
      <span className="la-strip-goals" data-testid="travel-goals-card">
        <span>
          Travel goals <b data-testid="travel-goals-count">{goals.length ? `${goalsDone} of ${goals.length} done` : "none yet"}</b>
        </span>
        <button type="button" className="la-link" onClick={onOpenBucket}>
          Open Someday
        </button>
      </span>
    </section>
  );
}

// ---------- Trip form ----------

const amountText = (n) => (n === null || n === undefined ? "" : String(n));

/**
 * Step 88: Edit trip only has the name, the status and the final cost (after the trip). Everything
 * else (dates, destination, who's going, budget, costs, activities, notes) is in the trip plan.
 */
function TripForm({ trip, onSave, onDelete, onClose }) {
  const editing = Boolean(trip);
  const [f, setF] = useState(() => ({
    name: trip?.name ?? "",
    status: trip?.status ?? "idea",
    finalCost: amountText(trip?.finalCost),
  }));
  const [error, setError] = useState("");
  const set = (key) => (e) => {
    setF((old) => ({ ...old, [key]: e.target.value }));
    setError("");
  };
  const submit = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError("Please give the trip a name.");
    if (Number.isNaN(parseAmount(f.finalCost))) return setError("Final cost isn't a valid amount.");
    onSave({ name: f.name, status: f.status, finalCost: parseAmount(f.finalCost) });
  };
  return (
    <Modal title={editing ? "Edit trip" : "New trip"} onClose={onClose} width={460} labelledBy="trip-form-title">
      <form onSubmit={submit} className="task-form trip-form" noValidate data-testid="trip-form">
        <label className="field">
          <span className="field-label">Trip name</span>
          <input type="text" value={f.name} onChange={set("name")} maxLength={200} placeholder="e.g. Spring beach trip" autoFocus={wideScreen()} />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Status</span>
            <select value={f.status} onChange={set("status")} aria-label="Status">
              {TRIP_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {editing && (
            <label className="field">
              <span className="field-label">Final cost (after the trip)</span>
              <input type="text" inputMode="decimal" value={f.finalCost} onChange={set("finalCost")} placeholder="0.00" aria-label="Final cost" />
            </label>
          )}
        </div>
        <p className="field-hint trip-form-hint" data-testid="trip-form-hint">
          {editing
            ? "Dates, who’s going, flights, hotel, budget and costs are planned in the trip plan."
            : "Next, the trip plan opens so you can add its dates, flights, hotel, budget and costs."}
        </p>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={onDelete}>
              Delete trip
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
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

/** The page's headline: "2 goals crossed off, 3 to go". */
function bucketTitle(items) {
  const s = bucketSummary(items);
  if (s.total === 0) return "Nothing on your list yet";
  return s.done === s.total ? `All ${plural(s.total, "goal")} crossed off` : `${plural(s.done, "goal")} crossed off, ${s.total - s.done} to go`;
}

/** The one sentence under the headline (it was a strip of four figures): in progress, high priority, the latest one crossed off. */
function bucketSentence(items) {
  const s = bucketSummary(items);
  const h = bucketHeadline(items);
  if (s.total === 0) return "Experiences, places and milestones you want to reach.";
  const now = [s.inProgress > 0 && `${s.inProgress} in progress`, h.highOpen > 0 && `${h.highOpen} high priority still to do`].filter(Boolean).join(", ");
  const latest = h.latest ? `Latest crossed off: ${h.latest.title}, ${monthYear(h.latest.doneOn)}.` : "Nothing crossed off yet.";
  return `${now ? `${now[0].toUpperCase()}${now.slice(1)}. ` : ""}${latest}`;
}

/** The goal marked "Next up": the high-priority goal you've started (or the first high-priority one), else the first one in progress. */
const bucketNextUp = (items) => bucketHeadline(items).next ?? items.find((i) => i.status === "in-progress") ?? null;

/**
 * Meridian (P-Someday-A): one calm list grouped by category, with "Next up" marked on one row. Goals you've
 * crossed off are folded away under the list. A box at the foot adds a goal by its name alone.
 */
function SomedayList({ items, onEdit, onToggle, onAdd, onQuickAdd }) {
  const groups = groupBucket(items);
  const nextUp = bucketNextUp(items);
  const done = items.filter((i) => i.status === "done");
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState("");
  const submit = (e) => {
    e.preventDefault();
    if (!quick.trim()) return;
    onQuickAdd(quick.trim());
    setQuick("");
  };
  return (
    <div className="la-someday" data-testid="bucket-list">
      {items.length === 0 && <p className="la-empty">No goals yet. Add experiences, places and milestones you want to reach.</p>}
      {groups.map((g) => {
        const doneHere = g.items.filter((i) => i.status === "done").length;
        const rows = showDone ? g.items : g.items.filter((i) => i.status !== "done");
        return (
          <section key={g.name} className="la-sd-group" aria-label={g.name} data-testid="bucket-group">
            <header>
              <h2>{g.name}</h2>
              <span className="la-sub" data-testid="bucket-group-count">
                {doneHere} of {g.items.length} done
              </span>
              <button type="button" className="la-link la-more" onClick={() => onAdd(g.name === "Other" ? "" : g.name)} aria-label={`Add to ${g.name}`}>
                + Add
              </button>
            </header>
            <ul>
              {rows.map((item) => {
                const isDone = item.status === "done";
                const sub = [item.location, item.notes.split("\n")[0]].filter((x) => x && x.trim()).join(" · ");
                return (
                  <li key={item.id} className={`la-sd-row ${isDone ? "is-done" : ""}`} data-testid="bucket-row">
                    <input type="checkbox" className="la-check" checked={isDone} onChange={() => onToggle(item.id)} aria-label={`Done: ${item.title}`} />
                    <span className="la-sd-text">
                      <button type="button" className="la-sd-title" onClick={() => onEdit(item)}>
                        {item.title}
                      </button>
                      {sub && <span className="la-sub">{sub}</span>}
                    </span>
                    <span className="la-sd-tags">
                      {nextUp?.id === item.id && (
                        <span className="la-chip is-accent" data-testid="bucket-next">
                          Next up
                        </span>
                      )}
                      {item.status === "in-progress" && <span className="la-chip">In progress</span>}
                      {!isDone && item.priority === "high" && <span className="la-chip is-warn">High</span>}
                      {isDone && item.doneOn && <span className="la-sub">{monthYear(item.doneOn)}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <form className="la-sd-add" onSubmit={submit}>
        <input type="text" value={quick} onChange={(e) => setQuick(e.target.value)} maxLength={200} placeholder="Something you want to do someday" aria-label="Something you want to do someday" />
        <button type="submit" className="la-btn is-primary" disabled={!quick.trim()}>
          Add
        </button>
      </form>
      {done.length > 0 && (
        <button type="button" className="la-sd-done" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)} data-testid="bucket-crossed">
          <span className="la-sd-caret" aria-hidden="true">
            {showDone ? "▾" : "▸"}
          </span>
          <span>
            {showDone ? "Hide crossed off" : `Crossed off (${done.length})`}
            {!showDone && <span className="la-sd-done-names"> · {done.map((i) => i.title).join(", ")}</span>}
          </span>
        </button>
      )}
    </div>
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

/**
 * Meridian (P-Travel-C): the 50 states in their four regions (click one to tick it) beside countries, continents
 * and a few trips from the Journal. Adding a country opens under "+ Add".
 */
function PlacesTab({ travel, actions, onPlace, onTab, onAddStop }) {
  const { places, stops = [] } = travel;
  const s = placesSummary(places);
  // Batch 3 (TR2): stops in your Travel Log show as a number on their state or country; click it to open the place page.
  const logged = loggedCounts(stops);
  const loggedStops = [...logged.values()].reduce((n, p) => n + p.n, 0);
  const shown = new Set([
    ...US_REGIONS.flatMap((r) => r.states).map((st) => `state|${st.toLowerCase()}`),
    ...places.countries.map((c) => `country|${c.name.toLowerCase()}`),
  ]);
  const badge = (kind, name) => {
    const p = logged.get(`${kind}|${name.toLowerCase()}`);
    return p && onPlace ? (
      <button type="button" className="la-badge" onClick={() => onPlace({ kind, name: p.name })} aria-label={`Open ${name}: ${plural(p.n, "stop")} in your Travel Log`} data-testid="place-badge">
        {p.n}
      </button>
    ) : null;
  };
  const regions = regionProgress(places.states);
  const continents = continentCounts(places.countries);
  const entries = journal(stops, travel.experiences).slice(0, 3);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [continent, setContinent] = useState(CONTINENTS[0]);
  const [territory, setTerritory] = useState(false);
  const [error, setError] = useState("");
  const add = (e) => {
    e.preventDefault();
    if (!name.trim()) return setError("Type a country name.");
    if (places.countries.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())) return setError(`${name.trim()} is already on your list.`);
    actions.addCountry({ name, continent, territory });
    setName("");
    setTerritory(false);
    setError("");
  };
  return (
    <div className="la-split la-places">
      <section className="la-card la-states-card" aria-label="U.S. states" data-testid="places-states">
        <div className="la-places-top">
          <p className="la-figure" data-testid="stat-states">
            <b>{s.states}</b> <span>of 50 states</span>
          </p>
          <span className="la-sub">
            Click a state to tick it{loggedStops > 0 ? "; a number opens its stops" : ""}
          </span>
        </div>
        <div className="la-bar" aria-hidden="true">
          <i style={{ width: `${(s.states / 50) * 100}%` }} />
        </div>
        {regions.map((r) => (
          <section key={r.name} className="la-region" aria-label={r.name} data-testid="place-region">
            <header>
              <h2>{r.name}</h2>
              <span data-testid="place-region-count">
                {r.been.length} of {r.total} states
              </span>
            </header>
            <ul className="la-states" data-testid="place-region-states">
              {US_REGIONS.find((x) => x.name === r.name).states.map((st) => {
                const been = r.been.includes(st);
                return (
                  <li key={st}>
                    <button type="button" className={`place-state la-state ${been ? "is-visited" : ""}`} aria-pressed={been} onClick={() => actions.toggleState(st)}>
                      {st}
                    </button>
                    {badge("state", st)}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </section>

      <aside className="la-side">
        <section className="la-card la-world" aria-label="Countries and continents">
          <div data-testid="places-countries">
            <p className="la-figure is-small" data-testid="stat-countries">
              <b>{s.countries}</b>{" "}
              <span>
                of {SOVEREIGN_COUNTRIES} countries
                {s.territories ? ` + ${plural(s.territories, "territory", "territories")}` : ""}
              </span>
            </p>
            <ul className="la-chips">
              {places.countries.map((c) => (
                <li key={c.name} className="la-chip is-accent la-country" data-testid="country-chip">
                  <span>
                    {c.name}
                    {c.territory && <small> · territory</small>}
                  </span>
                  {badge("country", c.name)}
                  <button type="button" className="la-chip-x" onClick={() => actions.removeCountry(c.name)} aria-label={`Remove ${c.name}`}>
                    <CloseIcon size={11} />
                  </button>
                </li>
              ))}
              <li>
                <button type="button" className="la-chip is-line" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
                  {adding ? "Done" : "+ Add a country"}
                </button>
              </li>
            </ul>
            {adding && (
              <form className="la-place-add" onSubmit={add} noValidate>
                <input type="text" value={name} onChange={(e) => (setName(e.target.value), setError(""))} placeholder="Country visited" aria-label="Country visited" maxLength={80} autoFocus />
                <select value={continent} onChange={(e) => setContinent(e.target.value)} aria-label="Continent">
                  {CONTINENTS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <label className="la-inline-check">
                  <input type="checkbox" checked={territory} onChange={(e) => setTerritory(e.target.checked)} /> Territory
                </label>
                <button type="submit" className="la-btn">
                  Add
                </button>
                {error && (
                  <p className="field-error" role="alert">
                    {error}
                  </p>
                )}
              </form>
            )}
          </div>
          <div data-testid="places-continents">
            <p className="la-figure is-small" data-testid="stat-continents">
              <b>{s.continents.length}</b> <span>of 7 continents</span>
            </p>
            <ul className="la-chips">
              {continents.map((c) => {
                const been = c.countries + c.territories > 0;
                return (
                  <li key={c.name} className={`la-chip ${been ? "is-accent is-on" : "is-line"}`} data-testid="place-continent" title={been ? undefined : "Still to go"}>
                    <span className="place-continent-name">{c.name}</span>
                    {been && (
                      <small className="place-continent-count">
                        {[c.countries && plural(c.countries, "country", "countries"), c.territories && plural(c.territories, "territory", "territories")].filter(Boolean).join(" + ")}
                      </small>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="la-card la-from-journal" aria-label="From the journal" data-testid="places-journal">
          <header className="la-card-head">
            <h2>From the journal</h2>
            {loggedStops > 0 && (
              <span className="la-sub" data-testid="stat-logged">
                <b>{loggedStops}</b> {loggedStops === 1 ? "stop" : "stops"} in your Travel Log
              </span>
            )}
            <button type="button" className="la-link la-more" onClick={() => onTab("journal")}>
              Open Journal
            </button>
          </header>
          {entries.length === 0 ? (
            <p className="la-empty">
              Nothing in your journal yet.{" "}
              <button type="button" className="la-link" onClick={onAddStop}>
                Log a past trip
              </button>
            </p>
          ) : (
            <ul className="la-journal-list">
              {entries.map((t) => (
                <li key={t.trip}>
                  <div className="la-journal-top">
                    <b>{t.trip}</b>
                    <span className="la-sub">{whenLabel(t.start.slice(0, 7))}</span>
                    <Score value={t.rating} />
                  </div>
                  <p className="la-sub">{t.stops.map((x) => x.city || x.destination || x.state || x.country).filter(Boolean).join(", ")}</p>
                  {(t.stops.some((x) => x.visitAgain === "yes") || t.facts.length > 0) && (
                    <p className="la-chips">
                      {t.stops.some((x) => x.visitAgain === "yes") && <span className="la-chip is-ok">Would go back</span>}
                      {t.facts.map((f) => (
                        <span key={f} className="la-chip">
                          {f}
                        </span>
                      ))}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <LoggedPlaces stops={stops} shown={shown} onPlace={onPlace} />
      </aside>
    </div>
  );
}

// ---------- Import ----------

/** Shows exactly what a travel file will do, before anything changes. */
export function TravelImportDialog({ plan, onCancel, onConfirm }) {
  const { trips, bucket, states, countries } = plan;
  const log = plan.log ?? { stops: [], experiences: [], skip: 0 };
  const nothing =
    trips.add.length +
      trips.update.length +
      bucket.add.length +
      states.length +
      countries.length +
      log.stops.length +
      log.experiences.length ===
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
      {(log.stops.length > 0 || log.experiences.length > 0) && (
        <section className="import-group" data-testid="travel-import-log">
          <h3 className="routine-group-title">Travel Log</h3>
          <p className="import-detail">
            {plural(log.stops.length, "place")} on{" "}
            {plural(new Set(log.stops.map((x) => x.trip.toLowerCase())).size, "past trip")}, and{" "}
            {plural(log.experiences.length, "experience")}
            {log.skip ? ` (${log.skip} already in the app, skipped)` : ""}.
          </p>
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

// ---------- Step 108 (design PL2): the phone's Places ----------
// Three numbers, then States, Countries and Continents as rows with rings; each opens its list, and
// each place opens its own page with the trips and bucket list goals there.

const PLACE_LISTS = { states: "U.S. states", countries: "Countries", continents: "Continents" };

function RingRow({ pct, title, sub, onClick, testId }) {
  return (
    <button type="button" className="phone-row pl-ring-row" onClick={onClick} data-testid={testId}>
      <Ring pct={pct} size={38} stroke={4} />
      <span className="phone-row-text">
        <span className="phone-row-title">{title}</span>
        <span className="phone-row-sub">{sub}</span>
      </span>
      <span className="phone-row-chevron" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

function PhonePlaces({ travel, actions, start = null, onExit, onPlan }) {
  const { places } = travel;
  const [list, setList] = useState(start); // null | 'states' | 'countries' | 'continents'
  const [place, setPlace] = useState(null); // { kind, name, from }
  const [adding, setAdding] = useState(false);
  const s = placesSummary(places);
  const regions = regionProgress(places.states);
  const continents = continentCounts(places.countries);
  const open = (kind, name) => setPlace({ kind, name });
  useBack(Boolean(list), () => setList(null), { direct: true }); // Step 181
  useBack(Boolean(place), () => setPlace(null));
  const back = place
    ? () => setPlace(null)
    : list
      ? () => setList(null)
      : onExit;
  const backLabel = place ? (list ? PLACE_LISTS[list] : "Places") : list ? "Places" : "Travel";
  const title = place ? place.name : list ? PLACE_LISTS[list] : "Places";
  const countryLabel = `${s.countries}${s.territories ? ` + ${plural(s.territories, "territory", "territories")}` : ""}`;

  let body;
  if (place) {
    const links = placeLinks(place.kind, place.name, { trips: travel.trips, bucket: travel.bucket, countries: places.countries });
    const country = place.kind === "country" && places.countries.find((c) => c.name === place.name);
    const inContinent = place.kind === "continent" ? places.countries.filter((c) => c.continent === place.name) : [];
    const been = place.kind === "state" ? places.states.includes(place.name) : place.kind === "country" ? Boolean(country) : inContinent.length > 0;
    body = (
      <div data-testid="place-page">
        <p className="pl-place-sub" data-testid="place-page-sub">
          {place.kind === "state"
            ? `U.S. state · ${regionOf(place.name) ?? ""} · ${been ? "Visited" : "Not visited yet"}`
            : place.kind === "country"
              ? `${country?.territory ? "Territory" : "Country"} · ${country?.continent ?? ""}`
              : been
                ? `Continent · ${plural(inContinent.length, "place")} visited`
                : "Continent · still to go"}
        </p>
        {place.kind === "continent" && inContinent.length > 0 && (
          <>
            <GroupTitle>Countries you&apos;ve been to</GroupTitle>
            <Rows label={`Countries in ${place.name}`}>
              {inContinent.map((c) => (
                <PhoneRow key={c.name} title={c.name} sub={c.territory ? "Territory" : null} onClick={() => open("country", c.name)} />
              ))}
            </Rows>
          </>
        )}
        {place.kind !== "continent" && (travel.stops.length > 0 || travel.experiences.length > 0) && (
          <PlaceLog travel={travel} place={place} compact />
        )}
        <GroupTitle>Trips there</GroupTitle>
        {links.trips.length ? (
          <Rows label="Trips there" testId="place-trips">
            {links.trips.map((t) => (
              <PhoneRow key={t.id} title={t.name} sub={tripDates(t)} onClick={() => onPlan(t)} />
            ))}
          </Rows>
        ) : (
          <p className="phone-empty">No trips mention {place.name} yet.</p>
        )}
        <GroupTitle>Bucket list goals there</GroupTitle>
        {links.goals.length ? (
          <Rows label="Bucket list goals there" testId="place-goals">
            {links.goals.map((g) => (
              <PhoneRow key={g.id} title={g.title} sub={g.status === "done" ? "Done" : label(BUCKET_STATUSES, g.status)} chevron={false} />
            ))}
          </Rows>
        ) : (
          <p className="phone-empty">No bucket list goals mention {place.name}.</p>
        )}
        {place.kind === "state" && (
          <button
            type="button"
            className={`button ${been ? "button-ghost" : "button-primary"} pl-wide`}
            onClick={() => actions.toggleState(place.name)}
          >
            {been ? "Mark as not visited" : "Mark as visited"}
          </button>
        )}
        {place.kind === "country" && country && (
          <button
            type="button"
            className="button button-ghost pl-wide"
            onClick={() => {
              actions.removeCountry(place.name);
              setPlace(null);
            }}
          >
            Mark as not visited
          </button>
        )}
      </div>
    );
  } else if (list === "states") {
    const left = regions.flatMap((r) => r.left);
    body = (
      <div data-testid="places-phone-states">
        {regions
          .filter((r) => r.been.length)
          .map((r) => (
            <section key={r.name} aria-label={r.name}>
              <GroupTitle>
                {r.name} · {r.been.length} of {r.total}
              </GroupTitle>
              <Rows label={r.name}>
                {r.been.map((st) => (
                  <PhoneRow key={st} title={st} onClick={() => open("state", st)} />
                ))}
              </Rows>
            </section>
          ))}
        {s.states === 0 && <p className="phone-empty">No states yet.</p>}
        {left.length > 0 && (
          <label className="field pl-mark">
            <span>Mark another state as visited · {left.length} to go</span>
            <select value="" onChange={(e) => e.target.value && actions.toggleState(e.target.value)} aria-label="Mark a state as visited">
              <option value="">Choose a state…</option>
              {[...left].sort().map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    );
  } else if (list === "countries") {
    body = (
      <div data-testid="places-phone-countries">
        {continents
          .filter((c) => c.countries + c.territories > 0)
          .map((c) => (
            <section key={c.name} aria-label={c.name}>
              <GroupTitle>{c.name}</GroupTitle>
              <Rows label={c.name}>
                {places.countries
                  .filter((x) => x.continent === c.name)
                  .map((x) => (
                    <PhoneRow key={x.name} title={x.name} sub={x.territory ? "Territory" : null} onClick={() => open("country", x.name)} />
                  ))}
              </Rows>
            </section>
          ))}
        {places.countries.length === 0 && <p className="phone-empty">No countries yet.</p>}
        <PlaceAdd places={places} actions={actions} kind="country" />
      </div>
    );
  } else if (list === "continents") {
    body = (
      <Rows label="Continents" testId="places-phone-continents">
        {continents.map((c) => {
          const n = c.countries + c.territories;
          return (
            <PhoneRow
              key={c.name}
              title={c.name}
              sub={n ? plural(n, "place") : "Still to go"}
              subTone={n ? null : "muted"}
              onClick={() => open("continent", c.name)}
            />
          );
        })}
      </Rows>
    );
  } else {
    const recent = places.countries.slice(-3).reverse();
    body = (
      <div data-testid="places-phone">
        <section className="phone-summary pl-summary" aria-label="Where you've been">
          <span className="phone-eyebrow">Where you&apos;ve been</span>
          <dl className="pl-nums">
            <div>
              <dt>states</dt>
              <dd data-testid="stat-states">{s.states}</dd>
            </div>
            <div>
              <dt>countries</dt>
              <dd data-testid="stat-countries">{s.countries}</dd>
            </div>
            <div>
              <dt>continents</dt>
              <dd data-testid="stat-continents">{s.continents.length}</dd>
            </div>
          </dl>
        </section>
        <ul className="phone-list" aria-label="Places" data-testid="places-phone-rows">
          <li>
            <RingRow pct={Math.round((s.states / 50) * 100)} title="U.S. states" sub={`${s.states} of 50 · ${50 - s.states} to go`} onClick={() => setList("states")} testId="places-row-states" />
          </li>
          <li>
            <RingRow
              pct={Math.round((s.countries / SOVEREIGN_COUNTRIES) * 100)}
              title="Countries"
              sub={`${countryLabel} of ${SOVEREIGN_COUNTRIES}`}
              onClick={() => setList("countries")}
              testId="places-row-countries"
            />
          </li>
          <li>
            <RingRow
              pct={Math.round((s.continents.length / 7) * 100)}
              title="Continents"
              sub={`${s.continents.length} of 7 · ${7 - s.continents.length} to go`}
              onClick={() => setList("continents")}
              testId="places-row-continents"
            />
          </li>
        </ul>
        {recent.length > 0 && (
          <>
            <GroupTitle>Recently added</GroupTitle>
            <Rows label="Recently added" testId="places-recent">
              {recent.map((c) => (
                <PhoneRow key={c.name} title={c.name} sub={c.territory ? `Territory · ${c.continent}` : c.continent} onClick={() => open("country", c.name)} />
              ))}
            </Rows>
          </>
        )}
        {adding ? (
          <PlaceAdd places={places} actions={actions} onDone={() => setAdding(false)} />
        ) : (
          <button type="button" className="button button-ghost pl-wide" onClick={() => setAdding(true)} data-testid="places-add">
            <PlusIcon size={14} /> Add a place
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="pl-phone">
      <button type="button" className="button button-ghost button-small note-back" onClick={back}>
        <span aria-hidden="true">‹</span> {backLabel}
      </button>
      <h2 className="pl-title">{title}</h2>
      {body}
    </div>
  );
}

/** Add a country (or, from the Places home, a state). */
function PlaceAdd({ places, actions, kind: fixed = null, onDone = null }) {
  const [kind, setKind] = useState(fixed ?? "state");
  const [name, setName] = useState("");
  const [continent, setContinent] = useState(CONTINENTS[0]);
  const [territory, setTerritory] = useState(false);
  const [error, setError] = useState("");
  const left = US_STATES_LEFT(places);
  const submit = (e) => {
    e.preventDefault();
    if (kind === "state") {
      if (!name) return setError("Choose a state.");
      actions.toggleState(name);
    } else {
      if (!name.trim()) return setError("Type a country name.");
      if (places.countries.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())) return setError(`${name.trim()} is already on your list.`);
      actions.addCountry({ name, continent, territory });
    }
    setName("");
    setTerritory(false);
    setError("");
    onDone?.();
  };
  return (
    <form className="card pl-add" onSubmit={submit} noValidate data-testid="place-add">
      {!fixed && (
        <div className="phone-tabs" role="group" aria-label="Kind of place">
          {[
            ["state", "U.S. state"],
            ["country", "Country"],
          ].map(([id, text]) => (
            <button key={id} type="button" className={kind === id ? "is-active" : ""} aria-pressed={kind === id} onClick={() => (setKind(id), setName(""), setError(""))}>
              {text}
            </button>
          ))}
        </div>
      )}
      {kind === "state" ? (
        <select value={name} onChange={(e) => (setName(e.target.value), setError(""))} aria-label="State visited">
          <option value="">Choose a state…</option>
          {left.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      ) : (
        <>
          <input type="text" value={name} onChange={(e) => (setName(e.target.value), setError(""))} placeholder="Country visited" aria-label="Country visited" maxLength={80} />
          <div className="pl-add-row">
            <select value={continent} onChange={(e) => setContinent(e.target.value)} aria-label="Continent">
              {CONTINENTS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <label className="checkbox-inline">
              <input type="checkbox" checked={territory} onChange={(e) => setTerritory(e.target.checked)} /> Territory
            </label>
          </div>
        </>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="pl-add-row">
        <button type="submit" className="button button-primary">
          Add
        </button>
        {onDone && (
          <button type="button" className="button button-ghost" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

const US_STATES_LEFT = (places) => US_STATES.filter((s) => !places.states.includes(s));
