// The Air Force page's plan (Step 225). Run with: npm test

import { describe, expect, it } from 'vitest'
import { newAirforce, normalizeAirforce, withOldStudies } from '../airforce'
import { addDays, daysBetween, fromDateKey } from '../dates'
import { mergeData } from '../syncMerge'
import { normalizeData } from '../storage'
import { CHAPTERS } from './curriculum'
import { EXAMS, PLAN, studyItems, studyMinutes, subjectProgress, weakest } from './plan'
import { dayInfo, finishItem, finishWorkout, moveDay, moveItem, moveWorkout, placeStudy, schedule, setDay, skipItem, skipWorkout, studyPace, tooLate, undoItem, undoWorkout, unskipItem, workoutAdvice } from './schedule'
import { limitsFor, parseRun, runTime, scoreCheck } from './standards'
import { LAST_WEEK, WEEKS, buildSession, onDay, progress, records } from './workouts'

const TODAY = '2027-02-01' // a Monday
const plan = (change = {}) => ({ ...newAirforce(), start: TODAY, base: { pushups: 20, situps: 20 }, ...change })
const run = (af, today = TODAY) => schedule(af, today)
const find = (p, id) => p.entries.find((e) => e.id === id)
const work = (p) => p.entries.filter((e) => e.type === 'workout')
const day = (d) => fromDateKey(d).getDay()

/** What must hold for any plan: each thing once, in learning order, and no day over its limit. */
function sound(af, p) {
  const ids = p.entries.map((e) => e.id)
  expect(new Set(ids).size).toBe(ids.length)
  const at = new Map(p.entries.map((e) => [e.id, e]))
  for (const x of p.items) {
    const e = at.get(x.id)
    expect(Boolean(e) || Boolean(af.items[x.id]?.skip), x.id).toBe(true)
    if (!e || e.done) continue
    for (const a of x.after) if (at.has(a) && !at.get(a).done) expect(at.get(a).date <= e.date, `${a} before ${x.id}`).toBe(true)
    if (x.wait && at.has(x.wait.id)) expect(daysBetween(at.get(x.wait.id).date, e.date)).toBeGreaterThanOrEqual(x.wait.days)
  }
  for (const [date, list] of p.days) {
    if (date < p.today) continue
    const info = dayInfo(af, date)
    const minutes = list.filter((e) => e.type === 'study' && !e.done).reduce((n, e) => n + e.item.minutes, 0)
    expect(minutes, date).toBeLessThanOrEqual(info.limit)
  }
  const days = work(p).filter((e) => !e.done || true).map((e) => e.date)
  for (const d of days) {
    expect([1, 2, 3].every((n) => days.includes(addDays(d, -n)))).toBe(false)
    const [a, b] = [d, addDays(d, 1)].map((k) => p.days.get(k)?.find((e) => e.type === 'workout'))
    if (b && !a.done && !b.done) expect(a.session.kind !== 'light' && b.session.kind !== 'light', `${d} and the next day`).toBe(false)
  }
}

