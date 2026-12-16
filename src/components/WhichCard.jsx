// "Which card?" page (Step 100, design WC2 "cheat sheet"): every kind of purchase with the card
// that earns the most for it, this quarter's 5% categories and the card of the month. The card
// list comes from the Financial Overview tab; rates are pre-filled and you can correct them.

import { useState } from 'react'
import { CATEGORIES, bestByCategory, cardInfo, currentQuarter, limitFor, nextQuarter, quarterMonths, quarterStart, rateText, rewardTypeFor, rewardsEarned, rotatingReminders } from '../lib/cardRewards'
import { formatMoney } from '../lib/money'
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
  const coming = nextQuarter(quarter)
  const reminders = rotatingReminders(names, cardRewards, today).filter((r) => r.soon)
  // Step 128 (WC1): what each card earned this year from your transactions, and limits used.
  const earned = rewardsEarned(budget?.transactions ?? [], names, cardRewards, today)
  const daysLeft = Math.round((new Date(`${quarterStart(coming)}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000)
  const money0 = (n) => formatMoney(n).replace(/\.00$/, '')
  const limitText = (l) => `${money0(l.used)} of ${money0(l.amount)} used this ${l.per}`

  const header = (
    <header className="view-header">
      <div>
        {!narrow && <p className="eyebrow">{formatLongDate(now)}</p>}
        <h1>Which card?</h1>
        {!narrow && <p className="subtitle">Best card for each purchase, what you&rsquo;ve earned, and limits used</p>}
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

  const catText = (list) => (list.length ? list.map((id) => CATEGORIES.find((c) => c.id === id).label).join(' · ') : 'No 5% categories')
  const quarterCard = cardRewards.showRotating && rotating.length > 0 && (
    <section className="which-quarter" data-testid="which-quarter">
      <p className="which-quarter-eyebrow">
        This quarter&rsquo;s 5% · {quarterMonths(quarter)}
      </p>
      {rotating.map((i) => {
        const next = i.byQuarter[coming]
        return (
          <div key={i.name} className="which-quarter-row">
            <div>
              <p className="which-quarter-card">{i.name}</p>
              <p className="which-quarter-cats">{i.rotatingSet ? catText(i.rotatingNow) : 'Categories not set for this quarter'}</p>
              {(() => {
                const l = earned.limits.find((x) => x.card === i.name && x.key === 'rotating')
                return l && i.rotatingNow.length > 0 ? (
                  <div className="which-quarter-use" data-testid="which-quarter-use">
                    <p>
                      <span>{limitText(l)}</span>
                      <span>{daysLeft} days left</span>
                    </p>
                    <span className="which-meter">
                      <i style={{ width: `${Math.min(100, (l.used / l.amount) * 100)}%` }} />
                    </span>
                  </div>
                ) : null
              })()}
              <p className="which-quarter-next" data-testid="which-next">
                Next ({quarterMonths(coming)}): {next ? catText(next) : 'not entered yet'}
              </p>
              {i.rotatingSet && i.rotatingNow.length > 0 && (
                <label className="which-activated">
                  <input type="checkbox" checked={i.activated} onChange={(e) => actions.setActivated?.(i.name, quarter, e.target.checked)} />
                  {i.activated ? 'Activated' : 'Activated on the card\u2019s app or website?'}
                </label>
              )}
            </div>
            <button type="button" className={i.rotatingSet ? 'which-link-light' : 'which-gold'} onClick={() => setRotatingFor(i.name)}>
              {i.rotatingSet ? 'Change' : 'Set'}
            </button>
          </div>
        )
      })}
      {reminders.map((r) => (
        <p key={r.card} className="which-reminder" data-testid="which-reminder">
          {r.kind === 'enter'
            ? `${r.card}: enter the ${quarterMonths(r.quarter)} 5% categories`
            : `${r.card}: activate the ${quarterMonths(r.quarter)} 5% categories`}{' '}
          (starts {shortDay(quarterStart(r.quarter))})
          {r.kind === 'activate' && actions.setActivated && (
            <button type="button" className="which-link-light" onClick={() => actions.setActivated(r.card, r.quarter, true)}>
              Mark activated
            </button>
          )}
        </p>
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
            <p className="which-card">{c.best.card}</p>
            {(() => {
              const next = narrow ? null : c.ranked.find((r) => r.card !== c.best.card && r.rate > 0)
              const l = limitFor(earned.limits, c.best.card, c.id, infos.find((x) => x.name === c.best.card))
              const extra = l ? limitText(l) : c.best.note
              if (!next && !extra) return null
              return (
                <p className="which-next-best" data-testid="which-next-best">
                  {next && `Next best: ${next.card} ${rateText(next.rate, next.unit)}`}
                  {next && extra && ' · '}
                  {extra && <span className="which-note">{extra}</span>}
                </p>
              )
            })()}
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

  const top = Math.max(1, ...earned.cards.map((c) => c.earned))
  const earnedCard = narrow ? (
    <section className="dash-card which-earned is-line" data-testid="which-earned">
      <span>Earned this year</span>
      <b>{formatMoney(earned.total)}</b>
    </section>
  ) : (
    <section className="dash-card which-earned" data-testid="which-earned">
      <div className="which-earned-head">
        <h2 className="card-title">Rewards earned this year</h2>
        <b>{formatMoney(earned.total)}</b>
      </div>
      <p className="which-earned-sub">
        {earned.spent > 0
          ? `From your transactions · ${((earned.total / earned.spent) * 100).toFixed(1)}% back on ${money0(earned.spent)} of card spending`
          : 'Shows up once you have spending on these cards this year.'}
      </p>
      {earned.cards.map((c) => (
        <div key={c.name} className="which-earned-row">
          <span className="which-earned-name">{c.name}</span>
          <span className="which-meter">
            <i style={{ width: `${(Math.max(0, c.earned) / top) * 100}%` }} />
          </span>
          <b>{formatMoney(c.earned)}</b>
        </div>
      ))}
    </section>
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
          {earnedCard}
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
            {earnedCard}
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
          budgetCategories={[...new Set([...(budget?.categories ?? []).map((c) => c.name ?? c.label ?? c), ...(budget?.transactions ?? []).filter((t) => t.amount < 0).map((t) => t.category)].filter((c) => typeof c === 'string' && c))].sort()}
          onMatch={actions.setMatching}
          start={editing}
          saved={cardRewards}
          today={today}
          onSave={(name, rates) => actions.setRates(name, rates, today)}
          onChecked={() => actions.markChecked(today)}
          showRotating={!!cardRewards.showRotating}
          onShowRotating={(on) => actions.setShowRotating?.(on)}
          onClose={() => setEditing(null)}
        />
      )}
      {rotatingFor && (
        <RotatingPicker
          name={rotatingFor}
          quarter={quarter}
          byQuarter={cardInfo(rotatingFor, cardRewards, today).byQuarter}
          onSave={(q, cats) => {
            actions.setRotating(rotatingFor, q, cats)
            setRotatingFor(null)
          }}
          onClose={() => setRotatingFor(null)}
        />
      )}
    </div>
  )
}

function RatesEditor({ names, budgetCategories = [], onMatch, start, saved, today, onSave, onChecked, onClose, showRotating = false, onShowRotating }) {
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
        {onMatch && budgetCategories.length > 0 && (
          <details className="which-matching" data-testid="which-matching">
            <summary>Matching your categories</summary>
            <p className="which-rates-help">What each of your budget categories counts as, for rewards earned and limits.</p>
            <div className="which-rates-grid">
              {budgetCategories.map((bc) => (
                <label key={bc} className="field which-rate-field">
                  <span>{bc}</span>
                  <select value={rewardTypeFor(bc, saved)} onChange={(e) => onMatch(bc, e.target.value)} aria-label={`${bc} counts as`}>
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </details>
        )}
        {onShowRotating && (
          <label className="which-show-rotating" data-testid="which-show-rotating">
            <input type="checkbox" checked={showRotating} onChange={(e) => onShowRotating(e.target.checked)} />
            Show 5% rotating categories (cards like Discover it that change categories each quarter)
          </label>
        )}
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

function RotatingPicker({ name, quarter, byQuarter, onSave, onClose }) {
  // Step 122: pick any of the next four quarters, so the year's calendar can be typed in once.
  const quarters = [quarter]
  while (quarters.length < 4) quarters.push(nextQuarter(quarters[quarters.length - 1]))
  const [shown, setShown] = useState(quarter)
  const [cats, setCats] = useState(byQuarter[quarter] ?? [])
  const pick = (q) => {
    setShown(q)
    setCats(byQuarter[q] ?? [])
  }
  const toggle = (id) => setCats((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  return (
    <Modal title={`${name}: 5% categories`} onClose={onClose} labelledBy="which-rot-title">
      <div data-testid="which-rotating">
        <div className="which-quarter-tabs" role="tablist" aria-label="Quarter">
          {quarters.map((q) => (
            <button key={q} type="button" role="tab" aria-selected={q === shown} className={`which-qtab ${q === shown ? 'is-on' : ''}`} onClick={() => pick(q)}>
              {quarterMonths(q)}
              {byQuarter[q] && <span aria-label="entered"> ✓</span>}
            </button>
          ))}
        </div>
        <p className="which-rates-help">Tick the 5% categories for {quarterMonths(shown)} (from the card&rsquo;s app or website). The app switches to them when the quarter starts.</p>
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
          <button type="button" className="button button-primary" onClick={() => onSave(shown, cats)}>
            Save {quarterMonths(shown)}
          </button>
        </div>
      </div>
    </Modal>
  )
}
