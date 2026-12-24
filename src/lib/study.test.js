// The ASVAB study section (Step 217). Run with: npm test

import { afterEach, describe, expect, it, vi } from 'vitest'
import { addFile, addLog, addScore, hasFile, minutesText, newStudy, normalizeStudy, recentMinutes, scoresOf, sortFiles, subjectFromName, subjectRows, without } from './study'
import { NOTES_FOLDER, notesFolder, uploadPdf } from './studyDrive'
import { createProject, normalizeProject } from './projects'
import { mergeData } from './syncMerge'

describe('a project’s study section', () => {
  it('is only there when asked for, and survives saving and loading', () => {
    expect(createProject({ name: 'Plain' })).not.toHaveProperty('study')
    expect(normalizeProject({ id: 'p', name: 'Plain' })).not.toHaveProperty('study')
    let study = addScore(newStudy(), { what: 'afqt', value: 63, date: '2026-12-19' })
    study = addLog({ ...study, target: 70, subjects: { wk: 'solid' } }, { subject: 'mk', minutes: 40, date: '2026-12-24' })
    study = addFile(study, { fileId: 'abc_1-2', name: 'Ch 2 Word Knowledge.pdf', size: 900, folderId: 'fold' })
    const p = { ...createProject({ name: 'Enlist' }), study }
    expect(normalizeProject(JSON.parse(JSON.stringify(p))).study).toEqual(study)
  })
  it('drops what makes no sense', () => {
    const s = normalizeStudy({ on: true, target: 170, subjects: { wk: 'solid', zz: 'solid', ar: 'odd' }, scores: [{ id: 'a', what: 'afqt', value: 100, date: '2026-12-01' }, { id: 'b', what: 'wk', value: 100, date: '2026-12-01' }, { id: 'c', what: 'wk', value: 50, date: 'x' }], log: [{ id: 'd', minutes: 0, date: '2026-12-01' }], files: [{ id: 'e', fileId: 'x/../y"', name: 'a.pdf' }] })
    expect(s).toMatchObject({ target: null, subjects: { wk: 'solid' }, log: [], files: [] })
    expect(s.scores.map((x) => x.id)).toEqual(['b'])
    expect(normalizeStudy(undefined)).toBeNull()
  })
  it('shows each subject’s latest score, by its date', () => {
    let s = newStudy()
    for (const [value, date] of [[70, '2026-12-10'], [55, '2026-12-01'], [80, '2026-12-10']]) s = addScore(s, { what: 'wk', value, date })
    expect(scoresOf(s, 'wk').map((x) => x.value)).toEqual([80, 70, 55])
    expect(subjectRows(s).find((r) => r.id === 'wk')).toMatchObject({ score: 80, status: 'new' })
    expect(subjectRows(without(s, 'scores', scoresOf(s, 'wk')[0].id)).find((r) => r.id === 'wk').score).toBe(70)
  })
  it('counts the last 7 days', () => {
    let s = newStudy()
    for (const [minutes, date] of [[40, '2026-12-24'], [60, '2026-12-18'], [90, '2026-12-17']]) s = addLog(s, { subject: null, minutes, date })
    expect(recentMinutes(s, '2026-12-24')).toBe(100)
    expect([45, 60, 100].map(minutesText)).toEqual(['45 min', '1h', '1h 40m'])
  })
  it('knows a chapter’s subject from its name, and chapter order', () => {
    expect(['Chapter 4 - Word Knowledge.pdf', 'ch07_arithmetic_reasoning.pdf', 'Auto and Shop.pdf', 'Electronics.pdf', 'Chapter 1.pdf', 'Math and Science.pdf'].map(subjectFromName)).toEqual(['wk', 'ar', 'as', 'ei', null, null])
    expect(sortFiles(['Chapter 10', 'chapter 2', 'Chapter 1'].map((name) => ({ name }))).map((f) => f.name)).toEqual(['Chapter 1', 'chapter 2', 'Chapter 10'])
    expect(hasFile({ files: [{ name: 'a.pdf', size: 5 }] }, { name: 'a.pdf', size: 6 })).toBe(false)
  })
  it('keeps what two devices added', () => {
    const base = { projects: [{ ...createProject({ name: 'Enlist', study: true }), id: 'p' }], tasks: [] }
    const on = (change) => ({ ...base, projects: [{ ...base.projects[0], study: change(base.projects[0].study), updatedAt: '2099-01-01T00:00:00.000Z' }] })
    const a = on((s) => ({ ...addLog(s, { subject: 'ar', minutes: 30, date: '2026-12-24' }), subjects: { ar: 'learning' } }))
    const b = on((s) => ({ ...addLog(s, { subject: 'wk', minutes: 20, date: '2026-12-24' }), subjects: { wk: 'solid' } }))
    const { study } = mergeData(base, a, b).data.projects[0]
    expect(study.log).toHaveLength(2)
    expect(study.subjects).toEqual({ ar: 'learning', wk: 'solid' })
  })
})

describe('chapter notes in Google Drive', () => {
  afterEach(() => vi.unstubAllGlobals())
  const answer = (body, headers) => new Response(JSON.stringify(body), { status: 200, headers })
  it('makes the folder once and uses it again', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(answer({ files: [] })).mockResolvedValueOnce(answer({ id: 'new' })).mockResolvedValueOnce(answer({ id: 'new', trashed: false }))
    vi.stubGlobal('fetch', fetch)
    expect(await notesFolder('t', null)).toBe('new')
    expect(JSON.parse(fetch.mock.calls[1][1].body).name).toBe(NOTES_FOLDER)
    expect(await notesFolder('t', 'new')).toBe('new')
    expect(fetch).toHaveBeenCalledTimes(3)
  })
  it('sends a small PDF whole, bytes unchanged, and a big one in two requests', async () => {
    const fetch = vi.fn(async (url) => (url.includes('uploadType=resumable') ? answer({}, { Location: 'https://www.googleapis.com/upload/there' }) : answer({ id: 'f1' })))
    vi.stubGlobal('fetch', fetch)
    const bytes = new Uint8Array([37, 80, 68, 70, 0, 255, 13, 10, 200])
    expect(await uploadPdf('t', 'fold', new File([bytes], 'Ch 1.pdf'))).toBe('f1')
    const latin = (b) => String.fromCharCode(...b)
    const sent = latin(new Uint8Array(await fetch.mock.calls[0][1].body.arrayBuffer()))
    expect(sent).toContain(latin(bytes))
    expect(sent).toContain('"parents":["fold"]')
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'Big.pdf')
    expect(await uploadPdf('t', 'fold', big)).toBe('f1')
    expect(fetch.mock.calls[2][0]).toBe('https://www.googleapis.com/upload/there')
    expect(fetch.mock.calls[2][1].body).toBe(big)
  })
})
