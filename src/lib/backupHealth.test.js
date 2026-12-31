import { describe, expect, it } from 'vitest'
import { checkBackups, isBlankPlanner, whatsInside } from './backupHealth'
import { emptyData, toBackupText } from './storage'
import { createTask } from './tasks'

const NOW = new Date('2026-12-29T12:00:00Z')
const withTasks = (n) => ({ ...emptyData(), tasks: Array.from({ length: n }, (_, i) => createTask({ title: `Test ${i}` })) })
const file = (day, data) => ({ name: `Premium Planner backup ${day}.json`, text: toBackupText(data, new Date(`${day}T12:00:00Z`)) })

describe('blank backups (Step 260)', () => {
  it('a new planner is blank, whatever its settings and whenever it was made', () => {
    expect(isBlankPlanner(emptyData())).toBe(true)
    const old = emptyData()
    old.projects = old.projects.map((p) => ({ ...p, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }))
    old.settings = { ...old.settings, look: 'journal', moneySource: 'app' }
    expect(isBlankPlanner(old)).toBe(true)
    expect(isBlankPlanner({ ...old, projects: [] })).toBe(true)
  })

  it('anything you put in counts, not only tasks and money', () => {
    const base = emptyData()
    expect(isBlankPlanner(withTasks(1))).toBe(false)
    expect(isBlankPlanner({ ...base, books: { ...base.books, items: [{ id: 'b1', title: 'A test book' }] } })).toBe(false)
    expect(isBlankPlanner({ ...base, notes: [{ id: 'n1', title: 'A test note', body: 'x' }] })).toBe(false)
    expect(isBlankPlanner({ ...base, projects: base.projects.map((p, i) => (i ? p : { ...p, name: 'Renamed' })) })).toBe(false)
    expect(isBlankPlanner({ ...base, learning: { cards: 1 } })).toBe(false)
  })
})

describe('looking over the backups (Step 260)', () => {
  it('says nothing is wrong when the newest is full and recent', () => {
    const r = checkBackups([file('2026-11-20', withTasks(20)), file('2026-12-20', withTasks(21))], NOW)
    expect(r.problems).toEqual([])
    expect(r.notes).toEqual([])
    expect(r.files.map((f) => [f.state, f.inside.tasks])).toEqual([['good', 21], ['good', 20]])
  })

  it('finds blank backups newer than the last full one, as happened on Dec 27', () => {
    const r = checkBackups([file('2026-12-14', withTasks(14)), file('2026-12-27', emptyData()), file('2026-12-28', emptyData())], NOW)
    expect(r.problems).toEqual(['The newest full backup is 15 days old.', '2 blank backups are newer than the last full one, which is 15 days old.'])
  })

  it('once a full one is saved after them, blank ones are only a note', () => {
    const r = checkBackups([file('2026-12-27', emptyData()), file('2026-12-28', withTasks(14))], NOW)
    expect(r.problems).toEqual([])
    expect(r.notes).toEqual(['1 older blank backup can be deleted.'])
  })

  it('finds late, missing, broken and suddenly smaller backups', () => {
    expect(checkBackups([], NOW).problems).toEqual(['There are no backups.'])
    expect(checkBackups([file('2026-11-20', withTasks(3))], NOW).problems).toEqual(['The newest full backup is 39 days old.'])
    const broken = checkBackups([{ name: 'cut-off.json', text: '{"app":"premium-pl' }, file('2026-12-28', withTasks(3))], NOW)
    expect(broken.problems).toEqual(['1 backup can’t be opened: cut-off.json.'])
    const smaller = checkBackups([file('2026-12-20', withTasks(30)), file('2026-12-28', withTasks(4))], NOW)
    expect(smaller.problems).toEqual(['The newest full backup has far less than the one before: tasks 30 to 4.'])
  })

  it('never repeats what was written, only how much', () => {
    const secret = { ...emptyData(), tasks: [createTask({ title: 'Something private' })] }
    expect(JSON.stringify(checkBackups([file('2026-12-28', secret)], NOW))).not.toContain('private')
    expect(whatsInside(secret).tasks).toBe(1)
  })
})
