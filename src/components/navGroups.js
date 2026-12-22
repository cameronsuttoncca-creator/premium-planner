// The app's pages, grouped Money, Planner and Life: used by the sidebar on a computer and by the
// phone's section hubs (Step 92).

import { BookIcon, StudyIcon, CardIcon, ChecklistIcon, RecipeIcon, FlagIcon, ArchiveIcon, CalendarIcon, MoneyCalendarIcon, GaugeIcon, GearIcon, GridIcon, HeartPulseIcon, PlaneIcon, NoteIcon, PaycheckIcon, PencilIcon, ReceiptIcon, StarDateIcon, SunIcon, TargetIcon, TrendIcon, WalletIcon } from './Icons'

// Step 51: grouped like the Dashboard design: Money, Planner, Life (Settings is in Life).
// Step 66: the Dashboard is now the Financial Dashboard, first under Money.
// Step 155: renamed Wealth overview (design OV1).
// Step 67: a Planner & Life Dashboard ("home") takes the top spot, above the groups.
// Step 68: the Bucket List has its own page under Life.
// Step 85: Paychecks under Money, after Bills.
// Step 100: "Which card?" under Money, after Paychecks.
// Step 102: Transactions under Money, after Budget.
// Step 134: Year in review under Life, after Learning.
export const GROUPS = [
  {
    title: 'Money',
    items: [
      { id: 'dashboard', label: 'Wealth overview', Icon: GaugeIcon },
      { id: 'safe', label: 'Safe to spend', Icon: GaugeIcon }, // Step 182
      { id: 'budget', label: 'Budget', Icon: WalletIcon },
      { id: 'transactions', label: 'Transactions', Icon: ChecklistIcon },
      { id: 'bills', label: 'Bills', Icon: ReceiptIcon },
      { id: 'paychecks', label: 'Paychecks', Icon: PaycheckIcon },
      { id: 'networth', label: 'Net worth & accounts', Icon: TrendIcon }, // Step 160 (NW1)
      { id: 'savings', label: 'Savings & goals', Icon: TargetIcon }, // Step 161 (SG1)
      { id: 'debt', label: 'Debt', Icon: FlagIcon }, // Step 162 (DB1)
      { id: 'investments', label: 'Investments', Icon: TrendIcon }, // Step 163 (IN1)
      { id: 'whichcard', label: 'Card Guide', Icon: CardIcon },
      { id: 'fincal', label: 'Financial Calendar', Icon: MoneyCalendarIcon },
      { id: 'finance', label: 'Other Financials', Icon: TrendIcon },
      { id: 'report', label: 'Monthly Report', Icon: NoteIcon },
    ],
  },
  {
    title: 'Planner',
    items: [
      { id: 'today', label: 'Today', Icon: SunIcon },
      { id: 'upcoming', label: 'Upcoming', Icon: CalendarIcon },
      { id: 'planner', label: 'Planner', Icon: GridIcon },
      { id: 'projects', label: 'Projects', Icon: FlagIcon }, // Step 177 (PJ1)
      { id: 'habits', label: 'Habits & Routines', Icon: TargetIcon },
      { id: 'dates', label: 'Important Dates', Icon: StarDateIcon },
      { id: 'completed', label: 'Completed', Icon: ArchiveIcon },
      { id: 'notes', label: 'Notes', Icon: PencilIcon },
    ],
  },
  {
    title: 'Life',
    items: [
      { id: 'health', label: 'Health', Icon: HeartPulseIcon },
      { id: 'travel', label: 'Travel', Icon: PlaneIcon },
      { id: 'bucket', label: 'Bucket List', Icon: FlagIcon },
      { id: 'books', label: 'Books', Icon: BookIcon },
      { id: 'recipes', label: 'Recipes', Icon: RecipeIcon },
      { id: 'learning', label: 'Learning', Icon: StudyIcon },
      { id: 'review', label: 'Year in review', Icon: StarDateIcon },
      { id: 'settings', label: 'Settings', Icon: GearIcon },
    ],
  },
]
