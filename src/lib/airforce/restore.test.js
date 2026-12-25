// Putting the study plan back (Step 234). Run with: npm test

import { describe, expect, it } from 'vitest'
import { newAirforce } from '../airforce'
import { planChanges } from './restore'
import { finishItem, moveItem, schedule, setDay, skipItem, tickStep } from './schedule'

const TODAY = '2027-02-01'
const made = () => tickStep(finishItem({ ...newAirforce(), start: TODAY, breaks: [{ id: 'b', name: 'Test trip', start: '2027-02-18', end: '2027-02-21', minutes: 0, workout: false }] }, 'ch01', TODAY), 'ch04', 'read', TODAY)
const dates = (af) => schedule(af, TODAY).entries.map((e) => [e.id, e.date])

describe('restoring the study plan', () => {
  it('takes back moves, skips, marked days and limits, and nothing else', () => {
    const before = made()
    expect(planChanges(before, TODAY)).toEqual([])
    let af = moveItem(skipItem(before, 'ch06'), 'ch04', '2027-02-10', 'notes')
    af = setDay(setDay(af, '2027-02-03', { kind: 'overtime' }), '2027-02-04', { minutes: 20, workout: false })
    af = { ...af, minutes: { ...af.minutes, 1: 15 } }
    expect(dates(af)).not.toEqual(dates(before))
    const changes = planChanges(af, TODAY)
    expect(changes.map((c) => c.id)).toEqual(['minutes', 'move-ch04', 'skip-ch06', 'day-2027-02-03', 'day-2027-02-04'])
    // The workout taken off a day is not the study plan's: it stays off.
    const back = changes.reduce((x, c) => c.change(x), af)
    expect(back).toEqual({ ...before, days: { '2027-02-04': { workout: false } } })
    expect(planChanges(back, TODAY)).toEqual([])
  })
  it('leaves what is in the past or already done', () => {
    const af = setDay(finishItem(moveItem(made(), 'ch02', '2027-02-09'), 'ch02', TODAY), '2027-01-20', { kind: 'out' })
    expect(planChanges(af, TODAY)).toEqual([])
  })
})
