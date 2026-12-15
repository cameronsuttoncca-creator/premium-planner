import { describe, expect, it } from 'vitest'
import {
  activeWorkspaces,
  addDiscipline,
  addObjective,
  categoryStatus,
  clock,
  formatMinutes,
  learningLine,
  logSession,
  makeCode,
  neighbours,
  nextTopic,
  normalizeLearning,
  openObjectives,
  pauseTimer,
  removeCategory,
  removeDiscipline,
  removeSubject,
  removeTopic,
  resumeTimer,
  saveCategory,
  saveSubject,
  saveTopic,
  searchLearning,
  setTopicStatus,
  startTimer,
  startingLearning,
  stopTimer,
  studyStreak,
  subjectSummary,
  syllabus,
  syllabusGroups,
  timeTotals,
  timerMs,
  toggleObjective,
  topicCode,
  weekNumber,
  weeklyMinutes,
} from './learning'

const NOW = new Date(2026, 11, 15, 20, 0) // Tue 15 Dec 2026
const anat = (l) => l.subjects.find((s) => s.code === 'ANAT')

function withTopics() {
  let l = startingLearning()
  const sid = anat(l).id
  l = addDiscipline(l, sid, 'Gross anatomy')
  const did = anat(l).disciplines[0].id
  let r = saveTopic(l, { subjectId: sid, name: 'Anatomical terminology', disciplineId: did, status: 'ma' }, NOW)
  r = saveTopic(r.learning, { subjectId: sid, name: 'Tissues', disciplineId: did }, NOW)
  r = saveTopic(r.learning, { subjectId: sid, name: 'Skeletal system', disciplineId: did, status: 'le' }, NOW)
  const skel = r.id
  r = saveTopic(r.learning, { subjectId: sid, name: 'Axial skeleton', parentId: skel, disciplineId: did }, NOW)
  const axial = r.id
  r = saveTopic(r.learning, { subjectId: sid, name: 'Appendicular skeleton', parentId: skel }, NOW)
  const app = r.id
  r = saveTopic(r.learning, { subjectId: sid, name: 'Histology basics' }, NOW)
  return { l: r.learning, sid, did, skel, axial, app }
}

describe('starting library', () => {
  it('has the 21 subjects in 5 categories, with unique codes', () => {
    const l = startingLearning()
    expect(l.categories.map((c) => c.name)).toEqual(['History', 'Mythology', 'Science', 'Mathematics', 'Medicine & Health'])
    expect(l.subjects).toHaveLength(21)
    expect(new Set(l.subjects.map((s) => s.code)).size).toBe(21)
    expect(normalizeLearning(null).subjects).toHaveLength(21)
    expect(normalizeLearning(undefined).topics).toEqual([])
  })

  it('cleans saved data: drops broken links, fixes bad values, keeps good ones', () => {
    const { l, axial } = withTopics()
    const raw = JSON.parse(JSON.stringify(l))
    raw.topics.push({ id: 'x', subjectId: 'nope', name: 'Orphan' })
    raw.topics[0].status = 'weird'
    raw.sessions.push({ id: 's1', subjectId: anat(l).id, topicId: axial, date: '2026-12-14', minutes: 45 }, { id: 's2', subjectId: anat(l).id, date: 'bad', minutes: 5 })
    const n = normalizeLearning(raw)
    expect(n.topics.find((t) => t.id === 'x')).toBeUndefined()
    expect(n.topics[0].status).toBe('ns')
    expect(n.sessions.map((s) => s.id)).toEqual(['s1'])
    expect(n.topics.find((t) => t.id === axial).parentId).toBeTruthy()
  })
})

