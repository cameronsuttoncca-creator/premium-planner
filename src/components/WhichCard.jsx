// Card Guide (Step 100 "Which card?", redesigned in Batch 3 as CW6 "reference dashboard"): a quick
// guide of the best card for each purchase, every card's rates, rewards balances, limits and the card
// of the month on one page. On a phone it is three tabs: Guide, Cards and Balances. The card list
// comes from the Financial Overview tab (or your accounts on App); rates are pre-filled and you can correct them.

import { useState } from 'react'
import { CATEGORIES, bestByCategory, cardInfo, currentQuarter, limitFor, nextQuarter, quarterMonths, quarterStart, rateText, rewardTypeFor, rewardsEarned, rotatingReminders } from '../lib/cardRewards'
import { formatMoney } from '../lib/money'
import { todayKey } from '../lib/dates'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { Modal } from './Modal'
import { RotationGrid } from './MoneyPlans'

const shortDay = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const monthName = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'long' })
const DOTS = ['#2f7d4f', '#a3263b', '#14213d', '#a07d3c', '#6b7280', '#3b6ea8', '#7a4fa0', '#c2662d']
const Dot = ({ i }) => <span className="cg-dot" style={{ background: DOTS[i % DOTS.length] }} aria-hidden="true" />
const REWARD_KINDS = ['Cash back', 'Points', 'Miles']

