// Step 153 (design D186): the computer's navy top bar. Home · Wealth · Planner · Life · Learning,
// each section opening a menu of its pages, and a row of the section's pages under the bar.
// Built from GROUPS (navGroups.js), which the phone's hubs also use, so both stay in step.

import { GROUPS } from './navGroups'

const items = Object.fromEntries(GROUPS.flatMap((g) => g.items).map((i) => [i.id, i]))
const pick = (ids, short = {}) => ids.map((id) => ({ ...items[id], short: short[id] ?? items[id].label }))

export const SECTIONS = [
  {
    id: 'wealth',
    title: 'Wealth',
    pages: pick(['dashboard', 'safe', 'budget', 'transactions', 'bills', 'paychecks', 'networth', 'savings', 'debt', 'investments', 'whichcard', 'fincal', 'report'], {
      dashboard: 'Overview',
      networth: 'Net worth',
      savings: 'Savings',
      debt: 'Debt',
      investments: 'Investments',
      fincal: 'Calendar',
      report: 'Report',
    }),
  },
  {
    id: 'planner',
    title: 'Planner',
    pages: pick(['today', 'upcoming', 'planner', 'projects', 'habits', 'dates', 'completed', 'notes'], { habits: 'Habits', dates: 'Dates' }),
  },
  {
    id: 'life',
    title: 'Life',
    pages: pick(['travel', 'bucket', 'books', 'recipes', 'health', 'review']),
  },
]

/** The top-bar section a view belongs to: 'home' | 'wealth' | 'planner' | 'life' | 'learning' | null. */
export function sectionOf(view) {
  if (!view || view === 'home') return 'home'
  if (view === 'learning') return 'learning'
  if (view.startsWith('project:')) return 'planner'
  if (view.startsWith('finance')) return 'wealth' // Step 164: Other Financials is phone-only, but still a Wealth page
  const id = view.split(':')[0]
  return SECTIONS.find((s) => s.pages.some((p) => p.id === id))?.id ?? null
}
