// Step 93: the phone layouts of the Money pages (designs FD1, BU1, BL1, FC2 and OF1; the Monthly
// Report's MR1 lives in Report.jsx). Each one is a short summary first, then two-line rows that open
// the details. The computer pages don't use anything in this file.

import { useState } from 'react'
import { formatMoney, parseAmount } from '../lib/money'
import { addDays, fromDateKey } from '../lib/dates'
import { billsDue, agendaDays } from '../lib/moneyPhone'
import { byAttention } from '../lib/moneyViews'
import { comingUp, leftNote, overviewBand } from '../lib/wealthOverview'
import { Modal } from './Modal'

const money = (n, opts) => (n == null ? '—' : formatMoney(n, opts).replace('-', '−'))
const whole = (n) => money(n, { whole: true })
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`
const monthLabel = (month, options) => fromDateKey(`${month}-01`).toLocaleDateString('en-US', options)
const shortDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

/** One two-line row: a title and a line under it on the left, a number (and a small line) on the right. */
export function PhoneRow({ title, sub, num, numSub, numTone, subTone, onClick, testId, chevron = Boolean(onClick) }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} className={`phone-row ${onClick ? '' : 'is-static'}`} onClick={onClick} data-testid={testId}>
      <span className="phone-row-text">
        <span className="phone-row-title">{title}</span>
        {sub && <span className={`phone-row-sub ${subTone ? `is-${subTone}` : ''}`}>{sub}</span>}
      </span>
      {(num != null || numSub) && (
        <span className="phone-row-end">
          {num != null && <span className={`phone-row-num ${numTone ? `is-${numTone}` : ''}`}>{num}</span>}
          {numSub && <span className={`phone-row-numsub ${numTone ? `is-${numTone}` : ''}`}>{numSub}</span>}
        </span>
      )}
      {chevron && (
        <span className="phone-row-chevron" aria-hidden="true">
          ›
        </span>
      )}
    </Tag>
  )
}

export const Rows = ({ label, testId, children }) => (
  <ul className="phone-list" aria-label={label} data-testid={testId}>
    {[children].flat().filter(Boolean).map((c, i) => (
      <li key={i}>{c}</li>
    ))}
  </ul>
)

export const GroupTitle = ({ children }) => <h2 className="phone-group-title">{children}</h2>

/** A white card with a small gold heading and an optional link on the right (Step 206). */
export function PhoneCard({ title, note = null, link, linkLabel, onLink, testId, className = '', children }) {
  return (
    <section className={`phone-card2 ${className}`} aria-label={title.split(' · ')[0]} data-testid={testId}>
      <div className="phone-card2-head">
        <h2>{title}</h2>
        {note && <span className="phone-card2-note">{note}</span>}
        {link && (
          <button type="button" className="phone-card2-link" onClick={onLink} aria-label={linkLabel}>
            {link}
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

/** One task as a line in a card: tick it, or tap it to open it. */
export function TaskLine({ task, sub, tag, onToggle, onEdit }) {
  return (
    <li className="phone-task" data-testid="life-task">
      <button type="button" className="ld-check" onClick={() => onToggle(task.id)} aria-label={`Mark "${task.title}" as done`} />
      <button type="button" className="phone-task-body ld-title" onClick={() => onEdit(task)}>
        <span className="phone-row-title">{task.title}</span>
        {sub && <span className="phone-row-sub">{sub}</span>}
      </button>
      {tag && <span className="ld-pill is-late">{tag}</span>}
    </li>
  )
}

// ---------- The Wealth overview (Step 206, design A) ----------

/** Net worth over the last months, as a small gold line. */
function NetWorthLine({ points }) {
  if (points.length < 2) return null
  const min = Math.min(...points)
  const span = Math.max(...points) - min || 1
  const at = points.map((n, i) => `${((i / (points.length - 1)) * 300).toFixed(1)},${(54 - ((n - min) / span) * 48).toFixed(1)}`)
  return (
    <svg className="phone-spark" viewBox="0 0 300 58" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,58 ${at.join(' ')} 300,58`} />
      <polyline points={at.join(' ')} />
    </svg>
  )
}

