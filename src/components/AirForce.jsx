// The Air Force page (Step 225): getting ready for the ASVAB and Basic Military Training on one calendar.
// It opens on the month. Everything shown comes from schedule() (lib/airforce/schedule.js), worked out
// again after every change. In the book (Step 246) its tabs are pages, laid out by JournalForce.jsx. This file holds the tabs; the pop-ups and what each button does are in
// airforce/useAirforce.jsx, which Home uses too.

import { useMemo, useState } from 'react'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { minutesText } from '../lib/study'
import { dueCards } from '../lib/airforce/cards'
import { dayText, minutesOf } from '../lib/airforce/looks'
import { dayInfo, tooLate, unskipItem } from '../lib/airforce/schedule'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { useJournalLook } from '../lib/journalLook'
import { ForceCalendar, ForceCards, ForceFitness, ForceStudy } from './JournalForce'
import { CalendarTab } from './airforce/Calendar'
import { CardsTab } from './airforce/Cards'
import { JobsTab } from './airforce/Jobs'
import { EntryRow } from './airforce/Parts'
import { Setup } from './airforce/Settings'
import { FitnessTab, OverviewTab, StudyTab } from './airforce/Tabs'
import { useAirforce } from './airforce/useAirforce'

const TABS = [
  { id: 'calendar', name: 'Calendar' },
  { id: 'overview', name: 'Overview' },
  { id: 'study', name: 'Study' },
  { id: 'fitness', name: 'Fitness' },
  { id: 'cards', name: 'Flashcards' },
  { id: 'jobs', name: 'Jobs' },
]
// (The jobs need no plan: they can be compared before one is set up.)
const BEFORE = [{ id: 'calendar', name: 'Set up a plan' }, TABS.at(-1)]
const AFTER = 'airforce'
const NO_PERMISSION = 'Google didn’t give permission to save files. Try again and tick the Drive box.'

/** What each of its pages is called in the book. */
const bookTitle = (tab, af, today) =>
  ({
    calendar: af.start ? `${new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { month: 'long' })} orders` : 'Air Force',
    study: af.afqt ? `Road to ${af.afqt}` : 'The study road',
    cards: 'The card drawer',
    fitness: 'Fit to serve',
    jobs: 'Which job?',
  })[tab] ?? 'Air Force'

