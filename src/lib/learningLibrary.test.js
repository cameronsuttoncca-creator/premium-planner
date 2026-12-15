import { describe, it, expect } from 'vitest'
import { startingLearning, normalizeLearning, saveTopic, searchLearning } from './learning'
import {
  saveSource, removeSource, setChapters, parseChapterList, toggleChapter, logReading, sourcePct, currentChapter,
  positionText, addNote, saveNote, removeNote, definitions, outline, richPieces, readingTotals, finishAtPace, notesInOrder, citation,
} from './learningLibrary'

const NOW = new Date('2026-12-15T10:00:00')
const base = () => {
  let l = startingLearning()
  const anat = l.subjects.find((s) => s.name === 'Anatomy')
  const r = saveTopic(l, { subjectId: anat.id, name: 'Test bones' }, NOW)
  return { l: r.learning, anat, topicId: r.id }
}

describe('reading library (Step 111)', () => {
  it('adds a source with a type code and keeps it after cleaning', () => {
    const { l, anat } = base()
    const a = saveSource(l, { title: 'Test Anatomy Text', type: 'textbook', authors: 'Doe, J.', totalPages: 400, subjectIds: [anat.id, 'nope'] }, NOW)
    const b = saveSource(a.learning, { title: 'Test paper', type: 'article' }, NOW)
    const src = b.learning.sources
    expect(src.map((s) => s.code)).toEqual(['TXT-01', 'ART-01'])
    expect(src[0].subjectIds).toEqual([anat.id])
    const again = normalizeLearning(JSON.parse(JSON.stringify(b.learning)))
    expect(again.sources).toHaveLength(2)
    expect(again.sources[0].totalPages).toBe(400)
  })

  it('reads a pasted chapter list', () => {
    expect(parseChapterList('7 Axial skeleton 213-262\nCh. 8: Appendicular skeleton, pp. 263–290\nPreface')).toEqual([
      { num: '7', title: 'Axial skeleton', startPage: 213, endPage: 262 },
      { num: '8', title: 'Appendicular skeleton', startPage: 263, endPage: 290 },
      { num: '3', title: 'Preface', startPage: null, endPage: null },
    ])
  })

  it('logging pages ticks passed chapters, works out position and adds a study session', () => {
    const { l, anat, topicId } = base()
    let { learning, id } = saveSource(l, { title: 'Test Text', totalPages: 300, subjectIds: [anat.id] }, NOW)
    learning = setChapters(learning, id, [
      { num: 1, title: 'One', startPage: 1, endPage: 100 },
      { num: 2, title: 'Two', startPage: 101, endPage: 200, topicId },
      { num: 3, title: 'Three', startPage: 201, endPage: 300 },
    ], NOW)
    learning = logReading(learning, { sourceId: id, toPage: 150, minutes: 40 }, NOW)
    const s = learning.sources[0]
    expect(s.status).toBe('reading')
    expect(s.chapters.map((c) => c.done)).toEqual([true, false, false])
    expect(currentChapter(s).title).toBe('Two')
    expect(positionText(s)).toBe('Ch 2 of 3')
    expect(sourcePct(s)).toBe(50)
    expect(learning.readingLog[0]).toMatchObject({ fromPage: 0, toPage: 150, minutes: 40 })
    expect(learning.sessions.at(-1)).toMatchObject({ subjectId: anat.id, topicId, minutes: 40 })
    expect(readingTotals(learning, NOW).week).toBe(150)
    expect(finishAtPace(learning, s, NOW)).toBe('2027-01-14')
    learning = logReading(learning, { sourceId: id, toPage: 300 }, NOW)
    expect(learning.sources[0].status).toBe('finished')
    expect(learning.sessions).toHaveLength(1)
    learning = toggleChapter(learning, id, learning.sources[0].chapters[0].id, NOW)
    expect(learning.sources[0].chapters[0].done).toBe(false)
  })

  it('notes: codes, blocks, Cornell parts, definitions and outline', () => {
    const { l, anat, topicId } = base()
    let { learning, id: srcId } = saveSource(l, { title: 'Test Text', subjectIds: [anat.id] }, NOW)
    const a = addNote(learning, { subjectId: anat.id, topicId, sourceId: srcId }, NOW)
    const b = addNote(a.learning, { subjectId: anat.id }, NOW)
    expect(b.learning.notes.map((n) => n.code)).toEqual([`N-${anat.code}-01`, `N-${anat.code}-02`])
    expect(b.learning.notes[0].title).toBe('Test bones')
    learning = saveNote(b.learning, a.id, {
      layout: 'cornell',
      blocks: [{ type: 'h2', text: 'Skull' }, { type: 'def', term: 'Suture', text: 'A fibrous joint', page: '214' }, { type: 'nonsense' }],
      cues: [{ text: 'What is a suture?' }, { text: '  ' }],
      summary: 'Sum',
    }, NOW)
    const n = learning.notes[0]
    expect(n.layout).toBe('cornell')
    expect(n.blocks).toHaveLength(2)
    expect(n.cues).toHaveLength(1)
    expect(definitions(n)).toEqual([{ id: n.blocks[1].id, term: 'Suture', text: 'A fibrous joint', page: '214' }])
    expect(outline(n)[0].text).toBe('Skull')
    expect(notesInOrder(learning, anat.id, [topicId])[0].id).toBe(a.id)
    expect(searchLearning(learning, ['suture']).map((h) => h.kind)).toContain('note')
    const gone = removeSource(learning, srcId)
    expect(gone.notes[0].sourceId).toBe(null)
    expect(removeNote(gone, a.id).notes).toHaveLength(1)
  })

  it('splits highlights and bold', () => {
    expect(richPieces('a ==b== **c** d')).toEqual([
      { kind: 'text', text: 'a ' }, { kind: 'mark', text: 'b' }, { kind: 'text', text: ' ' }, { kind: 'bold', text: 'c' }, { kind: 'text', text: ' d' },
    ])
  })

  it('cleans bad saved data and builds a citation', () => {
    const { l, anat } = base()
    const bad = normalizeLearning({ ...l, sources: [{ id: 's', title: 'T', status: 'x', chapters: [{ title: 'C', startPage: 'abc' }], subjectIds: [anat.id] }, { id: 'no-title' }], readingLog: [{ id: 'r', sourceId: 'gone', date: '2026-12-01' }], notes: [{ id: 'n', subjectId: 'gone' }] })
    expect(bad.sources).toHaveLength(1)
    expect(bad.sources[0].status).toBe('queued')
    expect(bad.sources[0].chapters[0].startPage).toBe(null)
    expect(bad.readingLog).toEqual([])
    expect(bad.notes).toEqual([])
    expect(citation({ authors: 'Doe, J', year: '2023', title: 'T', edition: '4th ed.', publisher: 'Pub' })).toEqual({ before: 'Doe, J. (2023).', title: 'T', after: '(4th ed.) Pub.' })
  })
})
