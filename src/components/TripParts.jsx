// The trip cards of the Travel page: an upcoming trip, an idea, a finished trip, a trip's costs and what's really been
// spent on it. Moved out of Travel.jsx in Step 246 so the book's trip pages (JournalTrips.jsx) can show them too.

import { useState } from "react";
import { daysBetween, fromDateKey } from "../lib/dates";
import { firstFlight, hotelDates } from "../lib/itinerary";
import { TRIP_STATUSES, tripCostBar, tripCountdown, tripDays } from "../lib/travel";
import { tripSpent, tripSuggestions, txKey } from "../lib/tripSpending";
import { fmt, label, money, pastFigures, plural, tripDates } from "../lib/tripText";
import { Modal } from "./Modal";

export function IdeaRow({ trip, onEdit, onItinerary }) {
  return (
    <article className="tv-idea" data-testid="trip-card">
      <span className="tv-idea-when">no date</span>
      <span className="tv-idea-main">
        <button type="button" className="trip-name" onClick={onEdit} aria-label={`Edit trip ${trip.name}`}>
          {trip.name}
        </button>
        <span className={`trip-status is-${trip.status}`}>{label(TRIP_STATUSES, trip.status)}</span>
        {trip.destination.trim() && <span className="trip-sub">{trip.destination.trim()}</span>}
      </span>
      <PlanButton trip={trip} onClick={onItinerary} small />
    </article>
  );
}

/** The date block on the left of an itinerary row: "18 / Dec 2026", or "— / no date". */
export function DateBlock({ trip }) {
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
 * Step 174 (TV1): the trip's planned costs as one thin bar on a $0-to-budget scale (a red line marks the
 * budget when the plan is over it), with the six largest costs listed under it. The trip plan has them all.
 */