describe('codes', () => {
  it('makes short unique codes from names', () => {
    expect(makeCode('Anatomy')).toBe('ANAT')
    expect(makeCode('Greek Mythology')).toBe('GRMY')
    expect(makeCode('History of Art and Design')).toBe('HAD')
    expect(makeCode('Anatomy', ['ANAT'])).toBe('ANA2')
  })

  it('numbers topics and subtopics: ANAT-03, ANAT-03.1', () => {
    const { l, skel, axial, app } = withTopics()
    const t = (id) => l.topics.find((x) => x.id === id)
    expect(topicCode(l, t(skel))).toBe('ANAT-03')
    expect(topicCode(l, t(axial))).toBe('ANAT-03.1')
    expect(topicCode(l, t(app))).toBe('ANAT-03.2')
    expect(syllabus(l, anat(l).id).map((x) => topicCode(l, x))).toEqual(['ANAT-01', 'ANAT-02', 'ANAT-03', 'ANAT-03.1', 'ANAT-03.2', 'ANAT-04'])
  })

  it('keeps one level of subtopics and puts subtopics under their parent’s discipline', () => {
    const { l, sid, axial } = withTopics()
    const r = saveTopic(l, { subjectId: sid, name: 'Too deep', parentId: axial }, NOW)
    expect(r.learning.topics.find((t) => t.id === r.id).parentId).toBeNull()
    const groups = syllabusGroups(l, sid)
    expect(groups.map((g) => [g.name, g.topics.length])).toEqual([
      ['Gross anatomy', 5],
      ['Other topics', 1],
    ])
  })

  it('subject codes stay unique when saving', () => {
    const l = startingLearning()
    const r = saveSubject(l, { categoryId: l.categories[4].id, name: 'Anatomy II', code: 'ANAT' }, NOW)
    expect(r.learning.subjects.find((s) => s.id === r.id).code).toBe('ANA2')
  })
})

describe('changing the library', () => {
  it('removing a topic removes its subtopics; sessions stay with the subject', () => {
    let { l, sid, skel, axial } = withTopics()
    l = logSession(l, { subjectId: sid, topicId: axial, date: '2026-12-14', minutes: 45 }, NOW)
    l = removeTopic(l, skel)
    expect(l.topics.some((t) => t.id === axial)).toBe(false)
    expect(l.sessions[0].topicId).toBeNull()
    expect(l.sessions[0].subjectId).toBe(sid)
  })

  it('a discipline can be removed without losing its topics; only empty categories can be removed', () => {
    let { l, sid, did } = withTopics()
    l = removeDiscipline(l, sid, did)
    expect(l.topics.filter((t) => t.subjectId === sid)).toHaveLength(6)
    expect(syllabusGroups(l, sid)[0].name).toBe('Topics')
    expect(removeCategory(l, l.categories[0].id).categories).toHaveLength(5)
    const added = saveCategory(l, { name: 'Philosophy' })
    expect(added.categories.at(-1).code).toBe('PHIL')
    expect(removeCategory(added, added.categories.at(-1).id).categories).toHaveLength(5)
  })

  it('removing a subject removes its topics and sessions', () => {
    let { l, sid } = withTopics()
    l = logSession(l, { subjectId: sid, date: '2026-12-14', minutes: 30 }, NOW)
    l = removeSubject(l, sid)
    expect(l.subjects).toHaveLength(20)
    expect(l.topics).toHaveLength(0)
    expect(l.sessions).toHaveLength(0)
  })

  it('status changes fill in dates and are logged', () => {
    let { l, axial } = withTopics()
    l = setTopicStatus(l, axial, 're', NOW)
    let t = l.topics.find((x) => x.id === axial)
    expect(t.startDate).toBe('2026-12-15')
    expect(t.doneDate).toBeNull()
    l = setTopicStatus(l, axial, 'ma', NOW)
    t = l.topics.find((x) => x.id === axial)
    expect(t.doneDate).toBe('2026-12-15')
    expect(l.log[0].text).toBe('Axial skeleton: Reviewing → Mastered')
  })

  it('objectives can be added and ticked', () => {
    let { l, axial } = withTopics()
    l = addObjective(l, axial, 'Name the vertebral regions')
    l = addObjective(l, axial, '  ')
    const o = l.topics.find((x) => x.id === axial).objectives
    expect(o).toHaveLength(1)
    expect(openObjectives(l)[0].objective.text).toBe('Name the vertebral regions')
    l = toggleObjective(l, axial, o[0].id, NOW)
    expect(l.topics.find((x) => x.id === axial).objectives[0]).toMatchObject({ done: true, doneOn: '2026-12-15' })
    expect(openObjectives(l)).toHaveLength(0)
  })
})

