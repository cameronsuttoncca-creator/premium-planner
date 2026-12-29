import { describe, expect, it } from 'vitest'
import { cleanJobs, normalizeAirforce } from '../airforce'
import { emptyData, normalizeData } from '../storage'
import { mergeData } from '../syncMerge'
import { blockedBy, changeJobs, counts, FACTORS, fullJobs, goalFor, goalText, howFirm, isOpen, jobOf, JOBS, LINES, markJob, matchOf, needsText, nextStep, notInPart, OPEN_JOBS, parseJobMarks, rankJobs, RULES, standing, standingText, START, weightText } from './jobs'

const all = { M: 99, A: 99, G: 99, E: 99 }
const is = (code, scores) => standing(jobOf(code), scores).is

describe('the list of jobs', () => {
  it('has 119 jobs, each with a way in and everything the page compares', () => {
    expect(JOBS).toHaveLength(119)
    expect(new Set(JOBS.map((j) => j.code)).size).toBe(119)
    expect(OPEN_JOBS).toHaveLength(110)
    for (const j of JOBS) {
      expect(j.routes.length, j.code).toBeGreaterThan(0)
      for (const r of j.routes) {
        expect(Object.keys(r).every((k) => [...LINES, 'cyber', 'also'].includes(k)), j.code).toBe(true)
        for (const k of LINES) if (r[k] != null) expect(r[k] >= 20 && r[k] <= 90, `${j.code} ${k}`).toBe(true)
      }
      for (const k of ['physical', 'away', 'useful']) expect(j[k] >= 1 && j[k] <= 5, `${j.code} ${k}`).toBe(true)
      expect(j.pay[0] < j.pay[1] && j.bonus.length === 3, j.code).toBe(true)
      expect((j.rules ?? []).every((r) => RULES[r]), j.code).toBe(true)
    }
  })
  it('says what each needs in words', () => {
    expect(needsText(jobOf('3E1X1'))).toBe('Mechanical 55; or Electronics 45')
    expect(needsText(jobOf('1D7X3'))).toBe('Mechanical 45 and Electronics 60; or Mechanical 45 and Electronics 55, plus Cyber Test 60')
  })
})

