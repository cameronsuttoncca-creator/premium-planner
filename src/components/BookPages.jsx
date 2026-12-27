// Step 242: the book's own pages: the front endpaper, Contents (which is Home), and the opening of each chapter.
// The figures on them come from lib/bookFacts.js, and everything on them opens the page it is about.

import { useState } from 'react'
import { CHAPTERS, bookIndex, bookPages } from '../lib/book'
import { bookFacts, supperTonight } from '../lib/bookFacts'
import { readLock } from '../lib/appLock'
import { daysBetween, formatLongDate, fromDateKey, greetingFor, todayKey } from '../lib/dates'
import { nextSevenDays, wealthRoom } from '../lib/homeRooms'
import { datesPanel, heroFacts, travelPanel } from '../lib/lifeDash'
import { formatMoney } from '../lib/money'
import { formatTime } from '../lib/time'
import { overviewBand } from '../lib/wealthOverview'
import { torn } from '../lib/paperShapes'
import { Clip, Rosette, Scrap, Tape } from './BookParts'
import { ArrowIcon, PlusIcon } from './Icons'

const PRINT = ['M50 12C28 12 14 30 14 52c0 14 4 26 8 36', 'M50 22c-16 0-26 13-26 30 0 16 5 28 10 40', 'M50 32c-10 0-16 9-16 21 0 18 6 31 12 45', 'M50 42c-4 0-7 5-7 11 0 20 7 33 14 45', 'M50 12c22 0 36 18 36 40 0 12-2 22-5 31', 'M50 22c16 0 26 13 26 30 0 14-2 26-5 36', 'M50 32c10 0 16 9 16 21 0 16 0 27-2 41', 'M50 42c4 0 7 5 7 11 0 12 0 22 1 32']

