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

import { Suspense, lazy, useLayoutEffect, useMemo, useState } from "react";
import { formatLongDate, todayKey } from "../lib/dates";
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
  tripMoney,
  travelGoals,
  travelYear,
} from "../lib/travel";
import { useBack } from "../hooks/useBack";
import { useNarrowScreen, wideScreen } from "../hooks/useNarrowScreen";
import { CloseIcon, PlusIcon } from "./Icons";
import { ConfirmDialog, Modal } from "./Modal";
import { ItineraryView } from "./Itinerary";
import { TripDays } from "./TripDays";
import { makeId } from "../lib/tasks";
import { PhoneRow, Rows, GroupTitle } from "./MoneyPhone";
import { tripSpent, tripSuggestions } from "../lib/tripSpending";
import { ExperiencesTab, JournalTab, LogDialogs, LoggedPlaces, PhoneExperiences, PhoneJournal, PlaceLog, PlaceLogModal, TripToLogPanel } from "./TravelLog";
import { fmt, hasSpending, isIdea, label, money, plural, shownPlaces, tripDates, usd } from "../lib/tripText";
import { ContinentsCard, ContinentStamps, Countries, CountryStamps, Regions, StampsCard, WorldContinents } from "./PlaceParts";
import { IdeaRow, PastRow, SpendingModal, TripRow, TripSpending } from "./TripParts";
import { TripScrapbook } from "./JournalTrip";
import { WrittenGoals } from "./JournalInk";
import { DaysSpread, JournalSpread, NoTrip, PlacesSpread, TripsSpread } from "./JournalTrips";
import { useJournalLook } from "../lib/journalLook";
import { journalDraft, loggedCounts } from "../lib/travelLog";
import { hasStops, isUnderWay } from "../lib/voyage";
import { beenWords, readTrips } from "../lib/atlas/atlas";

// Step 289: the globe comes with its own drawing code, read in the first time the Map is opened.
const AtlasMap = lazy(() => import("./AtlasMap").then((m) => ({ default: m.AtlasMap })));

const TABS = [
  { id: "trips", label: "Trips" },
  { id: "map", label: "Map" },
  { id: "journal", label: "Journal" },
  { id: "experiences", label: "Experiences" },
  { id: "places", label: "Places" },
];

/**
 * `actions`: { addTrip, editTrip, deleteTrip, toggleItem, toggleState, addCountry, removeCountry }.
 * In the book (Step 246) `page` says which of its pages is open, `onPage(place)` turns to another, and `onPlanOpen`
 * hears when a trip plan covers the page.
 */
