// Step 242: the Heirloom, the whole app as one book (the Journal look on a computer). This file is the book's map:
// its nine chapters, the page each part of the app is on, and the order the pages turn in.
// A page's number never changes (your projects count on from 210, by name). Every opening is two pages, so most pages also own the number after theirs.
// A `place` is where the book lies open: a view ('budget', 'project:abc'), 'plate', 'chapter:money', one of the
// Calendar's drawings ('planner@week'), or a later page of a view that has more than one ('recipes@plan', Step 245).

export const CHAPTERS = [
  {
    id: 'days', n: 100, title: 'The Days', short: 'Days', word: 'one', note: 'Everything with a date on it.',
    pages: [
      { place: 'today', n: 101, label: 'Today' },
      { place: 'planner@week', n: 103, label: 'Week' },
      { place: 'planner@hours', n: 104, label: 'Hours' },
      { place: 'planner@month', n: 105, label: 'Month' },
      { place: 'upcoming', n: 107, label: 'Agenda' },
      { place: 'dates', n: 108, label: 'Dates' },
      { place: 'completed', n: 109, label: 'Done' },
      { place: 'fincal', n: 111, label: 'Finance calendar' },
    ],
  },
  {
    id: 'plan', n: 200, title: 'The Plan', short: 'Plan', word: 'two', note: 'What you are building, and what you do every day.',
    pages: [
      { place: 'projects', n: 201, label: 'Projects' },
      { place: 'habits', n: 202, label: 'Habits' },
      { place: 'notes', n: 204, label: 'Notes' },
    ],
  },
  {
    id: 'money', n: 300, title: 'Money', short: 'Money', word: 'three', note: 'What comes in, what goes out, what stays.',
    pages: [
      { place: 'dashboard', n: 301, label: 'Overview' },
      { place: 'budget', n: 302, label: 'Budget' },
      { place: 'transactions', n: 303, label: 'Transactions' },
      { place: 'bills', n: 304, label: 'Bills' },
      { place: 'paychecks', n: 305, label: 'Paychecks' },
      { place: 'networth', n: 306, label: 'Net worth' },
      { place: 'savings', n: 307, label: 'Goals' },
      { place: 'debt', n: 308, label: 'Debt' },
      { place: 'investments', n: 309, label: 'Investments' },
      { place: 'whichcard', n: 310, label: 'Cards' },
      { place: 'report', n: 311, label: 'Reports' },
      { place: 'vault', n: 313, label: 'Vault' },
      { place: 'close', n: 315, label: 'Month close' },
      { place: 'cardplan', n: 317, label: 'Card plan' },
    ],
  },
  {
    id: 'travels', n: 400, title: 'Travels', short: 'Travels', word: 'four', note: 'Where you have been, and where to next.',
    pages: [
      { place: 'travel', n: 401, label: 'Trips' },
      { place: 'travel@journal', n: 402, label: 'Journal' },
      { place: 'travel@places', n: 404, label: 'Places' },
      { place: 'bucket', n: 406, label: 'Someday' },
      { place: 'travel@map', n: 408, label: 'Map' },
      { place: 'travel@next', n: 410, label: 'Next trip' },
      { place: 'travel@days', n: 412, label: 'Day by day' },
    ],
  },
  { id: 'library', n: 500, title: 'The Library', short: 'Library', word: 'five', note: 'Every book, and what stayed with you.', pages: [{ place: 'books', n: 501, label: 'Books' }, { place: 'books@all', n: 503, label: 'All books' }] },
  {
    id: 'kitchen', n: 600, title: 'The Kitchen', short: 'Kitchen', word: 'six', note: 'What is for supper, and what to buy.',
    pages: [
      // A page for every kind of recipe (Step 251).
      { place: 'recipes', n: 601, label: 'Breakfast' },
      { place: 'recipes@lunch', n: 603, label: 'Lunch' },
      { place: 'recipes@dinner', n: 605, label: 'Dinner' },
      { place: 'recipes@snacks', n: 607, label: 'Snacks' },
      { place: 'recipes@sides', n: 609, label: 'Sides' },
      { place: 'recipes@mealprep', n: 611, label: 'Meal prep' },
      { place: 'recipes@favorite', n: 613, label: 'Favourites' },
      { place: 'recipes@plan', n: 615, label: 'Meal plan' },
      { place: 'recipes@grocery', n: 617, label: 'Groceries' },
    ],
  },
  { id: 'health', n: 700, title: 'Health', short: 'Health', word: 'seven', note: 'Sleep, strength and the long run.', pages: [{ place: 'health', n: 701, label: 'Health' }, { place: 'health@log', n: 703, label: 'Workouts' }] },
  { id: 'airforce', n: 800, title: 'Air Force', short: 'Air Force', word: 'eight', note: 'Study, train, repeat.', pages: [{ place: 'airforce', n: 801, label: 'Study calendar' }, { place: 'airforce@study', n: 803, label: 'Study' }, { place: 'airforce@cards', n: 805, label: 'Flashcards' }, { place: 'airforce@fitness', n: 807, label: 'Fitness' }, { place: 'airforce@jobs', n: 809, label: 'Jobs' }] },
  { id: 'year', n: 900, title: 'The Year', short: 'Year', word: 'nine', note: 'The whole volume, looking back.', pages: [{ place: 'review', n: 901, label: 'Year in review' }, { place: 'review@timeline', n: 903, label: 'Timeline' }] },
]

