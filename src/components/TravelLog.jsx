// Step 131: the Travel Log on Travel — the Journal tab (every past trip on a timeline, its stops
// rated and its experiences as tags, figures and "Would go back" on the side), the Experiences tab
// (filter chips and a table), forms to add or change a stop or an experience, and place pages
// (a state or country: your stops, experiences, planned trips and bucket goals there).
// On a phone both tabs are short lists; a trip opens as a panel.

import { useState } from "react";
import { formatMoney, parseAmount } from "../lib/money";
import {
  ANSWERS,
  experienceChips,
  filterExperiences,
  goBack,
  EXPERIENCE_KINDS,
  experienceTrips,
  journal,
  logFigures,
  loggedCounts,
  placePage,
  whenLabel,
  whereLabel,
} from "../lib/travelLog";
import { wideScreen } from "../hooks/useNarrowScreen";
import { PlusIcon } from "./Icons";
import { ConfirmDialog, Modal } from "./Modal";
import { GroupTitle, PhoneRow, Rows } from "./MoneyPhone";

const usd = (n) => formatMoney(n, { whole: true });
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const answerLabel = (a) => (a ? a[0].toUpperCase() + a.slice(1) : "");

function Score({ value }) {
  if (value === null || value === undefined) return null;
  const tone = value >= 8 ? "is-high" : value >= 6 ? "is-mid" : "is-low";
  return (
    <span className={`log-score ${tone}`} aria-label={`Rated ${value} of 10`}>
      {value}
    </span>
  );
}

/** Where a stop is, linked to its place page (state for the U.S., country elsewhere). */
function placeOf(x) {
  if (x.country && x.country.toLowerCase() !== "united states")
    return { kind: "country", name: x.country };
  if (x.state) return { kind: "state", name: x.state };
  return x.country ? { kind: "country", name: x.country } : null;
}

// ---------- Journal ----------

