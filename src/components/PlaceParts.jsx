// The places you've been, in pieces: ink stamps, the states by region, continents and countries. Moved out of Travel.jsx
// in Step 246 so the book's passport page (JournalTrips.jsx) can show them too.

import { useState } from "react";
import { CONTINENTS, SOVEREIGN_COUNTRIES, US_REGIONS, continentCounts, placesSummary, regionProgress } from "../lib/travel";
import { loggedCounts } from "../lib/travelLog";
import { plural } from "../lib/tripText";
import { CloseIcon, PlusIcon } from "./Icons";

/** One ink stamp (Step 231): the same name always gets the same shape, ink and tilt. Only short names fit an oval. */
function stampLook(name) {
  const n = [...name].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7);
  return `is-ink${n % 5} is-shape${n % 3 === 1 && name.length > 7 ? 0 : n % 3} is-tilt${n % 4}${name.length > 13 ? " is-long" : ""}`;
}

/** The seven continents as stamps: inked once you've been, a faint outline until then. */
export function ContinentStamps({ places, itemTestId }) {
  return (
    <ul className="tv-stamps is-continents" aria-label="Continents visited">
      {continentCounts(places.countries).map((c) => {
        const been = c.countries + c.territories > 0;
        return (
          <li key={c.name} className={`tv-stamp ${been ? `is-on ${stampLook(c.name)}` : "is-blank"}`} data-testid={itemTestId}>
            <b>{c.name}</b>
            <span className="place-continent-count">
              {been
                ? [c.countries && plural(c.countries, "country", "countries"), c.territories && plural(c.territories, "territory", "territories")].filter(Boolean).join(" + ")
                : "still to go"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function ContinentsCard({ places }) {
  const p = placesSummary(places);
  return (
    <section className="bl-card" aria-label="Continents" data-testid="travel-continents">
      <header className="dash-card-head">
        <h2>Continents</h2>
        <span className="section-count">{p.continents.length} of 7</span>
      </header>
      <ContinentStamps places={places} />
    </section>
  );
}

/** Every country and territory you've been to, as stamps. */
export function CountryStamps({ places }) {
  return (
    <ul className="tv-stamps" aria-label="Stamps">
      {places.countries.map((c) => (
        <li key={c.name} className={`tv-stamp is-on ${stampLook(c.name)}`} data-testid="travel-stamp">
          <b>{c.name}</b>
          <span>{c.territory ? "Territory" : c.continent}</span>
        </li>
      ))}
    </ul>
  );
}

/** Every country and territory you've been to, and "Add a stamp", which opens Places. */
export function StampsCard({ places, onAdd }) {
  const p = placesSummary(places);
  return (
    <section className="bl-card" aria-label="Stamps" data-testid="travel-stamps">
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
      {places.countries.length === 0 && <p className="dash-empty">No countries yet. Add the ones you’ve been to.</p>}
      <CountryStamps places={places} />
      <button type="button" className="text-button tv-add" onClick={onAdd}>
        + Add a stamp
      </button>
    </section>
  );
}

// ---------- Places ----------

/** Batch 3 (TR2): stops in your Travel Log show as a number on their state or country; tap it to open the place page. */
function Badge({ stops, kind, name, onPlace }) {
  const p = loggedCounts(stops).get(`${kind}|${name.toLowerCase()}`);
  return p && onPlace ? (
    <button type="button" className="place-badge" onClick={() => onPlace({ kind, name: p.name })} aria-label={`Open ${name}: ${plural(p.n, "stop")} in your Travel Log`} data-testid="place-badge">
      {p.n}
    </button>
  ) : null;
}

/** The four U.S. regions, each state a button that marks it visited. */
export function Regions({ places, stops, actions, onPlace }) {
  const regions = regionProgress(places.states);
  const stateButton = (st, been) => (
    <li key={st} className="place-state-item">
      <button
        type="button"
        className={`place-state ${been ? "is-visited" : ""}`}
        aria-pressed={been}
        onClick={() => actions.toggleState(st)}
      >
        {st}
      </button>
      <Badge stops={stops} kind="state" name={st} onPlace={onPlace} />
    </li>
  );
  return (
    <div className="places-regions" data-rows data-all="The other states" data-testid="places-states">
      {regions.map((r, i) => (
        <section
          key={r.name}
          className={`dash-card place-region is-r${i}`}
          aria-label={r.name}
          data-testid="place-region"
        >
          <header className="place-region-head">
            <h2>{r.name}</h2>
            <span className="section-count" data-testid="place-region-count">
              {r.been.length} of {r.total} states
            </span>
          </header>
          <div className="place-region-bar" aria-hidden="true">
            <i style={{ width: `${r.percent}%` }} />
          </div>
          <ul className="place-states" data-whole data-testid="place-region-states">
            {US_REGIONS.find((x) => x.name === r.name).states.map((st) => stateButton(st, r.been.includes(st)))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function WorldContinents({ places }) {
  const s = placesSummary(places);
  return (
    <section className="dash-card" aria-labelledby="places-continents-title" data-testid="places-continents">
      <header className="dash-card-head">
        <h2 id="places-continents-title">Continents</h2>
        <span className="section-count">{s.continents.length} of 7</span>
      </header>
      <ContinentStamps places={places} itemTestId="place-continent" />
    </section>
  );
}

/** The countries and territories you've been to, with the form that adds one. */
export function Countries({ places, stops, actions, onPlace }) {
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
              <Badge stops={stops} kind="country" name={c.name} onPlace={onPlace} />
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
  );
}