/** The front endpaper: whose book it is, and the seal that keeps it closed. */
export function BookPlate({ name, today, onGo }) {
  const [lock] = useState(readLock)
  const left = daysBetween(today, `${today.slice(0, 4)}-12-31`)
  return (
    <div className="hb-spread hb-plate">
      <div className="hb-page is-marble">
        <div className="hb-bookplate">
          <Tape tone="is-green" />
          <div className="hb-bookplate-in">
            <Rosette size={210} />
            <p>This book belongs to</p>
            <h1>{name || 'You'}</h1>
            {!name && (
              <button type="button" className="text-button" onClick={() => onGo('settings:you')}>
                Write your name in Settings
              </button>
            )}
            <p className="hb-volume">Volume {today.slice(0, 4)}</p>
            <small>{left === 0 ? 'the last day' : `${left} ${left === 1 ? 'day' : 'days'} left in it`}</small>
          </div>
        </div>
      </div>
      <div className="hb-page is-plain">
        <h2 className="hb-kept">{lock ? 'Kept closed' : 'Open to you'}</h2>
        <div className={`hb-seal ${lock ? '' : 'is-off'}`}>
          <svg viewBox="0 0 100 106" fill="none" stroke="#f3c2ae" strokeWidth="2.6" strokeLinecap="round" role="img" aria-label={lock ? 'The seal is on' : 'The seal is off'}>
            {PRINT.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
        </div>
        <p className="hb-seal-says">{lock ? `This book opens with your ${lock.credentialId ? 'fingerprint or your PIN' : 'PIN'}, and closes itself when you’ve been away.` : 'Anyone at this computer can open it. The seal keeps it closed until it sees your fingerprint or your PIN.'}</p>
        <button type="button" className="button button-primary" onClick={() => onGo('home')}>
          Open to Contents
        </button>
        <button type="button" className="text-button" onClick={() => onGo('settings:you')}>
          {lock ? 'The seal is in Settings, 990' : 'Set the seal in Settings, 990'}
        </button>
      </div>
    </div>
  )
}

const shortDay = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const whole = (n) => formatMoney(n, { whole: true })

function dayWords(items) {
  if (!items.length) return 'Free'
  const [first] = items
  const words = first.amount == null ? first.title : `${first.title}, ${whole(first.amount)}`
  return items.length > 1 ? `${words}, and ${items.length - 1} more` : words
}

/** Contents, which is also Home: the morning's papers on the left and the nine chapters on the right. */
export function BookContents({ data, now, alerts, airforce, balancesDue, reviewReady, onGo, onOpenDay, onAdd, onToggle, onEdit }) {
  const today = todayKey(now)
  const { name } = data.settings
  const facts = bookFacts(data, today)
  const t = heroFacts({ tasks: data.tasks, habits: data.habits, routines: data.routines, travel: data.travel }, today).tasks
  const week = nextSevenDays({ tasks: data.tasks, bills: data.bills, dates: data.dates, paychecks: data.paychecks, travel: data.travel }, today)
  const trip = travelPanel(data.travel, today)
  const { left } = overviewBand(data.budget, today)
  const money = wealthRoom({ budget: data.budget, bills: data.bills, paychecks: data.paychecks }, today, { billCount: 1 })
  const line = (label, value, page, testId) => (
    <button type="button" className={`hb-receipt-line ${page === 'networth' ? 'is-total' : ''}`} onClick={() => onGo(page)} data-testid={testId}>
      <span>{label}</span>
      <b>{value}</b>
    </button>
  )
  const supper = supperTonight(data.recipes, today)
  const first = t.next[0]?.task
  const kept = datesPanel(data.dates, data.tasks, today).next
  const slips = [
    alerts.length > 0 && { id: 'alerts', go: 'transactions', text: `Worth a look: ${alerts[0].title}${alerts.length > 1 ? `, and ${alerts.length - 1} more` : ''}` },
    balancesDue && { id: 'balances', go: 'networth', text: `Check in your balances${balancesDue.age == null ? '' : `, ${balancesDue.age} days old`}` },
    reviewReady && { id: 'review', go: 'review', text: `Your ${reviewReady.year} in review is ready` },
    kept && { id: 'date', go: 'dates', text: `${kept.item.title}, ${kept.days < 0 ? 'still open' : kept.days === 0 ? 'today' : kept.days === 1 ? 'tomorrow' : `in ${kept.days} days`}` },
  ].filter(Boolean)
  return (
    <div className="hb-spread hb-contents" data-testid="book-contents">
      <div className="hb-page is-marble">
        <Scrap seed={5} className="hb-morning" aria-label="Today at a glance">
          <h1>
            {greetingFor(now)}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="hb-pen">{t.total === 0 ? 'Nothing due today.' : t.left === 0 ? 'Every task for today is done.' : `${t.left} left today. First, ${first.title}.`}</p>
          <p className="hb-morning-date">{formatLongDate(now)}</p>
        </Scrap>

        <div className="hb-papers" data-papers data-notes-first>
          <section className="hb-week" aria-labelledby="hb-week-title">
            <Tape />
            <h2 id="hb-week-title">The next seven days</h2>
            <ol>
              {week.map((d) => {
                const date = fromDateKey(d.key)
                return (
                  <li key={d.key}>
                    <button type="button" onClick={() => onOpenDay(d.key)} data-testid="home-day">
                      <b className={d.key === today ? 'is-today' : ''}>{date.getDate()}</b>
                      <span>{date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                      <em>{dayWords(d.items)}</em>
                    </button>
                  </li>
                )
              })}
            </ol>
          </section>

          <div className="hb-pinned">
            {trip?.trip && (
              <button type="button" className="hb-tag" onClick={() => onGo('travel')}>
                <i aria-hidden="true" />
                {trip.days > 0 ? <b>{trip.days}</b> : null}
                <span>{trip.days > 0 ? `${trip.days === 1 ? 'day' : 'days'} to ${trip.trip.name}` : `${trip.trip.name}: ${trip.status.label.toLowerCase()}`}</span>
              </button>
            )}
            {(left || money.bills[0] || money.payday || money.netWorth != null) && (
              <section className="hb-receipt" aria-label="Money">
                <Clip />
                <h2>{now.toLocaleDateString(undefined, { month: 'long' })}</h2>
                {left && line('Left to spend', formatMoney(left.remaining), 'budget', 'home-left')}
                {money.bills[0] && line(`${money.bills[0].overdue ? 'Late: ' : ''}${money.bills[0].name}, ${shortDay(money.bills[0].date)}`, money.bills[0].amount == null ? '' : formatMoney(money.bills[0].amount), 'bills', 'home-bill')}
                {money.payday && line(`Payday, ${shortDay(money.payday.date)}`, `+${formatMoney(money.payday.amount)}`, 'paychecks', 'home-payday')}
                {money.netWorth != null && line('Net worth', whole(money.netWorth), 'networth', 'home-net-worth')}
              </section>
            )}
          </div>

          <section className="hb-first" aria-label="To do today">
            <header>
              <h2>To do today</h2>
              <button type="button" className="hb-add" onClick={() => onAdd(today)}>
                <PlusIcon size={12} /> Add task
              </button>
            </header>
            {t.next.length === 0 && <p>{t.total ? 'All done. Nice work.' : 'Nothing due today.'}</p>}
            <ul>
              {t.next.map(({ task, late }) => (
                <li key={task.id} data-testid="life-task">
                  <button type="button" className="hb-check" onClick={() => onToggle(task.id)} aria-label={`Mark "${task.title}" as done`} />
                  <button type="button" className="hb-first-title" onClick={() => onEdit(task)}>
                    {task.title}
                  </button>
                  {late ? <small className="is-late">late</small> : task.time ? <small>{formatTime(task.time)}</small> : null}
                </li>
              ))}
            </ul>
            {t.left > t.next.length && (
              <button type="button" className="text-button" onClick={() => onGo('today')}>
                {t.left - t.next.length} more on page 101
              </button>
            )}
          </section>

          <div className="hb-notes">
            {supper && (
              <button type="button" className="hb-card" onClick={() => onGo('recipes')}>
                <strong>Tonight</strong>
                <span>{supper}</span>
              </button>
            )}
            {slips.slice(0, 3).map((n) => (
              <button key={n.id} type="button" className={`hb-sticky is-${n.id}`} onClick={() => onGo(n.go)} data-testid={n.id === 'alerts' ? 'home-charge-alerts' : undefined}>
                {n.text}
              </button>
            ))}
          </div>
          {airforce && <div className="hb-orders" data-note="Air Force today">{airforce({})}</div>}
        </div>
      </div>

      <nav className="hb-page is-plain" aria-labelledby="hb-toc-title">
        <h2 id="hb-toc-title" className="hb-toc-title">
          Contents
        </h2>
        <ol className="hb-toc">
          {CHAPTERS.map((c, i) => (
            <li key={c.id}>
              <button type="button" className={`hb-strip is-${c.id}`} onClick={() => onGo(`chapter:${c.id}`)} aria-label={`${c.title}, page ${c.n}${facts.chapters[c.id] ? `: ${facts.chapters[c.id]}` : ''}`}>
                <span className="hb-strip-paper" style={{ clipPath: torn(i + 21, 5, 34, 5) }} aria-hidden="true" />
                <b>{c.title}</b>
                <em>{facts.chapters[c.id]}</em>
                <span>{c.n}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="hb-toc-back">
          <button type="button" onClick={() => onGo('search')}>
            Index and search, 970
          </button>
          <button type="button" onClick={() => onGo('settings')}>
            Settings, 990
          </button>
        </p>
      </nav>
    </div>
  )
}

/** A chapter's opening: its cloth and its name on the left, its own list of pages on the right. */
export function BookChapter({ id, data, today, onGo, onNewProject }) {
  const chapter = CHAPTERS.find((c) => c.id === id) ?? CHAPTERS[0]
  const facts = bookFacts(data, today)
  const pages = bookPages(data.projects.filter((p) => !p.completed)).filter((p) => p.chapter === chapter.id && !p.place.startsWith('chapter:'))
  return (
    <div className={`hb-spread hb-chapter is-${chapter.id}`}>
      <div className="hb-page is-cloth">
        <span className="hb-tooling" aria-hidden="true" />
        <Rosette />
        <div className="hb-nameplate">
          <p>Chapter {chapter.word}</p>
          <h1>{chapter.title}</h1>
        </div>
      </div>
      <nav className="hb-page is-own" aria-label={`Pages in ${chapter.title}`}>
        <Scrap seed={12} tone="paper" className="hb-chapter-list">
          <Tape />
          <h2>{chapter.title}</h2>
          <p className="hb-pen">{chapter.note}</p>
          <ol>
            {pages.map((p) => (
              <li key={p.place}>
                <button type="button" onClick={() => onGo(p.place)}>
                  <span>{p.n}</span>
                  <b>{p.label}</b>
                  <em>{facts.pages[p.place]}</em>
                </button>
              </li>
            ))}
          </ol>
          {chapter.id === 'plan' && (
            <button type="button" className="text-button" onClick={onNewProject}>
              Start a new project
            </button>
          )}
        </Scrap>
        {facts.chapters[chapter.id] && (
          <button type="button" className="hb-chapter-note" onClick={() => onGo(pages[0].place)}>
            {facts.chapters[chapter.id]} <ArrowIcon size={11} />
          </button>
        )}
      </nav>
    </div>
  )
}

/** The index at the back: what is in the book, by the alphabet, and the page it is on. */
export function BookIndex({ projects, onGo }) {
  return (
    <nav className="hb-index" aria-labelledby="hb-index-title">
      <h2 id="hb-index-title">Index</h2>
      <ol>
        {bookIndex(projects).map((e) => (
          <li key={e.label}>
            <button type="button" onClick={() => onGo(e.place)}>
              <span>{e.label}</span>
              <i aria-hidden="true" />
              <b>{e.n}</b>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )
}