/** Saving the plan as a Google Sheet, or updating the one made before. */
function SheetButton({ af, plan, google, onChange }) {
  const [state, setState] = useState({ busy: '', error: '' })
  const save = async () => {
    setState({ busy: 'Saving…', error: '' })
    try {
      let token = google.getToken(FILE_SCOPE)
      if (!token) {
        const next = await google.signIn([FILE_SCOPE], AFTER)
        if (!next.scopes.includes(FILE_SCOPE)) throw new Error(NO_PERMISSION)
        token = next.token
      }
      const { saveSheet } = await import('../lib/airforce/sheet')
      const sheet = await saveSheet(token, af, plan)
      onChange((x) => ({ ...x, sheet }))
      setState({ busy: '', error: '' })
    } catch (e) {
      if (e instanceof SignInNeeded) google.expire()
      setState({ busy: '', error: e instanceof SignInNeeded ? 'Google needs you to sign in again. Press the button once more.' : e instanceof TypeError ? 'Could not reach Google. Check your internet and try again.' : e.message || 'Could not save the Sheet.' })
    }
  }
  return (
    <section data-foot className="bl-card af-sheet" aria-label="Google Sheets" data-testid="af-sheet">
      <div className="st-head">
        <h2 className="nw-card-title">Copy in Google Sheets</h2>
        <button type="button" className="button button-ghost" onClick={save} disabled={!google || Boolean(state.busy)}>
          {state.busy || (af.sheet ? 'Update the Sheet' : 'Save to Google Sheets')}
        </button>
      </div>
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
      {af.sheet && (
        <p role="status">
          <a href={af.sheet.link} target="_blank" rel="noopener noreferrer">
            Open the Sheet
          </a>
          {af.sheet.savedAt && <span className="bl-muted"> · saved {new Date(af.sheet.savedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>}
        </p>
      )}
      <p className="bl-muted">
        Study plan, workout program and both calendars in one color-coded Sheet. It’s a one-way copy: it doesn’t follow later changes by itself, so press the button again to update it, and edits made in the Sheet don’t come back here. (Your devices stay in step through the app’s own Sync, which is separate.)
      </p>
    </section>
  )
}

export function AirForceView({ data, trips = [], today, google, onChange, onToast, startTab = 'calendar', startOpen = null, page = '', onPage }) {
  const { shown: journal } = useJournalLook()
  const { af, change, plan, act, on, setOpen, popups } = useAirforce({ data, today, onChange, onToast, startOpen })
  const narrow = useNarrowScreen()
  const [tabPicked, setTabPicked] = useState(startTab)
  const tab = journal ? page || 'calendar' : tabPicked
  const setTab = journal ? (id) => onPage(id === 'calendar' ? 'airforce' : `airforce@${id}`) : setTabPicked
  const [view, setView] = useState({ mode: 'month', show: 'all', anchor: today })
  const late = useMemo(() => (af.start ? tooLate(af, plan) : null), [af, plan])

  const upcoming = trips.filter((t) => t.startDate && (t.endDate ?? t.startDate) >= today && !['cancelled', 'completed'].includes(t.status))
  const head = (
    <header className="nw-head af-head page-head">
      <div>
        <p className="nw-eyebrow">ASVAB and Basic Training</p>
        <h1>{journal ? bookTitle(tab, af, today) : 'Air Force'}</h1>
      </div>
      {/* (In the book, the jobs start beside the title.) */}
      <div className="nw-head-right page-tools" hidden={journal && tab === 'jobs'}>
        <button type="button" className="button button-ghost" onClick={() => setOpen({ kind: 'custom' })}>
          Timer
        </button>
        {af.start && (
          <>
            <button type="button" className="button button-ghost" onClick={() => setOpen({ kind: 'vacations' })}>
              Vacations
            </button>
            <button type="button" className="button button-ghost" onClick={() => setOpen({ kind: 'settings' })}>
              Settings
            </button>
          </>
        )}
      </div>
    </header>
  )
  const tabs = (
    <nav className="view-switch af-tabs" aria-label="Air Force pages">
      {(af.start ? TABS : BEFORE).map((t) => (
        <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
          {t.name}
        </button>
      ))}
    </nav>
  )
  if (tab === 'jobs')
    return (
      <div className="view af-page" data-testid="airforce">
        {head}
        {!journal && tabs}
        <JobsTab saved={af.jobs} onChange={change} onToast={onToast} narrow={narrow} inBook={journal} />
        {popups()}
      </div>
    )
  if (!af.start)
    return (
      <div className="view af-page" data-testid="airforce">
        {head}
        {!journal && tabs}
        <Setup af={af} today={today} trips={upcoming} onSave={(make) => (change(make), onToast({ text: 'Your plan is ready.' }))} />
        {popups()}
      </div>
    )

  const todays = plan.days.get(today) ?? []
  const info = dayInfo(af, today)
  const cards = dueCards(af, today).length
  const left = todays.filter((e) => !e.done)
  const notYet = af.start > today
  const putBack = (x) => act((a) => unskipItem(a, x.id), `${x.title} is back in the plan.`)
  const deleteCheck = (date) => act((x) => ({ ...x, checks: Object.fromEntries(Object.entries(x.checks).filter(([d]) => d !== date)) }), 'Results deleted.')
  const addCheck = () => setOpen({ kind: 'check' })
  const vacations = () => setOpen({ kind: 'vacations' })
  const lateNote = late && (
    <section className="bl-card af-warn" role="alert" data-testid="af-late">
      <h2 className="nw-card-title">The study plan ends {late.days === 1 ? 'a day' : `${late.days} days`} too late</h2>
      <p>
        It ends {dayText(plan.finish, today)}, and you want to be ready by {dayText(late.by, today)}. Nothing gets crammed in by itself. You could:
      </p>
      <ul className="af-rows">
        {late.options.map((o) => (
          <li key={o.id} className="af-next">
            <span>
              {o.text}
              <small className="bl-muted"> ends {o.finish ? dayText(o.finish, today) : 'right away'}</small>
            </span>
            <button type="button" className="button button-ghost button-small" onClick={() => act(o.change, 'Plan changed.')}>
              Do this
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
  const unplaced = plan.unplaced > 0 && (
    <p className="af-note" role="alert">
      {plan.unplaced} {plan.unplaced === 1 ? 'assignment doesn’t' : 'assignments don’t'} fit anywhere: they need a longer day than you have. Raise the study minutes in Settings.
    </p>
  )
  const todayCard = (
    <section className="bl-card af-today" aria-label="Today" data-testid="af-today">
      <div className="st-head">
        <h2 className="nw-card-title">{journal ? 'Today’s orders' : 'Today'}</h2>
        <span className="bl-muted">
          {notYet ? `Your plan starts ${dayText(af.start, today)}` : info.away ? `${info.away.name}: enjoy the break` : left.length ? `${minutesText(left.reduce((n, e) => n + minutesOf(e), 0))} to go` : todays.length ? 'All done. Nice work.' : 'Nothing planned'}
        </span>
        <button type="button" className="text-button" onClick={() => setOpen({ kind: 'day', date: today })}>
          Change today
        </button>
      </div>
      {todays.length > 0 && (
        <ul className="af-rows">
          {todays.map((e) => (
            <EntryRow key={e.id} e={e} onOpen={on.onOpen} onTick={on.onTick} onLater={on.onLater} />
          ))}
        </ul>
      )}
      {!notYet && !info.away && cards > 0 && (
        <p className="af-cards-due">
          <button type="button" className="text-button" onClick={() => setTab('cards')}>
            {cards} flashcards to go through
          </button>
        </p>
      )}
    </section>
  )
  const calendar = <CalendarTab af={af} plan={plan} today={today} narrow={narrow} view={view} setView={setView} {...on} />
  const sheet = <SheetButton af={af} plan={plan} google={google} onChange={change} />

  if (journal)
    return (
      <div className="view af-page" data-testid="airforce">
        {head}
        {tab === 'calendar' && <ForceCalendar af={af} plan={plan} today={today} on={on} notes={<>{lateNote}{unplaced}</>} calendar={calendar} orders={todayCard} sheet={sheet} onVacations={vacations} />}
        {tab === 'study' && <ForceStudy af={af} plan={plan} today={today} google={google} onChange={change} on={on} onPutBack={putBack} />}
        {tab === 'cards' && <ForceCards af={af} today={today} onChange={change} />}
        {tab === 'fitness' && <ForceFitness af={af} plan={plan} today={today} on={on} onCheck={addCheck} onDeleteCheck={deleteCheck} />}
        {popups()}
      </div>
    )
  return (
    <div className="view af-page" data-testid="airforce">
      {head}
      {tabs}
      {lateNote}
      {unplaced}
      {(tab === 'calendar' || tab === 'overview') && todayCard}
      {tab === 'calendar' && calendar}
      {tab === 'overview' && <OverviewTab af={af} plan={plan} today={today} on={on} onTab={setTab} onVacations={vacations} />}
      {tab === 'study' && <StudyTab af={af} plan={plan} today={today} google={google} onChange={change} on={on} onPutBack={putBack} />}
      {tab === 'fitness' && <FitnessTab af={af} plan={plan} today={today} on={on} onCheck={addCheck} onDeleteCheck={deleteCheck} />}
      {tab === 'cards' && <CardsTab af={af} today={today} onChange={change} />}
      {(tab === 'calendar' || tab === 'overview') && sheet}
      {popups()}
    </div>
  )
}
