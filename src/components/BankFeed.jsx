// Wealth → Transactions → Bank feed (Step 276): what needs you, what came in, and your linked accounts. It is off:
// the online part that asks the bank isn't there yet. Until then a made-up bank can be tried here, twelve days long,
// on a made-up planner of its own that is gone when you leave the page.

import { useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { freeAccounts, feedOf, leaveOut, linkAccount, linkedAccounts, needsYou, countNeeds, newsByDay, sayFine } from '../lib/bankFeed/desk'
import { LAST_DAY, nextDay, practiceDay, readAgain, startPractice, STORY } from '../lib/bankFeed/practice'
import { fromDateKey } from '../lib/dates'
import { useJournalLook } from '../lib/journalLook'
import { formatMoney } from '../lib/money'
import { categoryChoices, deleteTransaction, editTransaction } from '../lib/transactions'
import { Spread } from './JournalMoney'
import { PageEyebrow } from './PageEyebrow'

const money = (n) => formatMoney(Math.abs(n))
const signed = (n) => `${n < 0 ? '−' : '+'}${money(n)}`
const short = (day) => fromDateKey(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const long = (day) => fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

/** What happened to one of them, in a few words. */
function told(n) {
  if (n.gone) return 'Deleted by you'
  const as = n.category ? `, ${n.category}` : ''
  if (n.kind === 'final') return n.from !== undefined ? `Final, was ${money(n.from)}${as}` : `Final${as}`
  if (n.kind === 'amount') return `The bank changed it from ${money(n.from)}${as}`
  if (n.kind === 'yours') return `Matched to the one you entered${as}`
  if (n.kind === 'bill') return 'Matched to the bill you marked paid'
  if (n.kind === 'move') return 'Moved between your accounts'
  if (n.kind === 'never') return n.kept ? 'The bank never charged it. Yours is kept' : 'Never charged, so it was taken out'
  return `${n.pending ? 'Pending' : 'New'}${as || (n.amount < 0 ? ', no category yet' : '')}`
}

function Needs({ budget, today, onChange, onSort, onRemove }) {
  const [removed, setRemoved] = useState(null)
  const n = needsYou(budget, today)
  const kinds = categoryChoices(budget, 'expense', today)
  const none = countNeeds(n) === n.link.length
  return (
    <section className="bl-card bf-needs" aria-labelledby="bf-needs">
      <h2 id="bf-needs">Needs you</h2>
      {none && !removed && <p className="bf-none">{n.link.length ? 'Link an account first.' : 'Nothing right now.'}</p>}
      <ul>
        {n.problems.map((p) => (
          <li key={p} className="is-warn" data-testid="feed-problem">
            <b>{p}</b>
            <span>The accounts at other banks still come in.</span>
          </li>
        ))}
        {n.quiet.map((a) => (
          <li key={a.id} className="is-warn">
            <b>
              {a.name}: nothing new since {short(a.on)}
            </b>
            <span>Check it on the bank’s own page.</span>
          </li>
        ))}
        {n.sort.map((t) => (
          <li key={t.id} data-testid="feed-sort">
            <b>{t.description}</b>
            <b className="bf-amount">{signed(t.amount)}</b>
            <span>
              {short(t.date)}, {t.account}
              {t.pending ? ', pending' : ''}
            </span>
            <select className="bf-act" value="" aria-label={`Category for ${t.description}`} onChange={(e) => onSort(t.id, e.target.value)}>
              <option value="" disabled>
                Choose a category
              </option>
              {kinds.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </li>
        ))}
        {n.doubt.map((t) => (
          <li key={t.id} data-testid="feed-doubt">
            <b>{t.description}</b>
            <b className="bf-amount">{signed(t.amount)}</b>
            <span>
              You entered it for {short(t.date)}, but it isn’t in {t.account} at the bank. It may be in twice, or paid another way.
            </span>
            <span className="bf-act bf-two">
              <button type="button" className="button button-ghost" onClick={() => onChange((b) => sayFine(b, t.id))} aria-label={`${t.description} is right`}>
                It’s right
              </button>
              <button
                type="button"
                className="button button-ghost"
                aria-label={`Remove ${t.description}`}
                onClick={() => {
                  // In your own planner it goes to the trash, which has its own Undo.
                  if (onRemove) return onRemove(t.id)
                  setRemoved(t)
                  onChange((b) => deleteTransaction(b, t.id))
                }}
              >
                Remove
              </button>
            </span>
          </li>
        ))}
      </ul>
      {removed && (
        <p className="bf-undo" role="status">
          {removed.description} was removed.{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              onChange((b) => (b.transactions.some((t) => t.id === removed.id) ? b : { ...b, transactions: [...b.transactions, removed] }))
              setRemoved(null)
            }}
          >
            Undo
          </button>
        </p>
      )}
    </section>
  )
}

function News({ budget, first }) {
  const [all, setAll] = useState(false)
  const days = newsByDay(budget)
  const total = days.reduce((n, d) => n + d.items.length, 0)
  let left = all ? Infinity : first
  const shown = days.flatMap((d) => {
    const items = d.items.slice(0, Math.max(0, left))
    left -= d.items.length
    return items.length ? [{ ...d, items }] : []
  })
  return (
    <section className="bl-card bf-news" aria-labelledby="bf-news">
      <h2 id="bf-news">What came in</h2>
      {!total && <p className="bf-none">Nothing yet.</p>}
      {shown.map((d) => (
        <div key={d.day}>
          <h3>{long(d.day)}</h3>
          <ul>
            {d.items.map((n) => (
              <li key={n.id} data-testid="feed-news" className={n.gone || n.kind === 'never' ? 'is-gone' : ''}>
                <b>{n.name}</b>
                <b className="bf-amount">{signed(n.amount)}</b>
                <span>{told(n)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {total > first && (
        <button type="button" className="text-button" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${total}`}
        </button>
      )}
    </section>
  )
}

/** The bank's accounts to link: one of yours for each, and the first day to take in. */
function LinkForm({ budget, waiting, today, onLink, onLeaveOut }) {
  const [picks, setPicks] = useState({})
  const [from, setFrom] = useState(today)
  const free = freeAccounts(budget)
  const pick = (a) => picks[a.id] ?? a.looksLike
  const chosen = waiting.map((a) => [a.id, pick(a)]).filter(([, name]) => name)
  const twice = new Set(chosen.map(([, name]) => name)).size < chosen.length
  return (
    <form
      className="bf-link"
      onSubmit={(e) => {
        e.preventDefault()
        if (chosen.length && !twice && from) onLink(chosen, from)
      }}
    >
      <h3>{waiting.length === 1 ? 'One account to link' : `${waiting.length} accounts to link`}</h3>
      {waiting.map((a) => (
        <div key={a.id} className="bf-pair" data-testid="feed-link">
          <label>
            <span>
              <b>{a.name}</b>
              {a.bank && <small>{a.bank}</small>}
            </span>
            <select value={pick(a)} onChange={(e) => setPicks({ ...picks, [a.id]: e.target.value })} aria-label={`Your account for ${a.name}`}>
              <option value="">Choose yours</option>
              {free.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <button type="button" className="text-button" onClick={() => onLeaveOut(a.id)} aria-label={`Leave out ${a.name}`}>
            Leave out
          </button>
        </div>
      ))}
      <label className="bf-from">
        <span>Take in what’s dated from</span>
        <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
      </label>
      {twice && (
        <p className="is-warn" role="alert">
          Two of them are linked to the same account. Give each its own.
        </p>
      )}
      <button type="submit" className="button button-primary" disabled={!chosen.length || twice || !from}>
        Link {chosen.length > 1 ? `${chosen.length} accounts` : 'account'}
      </button>
    </form>
  )
}

function Accounts({ budget, today, onChange, onLinked }) {
  const waiting = needsYou(budget, today).link
  const linked = linkedAccounts(budget, today)
  const feed = feedOf(budget)
  const out = feed.accounts.filter((a) => feed.out.includes(a.id))
  return (
    <section className="bl-card bf-accounts" aria-labelledby="bf-accounts">
      <h2 id="bf-accounts">Your accounts</h2>
      {waiting.length > 0 && (
        <LinkForm
          key={waiting.map((a) => a.id).join()}
          budget={budget}
          waiting={waiting}
          today={today}
          onLeaveOut={(id) => onChange((b) => leaveOut(b, id))}
          onLink={(pairs, from) => onLinked((b) => pairs.reduce((x, [id, name]) => linkAccount(x, id, name, from), b))}
        />
      )}
      {linked.length > 0 && (
        <ul>
          {linked.map((a) => (
            <li key={a.id} data-testid="feed-account">
              <b>{a.account}</b>
              <b className={`bf-amount ${a.off ? 'is-off' : 'is-ok'}`}>{a.off === null ? '' : a.off ? `${money(a.off)} apart` : 'Matches'}</b>
              <span>
                {a.name}
                {a.theirs !== null && (
                  <>
                    <br />
                    Bank {formatMoney(a.theirs)}
                    {a.on ? ` on ${short(a.on)}` : ''}
                    {a.off ? `, planner ${formatMoney(a.ours)}` : ''}
                  </>
                )}
              </span>
              <button type="button" className="text-button bf-act" onClick={() => onChange((b) => leaveOut(b, a.id))} aria-label={`Unlink ${a.account}`}>
                Unlink
              </button>
            </li>
          ))}
        </ul>
      )}
      {linked.length > 0 && <p className="bf-hint">Pending charges are left out of this. Something entered here that the bank doesn’t have sets them apart.</p>}
      {out.length > 0 && (
        <p className="bf-hint">
          Left out:{' '}
          {out.map((a) => (
            <button key={a.id} type="button" className="text-button" onClick={() => onChange((b) => ({ ...b, bankFeed: { ...b.bankFeed, out: b.bankFeed.out.filter((x) => x !== a.id) } }))} aria-label={`Link ${a.name} after all`}>
              {a.name}
            </button>
          ))}
        </p>
      )}
    </section>
  )
}

/** While it's off: what it would do, and what has to happen first. */
const offPage = (onTry) => [
  <section key="about" className="bl-card bf-about">
    <h2>What it will do</h2>
    <p>Once a day it brings in what your bank reports, sorts it the way you sorted that place last time, and matches it to what you typed or marked paid. It can read your accounts, and can’t move money.</p>
    <button type="button" className="button button-primary" onClick={onTry}>
      Try it with a made-up bank
    </button>
    <p className="bf-hint">The practice has its own made-up accounts. It can’t see or change your records.</p>
  </section>,
  <section key="steps" className="bl-card bf-steps">
    <h2>Before it can be switched on</h2>
    <ol>
      <li>
        <b>The online part.</b> It asks the bank once a day and keeps the key to your accounts out of this planner. It isn’t built yet.
      </li>
      <li>
        <b>A SimpleFIN subscription.</b> It joins your banks to the planner, for $15 a year plus tax (checked December 30, 2026).
      </li>
      <li>
        <b>One account, for two weeks.</b> You compare it with your own records before linking the rest.
      </li>
    </ol>
    <p className="bf-hint">Until then, type your spending or import a bank file on the Transactions page, as you do now.</p>
  </section>,
]

export function BankFeedView({ budget, today, onChange, onEdit, onRemove }) {
  const narrow = useNarrowScreen()
  const { shown: journal } = useJournalLook()
  const inBook = journal && !narrow
  const [practice, setPractice] = useState(null) // { n, budget }
  const on = feedOf(budget).on
  const b = practice ? practice.budget : budget
  const day = practice ? practiceDay(practice.n) : today
  const change = practice ? (fn) => setPractice((p) => ({ ...p, budget: fn(p.budget) })) : onChange
  // Linking in the practice reads that day's report again. For a real bank it comes with the next one.
  const linked = practice ? (fn) => setPractice((p) => ({ ...p, budget: readAgain(fn(p.budget), p.n) })) : onChange

  const waiting = practice || on ? countNeeds(needsYou(b, day)) : 0
  const at = feedOf(b).at
  const title = practice ? 'Bank feed, practice' : !on ? 'The bank feed is off' : waiting ? `${waiting} ${waiting === 1 ? 'thing needs' : 'things need'} you` : 'All caught up'
  const sub = practice ? 'Everything here is made up' : !on ? 'No bank is connected' : at ? `Last report ${short(at)}` : 'No report yet'
  const header = narrow ? (
    <header className="view-header keeps-title">
      <div>
        <h1 data-testid="feed-headline">{title}</h1>
        <p className="subtitle">{sub}</p>
      </div>
    </header>
  ) : (
    <header className="page-head nw-head">
      <div>
        <PageEyebrow className="nw-eyebrow" section="Wealth" page="Bank feed" />
        <h1 data-testid="feed-headline">{title}</h1>
        <span className="nw-updated">{sub}</span>
      </div>
    </header>
  )

  if (!practice && !on) {
    const off = offPage(() => setPractice(startPractice()))
    return (
      <div className={`view bf ${narrow ? '' : 'is-wide'}`}>
        {header}
        {inBook ? <Spread className="jm-feed" left={off[0]} right={off[1]} /> : <div className="bf-off">{off}</div>}
      </div>
    )
  }

  const story = practice && (
    <section className="bf-story" aria-live="polite" data-testid="feed-story">
      <p>
        Day {practice.n} of {LAST_DAY}, {long(day)}
      </p>
      <h2>{STORY[practice.n - 1][0]}</h2>
      <p>{STORY[practice.n - 1][1]}</p>
      <div>
        {practice.n < LAST_DAY ? (
          <button type="button" className="button bf-next" onClick={() => setPractice(nextDay)}>
            Next day
          </button>
        ) : (
          <button type="button" className="button bf-next" onClick={() => setPractice(startPractice())}>
            Start over
          </button>
        )}
        <button type="button" className="button bf-leave" onClick={() => setPractice(null)}>
          Leave practice
        </button>
      </div>
    </section>
  )
  const needs = <Needs key={practice ? 'practice' : 'real'} budget={b} today={day} onChange={change} onSort={(id, category) => (practice ? change((x) => editTransaction(x, id, { category })) : onEdit(id, { category }))} onRemove={practice ? null : onRemove} />
  const news = <News budget={b} first={inBook ? 5 : 8} />
  const accounts = <Accounts budget={b} today={day} onChange={change} onLinked={linked} />
  const linkFirst = narrow && Object.keys(feedOf(b).links).length === 0
  return (
    <div className={`view bf ${narrow ? '' : 'is-wide'}`}>
      {header}
      {inBook ? (
        <Spread
          className="jm-feed"
          left={
            <>
              {story}
              {needs}
            </>
          }
          right={
            <>
              {accounts}
              {news}
            </>
          }
        />
      ) : (
        <>
          {story}
          <div className="bf-desk">
            {linkFirst && accounts}
            <div>
              {needs}
              {news}
            </div>
            {!linkFirst && accounts}
          </div>
        </>
      )}
    </div>
  )
}
