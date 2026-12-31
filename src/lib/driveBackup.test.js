import { describe, expect, it } from 'vitest'
import { backupDue, backupName, backupUpload, oldBackups, sizeText } from './driveBackup'
import { clearSheetCopies, emptyBudget, hasSheetCopies } from './budget'
import { normalizeData } from './storage'

describe('backups in Google Drive (Step 106)', () => {
  it('names a backup by its date', () => {
    expect(backupName(new Date(2026, 11, 4, 9))).toBe('Premium Planner backup 2026-12-04.json')
  })

  it('is due once a week while automatic backups are on', () => {
    const now = new Date('2026-12-14T12:00:00Z')
    expect(backupDue({ backupAuto: true, driveBackupAt: null }, now)).toBe(true)
    expect(backupDue({ backupAuto: true, driveBackupAt: '2026-12-08T12:00:00Z' }, now)).toBe(false)
    expect(backupDue({ backupAuto: true, driveBackupAt: '2026-12-07T12:00:00Z' }, now)).toBe(true)
    expect(backupDue({ backupAuto: false, driveBackupAt: null }, now)).toBe(false)
  })

  it('keeps the newest 12, and before those the last one of each month for a year (Step 288)', () => {
    const monthly = Array.from({ length: 26 }, (_, i) => ({ id: `b${i}`, createdTime: new Date(Date.UTC(2026, i, 1)).toISOString() }))
    expect(oldBackups(monthly).map((f) => f.id)).toEqual(['b1', 'b0'])
    expect(oldBackups(monthly.slice(0, 3))).toEqual([])
    const sameDay = Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, createdTime: `2026-05-01T00:00:${10 + i}Z` }))
    expect(oldBackups(sameDay).map((f) => f.id)).toEqual(['s1', 's0'])
  })

  it('after two years of weekly backups, there are 12 recent ones and one for each of the 12 months before', () => {
    let files = []
    for (let i = 0; i < 104; i++) {
      files.push({ id: i, createdTime: new Date(Date.UTC(2027, 0, 3 + i * 7)).toISOString() })
      const old = oldBackups(files)
      expect(old.length).toBeLessThan(3)
      files = files.filter((f) => !old.includes(f))
    }
    expect(files).toHaveLength(24)
    expect(files.slice(-12).map((f) => f.id)).toEqual(Array.from({ length: 12 }, (_, i) => 92 + i))
    const months = files.slice(0, 12).map((f) => f.createdTime.slice(0, 7))
    expect(new Set(months).size).toBe(12)
    expect(months[0] <= '2027-11').toBe(true)
  })

  it('shows sizes simply and builds the upload', () => {
    expect(sizeText(421_000)).toBe('411 KB')
    expect(sizeText(2_500_000)).toBe('2.4 MB')
    expect(sizeText(10)).toBe('1 KB')
    const up = backupUpload({ name: 'x.json', parents: ['f1'] }, '{"a":1}', 'B')
    expect(up.contentType).toBe('multipart/related; boundary=B')
    expect(up.body).toContain('{"name":"x.json","parents":["f1"]}')
    expect(up.body).toContain('{"a":1}')
  })
})

describe('switching off the spreadsheet (Step 106)', () => {
  it('saves the switch-off date only while money is kept in the app, and backups default to on', () => {
    const on = normalizeData({ tasks: [], settings: { moneySource: 'app', sheetOffAt: '2026-12-14T10:00:00Z', driveBackupAt: '2026-12-14T10:00:00Z', driveBackupSize: 400, driveBackupFolder: 'f1' } }).settings
    expect(on).toMatchObject({ sheetOffAt: '2026-12-14T10:00:00Z', backupAuto: true, driveBackupAt: '2026-12-14T10:00:00Z', driveBackupSize: 400, driveBackupFolder: 'f1' })
    expect(normalizeData({ tasks: [], settings: { moneySource: 'sheet', sheetOffAt: '2026-12-14T10:00:00Z' } }).settings.sheetOffAt).toBeNull()
    expect(normalizeData({ tasks: [], settings: { backupAuto: false } }).settings.backupAuto).toBe(false)
  })

  it('can remove the old spreadsheet numbers, keeping everything else', () => {
    const b = { ...emptyBudget(), report: { month: 'November 2026', sections: [] }, annual: { year: '2026' }, goals: { list: [] } }
    expect(hasSheetCopies(b)).toBe(true)
    const cleared = clearSheetCopies(b)
    expect(hasSheetCopies(cleared)).toBe(false)
    expect(cleared.goals).toEqual({ list: [] })
  })
})
