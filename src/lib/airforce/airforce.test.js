// The Air Force page's plan (Step 225). Run with: npm test

import { describe, expect, it } from 'vitest'
import { newAirforce, normalizeAirforce, withOldStudies } from '../airforce'
import { addDays, daysBetween, fromDateKey } from '../dates'
import { mergeData } from '../syncMerge'
import { normalizeData } from '../storage'
import { CHAPTERS } from './curriculum'
import { EXAMS, PLAN, carryOver, leftOf, planItem, studyMinutes, subjectProgress, videosFor, weakest } from './plan'
import { shortOf, titleOf } from './looks'
import { dayInfo, finishItem, finishPart, finishWorkout, moveDay, moveItem, moveWorkout, placeStudy, saveVideo, schedule, setDay, skipItem, skipWorkout, studyPace, tickStep, tooLate, undoItem, undoPart, undoWorkout, unskipItem, workoutAdvice } from './schedule'
import { limitsFor, parseRun, runTime, scoreCheck } from './standards'
import { LAST_WEEK, WEEKS, buildSession, onDay, progress, records } from './workouts'

const TODAY = '2027-02-01' // a Monday
const plan = (change = {}) => ({ ...newAirforce(), start: TODAY, base: { pushups: 20, situps: 20 }, ...change })
/** Chapters 1 to 3 (only reading) already behind you, so Chapter 4 is next. */
const begun = (change = {}) => plan({ items: { ch01: { done: '2027-01-20' }, ch02: { done: '2027-01-20' }, ch03: { done: '2027-01-20' } }, ...change })
const own = (af) => Object.fromEntries(Object.entries(af.items).filter(([id]) => !['ch01', 'ch02', 'ch03'].includes(id)))
const run = (af, today = TODAY) => schedule(af, today)
const find = (p, id) => p.entries.find((e) => e.id === id)
const work = (p) => p.entries.filter((e) => e.type === 'workout')
const day = (d) => fromDateKey(d).getDay()

/** What must hold for any plan: every step once, strictly in the book's order, and no day over its limit. */
function sound(af, p) {
  const ids = p.entries.map((e) => e.id)
  expect(new Set(ids).size).toBe(ids.length)
  const todo = p.entries.filter((e) => e.type === 'study' && !e.done).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const order = PLAN.flatMap((x) => x.steps.map((s) => `${x.id} ${s.key}`))
  const steps = todo.flatMap((e) => e.keys.map((k) => order.indexOf(`${e.item.id} ${k}`)))
  expect(steps).toEqual([...steps].sort((a, b) => a - b))
  // A step is only on two days when it carries on.
  expect(steps.length - new Set(steps).size).toBe(todo.filter((e) => e.more).length)
  for (const x of PLAN) {
    if (af.items[x.id]?.skip) continue
    const mine = p.entries.filter((e) => e.item?.id === x.id)
    expect(new Set(mine.flatMap((e) => e.keys)).size, x.id).toBe(x.steps.length)
    expect(mine.filter((e) => !e.part), x.id).toHaveLength(1)
    expect(mine.reduce((n, e) => n + e.minutes, 0), x.id).toBe(x.minutes)
  }
  for (const [date, list] of p.days) {
    if (date < p.today) continue
    const minutes = list.filter((e) => e.type === 'study' && !e.done).reduce((n, e) => n + e.minutes, 0)
    expect(minutes, date).toBeLessThanOrEqual(dayInfo(af, date).limit)
  }
  const days = work(p).map((e) => e.date)
  for (const d of days) {
    expect([1, 2, 3].every((n) => days.includes(addDays(d, -n)))).toBe(false)
    const [a, b] = [d, addDays(d, 1)].map((k) => p.days.get(k)?.find((e) => e.type === 'workout'))
    if (b && !a.done && !b.done) expect(a.session.kind !== 'light' && b.session.kind !== 'light', `${d} and the next day`).toBe(false)
  }
}
const study = (p, d) => (p.days.get(d) ?? []).filter((e) => e.type === 'study')