describe('the study plan', () => {
  it('covers every chapter and exam of the book, once each', () => {
    expect(CHAPTERS.map((c) => c.n)).toEqual(Array.from({ length: 17 }, (_, i) => i + 1))
    for (const c of CHAPTERS) for (const s of c.sessions) expect(PLAN.filter((x) => x.id === s.id)).toHaveLength(1)
    expect(CHAPTERS.flatMap((c) => c.sessions).reduce((n, s) => n + (s.questions ?? 0), 0)).toBe(487)
    for (const e of EXAMS) expect(PLAN.some((x) => x.id === e.id)).toBe(true)
    expect(EXAMS.map((e) => e.parts.reduce((n, p) => n + p[1], 0))).toEqual([225, 105, 225, 105, 225])
    expect(new Set(PLAN.map((x) => x.id)).size).toBe(PLAN.length)
    for (const x of PLAN) {
      expect(x.do && x.title && x.short && x.minutes > 0 && x.phase, x.id).toBeTruthy()
      for (const a of x.after) expect(PLAN.findIndex((y) => y.id === a), `${a} for ${x.id}`).toBeGreaterThan(-1)
    }
  })
  it('fits the week: nothing late, doubled, out of order or too long', () => {
    const af = plan()
    const p = run(af)
    sound(af, p)
    const weeks = daysBetween(TODAY, p.finish) / 7
    expect(weeks).toBeGreaterThan(11)
    expect(weeks).toBeLessThan(18)
    expect(find(p, 'c01-01').date).toBe(TODAY)
    expect(day(find(p, 'exam1').date)).toBe(4) // the first day off
    expect(['exam1', 'afqt1', 'exam2', 'afqt2', 'exam3'].map((id) => find(p, id).date)).toEqual(['exam1', 'afqt1', 'exam2', 'afqt2', 'exam3'].map((id) => find(p, id).date).sort())
    expect(p.unplaced).toBe(0)
  })
  it('keeps a finished assignment on its day, even done early, and undoing puts it back', () => {
    const before = run(plan())
    const later = before.entries.filter((e) => e.type === 'study' && e.date > TODAY)[5]
    const af = finishItem(plan(), later.id, TODAY, { right: 8, total: 10, minutes: 40 })
    const p = run(af)
    sound(af, p)
    expect(find(p, later.id)).toMatchObject({ date: TODAY, done: true })
    expect(undoItem(af, later.id).items).toEqual({})
    expect(run(undoItem(af, later.id)).entries).toEqual(before.entries)
  })
  it('a delayed assignment moves, what depends on it follows, and other work fills the gap', () => {
    const af = moveItem(plan(), 'c01-02', addDays(TODAY, 1))
    const p = run(af)
    sound(af, p)
    expect(find(p, 'c01-02')).toMatchObject({ date: '2027-02-02', moved: true })
    const far = moveItem(plan(), 'c04-02', '2027-04-01')
    const q = run(far)
    sound(far, q)
    expect(find(q, 'c04-02').date >= '2027-04-01').toBe(true)
    expect(find(q, 'c04-03').date >= find(q, 'c04-02').date).toBe(true)
    expect(find(q, 'c06-05').date < '2027-04-01').toBe(true)
  })
  it('moves several at once, and to the next day with room when the day is full', () => {
    const p = run(plan())
    const n = p.days.get(TODAY).filter((e) => e.type === 'study').length
    expect(n).toBeGreaterThan(1)
    const af = moveDay(plan(), p, TODAY, 1)
    const q = run(af)
    sound(af, q)
    expect(Object.keys(af.items)).toHaveLength(n)
    // An exam only fits a day off.
    const e = run(moveItem(plan(), 'exam1', '2027-02-08'))
    expect(find(e, 'exam1').date).toBe('2027-02-11')
  })
  it('what was missed yesterday comes first today, and is marked', () => {
    const af = plan({ start: '2027-01-31' })
    const p = run(af)
    sound(af, p)
    expect(find(p, 'c01-01')).toMatchObject({ date: TODAY, late: true })
    expect(p.days.get('2027-01-31')).toBeUndefined()
    expect(studyPace(af, p.items, TODAY).minutes).toBeLessThan(0)
  })
  it('skips and brings back', () => {
    const af = skipItem(plan(), 'c01-01')
    const p = run(af)
    expect(find(p, 'c01-01')).toBeUndefined()
    expect(find(p, 'c01-02').date).toBe(TODAY)
    expect(unskipItem(af, 'c01-01').items).toEqual({})
  })
  it('a low score brings the set back two days later, and the new score settles it', () => {
    let af = finishItem(plan(), 'c04-07', TODAY, { right: 15, total: 30 })
    const extra = studyItems(af).find((x) => x.id === 'c04-07.again1')
    expect(extra).toMatchObject({ after: ['c04-07'], questions: 10, subject: 'wk' })
    const p = run(af)
    sound(af, p)
    expect(find(p, 'c04-07.again1').date >= '2027-02-03').toBe(true)
    expect(find(p, 'c04-07.again1').item.title).toBe('Go back over: questions, easy and medium (Chapter 4)')
    af = finishItem(af, 'c04-07.again1', '2027-02-04', { right: 9, total: 10 })
    expect(studyItems(af).some((x) => x.id === 'c04-07.again2')).toBe(false)
    // Correcting the first score later doesn't lose the work done.
    expect(studyItems(finishItem(af, 'c04-07', TODAY, { right: 30, total: 30 })).some((x) => x.id === 'c04-07.again1')).toBe(true)
  })
  it('a subject is only solid with good scores, not from reading', () => {
    let af = plan()
    for (const x of PLAN.filter((y) => y.chapter === 17 && !y.questions)) af = finishItem(af, x.id, TODAY)
    const level = (a) => subjectProgress(a).find((s) => s.id === 'ao')
    expect(level(af).level).toBe('learning')
    af = finishItem(af, 'c17-04', TODAY, { right: 14, total: 16 })
    af = finishItem(af, 'exam1', TODAY, { parts: { ao: { right: 21, total: 25 }, mc: { right: 5, total: 25 }, ei: { right: 8, total: 20 }, gs: { right: 20, total: 25 }, ar: { right: 15, total: 30 } } })
    expect(level(af)).toMatchObject({ level: 'solid' })
    expect(weakest(af).map((s) => s.id)).toEqual(['mc', 'ei', 'ar'])
    expect(studyMinutes(af)).toBeGreaterThan(149)
  })
})

