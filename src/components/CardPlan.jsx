// The Card plan (Step 286, design A "Three to carry" with the year's reminders): the cards worth carrying and what each
// is for, a small bill to keep each of the others in use, what to pack for a trip, and reminders for your to-do list.
// The rules are in lib/cardPlan.js.

import { useMemo, useState } from 'react'
import { CATEGORIES, rateText } from '../lib/cardRewards'
import { abroad, abroadWords, BIG, cardPlan, cardReminders, dayName, listed, placesOf, planActions, tripDays, tripsAhead, wouldEarn } from '../lib/cardPlan'
import { formatMoney } from '../lib/money'
import { numberWord } from '../lib/monthClose'
import { useJournalLook } from '../lib/journalLook'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { Spread } from './JournalMoney'
import { Modal } from './Modal'
import { PageEyebrow } from './PageEyebrow'

const dollars = (n) => formatMoney(Math.round(n), { whole: true })
const capital = (s) => s[0].toUpperCase() + s.slice(1)
const cardsWord = (n) => `${numberWord(n)} ${n === 1 ? 'card' : 'cards'}`
const MOST_PLACES = 40

/** Tick the cards to carry; what they would earn changes as you do. */
function ChooseCards({ plan, onSave, onClose }) {
  const [picked, setPicked] = useState(() => plan.carry.map((c) => c.name))
  const toggle = (name) => setPicked(picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name])
  return (
    <Modal title="Which cards will you carry?" onClose={onClose} width={460} sheet={!wideScreen()}>
      <form
        className="task-form"
        data-testid="cp-choose"
        onSubmit={(e) => {
          e.preventDefault()
          if (picked.length) onSave(plan.names.filter((n) => picked.includes(n)))
        }}
      >
        <ul className="cp-ticks">
          {plan.names.map((n) => (
            <li key={n}>
              <label>
                <input type="checkbox" checked={picked.includes(n)} onChange={() => toggle(n)} />
                {n}
              </label>
            </li>
          ))}
        </ul>
        <p role="status" data-testid="cp-would">
          {!picked.length ? 'Tick at least one card.' : plan.spent > 0 ? `${capital(numberWord(picked.length))} ${picked.length === 1 ? 'card' : 'cards'}: about ${dollars(wouldEarn(plan, picked))} on the same purchases.` : ''}
        </p>
        <div className="modal-actions">
          {plan.chosen && plan.suggested.length > 0 && (
            <button type="button" className="button button-ghost" onClick={() => onSave(null)}>
              Use the suggestion
            </button>
          )}
          <button type="submit" className="button button-primary" disabled={!picked.length}>
            Carry these
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** What each place counts as, where most of the money went first. */
function Places({ plan, onPlace, onClose }) {
  const [places] = useState(() => placesOf(plan).slice(0, MOST_PLACES))
  const now = new Map(placesOf(plan).map((p) => [p.id, p.kind]))
  return (
    <Modal title="What each place counts as" onClose={onClose} width={560} sheet={!wideScreen()}>
      <div className="task-form" data-testid="cp-places">
        <p className="field-hint">Your bank decides this, so look at a statement if you’re not sure. Superstores like Walmart and Target usually count as everything else.</p>
        <ul className="cp-places">
          {places.map((p) => (
            <li key={p.id}>
              <span>
                {p.name}
                <small>{dollars(p.spend)}</small>
              </span>
              <select aria-label={`What ${p.name} counts as`} value={now.get(p.id) ?? p.kind} onChange={(e) => onPlace(p.id, e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
        <div className="modal-actions">
          <button type="button" className="button button-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Carry({ card, tone }) {
  return (
    <li className="bl-card cp-card" data-testid="cp-carry">
      <div className={`cp-plate is-${tone}`}>
        <div>
          <h2>{card.short}</h2>
          {card.bank && <span>{card.bank}</span>}
        </div>
        <b>{rateText(card.rate, card.unit)}</b>
      </div>
      <ul>
        {card.kinds.map((k) => (
          <li key={k.id}>
            <span>
              {k.label}
              {k.rate !== card.rate && ` (${rateText(k.rate, card.unit)})`}
              {k.mostly.length > 0 && k.spend >= 20 && <small>Mostly {listed(k.mostly)}</small>}
            </span>
            {k.spend >= 1 && <span className="cp-num">{dollars(k.spend)}</span>}
          </li>
        ))}
      </ul>
    </li>
  )
}

function HomeCard({ card, plan, today, onBill, onMoved }) {
  const { bill } = card
  const from = bill && !card.there && bill.on ? ` from ${bill.on}` : ''
  const notes = [
    bill && card.there && `On this card already.${bill.next >= today ? ` Next charge ${dayName(bill.next)}.` : ''}`,
    bill && !card.there && `Move it here${from}.`,
    card.idle && (card.last ? `Not used since ${dayName(card.last)}, so buy something small with it soon.` : 'Not used in the planner yet, so buy something small with it soon.'),
    card.owes >= BIG && `Pay off the ${formatMoney(card.owes)} you owe on it first.`,
  ].filter(Boolean)
  return (
    <li data-testid="cp-home">
      <b>{card.short}</b>
      <select aria-label={`Small bill for ${card.short}`} value={bill?.id ?? 'none'} onChange={(e) => onBill(card, e.target.value)}>
        {plan.bills.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
        <option value="none">No bill</option>
      </select>
      {notes.length > 0 && <p>{notes.join(' ')}</p>}
      {bill && !card.there && (
        <button type="button" className="button" onClick={() => onMoved(card)} aria-label={`I moved ${bill.name} to ${card.short}`}>
          I moved it
        </button>
      )}
    </li>
  )
}

export function CardPlanView({ data, today, actions, onOpen, onToast }) {
  const narrow = useNarrowScreen()
  const { shown: journal } = useJournalLook()
  const [open, setOpen] = useState(null) // 'choose' | 'places'
  const { budget, bills, moneyVault, cardRewards, travel, tasks } = data
  const plan = useMemo(() => cardPlan({ budget, bills, vault: moneyVault, cardRewards, today }), [budget, bills, moneyVault, cardRewards, today])
  const reminders = useMemo(() => cardReminders(plan, { budget, travel, tasks, saved: cardRewards, today }), [plan, budget, travel, tasks, cardRewards, today])
  const { carry, home, sets, spending } = plan
  const change = (name, ...args) => actions.change((saved) => planActions[name](saved, ...args))

  const moved = (card) => {
    const { bill } = card
    const sub = bills.find((b) => b.id === bill.id)?.subscription
    if (sub) actions.editBill(bill.id, { subscription: { ...sub, account: card.name } })
    change('moved', card.name, bill.id)
    onToast({
      text: `${bill.name} is on ${card.short} now`,
      undo: () => {
        if (sub) actions.editBill(bill.id, { subscription: sub })
        change('moved', card.name, null)
      },
    })
  }
  const remind = (list) => {
    const made = list.map((r) => [r.id, actions.addTask({ title: r.title, notes: r.text, dueDate: r.date, category: 'finance' }).id])
    change('tasks', Object.fromEntries(made))
    onToast({ text: made.length === 1 ? 'Added to your to-do list' : `${capital(numberWord(made.length))} reminders added to your to-do list`, undo: () => made.forEach(([, id]) => actions.deleteTask(id)) })
  }

  const title = carry.length ? `Carry ${cardsWord(carry.length)} in ${plan.year}` : 'Card plan'
  const these = carry.length === 1 ? 'this card' : `these ${numberWord(carry.length)}`
  const lead = !carry.length || !plan.spent ? '' : `Spending like ${spending.months >= 11 ? 'your last year’s' : spending.months === 1 ? 'the last month’s' : `the last ${numberWord(spending.months)} months’`} would earn about ${dollars(plan.would)} with ${these}, against about ${dollars(plan.earned)} the way you used your cards.`
  const chooseButton = plan.names.length > 0 && (
    <button type="button" className="button" onClick={() => setOpen('choose')}>
      Choose cards
    </button>
  )
  const header = (
    <header className={narrow ? 'view-header keeps-title' : 'page-head nw-head'}>
      <div>
        {!narrow && <PageEyebrow className="nw-eyebrow" section="Wealth" page="Card plan" />}
        <h1 data-testid="cp-headline">{title}</h1>
        {lead && <p className={narrow ? 'subtitle' : 'cp-lead'}>{lead}</p>}
      </div>
      {chooseButton && !narrow && !journal && <div className="page-tools nw-head-right">{chooseButton}</div>}
    </header>
  )
  const windows = (
    <>
      {open === 'choose' && (
        <ChooseCards
          plan={plan}
          onClose={() => setOpen(null)}
          onSave={(names) => {
            change('carry', names)
            setOpen(null)
          }}
        />
      )}
      {open === 'places' && <Places plan={plan} onClose={() => setOpen(null)} onPlace={(id, kind) => change('place', id, kind)} />}
    </>
  )

  if (!carry.length) {
    return (
      <div className={`view cp ${narrow ? '' : 'is-wide'}`}>
        {header}
        {(narrow || journal) && chooseButton && <p className="cp-choose">{chooseButton}</p>}
        <section className="dash-card pay-empty" data-testid="cp-empty">
          <p>{plan.names.length ? 'No card purchases to go by yet.' : 'No credit cards yet.'}</p>
          <p className="pay-empty-sub">
            {plan.names.length ? 'Once your purchases say which card they were on, this works out the few cards worth carrying. You can also choose them yourself.' : 'Add your credit cards as accounts on Net worth, and this works out the few worth carrying.'}
          </p>
        </section>
        {windows}
      </div>
    )
  }

  const cards = (
    <ul className={`cp-three is-${Math.min(carry.length, 4)}`}>
      {carry.map((c, i) => (
        <Carry key={c.name} card={c} tone={i % 4} />
      ))}
    </ul>
  )
  const homeCards = home.length > 0 && (
    <section className="bl-card cp-home" aria-labelledby="cp-home-title">
      <h2 className="nw-card-title" id="cp-home-title">
        {home.length === 1 ? 'The other one stays home, with one small bill' : `The other ${numberWord(home.length)} stay home, with one small bill each`}
      </h2>
      <p className="cp-soft">A bank can close a card nobody uses. A small bill keeps it going.</p>
      <ul>
        {home.map((c) => (
          <HomeCard key={c.name} card={c} plan={plan} today={today} onBill={(card, id) => change('bill', card.name, id)} onMoved={moved} />
        ))}
      </ul>
    </section>
  )

  const trip = tripsAhead(travel, today)[0]
  const words = trip && abroadWords(abroad(plan))
  const away = words && (
    <section className="bl-card cp-trip" aria-labelledby="cp-trip-title" data-testid="cp-trip">
      <h2 className="nw-card-title" id="cp-trip-title">
        On your trip, {tripDays(trip)}
      </h2>
      <p>{words}</p>
      <p className="cp-soft">Banks change these fees. Check with yours before you go.</p>
    </section>
  )

  const n = carry.length
  const bars = sets.map((s, i) => ({ n: i + 1, earned: i + 1 === n ? plan.would : s.earned }))
  if (n > bars.length && n < plan.names.length) bars.push({ n, earned: plan.would })
  if (plan.names.length > bars.length) bars.push({ n: plan.names.length, earned: plan.all, all: true })
  const most = Math.max(...bars.map((b) => b.earned), 1)
  const howMany = plan.spent > 0 && bars.length > 1 && (
    <section className="bl-card cp-many" aria-labelledby="cp-many-title" data-whole>
      <h2 className="nw-card-title" id="cp-many-title">
        How many are worth carrying?
      </h2>
      <p className="cp-soft">What the best ones would have earned on the same purchases</p>
      <ul>
        {bars.map((b) => (
          <li key={b.n} className={b.n === n ? 'is-on' : ''} data-testid="cp-bar">
            <span>{b.all ? `All ${b.n}` : `${b.n} ${b.n === 1 ? 'card' : 'cards'}`}</span>
            <i aria-hidden="true">
              <i style={{ width: `${(b.earned / most) * 100}%` }} />
            </i>
            <span className="cp-num">{dollars(b.earned)}</span>
          </li>
        ))}
      </ul>
    </section>
  )

  const toAdd = reminders.filter((r) => !r.task)
  const year = reminders.length > 0 && (
    <section className="bl-card cp-year" aria-labelledby="cp-year-title">
      <div className="cp-year-head">
        <h2 className="nw-card-title" id="cp-year-title">
          Reminders for {plan.year}
        </h2>
        {toAdd.length > 1 && (
          <button type="button" className="button" onClick={() => remind(toAdd)}>
            Add all to my to-do list
          </button>
        )}
      </div>
      <ul>
        {reminders.map((r) => (
          <li key={r.id} data-testid="cp-reminder">
            <time dateTime={r.date}>{dayName(r.date)}</time>
            <div>
              <b>{r.title}</b>
              <p>{r.text}</p>
            </div>
            {r.task ? (
              <span className="cp-soft">{r.task.completed ? 'Done' : 'On your list'}</span>
            ) : (
              <button type="button" className="text-button" onClick={() => remind([r])} aria-label={`Add “${r.title}” to my to-do list`}>
                Add
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )

  const fine = (
    <div className="cp-fine">
      <p>
        {plan.spent > 0 && `From ${dollars(plan.spent)} of card purchases since ${dayName(spending.from)}, ${spending.from.slice(0, 4)}. `}
        {spending.big > 0 && `Purchases of ${dollars(BIG)} or more are left out. `}
        Points count as 1¢ each. Interest costs more than any of this earns, so pay each card in full.
      </p>
      <p>
        {plan.spent > 0 && (
          <button type="button" className="text-button" onClick={() => setOpen('places')}>
            What each place counts as
          </button>
        )}
        {journal && !narrow && (
          <button type="button" className="text-button" onClick={() => setOpen('choose')}>
            Choose cards
          </button>
        )}
        <button type="button" className="text-button" onClick={() => onOpen('whichcard')}>
          {cardRewards.checkedAt ? 'See every rate' : 'Check the rates once'}
        </button>
      </p>
    </div>
  )

  return (
    <div className={`view cp ${narrow ? '' : 'is-wide'}`}>
      {header}
      {journal && !narrow ? (
        <Spread
          className="jm-plan"
          left={
            <>
              {cards}
              {howMany}
              {fine}
            </>
          }
          right={
            <>
              {homeCards}
              {away}
              {year}
            </>
          }
        />
      ) : (
        <>
          {cards}
          {narrow && <p className="cp-choose">{chooseButton}</p>}
          <div className={`cp-two ${homeCards ? '' : 'is-one'}`}>
            {homeCards}
            <div className="cp-col">
              {away}
              {howMany}
            </div>
          </div>
          {year}
          {fine}
        </>
      )}
      {windows}
    </div>
  )
}
