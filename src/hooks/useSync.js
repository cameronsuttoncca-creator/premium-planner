// Keeps this device and your Google Drive copy in step.
// Uploads a few seconds after each change; checks Drive when the app opens, when you
// come back to it, and when the internet comes back. Step 288: while it's open and in sight it also looks
// every half minute, but not while you're typing or a window is open. Rules are in lib/sync.js.

import { useCallback, useEffect, useRef, useState } from 'react'
import { keepMergeCopy, parseBackupText, toBackupText } from '../lib/storage'
import { bigStore } from '../lib/bigStore'
import { mergeData } from '../lib/syncMerge'
import { todayKey } from '../lib/dates'
import { downloadFile } from '../lib/download'
import * as drive from '../lib/drive'
import { DRIVE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { isInUse } from '../lib/inUse'
import {
  LOOK_EVERY_MS,
  NO_LAST_SYNC,
  UPLOAD_DELAY_MS,
  compareStamp,
  decideSync,
  fingerprint,
  isEmptyData,
  loadSyncState,
  nextStamp,
  readStamp,
  saveSyncState,
} from '../lib/sync'

const OFF_STATE = { enabled: false, fileId: null, lastSyncedAt: null, ...NO_LAST_SYNC }
const isOnline = () => globalThis.navigator?.onLine !== false

// The copy both sides had at the last sync (Step 125). Merging needs it to tell who changed what.
export const SYNC_BASE_KEY = 'premium-planner:sync-base'
// The copy from the sync before that (Step 179), for when another device's upload passed ours over.
export const SYNC_BASE_BEFORE_KEY = 'premium-planner:sync-base-before'
function loadBase(print, key = SYNC_BASE_KEY) {
  try {
    const text = bigStore.getItem(key)
    if (!text) return null
    const base = JSON.parse(text)
    return fingerprint(base) === print ? base : null // only if it really is the last synced copy
  } catch {
    return null
  }
}
const saveBase = (data, keepBefore) => {
  try {
    const before = keepBefore && bigStore.getItem(SYNC_BASE_KEY)
    if (before) bigStore.setItem(SYNC_BASE_BEFORE_KEY, before)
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
      stateRef.current = { ...stateRef.current, ...NO_LAST_SYNC }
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
    return google.getToken(DRIVE_SCOPE) || google.isWaiting() ? 'syncing' : 'sign-in'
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

  /** Remember what this device and Drive now have in common. `stamp`: the Drive copy's version (null when it has none). */
  const recordSynced = useCallback(
    (print, remote, synced, stamp) => {
      const was = stateRef.current
      const rev = stamp?.rev ?? null
      const isNew = rev !== was.rev
      saveBase(synced, isNew)
      update({
        lastPrint: print,
        remoteModified: remote.modifiedTime,
        fileId: remote.id,
        lastSyncedAt: new Date().toISOString(),
        rev,
        history: stamp?.history ?? null,
        ...(isNew ? { prevRev: was.rev, prevPrint: was.lastPrint } : {}),
      })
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
    if (!token) return setStatus(google.isWaiting() ? 'syncing' : 'sign-in')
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
      let action = decideSync({ localPrint, remote, state: s })
      const upload = async (data, stamp) => {
        const written = await drive.writeFile(token, remote?.id ?? null, toBackupText({ ...data, syncStamp: stamp }))
        recordSynced(fingerprint(data), written, data, stamp)
      }
      let remoteData = null
      let stamp = null
      let base = null
      if (action === 'download' || action === 'conflict' || action === 'first') {
        const text = await drive.readFile(token, remote.id)
        if (!text.trim()) {
          // An empty file: a first upload that broke off before Step 179. There is nothing to compare with.
          return await upload(local, nextStamp(s, null, { newFile: true }))
        }
        remoteData = parseBackupText(text)
        stamp = readStamp(text)
        if (fingerprint(remoteData) === localPrint) return recordSynced(localPrint, remote, local, stamp) // already the same
        const link = action === 'first' ? null : compareStamp(s, stamp)
        if (link === 'overwritten' || link === 'apart') {
          // Another device uploaded at the same moment, without this device's last changes: put them back.
          action = 'conflict'
          base = link === 'overwritten' ? loadBase(s.prevPrint, SYNC_BASE_BEFORE_KEY) : null
        } else if (action === 'conflict') base = loadBase(s.lastPrint)
      }
      // `local` goes with every replaceAll: anything typed since this sync began is kept, and uploads next.
      if (action === 'upload') {
        await upload(local, nextStamp(s, null, { newFile: !remote }))
      } else if (action === 'download') {
        replaceAll(remoteData, local)
        recordSynced(fingerprint(remoteData), remote, remoteData, stamp)
      } else if (base) {
        // Both devices changed things: combine them item by item, then share the result.
        const merged = mergeData(base, local, remoteData)
        await upload(merged.data, nextStamp(s, stamp))
        if (merged.clashes || merged.dropped.length) keepMergeCopy(local)
        replaceAll(merged.data, local)
        setLastMerge({ at: new Date().toISOString(), clashes: merged.clashes, deleted: merged.deleted, dropped: merged.dropped })
      } else if (action === 'first' || action === 'conflict') {
        setChoice({ kind: action, remoteData, remote, stamp })
        setChoiceOpen(true)
        setStatus('choice')
      } else {
        recordSynced(localPrint, remote, local, s.rev ? { rev: s.rev, history: s.history ?? ['*'] } : null)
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

  // Step 288: look for another device's changes while the planner is open. A look only asks Drive when the file
  // last changed, and says nothing: a full sync starts only if that is news. A look that fails is forgotten.
  useEffect(() => {
    if (!stateRef.current.enabled || choice) return
    const settled = () => !busy.current && stateRef.current.enabled && Boolean(stateRef.current.lastPrint) && document.visibilityState === 'visible' && isOnline() && !isInUse()
    let looking = false
    const look = async () => {
      const token = settled() && !looking && google.getToken(DRIVE_SCOPE)
      if (!token) return
      looking = true
      try {
        const remote = await drive.findFile(token)
        if (remote && settled() && remote.modifiedTime !== stateRef.current.remoteModified) runSync()
      } catch (e) {
        if (e instanceof SignInNeeded) runSync() // it says what to do
      } finally {
        looking = false
      }
    }
    const timer = setInterval(look, LOOK_EVERY_MS)
    return () => clearInterval(timer)
  }, [status, choice, google, runSync])

  /** Turn sync on (or sign in again). Must be started by a click: Google opens a window. */
  const signIn = useCallback(async () => {
    setError(null)
    try {
      await google.signIn([], 'sync')
      update({ enabled: true })
      await runSync()
    } catch (e) {
      setError(e.message)
      if (!stateRef.current.enabled) setStatus('off')
    }
  }, [google, runSync, update])

  // Back from Google's page (Step 191): finish turning sync on.
  const { returned } = google
  const handled = useRef(null)
  useEffect(() => {
    if (!returned?.ok || returned.after !== 'sync' || handled.current === returned) return
    handled.current = returned
    update({ enabled: true })
    runSync()
  }, [returned, runSync, update])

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
    bigStore.removeItem(SYNC_BASE_BEFORE_KEY)
    setError(null)
    if (!keepSignIn) await google.signOut()
  }, [google, keepSignIn])

  /** Answer the "which copy?" question. The copy not chosen is downloaded as a backup file. */
  const resolveChoice = useCallback(
    (useDrive) => {
      if (!choice) return
      const { remoteData, remote, stamp } = choice
      const local = dataRef.current
      const day = todayKey()
      if (useDrive) {
        if (!isEmptyData(local)) downloadFile(`premium-planner-this-device-${day}.json`, toBackupText(local))
        replaceAll(remoteData)
        recordSynced(fingerprint(remoteData), remote, remoteData, stamp)
      } else {
        if (!isEmptyData(remoteData)) downloadFile(`premium-planner-google-drive-copy-${day}.json`, toBackupText(remoteData))
        // Treat the Drive copy as seen, so this device's copy uploads over it.
        update({ ...NO_LAST_SYNC, lastPrint: fingerprint(remoteData), remoteModified: remote.modifiedTime, fileId: remote.id, rev: stamp?.rev ?? null, history: stamp?.history ?? null })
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
    staysSignedIn: google.stays,
    syncNow: runSync,
    /** Is everything on this device in Drive? (Step 265: `status` still says so for the few seconds before an upload.) */
    isSynced: () => fingerprint(dataRef.current) === stateRef.current.lastPrint,
  }
}
