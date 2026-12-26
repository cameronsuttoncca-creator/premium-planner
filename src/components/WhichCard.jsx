// Card Guide (Step 100 "Which card?", redesigned in Batch 3 as CW6 "reference dashboard"): a quick
// guide of the best card for each purchase, every card's rates, rewards balances and the card
// of the month on one page. On a phone it is three tabs: Guide, Cards and Balances. The card list
// comes from the Financial Overview tab (or your accounts on App); rates are pre-filled and you can correct them.

import { useState } from 'react'
import { CATEGORIES, bestByCategory, cardInfo, limitFor, rateText, rewardTypeFor, rewardsEarned } from '../lib/cardRewards'
import { formatMoney } from '../lib/money'
import { formatLongDate, todayKey } from '../lib/dates'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { Modal } from './Modal'
import { RotationGrid } from './MoneyPlans'
import { useJournalLook } from '../lib/journalLook'
import { PageEyebrow } from './PageEyebrow'
import { Spread } from './JournalMoney'

const shortDay = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const monthName = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'long' })
const DOTS = ['#2f7d4f', '#a3263b', '#14213d', '#a07d3c', '#6b7280', '#3b6ea8', '#7a4fa0', '#c2662d']
const Dot = ({ i }) => <span className="cg-dot" style={{ background: DOTS[i % DOTS.length] }} aria-hidden="true" />
const REWARD_KINDS = ['Cash back', 'Points', 'Miles']

/**
 * Step 243: in the Heirloom your cards stand in a stitched leather pocket, each drawn in the colour of its dot. The
 * same words and the same Edit rates button as the table the other looks show, and the bonus rates on the card.
 */
