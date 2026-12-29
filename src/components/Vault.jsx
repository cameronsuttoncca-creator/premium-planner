// The Money Vault (Step 262, D290): every year of money in one place. A question box that shows how it read the
// question and the rows behind the answer, five views of the whole record, and how far the older years can be trusted.

import { useDeferredValue, useMemo, useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { downloadFile } from '../lib/download'
import { useJournalLook } from '../lib/journalLook'
import { NOT_SORTED, openVault, PAID_BACK, spendingBy, VAULT_CATEGORIES, vaultCsv, vaultFigures, yearChange } from '../lib/moneyVault'
import { askVault, dayName, money, monthName } from '../lib/vaultAsk'
import { Spread } from './JournalMoney'
import { Modal } from './Modal'
import { PageEyebrow } from './PageEyebrow'
import { MonthChart, NameBars } from './VaultCharts'

const whole = (n) => money(n, true)
const cents = (n) => Math.round(n * 100) / 100
const words = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)

/** "You kept $21,401 in 2025. In 2026, $4,224 more went out than came in." */
function headline(years) {
  const part = ({ year, net }, first) => (net >= 0 ? (first ? `You kept ${whole(net)} in ${year}.` : `In ${year}, you kept ${whole(net)}.`) : first ? `${whole(-net)} more went out than came in during ${year}.` : `In ${year}, ${whole(-net)} more went out than came in.`)
  return years.slice(-2).map((y, i) => part(y, i === 0)).join(' ')
}

/** Questions to start with, about things that are really in the records. */
function starters(v) {
  const year = v.latest
  const has = (c) => v.categories.includes(c)
  return [
    v.years.length > 1 && has('Travel') ? 'What did I spend on travel each year?' : null,
    `What do I spend the most on in ${year}?`,
    has('Gas') || has('Car loan') ? 'How much has my car cost?' : null,
    has('Haircuts') ? 'When did I last get a haircut?' : has('Eating out') ? 'Eating out per month' : null,
    'Purchases over $500',
  ].filter(Boolean)
}

function Row({ row, onCategory }) {
  const own = row.own && row.own.toLowerCase() !== row.category.toLowerCase() ? row.own : ''
  return (
    <li data-testid="vault-row">
      <b>{row.name}</b>
      <b className={`mv-row-amount ${row.amount > 0 ? 'is-in' : ''}`}>
        {row.amount > 0 ? '+' : ''}
        {money(row.amount)}
      </b>
      <span>
        {dayName(row.date)}
        {row.account ? `, ${row.account}` : ''}. {row.notes ? `${row.notes.replace(/\.$/, '')}. ` : ''}
        {own ? `Filed under ${own}. ` : ''}
        {row.from ? `${row.from}.` : ''}
      </span>
      {row.type === 'in' ? (
        <span className="mv-row-kind">{row.category}</span>
      ) : (
        <button type="button" className="mv-row-kind" aria-label={`Category of ${row.name}: ${row.category}. Change it`} onClick={() => onCategory(row)}>
          {row.category}
        </button>
      )}
    </li>
  )
}

/** The rows behind an answer: a few, then fifty more at a time. */
function Rows({ rows, first, onCategory }) {
  const [shown, setShown] = useState(first)
  return (
    <section className="mv-rows" aria-label="The rows behind the answer">
      <h2>{rows.length === 1 ? 'The row behind this' : `The ${rows.length.toLocaleString('en-US')} rows behind this`}</h2>
      <ul>
        {rows.slice(0, shown).map((r) => (
          <Row key={r.id} row={r} onCategory={onCategory} />
        ))}
      </ul>
      {rows.length > shown && (
        <button type="button" className="button button-small mv-more" onClick={() => setShown((n) => n + 50)}>
          Show more ({(rows.length - shown).toLocaleString('en-US')} left)
        </button>
      )}
    </section>
  )
}

