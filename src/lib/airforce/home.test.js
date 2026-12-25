// The Air Force plan's part of Home (Step 230). Run with: npm test

import { describe, expect, it } from 'vitest'
import { newAirforce } from '../airforce'
import { homeName, homeToday } from './home'
import { PLAN } from './plan'
import { finishItem, finishPart, finishWorkout, schedule, setDay } from './schedule'

const TODAY = '2027-02-04' // a Thursday: study and a workout
const plan = (change = {}) => ({ ...newAirforce(), start: TODAY, base: { pushups: 20, situps: 20 }, ...change })
const look = (af, today = TODAY) => {
  const { left, line } = homeToday(af, schedule(af, today), today)
  return [left.map(homeName), line]
}

describe('today on Home', () => {
  it('lists what’s left, and what comes next once it’s done', () => {
    let af = plan()
    const [names, line] = look(af)
    expect(names).toEqual(['Ch 1: read', 'Ch 2: read', 'Ch 3: read', 'Ch 4: read', 'Workout: run + strength'])
    expect(line).toBe(null)
    for (const id of ['ch01', 'ch02', 'ch03']) af = finishItem(af, id, TODAY)
    af = finishWorkout(finishPart(af, 'ch04', ['read1'], TODAY), TODAY, { kind: 'main', week: 1, felt: 'good' })
    expect(look(af)).toEqual([[], 'Done for today. Next: Ch 4: read, notes, problems, videos, tomorrow'])
  })
  it('says why there’s nothing: not started, a break, a rest day, or all finished', () => {
    expect(look(plan({ start: '2027-02-08' }))[1]).toBe('Your plan starts Mon, Feb 8')
    expect(look(plan({ start: '2027-02-05' }))[1]).toBe('Your plan starts tomorrow')
    const trip = { id: 'b', name: 'Cruise', start: '2027-02-03', end: '2027-02-06', minutes: 0, workout: false }
    expect(look(plan({ breaks: [trip] }))[1]).toBe('Cruise: enjoy the break. Study starts again Sun, Feb 7')
    expect(look(setDay(plan(), TODAY, { kind: 'out', minutes: null, workout: null }))).toEqual([[], 'Rest day. Next: Ch 1: read, tomorrow'])
    const all = plan({ items: Object.fromEntries(PLAN.map((x) => [x.id, { done: '2027-02-01' }])), workoutDays: '' })
    expect(look(all)[1]).toBe('Everything in the plan is done')
  })
})
