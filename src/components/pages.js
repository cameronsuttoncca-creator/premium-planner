// Every page and tab in the sidebar's map, for "Search or jump to" and JARVIS; the extra words are the
// names pages used to have.

import { pageDestinations } from '../lib/search'
import { NAV } from './nav'

export const PAGES = pageDestinations(NAV, {
  alias: {
    dashboard: 'wealth',
    savings: 'savings',
    whichcard: 'guide which',
    report: 'monthly',
    completed: 'completed finished',
    planner: 'planner week month schedule',
    fincal: 'financial finances money',
    dates: 'important birthdays',
    upcoming: 'upcoming',
    habits: 'routines',
    travel: 'trips places journal experiences map globe atlas',
    bucket: 'bucket list',
    books: 'reading',
    recipes: 'groceries cooking meals',
  },
})
