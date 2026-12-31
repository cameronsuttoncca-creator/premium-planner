// Step 106 (design BK1): backup files in Google Drive. "Back up now" asks Google for the
// "files this app creates" permission the first time; after that
// a backup is saved by itself once a week when the app opens (only if that permission is already
// there — it never opens a sign-in window by itself).
// Step 260: a planner with nothing in it is never backed up, and never restored. A new device signs in
// before your data reaches it, and its blank backups would take the places of real ones.
// Step 288: with sync on, a backup waits until this device has caught up, so it never holds old data.

import { useCallback, useEffect, useRef, useState } from 'react'
import { isBlankPlanner } from '../lib/backupHealth'
import { backupDue, listBackups, readBackup, saveBackup } from '../lib/driveBackup'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { parseBackupText, toBackupText } from '../lib/storage'

const NOTHING_HERE = 'There’s nothing in the planner on this device yet, so nothing was backed up. If your planner is on another device, turn on sync first.'

/** `behind`: this device is still finding out whether another one has newer data. */
export function useDriveBackup(data, google, onUpdateSettings, behind = false) {
  const [state, setState] = useState({ busy: false, error: '' })
  const latest = useRef(data)
  latest.current = data
  const tried = useRef(false)

  const token = useCallback(
    async (ask) => {
      const t = google?.getToken(FILE_SCOPE)
      if (t || !ask) return t ?? null
      const next = await google.signIn([FILE_SCOPE])
      if (!next.scopes.includes(FILE_SCOPE)) throw new Error('Google didn’t give permission to save files. Try again and tick the Drive box.')
      return next.token
    },
    [google],
  )

  const save = useCallback(
    async (t) => {
      const now = new Date()
      const r = await saveBackup(t, toBackupText(latest.current, now), latest.current.settings.driveBackupFolder, now)
      onUpdateSettings({ driveBackupAt: r.savedAt, driveBackupSize: r.size, driveBackupFolder: r.folderId })
      return r
    },
    [onUpdateSettings],
  )

  const friendly = useCallback(
    (e) => {
      if (e instanceof SignInNeeded) {
        google?.expire()
        return 'Google needs you to sign in again. Press the button to try again.'
      }
      return e?.message || 'Couldn’t reach Google Drive.'
    },
    [google],
  )

  /** Save a backup now (asks for the Drive permission if needed). True when it worked. */
  const backupNow = useCallback(async () => {
    if (isBlankPlanner(latest.current)) {
      setState({ busy: false, error: NOTHING_HERE })
      return false
    }
    tried.current = true // no automatic backup on top of this one
    setState({ busy: true, error: '' })
    try {
      await save(await token(true))
      setState({ busy: false, error: '' })
      return true
    } catch (e) {
      setState({ busy: false, error: friendly(e) })
      return false
    }
  }, [save, token, friendly])

  /** The backups in Drive, newest first. */
  const list = useCallback(async () => {
    const folder = latest.current.settings.driveBackupFolder
    if (!folder) return []
    return listBackups(await token(true), folder)
  }, [token])

  /** One backup's data, checked and cleaned like a backup file. */
  const read = useCallback(
    async (id) => {
      const data = parseBackupText(await readBackup(await token(true), id))
      if (isBlankPlanner(data)) throw new Error('This backup is blank, so it wasn’t restored. Pick another one.')
      return data
    },
    [token],
  )

  // Once a week, by itself (Step 207: wherever money comes from; the rest of the planner matters too).
  const auth = google?.auth
  useEffect(() => {
    const s = data.settings
    if (tried.current || behind || !backupDue(s)) return
    const t = google?.getToken(FILE_SCOPE)
    // A blank planner waits: once your data arrives, this runs again.
    if (!t || isBlankPlanner(latest.current)) return
    tried.current = true
    save(t).catch(() => {}) // tried again the next time the app opens
  }, [data.settings, google, auth, save, behind])

  return { ...state, backupNow, list, read, friendly }
}