describe('the study plan', () => {
  it('is every chapter in order, then every practice test, and nothing else', () => {
    expect(PLAN.map((x) => x.id)).toEqual([...Array.from({ length: 17 }, (_, i) => `ch${String(i + 1).padStart(2, '0')}`), 'tips', 'afqt1', 'afqt2', 'exam1', 'exam2', 'exam3'])
    expect(CHAPTERS.reduce((n, c) => n + c.problems.reduce((a, q) => a + q.questions, 0), 0)).toBe(487)
    expect(EXAMS.map((e) => e.parts.reduce((n, q) => n + q[1], 0))).toEqual([105, 105, 225, 225, 225])
    for (const x of PLAN) {
      expect(new Set(x.steps.map((s) => s.key)).size).toBe(x.steps.length)
      expect(x.minutes).toBe(x.steps.reduce((n, s) => n + s.minutes, 0))
      if (x.kind === 'chapter') for (const s of x.steps) expect(s.minutes, `${x.id} ${s.key}`).toBeLessThanOrEqual(90)
    }
  })
  it('a chapter is: read it, your notes, the problems, Grammar Hero', () => {
    for (const x of PLAN.filter((y) => y.chapter && y.chapter < 18)) {
      expect([...new Set(x.steps.map((s) => s.word))]).toEqual(x.chapter < 4 ? ['read'] : ['read', 'notes', 'problems', 'videos'])
      const read = x.steps.filter((s) => s.word === 'read').map((s) => s.text.match(/\d+/g).map(Number))
      expect([read[0][0], read.at(-1)[1]]).toEqual(x.pages)
      for (let i = 1; i < read.length; i += 1) expect(read[i][0]).toBe(read[i - 1][1] + 1)
      // Every lesson and question set of the older plans has its step here.
      const c = CHAPTERS.find((y) => y.n === x.chapter)
      expect(x.steps.flatMap((s) => s.of)).toHaveLength([...c.sections, ...c.problems].filter((l) => l.id).length)
    }
    const algebra = planItem('ch07')
    expect(algebra).toMatchObject({ title: 'Chapter 7: Algebra', questions: 40, pages: [121, 133] })
    expect(algebra.steps.filter((s) => s.word === 'problems').map((s) => s.text.split('.')[0])).toEqual(['Questions 1–20, starting on page 134', 'Questions 21–40'])
    expect(videosFor(algebra)[0]).toEqual({ name: 'Solving equations', url: 'https://www.youtube.com/@GrammarHero/search?query=Solving%20equations' })
    expect(videosFor(planItem('exam1'))).toEqual([])
  })
  it('fits the week, and full tests wait for a day off', () => {
    const p = run(plan())
    sound(plan(), p)
    expect(p.unplaced).toBe(0)
    const weeks = daysBetween(TODAY, p.finish) / 7
    expect(weeks).toBeGreaterThan(3)
    expect(weeks).toBeLessThan(6)
    expect(study(p, TODAY).map(shortOf)).toEqual(['Ch 1: read', 'Ch 2: read'])
    expect(titleOf(study(run(begun()), TODAY)[0])).toBe('Chapter 4: Word Knowledge (read)')
    for (const x of EXAMS) {
      const e = find(p, x.id)
      expect(e).toMatchObject({ keys: ['take', 'check'], part: false })
      if (x.id.startsWith('exam')) expect([4, 5, 6]).toContain(day(e.date))
    }
  })
  it('keeps a finished chapter on its day, even done early, and undoing puts it back', () => {
    const before = run(plan())
    const af = finishItem(plan(), 'ch05', TODAY, { right: 40, total: 45, minutes: 40 })
    const p = run(af)
    expect(find(p, 'ch05')).toMatchObject({ date: TODAY, done: true })
    expect(p.finish <= before.finish).toBe(true)
    expect(undoItem(af, 'ch05').items).toEqual({})
    expect(run(undoItem(af, 'ch05')).entries).toEqual(before.entries)
  })
  it('a delay moves that part, and everything after it waits', () => {
    const af = moveItem(plan(), 'ch01', addDays(TODAY, 1))
    const p = run(af)
    sound(af, p)
    expect(p.days.get(TODAY)).toBeUndefined()
    expect(study(p, '2027-02-02')[0]).toMatchObject({ item: { id: 'ch01' }, moved: true })
    // Only from the step you moved: what comes before it stays.
    const late = moveItem(begun(), 'ch04', '2027-02-10', 'notes')
    const q = run(late)
    sound(late, q)
    expect(study(q, TODAY).map(shortOf)).toEqual(['Ch 4: read'])
    expect(study(q, '2027-02-02')).toEqual([])
    expect(study(q, '2027-02-10')[0]).toMatchObject({ item: { id: 'ch04' }, keys: ['notes', 'do1'], moved: true })
    // A whole day moves the same way, and a full test goes to the next day it fits.
    expect(moveDay(plan(), run(plan()), TODAY, 7).items).toEqual({ ch01: { on: '2027-02-08', from: 'read1', moves: 1 } })
    const done = Object.fromEntries(PLAN.filter((x) => !x.id.startsWith('exam')).map((x) => [x.id, { done: '2027-01-20' }]))
    expect(find(run(moveItem(plan({ items: done }), 'exam1', '2027-02-08')), 'exam1').date).toBe('2027-02-11')
  })
  it('what was missed yesterday comes first today, and is marked', () => {
    const af = plan({ start: '2027-01-31' })
    const p = run(af)
    sound(af, p)
    expect(study(p, TODAY)[0]).toMatchObject({ item: { id: 'ch01' }, late: true })
    expect(p.days.get('2027-01-31')).toBeUndefined()
    expect(p.entries.filter((e) => e.late).map((e) => e.item.id)).toEqual(['ch01', 'ch02'])
    expect(studyPace(af, TODAY).minutes).toBeLessThan(0)
  })
  it('skips and brings back', () => {
    const af = skipItem(plan(), 'ch01')
    const p = run(af)
    expect(find(p, 'ch01')).toBeUndefined()
    expect(study(p, TODAY)[0].item.id).toBe('ch02')
    expect(unskipItem(af, 'ch01').items).toEqual({})
  })
  it('a low score adds nothing to the plan, and a subject is only solid with good scores', () => {
    const low = finishItem(plan(), 'ch17', TODAY, { right: 4, total: 16 })
    expect(run(low).items).toHaveLength(PLAN.length)
    const level = (a) => subjectProgress(a).find((s) => s.id === 'ao').level
    expect(level(low)).toBe('learning')
    let af = finishItem(plan(), 'ch17', TODAY, { right: 14, total: 16 })
    af = finishItem(af, 'exam1', TODAY, { parts: { ao: { right: 21, total: 25 }, mc: { right: 5, total: 25 }, ei: { right: 8, total: 20 }, gs: { right: 20, total: 25 }, ar: { right: 15, total: 30 } } })
    expect(level(af)).toBe('solid')
    expect(weakest(af).map((s) => s.id)).toEqual(['mc', 'ei', 'ar'])
    expect(studyMinutes(af)).toBe(planItem('ch17').minutes + planItem('exam1').minutes)
  })
})