describe('days that change', () => {
  it('overtime shrinks study to 30 minutes', () => {
    const af = setDay(plan(), TODAY, { kind: 'overtime' })
    const p = run(af)
    sound(af, p)
    expect(p.days.get(TODAY).reduce((n, e) => n + e.item.minutes, 0)).toBe(30)
  })
  it('an unexpected day off gives more study time, but a workout only when you say so', () => {
    const off = setDay(plan(), TODAY, { kind: 'off' })
    const p = run(off)
    sound(off, p)
    expect(p.days.get(TODAY).some((e) => e.type === 'workout')).toBe(false)
    expect(p.days.get(TODAY).reduce((n, e) => n + e.item.minutes, 0)).toBeGreaterThan(90)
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
    expect(p.entries.filter((e) => e.type === 'study')).toHaveLength(before.entries.filter((e) => e.type === 'study').length)
    const moved = daysBetween(before.finish, p.finish)
    expect(moved).toBeGreaterThanOrEqual(5)
    expect(moved).toBeLessThanOrEqual(16)
    // One day of it can stay active.
    const some = setDay(af, '2027-02-15', { minutes: 60, workout: true })
    expect(run(some).days.get('2027-02-15').map((e) => e.type)).toContain('workout')
  })
  it('says when the plan ends too late, with ways to fix it', () => {
    const af = plan({ target: '2027-04-15' })
    const p = run(af)
    const late = tooLate(af, p)
    expect(late.days).toBeGreaterThan(0)
    expect(late.options.map((o) => o.id)).toEqual(['more15', 'more30', 'ao', 'date'])
    expect(late.options[1].finish < late.options[0].finish).toBe(true)
    expect(late.options[0].finish < p.finish).toBe(true)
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
    af = moveItem(skipItem(af, 'c03-01'), 'c04-01', '2027-03-01')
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
    const base = normalizeData({ version: 46, tasks: [], projects: [], airforce: plan() })
    const a = { ...base, airforce: finishItem(base.airforce, 'c01-01', TODAY) }
    const b = { ...base, airforce: finishWorkout(setDay(finishItem(base.airforce, 'c01-02', TODAY), TODAY, { kind: 'overtime' }), TODAY, { kind: 'main', week: 1, felt: 'good' }) }
    const { data } = mergeData(base, a, b)
    expect(Object.keys(data.airforce.items).sort()).toEqual(['c01-01', 'c01-02'])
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
