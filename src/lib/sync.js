// Rules for syncing across devices through your own Google Drive.
//
// One file, "premium-planner-data.json", lives in a hidden app folder in your Drive.
// Each device remembers what the file looked like the last time it synced
// (its fingerprint and Drive's "last changed" time). Comparing that with now tells us:
//   only this device changed  → upload
//   only Drive changed        → download
//   both changed              → ask which copy to keep (the other is saved as a backup file)
//   first time on this device → ask whether to use the Drive copy or this device's copy

export const SYNC_FILE_NAME = 'premium-planner-data.json'
export const SYNC_STATE_KEY = 'premium-planner:sync'
export const UPLOAD_DELAY_MS = 3000

/** JSON with keys in a fixed order, so the same data always gives the same text. */
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** A short fingerprint of the data: changes whenever anything in it changes. */
export function fingerprint(data) {
  const text = stableStringify(data)
  // FNV-1a (two different seeds, so accidental matches are practically impossible)
  let a = 0x811c9dc5
  let b = 0x01000193 ^ 0x5bd1e995
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193)
    b = Math.imul(b ^ c, 0x5bd1e995)
  }
  return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}-${text.length}`
}

/**
 * What to do now. `remote` is the Drive file's info ({ modifiedTime }) or null if there is none.
 * Returns 'upload' | 'download' | 'conflict' | 'first' | 'none'.
 */
export function decideSync({ localPrint, remote, state }) {
  if (!remote) return 'upload'
  if (!state.lastPrint) return 'first'
  const localChanged = localPrint !== state.lastPrint
  const remoteChanged = remote.modifiedTime !== state.remoteModified
  if (localChanged && remoteChanged) return 'conflict'
  if (localChanged) return 'upload'
  if (remoteChanged) return 'download'
  return 'none'
}

/** Saved sync settings for this device (never synced themselves). */
export function loadSyncState(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(SYNC_STATE_KEY) ?? 'null')
    if (raw && typeof raw === 'object') {
      return {
        enabled: raw.enabled === true,
        fileId: typeof raw.fileId === 'string' ? raw.fileId : null,
        lastPrint: typeof raw.lastPrint === 'string' ? raw.lastPrint : null,
        remoteModified: typeof raw.remoteModified === 'string' ? raw.remoteModified : null,
        lastSyncedAt: typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : null,
      }
    }
  } catch {
    /* fall through to the default */
  }
  return { enabled: false, fileId: null, lastPrint: null, remoteModified: null, lastSyncedAt: null }
}

export function saveSyncState(state, storage = globalThis.localStorage) {
  try {
    storage.setItem(SYNC_STATE_KEY, JSON.stringify(state))
  } catch {
    /* not critical: the next sync will ask again */
  }
}

/** A one-line summary of a copy of the data, for the "which copy?" question. */
export function describeCopy(data) {
  const open = data.tasks.filter((t) => !t.completed).length
  const parts = [`${data.tasks.length} ${data.tasks.length === 1 ? 'task' : 'tasks'} (${open} open)`]
  if (data.habits.length) parts.push(`${data.habits.length} ${data.habits.length === 1 ? 'habit' : 'habits'}`)
  if (data.routines.length) parts.push(`${data.routines.length} ${data.routines.length === 1 ? 'routine' : 'routines'}`)
  if (data.bills?.length) parts.push(`${data.bills.length} ${data.bills.length === 1 ? 'bill' : 'bills'}`)
  if (data.dates?.length) parts.push(`${data.dates.length} important ${data.dates.length === 1 ? 'date' : 'dates'}`)
  const days = data.health?.entries.length ?? 0
  if (days) parts.push(`${days} health ${days === 1 ? 'day' : 'days'}`)
  const trips = data.travel?.trips.length ?? 0
  if (trips) parts.push(`${trips} ${trips === 1 ? 'trip' : 'trips'}`)
  if (data.budget?.transactions.length) parts.push(`${data.budget.transactions.length.toLocaleString()} transactions`)
  return parts.join(', ')
}

/** True when a device has nothing of its own yet (nothing worth keeping as a backup). */
export const isEmptyData = (data) =>
  data.tasks.length === 0 && data.habits.length === 0 && data.routines.length === 0 && !data.bills?.length && !data.dates?.length && !data.health?.entries.length && !data.travel?.trips.length && !data.travel?.bucket.length && !data.budget?.transactions.length

/** The sidebar's status line. */
export function statusText(status, lastSyncedAt, now = new Date()) {
  switch (status) {
    case 'syncing':
      return 'Syncing…'
    case 'offline':
      return 'Offline: will sync later'
    case 'sign-in':
      return 'Sync paused: sign in'
    case 'choice':
      return 'Sync paused: choose a copy'
    case 'error':
      return "Couldn't sync: will try again"
    case 'synced': {
      if (!lastSyncedAt) return 'Synced'
      const mins = Math.floor((now - new Date(lastSyncedAt)) / 60000)
      if (mins < 1) return 'Synced just now'
      if (mins < 60) return `Synced ${mins} min ago`
      const hours = Math.floor(mins / 60)
      if (hours < 24) return `Synced ${hours} h ago`
      return `Synced ${new Date(lastSyncedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
    }
    default:
      return 'Sync is off'
  }
}