describe('the steps of a chapter', () => {
  it('ticks count as time spent, and the rest carries on', () => {
    let af = tickStep(begun(), 'ch04', 'read1', TODAY)
    const x = planItem('ch04')
    expect(leftOf(af, x)).toBe(x.minutes - 45)
    sound(af, run(af))
    // The next day: what was done stays on its day, and the rest is today.
    const p = run(af, '2027-02-02')
    sound(af, p)
    expect(p.days.get(TODAY)).toMatchObject([{ part: true, done: true, minutes: 45, keys: ['read1'] }])
    expect(study(p, '2027-02-02')[0]).toMatchObject({ done: false, keys: ['read2', 'notes'] })
    expect(studyMinutes(af) - studyMinutes(begun())).toBe(45)
    // Finished: both days show, and undoing keeps the ticks.
    af = finishItem(af, 'ch04', '2027-02-02')
    const q = run(af, '2027-02-02')
    sound(af, q)
    expect(q.entries.filter((e) => e.item?.id === 'ch04').map((e) => [e.date, e.done, e.part])).toEqual([[TODAY, true, true], ['2027-02-02', true, false]])
    expect(own(undoItem(af, 'ch04'))).toEqual({ ch04: { steps: { read1: TODAY } } })
    expect(own(undoPart(undoItem(af, 'ch04'), 'ch04', TODAY))).toEqual({})
  })
  it('a day’s part can be marked done in one go', () => {
    const [e] = study(run(begun()), TODAY)
    expect(e.part).toBe(true)
    const af = finishPart(begun(), e.item.id, e.keys, TODAY)
    expect(own(af)).toEqual({ ch04: { steps: { read1: TODAY, read2: TODAY } } })
    const p = run(af, '2027-02-02')
    sound(af, p)
    expect(study(p, '2027-02-02')[0].keys).toEqual(['notes', 'do1'])
  })
  it('Chapters 1 to 3 are only read, and count as done if the reading was ticked before that', () => {
    expect(['ch01', 'ch02', 'ch03'].map((id) => planItem(id).minutes)).toEqual([55, 25, 70])
    const af = plan({ items: { ch01: { steps: { read1: TODAY, notes: '2027-02-02' } }, ch02: { steps: { notes: TODAY } }, ch03: { steps: { read1: TODAY } } } })
    const next = carryOver(af)
    expect(next.items).toEqual({ ...af.items, ch01: { ...af.items.ch01, done: TODAY } })
    expect(carryOver(next)).toBe(next)
    sound(next, run(next))
  })
  it('short days still get everything done', () => {
    const af = plan({ minutes: { 0: 45, 1: 45, 2: 45, 3: 45, 4: 45, 5: 45, 6: 150 } })
    const p = run(af)
    sound(af, p)
    expect(p.unplaced).toBe(0)
    // Too long for any day with its answers: the test on the longest day, the answers after it.
    expect(p.entries.filter((e) => e.item?.id === 'exam1').map((e) => [day(e.date), e.keys[0]])).toEqual([[6, 'take'], [0, 'check']])
  })
  it('keeps work done in the older plans', () => {
    const old = plan({ items: {
      'c01-01_02': { done: '2027-01-02' }, // a whole chapter
      'c17-01': { done: '2027-01-03' }, 'c17-02': { done: '2027-01-03' }, 'c17-03': { done: '2027-01-04' }, 'c17-04': { done: '2027-01-05', right: 14, total: 16 },
      'c06-13': { done: '2027-01-25', right: 9, total: 10 }, 'c06-13.again1': { done: '2027-01-26', right: 8, total: 10 }, // part of one
      'c04-07_08': { steps: { do1: '2027-01-22' }, video: 'https://youtu.be/a' }, 'c07-01_02_03_04': { steps: { read: '2027-01-23' } }, 'c07-05_06': { done: '2027-01-24' }, 'c07-10': { done: '2027-01-24' },
      'c02-01': { skip: true }, 'c05-01_02': { on: '2027-02-10', moves: 2 }, 'exam1': { done: '2027-01-27', parts: { ar: { right: 20, total: 30 } } }, 'exam1-check': { done: '2027-01-28', minutes: 90 }, 'r04-1': { done: '2027-01-29' },
    } })
    const af = carryOver(old)
    expect(af.items).toEqual({
      ch01: { done: '2027-01-02' }, ch02: { skip: true }, ch04: { video: 'https://youtu.be/a' }, ch17: { done: '2027-01-05', right: 14, total: 16 },
      ch07: { steps: { read1: '2027-01-24' } }, exam1: { done: '2027-01-27', parts: { ar: { right: 20, total: 30 } } },
    })
    expect(af.scores.map((s) => [s.id, s.what, s.value])).toEqual([['was-c06-13.again1', 'mk', 80], ['was-c06-13', 'mk', 90]])
    expect(af.log).toEqual([{ id: 'was-c06-13.again1', subject: 'mk', minutes: 25, date: '2027-01-26' }, { id: 'was-exam1-check', subject: null, minutes: 90, date: '2027-01-28' }, { id: 'was-r04-1', subject: 'wk', minutes: 25, date: '2027-01-29' }])
    expect(carryOver(af)).toBe(af)
    expect(normalizeAirforce(af)).toEqual(af)
    // Done twice (on two devices) changes nothing more.
    expect(carryOver({ ...af, items: { ...af.items, 'r04-1': old.items['r04-1'] } })).toEqual(af)
  })
  it('saves steps and a video, and drops what isn’t one', () => {
    let af = saveVideo(tickStep(plan(), 'ch06', 'watch', TODAY), 'ch06', 'https://youtu.be/abc')
    af = finishItem(af, 'ch06', TODAY)
    expect(normalizeAirforce(af).items.ch06).toEqual({ done: TODAY, steps: { watch: TODAY }, video: 'https://youtu.be/abc' })
    expect(normalizeAirforce({ ...af, items: { ch06: { steps: { '<b>': TODAY, read1: 'soon' }, video: 'javascript:alert(1)', from: 'read1' } } }).items).toEqual({})
    expect(saveVideo(undoItem(tickStep(af, 'ch06', 'watch'), 'ch06'), 'ch06', null).items).toEqual({})
  })
  it('the faster pace replaces the old limits, never your own', () => {
    const was = { 0: 90, 1: 90, 2: 90, 3: 90, 4: 150, 5: 150, 6: 150 }
    const load = (version, minutes) => normalizeData({ version, tasks: [], projects: [], airforce: plan({ minutes }) }).airforce.minutes
    expect(load(46, was)).toEqual(newAirforce().minutes)
    expect(load(46, { ...was, 0: 60 })).toEqual({ ...was, 0: 60 })
    expect(load(47, was)).toEqual(was)
  })
})

