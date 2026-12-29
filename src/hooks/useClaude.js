// Letting Claude use the planner (Step 265): makes the changes Claude asked for and keeps its window up to
// date. Runs after each sync, and does nothing at all unless it has been switched on in Settings → Claude.
//
// The order matters: a change is made here first, then synced, then shown in the window, and only then is its
// note thrown away. If anything stops halfway, the next run carries on; the same note is never made twice.

import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteFiles, listClaudeFiles, readNotes, writeWindow } from '../lib/claudeDrive'
import { applyNotes, makeWindow, undoFromClaude } from '../lib/claudeNotes'
import { todayKey } from '../lib/dates'
import { DRIVE_SCOPE, SignInNeeded } from '../lib/googleApi'

const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export function useClaude(data, google, sync, changeData, onUpdateSettings, onNews) {
  const choice = data.settings.claude // undefined until it has ever been switched on
  const used = Boolean(choice)
  const on = choice?.on === true
  const [problem, setProblem] = useState('')
  const latest = useRef(null)
  latest.current = { data, sync, on }
  const busy = useRef(false)
  const again = useRef(false)
  const shown = useRef(null) // the window as this device last wrote it
  const cleared = useRef(false)

  const run = useCallback(async () => {
    const token = google.getToken(DRIVE_SCOPE)
    if (!token) return
    if (busy.current) {
      again.current = true
      return
    }
    busy.current = true
    try {
      const files = await listClaudeFiles(token)
      if (!latest.current.on) {
        // Switched off, here or on another device: nothing of it stays in Drive.
        await deleteFiles(token, [...files.windows, ...files.notes.map((n) => n.file)])
        shown.current = null
        cleared.current = true
        return setProblem('')
      }
      cleared.current = false
      const made = new Set((latest.current.data.fromClaude ?? []).map((c) => c.id))
      const fresh = await readNotes(token, files.notes.filter((n) => !made.has(n.id)))
      if (!latest.current.on) return
      if (fresh.length) {
        const before = latest.current.data
        changeData((d) => applyNotes(d, fresh))
        onNews(applyNotes(before, fresh).fromClaude.filter((c) => fresh.some((n) => n.id === c.id)))
        return // carries on once that has synced
      }
      if (!latest.current.sync.isSynced()) return
      const now = new Date()
      const { madeAt, ...rest } = makeWindow(latest.current.data, { today: todayKey(now), zone: zoneHere(), now })
      const text = JSON.stringify(rest)
      if (text !== shown.current || !files.windows.length) {
        await writeWindow(token, files, JSON.stringify({ madeAt, ...rest }))
        shown.current = text
      }
      await deleteFiles(token, files.notes.map((n) => n.file))
      // Switched off while this was being written: take it away again.
      if (!latest.current.on) again.current = true
      setProblem('')
    } catch (e) {
      if (e instanceof SignInNeeded) google.expire()
      setProblem(e instanceof SignInNeeded ? 'Sign in to Google again.' : e.message)
    } finally {
      busy.current = false
      if (again.current) {
        again.current = false
        setTimeout(run, 0)
      }
    }
  }, [google, changeData, onNews])

  // After each sync, and when it's switched on or off. Never used: not even one look at Drive.
  const synced = sync.enabled && sync.status === 'synced'
  useEffect(() => {
    if (!used || !synced) return
    if (on || !cleared.current) run()
  }, [used, on, synced, sync.lastSyncedAt, run])

  return {
    on,
    problem,
    able: Boolean(sync.enabled),
    turnOn: () => onUpdateSettings({ claude: { on: true } }),
    turnOff: () => {
      cleared.current = false
      onUpdateSettings({ claude: { on: false } })
    },
    /** Undoes one change. Gives what stopped it, or null. */
    undo: (id) => {
      const note = { id: globalThis.crypto.randomUUID(), day: todayKey(), now: new Date() }
      const { why } = undoFromClaude(latest.current.data, id, note)
      if (!why) changeData((d) => undoFromClaude(d, id, note).data)
      return why
    },
  }
}
