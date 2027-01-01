// The top-level app: puts the sidebar, the current screen, and pop-ups together.

import { nextTrip } from './lib/travel'
import { trackerNames } from './lib/paychecks'
import { withLinkedLogs } from './lib/habitLinks'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { billFromFound, chargeAlerts } from './lib/chargeAlerts'
import { trashName } from './lib/trash'
import { ClaudeRows } from './components/Claude'
import { JarvisButton, WakeSign } from './components/jarvis/JarvisButton'
import { JarvisRows } from './components/jarvis/JarvisSettings'
import { PAGES } from './components/pages'
import { callName, useJarvisPrefs } from './lib/jarvis/prefs'
import { useJarvisNotes } from './hooks/useJarvisNotes'
import { useHeyJarvis } from './hooks/useHeyJarvis'
import { changesBetween, makeChanges, takeBack } from './lib/jarvis/changes'
import { forget } from './lib/jarvis/memory'
import { allowVoice } from './lib/jarvis/voice'
import { TrashRows } from './components/Trash'
import { DoubledNotice } from './components/DoubledNotice'
import { REMINDER_PAGES, takeLaunch, takeOpen } from './lib/launch'
import { useReminders } from './hooks/useReminders'
import { useBackTrail } from './hooks/useBack'
import { usePlannerData } from './hooks/usePlannerData'
import { useNow } from './hooks/useNow'
import { todayKey } from './lib/dates'
import { addRecentSearch, readRecentSearches } from './lib/search'
import { countTodayRemaining, getUpcomingGroups, isOpen } from './lib/tasks'
import { countOpenInProject, splitProjects } from './lib/projects'
import { withoutWaiting } from './lib/ownPace'
import { SearchBox } from './components/Sidebar'
import { Book } from './components/Book'
import { BookChapter, BookIndex, BookPlate } from './components/BookPages'
import { PageTabs, SideNav } from './components/SideNav'
import { navItemOf, pageTabs, sectionOf } from './components/nav'
import { useNarrowScreen, wideScreen } from './hooks/useNarrowScreen'
import { NewMenu } from './components/NewMenu'
import { CompletedView, TodayView, UpcomingView, SettingsView } from './components/Views'
import { TaskForm } from './components/TaskForm'
import { ConfirmDialog } from './components/Modal'
import { ProjectForm, ProjectView, ProjectsView } from './components/Projects'
import { SessionWindow } from './components/OwnPace'
import { TaskOverview } from './components/TaskOverview'
import { DashboardView } from './components/Dashboard'
import { LifeDashboard } from './components/LifeDashboard'
import { YearReviewView } from './components/YearReview'
import { formatMoney } from './lib/money'
import { reviewReadyYear, reviewYear } from './lib/yearReview'
import { CommandPalette, SearchView } from './components/Search'
import { TransactionForm, TransactionsView } from './components/MoneyEntry'
import { PayBillPanel } from './components/PayBill'
import { amountDue } from './lib/bills'
import { accountChoices } from './lib/transactions'
import { balancesAge, needsCheckIn } from './lib/accountsApp'
import { appMoneyView } from './lib/moneyPlans'
import { DriveBackupRows, MoneySourceGroup } from './components/MoneySource'
import { ExtraSafety, PageSafety, PopupSafety } from './components/PageSafety'
import { downloadFile } from './lib/download'
import { toBackupText } from './lib/storage'
import { useClaude } from './hooks/useClaude'
import { useDriveBackup } from './hooks/useDriveBackup'
import { datesNow, remindersFor } from './lib/importantDates'
import { CategoryFilter } from './components/Filters'
import { matchesCategory } from './lib/search'
import { lookNow } from './lib/look'
import { useJournalLook } from './lib/journalLook'
import { chapterIdOf, placeOf } from './lib/book'
import { CategoriesContext } from './hooks/useCategories'
import { useSync } from './hooks/useSync'
import { useGoogleAuth } from './hooks/useGoogleAuth'
import { useSheets } from './hooks/useSheets'
import { SyncCard, SyncChoiceDialog, SyncPhoneButton, SyncStatus } from './components/Sync'
import { InstallCard, UpdateNotice } from './components/Install'
import { PageChips, TabBar, TopBar } from './components/TabBar'
import { useAppInstall } from './hooks/useAppInstall'
import { NO_GOOGLE, calendarReach, googleBetween, warmUpCalendar } from './hooks/useGoogleCalendar'

// Step 123 (audit T1): bigger pages load the first time you open them, so the app starts faster.
// Once a page's file has arrived it draws straight away (no "Loading…"); each page on screen keeps
// the version it started with, so nothing you're typing is lost when the file arrives.
const LAZY_PAGES = []
function lazyPage(load, name) {
  let ready = null
  const fetchIt = () =>
    load().then(
      (m) => (ready = m[name]),
      () => null,
    )
  LAZY_PAGES.push(fetchIt)
  const Waiting = lazy(() => load().then((m) => ({ default: (ready = m[name]) })))
  function Page(props) {
    const [Shown] = useState(() => ready ?? Waiting)
    return <Shown {...props} />
  }
  Page.displayName = name
  return Page
}
const BooksView = lazyPage(() => import('./components/Books'), 'BooksView')
const RecipesView = lazyPage(() => import('./components/Recipes'), 'RecipesView')
const CalendarView = lazyPage(() => import('./components/Calendar'), 'CalendarView')
const FinanceCalendarView = lazyPage(() => import('./components/Calendar'), 'FinanceCalendarView')
const HabitsView = lazyPage(() => import('./components/Habits'), 'HabitsView')
const BillsView = lazyPage(() => import('./components/Bills'), 'BillsView')
const PaychecksView = lazyPage(() => import('./components/Paychecks'), 'PaychecksView')
const WhichCardView = lazyPage(() => import('./components/WhichCard'), 'WhichCardView')
const ImportantDatesView = lazyPage(() => import('./components/ImportantDates'), 'ImportantDatesView')
const NotesView = lazyPage(() => import('./components/Notes'), 'NotesView')
const AirForceView = lazyPage(() => import('./components/AirForce'), 'AirForceView')
const AirForceToday = lazyPage(() => import('./components/airforce/HomeToday'), 'AirForceToday')
const HealthView = lazyPage(() => import('./components/Health'), 'HealthView')
const WorkoutSettingsCard = lazyPage(() => import('./components/Health'), 'WorkoutSettingsCard')
const BucketListView = lazyPage(() => import('./components/Travel'), 'BucketListView')
const TravelView = lazyPage(() => import('./components/Travel'), 'TravelView')
const BudgetView = lazyPage(() => import('./components/Budget'), 'BudgetView')
const FinanceView = lazyPage(() => import('./components/Finance'), 'FinanceView')
const ReportView = lazyPage(() => import('./components/Report'), 'ReportView')
const VaultView = lazyPage(() => import('./components/Vault'), 'VaultView')
const MonthCloseView = lazyPage(() => import('./components/MonthClose'), 'MonthCloseView')
const CardPlanView = lazyPage(() => import('./components/CardPlan'), 'CardPlanView')
// Step 268: only read in when it's first opened.
const JarvisNudge = lazy(() => import('./components/jarvis/JarvisNudge').then((m) => ({ default: m.JarvisNudge })))
const Jarvis = lazy(() => import('./components/jarvis/Jarvis').then((m) => ({ default: m.Jarvis })))
// A second after the app opens, the other pages are fetched quietly so opening one later is instant.
if (typeof window !== 'undefined') window.setTimeout(() => LAZY_PAGES.forEach((load) => load()), 1000)


// Pages that no longer exist: an old link or Back entry pointing at one opens Home instead.
const RETIRED_VIEWS = ['learning']
const movedView = (id) => (RETIRED_VIEWS.includes(id) ? 'home' : null)