describe('days that change', () => {
  it('overtime shrinks study to 30 minutes', () => {
    const af = setDay(plan(), TODAY, { kind: 'overtime' })
    const p = run(af)
    sound(af, p)
    // The reading is longer than that, so it's started, and carries on the next day.
    expect(p.days.get(TODAY)).toMatchObject([{ part: true, more: true, minutes: 30, done: false }])
    expect(shortOf(p.days.get(TODAY)[0])).toBe('Ch 1: start reading')
    expect(find(p, 'ch01')).toMatchObject({ date: '2027-02-02', minutes: 25 })
  })
  it('an unexpected day off gives more study time, but a workout only when you say so', () => {
    const off = setDay(plan(), TODAY, { kind: 'off' })
    const p = run(off)
    sound(off, p)
    expect(p.days.get(TODAY).some((e) => e.type === 'workout')).toBe(false)
    expect(dayInfo(off, TODAY).limit).toBe(240)
    expect(dayInfo(setDay(plan(), TODAY, { kind: 'early' }), TODAY).limit).toBe(180)
    expect(p.days.get(TODAY).reduce((n, e) => n + e.minutes, 0)).toBeGreaterThan(120)
    const advice = workoutAdvice(off, p, TODAY)
    expect(advice).toMatchObject({ ok: true, changed: [] })
    const q = run(setDay(off, TODAY, { workout: true }))
    sound(off, q)
    expect(work(q)[0].date).toBe(TODAY)
    // The day before a workout day: tomorrow's session becomes the lighter one.
    expect(workoutAdvice(plan(), p, '2027-02-03').changed[0]).toEqual({ date: '2027-02-04', what: 'becomes the lighter day' })
    // A fourth day in a row is refused.
    expect(workoutAdvice(plan(), p, '2027-02-07').ok).toBe(false)
  })
  it('a vacation empties its days and nothing is crammed in afterwards', () => {
    const before = run(plan())
    const af = plan({ breaks: [{ id: 'b', name: 'Trip', start: '2027-02-12', end: '2027-02-20', minutes: 0, workout: false }] })
    const p = run(af)
    sound(af, p)
    for (let d = '2027-02-12'; d <= '2027-02-20'; d = addDays(d, 1)) expect(p.days.get(d)).toBeUndefined()
    const moved = daysBetween(before.finish, p.finish)
    expect(moved).toBeGreaterThanOrEqual(5)
    expect(moved).toBeLessThanOrEqual(16)
    // One day of it can stay active.
    const some = setDay(af, '2027-02-15', { minutes: 60, workout: true })
    expect(run(some).days.get('2027-02-15').map((e) => e.type)).toContain('workout')
  })
  it('says when the plan ends too late, with ways to fix it', () => {
    const af = plan({ target: '2027-02-20' })
    const p = run(af)
    const late = tooLate(af, p)
    expect(late.days).toBeGreaterThan(0)
    expect(late.options.map((o) => o.id)).toEqual(['more15', 'more30', 'ao', 'date'])
    expect(late.options[1].finish <= late.options[0].finish).toBe(true)
    expect(late.options[1].finish < p.finish).toBe(true)
    const fixed = late.options[3].change(af)
    expect(tooLate(fixed, run(fixed))).toBeNull()
    expect(tooLate(plan(), p)).toBeNull()
  })
  it('copes with no study time at all', () => {
    const af = plan({ minutes: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 } })
    const p = run(af)
    expect(p.finish).toBeNull()
    expect(p.unplaced).toBe(PLAN.length)
  })
})