const FRONT = [
  { place: 'plate', n: 0, label: 'Front endpaper' },
  { place: 'home', n: 1, label: 'Contents' },
]
const BACK = [
  { place: 'search', n: 970, label: 'Index' },
  { place: 'settings', n: 990, label: 'Settings' },
]
const FIRST_PROJECT = 210

/** Every opening of the book, in the order they turn: { place, n, label, chapter }. Your projects each have their own. */
export function bookPages(projects = []) {
  const own = projects.slice(0, 300 - FIRST_PROJECT).map((p, i) => ({ place: `project:${p.id}`, n: FIRST_PROJECT + i, label: p.name }))
  return [
    ...FRONT,
    ...CHAPTERS.flatMap((c) => [
      { place: `chapter:${c.id}`, n: c.n, label: c.title, chapter: c.id },
      ...[...c.pages, ...(c.id === 'plan' ? own : [])].map((p) => ({ ...p, chapter: c.id })),
    ]),
    ...BACK,
  ]
}

/** Where the book lies open, from the app's view, the Calendar's drawing and the page of that view: 'planner' + 'week' is 'planner@week'. */
export function placeOf(view, calendarMode = 'month', page = '') {
  const id = view.startsWith('project:') || view.startsWith('chapter:') ? view : view.split(':')[0]
  return id === 'planner' ? `planner@${calendarMode}` : page ? `${id}@${page}` : id
}

export const pageAt = (pages, place) => pages.find((p) => p.place === place) ?? null
export const chapterOf = (page) => CHAPTERS.find((c) => c.id === page?.chapter) ?? null

/** The openings before and after this one (null at either end of the book). */
export function around(pages, place) {
  const i = pages.findIndex((p) => p.place === place)
  return { back: i > 0 ? pages[i - 1] : null, next: i >= 0 && i < pages.length - 1 ? pages[i + 1] : null }
}

/** Is `to` further on in the book than `from`? (Which way the leaf turns.) */
export function isForward(pages, from, to) {
  const at = (place) => pages.findIndex((p) => p.place === place)
  return at(to) >= at(from)
}

/** The opening that shows page `text`: that page, or the last one before it ("106" is on the month's opening, 105). */
export function findPage(pages, text) {
  const n = /^\s*\d{1,3}\s*$/.test(text ?? '') ? Number(text) : NaN
  if (Number.isNaN(n)) return null
  const chapter = Math.floor(n / 100)
  const near = pages.filter((p) => p.n <= n && Math.floor(p.n / 100) === chapter)
  return near.reduce((best, p) => (!best || p.n > best.n ? p : best), null)
}

/** Roman numbers for the front of the book, plain ones after it. The endpaper has none. */
export const pageNumber = (page) => (!page || page.n === 0 ? '' : page.n === 1 ? 'i' : String(page.n))

/** The chapter a place is in ('money'), for its own paper; null at the front and the back of the book. */
export function chapterIdOf(place) {
  if (place.startsWith('project:')) return 'plan'
  return CHAPTERS.find((c) => place === `chapter:${c.id}` || c.pages.some((p) => p.place === place))?.id ?? null
}

// Things people look for by another name than their page's.
const ALSO = { Accounts: 'networth', 'Air Force': 'airforce', Backups: 'settings', Birthdays: 'dates', 'Daily log': 'health@log', Experiences: 'travel@journal', Itinerary: 'travel@days', 'Older years of money': 'vault', Paydays: 'paychecks', Recipes: 'recipes', Routines: 'habits', Savings: 'savings', Sleep: 'health', Subscriptions: 'bills', Tasks: 'today', 'Trip journal': 'travel@journal', Trash: 'settings' }

/** The index at the back of the book: every page and those other names, by the alphabet: [{ label, place, n }]. */
export function bookIndex(projects = []) {
  const pages = bookPages(projects).filter((p) => p.n > 1 && !p.place.startsWith('chapter:') && p.place !== 'search')
  const also = Object.entries(ALSO).map(([label, place]) => ({ label, place, n: pageAt(pages, place).n }))
  return [...pages.map(({ label, place, n }) => ({ label, place, n })), ...also].sort((a, b) => a.label.localeCompare(b.label))
}

/** The pages that may carry on overleaf. None since Step 254, when the timeline became one opening too. */
export const LEAVES = []