export default function App() {
  const planner = usePlannerData()
  const { data } = planner
  // Habits that tick themselves (Step 126): shown with what Health and Books logged.
  const habitsShown = useMemo(() => withLinkedLogs(data.habits, data), [data])
  const now = useNow()
  // Step 188: a yearly date that has passed shows on its next day.
  const shownOn = todayKey(now)
  const datesShown = useMemo(() => datesNow(data.dates, shownOn), [data.dates, shownOn])
  const dataShown = useMemo(() => ({ ...data, habits: habitsShown, dates: datesShown }), [data, habitsShown, datesShown])
  const google = useGoogleAuth()
  const app = useAppInstall()
  const sync = useSync(data, planner.replaceAll, google, Boolean(data.budget.sheet), planner.startedUnsure)
  const reminders = useReminders(data, now, google, { syncOn: Boolean(sync.enabled), synced: sync.status === 'synced' }, planner.updateSettings)
  const { connectSheet, importTransactions, disconnectSheet, reconnectSheet, replaceFinance, mergePaychecks, markMoneyCopied } = planner
  const sheetActions = useMemo(
    () => ({ connect: connectSheet, replace: importTransactions, replaceFinance, mergePaychecks, disconnect: disconnectSheet, reconnect: reconnectSheet, markCopied: markMoneyCopied }),
    [connectSheet, importTransactions, disconnectSheet, reconnectSheet, replaceFinance, mergePaychecks, markMoneyCopied],
  )
  const sheets = useSheets(data.budget, sheetActions, google, { appMode: data.settings.moneySource === 'app' })
  const driveBackup = useDriveBackup(data, google, planner.updateSettings, sync.enabled && ['syncing', 'choice'].includes(sync.status))
  const today = todayKey(now)
  // Step 212: charges worth a look, and subscriptions that aren't on your list.
  const charges = useMemo(() => chargeAlerts(data.budget, data.bills, today), [data.budget, data.bills, today])
  // Step 104: on App (Settings → Money) the money pages show goals, debt, investments and the card
  // of the month worked out from your accounts and plans instead of the spreadsheet's copy.
  const moneyBudget = useMemo(
    () => (data.settings.moneySource === 'app' ? appMoneyView(data.budget, today) : data.budget),
    [data.settings.moneySource, data.budget, today],
  )

  const [view, setView] = useState('home') // the app always opens on the (Planner & Life) Dashboard
  const [plannerDate, setPlannerDate] = useState(null) // a day to open the Planner on (from the Dashboard)
  const [noteToOpen, setNoteToOpen] = useState(null) // a note to open on the Notes page (from the Planner or Search)
  const [form, setForm] = useState(null) // null | { task } | { defaultDueDate }
  const [toDelete, setToDelete] = useState(null)
  const [overview, setOverview] = useState(null) // the id of the task shown as an overview (Step 296)
  const [session, setSession] = useState(null) // null | { id, choosing }: a session of an own-pace project (Step 290)
  const [projectForm, setProjectForm] = useState(null) // null | { project } | {} for new
  const [projectToDelete, setProjectToDelete] = useState(null)
  const [query, setQuery] = useState('')
  // Step 122: the last few searches (this device only), shown as chips on an empty Search page.
  const [recentSearches, setRecentSearches] = useState(() => readRecentSearches())
  const rememberSearch = (q) => setRecentSearches(addRecentSearch(q))
  const [categoryFilter, setCategoryFilter] = useState('all') // shared by all task pages; resets when the app reopens

  // Read this month's Google Calendar events in the background (memory only), so the Calendar opens at once.
  // Not once your events are kept in the planner (Step 232).
  const thisMonth = today.slice(0, 7)
  const googleOff = data.calendar?.googleOff === true
  useEffect(() => {
    google.skipCalendar(googleOff)
    warmUpCalendar(googleOff ? NO_GOOGLE : google, thisMonth)
  }, [google, thisMonth, googleOff])

  // The chosen colour look (Settings → Look) is set on the page so the stylesheet can follow it.
  const deviceIsDark = useNarrowScreen('(prefers-color-scheme: dark)')
  const { worn: journal, wide } = useJournalLook() // Step 235: the Journal look lies on top of Navy & gold
  const look = journal ? 'wealth' : lookNow(data.settings, now, deviceIsDark)
  useEffect(() => {
    document.documentElement.dataset.look = look
    document.documentElement.toggleAttribute('data-journal', journal)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', journal ? (wide ? '#3f2616' : '#ebe0c8') : wide ? (look === 'navy' ? '#08101e' : '#14213d') : look === 'navy' ? '#0c1424' : '#f7f3ea') // a phone's header is the page's own colour
  }, [look, wide, journal])

  // Step 268: JARVIS, over whatever page you're on.
  const jarvis = useJarvisPrefs()
  const [jarvisOpen, setJarvisOpen] = useState(null) // null, or { start: what to answer first }
  const jarvisDid = useRef([]) // Step 270: what it changed, newest last: { changes, back }, so "undo that" works after it's closed too
  const jarvisOn = useRef(jarvis.on)
  useJarvisNotes({ open: Boolean(jarvisOpen), data, change: planner.changeForJarvis })
  useEffect(() => {
    jarvisOn.current = jarvis.on
  }, [jarvis.on])
  useHeyJarvis(() => setJarvisOpen({ byVoice: true })) // Step 273
  const jarvisButton = (kind) => <JarvisButton kind={kind} open={Boolean(jarvisOpen)} onOpen={() => setJarvisOpen({})} />

  // Press "/" (or Ctrl K / ⌘ K) anywhere, except while typing, to open "Search or jump to";
  // "N" opens the + New menu, where one more letter picks what to add; "J" wakes JARVIS. Computer only.
  useEffect(() => {
    const onKey = (e) => {
      const ctrlK = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k'
      if (ctrlK) {
        if (document.querySelector('[role="dialog"]')) return
        e.preventDefault()
        openDeskSearchRef.current()
        return
      }
      const slash = e.key === '/'
      const n = e.key === 'n' || e.key === 'N'
      const j = e.key === 'j' || e.key === 'J' // Step 268
      if ((!slash && !n && !j) || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      const el = e.target
      const typing = el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
      if (typing || document.querySelector('[role="dialog"], [role="menu"]')) return
      if (!slash && !wideScreen()) return
      if (j && !jarvisOn.current) return
      e.preventDefault()
      if (j) {
        allowVoice()
        setJarvisOpen({})
      } else if (slash) openDeskSearchRef.current()
      else setNewOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Task pages show only the chosen category; the Dashboard and sidebar counts always show everything.
  // (If the filtered category was deleted, the filter switches off.)
  const activeFilter = data.categories.some((c) => c.id === categoryFilter) ? categoryFilter : 'all'
  const visibleTasks = activeFilter === 'all' ? data.tasks : data.tasks.filter((t) => matchesCategory(t, activeFilter))
  const toolbar = <CategoryFilter value={activeFilter} onChange={setCategoryFilter} />
  const categoriesValue = { list: data.categories, defaultId: data.settings.defaultCategory }

  const projects = splitProjects(data.projects)
  const projectsById = Object.fromEntries(data.projects.map((p) => [p.id, p]))
  const projectCounts = Object.fromEntries(data.projects.map((p) => [p.id, countOpenInProject(data.tasks, p.id)]))
  const currentProject = view.startsWith('project:') ? projectsById[view.slice(8)] : null
  // Step 242: the book has pages of its own (its endpaper and its chapter openings); without the book they are Home.
  const inBook = journal && wide
  const onlyInBook = view === 'plate' || view.startsWith('chapter:')
  // If the open project was deleted, fall back to the Projects page.
  const shownView = view.startsWith('project:') && !currentProject ? 'projects' : onlyInBook && !inBook ? 'home' : view

  const [bookPage, setBookPage] = useState(null)
  const [tripPlanOpen, setTripPlanOpen] = useState(false) // Step 246: a trip plan lies on the open Travels page
  const [pageTurn, setPageTurn] = useState(0)
  // Step 122: every page opens at the top.
  useEffect(() => {
    document.querySelector('.main')?.scrollTo?.(0, 0)
    window.scrollTo?.(0, 0)
  }, [shownView, pageTurn])

  const scrapAt = (view, page) => view === 'bucket' || (view === 'travel' && ((page === 'next' && nextTrip(data.travel.trips, today)) || tripPlanOpen))
  const openPage = inBook && bookPage?.view === shownView ? bookPage.id : ''

  // What waits in a project without a day is on the project's page, not on the lists of things without a date (Steps 290, 293).
  const datedTasks = withoutWaiting(visibleTasks, data.projects)
  // Step 290: an open session of an own-pace project opens in its own window, wherever it's tapped.
  const sessionTask = session ? data.tasks.find((t) => t.id === session.id && isOpen(t) && projectsById[t.projectId]) : null
  const openTask = (task) => (isOpen(task) && projectsById[task.projectId]?.ownPace ? setSession({ id: task.id }) : setForm({ task }))
  // Step 296: on the Agenda a task opens as an overview; its pencil still opens the form.
  const seenTask = overview ? data.tasks.find((t) => t.id === overview && isOpen(t)) : null
  const showTask = (task) => (projectsById[task.projectId]?.ownPace ? openTask(task) : setOverview(task.id))
  const noteSession = (text) => text.trim() && planner.addProjectNote(sessionTask.projectId, { day: today, title: sessionTask.title, text })
  // Working on a paused project goes on with it.
  const workOn = (change) => {
    change()
    if (projectsById[sessionTask.projectId]?.paused) planner.pauseProject(sessionTask.projectId, false)
  }
  const counts = {
    today: countTodayRemaining(data.tasks, today),
    upcoming: getUpcomingGroups(withoutWaiting(data.tasks, data.projects), today).reduce((n, g) => n + g.tasks.length, 0),
    dates: remindersFor(datesShown, today).length,
  }

  const itemProps = {
    onToggle: planner.toggleComplete,
    onToggleSubtask: planner.toggleSubtask,
    onSetStatus: planner.setStatus,
    onEdit: openTask,
    onDelete: (task) => setToDelete(task),
    projectsById,
    currentProjectId: currentProject?.id,
  }
  // The Calendar and the Agenda also show bills, paydays, dates and trips; each opens the page it comes from.
  const planExtras = {
    bills: data.bills,
    paychecks: data.paychecks,
    travel: data.travel,
    dates: datesShown,
    onOpenItem: (kind) => selectView({ bill: 'bills', payday: 'paychecks', date: 'dates', trip: 'travel' }[kind]),
  }
  const calendarActions = { change: planner.updateCalendar, remove: planner.deleteEvent, copy: planner.copyGoogleCalendar, say: (text) => setToast({ text }) }
  const onAdd = (defaultDueDate, defaultTime, defaultCategory) => setForm({ defaultDueDate, defaultTime, defaultCategory })
  // The + New menu: which page should open with its add form showing ({ view, n }), so a page
  // already on screen opens its form again on a second pick.
  const [newOpen, setNewOpen] = useState(false)
  const [addReq, setAddReq] = useState(null)
  const closeNew = useCallback(() => setNewOpen(false), [])
  const ADD_VIEWS = { date: 'dates', event: 'planner', habit: 'habits', routine: 'habits', bill: 'bills', trip: 'travel', health: 'health', book: 'books', recipe: 'recipes' }
  // Phone: the magnifying glass turns the top bar into a search box and shows the results page;
  // Cancel (or picking another page) closes it and clears the search.
  const [phoneSearch, setPhoneSearch] = useState(null) // null, or { from: the page to go back to }
  const openSearch = () => {
    if (phoneSearch) return
    setPhoneSearch({ from: shownView === 'search' ? 'home' : shownView })
    setView('search')
  }
  const closeSearch = () => {
    if (query) rememberSearch(query)
    setQuery('')
    setView(phoneSearch?.from ?? 'home')
    setPhoneSearch(null)
  }
  // Computer: the sidebar's search button, "/" and Ctrl/⌘ K open "Search or jump to" over the page.
  const [paletteOpen, setPaletteOpen] = useState(false)
  const closePalette = useCallback(() => setPaletteOpen(false), [])
  const openDeskSearch = () => {
    if (!wideScreen()) return
    setNewOpen(false)
    setPaletteOpen(true)
  }
  const openDeskSearchRef = useRef(openDeskSearch)
  useEffect(() => {
    openDeskSearchRef.current = openDeskSearch
  })
  const [settingsSection, setSettingsSection] = useState(null) // Step 120: "settings:devices" opens that section
  // Step 168: the Report remembers Month or Year (Budget's Year link opens Year); a Report month tile opens that Budget month.
  const [reportSpan, setReportSpan] = useState('month')
  const [budgetJump, setBudgetJump] = useState(null)
  const [txToOpen, setTxToOpen] = useState(null) // Step 209: { id, n }: the transaction picked in Search
  const selectView = (target) => {
    const [id, tab] = target.split(':')
    setBookPage(null)
    // "finance:goals" names a part of your money; each has its own page. Plain "finance" is the overview
    // on a computer and your accounts on a phone.
    const moneyPage = { accounts: 'networth', netWorth: 'networth', savings: 'savings', goals: 'savings', debt: 'debt', investments: 'investments' }
    const nextView = id === 'finance' ? (moneyPage[tab] ?? (wideScreen() ? 'dashboard' : 'networth')) : id === 'settings' ? id : (movedView(id) ?? target)
    if (id === 'settings') setSettingsSection(tab ? { id: tab, n: Date.now() } : null)
    if (id === 'planner') {
      setPlannerDate(null) // the sidebar always opens the Planner on this month
      setCalendarMode('month')
    }
    if (id === 'notes') setNoteToOpen(null)
    setBudgetJump(null)
    setReportSpan('month') // the menu always opens the Report on Month; only Budget's Year link opens Year
    // Step 122: leaving the results page empties the search box (and remembers the search).
    if (shownView === 'search' && nextView !== 'search' && query) {
      rememberSearch(query)
      setQuery('')
    }
    setView(nextView)
    setCalendarAsk(null)
    setAddReq(null)
    setTxToOpen(null)
    if (phoneSearch) {
      setPhoneSearch(null)
      setQuery('')
    }
  }
  // Step 181: the phone's Back button returns to the page before (a search with its results), then to
  // Home, and only leaves the app from there.
  useBackTrail(
    {
      key: shownView,
      // On a phone the first page of a section sits right above Home, like the tab that opens it.
      level: shownView === 'home' ? 'root' : !wideScreen() && ['dashboard', 'planner', 'today', 'travel'].includes(shownView) ? 'tab' : null,
      view: shownView, query, phoneSearch, plannerDate, settingsSection, reportSpan, budgetJump,
    },
    (was) => {
      if (query) rememberSearch(query)
      setQuery(was.view === 'search' ? was.query : '')
      setPhoneSearch(was.view === 'search' ? was.phoneSearch : null)
      setPlannerDate(was.plannerDate)
      setSettingsSection(was.settingsSection)
      setReportSpan(was.reportSpan)
      setBudgetJump(was.budgetJump)
      setNoteToOpen(null)
      setAddReq(null)
      setTxToOpen(null)
      setView(movedView(was.view) ?? was.view)
    },
    { pages: true },
  )
  // Step 240: the Journal look's Month, Week and Hours tabs, on the Calendar and on Today.
  const [calendarAsk, setCalendarAsk] = useState(null)
  const [calendarMode, setCalendarMode] = useState('month')
  const openCalendarAs = (mode) => {
    if (shownView !== 'planner') selectView('planner')
    setCalendarAsk({ mode })
    setCalendarMode(mode)
  }
  // Step 242: the book opens itself at a place: a view, or one of the Calendar's drawings.
  // Step 245: Books, Recipes and Health are more than one opening each: { view, id: 'all' } is the one it lies at.
  const openPlace = (place) => {
    if (place.startsWith('planner@')) return openCalendarAs(place.slice(8))
    const [to, id = ''] = place.split('@')
    selectView(to)
    setBookPage({ view: to, id })
    setPageTurn((n) => n + 1)
  }
  const restoreTrash = (e) => {
    planner.restoreTrash(e.id)
    setToast({ text: `“${trashName(e)}” is back` })
  }
  const openDay = (key) => {
    setCalendarAsk(null)
    setCalendarMode('week')
    setPlannerDate(key)
    setView('planner')
  }
  // Step 103: money kept in the app (Settings → Money → App).
  const appMoney = data.settings.moneySource === 'app'
  // Step 102: "+ New → Transaction" opens the keypad panel over whatever page you're on.
  const [quickAdd, setQuickAdd] = useState(false)
  // Step 102: a short note after paying a bill adds its transaction (with Undo).
  const [toast, setToast] = useState(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(t)
  }, [toast])
  // Step 265: what Claude asked for has just been done. Off unless switched on in Settings → Claude.
  const claudeNews = useCallback((changes) => {
    const not = changes.filter((c) => c.state === 'refused').length
    const [first, ...more] = changes
    if (!first) return
    const count = [changes.length - not && `${changes.length - not} done`, not && `${not} not done`].filter(Boolean).join(', ')
    setToast({ text: more.length ? `Changes by Claude: ${count}` : `Claude: ${not ? 'Not done: ' : ''}${first.what}`, go: 'settings:claude' })
  }, [])
  const claude = useClaude(data, google, sync, planner.changeForClaude, planner.updateSettings, claudeNews)
  // Which tab the Air Force page opens on: the calendar, unless Google's page was opened from its notes.
  const [airforceTab, setAirforceTab] = useState('calendar')
  const [airforceAsk, setAirforceAsk] = useState(null) // Step 270: { id, n }: what JARVIS opened on the Air Force page
  /** "workout" opens today's workout; "jobs" and the like open that part of the page. */
  const openAirforce = (part) => {
    setAirforceAsk({ id: part === 'workout' ? `w:${today}` : null, n: Date.now() })
    setAirforceTab(part === 'workout' ? 'calendar' : part)
    openPlace(inBook && part !== 'workout' ? `airforce@${part}` : 'airforce')
  }
  const goFromJarvis = (view) => (view.startsWith('airforce:') ? openAirforce(view.slice(9)) : selectView(view))
  /** What "undo that" takes back: the last thing JARVIS changed that isn't all different since. */
  const lastDone = () => {
    while (jarvisDid.current.length) {
      const { changes, back, hidden } = jarvisDid.current.at(-1)
      const left = takeBack(data, changes).length
      if (left) return { back, hidden, part: left < changes.length }
      jarvisDid.current.pop()
    }
    return null
  }
  useEffect(() => {
    if (shownView === 'airforce') return
    setAirforceTab('calendar')
    setAirforceAsk(null)
  }, [shownView])
  // Step 191: back from Google's sign-in page.
  const { returned } = google
  useEffect(() => {
    if (!returned) return
    setToast({ text: returned.ok ? 'Signed in to Google' : returned.error })
    if (returned.after === 'calendar') setView('planner')
    // Step 218: asked from the chapter notes, or (Step 225) to save the plan as a Sheet: back to them.
    if (returned.after?.startsWith('airforce')) {
      setAirforceTab(returned.after === 'airforce:study' ? 'study' : 'calendar')
      setView('airforce')
      if (returned.after === 'airforce:study') setBookPage({ view: 'airforce', id: 'study' })
    }
  }, [returned])
  // Batch 1 (item 15): with money kept in the app, Mark paid opens a panel to check the amount,
  // date and account first; the spreadsheet way stays one tap.
  const [paying, setPaying] = useState(null)
  const payBill = (id, day = null) => {
    const bill = data.bills.find((b) => b.id === id)
    if (data.settings.moneySource === 'app' && bill?.amount > 0) return setPaying({ id, day })
    planner.payBill(id, day ? { date: day } : {})
  }
  const payingBill = paying ? data.bills.find((b) => b.id === paying.id) : null
  const confirmPay = (pay) => {
    const bill = payingBill
    setPaying(null)
    if (!bill) return
    planner.payBill(bill.id, pay)
    const part = amountDue(bill) != null && pay.amount < amountDue(bill) - 0.004
    setToast({ text: `${part ? 'Part paid' : 'Paid'} ${bill.name} · added to Transactions`, undo: () => planner.undoBillPayment(bill.id) })
  }
  // Step 214: after any delete, a few seconds to take it back (later: Settings → Trash).
  const lastDeleted = planner.justDeleted
  useEffect(() => {
    const entry = lastDeleted && data.trash?.find((e) => e.kind === lastDeleted.kind && e.at === lastDeleted.at)
    if (entry) setToast({ text: `Deleted “${trashName(entry)}”`, undo: () => planner.restoreTrash(entry.id) })
    // Only when something was just deleted, not when the trash changes in another way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastDeleted])
  const dismissCharge = (id, text) => {
    planner.setChargeOk(id, true)
    setToast({ text, undo: () => planner.setChargeOk(id, false) })
  }
  const alertActions = {
    see: (a) => {
      selectView('transactions')
      setTxToOpen({ only: { id: a.id, ids: a.ids, title: a.title }, n: Date.now() })
    },
    ok: (a) => dismissCharge(a.id, 'OK, you won’t see that one again'),
    updateBill: (a) => {
      planner.editBill(a.billId, { amount: a.amount })
      setToast({ text: `${data.bills.find((b) => b.id === a.billId)?.name ?? 'The bill'} is now ${formatMoney(a.amount)}` })
    },
  }
  const pickNew = (kind, title) => {
    setNewOpen(false)
    if (kind === 'transaction') return setQuickAdd(true)
    if (kind === 'task') return setForm({ defaultDueDate: today, defaultTitle: typeof title === 'string' ? title : '' })
    if (kind === 'project') return setProjectForm({})
    if (kind === 'note') {
      const note = planner.addNote({})
      selectView('notes')
      setNoteToOpen(note.id)
      setAddReq({ view: 'notes', n: Date.now() })
      return
    }
    const target = ADD_VIEWS[kind]
    selectView(target)
    setAddReq({ view: target, kind, n: Date.now() })
  }
  // Step 185: opened from a home-screen shortcut (press and hold the app's icon).
  const launch = useRef(pickNew)
  useEffect(() => {
    const kind = takeLaunch()
    if (kind) launch.current(kind)
  }, [])
  // Step 208: a tapped reminder opens Today, unless you're in the middle of a form.
  const goTo = useRef(null)
  useEffect(() => {
    goTo.current = (asked) => {
      const page = REMINDER_PAGES[asked]
      if (!page || document.querySelector('[role="dialog"]')) return
      selectView(page)
      // Step 269: the morning summary can be read out.
      if (asked === 'morning' && jarvis.on && jarvis.morning) setJarvisOpen({ start: 'Good morning' })
      if (asked === 'jarvis' && jarvis.on) setJarvisOpen({ start: 'What should I know?' })
    }
  })
  useEffect(() => {
    goTo.current(takeOpen())
    const onMessage = (e) => goTo.current(String(e.data).replace('open-', ''))
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [])
  const addKey = (v) => (addReq?.view === v ? `${v}-add-${addReq.n}` : v)
  // A transaction found in Search opens on the Transactions page, in its own month.
  const openTransaction = (id) => {
    selectView('transactions')
    setTxToOpen({ id, n: Date.now() })
  }
  const openNote = (id) => {
    if (shownView === 'search' && query) {
      rememberSearch(query)
      setQuery('')
    }
    setNoteToOpen(id)
    setView('notes')
    if (phoneSearch) {
      setPhoneSearch(null)
      setQuery('')
    }
  }

  return (
    <CategoriesContext.Provider value={categoriesValue}>
      <div className={`app ${inBook ? 'in-book' : ''}`}>
        <TopBar view={shownView} name={data.settings.name} now={now} searching={Boolean(phoneSearch)} query={query} onQueryChange={setQuery} onCancel={closeSearch} onCalendar={() => selectView('planner')} onSearch={openSearch} onSettings={() => selectView('settings')} alert={<SyncPhoneButton sync={sync} />} />
        <PopupSafety
          onClose={() => {
            closeNew()
            closePalette()
            setPaying(null)
            setQuickAdd(false)
            setJarvisOpen(null)
          }}
        >
        {jarvis.on && jarvis.nudge !== 'off' && !jarvisOpen && !phoneSearch && (
          <Suspense fallback={null}>
            <JarvisNudge data={dataShown} now={now} name={callName(jarvis.call, data.settings.name)} kind={inBook ? 'book' : wide ? 'side' : 'float'} onTalk={() => setJarvisOpen({ start: 'What should I know?' })} onGo={goFromJarvis} />
          </Suspense>
        )}
        {jarvisOpen && (
          <Suspense fallback={null}>
            <Jarvis
              read={() => ({
                data: dataShown,
                readGoogle: (from, to) => googleBetween(google, data.calendar, from, to),
                last: lastDone(),
                places: [...PAGES, ...data.projects.map((p) => ({ view: `project:${p.id}`, label: p.name, crumb: 'Projects', words: `${p.name} project` }))],
                name: callName(jarvis.call, data.settings.name),
              })}
              onGo={goFromJarvis}
              onSearch={(words) => {
                setQuery(words)
                selectView('search')
              }}
              onChange={({ make, back }, hidden) => {
                // Worked out once, on what's saved, so what's undone is exactly what was done.
                const changes = changesBetween(data, make(data))
                if (!changes.length) return false
                planner.changeForJarvis((d) => makeChanges(d, changes))
                jarvisDid.current = [...jarvisDid.current, { changes, back, hidden }].slice(-20)
                return true
              }}
              onUndo={() => {
                const { changes } = jarvisDid.current.pop() ?? { changes: [] }
                planner.changeForJarvis((d) => makeChanges(d, takeBack(d, changes)))
              }}
              onForget={(ids) => planner.changeForJarvis((d) => forget(d, ids))}
              start={jarvisOpen.start}
              byVoice={jarvisOpen.byVoice}
              onClose={() => setJarvisOpen(null)}
            />
          </Suspense>
        )}
        {newOpen && <NewMenu onPick={pickNew} onClose={closeNew} />}
        {paletteOpen && (
          <CommandPalette
            tasks={data.tasks}
            notes={data.notes}
            data={{ ...data, dates: datesShown, budget: moneyBudget }}
            recent={recentSearches}
            now={now}
            onClose={closePalette}
            onGo={selectView}
            onOpenNote={openNote}
            onOpenTransaction={openTransaction}
            onEditTask={openTask}
            onNew={pickNew}
            onSeeAll={(q) => {
              setQuery(q)
              selectView('search')
            }}
          />
        )}
        {payingBill && <PayBillPanel bill={payingBill} accounts={accountChoices(data.budget)} today={today} day={paying.day} onPay={confirmPay} onClose={() => setPaying(null)} />}
        {quickAdd && (
          <TransactionForm
            budget={data.budget}
            moreAccounts={trackerNames(data.budget.savings)}
            trips={data.travel.trips}
            today={today}
            onClose={() => setQuickAdd(false)}
            onSave={(fields) => {
              planner.addTransaction(fields)
              setQuickAdd(false)
              setToast({ text: 'Added to Transactions', go: 'transactions' })
            }}
          />
        )}
        </PopupSafety>
        {toast && (
          <div className="app-toast" role="status" data-testid="app-toast">
            <span>{toast.text}</span>
            {toast.undo && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  toast.undo()
                  setToast(null)
                }}
              >
                Undo
              </button>
            )}
            {toast.go && shownView !== toast.go && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  selectView(toast.go)
                  setToast(null)
                }}
              >
                View
              </button>
            )}
          </div>
        )}
        {inBook ? (
          <Book
            place={placeOf(shownView, calendarMode, openPage)}
            projects={currentProject?.completed ? [...projects.active, currentProject] : projects.active}
            counts={counts}
            onGo={openPlace}
            onNew={() => setNewOpen((o) => !o)}
            newOpen={newOpen}
            onSearch={openDeskSearch}
            jarvis={jarvisButton('book')}
            syncStatus={<SyncStatus sync={sync} now={now} onOpenSettings={() => selectView('settings:devices')} />}
          />
        ) : (
          <SideNav
            view={shownView}
            onSelect={selectView}
            counts={counts}
            projects={projects}
            projectCounts={projectCounts}
            onNew={() => setNewOpen((o) => !o)}
            newOpen={newOpen}
            onNewProject={() => setProjectForm({})}
            syncStatus={<SyncStatus sync={sync} now={now} onOpenSettings={() => selectView('settings:devices')} />}
            search={<SearchBox open={paletteOpen} onOpen={openDeskSearch} />}
            jarvis={jarvisButton('side')}
          />
        )}
        <TabBar view={shownView} counts={counts} searching={Boolean(phoneSearch)} onSelect={selectView} onNew={() => setNewOpen(true)} newOpen={newOpen} />
        {!wide && !phoneSearch && jarvisButton('float')}
        {(inBook || phoneSearch) && <WakeSign closed={inBook} />}

        <main className={`main ${shownView === 'dashboard' ? 'is-dashboard' : ''} ${navItemOf(shownView) && !currentProject ? 'is-section' : ''} ${['planner', 'fincal'].includes(shownView) ? 'is-onepage' : ''} ${inBook && (['today', 'planner', 'fincal', 'budget', 'habits'].includes(shownView) || scrapAt(shownView, openPage)) ? 'is-book' : ''} ${inBook && scrapAt(shownView, openPage) ? 'is-scrap' : ''} ${inBook && ['budget', 'habits'].includes(shownView) ? `is-${shownView}` : ''} ${shownView === 'home' || onlyInBook ? 'is-own-page' : ''}`} data-section={(inBook && shownView === 'fincal' ? 'calendar' : sectionOf(shownView)) ?? undefined /* in the book both calendars are a ring binder */} data-chapter={(inBook && chapterIdOf(placeOf(shownView, calendarMode, openPage))) || undefined}>
          {!phoneSearch && <PageChips view={shownView} onSelect={selectView} />}
          {/* The views that share this page's entry, as tabs at the top of the page (Step 196). */}
          <header className={`desk-bar ${!inBook && pageTabs(shownView).length > 1 ? '' : 'is-empty'}`}>
            {!inBook && <PageTabs view={shownView} onSelect={selectView} counts={counts} calendarMode={calendarMode} onCalendarMode={openCalendarAs} />}
          </header>
          {planner.loadProblem && (
            <div className="notice tone-danger" role="alert">
              {planner.loadProblem}{' '}
              <button type="button" className="text-button" onClick={planner.dismissLoadProblem}>
                Dismiss
              </button>
            </div>
          )}
          <UpdateNotice app={app} />
          {planner.saveFailed && (
            <div className="save-failed" role="alert" data-testid="save-failed">
              <div>
                <b>Your last change wasn’t saved.</b>{' '}
                {planner.saveFailed === 'full' ? 'This browser’s storage is full. Download a backup now, then free up space.' : 'The browser couldn’t write it. Download a backup now, then try again.'}
              </div>
              <div className="save-failed-actions">
                <button
                  type="button"
                  className="button button-small save-failed-backup"
                  onClick={() => {
                    const when = new Date()
                    downloadFile(`premium-planner-backup-${todayKey(when)}.json`, toBackupText(data, when))
                  }}
                >
                  Download a backup
                </button>
                <button type="button" className="button button-small save-failed-retry" onClick={planner.retrySave}>
                  {planner.saveFailed === 'full' ? 'Free up space and save' : 'Try again'}
                </button>
              </div>
            </div>
          )}

          <PageSafety key={shownView} onHome={shownView === 'home' ? null : () => selectView('home')}>
          <Suspense fallback={<p className="page-loading" role="status">Loading…</p>}>
          {shownView === 'home' && (
            <LifeDashboard
              book={inBook ? { ...dataShown, budget: moneyBudget } : null}
              alerts={charges.alerts}
              alertActions={alertActions}
              tasks={data.tasks}
              habits={habitsShown}
              routines={data.routines}
              bills={data.bills}
              dates={datesShown}
              travel={data.travel}
              books={data.books}
              health={data.health}
              balancesDue={appMoney && needsCheckIn(data.budget, today) ? { age: balancesAge(data.budget, today) } : null}
              reviewReady={(() => {
                // Step 134: from Dec 15 to Jan 15, Home says the year in review is ready.
                const y = reviewReadyYear(today)
                if (!y) return null
                const r = reviewYear(data, y, today)
                if (!r.has) return null
                const bits = [r.money.has ? `${formatMoney(r.money.kept, { whole: true })} kept` : null, `${r.planner.tasksDone} ${r.planner.tasksDone === 1 ? 'task' : 'tasks'}`, `${r.growth.booksFinished} ${r.growth.booksFinished === 1 ? 'book' : 'books'}`]
                return { year: y, line: bits.filter(Boolean).join(' · ') }
              })()}
              budget={moneyBudget}
              paychecks={data.paychecks}
              onOpenDay={openDay}
              name={data.settings.name}
              now={now}
              onNavigate={selectView}
              onToggle={planner.toggleComplete}
              onEdit={itemProps.onEdit}
              onAdd={onAdd}
              onGoToSettings={() => setView('settings')}
              airforce={
                data.airforce?.start
                  ? (extra) => (
                      <ExtraSafety>
                        <Suspense fallback={null}>
                          <AirForceToday data={data.airforce} today={today} onChange={planner.updateAirforce} onToast={setToast} onOpenPage={() => selectView('airforce')} {...extra} />
                        </Suspense>
                      </ExtraSafety>
                    )
                  : null
              }
            />
          )}
          {shownView === 'plate' && <BookPlate name={data.settings.name} today={today} onGo={selectView} />}
          {shownView.startsWith('chapter:') && <BookChapter id={shownView.slice(8)} data={{ ...dataShown, budget: moneyBudget }} today={today} onGo={openPlace} onNewProject={() => setProjectForm({})} />}
          {shownView === 'dashboard' && (
            <DashboardView
              bills={data.bills}
              paychecks={data.paychecks}
              budget={moneyBudget}
              now={now}
              onNavigate={selectView}
              onAddTransaction={() => setQuickAdd(true)}
              onPayBill={payBill}
            />
          )}
          {shownView === 'search' && (
            <SearchView
              tasks={data.tasks}
              notes={data.notes}
              data={{ ...data, dates: datesShown, budget: moneyBudget }}
              onOpenNote={openNote}
              onOpenTransaction={openTransaction}
              onOpenPage={selectView}
              query={query}
              onQueryChange={setQuery}
              recent={recentSearches}
              onPickRecent={setQuery}
              categoryFilter={activeFilter}
              now={now}
              toolbar={toolbar}
              index={inBook ? <BookIndex projects={projects.active} onGo={openPlace} /> : null}
              {...itemProps}
            />
          )}
          {shownView === 'today' && (
            <TodayView
              tasks={visibleTasks}
              dates={datesShown}
              onOpenDates={() => selectView('dates')}
              habits={habitsShown}
              routines={data.routines}
              notes={data.notes}
              onOpenNote={openNote}
              onOpenHabits={() => selectView('habits')}
              onLogHabit={planner.logHabit}
              onToggleStep={planner.toggleRoutineStep}
              toolbar={toolbar}
              name={data.settings.name}
              now={now}
              onAdd={onAdd}
              onGoToSettings={() => setView('settings')}
              {...itemProps}
            />
          )}
          {shownView === 'upcoming' && (
            <UpcomingView tasks={datedTasks} inProjects={visibleTasks.length - datedTasks.length} onOpenProjects={() => selectView('projects')} trash={data.trash} onDeleteTasks={planner.deleteTasks} now={now} onAdd={onAdd} onOpenDay={openDay} onSetDate={planner.moveTask} toolbar={toolbar} {...planExtras} {...itemProps} onOpen={showTask} />
          )}
          {shownView === 'planner' && (
            <CalendarView
              key={addReq?.view === 'planner' ? addKey('planner') : (plannerDate ?? 'this-week')}
              startAdding={addReq?.view === 'planner'}
              calendar={data.calendar ?? null}
              calendarActions={calendarActions}
              initialDate={plannerDate}
              google={google}
              tasks={datedTasks}
              {...planExtras}
              onOpenDates={() => selectView('dates')}
              notes={data.notes}
              onOpenNote={openNote}
              categoryFilter={activeFilter}
              toolbar={toolbar}
              projects={data.projects}
              now={now}
              onAdd={onAdd}
              onMove={planner.moveTask}
              onReschedule={planner.rescheduleTask}
              request={calendarAsk}
              onShowing={setCalendarMode}
              habits={habitsShown}
              recipes={data.recipes}
              onLogHabit={planner.logHabit}
              onOpenPage={selectView}
              {...itemProps}
            />
          )}
          {shownView === 'fincal' && (
            <FinanceCalendarView
              now={now}
              money={{ budget: data.budget, bills: data.bills, paychecks: data.paychecks, tasks: data.tasks }}
              google={google}
              calendar={data.calendar ?? null}
              calendarActions={calendarActions}
              dates={datesShown}
              onAdd={onAdd}
              onToggle={itemProps.onToggle}
              onEdit={itemProps.onEdit}
            />
          )}
          {shownView === 'habits' && (
            <HabitsView
              key={addKey('habits')}
              startAdding={addReq?.view === 'habits' && (addReq.kind === 'routine' ? 'routine' : true)}
              habits={habitsShown}
              routines={data.routines}
              health={data.health}
              books={data.books}
              now={now}
              onNavigate={selectView}
              actions={{
                add: planner.addHabit,
                edit: planner.editHabit,
                log: planner.logHabit,
                archive: planner.toggleHabitArchived,
                move: planner.moveHabit,
                remove: planner.deleteHabit,
                addRoutine: planner.addRoutine,
                editRoutine: planner.editRoutine,
                toggleStep: planner.toggleRoutineStep,
                removeRoutine: planner.deleteRoutine,
              }}
            />
          )}
          {shownView === 'bills' && (
            <BillsView
              key={addKey('bills')}
              startAdding={addReq?.view === 'bills'}
              bills={data.bills}
              tasks={data.tasks}
              billsMoved={data.settings.billsMoved}
              found={charges.found}
              budgetCategories={data.budget.categories}
              paychecks={data.paychecks}
              onOpenPaychecks={() => selectView('paychecks')}
              now={now}
              actions={{
                add: planner.addBill,
                edit: planner.editBill,
                remove: planner.deleteBill,
                pay: payBill,
                undo: planner.undoBillPayment,
                move: planner.moveBills,
                addFound: (f) => {
                  planner.addBill(billFromFound(f, data.budget.categories, today))
                  setToast({ text: `Added ${f.name} to your subscriptions` })
                },
                dismissFound: (f) => dismissCharge(f.id, `OK, ${f.name} isn’t a subscription`),
              }}
            />
          )}
          {shownView === 'dates' && (
            <ImportantDatesView
              key={addKey('dates')}
              startAdding={addReq?.view === 'dates'}
              dates={datesShown}
              now={now}
              actions={{
                add: planner.addDate,
                edit: planner.editDate,
                remove: planner.deleteDate,
                done: planner.markDateDone,
                undo: planner.undoDateDone,
              }}
            />
          )}
          {shownView === 'notes' && (
            <NotesView
              key={noteToOpen ?? 'notes'}
              focusTitle={addReq?.view === 'notes'}
              notes={data.notes}
              now={now}
              initialId={noteToOpen}
              taskIds={new Set(data.tasks.map((t) => t.id))}
              actions={{
                add: planner.addNote,
                edit: planner.editNote,
                remove: planner.deleteNote,
                discard: planner.discardNote,
                makeTask: planner.makeTaskFromNote,
                openTask: (id) => {
                  const task = data.tasks.find((t) => t.id === id)
                  if (task) openTask(task)
                },
                openDay,
              }}
            />
          )}
          {shownView === 'paychecks' && (
            <PaychecksView
              paychecks={data.paychecks}
              savings={data.budget.savings}
              transactions={data.budget.transactions}
              appMode={data.settings.moneySource === 'app'}
              sheets={sheets}
              now={now}
              actions={{ editPaycheck: planner.editPaycheck, addPayLine: planner.addPayLine, editPayLine: planner.editPayLine, deletePayLine: planner.deletePayLine, planMonth: planner.planPayMonth, removeMonth: planner.removePayMonth, addPayLines: planner.addPayLines, setLeftoverRule: planner.setLeftoverRule }}
            />
          )}
          {shownView === 'transactions' && <DoubledNotice transactions={data.budget.transactions} onRemove={planner.removeDoubledTransactions} />}
          {shownView === 'transactions' && (
            <TransactionsView
              key={txToOpen?.n ?? 'page'}
              openId={txToOpen?.id ?? null}
              onlyShow={txToOpen?.only ?? null}
              onShowAll={() => setTxToOpen(null)}
              fromBudget={txToOpen?.budget ?? null}
              onBackToBudget={(month) => {
                selectView('budget')
                setBudgetJump(month)
              }}
              alerts={charges.alerts}
              alertActions={alertActions}
              budget={data.budget}
              settings={data.settings}
              today={today}
              actions={{ add: planner.addTransaction, edit: planner.editTransaction, remove: planner.deleteTransaction, addBank: planner.addBankTransactions }}
              moreAccounts={trackerNames(data.budget.savings)}
              trips={data.travel.trips}
            />
          )}
          {shownView === 'whichcard' && (
            <WhichCardView
              budget={moneyBudget}
              cardRewards={data.cardRewards}
              now={now}
              actions={{
                setRates: planner.setCardRates,
                markChecked: planner.markRatesChecked,
                setMatching: planner.setCardMatching,
                setRotation: appMoney ? planner.moneyPlans.setRotation : null,
                setCardRewards: appMoney ? planner.moneyPlans.setCardRewards : null,
              }}
            />
          )}
          {shownView === 'books' && (
            <BooksView
              key={addKey('books')}
              startAdding={addReq?.view === 'books'}
              page={openPage}
              pageTurn={pageTurn}
              onPage={openPlace}
              books={data.books}
              now={now}
              actions={{ add: planner.addBook, edit: planner.editBook, remove: planner.deleteBook, setGoal: planner.setBookGoal }}
            />
          )}
          {shownView === 'review' && <YearReviewView data={dataShown} now={now} today={today} update={planner.updateYearReviews} updateMoments={planner.updateMoments} deleteMoment={planner.deleteMoment} onNavigate={selectView} page={openPage} onPage={openPlace} />}
          {shownView === 'recipes' && (
            <RecipesView
              key={addKey('recipes')}
              startAdding={addReq?.view === 'recipes'}
              page={openPage}
              pageTurn={pageTurn}
              onPage={openPlace}
              recipes={data.recipes}
              today={today}
              actions={{
                add: planner.addRecipe,
                edit: planner.editRecipe,
                remove: planner.deleteRecipe,
                setCell: planner.setMealPlanCell,
                clearPlan: planner.clearMealPlan,
                addToGrocery: planner.addRecipesToGrocery,
                addGroceryItem: planner.addGroceryItem,
                toggleGrocery: planner.toggleGroceryItem,
                removeGrocery: planner.removeGroceryItem,
                clearGrocery: planner.clearGrocery,
              }}
            />
          )}
          {shownView === 'health' && (
            <HealthView
              key={addKey('health')}
              startAdding={addReq?.view === 'health'}
              page={openPage}
              onPage={openPlace}
              health={data.health}
              now={now}
              onNavigate={selectView}
              actions={{ save: planner.saveHealthDay, remove: planner.deleteHealthDay, setWorkoutDone: planner.setWorkoutDone }}
            />
          )}
          {shownView === 'airforce' && <AirForceView key={airforceAsk?.n} startOpen={airforceAsk?.id} data={data.airforce} trips={data.travel.trips} today={today} google={google} onChange={planner.updateAirforce} onToast={setToast} startTab={airforceTab} page={openPage} onPage={openPlace} />}
          {shownView === 'travel' && (
            <TravelView
              key={addKey('travel')}
              page={openPage}
              pageTurn={pageTurn}
              onPage={openPlace}
              onPlanOpen={setTripPlanOpen}
              startAdding={addReq?.view === 'travel'}
              travel={data.travel}
              transactions={data.budget.transactions}
              now={now}
              actions={{
                addTrip: planner.addTrip,
                editTrip: planner.editTrip,
                deleteTrip: planner.deleteTrip,
                linkSpending: planner.linkTripSpending,
                dismissSpending: planner.dismissTripSpending,
                toggleItem: planner.toggleBucketItem,
                toggleState: planner.toggleVisitedState,
                addCountry: planner.addVisitedCountry,
                removeCountry: planner.removeVisitedCountry,
                addStop: planner.addStop,
                editStop: planner.editStop,
                deleteStop: planner.deleteStop,
                addExperience: planner.addExperience,
                editExperience: planner.editExperience,
                deleteExperience: planner.deleteExperience,
                addTripToLog: planner.addTripToLog,
                changeAtlas: planner.changeAtlas,
              }}
              onOpenBucket={() => selectView('bucket')}
              google={google}
              name={data.settings.name}
            />
          )}
          {shownView === 'bucket' && (
            <BucketListView
              items={data.travel.bucket}
              now={now}
              actions={{
                addItem: planner.addBucketItem,
                editItem: planner.editBucketItem,
                toggleItem: planner.toggleBucketItem,
                deleteItem: planner.deleteBucketItem,
              }}
            />
          )}
          {shownView === 'budget' && (
            <BudgetView
              key={budgetJump ?? 'now'}
              initialMonth={budgetJump ?? undefined}
              onOpenYear={wideScreen() ? () => {
                setReportSpan('year')
                setView('report')
              } : undefined}
              budget={data.budget}
              bills={data.bills}
              now={now}
              sheets={sheets}
              onOpenTransactions={(month, category) => {
                selectView('transactions')
                setTxToOpen({ budget: { month, category }, n: Date.now() })
              }}
              onNavigate={selectView}
              onAddTransaction={() => setQuickAdd(true)}
              actions={{
                setPlanned: planner.setPlanned,
                addCategory: planner.addBudgetCategory,
                editCategory: planner.editBudgetCategory,
                deleteCategory: planner.deleteBudgetCategory,
                importTransactions: planner.importTransactions,
                importPlan: planner.importBudgetPlan,
              }}
            />
          )}
          {shownView === 'networth' && (
            <FinanceView
              budget={moneyBudget}
              sheets={sheets}
              now={now}
              page="networth"
              onOpenBudget={() => setView('budget')}
              accountActions={appMoney ? { add: planner.addAccount, edit: planner.editAccount, close: planner.closeAccount, checkIn: planner.checkInBalances } : null}
              planActions={appMoney ? planner.moneyPlans : null}
            />
          )}
          {shownView === 'savings' && (
            <FinanceView
              budget={moneyBudget}
              sheets={sheets}
              now={now}
              page="savings"
              onOpenBudget={() => setView('budget')}
              accountActions={appMoney ? { add: planner.addAccount, edit: planner.editAccount, close: planner.closeAccount, checkIn: planner.checkInBalances } : null}
              planActions={appMoney ? planner.moneyPlans : null}
            />
          )}
          {shownView === 'debt' && (
            <FinanceView
              budget={moneyBudget}
              sheets={sheets}
              now={now}
              page="debt"
              onOpenBudget={() => setView('budget')}
              accountActions={appMoney ? { add: planner.addAccount, edit: planner.editAccount, close: planner.closeAccount, checkIn: planner.checkInBalances } : null}
              planActions={appMoney ? planner.moneyPlans : null}
            />
          )}
          {shownView === 'investments' && (
            <FinanceView
              budget={moneyBudget}
              sheets={sheets}
              now={now}
              page="investments"
              name={data.settings.name}
              onOpenBudget={() => setView('budget')}
              accountActions={appMoney ? { add: planner.addAccount, edit: planner.editAccount, close: planner.closeAccount, checkIn: planner.checkInBalances } : null}
              planActions={appMoney ? planner.moneyPlans : null}
            />
          )}
          {shownView === 'report' && (
            <ReportView
              key={sheets.appMode ? 'app' : 'sheet'}
              report={data.budget.report}
              annual={data.budget.annual}
              sheets={sheets}
              now={now}
              onOpenBudget={() => setView('budget')}
              appBudget={sheets.appMode ? data.budget : null}
              sheetOff={Boolean(data.settings.sheetOffAt)}
              today={today}
              budget={data.budget}
              span={reportSpan}
              onSpan={setReportSpan}
              onOpenBudgetMonth={(key) => {
                setBudgetJump(key)
                setView('budget')
              }}
            />
          )}
          {shownView === 'vault' && (
            <VaultView vault={data.moneyVault} transactions={data.budget.transactions} today={today} onImport={() => selectView('settings:import')} onSetCategory={planner.setVaultCategory} />
          )}
          {shownView === 'cardplan' && (
            <CardPlanView
              data={{ ...data, budget: moneyBudget }}
              today={today}
              actions={{ change: planner.changeCardPlan, editBill: planner.editBill, addTask: planner.addTask, deleteTask: planner.deleteTask }}
              onOpen={selectView}
              onToast={setToast}
            />
          )}
          {shownView === 'close' && (
            <MonthCloseView
              data={data}
              today={today}
              onChange={planner.changeForClose}
              onPay={payBill}
              onEdit={{ save: planner.editTransaction, remove: planner.deleteTransaction, undoBill: planner.undoBillPayment }}
              onSee={alertActions.see}
              onCategory={(month, category) => {
                selectView('transactions')
                setTxToOpen({ budget: { month, category }, n: Date.now() })
              }}
              onTransactions={() => selectView('transactions')}
              onToast={setToast}
            />
          )}
          {shownView === 'completed' && (
            <CompletedView tasks={visibleTasks} now={now} toolbar={toolbar} {...itemProps} />
          )}
          {shownView === 'projects' && (
            <ProjectsView projects={data.projects} tasks={data.tasks} now={now} onOpen={(id) => setView(`project:${id}`)} onNew={() => setProjectForm({})} onEditTask={itemProps.onEdit} onToggle={itemProps.onToggle} onAddTask={(id) => setForm({ defaultProjectId: id })} />
          )}
          {currentProject && (
            <ProjectView
              key={currentProject.id}
              project={currentProject}
              tasks={visibleTasks}
              allTasks={data.tasks}
              projects={data.projects}
              onOpenProject={(id) => setView(`project:${id}`)}
              toolbar={toolbar}
              now={now}
              onAll={() => setView('projects')}
              onSetDate={planner.moveTask}
              onAdd={() => setForm({ defaultProjectId: currentProject.id })}
              onEditProject={() => setProjectForm({ project: currentProject })}
              onOpenSession={(task, choosing) => setSession({ id: task.id, choosing })}
              onPauseProject={(paused) => planner.pauseProject(currentProject.id, paused)}
              onAddNote={(note) => planner.addProjectNote(currentProject.id, note)}
              onEditNote={(id, text) => planner.editProjectNote(currentProject.id, id, text)}
              onToggleProjectComplete={() => planner.toggleProjectComplete(currentProject.id)}
              {...itemProps}
            />
          )}
          {shownView === 'settings' && (
            <SettingsView
              data={data}
              onUpdateSettings={planner.updateSettings}
              onReplaceAll={planner.restoreAll}
              importCopy={planner.importCopy}
              onUndoImport={planner.undoImport}
              onImportBills={planner.importBills}
              onImportDates={planner.importDates}
              onImportChores={planner.importChores}
              onImportProject={planner.importProject}
              onImportTravel={planner.importTravel}
              onImportVault={planner.importVault}
              onOpenVault={() => selectView('vault')}
              onImportBooks={planner.importBooks}
              onImportRecipes={planner.importRecipes}
              moneyGroup={
                <MoneySourceGroup
                  budget={data.budget}
                  paychecks={data.paychecks}
                  settings={data.settings}
                  sheets={sheets}
                  onUpdateSettings={planner.updateSettings}
                  backup={driveBackup}
                  onClearOld={planner.clearSheetCopies}
                  onBeforeCopy={() => planner.keepCopyBefore('Copy from spreadsheet')}
                />
              }
              driveBackupRows={(onRestore) => <DriveBackupRows settings={data.settings} backup={driveBackup} onUpdateSettings={planner.updateSettings} onRestore={onRestore} />}
              syncCard={<SyncCard sync={sync} now={now} />}
              syncOn={Boolean(sync.enabled)}
              openSection={settingsSection}
              onRestoreTrash={restoreTrash}
              trashRows={
                <TrashRows
                  data={data}
                  now={now}
                  onRestore={restoreTrash}
                  onEmpty={planner.emptyTrash}
                />
              }
              installCard={<InstallCard app={app} syncOn={Boolean(sync.enabled)} />}
              reminders={reminders}
              claudeRows={(onMessage) => <ClaudeRows data={data} claude={claude} now={now} onMessage={onMessage} />}
              claudeOn={claude.on}
              jarvisRows={<JarvisRows name={data.settings.name} memory={data.jarvisMemory ?? []} talks={data.jarvisTalks ?? []} calendar={calendarReach(google, data.calendar)} onForget={(ids) => planner.changeForJarvis((d) => forget(d, ids))} />}
              jarvisOn={jarvis.on}
              workoutCard={
                <WorkoutSettingsCard
                  workout={data.health.workout}
                  actions={{ setEnabled: planner.setWorkoutEnabled, setDay: planner.setWorkoutDay, importPlan: planner.importWorkout }}
                />
              }
              categoryActions={{
                add: planner.addCategory,
                edit: planner.editCategory,
                move: planner.moveCategory,
                remove: planner.deleteCategory,
              }}
            />
          )}
          </Suspense>
          </PageSafety>
        </main>

        <PopupSafety
          onClose={() => {
            setForm(null)
            setToDelete(null)
            setProjectForm(null)
            setProjectToDelete(null)
            setSession(null)
            setOverview(null)
            if (sync.choice) sync.decideLater()
          }}
        >
        {form && (
          <TaskForm
            key={form.task?.id ?? 'new'}
            task={form.task}
            defaultTitle={form.defaultTitle}
            defaultDueDate={form.defaultDueDate}
            defaultTime={form.defaultTime}
            defaultCategory={form.defaultCategory}
            defaultProjectId={form.defaultProjectId}
            projects={data.projects}
            onClose={() => setForm(null)}
            onSave={(fields) => {
              if (form.task) planner.editTask(form.task.id, fields)
              else planner.addTask(fields)
              setForm(null)
            }}
            onDelete={() => {
              setToDelete(form.task)
              setForm(null)
            }}
          />
        )}

        {seenTask && (
          <TaskOverview
            key={seenTask.id}
            task={seenTask}
            project={projectsById[seenTask.projectId]}
            today={today}
            onClose={() => setOverview(null)}
            onToggleStep={(id) => planner.toggleSubtask(seenTask.id, id)}
            onEdit={() => {
              setOverview(null)
              setForm({ task: seenTask })
            }}
            onDelete={() => {
              setOverview(null)
              setToDelete(seenTask)
            }}
            onDone={() => {
              setOverview(null)
              planner.toggleComplete(seenTask.id)
              setToast({ text: `“${seenTask.title}” is done`, undo: () => planner.toggleComplete(seenTask.id) })
            }}
          />
        )}

        {sessionTask && (
          <SessionWindow
            key={sessionTask.id}
            task={sessionTask}
            project={projectsById[sessionTask.projectId]}
            tasks={data.tasks}
            today={today}
            choosing={session.choosing}
            onClose={() => setSession(null)}
            onToggleStep={(id) => workOn(() => planner.toggleSubtask(sessionTask.id, id))}
            onSchedule={(day, time) => planner.scheduleSession(sessionTask.id, day, time)}
            onEdit={(note) => {
              noteSession(note)
              setSession(null)
              setForm({ task: sessionTask })
            }}
            onPause={(note) => {
              noteSession(note)
              workOn(() => planner.setStatus(sessionTask.id, 'in-progress'))
              setSession(null)
              setToast({ text: 'Saved. Pick it up again whenever you like.' })
            }}
            onFinish={(note) => {
              noteSession(note)
              workOn(() => planner.toggleComplete(sessionTask.id))
              setSession(null)
              setToast({ text: `“${sessionTask.title}” is finished`, undo: () => planner.toggleComplete(sessionTask.id) })
            }}
          />
        )}

        {sync.choice && (
          <SyncChoiceDialog choice={sync.choice} localData={data} onChoose={sync.resolveChoice} onLater={sync.decideLater} />
        )}

        {toDelete && (
          <ConfirmDialog
            title="Delete task?"
            message={
              toDelete.repeat && !toDelete.completed
                ? `"${toDelete.title}" repeats. Deleting it also stops all the times after this one. To skip only this one, change its date instead.`
                : `"${toDelete.title}" will be deleted. You can get it back from Settings → Trash for 30 days.`
            }
            onCancel={() => setToDelete(null)}
            onConfirm={() => {
              planner.deleteTask(toDelete.id)
              setToDelete(null)
            }}
          />
        )}

        {projectForm && (
          <ProjectForm
            project={projectForm.project}
            existingNames={data.projects.map((p) => p.name)}
            projects={data.projects}
            tasks={data.tasks}
            onClose={() => setProjectForm(null)}
            onSave={(fields, sessions) => {
              if (projectForm.project) planner.editProject(projectForm.project.id, fields)
              else {
                const created = planner.addProject(fields, sessions)
                setView(`project:${created.id}`)
              }
              setProjectForm(null)
            }}
            onDelete={() => {
              setProjectToDelete(projectForm.project)
              setProjectForm(null)
            }}
          />
        )}

        {projectToDelete &&
          (() => {
            const its = data.tasks.filter((t) => t.projectId === projectToDelete.id)
            const open = its.filter(isOpen).length
            const count = (n, kind) => `${n} ${kind}${n === 1 ? 'task' : 'tasks'}`
            const done = (remove) => () => {
              remove(projectToDelete.id)
              setProjectToDelete(null)
              setView('projects')
            }
            // Step 294: open tasks can go with it, so that they don't stay behind on the Agenda.
            const message = open
              ? `"${projectToDelete.name}" will be deleted. Delete its ${count(open, 'open ')} too, or keep ${open === 1 ? 'it' : 'them'} without a project?${
                  its.length > open ? ` Its ${count(its.length - open, 'finished ')} will be kept.` : ''
                } You can get what you delete back from Settings → Trash for 30 days.`
              : `"${projectToDelete.name}" will be deleted. ${its.length ? `Its ${count(its.length, '')} will be kept and moved to "No project".` : 'It has no tasks.'}`
            return (
              <ConfirmDialog
                title="Delete project?"
                message={message}
                confirmLabel={open ? 'Delete tasks too' : 'Delete project'}
                other={open ? { label: open === 1 ? 'Keep the task' : 'Keep tasks', onClick: done(planner.deleteProject) } : null}
                onCancel={() => setProjectToDelete(null)}
                onConfirm={done(open ? planner.deleteProjectAndTasks : planner.deleteProject)}
              />
            )
          })()}
        </PopupSafety>
      </div>
    </CategoriesContext.Provider>
  )
}
