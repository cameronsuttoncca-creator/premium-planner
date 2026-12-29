// Step 243: the things the Heirloom's Money pages are drawn with: two pages side by side, the till roll, the bill
// envelopes, the pay slip, the savings jars, the certificate, the stitched card pocket and the newspaper.
// Only drawings are here; the amounts come from the same rules as the other looks (and lib/journalMoney.js).

import { fromDateKey } from '../lib/dates'
import { dueWords, keptBars, plain } from '../lib/journalMoney'
import { formatMoney } from '../lib/money'
import { describeRepeat } from '../lib/repeat'
import { Rosette, Tape } from './BookParts'

const whole = (n) => formatMoney(n, { whole: true }).replace('-', '−')

/** A left and a right page. `className` picks their papers in journalMoney.css. */
export function Spread({ className, left, right, ...rest }) {
  return (
    <div className={`jm-spread ${className}`} {...rest}>
      <div className="jm-page">{left}</div>
      <div className="jm-page">{right}</div>
    </div>
  )
}

/** A round rubber stamp: a big word and a small one. */
export const RoundStamp = ({ big, small, tone = '' }) => (
  <p className={`jm-round ${tone}`}>
    <b>{big}</b>
    <span>{small}</span>
  </p>
)

/** The adding-machine tape: what you have, what you owe, and what that leaves. */
export function TillRoll({ tape, onOpen }) {
  const rows = (list, owed) =>
    list.map((a) => (
      <li key={a.id ?? a.name} data-testid="overview-have-item">
        <span>{a.name}</span>
        <span>
          {plain(a.balance)}
          {(owed ? -a.balance : a.balance) < 0 ? '−' : '+'}
        </span>
      </li>
    ))
  return (
    <section className="jm-roll" aria-labelledby="jm-roll-title" data-testid="overview-have">
      <h2 id="jm-roll-title">
        <button type="button" onClick={onOpen}>
          What you have and owe
        </button>
      </h2>
      <ul>
        {rows(tape.own, false)}
        <li className="is-sum">
          <span>Own</span>
          <span>{plain(tape.totalOwn)}</span>
        </li>
      </ul>
      {tape.owe.length > 0 && (
        <ul className="is-owed">
          {rows(tape.owe, true)}
          <li className="is-sum">
            <span>Owe</span>
            <span>{plain(tape.totalOwe)}</span>
          </li>
        </ul>
      )}
      <p className="jm-roll-net">
        <span>Worth</span>
        <b>
          {tape.net < 0 && '−'}
          {plain(tape.net)}
        </b>
      </p>
    </section>
  )
}

/** One bill in its envelope: the address label, what is owed, and the due date as the stamp. Paid ones are stamped. */
export function Envelope({ item, today, onEdit, onPay }) {
  const { bill, date, amount, paid } = item
  const at = fromDateKey(date)
  const month = at.toLocaleDateString('en-US', { month: 'short' })
  return (
    <article data-thing className={`jm-envelope ${paid ? 'is-paid' : date < today ? 'is-late' : ''}`} aria-label={bill.name} data-testid="bill-envelope">
      <svg className="jm-flaps" viewBox="0 0 560 206" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0 280 104 560 0M0 206 210 78M560 206 350 78" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="jm-address">
        <p className="jm-due">{paid ? `Paid ${at.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}` : dueWords(date, today)}</p>
        <button type="button" className="jm-payee" onClick={() => onEdit(bill)}>
          {bill.name}
        </button>
        <p>
          {bill.autopay ? 'Autopay' : 'By hand'}
          {bill.repeat ? `, ${describeRepeat(bill.repeat).toLowerCase()}` : ', one time'}
        </p>
      </div>
      <div className="jm-owed">
        <b>{amount == null ? '—' : formatMoney(amount)}</b>
        {!paid && (
          <button type="button" className="button button-primary button-small" onClick={() => onPay(bill.id)} aria-label={`Mark "${bill.name}" paid`}>
            Mark paid
          </button>
        )}
      </div>
      <span className="jm-stamp" aria-hidden="true">
        <b>{Number(date.slice(8))}</b>
        {month}
      </span>
      {paid && (
        <span className="jm-paid" aria-hidden="true">
          Paid
        </span>
      )}
    </article>
  )
}