describe('what scores open', () => {
  it('needs every line of one way in, and one way is enough', () => {
    expect(is('2M0X1', { ...all, M: 55, E: 50 })).toBe('yes')
    expect(is('2M0X1', { ...all, M: 54, E: 50 })).toBe('near')
    expect(is('3E1X1', { M: 55, A: 0, G: 0, E: 0 })).toBe('yes')
    expect(is('3E1X1', { M: 0, A: 0, G: 0, E: 45 })).toBe('yes')
  })
  it('counts one score as near up to 15 points, and never two', () => {
    const near = standing(jobOf('1A8X2'), { ...all, G: 57 })
    expect(near).toMatchObject({ is: 'near', line: 'G', more: 15 })
    expect(standingText(jobOf('1A8X2'), near)).toBe('15 more on General')
    expect(is('1A8X2', { ...all, G: 56 })).toBe('no')
    expect(is('2M0X1', { ...all, M: 54, E: 49 })).toBe('no')
  })
  it('doesn’t guess from a blank score, but a score that is too low already says no', () => {
    expect(is('2M0X1', {})).toBe('unknown')
    expect(is('2M0X1', { M: 80 })).toBe('unknown')
    expect(is('2M0X1', { M: 30 })).toBe('no')
  })
  it('says when another test is needed', () => {
    expect(is('4N0X1', all)).toBe('test')
    expect(standing(jobOf('1D7X5'), { ...all, E: 57 })).toMatchObject({ is: 'test', extra: 'Cyber Test 60' })
    expect(is('1D7X5', { ...all, E: 57, cyber: 60 })).toBe('yes')
    expect(is('1D7X5', { ...all, E: 50, cyber: 60 })).toBe('near')
  })
  it('never closes a job when a score goes up', () => {
    for (const j of JOBS) for (const k of LINES) {
      let was = 0
      for (let v = 0; v <= 99; v += 3) {
        const rank = standing(j, { M: 55, A: 55, G: 55, E: 55, [k]: v }).rank
        expect(rank, `${j.code} ${k} ${v}`).toBeGreaterThanOrEqual(was)
        was = rank
      }
    }
  })
  it('finds the lowest scores that meet a set of jobs', () => {
    const goal = goalFor(['2M0X1', '3E1X1', '6F0X1'].map(jobOf))
    expect(goal).toEqual({ M: 55, A: 0, G: 57, E: 50 })
    expect(goalText(goal)).toBe('Mechanical 55, General 57 and Electronics 50')
    expect(goalFor(['3E1X1', '2T1X1'].map(jobOf))).toEqual({ M: 55, A: 0, G: 0, E: 0 }) // cheaper than Mechanical 40 and Electronics 45
    expect(goalFor([jobOf('1B4X1')])).toBeNull()
    expect(goalFor([])).toBeNull()
  })
  it('names the next step up on a line', () => {
    const scores = { M: 0, A: 0, G: 54, E: 0 }
    const step = nextStep('G', scores)
    expect(step.jobs.length).toBeGreaterThan(0)
    for (const j of step.jobs) {
      expect(is(j.code, scores)).not.toBe('yes')
      expect(is(j.code, { ...scores, G: 54 + step.more })).toBe('yes')
    }
    expect(nextStep('G', { ...scores, G: 99 })).toBeNull()
    expect(nextStep('G', {})).toBeNull()
  })
  it('points out rules that are a problem', () => {
    expect(blockedBy(jobOf('3E0X1'), { no: ['heights'], lift: 70 })).toEqual(['no fear of heights', 'lifting 90 pounds'])
    expect(blockedBy(jobOf('1A8X2'), { no: ['heights', 'color'], lift: 40 })).toEqual([])
  })
})

describe('the order', () => {
  const mine = (over = {}) => ({ weights: { useful: 0, pay: 0, bonus: 0, away: 0, physical: 0, weeks: 0, ...over }, part: '', marks: {} })
  it('follows what is counted, both ways', () => {
    expect(rankJobs(OPEN_JOBS, mine({ away: -4 }))[0].job.away).toBe(1)
    expect(rankJobs(OPEN_JOBS, mine({ away: 4 }))[0].job.away).toBe(5)
    expect(rankJobs(OPEN_JOBS, mine({ pay: 2 }))[0].job.pay[1]).toBeGreaterThanOrEqual(170)
    expect(counts(mine().weights)).toBe(false)
    expect(matchOf(jobOf('1A8X2'), mine().weights, '')).toBe(0)
  })
  it('gives a tie to a marked job, and keeps matches between 0 and 100', () => {
    const tied = rankJobs(OPEN_JOBS, { ...mine(), marks: { '1A8X2': 2 } })
    expect(tied[0].job.code).toBe('1A8X2')
    for (const { match } of rankJobs(OPEN_JOBS, mine({ useful: 4, bonus: 1, weeks: -3 }))) expect(match >= 0 && match <= 100).toBe(true)
  })
  it('counts a bonus for the part of the Air Force you picked, and leaves out jobs it doesn’t have', () => {
    const band = JOBS.filter((j) => notInPart(j, 'guard'))
    expect(band.length).toBeGreaterThan(0)
    expect(JOBS.some((j) => notInPart(j, ''))).toBe(false)
    const job = JOBS.find((j) => j.bonus[1] === 'Yes' && j.bonus[0] === 'No')
    expect(matchOf(job, mine({ bonus: 1 }).weights, 'guard')).toBe(100)
    expect(matchOf(job, mine({ bonus: 1 }).weights, 'active')).toBe(0)
  })
  it('tests how firm it is, the same way every time', () => {
    const set = { ...mine(START) }
    const a = howFirm(OPEN_JOBS, set)
    expect(howFirm(OPEN_JOBS, set)).toEqual(a)
    expect(Object.values(a.top).every((n) => n >= 0 && n <= 100)).toBe(true)
    expect(howFirm([], set)).toEqual({ first: {}, top: {} })
  })
  it('puts the sliders in words', () => {
    const f = (id) => FACTORS.find((x) => x.id === id)
    expect([weightText(f('pay'), 0), weightText(f('pay'), 4), weightText(f('away'), -2), weightText(f('away'), 1)]).toEqual(['Not counted', 'Most', 'Home more: some', 'Away more: a little'])
  })
})

