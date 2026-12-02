// Saving and loading data in the browser's built-in storage ("localStorage"),
// plus turning data into a backup file and back.

import { normalizeTask } from './tasks'

export const STORAGE_KEY = 'premium-planner:data'
const RESCUE_KEY = 'premium-planner:unreadable-copy'
export const SCHEMA_VERSION = 1

export function emptyData() {
  return { version: SCHEMA_VERSION, settings: { name: '', lastBackupAt: null }, tasks: [] }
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
  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {}
  return {
    version: SCHEMA_VERSION,
    settings: {
      name: typeof s.name === 'string' ? s.name : '',
      lastBackupAt: typeof s.lastBackupAt === 'string' ? s.lastBackupAt : null,
    },
    tasks,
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
    return { data: normalizeData(JSON.parse(text)), problem: null }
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