const COSTS_SHOWN = 6;
export function CostBar({ trip }) {
  const bar = tripCostBar(trip);
  if (bar.budget === null && bar.total === 0) return null;
  const whole = Math.max(bar.budget ?? 0, bar.total) || 1;
  const costs = bar.pieces.filter((p) => p.kind !== "left").sort((a, b) => b.amount - a.amount);
  const over = bar.left !== null && bar.left < 0;
  const rest = costs.slice(COSTS_SHOWN).reduce((n, p) => n + p.amount, 0);
  const shown = [...costs.slice(0, COSTS_SHOWN), ...(rest > 0 ? [{ label: `${costs.length - COSTS_SHOWN} more`, amount: rest }] : [])];
  return (
    <div className="trip-money tv-money" data-testid="trip-money">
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
      <div className="tv-bar-wrap">
        <div className="cost-bar tv-bar" role="img" aria-label={`${money(bar.total)} of ${bar.budget === null ? "no budget" : money(bar.budget)}: ${costs.map((p) => `${p.label} ${money(p.amount)}`).join(", ")}`}>
          {shown.map((p, i) => (
            <span key={`${p.label}-${i}`} className={`tv-piece is-s${i}`} style={{ width: `${(p.amount / whole) * 100}%` }} title={`${p.label} ${money(p.amount)}`} />
          ))}
        </div>
        {over && <span className="tv-budget-line" style={{ left: `${(bar.budget / whole) * 100}%` }} title={`Budget ${money(bar.budget)}`} />}
      </div>
      {shown.length > 0 && (
        <p className="tv-costs" data-testid="cost-small">
          {shown.map((p, i) => (
            <span key={`${p.label}-${i}`}>
              <i className={`tv-dot is-s${i}`} aria-hidden="true" />
              {p.label} <b>{money(p.amount)}</b>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

export function TripRow({ trip, today, spend, onEdit, onItinerary }) {
  const status = tripCountdown(trip, today);
  const days = tripDays(trip);
  const until = trip.startDate ? daysBetween(today, trip.startDate) : null;
  const facts = [trip.destination.trim(), days && plural(days, "day"), trip.companions.trim() && `with ${trip.companions.trim()}`].filter(Boolean);
  const { nights } = hotelDates(trip.itinerary ?? {}, trip); // the hotel's own dates when it has them, else the trip's
  // Step 88 (design TP1): everything here comes from the trip plan.
  const plan = [
    ["Flights", firstFlight(trip.itinerary)],
    ["Hotel", trip.stay.trim() && `${trip.stay.trim()}${nights > 0 ? ` · ${plural(nights, "night")}` : ""}`],
    ["Getting around", trip.transport.trim()],
  ].filter(([, v]) => v);
  return (
    <article className={`itin-row is-${status.key}`} data-testid="trip-card">
      <DateBlock trip={trip} />
      <div className="itin-body">
        <div className="itin-title">
          <span className="trip-name">{trip.name}</span>
          <span className={`trip-status is-${trip.status}`}>
            {label(TRIP_STATUSES, trip.status)}
          </span>
        </div>
        <p className="trip-sub">
          {trip.startDate ? `${tripDates(trip)}${facts.length ? " · " : ""}` : ""}
          {facts.join(" · ")}
        </p>
        {plan.length > 0 && (
          <dl className="trip-plan-facts" data-testid="trip-plan-facts">
            {plan.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {trip.nextStep.trim() && (
          <p className="trip-next">
            <span>Next:</span> {trip.nextStep.trim()}
          </p>
        )}
        <CostBar trip={trip} />
        <TripSpending trip={trip} spend={spend} />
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
        {/* Step 107: under the body and the countdown, so the button lines up with the card's right edge. */}
        <div className="trip-card-foot">
          <span className="trip-card-note">
            {trip.itinerary ? "Everything above comes from the trip plan" : "Plan dates, flights, hotel and costs in the trip plan"}
            {" · "}
            <button type="button" className="text-button" onClick={onEdit} aria-label={`Edit trip ${trip.name}`}>
              Edit trip
            </button>
          </span>
          <PlanButton trip={trip} onClick={onItinerary} />
        </div>
    </article>
  );
}

/** Step 129: one transaction in a trip's spending list. */
export function SpendRow({ t, children }) {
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
export function TripSpending({ trip, spend, all = false }) {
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
                <button type="button" className="text-button" onClick={() => spend.link(txKey(t, spend.transactions), null)} aria-label={`Take ${t.description || "this"} off ${trip.name}`}>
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
                  <button type="button" className="button button-small" onClick={() => spend.link(txKey(t, spend.transactions), trip.id)} aria-label={`Add ${t.description || "this"} to ${trip.name}`}>
                    Add
                  </button>
                  <button type="button" className="text-button" onClick={() => spend.dismiss(txKey(t, spend.transactions), trip.id)} aria-label={`${t.description || "This"} is not for ${trip.name}`}>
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
export function SpendingModal({ trip, spend, onClose }) {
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
export function PlanButton({ trip, onClick, small = false }) {
  const verb = trip.itinerary ? "Open" : "Start";
  return (
    <button
      type="button"
      className={small ? "text-button trip-itin-button" : "button button-primary trip-plan-button"}
      onClick={onClick}
      aria-label={`${verb} trip plan for ${trip.name}`}
    >
      {small ? "Trip plan ›" : `${verb} trip plan →`}
    </button>
  );
}

/** A finished (or cancelled) trip in "Been there". */
export function PastRow({ trip, spend, onEdit, onItinerary, onSpending }) {
  const { items, toCheck, spent, note, left } = pastFigures(trip, spend);
  const cancelled = trip.status === "cancelled";
  return (
    <li className="been-row" data-testid="trip-card">
      <span className="been-name">
        <button type="button" className="trip-name" onClick={onEdit} aria-label={`Edit trip ${trip.name}`}>
          {trip.name}
        </button>
        <span className="trip-sub">
          {[trip.destination.trim(), trip.startDate && tripDates(trip)].filter(Boolean).join(" · ")}
        </span>
        {trip.itinerary && <PlanButton trip={trip} onClick={onItinerary} small />}
        {(items > 0 || toCheck > 0) && (
          <button type="button" className="text-button trip-itin-button" onClick={onSpending} data-testid="been-spending">
            Spending{toCheck > 0 ? ` · ${toCheck} to check` : ""} ›
          </button>
        )}
      </span>
      {cancelled ? (
        <span className="chip-tag">Cancelled</span>
      ) : (
        <>
          <span className="been-cost">
            {spent > 0 ? money(spent) : ""}
            {spent > 0 && (
              <span className="been-cost-note">{note}</span>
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
