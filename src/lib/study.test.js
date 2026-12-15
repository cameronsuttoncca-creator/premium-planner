import { describe, expect, it } from 'vitest'
import {
  addCards,
  deckStats,
  isDue,
  lastSevenDays,
  logReview,
  minutesFor,
  newCard,
  nextLabel,
  normalizeStudy,
  parseCardFile,
  parsePastedCards,
  rateCard,
  removeSubject,
  startingStudy,
  studyQueue,
  studyStreak,
  subjectStats,
  weekSummary,
} from './study'

const NOW = new Date(2026, 11, 15, 10, 0)

describe('study: data', () => {
  it('starts with your eight subjects, each with a General deck', () => {
    const s = normalizeStudy(null)
    expect(s.subjects.map((x) => x.name)).toEqual(['History', 'Ancient History', 'Mythology', 'Biology', 'Chemistry', 'Math', 'Anatomy & Physiology', 'Medicine'])
    expect(s.decks).toHaveLength(8)
    expect(s.decks.every((d) => d.name === 'General')).toBe(true)
  })
  it('cleans saved data and drops cards whose deck is gone', () => {
    const base = startingStudy()
    const card = newCard(base.decks[0].id, 'Q', 'A', NOW)
    const raw = { ...base, cards: [card, { ...card, id: 'x', deckId: 'nope' }, { ...card, id: 'y', front: '', back: '' }], log: { '2026-12-14': { n: 3, right: 2 }, bad: 4, '2026-12-13': 0 } }
    const s = normalizeStudy(JSON.parse(JSON.stringify(raw)))
    expect(s.cards).toEqual([card])
    expect(s.log).toEqual({ '2026-12-14': { n: 3, right: 2 } })
  })
  it('removing a subject removes its decks and cards', () => {
    const base = startingStudy()
    const s = { ...base, cards: [newCard(base.decks[0].id, 'Q', 'A'), newCard(base.decks[1].id, 'Q', 'A')] }
    const after = removeSubject(s, base.subjects[0].id)
    expect(after.subjects).toHaveLength(7)
    expect(after.decks).toHaveLength(7)
    expect(after.cards).toHaveLength(1)
  })
})

describe('study: spaced repetition', () => {
  const fresh = newCard('d', 'Q', 'A', NOW)
  it('labels each button with when the card comes back', () => {
    expect(['again', 'hard', 'good', 'easy'].map((g) => nextLabel(fresh, g))).toEqual(['1 min', '1 day', '1 day', '4 days'])
    const later = { ...fresh, reps: 4, interval: 10, ease: 2.5 }
    expect(['again', 'hard', 'good', 'easy'].map((g) => nextLabel(later, g))).toEqual(['1 min', '12 days', '25 days', '1 mo'])
  })
  it('Good grows the gap; Again resets it and counts a lapse', () => {
    let c = rateCard(fresh, 'good', NOW)
    expect(c.interval).toBe(1)
    c = rateCard(c, 'good', NOW)
    expect(c.interval).toBe(3)
    c = rateCard(c, 'good', NOW)
    expect(c.interval).toBe(8)
    const lapsed = rateCard(c, 'again', NOW)
    expect({ interval: lapsed.interval, lapses: lapsed.lapses, ease: lapsed.ease }).toEqual({ interval: 0, lapses: 1, ease: 2.3 })
    expect(Date.parse(lapsed.due) - NOW.getTime()).toBe(60000)
  })
  it('new and due-today cards are in the queue, due ones first', () => {
    const base = startingStudy()
    const d = base.decks[0].id
    const newer = newCard(d, 'new', 'a', NOW)
    const due = { ...newCard(d, 'due', 'a', NOW), reps: 2, interval: 3, due: new Date(2026, 11, 15, 18).toISOString() }
    const later = { ...newCard(d, 'later', 'a', NOW), reps: 2, interval: 3, due: new Date(2026, 11, 16, 9).toISOString() }
    const s = { ...base, cards: [newer, due, later] }
    expect(studyQueue(s, NOW).map((c) => c.front)).toEqual(['due', 'new'])
    expect(isDue(later, NOW)).toBe(false)
    expect(studyQueue(s, NOW, { subjectId: base.subjects[1].id })).toEqual([])
    const [hist] = subjectStats(s, NOW)
    expect({ cards: hist.cards, due: hist.due, fresh: hist.fresh, known: hist.known }).toEqual({ cards: 3, due: 2, fresh: 1, known: 0 })
    expect(deckStats(s, d, NOW).cards).toBe(3)
  })
  it('streak, last 7 days and the week summary come from the log', () => {
    let log = {}
    log = logReview(log, 'good', new Date(2026, 11, 13))
    log = logReview(log, 'again', new Date(2026, 11, 14))
    log = logReview(log, 'easy', new Date(2026, 11, 14))
    expect(studyStreak(log, NOW)).toBe(2) // nothing yet today: counts up to yesterday
    expect(studyStreak(logReview(log, 'good', NOW), NOW)).toBe(3)
    expect(lastSevenDays(log, NOW).map((d) => d.studied)).toEqual([false, false, false, false, true, true, false])
    expect(weekSummary(log, NOW)).toEqual({ reviews: 3, percentRight: 67 })
    expect(minutesFor(57)).toBe(10)
  })
})

describe('study: bringing cards in', () => {
  it('reads Quizlet/Anki style files: tabs or commas, quotes, an optional deck column', () => {
    expect(parseCardFile('Front,Back\nCapital of Egypt?,Cairo\n"Bones, adult",206,Skeletal\nno back,\n').cards).toEqual([
      { front: 'Capital of Egypt?', back: 'Cairo', deck: '' },
      { front: 'Bones, adult', back: '206', deck: 'Skeletal' },
    ])
    const tsv = parseCardFile('#separator:tab\nZeus\tKing of the gods\n"Multi\nline"\tyes')
    expect(tsv.cards.map((c) => c.front)).toEqual(['Zeus', 'Multi\nline'])
  })
  it('reads a pasted list', () => {
    expect(parsePastedCards('Ra - Sun god\nThoth: Writing\nOsiris\tUnderworld\njust a line').cards.map((c) => [c.front, c.back])).toEqual([
      ['Ra', 'Sun god'],
      ['Thoth', 'Writing'],
      ['Osiris', 'Underworld'],
    ])
  })
  it('adds cards to a deck, makes decks named in the file, and skips repeats', () => {
    const base = startingStudy()
    const sub = base.subjects[2].id
    const deck = base.decks[2].id
    const first = addCards(base, sub, deck, [{ front: 'Zeus', back: 'Sky', deck: '' }, { front: 'Ra', back: 'Sun', deck: 'Egyptian' }], NOW)
    expect({ added: first.added, newDecks: first.newDecks }).toEqual({ added: 2, newDecks: 1 })
    const again = addCards(first.study, sub, deck, [{ front: 'zeus', back: 'sky', deck: '' }, { front: 'Ra', back: 'Sun', deck: 'egyptian' }], NOW)
    expect({ added: again.added, duplicates: again.duplicates, newDecks: again.newDecks }).toEqual({ added: 0, duplicates: 2, newDecks: 0 })
  })
})
