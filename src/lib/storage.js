// Saving and loading data in the browser's built-in storage ("localStorage"),
// plus turning data into a backup file and back.

import { normalizeDashLayout } from './dashLayout'
import { normalizeTask } from './tasks'
import { migrateToProjects, normalizeProject, starterProjects } from './projects'
import { normalizeCategories, resolveDefaultCategory } from './categories'
import { normalizeHabit } from './habits'
import { normalizeRoutine } from './routines'
import { normalizeBudget } from './budget'
import { normalizeBill } from './bills'
import { normalizeDate } from './importantDates'
import { normalizeHealth } from './health'
import { normalizeTravel } from './travel'
import { normalizeNote } from './notes'
import { normalizeBooks } from './books'
import { normalizeRecipes } from './recipes'
import { normalizeStudy } from './study'
import { normalizeLearning } from './learning'
import { normalizeCardRewards } from './cardRewards'
import { normalizePaychecks } from './paychecks'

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
export const SCHEMA_VERSION = 29

/** The colour looks you can pick in Settings. Older data gets the default. */
export const LOOKS = ['wealth', 'navy']
export const DEFAULT_LOOK = 'wealth'

export function emptyData() {
  return {
    version: SCHEMA_VERSION,
    settings: { name: '', lastBackupAt: null, defaultCategory: 'personal', billsMoved: false, look: DEFAULT_LOOK, moneySource: 'sheet', sheetOffAt: null, backupAuto: true, driveBackupAt: null, driveBackupSize: null, driveBackupFolder: null },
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
    study: normalizeStudy(null),
    learning: normalizeLearning(null),
    cardRewards: normalizeCardRewards(null),
    paychecks: normalizePaychecks(null),
    health: normalizeHealth(null),
    travel: normalizeTravel(null),
    dashboard: null,
  }
}

/** Check and clean a whole data object (from storage or a backup file). */
export function normalizeData(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) {
    throw new Error('This does not look like Premium Planner data.')
  }
  if (typeof raw.version === 'number' && raw.version > SCHEMA_VERSION) {
    throw new Error('This data was made by a newer version of the app.')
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
  const habits = cleanList(raw.habits, normalizeHabit).map((h) =>
    h.category && !categoryIds.has(h.category) ? { ...h, category: null } : h,
  )
  const routines = cleanList(raw.routines, normalizeRoutine)

  return {
    version: SCHEMA_VERSION,
    settings: {
      name: typeof s.name === 'string' ? s.name : '',
      lastBackupAt: typeof s.lastBackupAt === 'string' ? s.lastBackupAt : null,
      defaultCategory,
      // True once bills have been moved out of the Finance tasks (or there was nothing to move).
      billsMoved: s.billsMoved === true,
      // The app's colours: 'wealth' (navy, cream and gold) or 'navy' (the original dark navy).
      look: LOOKS.includes(s.look) ? s.look : DEFAULT_LOOK,
      // Step 101: where money numbers come from: 'sheet' (read from the spreadsheet) or 'app' (kept in the app).
      moneySource: s.moneySource === 'app' ? 'app' : 'sheet',
      // Step 106: when the spreadsheet was switched off (money then stays in the app until "Link again").
      sheetOffAt: s.moneySource === 'app' && typeof s.sheetOffAt === 'string' ? s.sheetOffAt : null,
      // Step 106: monthly backup files in Google Drive (on unless switched off), and the last one saved.
      backupAuto: s.backupAuto !== false,
      driveBackupAt: typeof s.driveBackupAt === 'string' ? s.driveBackupAt : null,
      driveBackupSize: Number.isFinite(s.driveBackupSize) && s.driveBackupSize >= 0 ? s.driveBackupSize : null,
      driveBackupFolder: typeof s.driveBackupFolder === 'string' && s.driveBackupFolder.length < 200 ? s.driveBackupFolder : null,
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
    // Study (version 25; older data starts with your eight subjects and no cards).
    study: normalizeStudy(raw.study),
    learning: normalizeLearning(raw.learning),
    cardRewards: normalizeCardRewards(raw.cardRewards),
    paychecks: normalizePaychecks(raw.paychecks),
    // Health log and workout routine (version 9; older data starts empty, routine off).
    health: normalizeHealth(raw.health),
    // Travel (version 10; older data starts empty).
    // Version 11: each budget transaction also keeps its account and notes (older ones start blank).
    travel: normalizeTravel(raw.travel),
    // Desktop Dashboard layout (version 12; null = the starting layout). Version 13: tile heights and Line up rows.
    dashboard: normalizeDashLayout(raw.dashboard),
  }
}

/**
 * Load saved data. If saved data is damaged, keep a copy of it aside
 * (never silently throw it away) and start fresh.
 */
export function loadData(storage = globalThis.localStorage) {
  let text
  try {
    text = storage.getItem(STORAGE_KEY)
  } catch {
    return { data: emptyData(), problem: 'Your browser blocked access to storage. Changes will not be saved.' }
  }
  if (!text) return { data: emptyData(), problem: null }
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
    return { data: normalizeData(raw), problem: null }
  } catch {
    try {
      storage.setItem(RESCUE_KEY, text)
    } catch {
      /* nothing more we can do */
    }
    return {
      data: emptyData(),
      problem: 'Saved data could not be read, so the app started fresh. A copy of the old data was kept aside.',
    }
  }
}

/** Save data. Returns true if it worked. */
export function saveData(data, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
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