export function PhoneOverview({ budget, bills, paychecks, today, onNavigate, onPayBill }) {
  const band = overviewBand(budget, today)
  const coming = comingUp({ bills, paychecks, today })
  const { left, month, change } = band
  return (
    <>
      <button type="button" className="phone-summary is-link" onClick={() => onNavigate('networth')} data-testid="overview-phone-networth">
        <span className="phone-eyebrow">Net worth</span>
        <span className="phone-big">{band.netWorth == null ? '—' : whole(band.netWorth)}</span>
        {band.netWorth == null && <span className="phone-summary-line">Add your accounts to see it</span>}
        {change?.change != null && change.change !== 0 && (
          <span className={`phone-summary-line phone-change ${change.change < 0 ? 'is-down' : 'is-up'}`}>
            <b>
              {change.change < 0 ? '▼' : '▲'} {whole(Math.abs(change.change))}
            </b>{' '}
            since the last month-end
          </span>
        )}
        <NetWorthLine points={band.spark} />
      </button>

      <Rows label="This month" testId="overview-phone-month">
        <PhoneRow
          title={left?.remaining < 0 ? 'Over plan' : 'Left to spend'}
          sub={left ? leftNote(left) : 'No plan for this month yet'}
          num={left ? whole(Math.abs(left.remaining)) : null}
          numTone={left?.remaining < 0 ? 'danger' : null}
          onClick={() => onNavigate('budget')}
          testId="overview-phone-left"
        />
        <PhoneRow
          title={`${month?.kept < 0 ? 'Overspent' : 'Kept'} in ${monthLabel(today.slice(0, 7), { month: 'long' })}`}
          sub={month ? `${whole(month.income)} in · ${whole(month.spent)} out` : 'No transactions yet'}
          num={month ? whole(Math.abs(month.kept)) : null}
          numTone={month ? (month.kept < 0 ? 'danger' : 'success') : null}
          onClick={() => onNavigate('report')}
          testId="overview-phone-kept"
        />
      </Rows>

      <PhoneCard title="Coming up" link="Bills" onLink={() => onNavigate('bills')} testId="overview-phone-coming">
        {coming.length === 0 ? (
          <p className="phone-empty">Nothing due in the next two weeks.</p>
        ) : (
          <ul className="phone-rows">
            {coming.map((c) => (
              <li key={c.id} className={c.late ? 'has-pay' : ''}>
                <PhoneRow
                  title={c.name}
                  sub={`${c.late ? 'Late · was due ' : ''}${shortDay(c.date)}`}
                  subTone={c.late ? 'danger' : null}
                  num={c.amount ? `${c.kind === 'payday' ? '+' : ''}${money(Math.abs(c.amount))}` : null}
                  numTone={c.kind === 'payday' ? 'success' : null}
                  chevron={false}
                  onClick={() => onNavigate(c.kind === 'payday' ? 'paychecks' : 'bills')}
                />
                {c.late && onPayBill && (
                  <button type="button" className="phone-pay" onClick={() => onPayBill(c.id)} aria-label={`Mark ${c.name} paid`}>
                    Pay
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </PhoneCard>
    </>
  )
}

// ---------- The Budget month (Step 206, design A) ----------

/** One everyday category: its name, what's left, a bar, and what was spent. Tap to change its plan. */
function BudgetRow({ e, onOpen }) {
  const none = e.status === 'unbudgeted'
  const over = !none && e.left < 0
  const width = e.planned > 0 ? Math.max(0, Math.min(100, (e.spent / e.planned) * 100)) : 100
  return (
    <li>
      <button type="button" className="phone-budget-row" onClick={() => onOpen({ row: { ...e, unplanned: !e.id } })} data-testid="budget-phone-row" data-status={e.status}>
        <span className="phone-budget-top">
          <span className="phone-row-title">{e.name}</span>
          <span className={`phone-row-num ${over ? 'is-danger' : ''}`}>{none ? whole(e.spent) : over ? `${whole(-e.left)} over` : `${whole(e.left)} left`}</span>
        </span>
        <span className={`phone-minibar is-wide is-${e.status} ${over ? 'is-over' : ''}`} aria-hidden="true">
          <i style={{ width: `${width}%` }} />
        </span>
        <span className="phone-row-sub">{none ? 'Not in your plan' : `${whole(e.spent)} of ${whole(e.planned)}`}</span>
      </button>
    </li>
  )
}

/** What's left this month, then the categories that need a look, then the rest. */
export function PhoneBudgetMonth({ m, head, envs, today, month, months, onMonth, onSetPlanned, onShowCategory }) {
  const [open, setOpen] = useState(null) // { row } for a category's plan, { fixed: true } for bills, { plan: true } for every category
  const variable = m.groups.find((g) => g.id === 'variable')?.rows ?? []
  const fixed = m.groups.find((g) => g.id === 'fixed')?.rows ?? []
  const { attention, rest } = byAttention(envs)
  const now = month === today.slice(0, 7)
  const planned = head.planned > 0
  const over = planned && head.left < 0
  const pct = planned ? Math.max(0, Math.min(100, Math.round((head.spent / head.planned) * 100))) : 0
  const billsPlanned = fixed.reduce((c, r) => c + (r.planned ?? 0), 0)
  const i = months.indexOf(month)
  const perDay = now && head.perDay && head.left >= 0 ? ` · ${whole(head.perDay)} a day` : ''
  const planRow = (r) => (
    <li key={r.id ?? r.name}>
      <PhoneRow title={r.name} sub={`${whole(r.spent)} spent`} num={r.planned > 0 ? whole(r.planned) : 'No plan'} onClick={() => setOpen({ row: r })} />
    </li>
  )

  return (
    <>
      <section className={`phone-summary ${over ? 'is-over' : ''}`} data-testid="budget-phone-summary" aria-label="This month's budget">
        <div className="phone-month">
          <button type="button" onClick={() => onMonth(months[i + 1])} disabled={i < 0 || i >= months.length - 1} aria-label="Previous month">
            ‹
          </button>
          <span className="phone-eyebrow" data-testid="budget-month">
            {monthLabel(month, month.slice(0, 4) === today.slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' })}
          </span>
          <button type="button" onClick={() => onMonth(months[i - 1])} disabled={i <= 0} aria-label="Next month">
            ›
          </button>
          {now && <span className="phone-month-note">{plural(head.daysLeft, 'day')} left</span>}
        </div>
        <p className="phone-big">
          {planned ? whole(Math.abs(head.left)) : whole(head.spent)} <span className="phone-big-unit">{!planned ? 'spent, no plan yet' : over ? 'over plan' : 'left'}</span>
        </p>
        {planned && (
          <>
            <p className="phone-summary-line">
              {whole(head.spent)} of {whole(head.planned)} spent{perDay}
            </p>
            <div className="phone-meter" role="img" aria-label={`${pct}% of the plan spent`}>
              <i style={{ width: `${pct}%` }} />
            </div>
          </>
        )}
      </section>

      {attention.length > 0 && (
        <PhoneCard title="Needs attention" testId="budget-phone-attention">
          <ul className="phone-rows">
            {attention.map((e) => (
              <BudgetRow key={e.id ?? e.name} e={e} onOpen={setOpen} />
            ))}
          </ul>
        </PhoneCard>
      )}
      <PhoneCard title="On track" link="Edit plan" onLink={() => setOpen({ plan: true })} testId="budget-phone-list">
        {rest.length === 0 ? (
          <p className="phone-empty">{attention.length ? 'Everything else is quiet this month.' : 'Nothing planned or spent yet this month.'}</p>
        ) : (
          <ul className="phone-rows">
            {rest.map((e) => (
              <BudgetRow key={e.id ?? e.name} e={e} onOpen={setOpen} />
            ))}
          </ul>
        )}
      </PhoneCard>
      <Rows label="Bills and fixed costs">
        <PhoneRow
          title="Bills & fixed costs"
          sub={`${whole(Math.max(0, billsPlanned - head.billsLeft))} of ${whole(billsPlanned)} · ${plural(fixed.length, 'category', 'categories')}`}
          num={`${whole(head.billsLeft)} to come`}
          onClick={() => setOpen({ fixed: true })}
          testId="budget-phone-fixed"
        />
      </Rows>

      {open?.fixed && (
        <Modal title="Bills & fixed costs" onClose={() => setOpen(null)}>
          <ul className="phone-list is-flat">
            {fixed.map((r) => (
              <li key={r.id ?? r.name}>
                <PhoneRow title={r.name} sub={`${whole(r.spent)} of ${whole(r.planned ?? 0)}`} num={whole(Math.max(0, (r.planned ?? 0) - r.spent))} numSub="to come" onClick={() => setOpen({ row: r })} />
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {open?.plan && (
        <Modal title={`Plan for ${monthLabel(month, { month: 'long' })}`} onClose={() => setOpen(null)}>
          <p className="modal-message">Tap a category to change its plan. Adding and renaming categories stays on the computer.</p>
          <ul className="phone-list is-flat" data-testid="budget-phone-plan">
            {variable.map(planRow)}
            {fixed.map(planRow)}
          </ul>
        </Modal>
      )}
      {open?.row && (
        <PlanSheet
          row={open.row}
          onClose={() => setOpen(null)}
          onSave={open.row.unplanned ? null : (value) => onSetPlanned(open.row.id, value)}
          onShowCategory={() => {
            setOpen(null)
            onShowCategory(open.row.name)
          }}
        />
      )}
    </>
  )
}

function PlanSheet({ row, onClose, onSave, onShowCategory }) {
  const [value, setValue] = useState(row.planned ? String(row.planned) : '')
  const save = (e) => {
    e.preventDefault()
    const n = value.trim() === '' ? null : parseAmount(value)
    if (value.trim() !== '' && (n == null || n < 0)) return
    onSave(n)
    onClose()
  }
  return (
    <Modal title={row.name} onClose={onClose}>
      <p className="modal-message" data-testid="plan-sheet-spent">
        {whole(row.spent)} spent{row.planned ? ` of ${whole(row.planned)} planned` : ''} this month.
      </p>
      {onSave ? (
        <form onSubmit={save} className="plan-sheet-form">
          <label className="field">
            <span className="field-label">Planned for {row.name}</span>
            <input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0" autoFocus />
          </label>
          <div className="modal-actions">
            <button type="button" className="button button-ghost" onClick={onShowCategory}>
              See spending
            </button>
            <button type="submit" className="button button-primary">
              Save plan
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="field-hint">This category isn&apos;t in your budget yet. Add it on the computer to plan for it.</p>
          <div className="modal-actions">
            <button type="button" className="button button-primary" onClick={onShowCategory}>
              See spending
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

// ---------- BL1: Bills, due ----------

export function PhoneBillsDue({ bills, today, actions, onEdit }) {
  const d = billsDue(bills, today)
  const month = fromDateKey(today).toLocaleDateString('en-US', { month: 'long' })
  const late = (date) => {
    const n = Math.round((fromDateKey(today) - fromDateKey(date)) / 86_400_000)
    return `${plural(n, 'day')} late`
  }
  const when = (i) => (i.date < today ? late(i.date) : i.date === today ? 'Today' : shortDay(i.date))
  const row = (i) => (
    <PhoneRow
      key={i.id}
      title={i.bill.name}
      sub={`${when(i)}${i.bill.autopay ? ' · autopay' : ''}`}
      subTone={i.date < today ? 'danger' : null}
      num={money(i.amount)}
      onClick={() => onEdit(i.bill)}
      testId="bills-phone-row"
    />
  )
  return (
    <>
      {d.next ? (
        <section className="phone-summary" data-testid="bills-phone-next" aria-label="Next up">
          <span className="phone-eyebrow">Next up{d.next.date < today ? ` · ${late(d.next.date)}` : ''}</span>
          <div className="phone-summary-top">
            <div>
              <button type="button" className="phone-big phone-big-link" onClick={() => onEdit(d.next.bill)}>
                {d.next.bill.name}
              </button>
              <p className="phone-summary-line">
                {money(d.next.amount)} · {d.next.date < today ? 'was due' : 'due'} {shortDay(d.next.date)}
                {d.next.bill.autopay ? ' · autopay' : ''}
              </p>
            </div>
            <button type="button" className="phone-gold-pill" onClick={() => actions.pay(d.next.bill.id)} aria-label={`Mark "${d.next.bill.name}" paid`}>
              Mark paid
            </button>
          </div>
        </section>
      ) : (
        <section className="phone-summary" data-testid="bills-phone-next">
          <span className="phone-eyebrow">Next up</span>
          <p className="phone-summary-line">{bills.length ? 'Nothing due this month.' : 'Add your bills to see what’s due next.'}</p>
        </section>
      )}
      <section className="phone-card is-static" data-testid="bills-phone-month" aria-label={`${month} progress`}>
        <p className="phone-split">
          <span>
            <b>{money(d.toPay)}</b> still to pay in {month}
          </span>
          <span className="muted">{money(d.paid)} paid</span>
        </p>
        <div className="phone-minibar is-wide is-good" role="img" aria-label={`${d.pct}% of ${month}'s bills paid`}>
          <i style={{ width: `${d.pct}%` }} />
        </div>
      </section>
      {d.overdue.length > 0 && (
        <>
          <GroupTitle>Overdue</GroupTitle>
          <Rows label="Overdue">{d.overdue.map(row)}</Rows>
        </>
      )}
      <GroupTitle>This week</GroupTitle>
      {d.week.length ? <Rows label="This week">{d.week.map(row)}</Rows> : <p className="phone-note">Nothing else due in the next 7 days.</p>}
      {d.later.length > 0 && (
        <>
          <GroupTitle>Later in {month}</GroupTitle>
          <Rows label={`Later in ${month}`}>{d.later.map(row)}</Rows>
        </>
      )}
      <p className="phone-note">The next 6 months chart and payment history stay on the computer.</p>
    </>
  )
}

// ---------- FC2: the Calendar's Money side, next 14 days ----------

const KIND_CLS = { pay: 'is-pay', bill: 'is-bill' }

export function PhoneAgenda({ bills, paychecks, today, plansOn, renderPlan }) {
  const [more, setMore] = useState(false) // the second week shows on request, to keep the page short
  const a = agendaDays({ bills, paychecks, plansOn }, today)
  const weekEnd = addDays(today, 6)
  const shown = more ? a.days : a.days.filter((d) => d.date <= weekEnd)
  const hiddenCount = a.days.length - shown.length
  return (
    <>
      <section className="phone-card is-static phone-trio" data-testid="fincal-phone-totals" aria-label="Next 14 days in numbers">
        <div>
          <span>Coming in</span>
          <b className="is-up">{whole(a.incoming)}</b>
        </div>
        <div>
          <span>Going out</span>
          <b>{whole(a.out)}</b>
        </div>
        <div>
          <span>{a.incoming >= a.out ? 'Left' : 'Short'}</span>
          <b>{whole(Math.abs(a.incoming - a.out))}</b>
        </div>
      </section>
      <ol className="phone-agenda" aria-label="Next 14 days" data-testid="fincal-agenda">
        {shown.map((day) => {
          const dt = fromDateKey(day.date)
          return (
            <li key={day.date} className={day.date === today ? 'is-today' : ''} data-testid="fincal-agenda-day" data-day={day.date}>
              <span className="phone-agenda-date" aria-hidden="true">
                <small>{day.date === today ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short' })}</small>
                <b>{dt.getDate()}</b>
              </span>
              <ul className="phone-agenda-items" aria-label={dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}>
                {day.items.length === 0 ? (
                  <li className="is-empty">Nothing due</li>
                ) : (
                  day.items.map((it) => it.plan ? <li key={it.id}>{renderPlan(it)}</li> : (
                    <li key={it.id}>
                      <i className={`fc-dot ${KIND_CLS[it.kind]}`} aria-hidden="true" />
                      <span className="phone-agenda-text">
                        {it.text}
                        {it.autopay ? ' · autopay' : ''}
                      </span>
                      {it.amount != null && <b className={it.kind === 'pay' ? 'is-up' : ''}>{it.kind === 'pay' ? `+${money(it.amount)}` : money(it.amount)}</b>}
                    </li>
                  ))
                )}
              </ul>
            </li>
          )
        })}
      </ol>
      {hiddenCount > 0 && (
        <button type="button" className="phone-more" onClick={() => setMore(true)} data-testid="fincal-agenda-more">
          Show the next 7 days ({hiddenCount} more {hiddenCount === 1 ? 'day' : 'days'} with something on)
        </button>
      )}
    </>
  )
}

