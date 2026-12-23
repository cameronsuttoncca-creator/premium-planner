// Paychecks (Step 85; Meridian, Step 196): one paycheck on screen (the next one, or the one you pick), where each of its
// dollars goes line by line, and what to do with the leftover. The month's other paychecks are a small switch above it
// and stacked bars below. Read from the Paycheck Log on your spreadsheet's Income Tracker tab (read-only); edits are kept in the app.

import { useState } from 'react'
import { LEFTOVER_MODES, LINE_KINDS, appDistribution, distributionFor, leftoverLines, leftoverNames, leftoverRuleProblem, monthStrip, nextPayday, paycheckMonth, plannedPaydays } from '../lib/paychecks'
import { addMonths } from '../lib/budget'
import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { formatMoney, parseAmount } from '../lib/money'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { PlusIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'

const STATUS = { received: 'Received', next: 'Next', expected: 'Expected', late: 'Not in yet' }
const monthLabel = (key) => fromDateKey(`${key}-01`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
const shortDate = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const dayWord = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
const money = (n) => formatMoney(n)
const signed = (n) => (n > 0 ? `+${money(n)}` : n < 0 ? `−${money(-n)}` : money(0))

function SplitBar({ check }) {
  const total = Math.max(check.amount, check.assigned)
  if (!total) return <div className="pay-bar is-empty" aria-hidden="true" />
  return (
    <div className="pay-bar" aria-hidden="true">
      {check.lines.map((l) => (
        <span key={l.id} className={`pay-bar-piece kind-${l.kind}`} style={{ width: `${(l.amount / total) * 100}%` }} />
      ))}
      {check.unassigned > 0 && <span className="pay-bar-piece is-open" style={{ width: `${(check.unassigned / total) * 100}%` }} />}
    </div>
  )
}

function CheckCard({ check, planned = false, onEditCheck, onAddLine, onEditLine, onLeftover }) {
  const received = check.status === 'received'
  const ahead = planned && !received // Step 130: planned ahead, not paid yet
  return (
    <article className={`dash-card pay-card is-${check.status}${ahead ? ' is-planned-ahead' : ''}`} data-testid="pay-card" aria-label={check.name}>
      <div className="pay-card-top">
        <h3>{check.name}</h3>
        <span className={`pay-status is-${check.status}`}>
          {ahead && check.status !== 'next' ? 'Planned' : STATUS[check.status]}
          {check.status === 'next' && check.days !== null ? ` · ${dayWord(check.days)}` : ''}
        </span>
      </div>
      <p className="pay-card-date">{check.date ? shortDate(check.date) : 'No date'}</p>
      <button type="button" className="pay-amount" onClick={onEditCheck} aria-label={`Edit ${check.name} amount and date`}>
        {money(check.amount)}
      </button>
      <p className="pay-planned">
        {received ? (
          <>
            planned {money(check.projected)}
            {check.actual !== check.projected && (
              <span className={check.actual > check.projected ? 'pay-up' : 'pay-down'}>
                {' '}
                · {check.actual > check.projected ? '+' : '−'}
                {money(Math.abs(check.actual - check.projected))}
              </span>
            )}
          </>
        ) : (
          'planned'
        )}
      </p>
      <SplitBar check={check} />
      <ul className="pay-lines">
        {check.lines.map((l) => (
          <li key={l.id}>
            <button type="button" className="pay-line" onClick={() => onEditLine(l)} data-testid="pay-line">
              <span className={`pay-dot kind-${l.kind}`} aria-hidden="true" />
              <span className="pay-line-name">
                {l.name}
                {l.note && <small>{l.note}</small>}
              </span>
              <span className="pay-line-amount">{money(l.amount)}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="text-button pay-add" onClick={onAddLine}>
        + Add a line
      </button>
      <p className={`pay-left ${check.unassigned === 0 ? 'is-done' : check.unassigned < 0 ? 'is-over' : 'is-open'}`} data-testid="pay-left">
        {check.unassigned === 0
          ? '✓ Every dollar has a job'
          : check.unassigned > 0
            ? `${money(check.unassigned)} not assigned yet`
            : `${money(-check.unassigned)} more than this paycheck`}
      </p>
      {check.unassigned > 0 && onLeftover && (
        <button type="button" className="button button-small pay-leftover" onClick={onLeftover} data-testid="pay-leftover">
          Give the leftover a job
        </button>
      )}
    </article>
  )
}

// ---------- Computer (Meridian): one paycheck open; the month's others are a switch above and bars below ----------

const statusText = (c, planned) =>
  (planned && c.status !== 'received' && c.status !== 'next' ? 'Planned' : STATUS[c.status]) + (c.status === 'next' && c.days !== null ? ` · ${dayWord(c.days)}` : '')
const longDate = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const KIND_LABEL = Object.fromEntries(LINE_KINDS.map((k) => [k.id, k.label]))

/** The switch between the month's paychecks. */
function DeskSwitch({ view, planned, open, onOpen }) {
  return (
    <ul className="mb-pay-switch" aria-label="This month's paychecks">
      {view.checks.map((c) => (
        <li key={c.id} className={`is-${c.status}${c.id === open?.id ? ' is-open' : ''}`} data-testid="pay-desk-row">
          <button type="button" onClick={() => onOpen(c.id)} aria-pressed={c.id === open?.id}>
            <span className="mb-pay-switch-name">{c.name}</span>
            <span className="mb-pay-switch-date">{c.date ? shortDate(c.date) : 'No date'}</span>
            <span className={`mb-pay-status is-${c.status}`}>{statusText(c, planned)}</span>
            <span className="mb-pay-switch-amt">{money(c.amount)}</span>
            {c.unassigned > 0 && <span className="mb-pay-switch-flag" title={`${money(c.unassigned)} still needs a job`} aria-label="has money that still needs a job" />}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** One paycheck: its amount, where each dollar goes, and its leftover. */
function DeskCheck({ check, planned, onEditCheck, onAddLine, onEditLine, onLeftover }) {
  const received = check.status === 'received'
  const diff = received ? Math.round((check.actual - check.projected) * 100) / 100 : 0
  return (
    <div className="mb-pay-open" data-testid="pay-card">
      <article className="mb-card mb-pay-card" aria-label={check.name}>
        <div className="mb-pay-card-top">
          <div>
            <div className="mb-pay-card-eyebrow">
              <h3 className="mb-label">{check.name}</h3>
              <span className={`mb-pay-status is-${check.status}`}>{statusText(check, planned)}</span>
            </div>
            <p className="mb-pay-card-date">{check.date ? longDate(check.date) : 'No date'}</p>
          </div>
          <button type="button" className="button button-small" onClick={onEditCheck} aria-label={`Edit ${check.name} amount and date`}>
            {received ? 'Edit' : 'Mark as arrived'}
          </button>
        </div>
        <p className="mb-pay-figure">
          <span className="mb-big">{money(check.amount)}</span>
          <span className="mb-pay-planned">
            {received ? (
              <>
                planned {money(check.projected)}
                {diff !== 0 && <span className={diff > 0 ? 'mb-up' : 'mb-down'}> · {signed(diff)}</span>}
              </>
            ) : (
              'planned'
            )}
          </span>
          <span className="mb-pay-jobs">
            <b>{money(check.assigned)}</b> has a job
            {check.unassigned > 0 && (
              <>
                {' · '}
                <b className="mb-warn">{money(check.unassigned)}</b> does not
              </>
            )}
          </span>
        </p>
        <SplitBar check={check} />
        {check.lines.length > 0 ? (
          <ul className="mb-pay-lines">
            {check.lines.map((l) => (
              <li key={l.id}>
                <button type="button" className="mb-pay-line" onClick={() => onEditLine(l)} data-testid="pay-line">
                  <span className="mb-pay-line-name">
                    {l.name}
                    {l.note && <small>{l.note}</small>}
                  </span>
                  <span className={`mb-chip kind-${l.kind}`} aria-hidden="true">
                    {KIND_LABEL[l.kind] ?? 'Other'}
                  </span>
                  <span className="mb-pay-line-amt">{money(l.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-quiet">No lines yet. Add where this paycheck goes.</p>
        )}
        <button type="button" className="mb-link mb-pay-add" onClick={onAddLine}>
          + Add a line
        </button>
      </article>
      <section className={`mb-card mb-pay-left ${check.unassigned === 0 ? 'is-done' : check.unassigned < 0 ? 'is-over' : 'is-open'}`} aria-label="Leftover">
        <div>
          <p className="mb-pay-left-text" data-testid="pay-left">
            {check.unassigned === 0 ? 'Every dollar has a job' : check.unassigned > 0 ? `${money(check.unassigned)} still needs a job` : `${money(-check.unassigned)} more than this paycheck`}
          </p>
          {check.unassigned > 0 && <p className="mb-sub">Send it to savings, a bill or spending money, by your leftover rule. Nothing moves until you say so.</p>}
          {check.unassigned < 0 && <p className="mb-sub">The lines add up to more than came in. Change a line, or the paycheck&rsquo;s amount.</p>}
        </div>
        {check.unassigned > 0 && onLeftover && (
          <button type="button" className="button button-primary" onClick={onLeftover} data-testid="pay-leftover">
            Give {money(check.unassigned)} a job
          </button>
        )}
      </section>
    </div>
  )
}

/** The month's other paychecks, each as a bar of where it went. */
function DeskOthers({ checks, planned, mon, onOpen }) {
  if (!checks.length) return null
  return (
    <section className="mb-card mb-pay-others" aria-labelledby="pay-others-title" data-testid="pay-others">
      <h2 id="pay-others-title" className="mb-card-title">
        {mon}&rsquo;s other paychecks
      </h2>
      <ul>
        {checks.map((c) => (
          <li key={c.id}>
            <div className="mb-pay-other-top">
              <span className="mb-pay-other-name">
                {c.date ? shortDate(c.date) : 'No date'} · {c.name}
              </span>
              <span className={`mb-pay-status is-${c.status}`}>{statusText(c, planned)}</span>
              <button type="button" className="mb-link" onClick={() => onOpen(c.id)} aria-label={`Open ${c.name}`}>
                Open
              </button>
              <span className="mb-pay-other-amt">{money(c.amount)}</span>
            </div>
            <SplitBar check={c} />
            <p className="mb-legend">
              {LINE_KINDS.map((k) => {
                const total = c.lines.filter((l) => l.kind === k.id).reduce((t, l) => t + Math.round(l.amount * 100), 0) / 100
                return total ? (
                  <span key={k.id}>
                    <i className={`pay-dot kind-${k.id}`} aria-hidden="true" />
                    {k.label} <b>{money(total)}</b>
                  </span>
                ) : null
              })}
              {c.unassigned > 0 && (
                <span>
                  <i className="pay-dot is-open" aria-hidden="true" />
                  Needs a job <b>{money(c.unassigned)}</b>
                </span>
              )}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------- Phone (Step 92): one line per paycheck; tap one to see and edit it in a bottom panel ----------

const lineSub = (c) =>
  c.status !== 'received'
    ? `${money(c.amount)} planned`
    : c.unassigned === 0
      ? 'Every dollar has a job'
      : c.unassigned > 0
        ? `${money(c.unassigned)} not assigned`
        : `${money(-c.unassigned)} over`

function PhoneChecks({ view, dist, planned = false, onOpen, onOpenDist }) {
  return (
    <>
      <section className="pay-phone-summary" data-testid="pay-strip" aria-label="This month in numbers">
        <div>
          <p className="pay-strip-label">Came in so far</p>
          <p className="pay-strip-big">{money(view.cameIn)}</p>
        </div>
        <div className="is-right">
          <p className="pay-strip-label">Still to come</p>
          <p className="pay-strip-big">{money(view.stillToCome)}</p>
        </div>
        <p className="pay-phone-savings">To savings {money(view.byKind.savings)} · bills {money(view.byKind.bills)}</p>
      </section>
      <ul className="phone-list" aria-label="Paychecks">
        {view.checks.map((c) => (
          <li key={c.id}>
            <button type="button" className="phone-row" onClick={() => onOpen(c.id)} data-testid="pay-row">
              <span className="phone-row-text">
                <span className="phone-row-title">
                  {c.name} · {c.date ? shortDate(c.date) : 'No date'}
                </span>
                <span className={`phone-row-sub ${c.status === 'received' && c.unassigned !== 0 ? 'is-warn' : ''}`}>{lineSub(c)}</span>
              </span>
              <span className={`pay-status is-${c.status}`}>{planned && c.status !== 'received' && c.status !== 'next' ? 'Planned' : STATUS[c.status]}</span>
            </button>
          </li>
        ))}
      </ul>
      {dist && (
        <ul className="phone-list">
          <li>
            <button type="button" className="phone-row" onClick={onOpenDist} data-testid="pay-dist-open">
              <span className="phone-row-text">
                <span className="phone-row-title">Savings: planned vs actual</span>
                <span className="phone-row-sub">
                  {money(dist.actual)} of {money(dist.planned)} put in
                </span>
              </span>
              <span className="phone-row-chevron" aria-hidden="true">›</span>
            </button>
          </li>
        </ul>
      )}
    </>
  )
}

function PhoneDist({ dist, month, onClose, note }) {
  return (
    <Modal title={`Savings · ${monthLabel(month).split(' ')[0]}`} onClose={onClose}>
      <ul className="phone-list is-flat" data-testid="pay-dist">
        {dist.rows.map((d) => (
          <li key={d.name} className="phone-row is-static" data-testid="pay-dist-row">
            <span className="phone-row-text">
              <span className="phone-row-title">{d.name}</span>
              <span className="phone-row-sub">
                {d.actual === null ? '—' : money(d.actual)} of {d.planned === null ? '—' : money(d.planned)} planned
              </span>
            </span>
            <span className={`phone-row-num ${d.diff < 0 ? 'pay-down' : d.diff > 0 ? 'pay-up' : ''}`}>{signed(d.diff)}</span>
          </li>
        ))}
        <li className="phone-row is-static is-total">
          <span className="phone-row-text">
            <span className="phone-row-title">Total</span>
            <span className="phone-row-sub">
              {money(dist.actual)} of {money(dist.planned)} planned
            </span>
          </span>
          <span className={`phone-row-num ${dist.actual - dist.planned < 0 ? 'pay-down' : 'pay-up'}`}>{signed(Math.round((dist.actual - dist.planned) * 100) / 100)}</span>
        </li>
      </ul>
      <p className="pay-dist-note">{note}</p>
    </Modal>
  )
}

/** "Next payday Wed, Dec 16 · $600.00 · in 5 days" for the Financial Dashboard (Step 85). */
export function NextPayday({ paychecks, today, onOpen, className = '' }) {
  const next = nextPayday(paychecks, today)
  if (!next) return null
  const day = fromDateKey(next.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return (
    <button type="button" className={`next-payday ${className}`} onClick={onOpen} data-testid="next-payday" aria-label={`Next payday: ${next.name}, ${day}, ${money(next.amount)}, ${dayWord(next.days)}. Open Paychecks`}>
      <span className="next-payday-label">Next payday</span> {day} · <b>{money(next.amount)}</b> · {dayWord(next.days)}
    </button>
  )
}

export function PaychecksView({ paychecks, savings = null, transactions = [], appMode = false, sheets, now, actions }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [checkForm, setCheckForm] = useState(null) // the paycheck being edited
  const [lineForm, setLineForm] = useState(null) // { check, line? }
  const [leftover, setLeftover] = useState(null) // the paycheck whose leftover is getting a job
  const [confirmRefresh, setConfirmRefresh] = useState(false)
  const [loading, setLoading] = useState(false)
  const [openId, setOpenId] = useState(null) // phone: the paycheck open in a bottom panel
  const [distOpen, setDistOpen] = useState(false) // phone: savings planned vs actual
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [deskOpen, setDeskOpen] = useState(null) // computer: the paycheck whose lines are open
  const m = paychecks?.months?.[month] ?? null
  // Step 130: months ahead are planned from your weekly pay.
  const thisMonth = today.slice(0, 7)
  const strip = monthStrip(paychecks, thisMonth)
  const ahead = month >= thisMonth
  const paydays = !m && ahead ? plannedPaydays(paychecks ?? { months: {} }, month) : []
  const prevKey = addMonths(month, -1)
  const canCopy = Boolean(paychecks?.months?.[prevKey]?.checks.length)
  const mon = monthLabel(month).split(' ')[0]
  const view = paycheckMonth(m, today)
  const linked = Boolean(sheets?.connected)
  // Step 114: with money kept in the app, planned comes from paycheck Savings lines and actual
  // from Moved transactions; otherwise from the spreadsheet's Savings Tracker tab.
  const dist = appMode ? appDistribution(month, m, transactions, savings) : distributionFor(savings, month, today)
  const distNote = appMode
    ? 'The accounts on your Savings Tracker. Planned: as copied from it (other years: paycheck lines marked Savings). Actual: transfers between each account and Main Checking; savings-to-savings moves don’t count.'
    : 'From the planned and actual contributions by month on your Savings Tracker tab (read-only here).'

  const read = async (force = false) => {
    setLoading(true)
    await sheets.loadPaychecks(month, { force })
    setLoading(false)
  }
  const refresh = () => (m?.edited ? setConfirmRefresh(true) : read(false))
  const cardProps = (c) => ({
    onEditCheck: () => setCheckForm(c),
    onAddLine: () => setLineForm({ check: c }),
    onEditLine: (line) => setLineForm({ check: c, line }),
    onLeftover: actions.addPayLines ? () => setLeftover(c) : null,
  })
  // Opens on the paycheck you picked, else the next one to come, else the first.
  const openCheck = view ? (view.checks.find((c) => c.id === deskOpen) ?? view.checks.find((c) => c.status === 'next') ?? view.checks[0]) : null
  const needJob = view ? view.checks.filter((c) => c.unassigned > 0) : []
  const headline = !view
    ? 'Paychecks'
    : month === thisMonth && view.stillToCome > 0
      ? `${formatMoney(view.stillToCome, { whole: true })} still to come this month`
      : month > thisMonth
        ? `${mon}: ${formatMoney(view.planned, { whole: true })} planned across ${view.checks.length} ${view.checks.length === 1 ? 'paycheck' : 'paychecks'}`
        : `${mon}: ${formatMoney(view.cameIn, { whole: true })} across ${view.checks.length} ${view.checks.length === 1 ? 'paycheck' : 'paychecks'}`

  const monthsNav = !narrow && (
    <nav className="mb-card mb-pay-months" aria-label="Months ahead" data-testid="pay-months">
      <h2 className="mb-card-title">Plan ahead</h2>
      {strip.map((x) => (
        <button key={x.key} type="button" className={`${x.key === month ? 'is-on' : ''}${x.planned ? ' is-planned' : ''}${x.has ? '' : ' is-empty'}`} aria-pressed={x.key === month} onClick={() => setMonth(x.key)}>
          <b>{monthLabel(x.key).split(' ')[0].slice(0, 3)}</b>
          <span>{x.has ? `${money(x.total)} · ${x.count}` : 'plan'}</span>
        </button>
      ))}
    </nav>
  )

  const distBlock = (
    <>
        {dist && !narrow && (
          <section className="mb-card pay-dist mb-pay-dist" data-testid="pay-dist" aria-labelledby="pay-dist-title">
            <h2 id="pay-dist-title" className="mb-card-title">
              Distribution accounts · {monthLabel(month).split(' ')[0]}
            </h2>
            <table className="pay-dist-table">
              <thead>
                <tr>
                  <th scope="col">Account</th>
                  <th scope="col">Planned</th>
                  <th scope="col">Actual</th>
                  <th scope="col" className="pay-dist-barcol">
                    <span className="visually-hidden">Actual as a share of planned</span>
                  </th>
                  <th scope="col">Difference</th>
                </tr>
              </thead>
              <tbody>
                {dist.rows.map((d) => (
                  <tr key={d.name} data-testid="pay-dist-row">
                    <th scope="row">{d.name}</th>
                    <td>{d.planned === null ? '—' : money(d.planned)}</td>
                    <td>{d.actual === null ? '—' : money(d.actual)}</td>
                    <td className="pay-dist-barcol">
                      <span className="pay-dist-bar" aria-hidden="true">
                        <span style={{ width: `${d.planned > 0 ? Math.max(0, Math.min(100, ((d.actual ?? 0) / d.planned) * 100)) : (d.actual ?? 0) > 0 ? 100 : 0}%` }} />
                      </span>
                    </td>
                    <td className={d.diff < 0 ? 'pay-down' : d.diff > 0 ? 'pay-up' : ''}>{signed(d.diff)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td>{money(dist.planned)}</td>
                  <td>{money(dist.actual)}</td>
                  <td className="pay-dist-barcol" />
                  <td className={dist.actual - dist.planned < 0 ? 'pay-down' : 'pay-up'}>{signed(Math.round((dist.actual - dist.planned) * 100) / 100)}</td>
                </tr>
              </tfoot>
            </table>
            <p className="pay-dist-note">{distNote}</p>
          </section>
        )}
        {!dist && appMode && (
          <p className="pay-dist-note pay-dist-missing" data-testid="pay-dist-missing">
            Distribution accounts: nothing planned or moved into savings this month. Mark paycheck lines as Savings, and give Moved transactions a To account.
          </p>
        )}
        {!dist && !appMode && linked && (
          <p className="pay-dist-note pay-dist-missing" data-testid="pay-dist-missing">
            Distribution accounts:{' '}
            {Number(month.slice(0, 4)) !== (savings?.flowsYear ?? Number(today.slice(0, 4)))
              ? `your Savings Tracker tab has no year, so they only show for the months of ${savings?.flowsYear ?? today.slice(0, 4)}.`
              : !savings?.flows?.length
                ? 'not read from your Savings Tracker tab yet. Press Refresh from spreadsheet to read it.'
                : 'nothing planned or put in this month on your Savings Tracker tab.'}
          </p>
        )}
    </>
  )

  return (
    <div className={`view paychecks-view ${narrow ? '' : 'is-wide pay-page mb-page mb-pay'}`}>
      {narrow ? (
        <header className="view-header">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            <h1>Paychecks</h1>
            <p className="subtitle">Where each paycheck goes, from your spreadsheet, edited here, and planned months ahead</p>
          </div>
          <div className="pay-head-right">
            <div className="pay-month" role="group" aria-label="Month">
              <button type="button" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
                ‹
              </button>
              <span data-testid="pay-month">{monthLabel(month)}</span>
              <button type="button" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
                ›
              </button>
            </div>
            {linked && (
              <button type="button" className="button button-primary pay-refresh" onClick={refresh} disabled={loading}>
                {loading ? 'Reading…' : 'Refresh from spreadsheet'}
              </button>
            )}
          </div>
        </header>
      ) : (
        <header className="mb-head">
          <div className="mb-head-text">
            <p className="mb-crumb">Money</p>
            <h1 data-testid="pay-headline">{headline}</h1>
          </div>
          <div className="mb-head-right pay-head-right">
            {linked && (
              <button type="button" className="button button-ghost pay-refresh" onClick={refresh} disabled={loading}>
                {loading ? 'Reading…' : 'Refresh from spreadsheet'}
              </button>
            )}
            <div className="mb-monthnav" role="group" aria-label="Month">
              <button type="button" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
                ‹
              </button>
              <span data-testid="pay-month">{monthLabel(month)}</span>
              <button type="button" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
                ›
              </button>
            </div>
          </div>
        </header>
      )}

      {sheets?.paycheckError && (
        <p className="notice tone-danger pay-error" role="alert">
          {sheets.paycheckError}
        </p>
      )}

      {!view ? (
        <section className={`${narrow ? 'dash-card' : 'mb-card mb-pay-empty'} pay-empty${paydays.length ? ' is-plan' : ''}`} data-testid="pay-empty">
          <p>{paydays.length ? `No paychecks planned for ${monthLabel(month)} yet.` : `No paychecks for ${monthLabel(month)} yet.`}</p>
          {paydays.length > 0 && (
            <>
              <p className="pay-empty-sub" data-testid="pay-plan-days">
                You’re paid every week, so {mon} has {paydays.length} paydays: {paydays.map((d) => shortDate(d)).join(', ')}.
              </p>
              <div className="pay-plan-buttons">
                <button type="button" className="button button-primary" onClick={() => actions.planMonth(month, 'schedule')}>
                  Plan {mon} like your last paycheck
                </button>
                {canCopy && (
                  <button type="button" className="button" onClick={() => actions.planMonth(month, 'copy')}>
                    Copy {monthLabel(prevKey).split(' ')[0]}
                  </button>
                )}
              </div>
            </>
          )}
          {paydays.length > 0 ? null : linked ? (
            <button type="button" className="button button-primary" onClick={() => read(false)} disabled={loading}>
              Read {monthLabel(month).split(' ')[0]} from your spreadsheet
            </button>
          ) : sheets?.appMode ? (
            <p className="pay-empty-sub">Money is kept in the app (Settings → Money), and no paychecks were copied for this month.</p>
          ) : (
            <p className="pay-empty-sub">Link your spreadsheet on the Budget page, and your paychecks are read from the Paycheck Log on its Income Tracker tab.</p>
          )}
        </section>
      ) : narrow ? (
        <PhoneChecks view={view} dist={dist} planned={Boolean(m?.planned)} onOpen={setOpenId} onOpenDist={() => setDistOpen(true)} />
      ) : (
        <div className="mb-pay-cols">
          <div className="mb-pay-main" data-testid="pay-table">
            <DeskSwitch view={view} planned={Boolean(m?.planned)} open={openCheck} onOpen={setDeskOpen} />
            {openCheck && <DeskCheck check={openCheck} planned={Boolean(m?.planned)} {...cardProps(openCheck)} />}
            <DeskOthers checks={view.checks.filter((c) => c.id !== openCheck?.id)} planned={Boolean(m?.planned)} mon={mon} onOpen={setDeskOpen} />
            {distBlock}
            <div className="mb-pay-foot">
              <ul className="mb-legend" aria-label="Colour key">
                {LINE_KINDS.map((k) => (
                  <li key={k.id}>
                    <i className={`pay-dot kind-${k.id}`} aria-hidden="true" /> {k.label}
                  </li>
                ))}
              </ul>
              <p className="mb-pay-source" data-testid="pay-source">
                {m.planned ? (
                  <>
                    Planned ahead in the app · type what came in on each paycheck when it arrives ·{' '}
                    <button type="button" className="mb-link" onClick={() => setConfirmRemove(true)}>
                      Remove this plan
                    </button>
                  </>
                ) : m.edited ? (
                  'Edited in the app · your spreadsheet isn’t changed'
                ) : (
                  'As in your spreadsheet · edit anything here; your spreadsheet isn’t changed'
                )}
              </p>
            </div>
          </div>
          <div className="mb-pay-rail">
            <section className="mb-card mb-pay-numbers" data-testid="pay-strip" aria-label="This month in numbers">
              <div>
                <p className="mb-label">Came in so far</p>
                <p className="mb-mid">{money(view.cameIn)}</p>
                <p className="mb-sub">
                  {view.receivedCount} of {view.checks.length} paychecks
                  {view.overProjected !== 0 && ` · ${money(Math.abs(view.overProjected))} ${view.overProjected > 0 ? 'more' : 'less'} than planned`}
                  {view.otherIn > 0 && ` · ${money(view.otherIn)} other`}
                </p>
              </div>
              <div>
                <p className="mb-label">Still to come</p>
                <p className="mb-mid">{money(view.stillToCome)}</p>
                <p className="mb-sub">
                  {view.toComeCount} {view.toComeCount === 1 ? 'paycheck' : 'paychecks'}
                  {view.toComeDates.length > 0 && ` · ${view.toComeDates.map((d) => shortDate(d)).join(', ')}`}
                </p>
              </div>
              <div>
                <p className="mb-label">For the month</p>
                <p className="mb-mid">{money(view.planned)}</p>
                <p className="mb-sub">what came in plus what’s still planned</p>
              </div>
              <div>
                <p className="mb-label">To savings</p>
                <p className="mb-mid">{money(view.byKind.savings)}</p>
                <p className="mb-sub">
                  bills {money(view.byKind.bills)} · loans {money(view.byKind.loans)}
                </p>
              </div>
            </section>
            <section className="mb-card mb-pay-needs" data-testid="pay-needs" aria-labelledby="pay-needs-title">
              <h2 id="pay-needs-title" className="mb-card-title">
                {needJob.length ? 'Needs a job' : 'Every dollar has a job'}
              </h2>
              {needJob.length ? (
                <ul>
                  {needJob.map((c) => (
                    <li key={c.id}>
                      <span>
                        {c.name} <b>{money(c.unassigned)}</b>
                      </span>
                      {actions.addPayLines && (
                        <button type="button" className="mb-link" onClick={() => setLeftover(c)} aria-label={`Give ${c.name}’s leftover a job`}>
                          Give it a job
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-sub">Every paycheck in {mon} is fully planned.</p>
              )}
            </section>
            {monthsNav}
          </div>
        </div>
      )}

      {!view && !narrow && <div className="mb-pay-rail is-alone">{monthsNav}</div>}
      {(!view || narrow) && distBlock}

      {narrow && openId && view?.checks.find((c) => c.id === openId) && (
        <Modal title={view.checks.find((c) => c.id === openId).name} onClose={() => setOpenId(null)}>
          <div className="pay-phone-card">
            {(() => {
              const c = view.checks.find((x) => x.id === openId)
              return (
                <CheckCard
                  check={c}
                  planned={Boolean(m?.planned)}
                  onEditCheck={() => setCheckForm(c)}
                  onAddLine={() => setLineForm({ check: c })}
                  onEditLine={(line) => setLineForm({ check: c, line })}
                  onLeftover={actions.addPayLines ? () => setLeftover(c) : null}
                />
              )
            })()}
          </div>
        </Modal>
      )}
      {narrow && distOpen && dist && <PhoneDist dist={dist} month={month} note={distNote} onClose={() => setDistOpen(false)} />}
      {checkForm && (
        <CheckForm
          check={checkForm}
          onClose={() => setCheckForm(null)}
          onSave={(fields) => {
            actions.editPaycheck(month, checkForm.id, fields)
            setCheckForm(null)
          }}
        />
      )}
      {leftover && (
        <LeftoverPanel
          check={leftover}
          rule={paychecks?.leftoverRule ?? null}
          names={leftoverNames(paychecks, savings)}
          onSaveRule={actions.setLeftoverRule}
          onAdd={(lines) => {
            actions.addPayLines(month, leftover.id, lines)
            setLeftover(null)
          }}
          onClose={() => setLeftover(null)}
        />
      )}
      {lineForm && (
        <LineForm
          check={lineForm.check}
          line={lineForm.line}
          onClose={() => setLineForm(null)}
          onSave={(fields) => {
            if (lineForm.line) actions.editPayLine(month, lineForm.check.id, lineForm.line.id, fields)
            else actions.addPayLine(month, lineForm.check.id, fields)
            setLineForm(null)
          }}
          onDelete={() => {
            actions.deletePayLine(month, lineForm.check.id, lineForm.line.id)
            setLineForm(null)
          }}
        />
      )}
      {confirmRemove && (
        <ConfirmDialog
          title="Remove this plan?"
          message={`The planned paychecks for ${monthLabel(month)} are taken off. You can plan the month again.`}
          confirmLabel="Remove"
          onCancel={() => setConfirmRemove(false)}
          onConfirm={() => {
            setConfirmRemove(false)
            actions.removeMonth(month)
          }}
        />
      )}
      {confirmRefresh && (
        <ConfirmDialog
          title="Replace your edits?"
          message={`You’ve edited ${monthLabel(month)} here. Reading it again from your spreadsheet replaces those edits.`}
          confirmLabel="Replace"
          onCancel={() => setConfirmRefresh(false)}
          onConfirm={() => {
            setConfirmRefresh(false)
            read(true)
          }}
        />
      )}
    </div>
  )
}

const asText = (n) => (n ? String(n) : '')

function CheckForm({ check, onSave, onClose }) {
  const [projected, setProjected] = useState(asText(check.projected))
  const [actual, setActual] = useState(asText(check.actual))
  const [date, setDate] = useState(check.date ?? '')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const p = parseAmount(projected)
    const a = parseAmount(actual)
    if (Number.isNaN(p) || Number.isNaN(a)) return setError('Amounts must look like 600.00.')
    onSave({ projected: p ?? 0, actual: a ?? 0, date: date || null })
  }
  return (
    <Modal title={`Edit ${check.name}`} onClose={onClose} width={420} labelledBy="pay-check-title">
      <form onSubmit={submit} className="task-form" noValidate data-testid="pay-check-form">
        <label className="field">
          <span className="field-label">Planned amount</span>
          <input type="text" inputMode="decimal" value={projected} onChange={(e) => (setProjected(e.target.value), setError(''))} autoFocus={wideScreen()} />
        </label>
        <label className="field">
          <span className="field-label">Amount that came in (leave empty until it arrives)</span>
          <input type="text" inputMode="decimal" value={actual} onChange={(e) => (setActual(e.target.value), setError(''))} />
        </label>
        <label className="field">
          <span className="field-label">Payday</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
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
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------- Leftover (Batch 2): suggest lines for a paycheck's unassigned money from your rule ----------

const ruleText = (r) =>
  r.mode === 'one'
    ? `All to ${r.to}`
    : r.mode === 'percent'
      ? r.parts.map((p) => `${p.percent}% ${p.name}`).join(' · ')
      : `${r.parts.map((p) => `${money(p.amount)} ${p.name}`).join(' · ')}${r.parts.length ? ' · ' : ''}rest to ${r.to}`

function RuleEditor({ rule, names, onSave, onCancel }) {
  const [mode, setMode] = useState(rule?.mode ?? 'one')
  const [to, setTo] = useState(rule?.to ?? names[0] ?? '')
  const [parts, setParts] = useState(() =>
    rule?.parts?.length ? rule.parts.map((p) => ({ name: p.name, value: String(p.percent ?? p.amount) })) : [{ name: '', value: '' }],
  )
  const [error, setError] = useState('')
  const key = mode === 'percent' ? 'percent' : 'amount'
  const built = () => ({
    mode,
    to: mode === 'percent' ? '' : to.trim(),
    parts: mode === 'one' ? [] : parts.map((p) => ({ name: p.name.trim(), [key]: parseAmount(p.value) ?? 0 })).filter((p) => p.name || p[key]),
  })
  const pctTotal = Math.round(parts.reduce((t, p) => t + (parseAmount(p.value) || 0), 0) * 100) / 100
  const setPart = (i, f) => (setParts(parts.map((p, j) => (j === i ? { ...p, ...f } : p))), setError(''))
  const submit = (e) => {
    e.preventDefault()
    const r = built()
    const bad = r.parts.find((p) => !p.name || !(p[key] > 0))
    if (bad) return setError(mode === 'percent' ? 'Each account needs a name and a percentage.' : 'Each fixed amount needs an account and an amount.')
    const problem = leftoverRuleProblem(r)
    if (problem) return setError(problem)
    onSave(r)
  }
  return (
    <form onSubmit={submit} className="task-form" noValidate data-testid="pay-rule-form">
      <datalist id="pay-rule-names">
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div className="field">
        <span className="field-label" id="pay-rule-mode">
          How to share it
        </span>
        <div className="segmented pay-rule-modes" role="radiogroup" aria-labelledby="pay-rule-mode">
          {LEFTOVER_MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={`segment ${mode === m.id ? 'is-selected' : ''}`} onClick={() => (setMode(m.id), setError(''))}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      {mode !== 'one' && (
        <div className="pay-rule-parts">
          {parts.map((p, i) => (
            <div key={i} className="pay-rule-part">
              <input type="text" list="pay-rule-names" aria-label={`Account ${i + 1}`} placeholder="Account" value={p.name} maxLength={80} onChange={(e) => setPart(i, { name: e.target.value })} />
              <input
                type="text"
                inputMode="decimal"
                aria-label={mode === 'percent' ? `Percent ${i + 1}` : `Amount ${i + 1}`}
                placeholder={mode === 'percent' ? '%' : '$'}
                value={p.value}
                onChange={(e) => setPart(i, { value: e.target.value })}
              />
              {parts.length > 1 && (
                <button type="button" className="text-button" aria-label={`Remove account ${i + 1}`} onClick={() => setParts(parts.filter((_, j) => j !== i))}>
                  ✕
                </button>
              )}
            </div>
          ))}
          {parts.length < 8 && (
            <button type="button" className="text-button" onClick={() => setParts([...parts, { name: '', value: '' }])}>
              + Another account
            </button>
          )}
          {mode === 'percent' && (
            <p className={`pay-rule-total ${pctTotal === 100 ? 'is-done' : ''}`} data-testid="pay-rule-total">
              Adds up to {pctTotal}%{pctTotal === 100 ? ' ✓' : ' (needs 100%)'}
            </p>
          )}
        </div>
      )}
      {mode !== 'percent' && (
        <label className="field">
          <span className="field-label">{mode === 'one' ? 'Account' : 'The rest goes to'}</span>
          <input type="text" list="pay-rule-names" value={to} maxLength={80} placeholder="Savings" onChange={(e) => (setTo(e.target.value), setError(''))} />
        </label>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        {onCancel && (
          <button type="button" className="button button-ghost" onClick={onCancel}>
            Back
          </button>
        )}
        <button type="submit" className="button button-primary">
          Save rule
        </button>
      </div>
    </form>
  )
}

function LeftoverPanel({ check, rule, names, onSaveRule, onAdd, onClose }) {
  const [editing, setEditing] = useState(!rule)
  const lines = rule ? leftoverLines(rule, check.unassigned) : []
  return (
    <Modal title={`Leftover from ${check.name}`} onClose={onClose} width={480}>
      <div className="pay-leftover-panel" data-testid="pay-leftover-panel">
        <p className="pay-leftover-left">
          <b>{money(check.unassigned)}</b> doesn’t have a job yet.
        </p>
        {editing ? (
          <>
            <p className="pay-leftover-help">{rule ? 'Change your leftover rule. It’s used for every paycheck.' : 'Set a rule once for where leftover money goes. Nothing moves until you say so.'}</p>
            <RuleEditor
              rule={rule}
              names={names}
              onSave={(r) => (onSaveRule(r), setEditing(false))}
              onCancel={rule ? () => setEditing(false) : onClose}
            />
          </>
        ) : (
          <>
            <p className="pay-leftover-rule" data-testid="pay-leftover-rule">
              Your rule: {ruleText(rule)} ·{' '}
              <button type="button" className="text-button" onClick={() => setEditing(true)}>
                Change rule
              </button>
            </p>
            <ul className="pay-lines" aria-label="Suggested lines">
              {lines.map((l) => (
                <li key={l.name} className="pay-line is-static" data-testid="pay-leftover-line">
                  <span className={`pay-dot kind-${l.kind}`} aria-hidden="true" />
                  <span className="pay-line-name">{l.name}</span>
                  <span className="pay-line-amount">{money(l.amount)}</span>
                </li>
              ))}
            </ul>
            <p className="pay-leftover-help">These are added as lines on this paycheck. You can change or delete them afterwards.</p>
            <div className="modal-actions">
              <button type="button" className="button button-ghost" onClick={onClose}>
                Not now
              </button>
              <button type="button" className="button button-primary" onClick={() => onAdd(lines)} disabled={!lines.length}>
                Add {lines.length === 1 ? 'this line' : `these ${lines.length} lines`}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function LineForm({ check, line, onSave, onDelete, onClose }) {
  const [name, setName] = useState(line?.name ?? '')
  const [amount, setAmount] = useState(line ? String(line.amount) : '')
  const [kind, setKind] = useState(line?.kind ?? 'bills')
  const [note, setNote] = useState(line?.note ?? '')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError('Please say where this money goes.')
    const a = parseAmount(amount)
    if (a === null || Number.isNaN(a)) return setError('Please enter an amount, like 512.40.')
    onSave({ name: name.trim(), amount: a, kind, note: note.trim() })
  }
  return (
    <Modal title={line ? 'Edit line' : `Add a line to ${check.name}`} onClose={onClose} width={440} labelledBy="pay-line-title">
      <form onSubmit={submit} className="task-form" noValidate data-testid="pay-line-form">
        <label className="field">
          <span className="field-label">Goes to</span>
          <input type="text" value={name} onChange={(e) => (setName(e.target.value), setError(''))} maxLength={80} placeholder="Card bill, Travel Fund, Rent…" autoFocus={wideScreen()} />
        </label>
        <label className="field">
          <span className="field-label">Amount</span>
          <input type="text" inputMode="decimal" value={amount} onChange={(e) => (setAmount(e.target.value), setError(''))} />
        </label>
        <div className="field">
          <span className="field-label" id="pay-kind-label">
            Kind
          </span>
          <div className="segmented" role="radiogroup" aria-labelledby="pay-kind-label">
            {LINE_KINDS.map((k) => (
              <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} className={`segment ${kind === k.id ? 'is-selected' : ''}`} onClick={() => setKind(k.id)}>
                {k.label}
              </button>
            ))}
          </div>
        </div>
        <label className="field">
          <span className="field-label">Note (optional)</span>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {line && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {line ? 'Save' : 'Add line'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