describe('the workouts', () => {
  it('follow the Air Force’s 14 weeks', () => {
    expect(WEEKS.slice(0, 14).map((w) => [w.strength, w.run.filter(([t]) => t !== 'walk').reduce((n, [, m]) => n + m, 0)])).toEqual([[2, 2], [2, 6], [2, 10], [4, 10], [4, 12], [4, 14], [6, 16], [6, 18], [4, 13], [4, 15], [2, 17], [2, 17], [2, 19], [2, 20]])
    expect(WEEKS.filter((w) => w.added).map((w) => w.n)).toEqual([15, 16, 17, 18, 19, 20])
    const s = buildSession({ kind: 'main', week: 1 }, { pushups: 10, situps: 10 })
    expect(s.steps.filter((x) => x.type === 'jog').map((x) => x.seconds)).toEqual([60, 60])
    expect(s.steps.filter((x) => x.type === 'pushups' || x.type === 'situps').reduce((n, x) => n + x.seconds, 0)).toBe(120)
    expect(s.parts.find((x) => x.name === 'Push-ups').amount).toBe('2 × 30 seconds, about 5 reps each')
    for (const w of WEEKS) for (const kind of ['main', 'light', 'speed', 'check']) {
      const x = buildSession({ kind, week: w.n }, {})
      expect(x.minutes).toBeGreaterThan(15)
      expect(x.minutes).toBeLessThan(65)
      expect(x.steps.every((st) => st.name && st.note && (st.seconds > 0 || st.open))).toBe(true)
    }
  })
  it('come on Thursday, Friday and Saturday, with Friday lighter and a check after four weeks', () => {
    const af = plan()
    const p = run(af)
    sound(af, p)
    const w = work(p)
    expect(new Set(w.map((e) => day(e.date)))).toEqual(new Set([4, 5, 6]))
    expect(w.slice(0, 3).map((e) => [e.session.week, e.session.kind])).toEqual([[1, 'main'], [1, 'light'], [1, 'main']])
    const check = w.find((e) => e.session.kind === 'check')
    expect(daysBetween(w[0].date, check.date)).toBe(28)
    const late = w.filter((e) => e.session.week === 15)
    expect(late.map((e) => e.session.kind)).toEqual(['main', 'light', 'speed'])
    expect(p.end).toBeTruthy()
    expect(daysBetween(w[0].date, p.end)).toBeLessThan(LAST_WEEK * 7)
  })
  const done = (af, date, felt = 'good') => {
    const e = run(af, date).days.get(date)?.find((x) => x.type === 'workout')
    return finishWorkout(af, date, { kind: e.session.kind, week: e.session.week, felt })
  }
  it('move up after three good sessions, not after hard ones', () => {
    let af = plan()
    for (const d of ['2027-02-04', '2027-02-05', '2027-02-06']) af = done(af, d)
    expect(work(run(af, '2027-02-07')).find((e) => !e.done).session.week).toBe(2)
    let hard = plan()
    hard = done(done(done(hard, '2027-02-04'), '2027-02-05'), '2027-02-06', 'hard')
    expect(work(run(hard, '2027-02-07')).find((e) => !e.done).session.week).toBe(1)
  })
  it('a missed workout doesn’t stack: the program carries on with the next one', () => {
    const af = skipWorkout(plan(), '2027-02-04')
    const p = run(af)
    sound(af, p)
    expect(work(p).slice(0, 3).map((e) => [e.date, e.session.kind, e.session.week])).toEqual([['2027-02-05', 'main', 1], ['2027-02-06', 'light', 1], ['2027-02-11', 'main', 1]])
    const moved = moveWorkout(plan(), '2027-02-04', '2027-02-02')
    const q = run(moved)
    sound(moved, q)
    expect(work(q).slice(0, 3).map((e) => [e.date, e.session.kind])).toEqual([['2027-02-02', 'main'], ['2027-02-05', 'main'], ['2027-02-06', 'light']])
  })
  it('extra days don’t rush the program', () => {
    let af = plan()
    for (const d of ['2027-02-04', '2027-02-05', '2027-02-06']) af = done(af, d)
    af = setDay(af, '2027-02-08', { kind: 'off', workout: true })
    expect(work(run(af, '2027-02-07')).filter((e) => !e.done).slice(0, 2).map((e) => [e.date, e.session.week])).toEqual([['2027-02-08', 1], ['2027-02-11', 2]])
  })
  it('steps back after a long break', () => {
    const s = { n: 5, count: 1, start: '2027-02-05', last: '2027-02-06', lastKind: 'light', check: false }
    expect(onDay(s, '2027-02-11')).toMatchObject({ n: 5, count: 1 })
    expect(onDay(s, '2027-02-18')).toMatchObject({ n: 5, count: 0 })
    expect(onDay(s, '2027-02-25')).toMatchObject({ n: 4, count: 0 })
    expect(onDay({ ...s, count: 3 }, '2027-02-18')).toMatchObject({ n: 6 })
  })
  it('a check sets records, new rep targets and its undo', () => {
    let af = finishWorkout(plan(), '2027-02-04', { kind: 'check', week: 1, felt: 'good' }, { pushups: 31, situps: 40, run: 1200 })
    expect(records(af)).toMatchObject({ pushups: { value: 31 }, run: { value: 1200, date: '2027-02-04' } })
    expect(work(run(af, '2027-02-05')).find((e) => !e.done && e.session.kind === 'main').session.parts[2].amount).toMatch(/about 16 reps/)
    af = undoWorkout(af, '2027-02-04')
    expect([af.workouts, af.checks]).toEqual([{}, {}])
    expect(progress(af).n).toBe(1)
  })
  it('a week you pick yourself counts from that day', () => {
    const p = run(plan({ week: { n: 3, from: TODAY } }))
    expect(work(p)[0].session.week).toBe(3)
  })
})

