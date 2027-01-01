// Saving and loading data in the browser's built-in storage ("localStorage"),
// plus turning data into a backup file and back.

import { fasterPace, withOldStudies } from './airforce'
import { normalizeFromClaude } from './claudeNotes'
import { normalizeMemory, normalizeTalks } from './jarvis/memory'
import { normalizeReminders } from './reminders'
import { normalizeTrash } from './trash'
import { DARK_FROM, DARK_UNTIL, DEFAULT_LOOK, LOOKS, clockTime } from './look'
import { normalizeYearReviews } from './yearReview'
import { normalizeMoments } from './lifeTimeline'
import { REPLACED_COPY_KEY, bigStore } from './bigStore'
import { normalizeDashLayout } from './dashLayout'
import { normalizeTask } from './tasks'
import { migrateToProjects, normalizeProject, starterProjects } from './projects'
import { normalizeCategories, resolveDefaultCategory } from './categories'
import { migrateStudyHabits, normalizeHabit } from './habits'
import { normalizeRoutine } from './routines'
import { normalizeBudget } from './budget'
import { normalizeVault } from './moneyVault'
import { normalizeBill } from './bills'
import { normalizeDate } from './importantDates'
import { normalizeHealth } from './health'
import { normalizeTravel } from './travel'
import { normalizeNote } from './notes'
import { normalizeBooks } from './books'
import { normalizeCalendar } from './calendarEvents'
import { normalizeRecipes } from './recipes'
import { normalizeCardRewards } from './cardRewards'
import { normalizePaychecks } from './paychecks'

// Step 124: the data and its safety copies live in the big store (IndexedDB), see lib/bigStore.js.
export const STORAGE_KEY = 'premium-planner:data'
const RESCUE_KEY = 'premium-planner:unreadable-copy'
const PRE_UPGRADE_KEY = 'premium-planner:copy-before-upgrade-v'
// Version history: 1 = tasks only; 2 = adds projects; 3 = categories editable in Settings;
// 4 = habits & routines; 5 = budget; 6 = bills separate from tasks; 7 = subscriptions on bills;
// 8 = important dates; 9 = health log and workout routine; 10 = travel (trips, bucket list, places).
// 16 = notes (Step 80). 17 = books (Step 84). 18 = paychecks (Step 85). 19 = trip itineraries (Step 86).
// 20 = the trip plan holds the trip's details; costs and activities can be booked (Step 88).
// 21 = books can have an ISBN for their cover (Step 90). 22 = recipes, meal plan and grocery list (Step 91).
// 23 = your card reward rates and this quarter's 5% categories (Step 100).
// 24 = transactions have an id and say where they came from; remembered bank file layouts (Step 102).
// 25 = the Study page: subjects, decks and flashcards (Step 109).
// 26 = the Learning & Education Center, Stage 2: subject library, topics, sessions (Step 110).
// 27 = Learning center Stage 3: reading library (sources, chapters, reading log) and study notes (Step 111).
// 28 = Learning center Stage 4a: flashcards with spaced repetition (Step 112).
// 29 = Learning center Stage 4b: question bank, saved exams, attempts and results (Step 113).
// 30 = the old Study page's data is dropped; the Learning center replaced it (Step 123). The copy
//      saved before the upgrade still holds it.
// 31 = Travel Log: the places you've been (stops) and your experiences, on Travel (Step 131).
// 32 = Learning center: timelines (eras, events) and family trees on a subject (Step 132).
// 33 = Learning center: picture and diagram flashcards, picture blocks in study notes (learning.images, Step 133).
// 34 = Year in review: your reflection for each year (yearReviews, Step 134).
// 35 = Life timeline: moments you add yourself (moments, Step 135).
//      (Still 35: the Learning section was removed; data.learning is no longer made for new plans,
//      and is carried along untouched where it exists.)
// 36 = nothing new to upgrade: raised so an app from before Step 207 stops and asks to be updated
//      instead of dropping fields it doesn't know. Raise it whenever a saved field is added (Step 207).
// 37 = reminders while the app is closed: your choices and the key their words are locked with (settings.reminders, Step 208).
// 38 = the look can follow the device or a schedule (settings.look, darkFrom, darkUntil, Step 209).
// 39 = account balances follow transactions: each account keeps what its balance starts from (accounts.list[].start, was, Step 210).
// 40 = charge alerts: the ones you've dealt with (budget.chargesOk, Step 212).
// 41 = the trash: what you deleted in the last 30 days (trash, Step 214).
// 42 = the day a task or project was finished (tasks[].closedOn, projects[].completedOn, Step 216).
// 43 = a project's ASVAB study section (projects[].study, Step 217).
// 44 = balances in the morning summary (settings.reminders.balances); the 5% categories are gone from Which card? (Step 222).
// 45 = a trip's hotel can have its own dates (itinerary.hotelFrom, hotelTo, Step 223).
// 46 = the Air Force page (airforce, Step 225); a project's study section moves into it.
// 47 = checklists on study assignments, and a faster study pace (Step 226).
// 48 = the study plan goes chapter by chapter (Step 227); older work is carried over when the page is used.
// 49 = a book can have a cover picture you chose (books.items[].cover, Step 231).
// 50 = your own calendar events and their categories (calendar, Step 232).
// 51 = what you put into an investment is for one year (moneyPlans.invest[id].year, Step 258).
// 52 = a trip day by day: ports and times, spending, packing and a journal (travel.trips[].voyage, Step 261).
// 53 = the Money Vault: older years of money, and the categories you changed there (moneyVault, Step 262).
// 54 = the Job matcher's choices on the Air Force page (airforce.jobs, Step 263).
// 55 = letting Claude use the planner: the switch and what it changed (settings.claude, fromClaude, Step 265).
// 56 = what you asked JARVIS to remember (jarvisMemory, Step 274).
// 57 = nothing of its own. A page since removed (Step 278) used it, and saved data must never go back a number.
// 58 = a book's genre and length, and the ones you don't want suggested (books.items[].genre, pages, skip, Step 282).
// 59 = closing a month: your answers, your bank's balances and the month as it was (budget.closes, Step 284).
// 60 = what JARVIS picked up by himself, and what you talked about (jarvisMemory[].learned and about, jarvisTalks, Step 285).
// 61 = the Card plan: which cards to carry, their small bills and reminders, and what a place counts as (cardRewards.plan, places, Step 286).
// 62 = Travel's Map: where your trips start from, and places you put on it by hand (travel.atlas, Step 289).
// 63 = projects at your own pace: ownPace, paused, startedOn and dated notes on a project (Step 290).
// 64 = a trip's cost is something to book or only a budget (travel.trips[].costs[].kind, Step 292).
export const SCHEMA_VERSION = 64