/** Type each card's rewards balance in one place (App only). */
function RewardsEditor({ cards, onSave, onClose }) {
  const [rows, setRows] = useState(() =>
    cards.map((c) => ({
      card: c.card,
      type: /point/i.test(c.type ?? '') ? 'Points' : /mile/i.test(c.type ?? '') ? 'Miles' : 'Cash back',
      balance: c.balance == null ? '' : String(c.balance).replace(/[^0-9.]/g, ''),
      was: c.balance == null ? '' : String(c.balance).replace(/[^0-9.]/g, ''),
    })),
  )
  const [error, setError] = useState('')
  const set = (i, f) => (setRows(rows.map((r, j) => (j === i ? { ...r, ...f } : r))), setError(''))
  const submit = (e) => {
    e.preventDefault()
    if (rows.some((r) => r.balance !== '' && !Number.isFinite(Number(r.balance)))) return setError('Balances must be numbers, like 42.10 or 8420.')
    onSave(rows.filter((r) => r.balance !== r.was || r.typeChanged).map((r) => ({ card: r.card, fields: r.balance === '' ? null : { type: r.type, balance: Number(r.balance), value: null } })))
  }
  return (
    <Modal title="Rewards balances" onClose={onClose} width={520}>
      <form onSubmit={submit} className="task-form" noValidate data-testid="cg-rewards-form">
        <p className="field-hint">Type what each card&rsquo;s app or statement shows. Leave a box empty to clear it.</p>
        {rows.map((r, i) => (
          <div key={r.card} className="cg-rw-row">
            <span className="cg-rw-name">{r.card}</span>
            <select aria-label={`Rewards kind for ${r.card}`} value={r.type} onChange={(e) => set(i, { type: e.target.value, typeChanged: true })}>
              {REWARD_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <input type="text" inputMode="decimal" aria-label={`Rewards balance for ${r.card}`} value={r.balance} placeholder="0" onChange={(e) => set(i, { balance: e.target.value })} />
          </div>
        ))}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save balances
          </button>
        </div>
      </form>
    </Modal>
  )
}

const balanceText = (c) => (/point|mile/i.test(c.type ?? '') && !/[a-z]/i.test(c.balance) ? `${c.balance} ${/mile/i.test(c.type) ? 'mi' : 'pts'}` : c.balance)

/** Step 165: the money rewards balances added up, when every balance is a dollar amount. */
function balancesTotal(cards) {
  const have = cards.filter((c) => c.balance)
  if (!have.length || have.some((c) => /point|mile/i.test(c.type ?? ''))) return null
  const nums = have.map((c) => Number(String(c.balance).replace(/[$,\s]/g, '')))
  return nums.every((n) => Number.isFinite(n)) ? nums.reduce((t, n) => t + n, 0) : null
}

export function WhichCardView({ budget, cardRewards, now, actions }) {
  const narrow = useNarrowScreen()
  const today = todayKey(now)
  const names = (budget?.overview?.cards ?? []).map((c) => c.card)
  const cardOfMonth = budget?.overview?.cardOfMonth ?? null
  const [editing, setEditing] = useState(null) // card name in the rates editor
  const [rotatingFor, setRotatingFor] = useState(null) // card name in the 5% picker
  const [tab, setTab] = useState('guide') // phone: guide | cards | balances
  const [rewardsOpen, setRewardsOpen] = useState(false)
  const [buying, setBuying] = useState(null) // computer: the kind of purchase picked (the first one to start)
  const [guideOpen, setGuideOpen] = useState(false) // computer: every category, limits and the rotation

  const sheet = bestByCategory(names, cardRewards, today)
  const infos = names.map((n) => cardInfo(n, cardRewards, today))
  const rotating = infos.filter((i) => i.rotating)
  const quarter = currentQuarter(today)
  const coming = nextQuarter(quarter)
  const reminders = rotatingReminders(names, cardRewards, today).filter((r) => r.soon)
  // Step 128 (WC1): what each card earned this year from your transactions, and limits used.
  const earned = rewardsEarned(
    budget?.transactions ?? [],
    names,
    cardRewards,
    today,
    (budget?.accounts?.list ?? []).filter((a) => a.group !== 'cards').map((a) => a.name),
  )
  const daysLeft = Math.round((new Date(`${quarterStart(coming)}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000)
  const money0 = (n) => formatMoney(n).replace(/\.00$/, '')
  const limitText = (l) => `${money0(l.used)} of ${money0(l.amount)} used this ${l.per}`

  const header = !narrow ? (
    <header className="mc-head">
      <div className="mc-head-text">
        <p className="mc-crumb">Money</p>
        <h1>Cards</h1>
      </div>
      {names.length > 0 && (
        <div className="mc-head-actions">
          {actions.setCardRewards && (
            <button type="button" className="mc-btn" onClick={() => setRewardsOpen(true)}>
              Rewards balances
            </button>
          )}
          <button type="button" className="mc-btn" onClick={() => setEditing(names[0])}>
            Edit rates
          </button>
        </div>
      )}
    </header>
  ) : (
    <header className="view-header">
      <div>
        <h1>Card Guide</h1>
      </div>
    </header>
  )

  if (!names.length) {
    return (
      <div className={`view which-view ${narrow ? '' : 'is-wide mc-page is-mid'}`}>
        {header}
        <section className={narrow ? 'dash-card pay-empty' : 'mc-card mc-empty'} data-testid="which-empty">
          {narrow ? <p>No credit cards yet.</p> : <h2>No credit cards yet</h2>}
          <p className="pay-empty-sub">
            {actions.setRotation
              ? narrow
                ? 'Add your credit cards as accounts on Other Financials → Accounts, and they show up here.'
                : 'Add your credit cards as accounts on Net worth, and they show up here.'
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

  const idx = (card) => Math.max(0, names.indexOf(card))
  const nextText = (c) => {
    const next = c.ranked.find((r) => r.card !== c.best.card && r.rate > 0)
    const l = limitFor(earned.limits, c.best.card, c.id, infos.find((x) => x.name === c.best.card))
    const usual = l ? limitText(l) : c.best.note
    // Step 194: a 5% category you haven't activated isn't the best card yet, so say what to do.
    const extra = c.waiting.length && cardRewards.showRotating ? [`${c.waiting[0]} pays 5% once activated`, usual].filter(Boolean).join(' · ') : usual
    return { next, extra }
  }

  // Quick guide: the best card for each kind of purchase (desktop table, phone rows).
  const cheat = narrow ? (
    <section className="cg-card cg-list" data-testid="which-sheet" aria-label="Best card for each purchase">
      {sheet.map((c) => {
        const { extra } = nextText(c)
        return (
          <div key={c.id} className="cg-prow" data-testid="which-row">
            <div className="cg-prow-text">
              <p className="cg-prow-cat">{c.label}</p>
              <p className="cg-prow-card">
                <Dot i={idx(c.best.card)} />
                {c.best.card}
              </p>
              {extra && (
                <p className="cg-prow-note" data-testid="which-next-best">
                  {extra}
                </p>
              )}
            </div>
            <span className="cg-prow-rate">{rateText(c.best.rate, c.best.unit)}</span>
          </div>
        )
      })}
    </section>
  ) : null

  const month = cardOfMonth && (
    <section className="cg-month" data-testid="which-month">
      <p className="cg-eyebrow">Card of the month</p>
      <p className="cg-month-name">{cardOfMonth}</p>
      <p className="cg-month-sub">{narrow ? `Card of the month: ${cardOfMonth} · u` : 'U'}se it at least once in {monthName(today)} to keep it active.</p>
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

  // Every card: its bonus rates (above its base), base rate and notes.
  const cardRows = infos.map((i) => {
    const base = i.rates.other
    const bonus = CATEGORIES.filter((c) => c.id !== 'other' && i.rates[c.id] > base)
      .sort((a, b) => i.rates[b.id] - i.rates[a.id])
      .map((c) => `${rateText(i.rates[c.id], i.unit)} ${c.label}`)
    const notes = [...new Set(Object.values(i.notes).filter(Boolean))]
    const status = i.changed ? 'Your rates' : i.known ? 'Usual rates' : 'Not a card the app knows: set its rates'
    return { i, base, bonus, notes, status }
  })
  const cards = narrow ? (
    <section className="cg-card cg-list" data-testid="which-cards" aria-label="Your cards">
      {checked}
      {cardRows.map(({ i, base, bonus, status }) => (
        <div key={i.name} className="cg-prow">
          <div className="cg-prow-text">
            <p className="cg-prow-cat">
              <Dot i={idx(i.name)} />
              {i.name}
            </p>
            <p className="cg-prow-card">{bonus.length ? `${bonus.join(' · ')} · ${rateText(base, i.unit)} on the rest` : `${rateText(base, i.unit)} on everything`}</p>
            <p className={`cg-prow-note ${i.known || i.changed ? '' : 'tone-danger'}`}>{status}</p>
          </div>
          <button type="button" className="link-button" onClick={() => setEditing(i.name)} aria-label={`Edit rates for ${i.name}`}>
            Edit
          </button>
        </div>
      ))}
    </section>
  ) : null

  // Rewards balances: what you typed (App) or what the spreadsheet shows.
  const overviewCards = budget?.overview?.cards ?? []
  const typedDates = overviewCards.map((c) => c.updatedOn).filter(Boolean).sort()
  const balances = (
    <section className="cg-card cg-side" data-testid="which-balances" aria-label="Rewards balances">
      <div className="cg-side-head">
        <h2>Rewards balances</h2>
        {actions.setCardRewards && (
          <button type="button" className="link-button" onClick={() => setRewardsOpen(true)}>
            Update
          </button>
        )}
      </div>
      {overviewCards.some((c) => c.balance) ? (
        <ul className="cg-bal-list">
          {overviewCards.map((c) => (
            <li key={c.card} data-testid="which-balance">
              <span>
                <Dot i={idx(c.card)} />
                {c.card}
              </span>
              <b>{c.balance ? balanceText(c) : '—'}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cg-muted">No balances yet.{actions.setCardRewards ? ' Tap Update to type them.' : ''}</p>
      )}
      <p className="cg-muted cg-small">
        {typedDates.length ? `Updated ${shortDay(typedDates.at(-1))} · typed by you` : overviewCards.some((c) => c.balance) ? 'From your spreadsheet' : ''}
      </p>
    </section>
  )

  const limits = earned.limits.filter((l) => l.key !== 'rotating' || infos.find((x) => x.name === l.card)?.rotatingNow.length)
  const limitsCard = limits.length > 0 && (
    <section className="cg-card cg-side" data-testid="which-limits" aria-label="Limits">
      <h2>Limits</h2>
      {limits.map((l) => (
        <div key={`${l.card}|${l.key}`} className="cg-limit">
          <p>
            <b>{l.card}</b> <span className="cg-muted">{l.label} up to {money0(l.amount)} a {l.per}</span>
          </p>
          <span className="which-meter">
            <i style={{ width: `${Math.min(100, (l.used / l.amount) * 100)}%` }} />
          </span>
          <p className="cg-muted cg-small">
            {money0(l.used)} of {money0(l.amount)}
          </p>
        </div>
      ))}
    </section>
  )

  const modals = (
    <>
      {rewardsOpen && (
        <RewardsEditor
          cards={overviewCards.length ? overviewCards : names.map((n) => ({ card: n }))}
          onClose={() => setRewardsOpen(false)}
          onSave={(changes) => {
            for (const c of changes) actions.setCardRewards(c.card, c.fields)
            setRewardsOpen(false)
          }}
        />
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
    </>
  )

  // Meridian (Step 196): on a computer the page asks "What are you buying?" and gives one answer;
  // every category, the limits and the monthly rotation sit behind a link.
  if (!narrow) {
    const Sw = ({ card }) => <span className={`mc-dot mc-c${idx(card) % 6}`} aria-hidden="true" />
    const pick = sheet.find((c) => c.id === buying) ?? sheet[0]
    const { next, extra } = nextText(pick)
    const cap = limitFor(earned.limits, pick.best.card, pick.id, infos.find((x) => x.name === pick.best.card))
    const total = balancesTotal(overviewCards)
    const showQuarter = cardRewards.showRotating && rotating.length > 0
    return (
      <div className="view which-view is-wide mc-page is-mid">
        {header}
        <h2 className="mc-ask" id="cg-ask">
          What are you buying?
        </h2>
        <div className="mc-cats" role="group" aria-labelledby="cg-ask">
          {sheet.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === pick.id} onClick={() => setBuying(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <section className="mc-card mc-answer" aria-live="polite" data-testid="which-answer">
          <div className="mc-answer-top">
            <div className="mc-plastic" aria-hidden="true">
              <span>{pick.best.card}</span>
              <i />
            </div>
            <div className="mc-answer-text">
              <p className="mc-label">For {pick.label.toLowerCase()}, use</p>
              <p className="mc-answer-name">{pick.best.card}</p>
              <p className="mc-sub">
                {[pick.best.card === cardOfMonth && 'Also your card of the month', pick.waiting.length > 0 && cardRewards.showRotating && `${pick.waiting[0]} pays 5% once activated`].filter(Boolean).join(' · ') ||
                  (next ? 'The best rate you have for this' : 'Your only card for this')}
              </p>
            </div>
            <p className="mc-answer-rate">
              <b>{rateText(pick.best.rate, pick.best.unit)}</b>
              <span className="mc-sub">{pick.best.unit === 'x' ? 'points' : 'back'}</span>
            </p>
          </div>
          {(cap || next || extra) && (
            <div className="mc-answer-foot">
              {cap ? (
                <div className="mc-answer-cap">
                  <p>
                    <span>
                      {cap.label} limit this {cap.per}
                    </span>
                    <span className="mc-num">
                      {money0(cap.used)} of {money0(cap.amount)}
                    </span>
                  </p>
                  <span className="mc-bar is-thick" aria-hidden="true">
                    <i style={{ width: `${Math.min(100, (cap.used / cap.amount) * 100)}%` }} />
                  </span>
                  <p className="mc-sub">{limitText(cap)}</p>
                </div>
              ) : (
                pick.best.note && (
                  <div className="mc-answer-cap">
                    <p className="mc-sub">{pick.best.note}</p>
                  </div>
                )
              )}
              {next && (
                <div className="mc-answer-next">
                  <span className="mc-label">Next best</span>
                  <span>
                    {next.card} · {rateText(next.rate, next.unit)}
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
        {cardOfMonth && (
          <p className="mc-note" data-testid="which-month">
            <span>
              Card of the month: <b>{cardOfMonth}</b>. Use it at least once in {monthName(today)} to keep it active.
            </span>
          </p>
        )}
        <div className="mc-g2">
          <section className="mc-card" aria-labelledby="cg-cards-title" data-testid="which-cards">
            <div className="mc-card-head">
              <h2 id="cg-cards-title">Your cards</h2>
              <span className="mc-sub">Rewards waiting on each</span>
              {total != null && (
                <b className="mc-num mc-more" data-testid="cg-balances">
                  {formatMoney(total)}
                </b>
              )}
            </div>
            <ul className="mc-list">
              {cardRows.map(({ i, base, bonus, status }) => {
                const oc = overviewCards.find((c) => c.card === i.name)
                return (
                  <li key={i.name} className="mc-li" data-testid="which-balance">
                    <Sw card={i.name} />
                    <div className="mc-li-text">
                      <span className="mc-t">{i.name}</span>
                      <span className="mc-s">{bonus.length ? `${bonus.slice(0, 2).join(' · ')} · ${rateText(base, i.unit)} on the rest` : `${rateText(base, i.unit)} on everything`}</span>
                      <span className={`mc-s ${i.known || i.changed ? '' : 'mc-neg'}`}>
                        {status} ·{' '}
                        <button type="button" className="mc-link" onClick={() => setEditing(i.name)} aria-label={`Edit rates for ${i.name}`}>
                          Edit rates
                        </button>
                      </span>
                    </div>
                    <span className="mc-num mc-r">{oc?.balance ? balanceText(oc) : '—'}</span>
                  </li>
                )
              })}
            </ul>
            <p className="mc-sub" data-testid="which-checked">
              {cardRewards.checkedAt ? `Rates last checked ${shortDay(cardRewards.checkedAt)}` : 'Rates are pre-filled with each card’s usual rates. Check them once.'}
              {typedDates.length ? ` · Rewards typed by you ${shortDay(typedDates.at(-1))}` : overviewCards.some((c) => c.balance) ? ' · Rewards from your spreadsheet' : ''}
            </p>
          </section>
          {showQuarter ? (
            <section className="mc-card" aria-labelledby="cg-quarter-title" data-testid="which-quarter">
              <div className="mc-card-head">
                <h2 id="cg-quarter-title">This quarter&rsquo;s 5%</h2>
                <span className="mc-sub">{quarterMonths(quarter)}</span>
              </div>
              <div>
                {rotating.map((i) => {
                  const nextCats = i.byQuarter[coming]
                  const l = earned.limits.find((x) => x.card === i.name && x.key === 'rotating')
                  return (
                    <div key={i.name} className="mc-q-row">
                      <div>
                        <span className="mc-t">
                          {i.name} · {i.rotatingSet ? catText(i.rotatingNow) : 'Categories not set for this quarter'}
                        </span>
                        {l && i.rotatingNow.length > 0 && (
                          <div className="mc-q-use" data-testid="which-quarter-use">
                            <p>
                              <span>{limitText(l)}</span>
                              <span>{daysLeft} days left</span>
                            </p>
                            <span className="mc-bar" aria-hidden="true">
                              <i style={{ width: `${Math.min(100, (l.used / l.amount) * 100)}%` }} />
                            </span>
                          </div>
                        )}
                        {i.rotatingSet && i.rotatingNow.length > 0 && (
                          <label>
                            <input type="checkbox" checked={i.activated} onChange={(e) => actions.setActivated?.(i.name, quarter, e.target.checked)} />
                            {i.activated ? 'Activated' : 'Activated on the card’s app or website?'}
                          </label>
                        )}
                        <span className="mc-s" data-testid="which-next">
                          Next ({quarterMonths(coming)}): {nextCats ? catText(nextCats) : 'not entered yet'}
                        </span>
                      </div>
                      <button type="button" className="mc-btn is-small" onClick={() => setRotatingFor(i.name)}>
                        {i.rotatingSet ? 'Change' : 'Set'}
                      </button>
                    </div>
                  )
                })}
              </div>
              {reminders.map((r) => (
                <p key={r.card} className="mc-note is-warn" data-testid="which-reminder">
                  <span>
                    {r.kind === 'enter' ? `${r.card}: enter the ${quarterMonths(r.quarter)} 5% categories` : `${r.card}: activate the ${quarterMonths(r.quarter)} 5% categories`} (starts {shortDay(quarterStart(r.quarter))})
                  </span>
                  {r.kind === 'activate' && actions.setActivated && (
                    <button type="button" className="mc-btn is-small" onClick={() => actions.setActivated(r.card, r.quarter, true)}>
                      Mark activated
                    </button>
                  )}
                </p>
              ))}
            </section>
          ) : (
            limits.length > 0 && <LimitsCard limits={limits} money0={money0} />
          )}
        </div>
        <div className="mc-more-links">
          <button type="button" className="mc-link" onClick={() => setGuideOpen(!guideOpen)} aria-expanded={guideOpen}>
            {guideOpen ? 'Hide the full guide' : `See every category${limits.length ? ', limits' : ''}${rotation ? ' and the monthly rotation' : ''}`}
          </button>
        </div>
        {guideOpen && (
          <>
            <section className="mc-card is-flush" aria-labelledby="cg-guide-title">
              <div className="mc-card-head mc-pad">
                <h2 id="cg-guide-title">Which card for what</h2>
              </div>
              <div className="mc-scroll-x">
                <table className="mc-table" data-testid="which-sheet">
                  <thead>
                    <tr>
                      <th scope="col">Buying</th>
                      <th scope="col">Best card</th>
                      <th scope="col" className="mc-n">
                        Earns
                      </th>
                      <th scope="col">Next best · limits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.map((c) => {
                      const t = nextText(c)
                      return (
                        <tr key={c.id} data-testid="which-row">
                          <th scope="row">{c.label}</th>
                          <td>
                            <Sw card={c.best.card} /> {c.best.card}
                          </td>
                          <td className="mc-n">{rateText(c.best.rate, c.best.unit)}</td>
                          <td className="mc-muted" data-testid="which-next-best">
                            {t.next && `Next best: ${t.next.card} ${rateText(t.next.rate, t.next.unit)}`}
                            {t.next && t.extra && ' · '}
                            {t.extra}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            {showQuarter && limits.length > 0 && <LimitsCard limits={limits} money0={money0} />}
            {rotation}
          </>
        )}
        {modals}
      </div>
    )
  }

  return (
    <div className={`view which-view cg-view ${narrow ? '' : 'is-wide'}`}>
      {header}
      {narrow ? (
        <>
          <div className="segmented cg-tabs" role="tablist" aria-label="Card Guide">
            {[
              ['guide', 'Guide'],
              ['cards', 'Cards'],
              ['balances', 'Balances'],
            ].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} className={`segment ${tab === id ? 'is-selected' : ''}`} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'guide' && (
            <>
              {quarterCard}
              {cheat}
            </>
          )}
          {tab === 'cards' && (
            <>
              {month}
              {cards}
              <button type="button" className="button phone-wide-button" onClick={() => setEditing(names[0])}>
                Check your rates
              </button>
              {rotation}
            </>
          )}
          {tab === 'balances' && (
            <>
              {balances}
              {limitsCard}
            </>
          )}
        </>
      ) : null}
      {modals}
    </div>
  )
}

function LimitsCard({ limits, money0 }) {
  return (
    <section className="mc-card" data-testid="which-limits" aria-labelledby="cg-limits-title">
      <h2 className="mc-h2" id="cg-limits-title">
        Limits
      </h2>
      <div>
        {limits.map((l) => (
          <div key={`${l.card}|${l.key}`} className="mc-limit">
            <p>
              <b>{l.card}</b>{' '}
              <span className="mc-sub">
                {l.label} up to {money0(l.amount)} a {l.per}
              </span>
            </p>
            <span className="mc-bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, (l.used / l.amount) * 100)}%` }} />
            </span>
            <p className="mc-sub">
              {money0(l.used)} of {money0(l.amount)}
            </p>
          </div>
        ))}
      </div>
    </section>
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
