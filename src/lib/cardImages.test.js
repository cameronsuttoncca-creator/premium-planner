import { describe, it, expect } from 'vitest'
import { startingLearning, normalizeLearning, saveTopic } from './learning'
import { addNote, saveNote, removeNote } from './learningLibrary'
import { addCards, saveCard, removeCard, cardPrompt, cardProblem, cleanBoxes, boxNumber, searchCards } from './flashcards'
import { addImage, imageOf, imageStats, pruneImages, normalizeImages, dataBytes, fitSize, bytesText } from './cardImages'

const NOW = new Date('2026-12-15T10:00:00')
// A tiny made-up "picture" (valid base64; the app never decodes it in these checks).
const PIC = { data: 'data:image/jpeg;base64,' + 'QUJD'.repeat(50), w: 800, h: 600 }
const PIC2 = { data: 'data:image/png;base64,' + 'WFla'.repeat(40), w: 400, h: 400 }
const base = () => {
  const l = startingLearning()
  const anat = l.subjects.find((s) => s.name === 'Anatomy')
  const r = saveTopic(l, { subjectId: anat.id, name: 'Test bones' }, NOW)
  const img = addImage(r.learning, PIC, NOW)
  return { l: img.learning, anat, topicId: r.id, imageId: img.id }
}
const BOXES = [
  { id: 'a', x: 0.1, y: 0.1, w: 0.2, h: 0.1, label: 'Test part A' },
  { id: 'b', x: 0.5, y: 0.5, w: 0.2, h: 0.1, label: 'Test part B' },
]

