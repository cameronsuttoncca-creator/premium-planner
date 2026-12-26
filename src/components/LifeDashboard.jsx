// Step 67: the Dashboard for Planner & Life ("Life areas"). The page the app opens on.
// Step 154: on a computer this is the "rooms" page (HomeRooms.jsx); on a phone it is PhoneHome.jsx.

import { todayKey } from '../lib/dates'
import { datesPanel, heroFacts, travelPanel } from '../lib/lifeDash'
import { healthLine, readingLine } from '../lib/homeLife'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { BookContents } from './BookPages'
import { HomeRooms } from './HomeRooms'
import { PhoneHome } from './PhoneHome'

export function LifeDashboard({
  book = null, // the planner's data, when this page is the book's Contents (Step 242)
  tasks,
  habits = [],
  routines = [],
  bills = [],
  dates = [],
  travel = null,
  books = null,
  health = null,
  balancesDue = null,
  reviewReady = null,
  budget = null,
  paychecks = null,
  name,
  now,
  onNavigate,
  onToggle,
  onEdit,
  onAdd,
  onOpenDay,
  onGoToSettings,
  alerts = [],
  alertActions,
  airforce = null, // (extra) => today's part of the Air Force plan, once it's set up
}) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const f = heroFacts({ tasks, habits, routines, travel }, today)
  const dp = datesPanel(dates, tasks, today)
  const tp = travelPanel(travel, today)
  const reading = readingLine(books)
  const healthy = healthLine(health, today)
  if (narrow) {
    return (
      <PhoneHome
        {...{ dp, tp, reading, healthy, budget, bills, paychecks, name, today, onNavigate, onToggle, onEdit, onGoToSettings, balancesDue, reviewReady, alerts, alertActions, airforce }}
        tasks={f.tasks}
      />
    )
  }

  if (book) return <BookContents data={book} {...{ now, alerts, airforce, balancesDue, reviewReady, onOpenDay, onAdd, onToggle, onEdit }} onGo={onNavigate} />

  // Step 154: the computer Home is the "rooms" page (HomeRooms.jsx).
  return (
    <HomeRooms
      {...{ f, dp, tp, reading, healthy, budget, paychecks, tasks, bills, dates, travel, name, now }}
      {...{ onNavigate, onToggle, onEdit, onAdd, onOpenDay, onGoToSettings, alerts, airforce }}
    />
  )
}