describe('sessions and the timer', () => {
  it('logging a session sets start dates and writes the log', () => {
    let { l, sid, axial } = withTopics()
    l = logSession(l, { subjectId: sid, topicId: axial, date: '2026-12-14', minutes: 45, note: 'pp. 112–130' }, NOW)
    expect(anat(l).startDate).toBe('2026-12-14')
    expect(l.topics.find((t) => t.id === axial).startDate).toBe('2026-12-14')
    expect(l.log[0].text).toBe('ANAT-03.1 Axial skeleton — 45 min, pp. 112–130')
    expect(logSession(l, { subjectId: sid, minutes: 0 }, NOW)).toBe(l)
  })

  it('the timer counts time, ignores pauses, and saves a session', () => {
    let { l, sid, axial } = withTopics()
    const at = (min) => new Date(NOW.getTime() + min * 60000)
    l = startTimer(l, sid, axial, at(0))
    l = pauseTimer(l, at(20))
    expect(timerMs(l.timer, at(40))).toBe(20 * 60000)
    l = resumeTimer(l, at(40))
    expect(clock(timerMs(l.timer, at(65)))).toBe('45:00')
    l = stopTimer(l, at(65))
    expect(l.timer).toBeNull()
    expect(l.sessions.at(-1)).toMatchObject({ topicId: axial, minutes: 45, date: '2026-12-15' })
    expect(clock(3909000)).toBe('1:05:09')
  })
})

describe('figures', () => {
  function studied() {
    let { l, sid, axial } = withTopics()
    for (const [date, m] of [
      ['2026-12-15', 30],
      ['2026-12-14', 45],
      ['2026-12-13', 20],
      ['2026-12-07', 60],
      ['2026-11-01', 15],
    ])
      l = logSession(l, { subjectId: sid, topicId: axial, date, minutes: m }, NOW)
    return { l, sid, axial }
  }

  it('totals, streak and weekly minutes', () => {
    const { l } = studied()
    const t = timeTotals(l.sessions, NOW)
    expect(t.week).toBe(75) // Mon 14 + Tue 15
    expect(t.lastWeek).toBe(80) // 7 Dec + 13 Dec
    expect(t.year).toBe(170)
    expect(t.streak).toBe(3)
    expect(studyStreak(l.sessions, new Date(2026, 11, 16, 9))).toBe(3)
    const w = weeklyMinutes(l.sessions, NOW, 12)
    expect(w).toHaveLength(12)
    expect(w.at(-1)).toMatchObject({ start: '2026-12-14', week: 51, minutes: 75 })
    expect(weekNumber('2026-01-01')).toBe(1)
    expect(formatMinutes(260)).toBe('4 h 20')
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(120)).toBe('2 h')
  })

  it('subject summary, active workspaces and category table', () => {
    const { l, sid } = studied()
    const s = subjectSummary(l, sid, NOW)
    expect(s).toMatchObject({ topics: 6, learned: 2, minutes30: 155, minutesAll: 170, last: '2026-12-15', discipline: 'Gross anatomy' })
    expect(nextTopic(l, sid).name).toBe('Skeletal system')
    expect(activeWorkspaces(l, NOW).map((r) => r.subject.code)).toEqual(['ANAT'])
    const med = categoryStatus(l).find((r) => r.category.code === 'MED')
    expect(med.counts).toMatchObject({ ma: 1, le: 1, ns: 4, total: 6 })
  })

  it('neighbours, Home line and search', () => {
    const { l, axial } = studied()
    const n = neighbours(l, axial)
    expect([n.prev.name, n.next.name]).toEqual(['Skeletal system', 'Appendicular skeleton'])
    expect(learningLine(l, NOW)).toMatchObject({ what: 'Anatomy › Axial skeleton', week: '1 h 15', streak: 3, running: false })
    expect(learningLine(startingLearning(), NOW)).toBeNull()
    const hits = searchLearning(l, ['axial'])
    expect(hits.map((h) => h.kind)).toEqual(['topic'])
    expect(hits[0].title).toBe('ANAT-03.1 · Axial skeleton')
    expect(searchLearning(l, ['anat']).map((h) => h.kind)).toContain('subject')
  })
})
