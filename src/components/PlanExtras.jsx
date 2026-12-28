// Bills, paydays, dates and trips on the Calendar and the Agenda (computer): small read-only chips
// and rows, a colour per kind, and the "Show" chips that hide a kind. They open the page they come
// from; they are never dragged, ticked or counted as tasks.

import { formatMoney } from '../lib/money'
import { PLAN_KINDS } from '../lib/planExtras'

const KIND = { event: 'Google event', bill: 'Bill', payday: 'Payday', date: 'Important date', trip: 'Trip' }
const amountText = (item) => (item.amount == null ? null : formatMoney(item.amount, { whole: item.amount >= 100 }))

/** "Bill · late · pay by hand", "Payday · came in", "Trip · Bahamas" */
function detail(item) {
  if (item.kind === 'bill') return ['Bill', item.paid ? 'paid' : item.late ? 'late' : null, item.paid ? null : item.autopay ? 'autopay' : 'pay by hand']
  if (item.kind === 'payday') return ['Payday', item.planned ? null : 'came in']
  if (item.own) return [item.category ?? 'Event']
  return [KIND[item.kind], item.category]
}
/** An event of your own opens its form; one read from Google can only be looked at. */
function EventBox({ item, onOpen, ...props }) {
  if (!item.own) return <span className="plx-still" {...props} />
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onOpen?.('event', item)
      }}
      {...props}
    />
  )
}
const colorOf = (item) => (item.color ? { '--kind': item.color } : undefined)
const detailText = (item) => detail(item).filter(Boolean).join(' · ')

/** Tasks · Bills · Paydays · Dates · Trips: press one to hide or show that kind. `everything`: a word that shows them all. */
export function ShowKinds({ hidden, onToggle, kinds = PLAN_KINDS, everything = false }) {
  return (
    <div className="plx-show" role="group" aria-label="Show" data-testid="plan-show">
      <span className="plx-show-label" aria-hidden="true">
        Show
      </span>
      {everything && (
        <button type="button" className="plx-all" aria-pressed={!kinds.some((k) => hidden.has(k.id))} onClick={() => kinds.forEach((k) => hidden.has(k.id) && onToggle(k.id))}>
          Everything
        </button>
      )}
      {kinds.map((k) => (
        <button
          key={k.id}
          type="button"
          className={`plx-key is-${k.id}`}
          aria-pressed={!hidden.has(k.id)}
          onClick={() => onToggle(k.id)}
          title={`${hidden.has(k.id) ? 'Show' : 'Hide'} ${k.label.toLowerCase()}`}
        >
          {k.label}
        </button>
      ))}
    </div>
  )
}

/** A chip on a calendar day: what it is, and how much for a bill or a payday. */
export function ExtraChip({ item, onOpen }) {
  const amount = amountText(item)
  if (item.kind === 'event')
    return (
      <li className="plx-extra is-event" style={colorOf(item)} data-testid="plan-extra" data-kind="event">
        <EventBox item={item} onOpen={onOpen} title={[item.time, item.title, item.category].filter(Boolean).join(' · ')}>
          <span className="visually-hidden">{item.own ? 'Event' : 'Google event'}: </span>
          <span className="plx-extra-name">
            {item.time && `${item.time} `}
            {item.title}
          </span>
        </EventBox>
      </li>
    )
  return (
    <li className={`plx-extra is-${item.kind} ${item.paid ? 'is-paid' : ''}`} data-testid="plan-extra" data-kind={item.kind}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onOpen?.(item.kind)
        }}
        title={[item.title, amount, detailText(item)].filter(Boolean).join(' · ')}
      >
        <span className="visually-hidden">{KIND[item.kind]}: </span>
        {(item.late || amount) && <span className={`plx-extra-end ${item.late ? 'is-late' : ''}`}>{item.late ? 'Late' : amount}</span>}{' '}
        <span className="plx-extra-name">
          {item.paid && '✓ '}
          {item.title}
        </span>
      </button>
    </li>
  )
}

/** A row in the day panel or the Agenda: what it is, what it's for and how much. */
export function ExtraRow({ item, day, onOpen, right = null }) {
  if (item.kind === 'event')
    return (
      <li className="plx-row is-event" style={colorOf(item)} data-testid="plan-extra" data-kind="event" data-day={day}>
        <EventBox item={item} onOpen={onOpen}>
          <span className="plx-row-dot" aria-hidden="true" />
          <span className="plx-row-text">
            <span className="plx-row-title">{item.title}</span>
            <span className="plx-row-sub">{detailText(item)}</span>
          </span>
          {item.time && <span className="plx-row-amount">{item.time}</span>}
        </EventBox>
      </li>
    )
  const amount = item.amount == null ? null : formatMoney(item.amount)
  return (
    <li className={`plx-row is-${item.kind}`} data-testid="plan-extra" data-kind={item.kind} data-day={day}>
      <button type="button" onClick={() => onOpen?.(item.kind)}>
        <span className="plx-row-dot" aria-hidden="true" />
        <span className="plx-row-text">
          <span className="plx-row-title">{item.title}</span>
          <span className={`plx-row-sub ${item.late ? 'is-late' : ''}`}>{detailText(item)}</span>
        </span>
        {amount && <span className="plx-row-amount">{item.kind === 'payday' ? `+${amount}` : amount}</span>}
        {right}
      </button>
    </li>
  )
}
