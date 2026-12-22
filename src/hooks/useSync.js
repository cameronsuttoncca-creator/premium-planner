// Keeps this device and your Google Drive copy in step.
// Uploads a few seconds after each change; checks Drive when the app opens, when you
// come back to it, and when the internet comes back. Rules are in lib/sync.js.

import { useCallback, useEffect, useRef, useState } from 'react'
import { parseBackupText, toBackupText } from '../lib/storage'
import { bigStore } from '../lib/bigStore'
import { mergeData } from '../lib/syncMerge'
import { todayKey } from '../lib/dates'
import { downloadFile } from '../lib/download'
import * as drive from '../lib/drive'
import { DRIVE_SCOPE, SignInNeeded } from '../lib/googleApi'
import {
  UPLOAD_DELAY_MS,
  decideSync,
  fingerprint,
  isEmptyData,
  loadSyncState,
  saveSyncState,
} from '../lib/sync'

const OFF_STATE = { enabled: false, fileId: null, lastPrint: null, remoteModified: null, lastSyncedAt: null }
const isOnline = () => globalThis.navigator?.onLine !== false

// The copy both sides had at the last sync (Step 125). Merging needs it to tell who changed what.
export const SYNC_BASE_KEY = 'premium-planner:sync-base'
function loadBase(print) {
  try {
    const text = bigStore.getItem(SYNC_BASE_KEY)
    if (!text) return null
    const base = JSON.parse(text)
    return fingerprint(base) === print ? base : null // only if it really is the last synced copy
  } catch {
    return null
  }
}
const saveBase = (data) => {
  try {
    bigStore.setItem(SYNC_BASE_KEY, JSON.stringify(data))
  } catch {
    // No room: the next clash falls back to asking which copy to keep.
  }
}

/**
 * `google` is the shared sign-in (useGoogleAuth). `keepSignIn`: true while something else
 * (the live spreadsheet) still needs the Google sign-in, so turning sync off doesn't sign out.
 * `unsure` (Step 178): this device's saved data was missing, unreadable or swapped when the app opened.
 */