function Wallet({ rows, dot, rewards, onEdit, pocket, footer }) {
  return (
    <section className="jm-wallet" aria-labelledby="cg-cards-title" data-testid="which-cards">
      <h2 id="cg-cards-title">Your cards</h2>
      <ul>
        {rows.map(({ i, base, bonus, status }) => (
          <li key={i.name} style={{ '--card': DOTS[dot(i.name) % DOTS.length] }} data-testid="which-balance">
            <b>{i.name}</b>
            <span className="jm-card-balance">
              <span className="visually-hidden">Rewards: </span>
              {rewards(i.name)}
            </span>
            <i className="jm-chip" aria-hidden="true" />
            <p>
              {bonus.length > 0 && <strong>{bonus.join(', ')}</strong>}
              <span>
                {rateText(base, i.unit)} {bonus.length ? 'on the rest' : 'on everything'}
              </span>
            </p>
            <p className="jm-card-foot">
              <span>{status}</span>
              <button type="button" className="text-button" onClick={() => onEdit(i.name)} aria-label={`Edit rates for ${i.name}`}>
                Edit rates
              </button>
            </p>
          </li>
        ))}
      </ul>
      {pocket}
      {footer}
    </section>
  )
}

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
  const { shown: journal } = useJournalLook()
  const today = todayKey(now)
  const names = (budget?.overview?.cards ?? []).map((c) => c.card)
  const cardOfMonth = budget?.overview?.cardOfMonth ?? null
  const [editing, setEditing] = useState(null) // card name in the rates editor
  const [tab, setTab] = useState('guide') // phone: guide | cards | balances
  const [rewardsOpen, setRewardsOpen] = useState(false)

  const sheet = bestByCategory(names, cardRewards)
  const infos = names.map((n) => cardInfo(n, cardRewards))
  // Step 128 (WC1): what each card earned this year from your transactions, and limits used.
  const earned = rewardsEarned(
    budget?.transactions ?? [],
    names,
    cardRewards,
    today,
    (budget?.accounts?.list ?? []).filter((a) => a.group !== 'cards').map((a) => a.name),
  )
  const money0 = (n) => formatMoney(n).replace(/\.00$/, '')
  const limitText = (l) => `${money0(l.used)} of ${money0(l.amount)} used this ${l.per}`

  const header = !narrow && names.length > 0 ? (
    <header className="page-head nw-head">
      <div>
        <PageEyebrow className="nw-eyebrow" section="Wealth" page="Card Guide" />
        <h1 data-testid="cg-headline">{cardOfMonth ? `Use the ${cardOfMonth} this month` : 'Card Guide'}</h1>
      </div>
      <div className="page-tools nw-head-right">
        <button type="button" className="button" onClick={() => setEditing(names[0])}>
          Edit rates
        </button>
        {actions.setCardRewards && (
          <button type="button" className="button button-primary" onClick={() => setRewardsOpen(true)}>
            Rewards balances
          </button>
        )}
      </div>
    </header>
  ) : (
    <header className="view-header">
      <div>
        {!narrow && <p className="eyebrow">{formatLongDate(now)}</p>}
        <h1>Card Guide</h1>
        {!narrow && <p className="subtitle">Everything about your cards on one page</p>}
      </div>
      {!narrow && names.length > 0 && (
        <div className="header-actions">
          {actions.setCardRewards && (
            <button type="button" className="button" onClick={() => setRewardsOpen(true)}>
              Edit rewards
            </button>
          )}
          <button type="button" className="button button-primary" onClick={() => setEditing(names[0])}>
            Check rates
          </button>
        </div>
      )}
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

  const idx = (card) => Math.max(0, names.indexOf(card))
  const nextText = (c) => {
    const next = c.ranked.find((r) => r.card !== c.best.card && r.rate > 0)
    const l = limitFor(earned.limits, c.best.card, c.id)
    const extra = l ? limitText(l) : c.best.note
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
  ) : (
    <section className="bl-card cg2-card" aria-labelledby="cg-guide-title">
      <h2 className="nw-card-title" id="cg-guide-title">
        Which card for what
      </h2>
      <table className="sg-table cg2-table" data-testid="which-sheet">
        <thead>
          <tr>
            <th>Buying</th>
            <th>Best card</th>
            <th>Earns</th>
            <th>Next best · limits</th>
          </tr>
        </thead>
        <tbody>
          {sheet.map((c) => {
            const { next, extra } = nextText(c)
            return (
              <tr key={c.id} data-testid="which-row">
                <th scope="row">{c.label}</th>
                <td>
                  <Dot i={idx(c.best.card)} />
                  {c.best.card}
                </td>
                <td className="cg-rate">{rateText(c.best.rate, c.best.unit)}</td>
                <td className="cg-muted" data-testid="which-next-best">
                  {next && `Next best: ${next.card} ${rateText(next.rate, next.unit)}`}
                  {next && extra && ' · '}
                  {extra}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )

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
  ) : journal ? (
    <Wallet
      rows={cardRows}
      dot={idx}
      rewards={(name) => {
        const oc = (budget?.overview?.cards ?? []).find((c) => c.card === name)
        return oc?.balance ? balanceText(oc) : '—'
      }}
      onEdit={setEditing}
      pocket={month}
      footer={checked}
    />
  ) : (
    <section className="bl-card cg2-card" aria-labelledby="cg-cards-title" data-testid="which-cards">
      <h2 className="nw-card-title" id="cg-cards-title">
        Your cards
      </h2>
      <table className="sg-table cg2-table">
        <thead>
          <tr>
            <th>Card</th>
            <th className="num">Rewards</th>
            <th className="num">Base</th>
          </tr>
        </thead>
        <tbody>
          {cardRows.map(({ i, base, status }) => {
            const oc = (budget?.overview?.cards ?? []).find((c) => c.card === i.name)
            return (
              <tr key={i.name} data-testid="which-balance">
                <th scope="row">
                  <span className="in-acc-name">
                    <Dot i={idx(i.name)} />
                    {i.name}
                  </span>
                  <span className={`sg-detail ${i.known || i.changed ? '' : 'tone-danger'}`}>{status}</span>
                  <button type="button" className="text-button cg2-edit" onClick={() => setEditing(i.name)} aria-label={`Edit rates for ${i.name}`}>
                    Edit rates ›
                  </button>
                </th>
                <td className="num">{oc?.balance ? balanceText(oc) : '—'}</td>
                <td className="num">{rateText(base, i.unit)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {checked}
    </section>
  )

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
          {tab === 'balances' && balances}
        </>
      ) : journal ? (
        <Spread
          className="jm-cards"
          left={cards}
          right={
            <>
              {cheat}
              <div className="jm-pair is-rotation">
                {rotation}
                {overviewCards.some((c) => c.balance) && (
                  <p className="jm-sticky is-yellow" data-testid="cg-balances">
                    {balancesTotal(overviewCards) != null
                      ? `${formatMoney(balancesTotal(overviewCards))} in rewards to use`
                      : `Rewards on ${overviewCards.filter((c) => c.balance).length} of ${names.length} cards`}
                    {typedDates.length > 0 && `, typed in ${shortDay(typedDates.at(-1)).replace(/, \d{4}$/, '')}`}.
                  </p>
                )}
              </div>
            </>
          }
        />
      ) : (
        <>
          <section className="nw-strip" data-testid="cg-strip" aria-label="Your cards at a glance">
            <div>
              <span className="nw-label">Card of the month</span>
              <b>{cardOfMonth ?? '—'}</b>
              <small>{cardOfMonth ? `use once in ${monthName(today)}` : 'none set'}</small>
            </div>
            <div>
              <span className="nw-label">Rewards balances</span>
              <b data-testid="cg-balances">{balancesTotal(overviewCards) != null ? formatMoney(balancesTotal(overviewCards)) : `${overviewCards.filter((c) => c.balance).length} of ${names.length}`}</b>
              <small>{typedDates.length ? `typed by you · ${shortDay(typedDates.at(-1))}` : overviewCards.some((c) => c.balance) ? 'from your spreadsheet' : 'none yet'}</small>
            </div>
            <div>
              <span className="nw-label">Cards</span>
              <b>{names.length}</b>
              <small>in your wallet</small>
            </div>
            <div>
              <span className="nw-label">Rates</span>
              <b>{cardRewards.checkedAt ? shortDay(cardRewards.checkedAt) : 'Not checked'}</b>
              <small>{cardRewards.checkedAt ? 'last checked' : 'pre-filled usual rates'}</small>
            </div>
          </section>
          <div className="nw-grid">
            <div className="nw-main">{cheat}</div>
            <div className="nw-side">
              {month}
              {cards}
              {rotation}
            </div>
          </div>
        </>
      )}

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
          onSave={(name, rates) => actions.setRates(name, rates, today)}
          onChecked={() => actions.markChecked(today)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function RatesEditor({ names, budgetCategories = [], onMatch, start, saved, onSave, onChecked, onClose }) {
  const [name, setName] = useState(start)
  const info = cardInfo(name, { ...saved, cards: { ...saved.cards, [name.toLowerCase()]: undefined } })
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