describe('what is saved', () => {
  it('keeps only what makes sense, and nothing until it is used', () => {
    expect(normalizeAirforce({ start: '2027-01-04' }).jobs).toBeUndefined()
    expect(cleanJobs({ scores: { M: 60, A: 'x', G: 140, cyber: 61.4 }, real: 1, marks: { '1A8X2': 2, nonsense: 2, '3E1X1': 7 }, weights: { pay: 3, away: -9, weeks: -2 }, part: 'navy', no: ['heights', 'x'], lift: 500 })).toEqual({
      scores: { M: 60, cyber: 61 }, real: false, marks: { '1A8X2': 2 }, weights: { pay: 3, weeks: -2 }, part: '', no: ['heights'], lift: null,
    })
    expect(fullJobs(null).weights).toEqual(START)
    expect(fullJobs({ weights: { pay: 0 } }).weights).toEqual({ ...START, pay: 0 })
  })
  it('changes one thing and leaves the rest', () => {
    const one = markJob({ start: null }, '3E1X1', 2)
    expect(one.jobs.marks).toEqual({ '3E1X1': 2 })
    expect(one.jobs.weights).toEqual({}) // the sliders are still the starting guess
    const two = changeJobs(one, () => ({ scores: { M: 60 } }))
    expect(two.jobs).toMatchObject({ marks: { '3E1X1': 2 }, scores: { M: 60 } })
    expect(markJob(two, '3E1X1', 0).jobs.marks).toEqual({})
  })
  it('is saved and synced with the rest: marks made on two devices both stay', () => {
    const base = normalizeData({ ...emptyData(), airforce: { jobs: { marks: { '3E1X1': 1 }, scores: { M: 50 } } } })
    const at = (jobs) => normalizeData({ ...base, airforce: { ...base.airforce, jobs: { ...base.airforce.jobs, ...jobs } } })
    const merged = mergeData(base, at({ marks: { '3E1X1': 1, '1A8X2': 2 } }), at({ marks: { '3E1X1': 2 }, scores: { M: 50, E: 70 } }))
    const { jobs } = (merged.data ?? merged).airforce
    expect(jobs.marks).toEqual({ '3E1X1': 2, '1A8X2': 2 })
    expect(jobs.scores).toEqual({ M: 50, E: 70 })
  })
  it('reads marks from a file', () => {
    const file = (over) => JSON.stringify({ app: 'premium-planner', kind: 'air-force-jobs', marks: { '1A8X2': 2, '9Z9X9': 1 }, ...over })
    expect(parseJobMarks(file())).toEqual({ marks: { '1A8X2': 2 } })
    expect(parseJobMarks(file({ kind: 'bills' })).error).toMatch(/not a file of marked/)
    expect(parseJobMarks(file({ marks: {} })).error).toMatch(/no jobs/)
    expect(parseJobMarks('nope').error).toMatch(/could not be read/)
  })
  it('keeps jobs closed to new recruits off the list', () => {
    expect(isOpen(jobOf('1S0X1'))).toBe(false)
    expect(standingText(jobOf('1S0X1'), { is: 'yes' })).toMatch(/^Only after serving/)
  })
})
