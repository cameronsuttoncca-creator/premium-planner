// Step 106 (design BK1): backup files in Google Drive. "Back up now" asks Google for the
// "files this app creates" permission the first time; after that, while money is kept in the app,
// a backup is saved by itself once a month when the app opens (only if that permission is already
// there — it never opens a sign-in window by itself).

import { useCallback, useEffect, useRef, useState } from 'react'
import { backupDue, listBackups, readBackup, saveBackup } from '../lib/driveBackup'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { parseBackupText, toBackupText } from '../lib/storage'

export function useDriveBackup(data, google, onUpdateSettings) {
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
  const read = useCallback(async (id) => parseBackupText(await readBackup(await token(true), id)), [token])

  // Once a month, by itself, while money is kept in the app.
  const auth = google?.auth
  useEffect(() => {
    const s = data.settings
    if (tried.current || s.moneySource !== 'app' || !backupDue(s)) return
    const t = google?.getToken(FILE_SCOPE)
    if (!t) return
    tried.current = true
    save(t).catch(() => {}) // tried again the next time the app opens
  }, [data.settings, google, auth, save])

  return { ...state, backupNow, list, read, friendly }
}