export function TravelView({ travel, now, actions, onOpenBucket, google, startAdding = false, transactions = [], page = "", pageTurn = 0, onPage, onPlanOpen }) {
  const today = todayKey(now);
  // Step 129: real spending from Transactions, linked to trips.
  const spend = {
    transactions,
    trips: travel.trips,
    link: (key, id) => actions.linkSpending?.(key, id),
    dismiss: (key, id) => actions.dismissSpending?.(key, id),
  };
  const narrow = useNarrowScreen();
  const [tab, setTab] = useState("trips");
  const [placesStart, setPlacesStart] = useState(null); // Step 108: which list the phone's Places opens on
  const [tripForm, setTripForm] = useState(startAdding ? {} : null); // null | {} | { trip }
  const [toDelete, setToDelete] = useState(null); // { kind, id, name }
  const [itineraryId, setItineraryId] = useState(null); // Step 86: the trip whose itinerary is open
  const [planTab, setPlanTab] = useState(undefined); // Step 240: the part of it to open at
  const journal = useJournalLook().shown;
  const openPlan = (id, part) => {
    setPlanTab(part);
    setItineraryId(id);
  };
  const [logEdit, setLogEdit] = useState(null); // Step 131: { kind: 'stop' | 'experience', item }
  const [logPlace, setLogPlace] = useState(null); // Step 131: a place page { kind, name }
  const [logOffer, setLogOffer] = useState(null); // Batch 2: a trip just completed, offered to the Journal
  // Step 261: a trip day by day. On a phone it's a page, and Travel opens on it while you're on a trip with a ship.
  const [daysId, setDaysId] = useState(() => (narrow && !startAdding && travel.trips.find((t) => t.status === "booked" && hasStops(t) && isUnderWay(t, now))?.id) || null);
  const daysTrip = daysId && travel.trips.find((t) => t.id === daysId);
  useBack(narrow && Boolean(daysTrip), () => setDaysId(null));
  const logEls = (
    <>
      {daysTrip && !narrow && <TripDays trip={daysTrip} now={now} actions={actions} onBack={() => setDaysId(null)} />}
      <LogDialogs travel={travel} edit={logEdit} setEdit={setLogEdit} actions={actions} />
      {logOffer && (
        <TripToLogPanel
          trip={logOffer}
          draft={journalDraft(travel, logOffer)}
          onAdd={(stop, exps) => {
            actions.addTripToLog(stop, exps);
            setLogOffer(null);
            if (journal) onPage?.("travel@journal");
            else setTab("journal");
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
  const onMap = journal && !narrow ? page === "map" : tab === "map";
  const mapped = useMemo(() => (onMap ? readTrips(travel, today) : null), [onMap, travel, today]);
  const mapHead = mapped?.been ? `You’ve been to ${beenWords(mapped)}` : "Everywhere you’ve been";
  const mapEl = (kind) => (
    <Suspense fallback={<div className="at-loading" role="status">Unrolling the map…</div>}>
      <AtlasMap
        read={mapped}
        travel={travel}
        kind={kind}
        on={{ change: actions.changeAtlas, plan: (id) => openPlan(id), journal: () => (kind === "book" ? onPage?.("travel@journal") : setTab("journal")) }}
      />
    </Suspense>
  );
  const spread = journal && page === "next" ? next : null; // Step 240: the next trip fills the page
  const itineraryTrip = itineraryId && travel.trips.find((t) => t.id === itineraryId);
  const [spendingFor, setSpendingFor] = useState(null); // a trip's id: its spending in a window
  const [turned, setTurned] = useState(pageTurn); // Step 246: turning the book's page puts the trip plan away
  if (turned !== pageTurn) {
    setTurned(pageTurn);
    setItineraryId(null);
  }
  const planOpen = Boolean(itineraryTrip);
  useLayoutEffect(() => {
    onPlanOpen?.(planOpen);
    return () => onPlanOpen?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planOpen]);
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
      message={`"${toDelete.name}" will be deleted, with its trip plan, costs and activities. You can get it back from Settings → Trash for 30 days.`}
      onCancel={() => setToDelete(null)}
      onConfirm={() => {
        actions.deleteTrip(toDelete.id);
        if (toDelete.id === itineraryId) setItineraryId(null);
        setToDelete(null);
      }}
    />
  );
  if (daysTrip && narrow) return <TripDays key={daysId} trip={daysTrip} now={now} actions={actions} onBack={() => setDaysId(null)} asPage />;
  if (itineraryTrip)
    return (
      <>
        <ItineraryView startTab={planTab} trip={itineraryTrip} actions={actions} google={google} now={now} onBack={() => setItineraryId(null)} onEditTrip={() => setTripForm({ trip: itineraryTrip })} onDays={() => setDaysId(itineraryTrip.id)} />
        {tripFormEl}
        {deleteEl}
        {logEls}
      </>
    );

  const spendingEl = spendingFor && <SpendingModal trip={travel.trips.find((t) => t.id === spendingFor)} spend={spend} onClose={() => setSpendingFor(null)} />;
  if (journal && !narrow) {
    const on = {
      page: onPage,
      add: () => setTripForm({}),
      edit: (trip) => setTripForm({ trip }),
      plan: (trip, part) => openPlan(trip.id, part),
      spending: setSpendingFor,
      stop: editStop,
      experience: editExperience,
      favorite: (e) => actions.editExperience(e.id, { favorite: !e.favorite }),
      place: setLogPlace,
      actions,
    };
    const p = placesSummary(travel.places);
    const heads = {
      "": ["Where to next"],
      journal: ["Trip journal"],
      places: ["Places", [plural(p.states, "state"), plural(p.countries, "country", "countries"), p.territories > 0 && plural(p.territories, "territory", "territories"), plural(p.continents.length, "continent")].filter(Boolean).join(", ")],
      map: [mapped?.been ? beenWords(mapped) : mapHead],
      next: ["Next trip"],
      days: [next ? `${next.name}, day by day` : "Day by day", next && tripDates(next)],
    };
    const [title, sub] = heads[page] ?? heads[""];
    return (
      <div className="view travel-view is-wide">
        {spread ? (
          <div className="page-head js-head">
            <button type="button" className="button button-primary" onClick={on.add}>
              <PlusIcon size={16} /> Add trip
            </button>
          </div>
        ) : (
          <header className="nw-head page-head">
            <div>
              <h1 data-testid="travel-subtitle">{title}</h1>
              {sub && <span className="nw-updated">{sub}</span>}
            </div>
            <div className="nw-head-right page-tools">
              {page === "journal" && (
                <>
                  <button type="button" className="button button-ghost" onClick={() => editExperience({})}>
                    <PlusIcon size={16} /> Add an experience
                  </button>
                  <button type="button" className="button button-primary" onClick={() => editStop({})}>
                    <PlusIcon size={16} /> Log a past trip
                  </button>
                </>
              )}
              {(page === "" || ((page === "next" || page === "days") && next)) && (
                <button type="button" className="button button-primary" onClick={on.add}>
                  <PlusIcon size={16} /> Add trip
                </button>
              )}
            </div>
          </header>
        )}
        {page === "journal" ? (
          <JournalSpread travel={travel} on={on} />
        ) : page === "places" ? (
          <PlacesSpread travel={travel} next={next} on={on} />
        ) : page === "map" ? (
          mapEl("book")
        ) : spread ? (
          <TripScrapbook trip={spread} today={today} onPlan={(part) => openPlan(spread.id, part)} onEdit={() => on.edit(spread)} onChange={(changes) => actions.editTrip(spread.id, changes)}>
            {hasSpending(spread, spend) && <TripSpending trip={spread} spend={spend} />}
          </TripScrapbook>
        ) : page === "days" && next ? (
          <DaysSpread trip={next} spend={spend} on={on} />
        ) : page === "next" || page === "days" ? (
          <NoTrip onNew={on.add} />
        ) : (
          <TripsSpread travel={travel} today={today} next={next} groups={groupTrips(travel.trips)} spend={spend} goals={<TravelGoalsLine items={travel.bucket} onOpenBucket={onOpenBucket} />} on={on} />
        )}
        {tripFormEl}
        {deleteEl}
        {logEls}
        {spendingEl}
      </div>
    );
  }

  return (
    <div className={`view travel-view ${narrow ? "" : "is-wide"}`}>
      {narrow && (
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
      )}
      {!narrow && (
        <header className="nw-head page-head">
          <div>
            <p className="nw-eyebrow">Life · Travel</p>
            <h1 data-testid="travel-subtitle">
              {tab === "map" ? mapHead : next ? `Next trip: ${next.name}, ${tripCountdown(next, today).label.toLowerCase()}` : "Where to next?"}
            </h1>
            <span className="nw-updated">{tab === "map" ? "Drag to turn it, pinch or scroll to go closer" : "Trips with their budgets, and the places you’ve been"}</span>
          </div>
          <div className="nw-head-right page-tools">
            {tab === "trips" && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => setTripForm({})}
              >
                <PlusIcon size={16} /> Add trip
              </button>
            )}
            {tab === "journal" && (
              <button type="button" className="button button-primary" onClick={() => editStop({})}>
                <PlusIcon size={16} /> Log a past trip
              </button>
            )}
            {tab === "experiences" && (
              <button type="button" className="button button-primary" onClick={() => editExperience({})}>
                <PlusIcon size={16} /> Add an experience
              </button>
            )}
          </div>
        </header>
      )}

      {!narrow && <div className="view-switch finance-tabs" role="group" aria-label="Show">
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
      </div>}

      {narrow && tab === "map" ? (
        <div className="travel-phone" data-testid="phone-map">
          <button type="button" className="button button-ghost button-small note-back" onClick={() => setTab("trips")}>
            <span aria-hidden="true">‹</span> Travel
          </button>
          <h2 className="at-phone-title">{mapHead}</h2>
          {mapEl("phone")}
        </div>
      ) : tab === "map" ? (
        mapEl("wide")
      ) : narrow && tab === "journal" ? (
        <PhoneJournal travel={travel} onAddStop={editStop} onEditStop={editStop} onEditExperience={editExperience} onBack={() => setTab("trips")} />
      ) : narrow && tab === "experiences" ? (
        <PhoneExperiences experiences={travel.experiences} onAdd={() => editExperience({})} onEdit={editExperience} onBack={() => setTab("trips")} />
      ) : tab === "journal" ? (
        <JournalTab travel={travel} onAddStop={editStop} onEditStop={editStop} onEditExperience={editExperience} onPlace={setLogPlace} />
      ) : tab === "experiences" ? (
        <ExperiencesTab
          experiences={travel.experiences}
          onAdd={() => editExperience({})}
          onEdit={editExperience}
          onToggleFavorite={(e) => actions.editExperience(e.id, { favorite: !e.favorite })}
        />
      ) : narrow && tab === "places" ? (
        <PhonePlaces
          key={placesStart ?? "home"}
          travel={travel}
          actions={actions}
          start={placesStart}
          onExit={() => setTab("trips")}
          onPlan={(trip) => setItineraryId(trip.id)}
        />
      ) : narrow && tab === "trips" ? (
        <PhoneTravel
          travel={travel}
          today={today}
          next={next}
          spend={spend}
          onPlan={(trip) => setItineraryId(trip.id)}
          onDays={(trip) => setDaysId(trip.id)}
          onNew={() => setTripForm({})}
          onPlaces={(list = null) => {
            setPlacesStart(list);
            setTab("places");
          }}
          onToggleGoal={actions.toggleItem}
          onOpenBucket={onOpenBucket}
          onLog={setTab}
        />
      ) : tab === "trips" ? (
        <>
          <TravelStrip places={travel.places} trips={travel.trips} today={today} />
          <div className="nw-grid tv-grid">
            <div className="nw-main">
              <TripsTab
                trips={travel.trips}
                today={today}
                spend={spend}
                onEdit={(trip) => setTripForm({ trip })}
                onItinerary={(trip) => openPlan(trip.id)}
                onSpending={setSpendingFor}
              />
            </div>
            <aside className="nw-side">
              <StampsCard places={travel.places} onAdd={() => setTab("places")} />
              <ContinentsCard places={travel.places} />
              <TravelGoalsLine items={travel.bucket} onOpenBucket={onOpenBucket} />
            </aside>
          </div>
        </>
      ) : (
        <PlacesTab places={travel.places} stops={travel.stops} actions={actions} onPlace={setLogPlace} />
      )}

      {tripFormEl}
      {deleteEl}
      {logEls}
      {spendingEl}
    </div>
  );
}

/** One line about the bucket list's travel goals (Step 174); the goals themselves live on the Bucket List. */
function TravelGoalsLine({ items, onOpenBucket }) {
  const goals = travelGoals(items);
  const done = goals.filter((g) => g.status === "done").length;
  return (
    <section className="bl-card tv-goals" aria-label="Travel goals" data-testid="travel-goals-card">
      <span>
        <b>Travel goals</b>{" "}
        <span className="section-count" data-testid="travel-goals-count">
          {goals.length ? `${done} of ${goals.length} done` : "none yet"}
        </span>
      </span>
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
  const inBook = useJournalLook().shown;
  return (
    <div className={`view bucket-view ${narrow ? "" : "is-wide"} ${inBook ? "is-ink" : ""}`}>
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
        <header className="nw-head page-head">
          <div>
            <p className="nw-eyebrow">Life · Bucket List</p>
            <h1 data-testid="bucket-hero-title">{bucketTitle(items)}</h1>
            <span className="nw-updated">Experiences, places and milestones you want to reach</span>
          </div>
          <div className="nw-head-right page-tools">
            <button type="button" className="button button-ghost" onClick={() => setItemForm({ category: "" })} title="Type any category when you add a goal">
              <PlusIcon size={16} /> New category
            </button>
            <button type="button" className="button button-primary" onClick={() => setItemForm({})}>
              <PlusIcon size={16} /> Add goal
            </button>
          </div>
        </header>
      )}
      {narrow ? (
        <PhoneBucket
          items={items}
          onEdit={(item) => setItemForm({ item })}
          onToggle={actions.toggleItem}
          onAdd={(category) => setItemForm(category ? { category } : {})}
        />
      ) : inBook ? (
        <WrittenGoals items={items} onEdit={(item) => setItemForm({ item })} onToggle={actions.toggleItem} onAdd={(category) => setItemForm({ category })} />
      ) : (
        <BucketTab
          items={items}
          onEdit={(item) => setItemForm({ item })}
          onToggle={actions.toggleItem}
          onAdd={(category) => setItemForm({ category })}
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
          message={`"${toDelete.name}" will be deleted. You can get it back from Settings → Trash for 30 days.`}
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
function PhoneTravel({ travel, today, next, spend, onPlan, onDays, onNew, onPlaces, onToggleGoal, onOpenBucket, onLog }) {
  const { places } = travel;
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
          <button type="button" className="trip-phone-days" onClick={() => onDays(next)} data-testid="trip-phone-days">
            Day by day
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
        <PhoneRow title="Map" sub="Everywhere you’ve been, on a globe" onClick={() => onLog("map")} testId="trip-phone-map" />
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
      {places.countries.length > 0 && (
        <>
          <GroupTitle>Stamps</GroupTitle>
          <CountryStamps places={places} />
          <GroupTitle>Continents</GroupTitle>
          <ContinentStamps places={places} />
        </>
      )}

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

function TripsTab({ trips, today, spend, onEdit, onItinerary, onSpending }) {
  const { upcoming, past } = groupTrips(trips);
  return (
    <>
      <section
        className="bl-card itinerary"
        aria-labelledby="trips-upcoming-title"
        data-testid="trips-upcoming"
      >
        <header className="dash-card-head">
          <h2 id="trips-upcoming-title">Upcoming trips</h2>
          <span className="section-count">
            {upcoming.length ? `${plural(upcoming.length, "trip")} · soonest first` : ""}
          </span>
        </header>
        {upcoming.length === 0 ? (
          <p className="dash-empty">
            No trips planned. Add one, then plan its dates, costs and activities in its trip plan.
          </p>
        ) : (
          <div className="itin-list">
            {upcoming.map((t) =>
              isIdea(t, spend) ? (
                <IdeaRow key={t.id} trip={t} onEdit={() => onEdit(t)} onItinerary={() => onItinerary(t)} />
              ) : (
                <TripRow key={t.id} trip={t} today={today} spend={spend} onEdit={() => onEdit(t)} onItinerary={() => onItinerary(t)} />
              ),
            )}
          </div>
        )}
      </section>
      {past.length > 0 && (
        <section
          className="bl-card been-there"
          aria-labelledby="trips-past-title"
          data-testid="trips-past"
        >
          <header className="dash-card-head">
            <h2 id="trips-past-title">Been there</h2>
            <span className="section-count">{plural(past.length, "trip")}</span>
          </header>
          <ul className="been-list">
            {past.map((t) => (
              <PastRow key={t.id} trip={t} spend={spend} onSpending={() => onSpending(t.id)} onEdit={() => onEdit(t)} onItinerary={() => onItinerary(t)} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** The figure strip: states, countries, continents and this year's finished trips (Step 174; it was a passport card). */
function TravelStrip({ places, trips, today }) {
  const p = placesSummary(places);
  const year = travelYear(trips, today);
  return (
    <section className="nw-strip" aria-label="Your travels" data-testid="travel-passport">
      <div data-testid="passport-states">
        <span className="nw-label">U.S. states</span>
        <b>
          {p.states}
          <small> / 50</small>
        </b>
        <small>visited</small>
      </div>
      <div data-testid="passport-countries">
        <span className="nw-label">Countries</span>
        <b>
          {p.countries}
          <small> / {SOVEREIGN_COUNTRIES}</small>
        </b>
        <small>{p.territories > 0 ? `+ ${plural(p.territories, "territory", "territories")}` : "visited"}</small>
      </div>
      <div data-testid="passport-continents">
        <span className="nw-label">Continents</span>
        <b>
          {p.continents.length}
          <small> / 7</small>
        </b>
        <small>{p.continents.length === 1 ? p.continents[0] : "visited"}</small>
      </div>
      <div data-testid="passport-year">
        <span className="nw-label">Trips this year</span>
        <b>{year.completed}</b>
        <small>{year.completed ? `completed · ${money(year.spent)} spent` : "none completed yet"}</small>
      </div>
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

/** Step 174 (BK1): one list grouped by category, with "Next up" and progress by category beside it. */
function BucketTab({ items, onEdit, onToggle, onAdd }) {
  const s = bucketSummary(items);
  const h = bucketHeadline(items);
  const groups = groupBucket(items);
  const going = items.filter((i) => i.status === "in-progress");
  const nextUp = items
    .filter((i) => i.status !== "done" && i.priority === "high")
    .sort((a, b) => (b.status === "in-progress") - (a.status === "in-progress"));
  const check = (item) => (
    <input type="checkbox" className="bucket-check" checked={item.status === "done"} onChange={() => onToggle(item.id)} aria-label={`Done: ${item.title}`} />
  );
  return (
    <>
      <section className="nw-strip" aria-label="Bucket list at a glance" data-testid="bucket-hero">
        <div data-testid="stat-bucket-percent">
          <span className="nw-label">Crossed off</span>
          <b>{s.percent}%</b>
          <small>
            {s.done} of {plural(s.total, "goal")}
          </small>
        </div>
        <div data-testid="stat-bucket-progress">
          <span className="nw-label">In progress</span>
          <b>{s.inProgress}</b>
          <small className="bk-clip">{going[0]?.title ?? "none started"}</small>
        </div>
        <div data-testid="stat-bucket-high">
          <span className="nw-label">High priority</span>
          <b>{h.highOpen}</b>
          <small>still to do</small>
        </div>
        <div data-testid="stat-bucket-latest">
          <span className="nw-label">Latest</span>
          <b className="bk-latest">{h.latest ? h.latest.title : "—"}</b>
          <small>{h.latest ? monthYear(h.latest.doneOn) : "nothing finished yet"}</small>
        </div>
      </section>
      <div className="nw-grid">
        <section className="bl-card nw-main bk-list" aria-label="Goals">
          {items.length === 0 && <p className="empty-state">No goals yet. Add experiences, places and milestones you want to reach.</p>}
          {groups.map((g, gi) => {
            const done = g.items.filter((i) => i.status === "done").length;
            return (
              <section key={g.name} className={`bk-group is-k${gi % 5}`} aria-label={g.name} data-testid="bucket-group">
                <header>
                  <h2>
                    <i className="bk-dot" aria-hidden="true" />
                    {g.name}
                  </h2>
                  <span className="section-count" data-testid="bucket-group-count">
                    {done} of {g.items.length} done
                  </span>
                </header>
                <ul>
                  {g.items.map((item) => (
                    <li key={item.id} className={`bucket-row ${item.status === "done" ? "is-done" : ""}`} data-testid="bucket-row">
                      {check(item)}
                      <span className="bucket-row-name">
                        <button type="button" className="bill-name" onClick={() => onEdit(item)}>
                          {item.title}
                        </button>
                        {item.location && <span className="bucket-row-place">{item.location}</span>}
                      </span>
                      <span className="bk-tags">
                        {item.status === "in-progress" && <span className="chip-tag is-soon">In progress</span>}
                        {item.status !== "done" && item.priority === "high" && <span className="chip-tag is-bad">High</span>}
                        {item.status === "done" && item.doneOn && <span className="bucket-row-when">{monthYear(item.doneOn)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                <button type="button" className="text-button bk-add" onClick={() => onAdd(g.name === "Other" ? "" : g.name)}>
                  + Add to {g.name}
                </button>
              </section>
            );
          })}
        </section>
        <aside className="nw-side">
          <section className="bl-card" aria-label="Next up" data-testid="bucket-next">
            <header className="dash-card-head">
              <h2>Next up</h2>
              <span className="section-count">high priority</span>
            </header>
            {nextUp.length === 0 ? (
              <p className="dash-empty">Give a goal high priority and it shows here.</p>
            ) : (
              <ul className="bk-next">
                {nextUp.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <button type="button" className="text-button" onClick={() => onEdit(item)}>
                      {item.title}
                    </button>
                    <span>{item.status === "in-progress" ? "In progress" : "Not started"}</span>
                  </li>
                ))}
                {nextUp.length > 6 && <li className="dash-more">+{nextUp.length - 6} more in the list</li>}
              </ul>
            )}
          </section>
          {groups.length > 0 && (
            <section className="bl-card" aria-label="By category" data-testid="bucket-bars">
              <header className="dash-card-head">
                <h2>By category</h2>
              </header>
              <ul className="bk-bars">
                {groups.map((g, gi) => {
                  const done = g.items.filter((i) => i.status === "done").length;
                  return (
                    <li key={g.name} className={`is-k${gi % 5}`}>
                      <span>
                        {g.name}
                        <small>
                          {done} of {g.items.length}
                        </small>
                      </span>
                      <i aria-hidden="true">
                        <b style={{ width: `${(done / g.items.length) * 100}%` }} />
                      </i>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </aside>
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
function PlacesTab({ places, stops = [], actions, onPlace }) {
  const s = placesSummary(places);
  const logged = loggedCounts(stops);
  const loggedStops = [...logged.values()].reduce((n, p) => n + p.n, 0);
  return (
    <div className="places-tab">
      <section className="places-strip" data-testid="places-intro" aria-label="Places in numbers">
        <div data-testid="stat-states">
          <b>{s.states}</b>
          <span>of 50 states</span>
        </div>
        <div data-testid="stat-countries">
          <b>{s.countries}</b>
          <span>
            of {SOVEREIGN_COUNTRIES} countries
            {s.territories ? ` + ${plural(s.territories, "territory", "territories")}` : ""}
          </span>
        </div>
        <div data-testid="stat-continents">
          <b>{s.continents.length}</b>
          <span>of 7 continents</span>
        </div>
        {loggedStops > 0 && (
          <div data-testid="stat-logged">
            <b>{loggedStops}</b>
            <span>stops in your Travel Log</span>
          </div>
        )}
      </section>
      <p className="places-hint">
        Tap a state to mark it visited, or tap it again to take it off.{loggedStops > 0 ? " A number shows stops in your Travel Log; tap it to open that place." : ""}
      </p>
      <Regions places={places} stops={stops} actions={actions} onPlace={onPlace} />

      <div className="places-world">
        <WorldContinents places={places} />
        <Countries places={places} stops={stops} actions={actions} onPlace={onPlace} />
      </div>
      <LoggedPlaces stops={stops} shown={shownPlaces(places)} onPlace={onPlace} />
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
  const has = (k) => !t.given || t.given.includes(k); // Step 261: a file can carry just part of a trip
  const days = Object.keys(t.voyage?.stops ?? {}).length;
  return [
    has("startDate") && tripDates(t),
    has("status") && label(TRIP_STATUSES, t.status),
    t.budget !== null && `budget ${formatMoney(t.budget)}`,
    (t.costs.length || t.excursions.length) &&
      `estimated ${formatMoney(m.estimated)}`,
    t.finalCost !== null && `final ${formatMoney(t.finalCost)}`,
    days > 0 && `ports and times for ${plural(days, "day")}`,
    t.voyage?.packing.length > 0 && `${plural(t.voyage.packing.length, "thing")} to pack`,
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
