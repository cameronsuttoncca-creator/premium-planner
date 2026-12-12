// Step 93: the phone layouts of the Money pages (designs FD1, BU1, BL1, FC2 and OF1; the Monthly
// Report's MR1 lives in Report.jsx). Each one is a short summary first, then two-line rows that open
// the details. The computer pages don't use anything in this file.

import { useState } from 'react'
import { formatMoney, parseAmount } from '../lib/money'
import { addDays, fromDateKey } from '../lib/dates'
import { finSnapshot, billsDue, agendaDays } from '../lib/moneyPhone'
import { cashOnHand, goalCounts } from '../lib/financeOverview'
import { Modal } from './Modal'

const money = (n, opts) => (n == null ? '—' : formatMoney(n, opts).replace('-', '−'))
const whole = (n) => money(n, { whole: true })
const signed = (n) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n), { whole: true })}`
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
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

// ---------- FD1: the Financial Dashboard ----------

export function PhoneFinDash({ budget, bills, paychecks, today, onNavigate }) {
  const s = finSnapshot({ budget, bills, paychecks }, today)
  const name = monthLabel(s.month, { month: 'long' })
  return (
    <>
      <section className="phone-summary" data-testid="findash-phone-summary" aria-label={`${name} so far`}>
        <span className="phone-eyebrow">{name} · kept so far</span>
        {s.hasData ? (
          <>
            <p className="phone-big">
              {signed(s.kept)} <span className="phone-big-unit">this month</span>
            </p>
            <dl className="phone-facts">
              <div>
                <dt>Came in</dt>
                <dd>{whole(s.cameIn)}</dd>
              </div>
              <div>
                <dt>Went out</dt>
                <dd>{whole(s.wentOut)}</dd>
              </div>
              {s.vsLast != null && (
                <div>
                  <dt>vs last month</dt>
                  <dd className={s.vsLast < 0 ? 'is-down' : 'is-up'}>{signed(s.vsLast)}</dd>
                </div>
              )}
            </dl>
          </>
        ) : (
          <p className="phone-summary-line">No transactions for {name} yet. Connect your spreadsheet on the Budget page.</p>
        )}
      </section>
      <Rows label="Money at a glance" testId="findash-phone-rows">
        <PhoneRow
          title="Bills"
          sub={s.bills.count ? `${money(s.bills.total)} due in the next 14 days` : 'Nothing due in the next 14 days'}
          num={s.bills.count ? plural(s.bills.count, 'bill') : null}
          numSub={s.bills.overdue ? `${s.bills.overdue} overdue` : null}
          numTone={s.bills.overdue ? 'danger' : null}
          onClick={() => onNavigate('bills')}
          testId="findash-bills"
        />
        <PhoneRow
          title="Budget"
          sub={s.budget ? 'Everyday spending' : 'No plan for this month yet'}
          num={s.budget ? `${whole(Math.abs(s.budget.everydayLeft))} ${s.budget.everydayLeft < 0 ? 'over' : 'left'}` : null}
          numTone={s.budget?.everydayLeft < 0 ? 'danger' : null}
          onClick={() => onNavigate('budget')}
          testId="findash-budget"
        />
        <PhoneRow
          title="Net worth"
          sub={s.netWorth ? `Own ${whole(s.netWorth.own)} · owe ${whole(s.netWorth.owe)}` : 'Accounts, savings, debt'}
          num={s.netWorth ? whole(s.netWorth.value) : null}
          numSub={s.netWorth?.change ? `${s.netWorth.change < 0 ? '▼' : '▲'} ${whole(Math.abs(s.netWorth.change))}` : null}
          numTone={s.netWorth?.change < 0 ? 'danger' : s.netWorth?.change > 0 ? 'success' : null}
          onClick={() => onNavigate('finance')}
          testId="findash-networth"
        />
        <PhoneRow
          title="Next payday"
          sub={s.payday ? `${shortDay(s.payday.date)} · ${s.payday.days === 0 ? 'today' : `in ${plural(s.payday.days, 'day')}`}` : 'No paycheck coming up'}
          num={s.payday ? whole(s.payday.amount) : null}
          onClick={() => onNavigate('paychecks')}
          testId="findash-payday"
        />
      </Rows>
      {s.insights.length > 0 && (
        <section className="phone-card is-static" aria-label="Worth knowing" data-testid="findash-insights">
          <span className="phone-eyebrow">Worth knowing</span>
          {s.insights.map((line) => (
            <p key={line} className="phone-card-line">
              {line}
            </p>
          ))}
          <button type="button" className="phone-text-link" onClick={() => onNavigate('report')}>
            Monthly Report ›
          </button>
        </section>
      )}
    </>
  )
}

// ---------- BU1: the Budget month ----------

/** Everyday categories with a small bar each; tap one to change its plan or see its spending. */
export function PhoneBudgetMonth({ m, head, today, month, onSetPlanned, onShowCategory }) {
  const [open, setOpen] = useState(null) // { row } for a category's plan, or { fixed: true } for bills & fixed costs
  const [showAll, setShowAll] = useState(false)
  const variable = m.groups.find((g) => g.id === 'variable')?.rows ?? []
  const fixed = m.groups.find((g) => g.id === 'fixed')?.rows ?? []
  const everyday = [...variable, ...m.unbudgeted.map((r) => ({ ...r, unplanned: true }))]
  const active = everyday.filter((r) => r.planned > 0 || r.spent > 0)
  const quiet = everyday.filter((r) => !(r.planned > 0 || r.spent > 0))
  const shown = showAll ? everyday : active
  const now = month === today.slice(0, 7)
  const pct = head.everydayPlanned > 0 ? Math.min(100, Math.round((head.everydaySpent / head.everydayPlanned) * 100)) : 0
  const billsPlanned = fixed.reduce((c, r) => c + (r.planned ?? 0), 0)
  const billsPaid = Math.max(0, billsPlanned - head.billsLeft)

  return (
    <>
      <section className={`phone-summary ${head.everydayLeft < 0 ? 'is-over' : ''}`} data-testid="budget-phone-summary" aria-label="Everyday spending">
        <span className="phone-eyebrow">
          {monthLabel(month, { month: 'long' })}
          {now ? ` · ${plural(head.daysLeft, 'day')} left` : ''}
        </span>
        <p className="phone-big">
          {whole(Math.abs(head.everydayLeft))} <span className="phone-big-unit">{head.everydayLeft < 0 ? 'over plan, everyday' : 'left to spend, everyday'}</span>
        </p>
        <div className="phone-meter" role="img" aria-label={`${pct}% of everyday spending used`}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="phone-summary-line">
          {whole(head.everydaySpent)} of {whole(head.everydayPlanned)} everyday
          {billsPlanned > 0 ? ` · bills ${whole(billsPaid)} of ${whole(billsPlanned)} paid` : ''}
          {now && head.perDay ? ` · about ${whole(head.perDay)} a day` : ''}
        </p>
      </section>

      <GroupTitle>Everyday · tap to change the plan</GroupTitle>
      {shown.length === 0 ? (
        <p className="phone-note">Nothing planned or spent yet this month.</p>
      ) : (
        <ul className="phone-list" aria-label="Everyday categories" data-testid="budget-phone-list">
          {shown.map((r) => {
            const over = r.planned > 0 && r.spent > r.planned
            const width = r.planned > 0 ? Math.min(100, (r.spent / r.planned) * 100) : 0
            return (
              <li key={r.id ?? r.name}>
                <button type="button" className="phone-row" onClick={() => setOpen({ row: r })} data-testid="budget-phone-row">
                  <span className="phone-row-text">
                    <span className="phone-row-title">{r.name}</span>
                    {r.planned > 0 ? (
                      <span className={`phone-minibar ${over ? 'is-over' : ''}`} aria-hidden="true">
                        <i style={{ width: `${width}%` }} />
                      </span>
                    ) : (
                      <span className="phone-row-sub is-warn">{r.unplanned ? 'Not in your plan' : 'Nothing planned'}</span>
                    )}
                  </span>
                  <span className="phone-row-end">
                    <span className={`phone-row-num ${over ? 'is-danger' : ''}`}>
                      {r.planned > 0 ? (over ? `${whole(r.spent - r.planned)} over` : `${whole(r.planned - r.spent)} left`) : whole(r.spent)}
                    </span>
                    <span className="phone-row-numsub">
                      {whole(r.spent)} of {whole(r.planned ?? 0)}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {!showAll && quiet.length > 0 && (
        <button type="button" className="phone-more" onClick={() => setShowAll(true)}>
          + {quiet.length} more with nothing planned or spent
        </button>
      )}
      <Rows label="Bills and fixed costs">
        <PhoneRow
          title="Bills & fixed costs"
          sub={`${whole(billsPaid)} of ${whole(billsPlanned)} · ${plural(fixed.length, 'category')}`}
          num={`${whole(head.billsLeft)} to come`}
          onClick={() => setOpen({ fixed: true })}
          testId="budget-phone-fixed"
        />
      </Rows>
      <p className="phone-note">Editing categories and the full plan table stay on the computer.</p>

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

// ---------- FC2: Financial Calendar, next 14 days ----------

const KIND_CLS = { pay: 'is-pay', bill: 'is-bill', date: 'is-date', event: 'is-google' }

export function PhoneAgenda({ bills, paychecks, datesMap, eventsMap, today }) {
  const [more, setMore] = useState(false) // the second week shows on request, to keep the page short
  const a = agendaDays({ bills, paychecks, datesMap, eventsMap }, today)
  const weekEnd = addDays(today, 6)
  const shown = more ? a.days : a.days.filter((d) => d.date <= weekEnd)
  const hiddenCount = a.days.length - shown.length
  return (
    <>
      <section className="phone-card is-static phone-trio" data-testid="fincal-phone-totals" aria-label="Next 14 days in numbers">
        <div>
          <span>Going out</span>
          <b>{whole(a.out)}</b>
        </div>
        <div>
          <span>Coming in</span>
          <b className="is-up">{whole(a.incoming)}</b>
        </div>
        <div>
          <span>Events</span>
          <b>{a.events}</b>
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
                  day.items.map((it) => (
                    <li key={it.id}>
                      <i className={`fc-dot ${KIND_CLS[it.kind]}`} style={it.color ? { background: it.color } : undefined} aria-hidden="true" />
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

// ---------- OF1: Other Financials ----------

export function PhoneFinanceHome({ budget, accounts, onOpen }) {
  const { netWorth, debt, savings, goals, investments } = budget
  const cash = cashOnHand(accounts)
  const card = accounts?.list.find((a) => a.name === accounts.cardOfMonth)
  const counts = goals?.items.length ? goalCounts(goals) : null
  const last = netWorth?.history.at(-1)
  const goalSub = counts
    ? [counts.behind && `${counts.behind} behind`, counts.notFunded && `${counts.notFunded} not funded`, counts.reached && `${counts.reached} reached`].filter(Boolean).join(' · ') || `${plural(goals.items.length, 'goal')} on track`
    : null
  return (
    <>
      {netWorth && (
        <section className="phone-summary" data-testid="finance-phone-summary" aria-label="Net worth">
          <span className="phone-eyebrow">Net worth</span>
          <p className="phone-big">{money(netWorth.netWorth)}</p>
          {last?.change != null && <p className="phone-summary-line">{signed(last.change)} at the last month-end</p>}
          <dl className="phone-facts">
            <div>
              <dt>Own</dt>
              <dd>{whole(netWorth.assets)}</dd>
            </div>
            <div>
              <dt>Owe</dt>
              <dd>{whole(netWorth.liabilities)}</dd>
            </div>
          </dl>
        </section>
      )}
      <Rows label="Other Financials" testId="finance-phone-rows">
        {netWorth?.history.length > 1 && <PhoneRow title="Net worth over time" sub={`${plural(netWorth.history.length, 'month-end')} recorded`} onClick={() => onOpen('netWorth')} testId="finance-row-netWorth" />}
        {accounts && (
          <PhoneRow title="Accounts" sub={`Cash on hand · ${plural(cash.list.length, 'account')}`} num={whole(cash.total)} onClick={() => onOpen('accounts')} testId="finance-row-accounts" />
        )}
        {accounts?.cardOfMonth && (
          <PhoneRow
            title="Card of the month"
            sub={`${card?.name ?? accounts.cardOfMonth}${card?.limit != null ? ` · ${card.used ?? 0}% used` : ''}`}
            num={card?.rewards?.value != null ? money(card.rewards.value) : null}
            numSub={card?.rewards?.value != null ? 'rewards' : null}
            onClick={() => onOpen('accounts')}
            testId="finance-row-card"
          />
        )}
        {debt && (
          <PhoneRow
            title="Debt-free"
            sub={[`${whole(debt.summary.totalDebt)} left`, debt.summary.monthlyPayment != null && `${whole(debt.summary.monthlyPayment)} a month`].filter(Boolean).join(' · ')}
            num={debt.summary.debtFreeDate ?? '—'}
            onClick={() => onOpen('debt')}
            testId="finance-row-debt"
          />
        )}
        {savings && <PhoneRow title="Savings" sub={plural(savings.accounts.length, 'account')} num={whole(savings.total)} onClick={() => onOpen('savings')} testId="finance-row-savings" />}
        {counts && <PhoneRow title="Goals" sub={goalSub} num={goals.percent != null ? `${goals.percent}%` : null} onClick={() => onOpen('goals')} testId="finance-row-goals" />}
        {investments && (
          <PhoneRow title="Investments" sub={plural(investments.accounts.length, 'account')} num={whole(investments.total)} onClick={() => onOpen('investments')} testId="finance-row-investments" />
        )}
      </Rows>
    </>
  )
}