export function useSync(data, replaceAll, google, keepSignIn = false, unsure = false) {
  const stateRef = useRef(null)
  if (stateRef.current === null) {
    stateRef.current = loadSyncState()
    if (unsure && stateRef.current.lastPrint) {
      // Forget the last sync, so this counts as a first time: it asks before anything is uploaded.
      stateRef.current = { ...stateRef.current, lastPrint: null, remoteModified: null }
      saveSyncState(stateRef.current)
    }
  }
  const dataRef = useRef(data)
  dataRef.current = data
  const busy = useRef(false)
  const again = useRef(false)

  const initialStatus = () => {
    const s = stateRef.current
    if (!s.enabled) return 'off'
    return google.getToken(DRIVE_SCOPE) ? 'syncing' : 'sign-in'
  }
  const [status, setStatus] = useState(initialStatus)
  const [lastSyncedAt, setLastSyncedAt] = useState(stateRef.current.lastSyncedAt)
  const [error, setError] = useState(null)
  const [choice, setChoice] = useState(null) // { kind: 'first' | 'conflict', remoteData, remote }
  const [choiceOpen, setChoiceOpen] = useState(false)
  const [lastMerge, setLastMerge] = useState(null) // { at, clashes, deleted } after merging two devices

  const update = useCallback((changes) => {
    stateRef.current = { ...stateRef.current, ...changes }
    saveSyncState(stateRef.current)
    if ('lastSyncedAt' in changes) setLastSyncedAt(changes.lastSyncedAt)
  }, [])

  const recordSynced = useCallback(
    (print, remote, synced) => {
      if (synced) saveBase(synced)
      update({ lastPrint: print, remoteModified: remote.modifiedTime, fileId: remote.id, lastSyncedAt: new Date().toISOString() })
      setError(null)
      setStatus('synced')
    },
    [update],
  )

  const runSync = useCallback(async () => {
    const s = stateRef.current
    if (!s.enabled) return
    if (!isOnline()) return setStatus('offline')
    const token = google.getToken(DRIVE_SCOPE)
    if (!token) return setStatus('sign-in')
    if (busy.current) {
      again.current = true
      return
    }
    busy.current = true
    setStatus('syncing')
    try {
      const remote = await drive.findFile(token)
      const local = dataRef.current
      const localPrint = fingerprint(local)
      const action = decideSync({ localPrint, remote, state: s })
      let remoteData = null
      if (action === 'download' || action === 'conflict' || action === 'first') {
        remoteData = parseBackupText(await drive.readFile(token, remote.id))
        if (fingerprint(remoteData) === localPrint) return recordSynced(localPrint, remote, local) // already the same
      }
      const base = action === 'conflict' ? loadBase(s.lastPrint) : null
      if (action === 'upload') {
        const written = await drive.writeFile(token, remote?.id ?? null, toBackupText(local))
        recordSynced(localPrint, written, local)
      } else if (action === 'download') {
        replaceAll(remoteData)
        recordSynced(fingerprint(remoteData), remote, remoteData)
      } else if (base) {
        // Both devices changed things: combine them item by item, then share the result.
        const merged = mergeData(base, local, remoteData)
        const written = await drive.writeFile(token, remote.id, toBackupText(merged.data))
        replaceAll(merged.data)
        recordSynced(fingerprint(merged.data), written, merged.data)
        setLastMerge({ at: new Date().toISOString(), clashes: merged.clashes, deleted: merged.deleted })
      } else if (action === 'first' || action === 'conflict') {
        setChoice({ kind: action, remoteData, remote })
        setChoiceOpen(true)
        setStatus('choice')
      } else {
        recordSynced(localPrint, remote, local)
      }
    } catch (e) {
      if (e instanceof SignInNeeded) {
        google.expire()
        setStatus('sign-in')
      } else {
        setError(e.message)
        setStatus(isOnline() ? 'error' : 'offline')
      }
    } finally {
      busy.current = false
      if (again.current) {
        again.current = false
        setTimeout(runSync, 0)
      }
    }
  }, [google, recordSynced, replaceAll])

  // Check Drive when the app opens, and after signing in (here or on the Budget page).
  useEffect(() => {
    runSync()
  }, [runSync, google.auth.token])

  // Upload a few seconds after a change (if anything actually changed since the last sync).
  useEffect(() => {
    const s = stateRef.current
    if (!s.enabled || choice) return
    const timer = setTimeout(() => {
      if (fingerprint(dataRef.current) !== stateRef.current.lastPrint) runSync()
    }, UPLOAD_DELAY_MS)
    return () => clearTimeout(timer)
  }, [data, choice, runSync])

  // Check again when you come back to the app, or when the internet comes back.
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && runSync()
    const onOffline = () => stateRef.current.enabled && setStatus('offline')
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', runSync)
    window.addEventListener('offline', onOffline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', runSync)
      window.removeEventListener('offline', onOffline)
    }
  }, [runSync])

  /** Turn sync on (or sign in again). Must be started by a click: Google opens a window. */
  const signIn = useCallback(async () => {
    setError(null)
    try {
      await google.signIn()
      update({ enabled: true })
      await runSync()
    } catch (e) {
      setError(e.message)
      if (!stateRef.current.enabled) setStatus('off')
    }
  }, [google, runSync, update])

  /** Turn sync off on this device. Data on this device and in Drive is kept. */
  const turnOff = useCallback(async () => {
    stateRef.current = { ...OFF_STATE }
    saveSyncState(stateRef.current)
    setChoice(null)
    setChoiceOpen(false)
    setStatus('off')
    setLastSyncedAt(null)
    setLastMerge(null)
    bigStore.removeItem(SYNC_BASE_KEY)
    setError(null)
    if (!keepSignIn) await google.signOut()
  }, [google, keepSignIn])

  /** Answer the "which copy?" question. The copy not chosen is downloaded as a backup file. */
  const resolveChoice = useCallback(
    (useDrive) => {
      if (!choice) return
      const { remoteData, remote } = choice
      const local = dataRef.current
      const day = todayKey()
      if (useDrive) {
        if (!isEmptyData(local)) downloadFile(`premium-planner-this-device-${day}.json`, toBackupText(local))
        replaceAll(remoteData)
        recordSynced(fingerprint(remoteData), remote, remoteData)
      } else {
        if (!isEmptyData(remoteData)) downloadFile(`premium-planner-google-drive-copy-${day}.json`, toBackupText(remoteData))
        // Treat the Drive copy as seen, so this device's copy uploads over it.
        update({ lastPrint: fingerprint(remoteData), remoteModified: remote.modifiedTime, fileId: remote.id })
        setTimeout(runSync, 0)
      }
      setChoice(null)
      setChoiceOpen(false)
    },
    [choice, recordSynced, replaceAll, runSync, update],
  )

  return {
    status,
    enabled: stateRef.current.enabled,
    lastSyncedAt,
    lastMerge,
    error,
    choice: choiceOpen ? choice : null,
    hasPendingChoice: Boolean(choice),
    openChoice: () => setChoiceOpen(true),
    decideLater: () => setChoiceOpen(false),
    resolveChoice,
    signIn,
    turnOff,
    keepsSignIn: keepSignIn,
    syncNow: runSync,
  }
}