export function JournalTab({ travel, onAddStop, onEditStop, onEditExperience, onPlace }) {
  const entries = journal(travel.stops, travel.experiences);
  const f = logFigures(travel.stops, travel.experiences);
  const back = goBack(travel.stops);
  if (!entries.length)
    return (
      <div className="dash-card log-empty" data-testid="journal-empty">
        <p>
          The Journal keeps every trip you&apos;ve taken: each place you stopped, how you&apos;d rate it,
          and what you did there. Log a past trip to start, or load your Travel Log file in Settings → Import.
        </p>
        <button type="button" className="button button-primary" onClick={() => onAddStop({})}>
          <PlusIcon size={14} /> Log a past trip
        </button>
      </div>
    );
  let year = null;
  return (
    <div className="log-layout">
      <div className="log-timeline" data-testid="journal">
        {entries.map((t) => {
          const showYear = t.year !== year;
          year = t.year;
          return (
            <div key={t.trip}>
              {showYear && <h2 className="log-year">{t.year || "No date"}</h2>}
              <article className="dash-card log-trip" data-testid="journal-trip">
                <header className="log-trip-head">
                  <span className="log-when">{whenLabel(t.start.slice(0, 7))}</span>
                  <div className="log-trip-title">
                    <h3>{t.trip}</h3>
                    {t.facts.length > 0 && <p className="log-facts">{t.facts.join(" · ")}</p>}
                  </div>
                  {t.cost !== null && <span className="log-cost">{usd(t.cost)}</span>}
                  <Score value={t.rating} />
                </header>
                <ul className="log-stops">
                  {t.stops.map((s) => {
                    const place = placeOf(s);
                    return (
                      <li key={s.id} data-testid="journal-stop">
                        <button type="button" className="log-stop" onClick={() => onEditStop(s)}>
                          <b>{s.city || s.destination || s.state || s.country}</b>{" "}
                          <span className="log-where">
                            {[s.city || s.destination ? s.state : "", s.country === "United States" ? "US" : s.country]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        </button>
                        {place && (
                          <button
                            type="button"
                            className="text-button log-place-link"
                            onClick={() => onPlace(place)}
                            aria-label={`Open ${place.name}`}
                          >
                            {place.name} ›
                          </button>
                        )}
                        <Score value={s.rating} />
                      </li>
                    );
                  })}
                </ul>
                <div className="log-tags">
                  {t.experiences.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className="log-tag"
                      onClick={() => onEditExperience(e)}
                      data-testid="journal-tag"
                    >
                      {e.name}
                      {e.favorite ? " ★" : ""}
                    </button>
                  ))}
                  <button type="button" className="text-button log-add-stop" onClick={() => onAddStop({ trip: t.trip })}>
                    + Add a stop
                  </button>
                </div>
              </article>
            </div>
          );
        })}
      </div>
      <aside className="log-side">
        <section className="log-figures" aria-label="Travel figures" data-testid="log-figures">
          <div>
            <span>Trips taken</span>
            <b data-testid="log-trips">{f.trips}</b>
            {f.since && <small>since {f.since}</small>}
          </div>
          <div>
            <span>Cities &amp; places</span>
            <b>{f.places}</b>
            <small>
              in {plural(f.countries, "country", "countries")} · {plural(f.states, "state")}
            </small>
          </div>
          <div>
            <span>Average rating</span>
            <b>{f.rating ?? "—"}</b>
            <small>{plural(f.high, "stop")} rated 9 or 10</small>
          </div>
          <div>
            <span>Experiences</span>
            <b>{f.experiences}</b>
            <small>{plural(f.favorites, "favourite")}</small>
          </div>
          {f.costTrips > 0 && (
            <div className="log-figure-wide">
              <span>Spent on trips</span>
              <b>{usd(f.spent)}</b>
              <small>from {plural(f.costTrips, "trip")} with costs</small>
            </div>
          )}
        </section>
        {back.length > 0 && (
          <section className="dash-card log-back" aria-labelledby="log-back-title" data-testid="log-go-back">
            <h2 id="log-back-title">Would go back</h2>
            <ul>
              {back.map((s) => (
                <li key={s.id}>
                  <span>
                    <b>{s.city || s.destination}</b> <span className="log-where">{s.country === "United States" ? s.state : s.country}</span>
                  </span>
                  {s.visits > 1 && <small className="log-visits">{s.visits} visits</small>}
                  <Score value={s.rating} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}

// ---------- Experiences ----------

export function ExperiencesTab({ experiences, onAdd, onEdit, onToggleFavorite }) {
  const [chip, setChip] = useState("all");
  const chips = experienceChips(experiences);
  const list = filterExperiences(experiences, chip);
  if (!experiences.length)
    return (
      <div className="dash-card log-empty" data-testid="experiences-empty">
        <p>Landmarks, meals, tours and moments worth remembering, each linked to a trip.</p>
        <button type="button" className="button button-primary" onClick={onAdd}>
          <PlusIcon size={14} /> Add an experience
        </button>
      </div>
    );
  return (
    <div className="log-experiences">
      <div className="log-chips" role="group" aria-label="Show">
        {chips.map((c) => (
          <button key={c.id} type="button" className="log-chip" aria-pressed={chip === c.id} onClick={() => setChip(c.id)}>
            {c.label} {c.count}
          </button>
        ))}
      </div>
      <div className="dash-card log-table-card">
        <table className="log-table" data-testid="experiences-table">
          <thead>
            <tr>
              <th aria-label="Favourite" />
              <th>Experience</th>
              <th>Trip</th>
              <th>Where</th>
              <th>Kind</th>
              <th>Rating</th>
              <th>Recommend</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id} data-testid="experience-row">
                <td>
                  <button
                    type="button"
                    className={`log-star ${e.favorite ? "is-on" : ""}`}
                    aria-pressed={e.favorite}
                    aria-label={`Favourite: ${e.name}`}
                    onClick={() => onToggleFavorite(e)}
                  >
                    {e.favorite ? "★" : "☆"}
                  </button>
                </td>
                <td>
                  <button type="button" className="log-name" onClick={() => onEdit(e)}>
                    {e.name}
                  </button>
                </td>
                <td className="log-muted">{experienceTrips(e).join(" · ")}</td>
                <td>{whereLabel(e) || "—"}</td>
                <td>{e.category && <span className="log-kind">{e.category}</span>}</td>
                <td>
                  <Score value={e.rating} />
                </td>
                <td>{answerLabel(e.recommend)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="field-hint">Each experience links to a trip; the trip&apos;s Journal entry lists it. Tap ☆ to make one a favourite.</p>
    </div>
  );
}

// ---------- Place pages ----------

/** What the Travel Log knows about one state or country (desktop pop-up; the phone shows it in Places). */
export function PlaceLog({ travel, place, onPlan, compact = false }) {
  const p = placePage(travel, place);
  const Head = compact ? GroupTitle : "h3";
  const back = p.stops.filter((s) => s.visitAgain === "yes").length;
  return (
    <div className="log-place" data-testid="place-log">
      <p className="log-place-sub" data-testid="place-log-sub">
        {p.stops.length
          ? `${plural(p.stops.length, "stop")} on ${plural(p.trips, "trip")}${p.rating !== null ? ` · average ${p.rating}` : ""}${p.experiences.length ? ` · ${plural(p.experiences.length, "experience")}` : ""}${back ? " · would go back" : ""}`
          : "Nothing in your Travel Log here yet."}
      </p>
      {(p.stops.length > 0 || p.experiences.length > 0) && (
        <div className="log-place-cards">
          {p.stops.length > 0 && (
            <section className="log-place-card" aria-label="Stops">
              <Head className="log-place-head">Stops ({p.stops.length})</Head>
              <ul className="log-place-list" data-testid="place-log-stops">
                {p.stops.map((s) => (
                  <li key={s.id}>
                    <span>
                      <b>{s.city || s.destination || place.name}</b>
                      <small>
                        {s.trip}
                        {s.highlights ? ` · ${s.highlights}` : ""}
                      </small>
                    </span>
                    <span className="log-place-when">{whenLabel(s.start)}</span>
                    <Score value={s.rating} />
                    {s.visitAgain === "yes" && <span className="log-pill is-yes">Would go back</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {p.experiences.length > 0 && (
            <section className="log-place-card" aria-label="Experiences">
              <Head className="log-place-head">Experiences ({p.experiences.length})</Head>
              <ul className="log-place-list" data-testid="place-log-experiences">
                {p.experiences.map((e) => (
                  <li key={e.id}>
                    <span>
                      <b>
                        {e.name}
                        {e.favorite ? " ★" : ""}
                      </b>
                      <small>{experienceTrips(e).join(" · ")}</small>
                    </span>
                    {e.category && <span className="log-tag is-static">{e.category}</span>}
                    <Score value={e.rating} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {!compact && (p.planned.length > 0 || p.bucket.length > 0) && (
        <section className="log-place-card log-place-more">
          {p.planned.length > 0 && (
            <>
              <Head className="log-place-head">Planned trips there</Head>
              <ul className="log-place-list">
                {p.planned.map((t) => (
                  <li key={t.id}>
                    <button type="button" className="text-button" onClick={() => onPlan?.(t)}>
                      {t.name} ›
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {p.bucket.length > 0 && (
            <>
              <Head className="log-place-head">Bucket list here</Head>
              <ul className="log-place-list">
                {p.bucket.map((b) => (
                  <li key={b.id}>{b.title}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}

export function PlaceLogModal({ travel, place, onPlan, onClose }) {
  return (
    <Modal title={place.name} onClose={onClose} width={900} labelledBy="place-log-title">
      <PlaceLog travel={travel} place={place} onPlan={onPlan} />
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

/**
 * Batch 3 (TR2): logged places that the Places cards don't already show with a number (a country
 * that isn't on your countries list, or a state name that isn't one of the 50). Each opens its page.
 */
export function LoggedPlaces({ stops, shown = new Set(), onPlace }) {
  const list = [...loggedCounts(stops).entries()]
    .filter(([key]) => !shown.has(key))
    .map(([, p]) => p)
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  if (!list.length) return null;
  return (
    <section className="dash-card log-logged" aria-labelledby="log-logged-title" data-testid="logged-places">
      <header className="dash-card-head">
        <h2 id="log-logged-title">Also in your Travel Log</h2>
        <span className="section-count">{plural(list.length, "place")}</span>
      </header>
      <ul className="place-chips">
        {list.map((p) => (
          <li key={`${p.kind}|${p.name}`}>
            <button type="button" className="log-tag" onClick={() => onPlace(p)}>
              {p.name} · {p.n}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Phone ----------

export function PhoneJournal({ travel, onAddStop, onEditStop, onEditExperience, onBack }) {
  const [open, setOpen] = useState(null); // trip name
  const entries = journal(travel.stops, travel.experiences);
  const f = logFigures(travel.stops, travel.experiences);
  const t = open && entries.find((x) => x.trip === open);
  return (
    <div className="travel-phone" data-testid="phone-journal">
      <button type="button" className="button button-ghost button-small note-back" onClick={onBack}>
        <span aria-hidden="true">‹</span> Travel
      </button>
      {entries.length > 0 && (
        <p className="log-phone-figures" data-testid="log-phone-figures">
          <b>{f.trips}</b> trips · <b>{f.places}</b> places · <b>{f.rating ?? "—"}</b> avg · <b>{f.experiences}</b> done
        </p>
      )}
      <div className="phone-group-head">
        <GroupTitle>Journal</GroupTitle>
        <button type="button" className="text-button phone-group-link" onClick={() => onAddStop({})}>
          + Log a trip
        </button>
      </div>
      {entries.length ? (
        <Rows label="Journal" testId="journal-phone-rows">
          {entries.map((e) => (
            <PhoneRow
              key={e.trip}
              title={e.trip}
              sub={[whenLabel(e.start.slice(0, 7)), e.stops.map((s) => s.city || s.destination || s.state).join(" · ")]
                .filter(Boolean)
                .join(" · ")}
              num={e.rating ?? null}
              onClick={() => setOpen(e.trip)}
              testId="journal-phone-row"
            />
          ))}
        </Rows>
      ) : (
        <p className="phone-empty">No past trips yet. Log one, or load your Travel Log file in Settings → Import.</p>
      )}
      {t && (
        <Modal title={t.trip} onClose={() => setOpen(null)} width={480} labelledBy="journal-trip-title">
          <p className="log-place-sub">{[whenLabel(t.start.slice(0, 7)), ...t.facts, t.cost !== null && usd(t.cost)].filter(Boolean).join(" · ")}</p>
          <GroupTitle>Stops</GroupTitle>
          <Rows label="Stops">
            {t.stops.map((s) => (
              <PhoneRow key={s.id} title={s.city || s.destination || s.state || s.country} sub={whereLabel(s)} num={s.rating ?? null} onClick={() => onEditStop(s)} />
            ))}
          </Rows>
          {t.experiences.length > 0 && (
            <>
              <GroupTitle>Experiences</GroupTitle>
              <Rows label="Experiences">
                {t.experiences.map((e) => (
                  <PhoneRow key={e.id} title={`${e.name}${e.favorite ? " ★" : ""}`} sub={e.category} num={e.rating ?? null} onClick={() => onEditExperience(e)} />
                ))}
              </Rows>
            </>
          )}
          <div className="modal-actions">
            <button type="button" className="button button-ghost" onClick={() => onAddStop({ trip: t.trip })}>
              + Add a stop
            </button>
            <button type="button" className="button button-primary" onClick={() => setOpen(null)}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function PhoneExperiences({ experiences, onAdd, onEdit, onBack }) {
  const [chip, setChip] = useState("all");
  const chips = experienceChips(experiences);
  const list = filterExperiences(experiences, chip);
  return (
    <div className="travel-phone" data-testid="phone-experiences">
      <button type="button" className="button button-ghost button-small note-back" onClick={onBack}>
        <span aria-hidden="true">‹</span> Travel
      </button>
      <div className="phone-group-head">
        <select className="log-phone-filter" value={chip} onChange={(e) => setChip(e.target.value)} aria-label="Show">
          {chips.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} ({c.count})
            </option>
          ))}
        </select>
        <button type="button" className="text-button phone-group-link" onClick={onAdd}>
          + Add
        </button>
      </div>
      {list.length ? (
        <Rows label="Experiences" testId="experiences-phone-rows">
          {list.map((e) => (
            <PhoneRow
              key={e.id}
              title={`${e.favorite ? "★ " : ""}${e.name}`}
              sub={[e.category, whereLabel(e) || experienceTrips(e).join(", ")].filter(Boolean).join(" · ")}
              num={e.rating ?? null}
              onClick={() => onEdit(e)}
            />
          ))}
        </Rows>
      ) : (
        <p className="phone-empty">No experiences yet.</p>
      )}
    </div>
  );
}

// ---------- Forms ----------

const STOP_FIELDS = [
  ["city", "City or place", "e.g. Estes Park"],
  ["state", "State / province", ""],
  ["country", "Country", "e.g. United States"],
];

export function StopForm({ stop, tripNames, onSave, onDelete, onClose }) {
  const editing = Boolean(stop?.id);
  const [f, setF] = useState(() => ({
    trip: stop?.trip ?? "",
    city: stop?.city || stop?.destination || "",
    state: stop?.state ?? "",
    country: stop?.country ?? "United States",
    start: stop?.start ?? "",
    end: stop?.end ?? "",
    rating: stop?.rating ?? "",
    cost: stop?.cost ?? "",
    type: stop?.type ?? "",
    transport: stop?.transport ?? "",
    with: stop?.with ?? "",
    stay: stop?.stay ?? "",
    highlights: stop?.highlights ?? "",
    visitAgain: stop?.visitAgain ?? "",
    notes: stop?.notes ?? "",
  }));
  const [error, setError] = useState("");
  const set = (k) => (e) => (setF((o) => ({ ...o, [k]: e.target.value })), setError(""));
  const submit = (e) => {
    e.preventDefault();
    if (!f.trip.trim()) return setError("Which trip was this? Give it a trip name.");
    if (!(f.city.trim() || f.state.trim() || f.country.trim())) return setError("Add where you went.");
    const cost = parseAmount(String(f.cost));
    if (Number.isNaN(cost)) return setError("Cost isn't a valid amount.");
    const keepDestination = stop?.destination && !stop?.city && f.city === stop.destination;
    onSave({
      ...f,
      city: keepDestination ? "" : f.city,
      destination: keepDestination ? stop.destination : stop?.destination ?? "",
      rating: f.rating === "" ? null : Number(f.rating),
      cost,
    });
  };
  return (
    <Modal title={editing ? "Edit stop" : stop?.trip ? `Add a stop to ${stop.trip}` : "Log a past trip"} onClose={onClose} width={560} labelledBy="stop-form-title">
      <form onSubmit={submit} className="task-form log-form" noValidate data-testid="stop-form">
        <label className="field">
          <span className="field-label">Trip name</span>
          <input type="text" value={f.trip} onChange={set("trip")} list="log-trip-names" maxLength={200} placeholder="e.g. Mountain Weekend" autoFocus={wideScreen() && !stop?.trip} />
          {editing && f.trip.trim() && f.trip.trim() !== stop.trip && !tripNames.some((n) => n.toLowerCase() === f.trip.trim().toLowerCase()) && (
            <span className="field-hint">Renames the whole trip, with its other stops and experiences.</span>
          )}
          <datalist id="log-trip-names">
            {tripNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <div className="field-row log-three">
          {STOP_FIELDS.map(([k, l, ph]) => (
            <label key={k} className="field">
              <span className="field-label">{l}</span>
              <input type="text" value={f[k]} onChange={set(k)} maxLength={200} placeholder={ph} />
            </label>
          ))}
        </div>
        <div className="field-row log-three">
          <label className="field">
            <span className="field-label">From</span>
            <input type="date" value={f.start.length === 7 ? `${f.start}-01` : f.start} onChange={set("start")} aria-label="From" />
          </label>
          <label className="field">
            <span className="field-label">To</span>
            <input type="date" value={f.end.length === 7 ? `${f.end}-01` : f.end} onChange={set("end")} aria-label="To" />
          </label>
          <label className="field">
            <span className="field-label">Rating (1–10)</span>
            <select value={f.rating ?? ""} onChange={set("rating")} aria-label="Rating">
              <option value="">—</option>
              {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="field-row log-three">
          <label className="field">
            <span className="field-label">Kind of trip</span>
            <input type="text" value={f.type} onChange={set("type")} maxLength={200} placeholder="e.g. Road trip" />
          </label>
          <label className="field">
            <span className="field-label">Getting there</span>
            <input type="text" value={f.transport} onChange={set("transport")} maxLength={200} placeholder="e.g. Car" />
          </label>
          <label className="field">
            <span className="field-label">With</span>
            <input type="text" value={f.with} onChange={set("with")} maxLength={200} placeholder="e.g. family" />
          </label>
        </div>
        <div className="field-row log-three">
          <label className="field">
            <span className="field-label">Stayed at</span>
            <input type="text" value={f.stay} onChange={set("stay")} maxLength={200} placeholder="e.g. Cabin" />
          </label>
          <label className="field">
            <span className="field-label">Cost</span>
            <input type="text" inputMode="decimal" value={f.cost ?? ""} onChange={set("cost")} placeholder="0" aria-label="Cost" />
          </label>
          <label className="field">
            <span className="field-label">Go back?</span>
            <select value={f.visitAgain} onChange={set("visitAgain")} aria-label="Go back?">
              <option value="">—</option>
              {ANSWERS.map((a) => (
                <option key={a} value={a}>
                  {answerLabel(a)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field-label">Highlights</span>
          <input type="text" value={f.highlights} onChange={set("highlights")} maxLength={600} />
        </label>
        <label className="field">
          <span className="field-label">Notes</span>
          <textarea value={f.notes} onChange={set("notes")} rows={2} maxLength={2000} />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={onDelete}>
              Delete stop
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? "Save" : "Add stop"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ExperienceForm({ experience, tripNames, onSave, onDelete, onClose }) {
  const editing = Boolean(experience?.id);
  const [f, setF] = useState(() => ({
    name: experience?.name ?? "",
    trips: experience ? (experienceTrips(experience).length ? experienceTrips(experience) : [""]) : [""],
    venue: experience?.venue ?? "",
    city: experience?.city ?? "",
    state: experience?.state ?? "",
    country: experience?.country ?? "",
    category: experience?.category ?? "",
    date: experience?.date ?? "",
    rating: experience?.rating ?? "",
    favorite: experience?.favorite ?? false,
    recommend: experience?.recommend ?? "",
    notes: experience?.notes ?? "",
  }));
  const [error, setError] = useState("");
  const set = (k) => (e) => (setF((o) => ({ ...o, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value })), setError(""));
  const submit = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setError("What was the experience? Give it a name.");
    const trips = f.trips.map((t) => t.trim()).filter(Boolean);
    onSave({ ...f, trips, trip: trips[0] ?? "", rating: f.rating === "" ? null : Number(f.rating) });
  };
  return (
    <Modal title={editing ? "Edit experience" : "Add an experience"} onClose={onClose} width={560} labelledBy="exp-form-title">
      <form onSubmit={submit} className="task-form log-form" noValidate data-testid="experience-form">
        <label className="field">
          <span className="field-label">Experience</span>
          <input type="text" value={f.name} onChange={set("name")} maxLength={200} placeholder="e.g. Snorkel tour" autoFocus={wideScreen()} />
        </label>
        <div className="field-row">
          <div className="field">
            <span className="field-label">{f.trips.length > 1 ? "Trips" : "Trip"}</span>
            {f.trips.map((t, i) => (
              <div key={i} className="log-trip-pick">
                <input
                  type="text"
                  value={t}
                  onChange={(e) => setF((o) => ({ ...o, trips: o.trips.map((x, j) => (j === i ? e.target.value : x)) }))}
                  list="log-exp-trips"
                  maxLength={200}
                  aria-label={i === 0 ? "Trip" : `Trip ${i + 1}`}
                />
                {f.trips.length > 1 && (
                  <button type="button" className="icon-button" onClick={() => setF((o) => ({ ...o, trips: o.trips.filter((_, j) => j !== i) }))} aria-label={`Remove trip ${i + 1}`}>
                    ×
                  </button>
                )}
              </div>
            ))}
            {f.trips.length < 12 && (
              <button type="button" className="text-button log-add-trip" onClick={() => setF((o) => ({ ...o, trips: [...o.trips, ""] }))}>
                + Another trip
              </button>
            )}
            <datalist id="log-exp-trips">
              {tripNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </div>
          <label className="field">
            <span className="field-label">Kind</span>
            <select value={f.category} onChange={set("category")} aria-label="Kind">
              <option value="">Choose a kind</option>
              {EXPERIENCE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
              {f.category && !EXPERIENCE_KINDS.includes(f.category) && <option value={f.category}>{f.category}</option>}
            </select>
          </label>
        </div>
        <div className="field-row log-three">
          <label className="field">
            <span className="field-label">City</span>
            <input type="text" value={f.city} onChange={set("city")} maxLength={200} />
          </label>
          <label className="field">
            <span className="field-label">State / province</span>
            <input type="text" value={f.state} onChange={set("state")} maxLength={200} />
          </label>
          <label className="field">
            <span className="field-label">Country</span>
            <input type="text" value={f.country} onChange={set("country")} maxLength={200} />
          </label>
        </div>
        <div className="field-row log-three">
          <label className="field">
            <span className="field-label">Rating (1–10)</span>
            <select value={f.rating ?? ""} onChange={set("rating")} aria-label="Rating">
              <option value="">—</option>
              {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Recommend?</span>
            <select value={f.recommend} onChange={set("recommend")} aria-label="Recommend?">
              <option value="">—</option>
              {ANSWERS.map((a) => (
                <option key={a} value={a}>
                  {answerLabel(a)}
                </option>
              ))}
            </select>
          </label>
          <label className="field log-fav">
            <input type="checkbox" checked={f.favorite} onChange={set("favorite")} /> ★ Favourite
          </label>
        </div>
        <label className="field">
          <span className="field-label">Notes</span>
          <textarea value={f.notes} onChange={set("notes")} rows={2} maxLength={2000} />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? "Save" : "Add experience"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** All the Travel Log pop-ups (forms and delete confirms), driven by one `edit` state. */
export function LogDialogs({ travel, edit, setEdit, actions }) {
  const [confirm, setConfirm] = useState(null);
  const names = [...new Set([...travel.stops.map((s) => s.trip), ...travel.trips.map((t) => t.name)])].sort();
  return (
    <>
      {edit?.kind === "stop" && (
        <StopForm
          stop={edit.item}
          tripNames={names}
          onClose={() => setEdit(null)}
          onSave={(fields) => {
            if (edit.item?.id) actions.editStop(edit.item.id, fields);
            else actions.addStop(fields);
            setEdit(null);
          }}
          onDelete={() => (setConfirm({ kind: "stop", item: edit.item }), setEdit(null))}
        />
      )}
      {edit?.kind === "experience" && (
        <ExperienceForm
          experience={edit.item}
          tripNames={names}
          onClose={() => setEdit(null)}
          onSave={(fields) => {
            if (edit.item?.id) actions.editExperience(edit.item.id, fields);
            else actions.addExperience(fields);
            setEdit(null);
          }}
          onDelete={() => (setConfirm({ kind: "experience", item: edit.item }), setEdit(null))}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.kind === "stop" ? "Delete this stop?" : "Delete this experience?"}
          message={`"${confirm.item.name || confirm.item.city || confirm.item.destination || confirm.item.trip}" will be deleted from your Travel Log.`}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm.kind === "stop") actions.deleteStop(confirm.item.id);
            else actions.deleteExperience(confirm.item.id);
            setConfirm(null);
          }}
        />
      )}
    </>
  );
}

// ---------- Batch 2 (item 9): add a completed trip to the Journal ----------

export function TripToLogPanel({ trip, draft, onAdd, onClose }) {
  const [where, setWhere] = useState(draft?.stop.destination ?? "");
  const [picked, setPicked] = useState(() => new Set((draft?.activities ?? []).map((a) => a.id)));
  if (!draft) return null;
  const when = [whenLabel(draft.stop.start), draft.stop.end && draft.stop.end !== draft.stop.start ? whenLabel(draft.stop.end) : ""].filter(Boolean).join(" – ");
  return (
    <Modal title={`Add ${trip.name} to your Travel Log?`} onClose={onClose} width={480} sheet={!wideScreen()}>
      <form
        className="task-form"
        data-testid="trip-to-log"
        onSubmit={(e) => {
          e.preventDefault();
          if (!where.trim()) return;
          onAdd(
            { ...draft.stop, destination: where.trim() },
            draft.activities.filter((a) => picked.has(a.id)).map((a) => ({ name: a.name, date: a.date })),
          );
        }}
      >
        <p className="field-hint">The trip is added to your Journal so you can rate it and note what you&apos;d do again.</p>
        <label className="field">
          <span className="field-label">Where</span>
          <input type="text" value={where} onChange={(e) => setWhere(e.target.value)} maxLength={200} aria-label="Where" />
        </label>
        {when && <p className="log-offer-when">{when}</p>}
        {draft.activities.length > 0 && (
          <fieldset className="log-offer-acts">
            <legend>Add these activities as experiences</legend>
            {draft.activities.map((a) => (
              <label key={a.id} className="log-offer-act">
                <input
                  type="checkbox"
                  checked={picked.has(a.id)}
                  onChange={() =>
                    setPicked((p) => {
                      const n = new Set(p);
                      if (n.has(a.id)) n.delete(a.id);
                      else n.add(a.id);
                      return n;
                    })
                  }
                />
                {a.name}
              </label>
            ))}
          </fieldset>
        )}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Not now
          </button>
          <button type="submit" className="button button-primary" disabled={!where.trim()}>
            Add to Journal
          </button>
        </div>
      </form>
    </Modal>
  );
}
