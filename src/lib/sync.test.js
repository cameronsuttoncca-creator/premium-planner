// Automatic checks for syncing across devices. Run with: npm test

import { describe, expect, it } from 'vitest'
import { compareStamp, decideSync, describeCopy, fingerprint, isEmptyData, loadSyncState, nextStamp, readStamp, saveSyncState, stableStringify, statusText } from './sync'
import { emptyData, parseBackupText, toBackupText } from './storage'
import { createTask } from './tasks'

const memory = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

describe('fingerprint', () => {
  it('is the same for the same data, whatever the key order', () => {
    expect(stableStringify({ b: 1, a: [{ d: 2, c: null }] })).toBe('{"a":[{"c":null,"d":2}],"b":1}')
    expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }))
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }))
  })
  it('survives a trip through Google Drive (backup text and back)', () => {
    const data = { ...emptyData(), tasks: [createTask({ title: 'Call Mom', dueDate: '2026-12-03' })] }
    expect(fingerprint(parseBackupText(toBackupText(data)))).toBe(fingerprint(data))
  })
})

describe('what to do', () => {
  const state = { lastPrint: 'L', remoteModified: 'R' }
  it('nothing in Drive yet → upload; first time on this device → ask', () => {
    expect(decideSync({ localPrint: 'x', remote: null, state: {} })).toBe('upload')
    expect(decideSync({ localPrint: 'x', remote: { modifiedTime: 'R' }, state: {} })).toBe('first')
  })
  it('only one side changed → copy it over; both changed → ask; neither → nothing', () => {
    expect(decideSync({ localPrint: 'L2', remote: { modifiedTime: 'R' }, state })).toBe('upload')
    expect(decideSync({ localPrint: 'L', remote: { modifiedTime: 'R2' }, state })).toBe('download')
    expect(decideSync({ localPrint: 'L2', remote: { modifiedTime: 'R2' }, state })).toBe('conflict')
    expect(decideSync({ localPrint: 'L', remote: { modifiedTime: 'R' }, state })).toBe('none')
  })
})

describe('sync settings on this device', () => {
  it('saves and loads; damaged or missing settings mean "off"', () => {
    const storage = memory()
    expect(loadSyncState(storage).enabled).toBe(false)
    saveSyncState({ enabled: true, fileId: 'f', lastPrint: 'p', remoteModified: 'm', lastSyncedAt: null, token: 't', tokenExpiresAt: 5 }, storage)
    expect(loadSyncState(storage)).toMatchObject({ enabled: true, fileId: 'f', lastPrint: 'p' })
    storage.setItem('premium-planner:sync', '{oops')
    expect(loadSyncState(storage).enabled).toBe(false)
  })
})

describe('words on screen', () => {
  it('describes each copy and the sync status', () => {
    const data = { ...emptyData(), tasks: [createTask({ title: 'A' }), { ...createTask({ title: 'B' }), completed: true }] }
    expect(describeCopy(data)).toBe('2 tasks (1 open)')
    expect(isEmptyData(emptyData())).toBe(true)
    expect(isEmptyData(data)).toBe(false)
    const now = new Date('2026-12-03T12:00:00')
    expect(statusText('synced', '2026-12-03T11:55:00', now)).toBe('Synced 5 min ago')
    expect(statusText('synced', '2026-12-03T11:59:40', now)).toBe('Synced just now')
    expect(statusText('offline', null, now)).toBe('Offline: will sync later')
    expect(statusText('sign-in', null, now)).toBe('Sync paused: sign in')
  })
})

describe('version stamps (Step 179): noticing an upload that passed ours over', () => {
  /** What a device remembers after syncing to `stamp`, coming from `was`. */
  const after = (was, stamp) => ({ rev: stamp.rev, history: stamp.history, prevRev: was.rev ?? null })
  const start = after({}, nextStamp({}, null, { newFile: true }))

  it('two uploads from the same version: the device that was passed over notices, and combining settles it', () => {
    const a = nextStamp(start)
    const b = nextStamp(start) // written just after a, without knowing about it
    const A = after(start, a)
    const B = after(start, b)
    expect(compareStamp(A, b)).toBe('overwritten')
    const merged = nextStamp(A, b)
    expect(compareStamp(B, merged)).toBe('seen')
    expect(compareStamp(A, merged)).toBe('seen')
  })

  it('a normal later version, however far on, counts as seen', () => {
    let s = start
    for (let i = 0; i < 50; i++) s = after(s, nextStamp(s))
    expect(compareStamp(start, s)).toBe('seen')
  })

  it("can't tell with files from older versions or a cut-off history; asks when nothing is shared", () => {
    expect(compareStamp(start, null)).toBe('unknown')
    expect(compareStamp({}, nextStamp(start))).toBe('unknown')
    let s = start
    for (let i = 0; i < 300; i++) s = after(s, nextStamp(s))
    expect(s.history.length).toBe(201)
    expect(compareStamp(start, s)).toBe('unknown')
    expect(compareStamp(start, nextStamp({}, null, { newFile: true }))).toBe('apart')
  })

  it('still notices for people who synced before stamps existed', () => {
    const s = after({}, nextStamp({}))
    expect(s.history).toEqual(['*'])
    expect(compareStamp(after(s, nextStamp(s)), nextStamp(s))).toBe('overwritten')
  })

  it('travels in the file without becoming part of the data', () => {
    const stamp = nextStamp(start)
    const data = emptyData()
    const text = toBackupText({ ...data, syncStamp: stamp })
    expect(readStamp(text)).toEqual(stamp)
    expect(fingerprint(parseBackupText(text))).toBe(fingerprint(data))
    expect(readStamp(toBackupText(data))).toBeNull()
  })
})