describe('pictures (Step 133)', () => {
  it('stores a picture once, sizes it and rejects anything that is not a picture', () => {
    const l = startingLearning()
    const a = addImage(l, PIC, NOW)
    expect(a.id).toBeTruthy()
    expect(imageOf(a.learning, a.id).w).toBe(800)
    const again = addImage(a.learning, PIC, NOW)
    expect(again.id).toBe(a.id)
    expect(again.learning.images).toHaveLength(1)
    expect(addImage(l, { data: 'javascript:alert(1)' }).id).toBeNull()
    expect(addImage(l, { data: 'data:text/html;base64,QUJD' }).id).toBeNull()
    expect(dataBytes(PIC.data)).toBe(150)
    expect(imageStats(a.learning)).toEqual({ count: 1, bytes: 150 })
    expect(fitSize(4000, 3000)).toEqual({ w: 1200, h: 900 })
    expect(fitSize(300, 200)).toEqual({ w: 300, h: 200 })
    expect(bytesText(150)).toBe('1 KB')
    expect(bytesText(3.4 * 1024 * 1024)).toBe('3.4 MB')
  })

  it('makes a picture card that needs a picture and an answer', () => {
    const { l, anat, imageId } = base()
    expect(cardProblem({ type: 'picture', back: 'x' })).toBe('Add a picture.')
    expect(cardProblem({ type: 'picture', imageId })).toBe('Write the answer.')
    const r = addCards(l, [{ subjectId: anat.id, type: 'picture', imageId, front: '', back: 'Test answer' }], NOW)
    const c = r.learning.cards[0]
    expect(c.imageId).toBe(imageId)
    expect(cardPrompt(c)).toBe('What is shown?')
    expect(normalizeLearning(r.learning).cards).toHaveLength(1)
  })

  it('makes one diagram card per box, sharing a group, and checks every box is named', () => {
    const { l, anat, topicId, imageId } = base()
    expect(cardProblem({ type: 'diagram', imageId, boxes: [] })).toMatch(/Draw a box/)
    expect(cardProblem({ type: 'diagram', imageId, boxes: [BOXES[0], { ...BOXES[1], label: '' }] })).toBe('Name box 2.')
    const r = addCards(l, [{ subjectId: anat.id, topicId, type: 'diagram', imageId, boxes: BOXES, front: '' }], NOW)
    const cards = r.learning.cards
    expect(cards).toHaveLength(2)
    expect(new Set(cards.map((c) => c.group)).size).toBe(1)
    expect(cards.map((c) => c.back)).toEqual(['Test part A', 'Test part B'])
    expect(cards.every((c) => c.hideAll === true)).toBe(true)
    expect(boxNumber(cards[1])).toBe(2)
    expect(cardPrompt(cards[1])).toBe('Name the labelled part · box 2')
    const back = normalizeLearning(r.learning)
    expect(back.cards).toHaveLength(2)
    expect(back.cards[0].boxes).toHaveLength(2)
    expect(back.images).toHaveLength(1)
  })

  it('keeps diagram cards in step when boxes change, keeping progress on boxes that stay', () => {
    const { l, anat, imageId } = base()
    let x = addCards(l, [{ subjectId: anat.id, type: 'diagram', imageId, boxes: BOXES }], NOW).learning
    const a = x.cards.find((c) => c.box === 'a')
    x = { ...x, cards: x.cards.map((c) => (c.id === a.id ? { ...c, reps: 4, interval: 9 } : c)) }
    // Rename A, remove B, add C; hide only the asked box.
    x = saveCard(x, a.id, { boxes: [{ ...BOXES[0], label: 'Test part A2' }, { id: 'c', x: 0.7, y: 0.1, w: 0.1, h: 0.1, label: 'Test part C' }], hideAll: false })
    expect(x.cards).toHaveLength(2)
    const a2 = x.cards.find((c) => c.box === 'a')
    expect(a2.id).toBe(a.id)
    expect(a2.reps).toBe(4)
    expect(a2.back).toBe('Test part A2')
    expect(a2.hideAll).toBe(false)
    expect(x.cards.find((c) => c.box === 'c').reps).toBe(0)
    // Turned into a basic card: one card stays and the picture goes.
    x = saveCard(x, a.id, { type: 'basic', front: 'Test front', back: 'Test back' })
    expect(x.cards).toHaveLength(1)
    expect(x.cards[0].imageId).toBeUndefined()
    expect(x.images).toHaveLength(0)
  })

  it('removes the whole diagram and its picture together', () => {
    const { l, anat, imageId } = base()
    const x = addCards(l, [{ subjectId: anat.id, type: 'diagram', imageId, boxes: BOXES }], NOW).learning
    const gone = removeCard(x, x.cards[1].id)
    expect(gone.cards).toHaveLength(0)
    expect(gone.images).toHaveLength(0)
  })

  it('keeps a picture used by a note and drops it when the note goes', () => {
    const { l, anat, imageId } = base()
    const n = addNote(l, { subjectId: anat.id, title: 'Test note' }, NOW)
    let x = saveNote(n.learning, n.id, { blocks: [{ id: 'p1', type: 'image', imageId, text: 'Test caption' }, { id: 'p2', type: 'image', text: 'no picture' }] }, NOW)
    const blocks = x.notes[0].blocks
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toMatchObject({ type: 'image', imageId, text: 'Test caption' })
    expect(normalizeLearning(x).images).toHaveLength(1)
    x = removeNote(x, n.id)
    expect(x.images).toHaveLength(0)
  })

  it('cleans saved data: bad boxes, missing pictures and unused pictures', () => {
    expect(cleanBoxes([{ x: -1, y: 0.5, w: 2, h: 0.2, label: ' Test ' }, { x: 0.1, y: 0.1, w: 0.001, h: 0.2 }, { x: 'a' }])).toEqual([
      { id: 'box-0', x: 0, y: 0.5, w: 1, h: 0.2, label: 'Test' },
    ])
    const { l, anat, imageId } = base()
    const x = addCards(l, [{ subjectId: anat.id, type: 'picture', imageId, back: 'Test answer' }], NOW).learning
    const raw = { ...x, images: [...x.images, { id: 'unused', ...PIC2 }], cards: [...x.cards, { ...x.cards[0], id: 'orphan', imageId: 'missing' }] }
    const out = normalizeLearning(raw)
    expect(out.cards.map((c) => c.id)).toEqual([x.cards[0].id])
    expect(out.images.map((m) => m.id)).toEqual([imageId])
    expect(normalizeImages([{ id: 'x', data: 'not a picture' }])).toEqual([])
    expect(pruneImages({ ...x, cards: [] }).images).toEqual([])
  })

  it('finds a diagram once by any of its labels', () => {
    const { l, anat, imageId } = base()
    const x = addCards(l, [{ subjectId: anat.id, type: 'diagram', imageId, boxes: BOXES }], NOW).learning
    const hit = (...t) => t.join(' ').toLowerCase().includes('part b')
    expect(searchCards(x, hit)).toHaveLength(1)
  })
})
