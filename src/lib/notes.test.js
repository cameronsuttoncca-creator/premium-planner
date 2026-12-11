import { describe, expect, it } from 'vitest'
import {
  createNote,
  filterNotes,
  normalizeNote,
  noteCounts,
  notePreview,
  noteTitle,
  noteToTaskFields,
  notesByDay,
  sortNotes,
  updateNote,
} from './notes'
import { SCHEMA_VERSION, emptyData, normalizeData } from './storage'

const at = (iso) => new Date(iso)
const note = (fields, iso = '2026-12-01T10:00:00.000Z') => createNote(fields, at(iso))

describe('notes (Step 80)', () => {
  it('makes, edits and cleans a note', () => {
    const n = note({ title: '  Gift ideas ', body: 'Mom: scarf', category: 'personal', day: '2026-12-14', pinned: true })
    expect(n).toMatchObject({ title: 'Gift ideas', body: 'Mom: scarf', category: 'personal', day: '2026-12-14', pinned: true, taskId: null })
    expect(n.id).toMatch(/^note-/)
    const e = updateNote(n, { day: 'not a day', pinned: false, category: '' }, at('2026-12-02T09:00:00.000Z'))
    expect(e).toMatchObject({ day: null, pinned: false, category: null, updatedAt: '2026-12-02T09:00:00.000Z' })
    expect(normalizeNote({ id: 'x', title: 3, body: 'hi', day: '2026-02-30', pinned: 'yes' })).toMatchObject({ title: '', body: 'hi', day: null, pinned: false })
    expect(normalizeNote({ title: 'no id' })).toBeNull()
  })

  it('names a note by its title, else its first line', () => {
    expect(noteTitle(note({ body: '\n  Call the plumber\nabout the sink' }))).toBe('Call the plumber')
    expect(notePreview(note({ body: '\n  Call the plumber\nabout the sink' }))).toBe('about the sink')
    expect(notePreview(note({ title: 'Plumber', body: 'Call\nabout the sink' }))).toBe('Call')
    expect(noteTitle(note({}))).toBe('Untitled note')
  })

  it('sorts pinned first, then newest; filters by words and category; counts and groups by day', () => {
    const a = note({ title: 'Old', category: 'home' }, '2026-12-01T10:00:00.000Z')
    const b = note({ title: 'New café list', body: 'Latte', category: 'personal', day: '2026-12-14' }, '2026-12-05T10:00:00.000Z')
    const c = note({ title: 'Pinned', pinned: true, day: '2026-12-14' }, '2026-11-01T10:00:00.000Z')
    expect(sortNotes([a, b, c]).map((n) => n.title)).toEqual(['Pinned', 'New café list', 'Old'])
    expect(filterNotes([a, b, c], 'CAFE latte').map((n) => n.title)).toEqual(['New café list'])
    expect(filterNotes([a, b, c], '', 'home').map((n) => n.title)).toEqual(['Old'])
    expect(noteCounts([a, b, c])).toEqual({ all: 3, home: 1, personal: 1 })
    expect(notesByDay([a, b, c])['2026-12-14'].map((n) => n.title)).toEqual(['Pinned', 'New café list'])
  })

  it('turns a note into task fields', () => {
    expect(noteToTaskFields(note({ title: 'Plumber', body: ' Ask about the sink ', day: '2026-12-14', category: 'home' }))).toEqual({
      title: 'Plumber',
      notes: 'Ask about the sink',
      dueDate: '2026-12-14',
      category: 'home',
    })
    expect(noteToTaskFields(note({ body: 'Buy stamps\nForever ones' }))).toEqual({ title: 'Buy stamps', notes: 'Forever ones', dueDate: null })
  })

  it('is saved data from version 16; older data starts with no notes; unknown categories are cleared', () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(16)
    expect(emptyData().notes).toEqual([])
    expect(normalizeData({ version: 15, tasks: [] }).notes).toEqual([])
    const d = normalizeData({ version: 16, tasks: [], notes: [{ id: 'n1', title: 'A', category: 'gone' }, { bad: true }] })
    expect(d.notes).toHaveLength(1)
    expect(d.notes[0].category).toBeNull()
  })
})
