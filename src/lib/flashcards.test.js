import { describe, it, expect } from 'vitest'
import { startingLearning, normalizeLearning, saveTopic, searchLearning } from './learning'
import { addNote, saveNote } from './learningLibrary'
import {
  addCards, saveCard, removeCard, setSuspended, resetCard, gradeCard, schedule, queue, deckStats, decks, forecast,
  reviewStreak, retention, clozeBlanks, clozePieces, cardPrompt, cardProblem, parseDeckText, stripHtml,
  suggestionsFromNotes, logReviewTime, intervalText, NEW_PER_DAY,
} from './flashcards'

const NOW = new Date('2026-12-15T10:00:00')
const day = (n) => new Date(NOW.getTime() + n * 86400000)
const base = () => {
  const l = startingLearning()
  const anat = l.subjects.find((s) => s.name === 'Anatomy')
  const r = saveTopic(l, { subjectId: anat.id, name: 'Test bones' }, NOW)
  return { l: r.learning, anat, topicId: r.id }
}

describe('flashcards (Step 112)', () => {
  it('adds basic and cloze cards; a cloze makes one card per blank', () => {
    const { l, anat, topicId } = base()
    const r = addCards(l, [
      { subjectId: anat.id, topicId, type: 'basic', front: 'Test term?', back: 'Test answer' },
      { subjectId: anat.id, topicId, type: 'cloze', front: 'The {{alpha}} joins the {{beta}}.' },
      { subjectId: anat.id, type: 'basic', front: 'No back' },
    ], NOW)
    expect(r.ids).toHaveLength(3)
    const [b, c1, c2] = r.learning.cards
    expect(b.state).toBe('new')
    expect(c1.group).toBe(c2.group)
    expect([c1.blank, c2.blank]).toEqual([0, 1])
    expect(cardPrompt(c2)).toBe('The alpha joins the […].')
    const again = normalizeLearning(JSON.parse(JSON.stringify(r.learning)))
    expect(again.cards).toHaveLength(3)
  })

  it('reads cloze blanks and hides only the tested one', () => {
    expect(clozeBlanks('a {{x}} b {{y}}')).toEqual(['x', 'y'])
    expect(clozePieces('a {{x}} b {{y}}', 1)).toEqual([
      { kind: 'text', text: 'a ' }, { kind: 'text', text: 'x' }, { kind: 'text', text: ' b ' }, { kind: 'blank', text: '[…]' },
    ])
    expect(clozePieces('{{x}}', 0, true)).toEqual([{ kind: 'filled', text: 'x' }])
    expect(cardProblem({ type: 'cloze', front: 'no blanks' })).toMatch(/double braces/)
    expect(cardProblem({ type: 'basic', front: 'q', back: 'a' })).toBe('')
  })

  it('schedules like classic Anki', () => {
    const fresh = { state: 'new', interval: 0, ease: 2.5, lapses: 0 }
    expect(schedule(fresh, 'again').interval).toBe(0)
    expect(schedule(fresh, 'good').interval).toBe(1)
    expect(schedule(fresh, 'easy').interval).toBe(4)
    const rev = { state: 'review', interval: 10, ease: 2.5, lapses: 0 }
    expect(schedule(rev, 'hard')).toMatchObject({ interval: 12, ease: 2.35 })
    expect(schedule(rev, 'good')).toMatchObject({ interval: 25, ease: 2.5 })
    expect(schedule(rev, 'easy')).toMatchObject({ interval: 33, ease: 2.65 })
    expect(schedule(rev, 'again')).toMatchObject({ state: 'learning', interval: 0, ease: 2.3, lapses: 1 })
    expect(schedule({ ...rev, ease: 1.3 }, 'again').ease).toBe(1.3)
    expect(intervalText(0)).toBe('today')
    expect(intervalText(25)).toBe('4 wk')
  })

  it('grading moves a card through the queue and keeps its history', () => {
    const { l, anat } = base()
    let { learning, ids } = addCards(l, [{ subjectId: anat.id, type: 'basic', front: 'Q1', back: 'A1' }], NOW)
    expect(queue(learning, {}, NOW).map((c) => c.id)).toEqual(ids)
    learning = gradeCard(learning, ids[0], 'again', NOW)
    expect(queue(learning, {}, NOW)).toHaveLength(1) // back in today's session
    learning = gradeCard(learning, ids[0], 'good', NOW)
    expect(queue(learning, {}, NOW)).toHaveLength(0)
    expect(queue(learning, {}, day(1))).toHaveLength(1)
    learning = gradeCard(learning, ids[0], 'good', day(1))
    const c = learning.cards[0]
    expect(c).toMatchObject({ state: 'review', interval: 3, reps: 3, due: '2026-12-19', firstSeen: '2026-12-15' })
    expect(c.history.map((h) => h.grade)).toEqual(['again', 'good', 'good'])
    expect(reviewStreak(learning, day(1))).toBe(2)
    expect(retention(learning.cards, day(1))).toBe(100) // the first sighting doesn't count
  })

  it('limits new cards a day, and suspended cards stay out', () => {
    const { l, anat } = base()
    const many = Array.from({ length: NEW_PER_DAY + 5 }, (_, i) => ({ subjectId: anat.id, type: 'basic', front: `Q${i}`, back: 'A' }))
    let { learning } = addCards(l, many, NOW)
    expect(queue(learning, {}, NOW)).toHaveLength(NEW_PER_DAY)
    learning = setSuspended(learning, learning.cards[0].id, true)
    expect(queue(learning, {}, NOW).some((c) => c.id === learning.cards[0].id)).toBe(false)
    const stats = deckStats(learning, { subjectId: anat.id }, NOW)
    expect(stats).toMatchObject({ cards: NEW_PER_DAY + 5, new: NEW_PER_DAY + 4, suspended: 1, due: 0 })
  })

  it('works out decks, the forecast and resets', () => {
    const { l, anat, topicId } = base()
    let { learning, ids } = addCards(l, [
      { subjectId: anat.id, topicId, type: 'basic', front: 'Q', back: 'A' },
      { subjectId: anat.id, type: 'basic', front: 'Q2', back: 'A' },
    ], NOW)
    learning = gradeCard(learning, ids[0], 'easy', NOW)
    const d = decks(learning, NOW)
    expect(d.map((x) => [x.name, x.cards])).toEqual([['Anatomy', 2], ['Test bones', 1]])
    expect(forecast(learning, NOW, 7)[4].count).toBe(1)
    learning = resetCard(learning, ids[0])
    expect(learning.cards[0]).toMatchObject({ state: 'new', reps: 0, history: [] })
  })

  it('editing a cloze keeps progress on blanks that remain', () => {
    const { l, anat } = base()
    let { learning, ids } = addCards(l, [{ subjectId: anat.id, type: 'cloze', front: '{{a}} and {{b}}' }], NOW)
    learning = gradeCard(learning, ids[0], 'good', NOW)
    learning = saveCard(learning, ids[0], { front: '{{a}} and {{b}} and {{c}}' })
    expect(learning.cards).toHaveLength(3)
    expect(learning.cards.find((c) => c.blank === 0).reps).toBe(1)
    learning = saveCard(learning, ids[0], { front: 'just {{a}}' })
    expect(learning.cards).toHaveLength(1)
    learning = removeCard(learning, learning.cards[0].id)
    expect(learning.cards).toHaveLength(0)
  })

  it('suggests cards from notes and skips ones already made', () => {
    const { l, anat, topicId } = base()
    let { learning, id } = addNote(l, { subjectId: anat.id, topicId, title: 'Test note' }, NOW)
    learning = saveNote(learning, id, {
      layout: 'cornell',
      blocks: [
        { id: 'b1', type: 'def', term: 'Test term', text: 'Test meaning.', page: '12' },
        { id: 'b2', type: 'text', text: 'First fact has ==one==. Second has nothing. Third has ==two== and ==three==.' },
        { id: 'b3', type: 'table', text: '', rows: [['Thing', 'Count'], ['Alpha', '5'], ['', 'x']] },
      ],
      cues: [{ id: 'c1', text: 'Why test?' }],
    }, NOW)
    const s = suggestionsFromNotes(learning, anat.id)
    expect(s.map((x) => x.kind)).toEqual(['Definition', 'Highlight', 'Highlight', 'Table row', 'Cornell cue'])
    expect(s[0]).toMatchObject({ front: 'Test term', back: 'Test meaning.', page: '12' })
    expect(s[2].front).toBe('Third has {{two}} and {{three}}.')
    expect(s[3]).toMatchObject({ front: 'Alpha — Count?', back: '5' })
    learning = addCards(learning, [s[0], s[2]], NOW).learning
    expect(learning.cards).toHaveLength(3)
    expect(suggestionsFromNotes(learning, anat.id)).toHaveLength(3)
  })

  it('reads Anki and Quizlet exports', () => {
    const anki = '#separator:tab\n#html:true\n#tags column:3\nWhat is <b>X</b>?\tIt is Y<br>really\ttagA\n{{c1::Alpha}} beats {{c2::Beta::hint}}\t\ttagB\n'
    expect(parseDeckText(anki)).toEqual([
      { type: 'basic', front: 'What is X?', back: 'It is Y\nreally', tags: 'tagA' },
      { type: 'cloze', front: '{{Alpha}} beats {{Beta}}', back: '', tags: 'tagB' },
    ])
    expect(parseDeckText('one - uno\ntwo - dos')).toEqual([
      { type: 'basic', front: 'one', back: 'uno', tags: '' },
      { type: 'basic', front: 'two', back: 'dos', tags: '' },
    ])
    expect(parseDeckText('"a, b",c\nd,e', 'comma').map((x) => x.front)).toEqual(['a, b', 'd'])
    expect(stripHtml('a&nbsp;&amp;&lt;b&gt;')).toBe('a &<b>')
  })

  it('logs review time per subject and finds cards in search', () => {
    const { l, anat } = base()
    const hist = l.subjects.find((s) => s.name !== 'Anatomy')
    let { learning } = addCards(l, [{ subjectId: anat.id, type: 'basic', front: 'Zygomatic test', back: 'cheek' }], NOW)
    learning = logReviewTime(learning, { [anat.id]: 3, [hist.id]: 1 }, 8, NOW)
    expect(learning.sessions.map((s) => s.minutes).sort()).toEqual([2, 6])
    expect(searchLearning(learning, ['zygomatic']).map((h) => h.kind)).toContain('card')
  })
})