describe('the fitness test', () => {
  it('has the official minimums', () => {
    expect(limitsFor('m0')).toEqual({ pushups: { min: 30, max: 67 }, situps: { min: 33, max: 58 }, run: { min: 1185, max: 805 } })
    expect(limitsFor('f0')).toEqual({ pushups: { min: 15, max: 50 }, situps: { min: 29, max: 54 }, run: { min: 1523, max: 930 } })
  })
  it('needs every minimum and 75 points', () => {
    expect(scoreCheck({ pushups: 30, situps: 33, run: 1185, waist: 34, height: 70 }, 'm0')).toEqual({ pushups: 2.5, situps: 2.5, run: 35, waist: 20, total: 60, passed: false })
    expect(scoreCheck({ pushups: 45, situps: 45, run: 960, waist: 34, height: 70 }, 'm0')).toMatchObject({ pushups: 7.5, situps: 8.5, run: 42, total: 78, passed: true })
    expect(scoreCheck({ pushups: 29, situps: 58, run: 800, waist: 34, height: 70 }, 'm0').passed).toBe(false)
    expect(scoreCheck({ pushups: 40 }, 'm0')).toMatchObject({ situps: null, total: null, passed: null })
  })
  it('reads times', () => {
    expect([parseRun('19:45'), parseRun('20'), parseRun('19:75'), parseRun('x')]).toEqual([1185, 1200, null, null])
    expect(runTime(1185)).toBe('19:45')
  })
})