export function emptyData() {
  return {
    version: SCHEMA_VERSION,
    settings: { name: '', lastBackupAt: null, defaultCategory: 'personal', billsMoved: false, look: DEFAULT_LOOK, darkFrom: DARK_FROM, darkUntil: DARK_UNTIL, moneySource: 'sheet', sheetOffAt: null, backupAuto: true, driveBackupAt: null, driveBackupSize: null, driveBackupFolder: null, reminders: null },
    categories: normalizeCategories(null),
    projects: starterProjects(),
    tasks: [],
    habits: [],
    routines: [],
    budget: normalizeBudget(null),
    bills: [],
    dates: [],
    notes: [],
    books: normalizeBooks(null),
    recipes: normalizeRecipes(null),
    cardRewards: normalizeCardRewards(null),
    paychecks: normalizePaychecks(null),
    health: normalizeHealth(null),
    travel: normalizeTravel(null),
    dashboard: null,
    yearReviews: {},
    moments: [],
  }
}

/** Check and clean a whole data object (from storage or a backup file). */
export function normalizeData(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) {
    throw new Error('This does not look like Premium Planner data.')
  }
  if (typeof raw.version === 'number' && raw.version > SCHEMA_VERSION) {
    throw new Error('This data was made by a newer version of Premium Planner. Close the app fully and open it again to update it.')
  }
  const seen = new Set()
  const tasks = []
  for (const t of raw.tasks) {
    const clean = normalizeTask(t)
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id)
      tasks.push(clean)
    }
  }
  let projects = []
  let finalTasks = tasks
  if (!Array.isArray(raw.projects) && (raw.version ?? 1) < 2) {
    // Data from before projects existed: add the starter projects.
    ;({ projects, tasks: finalTasks } = migrateToProjects(tasks))
  } else if (Array.isArray(raw.projects)) {
    const seenP = new Set()
    for (const p of raw.projects) {
      const clean = normalizeProject(p)
      if (clean && !seenP.has(clean.id)) {
        seenP.add(clean.id)
        projects.push(clean)
      }
    }
  }
  // Step 225: a project's study section (version 43) lives on the Air Force page now. Only there once used.
  let airforce = withOldStudies(raw.airforce, projects.map((p) => p.study))
  if ((raw.version ?? 1) < 47) airforce = fasterPace(airforce)
  projects = projects.map(({ study, ...p }) => p) // eslint-disable-line no-unused-vars
  // A task pointing to a project that no longer exists becomes "No project".
  const projectIds = new Set(projects.map((p) => p.id))
  finalTasks = finalTasks.map((t) => (t.projectId && !projectIds.has(t.projectId) ? { ...t, projectId: null } : t))

  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {}

  // Categories: data from before version 3 gets the original 11.
  const categories = normalizeCategories(raw.categories)
  const defaultCategory = resolveDefaultCategory(categories, s.defaultCategory)
  // A task pointing to a category that no longer exists moves to the default category.
  const categoryIds = new Set(categories.map((c) => c.id))
  finalTasks = finalTasks.map((t) => (categoryIds.has(t.category) ? t : { ...t, category: defaultCategory }))

  // Habits & routines (version 4; older data starts with none).
  const cleanList = (rawList, normalize) => {
    const seen = new Set()
    const out = []
    for (const x of Array.isArray(rawList) ? rawList : []) {
      const clean = normalize(x)
      if (clean && !seen.has(clean.id)) {
        seen.add(clean.id)
        out.push(clean)
      }
    }
    return out
  }
  // A habit that followed the removed Learning section keeps what that counted, in its own log.
  const habits = cleanList(migrateStudyHabits(raw.habits, raw.learning), normalizeHabit).map((h) =>
    h.category && !categoryIds.has(h.category) ? { ...h, category: null } : h,
  )
  const routines = cleanList(raw.routines, normalizeRoutine)
  const trash = normalizeTrash(raw.trash)
  const calendar = normalizeCalendar(raw.calendar)
  const moneyVault = normalizeVault(raw.moneyVault)
  const fromClaude = normalizeFromClaude(raw.fromClaude, calendar)
  const jarvisMemory = normalizeMemory(raw.jarvisMemory)
  const jarvisTalks = normalizeTalks(raw.jarvisTalks)

  return {
    version: SCHEMA_VERSION,
    settings: {
      name: typeof s.name === 'string' ? s.name : '',
      lastBackupAt: typeof s.lastBackupAt === 'string' ? s.lastBackupAt : null,
      defaultCategory,
      // True once bills have been moved out of the Finance tasks (or there was nothing to move).
      billsMoved: s.billsMoved === true,
      // The app's colours: 'wealth' (navy, cream and gold), 'navy' (dark), 'device' or 'schedule' (see lib/look.js).
      look: LOOKS.includes(s.look) ? s.look : DEFAULT_LOOK,
      darkFrom: clockTime(s.darkFrom, DARK_FROM),
      darkUntil: clockTime(s.darkUntil, DARK_UNTIL),
      // Step 101: where money numbers come from: 'sheet' (read from the spreadsheet) or 'app' (kept in the app).
      moneySource: s.moneySource === 'app' ? 'app' : 'sheet',
      // Step 106: when the spreadsheet was switched off (money then stays in the app until "Link again").
      sheetOffAt: s.moneySource === 'app' && typeof s.sheetOffAt === 'string' ? s.sheetOffAt : null,
      // Step 106: weekly backup files in Google Drive (on unless switched off), and the last one saved.
      backupAuto: s.backupAuto !== false,
      driveBackupAt: typeof s.driveBackupAt === 'string' ? s.driveBackupAt : null,
      driveBackupSize: Number.isFinite(s.driveBackupSize) && s.driveBackupSize >= 0 ? s.driveBackupSize : null,
      driveBackupFolder: typeof s.driveBackupFolder === 'string' && s.driveBackupFolder.length < 200 ? s.driveBackupFolder : null,
      // Step 208: reminders while the app is closed. null until first turned on.
      reminders: normalizeReminders(s.reminders),
      // Step 265: whether Claude may see tasks and calendar items. Only there once it has been switched on.
      ...(s.claude && typeof s.claude === 'object' ? { claude: { on: s.claude.on === true } } : {}),
    },
    categories,
    projects,
    tasks: finalTasks,
    habits,
    routines,
    // Budget (version 5; older data starts with the default budget categories).
    budget: normalizeBudget(raw.budget),
    // Bills (version 6; older data starts with none: they're still Finance tasks
    // until you review and move them on the Bills page). Version 7 adds subscription
    // details to a bill; older bills simply aren't subscriptions.
    bills: cleanList(raw.bills, normalizeBill),
    // Important dates (version 8; older data starts with none). Version 15: an optional end date (older dates have none).
    dates: cleanList(raw.dates, normalizeDate),
    // Notes (version 16; older data starts with none). A note whose category was deleted keeps no category.
    notes: cleanList(raw.notes, normalizeNote).map((n) => (n.category && !categoryIds.has(n.category) ? { ...n, category: null } : n)),
    // Books (version 17; older data starts with an empty reading list and no goals).
    books: normalizeBooks(raw.books),
    recipes: normalizeRecipes(raw.recipes),
    // The Learning section was removed from the app. What it saved is kept exactly as it is (never
    // read, checked or changed), so it stays in this browser, in backups and in sync.
    ...(raw.learning && typeof raw.learning === 'object' ? { learning: raw.learning } : {}),
    cardRewards: normalizeCardRewards(raw.cardRewards),
    paychecks: normalizePaychecks(raw.paychecks),
    // Health log and workout routine (version 9; older data starts empty, routine off).
    health: normalizeHealth(raw.health),
    // Travel (version 10; older data starts empty).
    // Version 11: each budget transaction also keeps its account and notes (older ones start blank).
    travel: normalizeTravel(raw.travel),
    // Desktop Dashboard layout (version 12; null = the starting layout). Version 13: tile heights and Line up rows.
    dashboard: normalizeDashLayout(raw.dashboard),
    yearReviews: normalizeYearReviews(raw.yearReviews),
    moments: normalizeMoments(raw.moments),
    ...(airforce ? { airforce } : {}),
    // Step 232: only there once used.
    ...(calendar ? { calendar } : {}),
    // Step 262: only there once older years are imported or a category is changed in the Vault.
    ...(moneyVault ? { moneyVault } : {}),
    ...(fromClaude ? { fromClaude } : {}),
    ...(jarvisMemory ? { jarvisMemory } : {}),
    ...(jarvisTalks ? { jarvisTalks } : {}),
    // Step 214: only there when something is in it.
    ...(trash.length ? { trash } : {}),
  }
}