/** The next paycheck and the jobs it already has. */
export function PaySlip({ slip, onOpen }) {
  const day = fromDateKey(slip.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
  return (
    <section className="jm-payslip" aria-label="Next paycheck" data-testid="bills-payslip">
      <Tape tone="is-green" />
      <h2>
        <button type="button" onClick={onOpen}>
          Pay slip, {day}
        </button>
        <span>{slip.days === 0 ? 'today' : slip.days === 1 ? 'tomorrow' : `in ${slip.days} days`}</span>
      </h2>
      <ul>
        <li>
          <span>{slip.name}</span>
          <span>{plain(slip.amount)}</span>
        </li>
        {slip.lines.map((l) => (
          <li key={l.id}>
            <span>{l.name}</span>
            <span>−{plain(l.amount)}</span>
          </li>
        ))}
        <li className="is-sum">
          <span>{slip.left < 0 ? 'More than this paycheck' : slip.left > 0 ? 'No job yet' : 'Every dollar has a job'}</span>
          <span>{plain(slip.left)}</span>
        </li>
      </ul>
    </section>
  )
}

const JAR = 'M20 40C10 47 8 54 8 63V174a12 12 0 0 0 12 12H110a12 12 0 0 0 12-12V63C122 54 120 47 110 40Z'
const JAR_HATCH = Array.from({ length: 26 }, (_, i) => `M${i * 8 - 30} 190l40-150`).join('')

/** A jar filled as far as the goal has come. `children` go under it; `label` is what is written on it. */
export function Jar({ id, percent = 0, tone, label, children }) {
  const full = Math.max(0, Math.min(100, percent ?? 0)) * 1.46
  return (
    <li className={`jm-jar is-${tone}`} data-testid="goal-jar">
      <div className="jm-glass">
        <svg viewBox="0 0 130 196" aria-hidden="true">
          <clipPath id={`jm-fill-${id}`}>
            <rect x="0" y={186 - full} width="130" height={full} />
          </clipPath>
          <path className="jm-jar-glass" d="M18 34C6 42 4 50 4 62V176a14 14 0 0 0 14 14H112a14 14 0 0 0 14-14V62C126 50 124 42 112 34Z" />
          <g clipPath={`url(#jm-fill-${id})`}>
            <path className="jm-jar-fill" d={JAR} />
            <clipPath id={`jm-in-${id}`}>
              <path d={JAR} />
            </clipPath>
            <path className="jm-jar-ink" d={JAR_HATCH} clipPath={`url(#jm-in-${id})`} />
          </g>
          <rect className="jm-jar-lid" x="20" y="13" width="90" height="21" rx="3" />
        </svg>
        <div className="jm-label">{label}</div>
      </div>
      {children}
    </li>
  )
}

/** An engraved certificate: a wavy green border, the rosette, and what it is worth. */
export function Certificate({ children }) {
  return (
    <section className="jm-certificate" aria-label="Investments at a glance" data-testid="in-strip">
      <Rosette size={230} />
      <div>{children}</div>
    </section>
  )
}

/** What was kept each month, in ink: green above the line, red below it, with the best and lowest months named. */
export function KeptBars({ months }) {
  const k = keptBars(months)
  if (!k) return <p className="sg-muted">The bars start with your first month of transactions.</p>
  const said = months.filter((m) => m.kept != null).map((m) => `${m.month} ${whole(m.kept)}`)
  return (
    <div className="jm-kept" role="img" aria-label={`Kept each month: ${said.join(', ')}`} data-testid="report-kept-bars">
      <div className="jm-kept-cols" style={{ '--zero': `${k.zero}%` }}>
        {k.bars.map((b) => (
          <div key={b.month} title={b.kept == null ? undefined : `${b.month}: ${whole(b.kept)}`}>
            {b.kept != null && (
              <i className={b.kept < 0 ? 'is-short' : ''} style={{ height: `${b.height}%` }}>
                {b.month === k.best && <em>best</em>}
                {b.month === k.worst && <em className="is-worst">low</em>}
              </i>
            )}
          </div>
        ))}
      </div>
      <div className="jm-kept-months" aria-hidden="true">
        {k.bars.map((b) => (
          <span key={b.month}>{b.month}</span>
        ))}
      </div>
    </div>
  )
}
