// Step 201: the app's navigation, on the computer and (Step 206) the phone.
// The computer: One sidebar that is always in view:
// Home and the Calendar, then Wealth, Planner and Life with every page one click away, and Settings at the foot.
// Pages that used to be separate menu entries now sit together: a sidebar entry can hold a few
// views, shown as a row of tabs at the top of the page (Bills & income, Net worth, Reports, Today, Calendar, Travel).

import { BookIcon, CalendarIcon, CardIcon, ChecklistIcon, FlagIcon, GaugeIcon, HeartPulseIcon, NoteIcon, PencilIcon, PlaneIcon, ReceiptIcon, RecipeIcon, StarDateIcon, SunIcon, TargetIcon, TrendIcon, WalletIcon, WingsIcon } from './Icons'

const tabs = (...pairs) => pairs.map(([id, label]) => ({ id, label }))

export const NAV = [
  // The Calendar sits on its own under Home, in no section (Step 234). The one for money is a page under Wealth (Step 296).
  {
    id: 'calendar',
    title: 'Calendar',
    alone: true,
    items: [{ id: 'planner', label: 'Calendar', Icon: CalendarIcon, tabs: tabs(['planner', 'Calendar'], ['upcoming', 'Agenda'], ['dates', 'Dates']) }],
  },
  {
    id: 'wealth',
    title: 'Wealth',
    items: [
      { id: 'dashboard', label: 'Overview', Icon: GaugeIcon },
      { id: 'budget', label: 'Budget', Icon: WalletIcon, WingsIcon },
      { id: 'transactions', label: 'Transactions', Icon: ChecklistIcon },
      { id: 'bills', label: 'Bills & income', short: 'Bills', Icon: ReceiptIcon, tabs: tabs(['bills', 'Bills'], ['paychecks', 'Paychecks']) },
      { id: 'fincal', label: 'Finance calendar', Icon: CalendarIcon },
      { id: 'networth', label: 'Net worth', Icon: TrendIcon, tabs: tabs(['networth', 'Accounts'], ['savings', 'Goals'], ['debt', 'Debt'], ['investments', 'Investments']) },
      { id: 'whichcard', label: 'Cards', Icon: CardIcon, tabs: tabs(['whichcard', 'Card guide'], ['cardplan', 'Card plan']) },
      { id: 'report', label: 'Reports', Icon: NoteIcon, tabs: tabs(['report', 'Reports'], ['vault', 'Money Vault'], ['close', 'Month close']) },
    ],
  },
  {
    id: 'planner',
    title: 'Planner',
    items: [
      { id: 'today', label: 'Today', Icon: SunIcon, tabs: tabs(['today', 'To do'], ['completed', 'Done']) },
      { id: 'projects', label: 'Projects', Icon: FlagIcon },
      { id: 'habits', label: 'Habits', Icon: TargetIcon },
      { id: 'notes', label: 'Notes', Icon: PencilIcon },
    ],
  },
  {
    id: 'life',
    title: 'Life',
    items: [
      { id: 'travel', label: 'Travel', Icon: PlaneIcon, tabs: tabs(['travel', 'Travel'], ['bucket', 'Someday']) },
      { id: 'books', label: 'Books', Icon: BookIcon },
      { id: 'recipes', label: 'Recipes', Icon: RecipeIcon },
      { id: 'health', label: 'Health', Icon: HeartPulseIcon },
      { id: 'airforce', label: 'Air Force', Icon: WingsIcon },
      { id: 'review', label: 'Year in review', short: 'Year', Icon: StarDateIcon },
    ],
  },
]

const ITEMS = NAV.flatMap((g) => g.items.map((item) => ({ ...item, group: g })))

/** The plain page id of a view: 'project:abc' is 'projects', 'settings:data' is 'settings'. */
const pageOf = (view) => (!view ? 'home' : view.startsWith('project:') ? 'projects' : view.split(':')[0])

/** The sidebar entry a view sits under (null for Home, Search and Settings). */
export function navItemOf(view) {
  const id = pageOf(view)
  return ITEMS.find((item) => item.id === id || item.tabs?.some((t) => t.id === id)) ?? null
}

/** The tabs to show at the top of a page: the views that share its sidebar entry (none for a page on its own). */
export function pageTabs(view) {
  return navItemOf(view)?.tabs ?? []
}

/** 'home' | 'calendar' | 'wealth' | 'planner' | 'life' | 'settings' | null (Search). */
export function sectionOf(view) {
  const id = pageOf(view)
  if (id === 'home') return 'home'
  if (id === 'settings') return 'settings'
  return navItemOf(view)?.group.id ?? null
}

/** The number shown beside a sidebar entry: what is waiting on its first view (today's tasks, dates to note…). */
export function navCount(item, counts) {
  return counts?.[item.id] ?? 0
}
