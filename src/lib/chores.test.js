// Automatic checks for the chores import (made-up chores). Run with: npm test

import { describe, expect, it } from 'vitest'
import { applyChoresImport, parseChoresFile, planChoresImport } from './chores'
import { createRoutine } from './routines'
import { createTask } from './tasks'
import { emptyData } from './storage'

const NOW = new Date(2026, 11, 5, 9)
const file = {
  app: 'premium-planner',
  kind: 'chores',
  routines: [{ name: 'Daily chores', timeOfDay: 'any', steps: ['Make bed', 'Wipe counters', 'make bed'] }],
  tasks: [
    { title: 'Laundry', category: 'household', dueDate: '2026-12-10', repeat: { unit: 'week', interval: 1, fromDone: true }, notes: 'Best day: Thursday' },
    { title: 'Water plants', category: 'no-such-category', dueDate: '2026-12-06', repeat: { unit: 'week', interval: 2, fromDone: true } },
  ],
}

describe('chores import', () => {
  it('reads the file, or explains what is wrong', () => {
    expect(parseChoresFile('nope').error).toMatch(/could not be read/)
    expect(parseChoresFile('{"app":"premium-planner","kind":"dates","dates":[]}').error).toMatch(/not a Premium Planner chores/)
    expect(parseChoresFile('{"app":"premium-planner","kind":"chores"}').error).toMatch(/no chores/)
    const parsed = parseChoresFile(JSON.stringify(file))
    expect(parsed.routines[0].steps).toEqual(['Make bed', 'Wipe counters', 'make bed'])
    expect(parsed.tasks[0].repeat).toEqual({ unit: 'week', interval: 1, fromDone: true })
  })

  it('adds a new routine (without repeated steps) and the repeating tasks', () => {
    const data = emptyData()
    const plan = planChoresImport(data, parseChoresFile(JSON.stringify(file)))
    expect(plan.routines[0].newSteps).toEqual(['Make bed', 'Wipe counters'])
    expect(plan.tasks.map((t) => t.title)).toEqual(['Laundry', 'Water plants'])
    const result = applyChoresImport(data, plan, NOW)
    expect(result.routines).toHaveLength(1)
    expect(result.routines[0].steps.map((s) => s.title)).toEqual(['Make bed', 'Wipe counters'])
    const laundry = result.tasks.find((t) => t.title === 'Laundry')
    expect(laundry).toMatchObject({ category: 'household', dueDate: '2026-12-10', notes: 'Best day: Thursday', repeat: { unit: 'week', interval: 1, fromDone: true } })
    // A category you don't have uses your default category.
    expect(result.tasks.find((t) => t.title === 'Water plants').category).toBe(data.settings.defaultCategory)
  })

  it('importing again adds nothing; an existing routine only gets the steps it lacks', () => {
    const data = { ...emptyData(), routines: [createRoutine({ name: 'daily CHORES', steps: [{ title: 'Make bed' }] }, NOW)], tasks: [createTask({ title: 'laundry' })] }
    const plan = planChoresImport(data, parseChoresFile(JSON.stringify(file)))
    expect(plan.routines[0].newSteps).toEqual(['Wipe counters'])
    expect(plan.skipped).toEqual(['Laundry'])
    const result = applyChoresImport(data, plan, NOW)
    expect(result.routines).toHaveLength(1)
    expect(result.routines[0].steps.map((s) => s.title)).toEqual(['Make bed', 'Wipe counters'])
    expect(result.routines[0].steps[0].id).toBe(data.routines[0].steps[0].id) // ticks stay linked
    const again = planChoresImport({ ...data, ...result }, parseChoresFile(JSON.stringify(file)))
    expect(again.routines).toEqual([])
    expect(again.tasks).toEqual([])
  })
})