function Answer({ answer, onAsk }) {
  if (!answer.ok)
    return (
      <div className="mv-answer" aria-live="polite" data-testid="vault-answer">
        <p className="mv-big">{answer.missing.length ? 'No match' : 'Ask about your money'}</p>
        <p>
          {answer.missing.length ? `Nothing in your records matches ${answer.missing.map((w) => `“${w}”`).join(' or ')}. ` : ''}
          {answer.near.length ? 'Did you mean one of these?' : 'Try a store, a category, a card, a month or a year.'}
        </p>
        {answer.near.length > 0 && (
          <div className="mv-tries">
            {answer.near.map((n) => (
              <button key={n} type="button" onClick={() => onAsk(n)}>
                {n}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  const tone = answer.measure === 'spent' ? 'out' : 'in'
  const count = answer.kind === 'count'
  const format = count ? (v) => `${v} ${v === 1 ? 'time' : 'times'}` : (v) => money(v)
  return (
    <div className="mv-answer" aria-live="polite" data-testid="vault-answer">
      <p className="mv-read" data-testid="vault-read">
        {answer.read}
      </p>
      <p className="mv-big" data-testid="vault-big">
        {answer.big}
      </p>
      {answer.line && <p data-testid="vault-line">{answer.line}</p>}
      {answer.notes.map((n) => (
        <p key={n} className="mv-note">
          {n}
        </p>
      ))}
      {answer.bars.length > 1 &&
        (answer.bars.length > 6 && /^\d{4}-\d\d$/.test(answer.bars[0].key) ? (
          <MonthChart months={answer.bars.map((b) => b.key)} series={[{ name: '', tone, below: 'out', values: answer.bars.map((b) => b.value) }]} format={format} label={`${answer.read} By month: ${answer.bars.map((b) => `${b.label} ${format(b.value)}`).join('; ')}.`} height={200} />
        ) : (
          <NameBars bars={answer.bars} tone={tone} format={format} />
        ))}
    </div>
  )
}

/** The same numbers as a chart, in a table that opens under it. */
const Numbers = ({ head, rows }) => (
  <details className="mv-numbers">
    <summary>See the numbers</summary>
    <div className="table-scroll">
      <table className="report-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={i ? 'num' : ''}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {cells.map((c, i) => (
                <td key={i} className="num">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </details>
)

const Key = () => (
  <p className="mv-key">
    <span className="is-in">In</span>
    <span className="is-out">Out</span>
  </p>
)

/** The five views: { id, label, title, sub, body }. The ones about names are for the year picked. */
function useViews(v, year) {
  return useMemo(() => {
    const { months, years } = vaultFigures(v)
    const span = year || (v.years.length > 1 ? `${v.years[0]} to ${v.years.at(-1)}` : v.years[0])
    const list = months.map((m) => m.month)
    const latest = months.filter((m) => m.month.startsWith(v.latest))
    const short = latest.filter((m) => m.net < 0).length
    const peak = months.reduce((a, b) => (b.run > a.run ? b : a))
    const cats = spendingBy(v, 'category', year).filter((x) => x.value > 0)
    const rest = cats.slice(9)
    const names = spendingBy(v, 'name', year).filter((x) => x.value > 0)
    const times = (n) => `${n} ${n === 1 ? 'time' : 'times'}`
    const [before, after] = v.years.filter((y) => y <= v.latest).slice(-2)
    const change = after ? yearChange(v, before, after) : []
    const partial = (y) => (years.find((x) => x.year === y).months < 12 ? ` (${years.find((x) => x.year === y).months} ${years.find((x) => x.year === y).months === 1 ? 'month' : 'months'})` : '')
    return [
      {
        id: 'months', label: 'In and out', wide: true,
        title: short ? `More went out than came in during ${short} of ${latest.length} ${latest.length === 1 ? 'month' : 'months'} in ${v.latest}` : `More came in than went out every month of ${v.latest}`,
        sub: 'By the month it was paid.',
        body: (
          <>
            <Key />
            <MonthChart months={list} series={[{ name: 'In', tone: 'in', values: months.map((m) => m.in) }, { name: 'Out', tone: 'out', values: months.map((m) => m.out) }]} label={`Money in and out by month: ${months.map((m) => `${monthName(m.month, true)} in ${whole(m.in)}, out ${whole(m.out)}`).join('; ')}.`} />
            <Numbers head={['Month', 'In', 'Out', 'Kept']} rows={months.map((m) => [monthName(m.month, true), money(m.in), money(m.out), money(m.net)])} />
          </>
        ),
      },
      {
        id: 'kept', label: 'Kept so far', wide: true,
        title: `What you’d kept was highest in ${monthName(peak.month)}: ${whole(peak.run)}`,
        sub: `Money in minus money out, added up since ${monthName(v.first)}. It isn’t a bank balance.`,
        body: (
          <>
            <MonthChart line months={list} series={[{ name: 'Kept', tone: 'in', values: months.map((m) => m.run) }]} label={`Kept so far by month: ${months.map((m) => `${monthName(m.month, true)} ${whole(m.run)}`).join('; ')}.`} />
            <Numbers head={['Month', 'Kept so far']} rows={months.map((m) => [monthName(m.month, true), money(m.run)])} />
          </>
        ),
      },
      {
        id: 'categories', label: 'Where it went', byYear: true,
        title: 'Where the money went', sub: `By category, less refunds, ${span}.`,
        body: (
          <>
            <NameBars testId="vault-categories" bars={rest.length > 1 ? [...cats.slice(0, 9), { label: `${rest.length} smaller categories`, value: cents(rest.reduce((n, x) => n + x.value, 0)), rest: true }] : cats} />
            <Numbers head={['Category', 'Spent']} rows={cats.map((x) => [x.label, money(x.value)])} />
          </>
        ),
      },
      {
        id: 'names', label: 'Who you paid', byYear: true,
        title: 'Who you paid the most', sub: `Stores, lenders and people, ${span}.`,
        body: (
          <>
            <NameBars bars={names.slice(0, 9).map((x) => ({ ...x, extra: times(x.times) }))} />
            <Numbers head={['Name', 'Times', 'Spent']} rows={names.slice(0, 40).map((x) => [x.label, x.times, money(x.value)])} />
          </>
        ),
      },
      ...(change.length
        ? [
            {
              id: 'change', label: 'What changed', wide: true,
              title: `What changed most from ${before} to ${after}`,
              sub: `The average month in ${before}${partial(before)} against ${after}${partial(after)}.`,
              body: (
                <>
                  <NameBars below="in" format={(x) => `${x > 0 ? '+' : ''}${whole(x)}`} bars={change.slice(0, 8).sort((a, b) => b.value - a.value).map((x) => ({ ...x, extra: `${whole(x.before)} a month, then ${whole(x.after)}` }))} />
                  <Numbers head={['Average month', before, after]} rows={change.map((x) => [x.label, money(x.before), money(x.after)])} />
                </>
              ),
            },
          ]
        : []),
    ]
  }, [v, year])
}

const YearPick = ({ years, year, onYear }) => (
  <select className="mv-year" aria-label="Year" value={year} onChange={(e) => onYear(e.target.value)}>
    {[...years].reverse().map((y) => (
      <option key={y} value={y}>
        {y}
      </option>
    ))}
    {years.length > 1 && <option value="">All years</option>}
  </select>
)

function View({ view, years, year, onYear }) {
  return (
    <section className={`bl-card mv-view ${view.wide ? 'is-wide' : ''}`} aria-label={view.title} data-testid={`vault-view-${view.id}`}>
      <header>
        <h2>{view.title}</h2>
        {view.byYear && <YearPick years={years} year={year} onYear={onYear} />}
        <p>{view.sub}</p>
      </header>
      {view.body}
    </section>
  )
}

/** One view at a time, with buttons to change it: on a phone and in the Heirloom. */
function OneView({ views, ...rest }) {
  const [id, setId] = useState(views[0].id)
  const view = views.find((x) => x.id === id) ?? views[0]
  return (
    <div className="mv-one">
      <div className="mv-tries mv-pick" role="group" aria-label="Show">
        {views.map((x) => (
          <button key={x.id} type="button" aria-pressed={x === view} onClick={() => setId(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      <View view={view} {...rest} />
    </div>
  )
}

/** Where the older years came from, and how they compare with the workbooks' own totals. */
function About({ v, onImport, onSave }) {
  const { past } = v
  const checks = past?.checks ?? []
  const off = checks.filter((c) => !c.ok)
  return (
    <section className="bl-card mv-about" aria-label="About these records" data-testid="vault-about">
      <h2>{!past ? 'Add your older years' : checks.length ? `${checks.length - off.length} of ${checks.length} older months match your workbooks to the cent` : 'Your older years'}</h2>
      {past ? (
        <>
          <p>
            {past.rows.length.toLocaleString('en-US')} rows up to {dayName(past.through)} came from your import file. Everything after that is your planner’s own transactions, so it stays up to date.
          </p>
          <ul>
            {off.map((c) => (
              <li key={c.month}>
                <b>{monthName(c.month)}:</b> {c.note || `your workbook says ${money(c.outTab)} went out, its rows add up to ${money(c.outRows)}.`}
              </li>
            ))}
            {past.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
            <li>Moves between your own accounts and card payments don’t count as money in or out.</li>
          </ul>
        </>
      ) : (
        <p>{v.rows.length ? 'The Vault reads the transactions in your planner.' : 'There is no money in your planner yet. Once there are transactions, you can ask questions about them here.'} An import file can add the years before them. They stay apart from your budget and balances.</p>
      )}
      <div className="button-row">
        <button type="button" className="button button-small" onClick={onImport}>
          {past ? 'Replace the older years' : 'Import older years'}
        </button>
        {v.rows.length > 0 && (
          <button type="button" className="button button-small" onClick={onSave}>
            Save every row as a spreadsheet
          </button>
        )}
      </div>
    </section>
  )
}

function CategoryForm({ row, categories, alike, onSave, onClose }) {
  const [category, setCategory] = useState(row.category)
  const [every, setEvery] = useState(alike > 1)
  return (
    <Modal title="Change category" onClose={onClose} width={440}>
      <form
        className="mv-form"
        onSubmit={(e) => {
          e.preventDefault()
          onSave(row, category, every)
        }}
      >
        <p>
          {row.name}, {money(row.amount)} on {dayName(row.date)}
        </p>
        <label className="field">
          <span className="field-label">Category in the Vault</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {alike > 1 && row.category !== PAID_BACK && (
          <label className="mv-check">
            <input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} />
            <span>
              Use it for all {alike} rows from {row.name}, and new ones
            </span>
          </label>
        )}
        <p className="field-hint">Your budget and transactions keep their own category.</p>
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

export function VaultView({ vault, transactions, today, onImport, onSetCategory }) {
  const narrow = useNarrowScreen()
  const { shown: journal } = useJournalLook()
  const inBook = journal && !narrow
  const v = useMemo(() => openVault(vault, transactions, today), [vault, transactions, today])
  const tries = useMemo(() => starters(v), [v])
  const [typed, setTyped] = useState('')
  const [asked, setAsked] = useState(null)
  const [year, setYear] = useState(() => v.latest)
  const [changing, setChanging] = useState(null)
  const question = useDeferredValue(asked ?? tries[0])
  const answer = useMemo(() => askVault(question, v), [question, v])
  const views = useViews(v, year)
  const figures = useMemo(() => vaultFigures(v), [v])
  const ask = (q) => {
    setTyped(q)
    setAsked(q)
  }

  const empty = v.rows.length === 0
  const from = `${words(v.years)}: ${v.rows.length.toLocaleString('en-US')} rows`
  const header = narrow ? (
    <header className="view-header keeps-title">
      <div>
        <h1>Money Vault</h1>
        <p className="subtitle">{from}</p>
      </div>
    </header>
  ) : (
    <header className="page-head nw-head">
      <div>
        <PageEyebrow className="nw-eyebrow" section="Wealth" page="Money Vault" />
        {/* (The Heirloom's page is short, and its answer matters more than a long title.) */}
        <h1 data-testid="vault-headline">{empty || inBook ? 'Money Vault' : headline(figures.years.filter((y) => y.year <= v.latest))}</h1>
        <span className="nw-updated">{empty || !inBook ? from : headline(figures.years.filter((y) => y.year <= v.latest))}</span>
      </div>
    </header>
  )
  const about = <About v={v} onImport={onImport} onSave={() => downloadFile(`money-vault-${today}.csv`, `\ufeff${vaultCsv(v.rows)}`, 'text/csv')} />
  if (empty)
    return (
      <div className="view mv">
        {header}
        {about}
      </div>
    )

  const box = (
    <section className="bl-card mv-ask" aria-label="Ask about your money">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask(typed)
          if (narrow) document.activeElement?.blur()
        }}
      >
        <input type="text" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Ask about your money" aria-label="Ask about your money" autoComplete="off" enterKeyHint="search" maxLength={200} data-testid="vault-question" />
        <button type="submit" className="button button-primary">
          Ask
        </button>
      </form>
      <div className="mv-tries" role="group" aria-label="Questions to try">
        {(inBook ? [...new Set([...tries.slice(0, 2), tries.at(-1)])] : tries).map((q) => (
          <button key={q} type="button" aria-pressed={q === question} onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <Answer answer={answer} onAsk={ask} />
    </section>
  )
  const rows = answer.ok && answer.rows.length > 0 && <Rows key={question} rows={answer.rows} first={narrow ? 5 : 6} onCategory={setChanging} />
  const pick = { years: v.years, year, onYear: setYear }

  return (
    <div className={`view mv ${narrow ? '' : 'is-wide'}`}>
      {header}
      {inBook ? (
        <Spread
          className="jm-vault"
          left={
            <>
              {box}
              {rows}
            </>
          }
          right={
            <>
              <OneView views={views} {...pick} />
              {about}
            </>
          }
        />
      ) : (
        <>
          <div className="mv-top">
            {box}
            {rows && <div className="bl-card">{rows}</div>}
          </div>
          {narrow ? (
            <OneView views={views} {...pick} />
          ) : (
            <div className="mv-views">
              {views.map((view) => (
                <View key={view.id} view={view} {...pick} />
              ))}
            </div>
          )}
          {about}
        </>
      )}
      {changing && (
        <CategoryForm
          row={changing}
          alike={changing.category === PAID_BACK ? 1 : v.rows.filter((r) => r.name === changing.name && r.type !== 'in').length}
          categories={[...new Set([...VAULT_CATEGORIES.filter((c) => c !== NOT_SORTED), ...v.categories.filter((c) => c !== NOT_SORTED), NOT_SORTED])]}
          onClose={() => setChanging(null)}
          onSave={(row, category, every) => {
            onSetCategory(row, category, every)
            setChanging(null)
          }}
        />
      )}
    </div>
  )
}