/**
 * Load saved data. If saved data is damaged, keep a copy of it aside
 * (never silently throw it away) and start fresh.
 */
export function loadData(storage = bigStore) {
  let text
  try {
    text = storage.getItem(STORAGE_KEY)
  } catch {
    return { data: emptyData(), problem: 'Your browser blocked access to storage. Changes will not be saved.' }
  }
  if (!text) {
    // Step 178: there was data here before (the browser may have cleared it), so say so.
    const missing = storage.startProblem === 'missing'
    return { data: emptyData(), problem: missing ? 'The data saved in this browser is missing, so the app started empty. Your Google Drive copy, if you have one, was not changed.' : null }
  }
  try {
    const raw = JSON.parse(text)
    const oldVersion = typeof raw?.version === 'number' ? raw.version : 1
    if (oldVersion < SCHEMA_VERSION) {
      // Before upgrading saved data, keep an untouched copy aside, just in case.
      try {
        storage.setItem(PRE_UPGRADE_KEY + oldVersion, text)
      } catch {
        /* not critical */
      }
    }
    const data = normalizeData(raw)
    tidyStorage(storage) // Step 121: only the newest safety copy is kept
    return { data, problem: null }
  } catch {
    try {
      storage.setItem(RESCUE_KEY, text)
    } catch {
      /* nothing more we can do */
    }
    return {
      data: emptyData(),
      problem: 'Saved data could not be read, so the app started fresh. A copy of the old data was kept aside: see Settings → Backups.',
    }
  }
}

