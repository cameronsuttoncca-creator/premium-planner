// "Which card?" page (Step 100, design WC2 "cheat sheet"): every kind of purchase with the card
// that earns the most for it, this quarter's 5% categories and the card of the month. The card
// list comes from the Financial Overview tab; rates are pre-filled and you can correct them.

import { useState } from 'react'
import { CATEGORIES, bestByCategory, cardInfo, currentQuarter, quarterMonths, rateText } from '../lib/cardRewards'
import { formatLongDate, todayKey } from '../lib/dates'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { Modal } from './Modal'
import { RotationGrid } from './MoneyPlans'

const shortDay = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const monthName = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'long' })

export function WhichCardView({ budget, cardRewards, now, actions }) {
  const narrow = useNarrowScreen()
  const today = todayKey(now)
  const names = (budget?.overview?.cards ?? []).map((c) => c.card)
  const cardOfMonth = budget?.overview?.cardOfMonth ?? null
  const [editing, setEditing] = useState(null) // card name in the rates editor
  const [rotatingFor, setRotatingFor] = useState(null) // card name in the 5% picker

  const sheet = bestByCategory(names, cardRewards, today)
  const infos = names.map((n) => cardInfo(n, cardRewards, today))
  const rotating = infos.filter((i) => i.rotating)
  const quarter = currentQuarter(today)

  const header = (
    <header className="view-header">
      <div>
        {!narrow && <p className="eyebrow">{formatLongDate(now)}</p>}
        <h1>Which card?</h1>
        {!narrow && <p className="subtitle">The card that earns the most for each kind of purchase</p>}
      </div>
    </header>
  )

  if (!names.length) {
    return (
      <div className="view which-view">
        {header}
        <section className="dash-card pay-empty" data-testid="which-empty">
          <p>No credit cards yet.</p>
          <p className="pay-empty-sub">
            {actions.setRotation
              ? 'Add your credit cards as accounts on Other Financials → Accounts, and they show up here.'
              : 'Link your spreadsheet on the Budget page; your cards are read from the credit card table on its Financial Overview tab.'}
          </p>
        </section>
      </div>
    )
  }

  const quarterCard = rotating.length > 0 && (
    <section className="which-quarter" data-testid="which-quarter">
      <p className="which-quarter-eyebrow">
        This quarter&rsquo;s 5% · {quarterMonths(quarter)}
      </p>
      {rotating.map((i) => (
        <div key={i.name} className="which-quarter-row">
          <div>
            <p className="which-quarter-card">{i.name}</p>
            <p className="which-quarter-cats">
              {i.rotatingSet
                ? i.rotatingNow.length
                  ? i.rotatingNow.map((id) => CATEGORIES.find((c) => c.id === id).label).join(' · ')
                  : 'No 5% categories this quarter'
                : 'Categories not set for this quarter'}
            </p>
          </div>
          <button type="button" className={i.rotatingSet ? 'which-link-light' : 'which-gold'} onClick={() => setRotatingFor(i.name)}>
            {i.rotatingSet ? 'Change' : 'Set'}
          </button>
        </div>
      ))}
    </section>
  )

  const cheat = (
    <section className="which-sheet" data-testid="which-sheet" aria-label="Best card for each purchase">
      {sheet.map((c) => (
        <div key={c.id} className="which-row" data-testid="which-row">
          <span className="which-icon" aria-hidden="true">
            {c.icon}
          </span>
          <div className="which-text">
            <p className="which-cat">{c.label}</p>
            <p className="which-card">
              {c.best.card}
              {c.best.note && <span className="which-note"> · {c.best.note}</span>}
            </p>
          </div>
          <span className="which-rate">{rateText(c.best.rate, c.best.unit)}</span>
        </div>
      ))}
    </section>
  )

  const month = cardOfMonth && (
    <section className="which-month" data-testid="which-month">
      <p className="which-month-title">★ Card of the month: {cardOfMonth}</p>
      <p className="which-month-sub">Use it at least once in {monthName(today)} to keep it active.</p>
    </section>
  )

  // Step 104: on App the card of the month comes from this 12-month rotation.
  const rotation = actions.setRotation && budget?.moneyPlans && (
    <RotationGrid rotation={budget.moneyPlans.rotation} cards={names} month={Number(today.slice(5, 7))} onSet={actions.setRotation} />
  )

  const checked = (
    <p className="which-checked" data-testid="which-checked">
      {cardRewards.checkedAt ? `Rates last checked ${shortDay(cardRewards.checkedAt)}` : 'Rates are pre-filled with each card’s usual rates. Check them once.'}
    </p>
  )

  return (
    <div className={`view which-view ${narrow ? '' : 'is-wide'}`}>
      {header}
      {narrow ? (
        <>
          {quarterCard}
          {cheat}
          {month}
          {rotation}
          {checked}
          <button type="button" className="button phone-wide-button" onClick={() => setEditing(names[0])}>
            Check your rates
          </button>
        </>
      ) : (
        <div className="which-layout">
          {cheat}
          <div className="which-side">
            {quarterCard}
            {month}
            {rotation}
            <section className="dash-card which-cards" data-testid="which-cards">
              <h2 className="card-title">Your cards</h2>
              {checked}
              {infos.map((i) => (
                <div key={i.name} className="which-card-row">
                  <div>
                    <p className="which-card-name">{i.name}</p>
                    <p className={`which-card-sub ${i.known || i.changed ? '' : 'tone-danger'}`}>
                      {i.changed ? 'Your rates' : i.known ? 'Usual rates' : 'Not a card the app knows: set its rates'}
                    </p>
                  </div>
                  <button type="button" className="link-button" onClick={() => setEditing(i.name)} aria-label={`Edit rates for ${i.name}`}>
                    Edit rates
                  </button>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}

      {editing && (
        <RatesEditor
          names={names}
          start={editing}
          saved={cardRewards}
          today={today}
          onSave={(name, rates) => actions.setRates(name, rates, today)}
          onChecked={() => actions.markChecked(today)}
          onClose={() => setEditing(null)}
        />
      )}
      {rotatingFor && (
        <RotatingPicker
          name={rotatingFor}
          quarter={quarter}
          current={cardInfo(rotatingFor, cardRewards, today).rotatingNow}
          onSave={(cats) => {
            actions.setRotating(rotatingFor, quarter, cats)
            setRotatingFor(null)
          }}
          onClose={() => setRotatingFor(null)}
        />
      )}
    </div>
  )
}

function RatesEditor({ names, start, saved, today, onSave, onChecked, onClose }) {
  const [name, setName] = useState(start)
  const info = cardInfo(name, { ...saved, cards: { ...saved.cards, [name.toLowerCase()]: undefined } }, today)
  const own = saved.cards[name.trim().toLowerCase()]?.rates ?? {}
  const [draft, setDraft] = useState(() => ({ ...own }))
  const [savedName, setSavedName] = useState(null)

  const pick = (next) => {
    setName(next)
    setDraft({ ...(saved.cards[next.trim().toLowerCase()]?.rates ?? {}) })
    setSavedName(null)
  }
  const save = (e) => {
    e.preventDefault()
    onSave(name, draft)
    setSavedName(name)
  }

  return (
    <Modal title="Check your rates" onClose={onClose} labelledBy="which-rates-title">
      <form className="which-rates" onSubmit={save} data-testid="which-rates">
        <label className="field">
          <span>Card</span>
          <select value={name} onChange={(e) => pick(e.target.value)}>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <p className="which-rates-help">
          {info.known
            ? `Blank boxes use this card’s usual rate (shown faded). Type a number to change it.`
            : 'The app doesn’t know this card, so every box starts at 1. Type what it earns.'}
          {info.unit === 'x' ? ' This card earns points; each point counts as 1¢.' : ''}
        </p>
        <div className="which-rates-grid">
          {CATEGORIES.map((c) => (
            <label key={c.id} className="field which-rate-field">
              <span>
                {c.icon} {c.label}
              </span>
              <span className="which-rate-input">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.1"
                  value={draft[c.id] ?? ''}
                  placeholder={String(info.rates[c.id])}
                  onChange={(e) => setDraft((d) => ({ ...d, [c.id]: e.target.value }))}
                  aria-label={`${c.label} rate for ${name}`}
                />
                <span aria-hidden="true">{info.unit}</span>
              </span>
            </label>
          ))}
        </div>
        {savedName === name && (
          <p className="which-saved" role="status">
            ✓ Saved {name}. Pick another card above, or close.
          </p>
        )}
        <div className="modal-actions which-rates-actions">
          <button type="button" className="link-button" onClick={() => setDraft({})}>
            Back to usual rates
          </button>
          <button
            type="button"
            className="button"
            onClick={() => {
              onChecked()
              onClose()
            }}
          >
            All look right
          </button>
          <button type="submit" className="button button-primary">
            Save {name}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function RotatingPicker({ name, quarter, current, onSave, onClose }) {
  const [cats, setCats] = useState(current)
  const toggle = (id) => setCats((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  return (
    <Modal title={`${name}: 5% for ${quarterMonths(quarter)}`} onClose={onClose} labelledBy="which-rot-title">
      <div data-testid="which-rotating">
        <p className="which-rates-help">Tick this quarter&rsquo;s 5% categories (from the card&rsquo;s app or website). Remember to activate them there.</p>
        <div className="which-chips">
          {CATEGORIES.filter((c) => c.id !== 'other').map((c) => (
            <button key={c.id} type="button" className={`which-chip ${cats.includes(c.id) ? 'is-on' : ''}`} aria-pressed={cats.includes(c.id)} onClick={() => toggle(c.id)}>
              {c.icon} {c.label}
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button button-primary" onClick={() => onSave(cats)}>
            Save
          </button>
        </div>
      </div>
    </Modal>
  )
}