describe('saving', () => {
  const used = () => {
    let af = finishItem(plan({ afqt: 80, week: { n: 2, from: TODAY }, breaks: [{ id: 'b', name: 'Trip', start: '2027-02-12', end: '2027-02-20', minutes: 0, workout: false }], cards: { a: { box: 2, due: TODAY } }, myCards: [{ id: 'x', front: 'q', back: 'a' }], sheet: { fileId: 'abc', folderId: 'f', link: 'https://docs.google.com/spreadsheets/d/abc/edit', savedAt: '2027-02-01T00:00:00Z' } }), 'exam1', TODAY, { parts: { ar: { right: 10, total: 30 } } })
    af = moveItem(skipItem(af, 'ch03'), 'ch04', '2027-03-01', 'notes')
    af = setDay(setDay(af, TODAY, { kind: 'off', workout: true }), '2027-02-04', { workout: false })
    return finishWorkout(af, TODAY, { kind: 'check', week: 2, felt: 'easy', minutes: 30, miles: 2 }, { pushups: 20, situps: 22, run: 1300 })
  }
  it('keeps everything through a save, and drops what makes no sense', () => {
    const af = used()
    expect(normalizeAirforce(JSON.parse(JSON.stringify(af)))).toEqual(af)
    expect(normalizeAirforce(null)).toBeNull()
    const odd = normalizeAirforce({ start: 'x', minutes: { 0: -4 }, days: { nope: {}, [TODAY]: { kind: 'zz', minutes: 5 } }, items: { a: { done: 'x' }, b: { done: TODAY, right: 9, total: 5 } }, breaks: [{ id: 'q', start: '2027-02-05', end: '2027-02-01' }], sheet: { fileId: '../x' } })
    expect(odd).toMatchObject({ start: null, days: { [TODAY]: { minutes: 5 } }, items: { b: { done: TODAY } }, breaks: [], sheet: null })
  })
  it('takes over the study section a project had, once', () => {
    const study = { on: true, target: 70, subjects: { wk: 'solid' }, scores: [{ id: 's1', what: 'wk', value: 84, date: TODAY }], log: [{ id: 'l1', subject: 'mk', minutes: 45, date: TODAY }], files: [{ id: 'f1', fileId: 'd1', name: 'Chapter 4.pdf', size: 9, subject: 'wk', addedAt: null }], folderId: 'fold' }
    const old = { version: 45, tasks: [], projects: [{ id: 'p', name: 'Enlist', color: '#7db8ff', study }] }
    const data = normalizeData(old)
    expect(data.projects[0]).not.toHaveProperty('study')
    expect(data.airforce).toMatchObject({ start: null, afqt: 70, folderId: 'fold', scores: [{ id: 's1' }], log: [{ id: 'l1' }], files: [{ id: 'f1' }] })
    expect(normalizeData(data).airforce).toEqual(data.airforce)
    // A copy from before the change, next to a page already in use.
    expect(withOldStudies({ ...used(), scores: [{ id: 's1', what: 'wk', value: 84, date: TODAY }] }, [study])).toMatchObject({ afqt: 80, scores: [{ id: 's1' }], log: [{ id: 'l1' }] })
    expect(normalizeData({ version: 45, tasks: [], projects: [{ id: 'p', name: 'Plain' }] })).not.toHaveProperty('airforce')
  })
  it('merges two devices’ work', () => {
    const base = normalizeData({ version: 48, tasks: [], projects: [], airforce: plan() })
    const a = { ...base, airforce: finishItem(base.airforce, 'ch01', TODAY) }
    const b = { ...base, airforce: finishWorkout(setDay(finishItem(base.airforce, 'ch02', TODAY), TODAY, { kind: 'overtime' }), TODAY, { kind: 'main', week: 1, felt: 'good' }) }
    const { data } = mergeData(base, a, b)
    expect(Object.keys(data.airforce.items).sort()).toEqual(['ch01', 'ch02'])
    expect(data.airforce.days[TODAY]).toEqual({ kind: 'overtime' })
    expect(data.airforce.workouts[TODAY].week).toBe(1)
  })
  it('stays fast', () => {
    const af = plan({ start: '2026-11-01' })
    const t = performance.now()
    const p = run(af)
    placeStudy(af, p.items, TODAY)
    expect(performance.now() - t).toBeLessThan(400)
  })
})