/**
 * Save data. Returns true if it worked. Step 121: if storage is full, the old safety copies are
 * cleared to make room and the save is tried once more.
 */
export function saveData(data, storage = bigStore) {
  const text = JSON.stringify(data)
  try {
    storage.setItem(STORAGE_KEY, text)
    return true
  } catch {
    try {
      freeUpSpace(storage)
      storage.setItem(STORAGE_KEY, text)
      return true
    } catch {
      return false
    }
  }
}

// ---------- Step 121: keeping storage tidy ----------
//
// The browser gives each site about 5 MB here. Before Step 121 a full copy of your data was kept
// before every upgrade (29 so far) and never removed, which could fill it up.

export const IMPORT_COPY_KEY = 'premium-planner:copy-before-import'
const OLD_BILLS_COPY_KEY = 'premium-planner:copy-before-bills-move'
/** Roughly how much this browser lets a site keep (in characters, which is how browsers count it). */
export const STORAGE_LIMIT = 5 * 1024 * 1024

function allKeys(storage) {
  const keys = []
  for (let i = 0; i < storage.length; i++) keys.push(storage.key(i))
  return keys.filter(Boolean)
}

/** Remove every before-upgrade copy except the newest, and the very old bills-move copy. Returns how many were removed. */
export function tidyStorage(storage = bigStore) {
  try {
    const copies = allKeys(storage)
      .filter((k) => k.startsWith(PRE_UPGRADE_KEY))
      .map((k) => ({ k, v: Number(k.slice(PRE_UPGRADE_KEY.length)) || 0 }))
      .sort((a, b) => b.v - a.v)
    const drop = copies.slice(1).map((c) => c.k)
    if (storage.getItem(OLD_BILLS_COPY_KEY) !== null) drop.push(OLD_BILLS_COPY_KEY)
    for (const k of drop) storage.removeItem(k)
    return drop.length
  } catch {
    return 0
  }
}

/**
 * When storage is full: remove the upgrade and import copies. Your data itself is untouched, and so
 * are copies kept aside (Step 178): they may be the only place that data still exists.
 */
export function freeUpSpace(storage = bigStore) {
  for (const k of allKeys(storage)) {
    if (k.startsWith(PRE_UPGRADE_KEY) || k === OLD_BILLS_COPY_KEY || k === IMPORT_COPY_KEY || k === MERGE_COPY_KEY) storage.removeItem(k)
  }
}

/** How much storage is in use: { used, limit, data, copies } in characters. */
export function storageUsage(storage = bigStore) {
  let used = 0
  let data = 0
  let copies = 0
  try {
    for (const k of allKeys(storage)) {
      if (!k.startsWith('premium-planner:')) continue
      const size = k.length + (storage.getItem(k)?.length ?? 0)
      used += size
      if (k === STORAGE_KEY) data += size
      else if (k.startsWith(PRE_UPGRADE_KEY) || k === IMPORT_COPY_KEY || k === RESCUE_KEY || k === REPLACED_COPY_KEY || k === MERGE_COPY_KEY || k === OLD_BILLS_COPY_KEY) copies += size
    }
  } catch {
    /* storage blocked: report nothing */
  }
  return { used, limit: storage.limit ?? STORAGE_LIMIT, data, copies }
}

/** "1.8 MB" (one decimal; under 0.1 MB shows as KB, 1 GB and up as GB). */
export function formatSize(chars) {
  if (chars < 100 * 1024) return `${Math.max(1, Math.round(chars / 1024))} KB`
  if (chars >= 1024 * 1024 * 1024) return `${(chars / (1024 * 1024 * 1024)).toFixed(1)} GB`
  return `${(chars / (1024 * 1024)).toFixed(1)} MB`
}

/** Keep one copy of the data from just before an import, so the import can be undone. */
export function keepImportCopy(label, data, storage = bigStore, now = new Date()) {
  try {
    storage.setItem(IMPORT_COPY_KEY, JSON.stringify({ label, at: now.toISOString(), data }))
    return true
  } catch {
    return false // not enough room: the import still goes ahead
  }
}

/** The copy from before the last import: { label, at, data } or null. */
export function readImportCopy(storage = bigStore) {
  try {
    const raw = JSON.parse(storage.getItem(IMPORT_COPY_KEY) ?? 'null')
    if (!raw || typeof raw.label !== 'string' || typeof raw.at !== 'string' || !raw.data) return null
    return { label: raw.label, at: raw.at, data: normalizeData(raw.data) }
  } catch {
    return null
  }
}

export function clearImportCopy(storage = bigStore) {
  try {
    storage.removeItem(IMPORT_COPY_KEY)
  } catch {
    /* nothing to do */
  }
}

// ---------- Step 178: copies kept aside ----------

/** Step 207: how this device was before sync combined changes and had to drop something. */
export const MERGE_COPY_KEY = 'premium-planner:copy-before-merge'
export function keepMergeCopy(data, storage = bigStore) {
  try {
    storage.setItem(MERGE_COPY_KEY, JSON.stringify(data))
  } catch {
    /* no room: the merge itself matters more */
  }
}

/** Copies of data that was set aside: [{ key, label, data }]; data is null when it still can't be read. */
export function keptCopies(storage = bigStore) {
  const labels = { [RESCUE_KEY]: 'Data that could not be read', [REPLACED_COPY_KEY]: 'An older copy that newer data replaced', [MERGE_COPY_KEY]: 'This device just before it last combined changes with another one' }
  return Object.entries(labels).flatMap(([key, label]) => {
    const text = storage.getItem(key)
    if (!text) return []
    try {
      return [{ key, label, data: normalizeData(JSON.parse(text)) }]
    } catch {
      return [{ key, label, data: null }]
    }
  })
}

export function toBackupText(data, now = new Date()) {
  return JSON.stringify({ app: 'premium-planner', exportedAt: now.toISOString(), ...data }, null, 2)
}

export function parseBackupText(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This file is not a valid backup file.')
  }
  return normalizeData(raw)
}
