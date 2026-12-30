// Automatic checks for the health log by voice (Step 280): any day, effort, notes, and several things in one go.

import { describe, expect, it } from 'vitest'
import { newAirforce } from '../airforce'
import { MAX_NOTES } from '../health'
import { readBody } from './body'
import { changesBetween, makeChanges } from './changes'
import { NOW, TODAY, conversation, pretend } from './pretend'
import { makeDesk } from './tools'
import { pastDay } from './when'

const read = (said) => {
  const got = readBody(said, NOW)
  return got && [got.day, { ...got.fields, ...(got.minutes ? { minutes: got.minutes } : {}) }, got.note]
}
const log = (data, day) => data.health.entries.find((e) => e.date === day)
const noPlan = (more) => pretend({ airforce: newAirforce(), ...more })

describe('what was said (NOW is Wednesday 2027-03-03)', () => {
  it.each([
    ['I ran 3 miles yesterday, effort 8, my knee was sore', '2027-03-02', { runMiles: 3, effort: 8 }, 'My knee was sore'],
    ['Yesterday I ran 3 miles and did 40 push-ups', '2027-03-02', { runMiles: 3, pushups: 40 }, ''],
    ['Yesterday, I ran 3 miles', '2027-03-02', { runMiles: 3 }, ''],
    ['I weighed 180.5 on Monday', '2027-03-01', { weight: 180.5 }, ''],
    ['I did 50 sit-ups on Thursday', '2027-02-25', { situps: 50 }, ''],
    ['I ran 2 miles last Wednesday', '2027-02-24', { runMiles: 2 }, ''],
    ['I ran 2 miles on March 1', '2027-03-01', { runMiles: 2 }, ''],
    ['I ran 2 miles on December 30', '2026-12-30', { runMiles: 2 }, ''],
    ['I ran 2 miles on the 28th', '2027-02-28', { runMiles: 2 }, ''],
    ['I ran two miles 3 days ago', '2027-02-28', { runMiles: 2 }, ''],
    ['I ran 2 miles in 19 minutes and 40 seconds at effort 7', TODAY, { runMiles: 2, runSeconds: 1180, effort: 7 }, ''],
    ['I ran 3 miles last night', '2027-03-02', { runMiles: 3 }, ''],
    ['My effort was an 8 out of 10', TODAY, { effort: 8 }, ''],
    ['effort eight', TODAY, { effort: 8 }, ''],
    ['I did 40 push-ups and 50 sit-ups this morning', TODAY, { pushups: 40, situps: 50 }, ''],
    ['I did 40 push-ups without stopping', TODAY, { pushups: 40 }, ''],
    ['I held a plank for 1 minute and 30 seconds yesterday', '2027-03-02', { plankSeconds: 90 }, ''],
    ['I finished my workout yesterday', '2027-03-02', { workoutDone: true }, ''],
    ['I finished yesterday’s workout, effort 6'.replace('’', "'"), '2027-03-02', { workoutDone: true, effort: 6 }, ''],
    // A night belongs to the day they woke up.
    ['I slept from 11 to 6:30 last night', TODAY, { bedtime: '23:00', wake: '06:30' }, ''],
    ['I slept from 10 to 6 on Monday night', '2027-03-02', { bedtime: '22:00', wake: '06:00' }, ''],
    ['The night before last I slept from 11 to 6', '2027-03-02', { bedtime: '23:00', wake: '06:00' }, ''],
    ['I went to bed at 11 and woke up at 7, energy 6', TODAY, { bedtime: '23:00', wake: '07:00', energy: 6 }, ''],
    ['I slept 7 hours and woke up at 6:30', TODAY, { bedtime: '23:30', wake: '06:30' }, ''],
    ['I slept 7 hours yesterday', '2027-03-02', { minutes: 420 }, ''],
    // Notes.
    ['I ran 3 miles, my knee was sore and swollen, effort 5', TODAY, { runMiles: 3, effort: 5 }, 'My knee was sore and swollen'],
    ['I ran 3 miles, note: new shoes', TODAY, { runMiles: 3 }, 'New shoes'],
    ['Add to my health log: slept badly', TODAY, {}, 'Slept badly'],
    ['Add a note to my health log for yesterday: sore knee', '2027-03-02', {}, 'Sore knee'],
    ["Add to yesterday's health log that my knee hurt", '2027-03-02', {}, 'My knee hurt'],
    ['Add sore knee to my health log', TODAY, {}, 'Sore knee'],
    ['Put sore knee in my health log for yesterday', '2027-03-02', {}, 'Sore knee'],
    ['Log in my health log: effort 8', TODAY, { effort: 8 }, ''],
    ['Health note: took a rest day', TODAY, {}, 'Took a rest day'],
  ])('%s', (said, day, fields, note) => expect(read(said)).toEqual([day, fields, note]))

  it.each([
    'I ran 3 miles yesterday, remind me to buy ice', 'I ran 3 miles today and 2 miles yesterday', 'I ran 3 miles yesterday and did 40 push-ups on Monday', 'run 3 miles tomorrow', 'effort 12', 'I weigh 20', 'my knee was sore', 'I woke up at 7',
    'I did my workout', 'I drank 3 glasses of water', 'add gym at 6', 'I walked 8000 steps', 'I sat with Sam on Monday', 'how did I sleep yesterday', 'add the health insurance to my list', 'I ran 3 miles on Friday, what is for dinner',
  ])('leaves alone: %s', (said) => expect(read(said)).toBeNull())

  it('finds a day that has gone by, never one to come', () => {
    const day = (s) => pastDay(s, TODAY)?.day ?? null
    expect(['on Wednesday', 'last Wednesday', 'Friday', 'March 4', 'the 3rd', 'the 4th', 'the day before yesterday', 'a week ago', 'tomorrow', 'I sat down'].map(day)).toEqual([TODAY, '2027-02-24', '2027-02-26', '2026-03-04', TODAY, '2027-02-04', '2027-03-01', '2027-02-24', null, null])
  })
})

describe('what it does', () => {
  const talk = (lines, data = noPlan()) => {
    const t = conversation(data)
    const outs = lines.map((l) => t.say(l))
    return { t, out: outs.at(-1), data: t.data }
  }
  it('says what went where, adds to a note, and leaves the rest of that day', () => {
    const start = noPlan({ health: { entries: [{ date: '2027-03-02', energy: 5, runMiles: 1, notes: 'Rainy' }], workout: { enabled: false, days: [] } } })
    const { out, data, t } = talk(['I ran 3 miles yesterday, effort 8, my knee was sore'], start)
    expect(out.say).toEqual(['Noted.', '3 miles, effort 8 and the note “My knee was sore” are in yesterday’s health log.', 'That takes the place of what was there.'])
    expect(log(data, '2027-03-02')).toMatchObject({ energy: 5, runMiles: 3, effort: 8, notes: 'Rainy\nMy knee was sore' })
    expect(log(data, TODAY)).toBeUndefined()
    t.say('undo that')
    expect(t.data).toEqual(start)
  })
  it('names the day it was, and which night', () => {
    const says = (said) => talk([said]).out.say[1]
    expect(says('I weighed 180 on Monday')).toBe('180 pounds is in Monday’s health log.')
    expect(says('I ran 2 miles on February 1')).toBe('2 miles is in the health log for February 1.')
    expect(says('I slept from 10 to 6 on Monday night')).toBe('8 hours of sleep is in yesterday’s health log.')
    expect(talk(['I slept from 10 to 6 on Monday night']).out.say[2]).toBe('That is the night you woke up from yesterday.')
    expect(talk(['I slept 7 hours yesterday, energy 4', 'at 6:30']).data.health.entries).toMatchObject([{ date: '2027-03-02', bedtime: '23:30', wake: '06:30', energy: 4 }])
  })
  it('ticks today’s workout off in the Air Force plan, and only puts an earlier one in the log', () => {
    const thursday = '2027-03-04' // the first workout in the pretend plan
    const today = conversation(pretend(), { now: new Date('2027-03-04T10:00:00') })
    expect(today.say('I finished my workout, effort 8').say.at(-1)).toBe('How did the workout feel?')
    today.say('good')
    expect(log(today.data, thursday)).toMatchObject({ effort: 8, workoutDone: false })
    expect(today.data.airforce.workouts[thursday]).toMatchObject({ felt: 'good' })
    const next = conversation(pretend(), { now: new Date('2027-03-05T10:00:00') })
    const before = { out: next.say('I finished my workout yesterday') }
    expect(log(next.data, thursday)).toMatchObject({ workoutDone: true })
    expect(before.out.say.at(-1)).toBe('In your Air Force plan I can only finish today’s.')
    expect(log(talk(['I finished my workout, effort 8']).data, TODAY)).toMatchObject({ effort: 8, workoutDone: true })
  })
  it('doesn’t cut a note off when the day is full', () => {
    const start = noPlan({ health: { entries: [{ date: TODAY, notes: 'x'.repeat(MAX_NOTES - 5) }], workout: { enabled: false, days: [] } } })
    const { out, data } = talk(['Add to my health log: slept badly'], start)
    expect(out.say[0]).toMatch(/no room/)
    expect(data).toEqual(start)
  })
})

describe('talking freely', () => {
  const ON = { health: true }
  const at = (data = noPlan(), allow = ON) => makeDesk({ data, now: NOW, places: [], allow })
  const logged = async (input, data = noPlan()) => {
    const d = at(data)
    const res = await d.run('log_health', input)
    const { change } = d.result()
    return { ...res, after: change ? makeChanges(data, changesBetween(data, change.make(data))) : null, did: d.result().did }
  }
  it('is there only with health switched on, and the old commands make way for it', async () => {
    expect(at(noPlan(), {}).tools.some((t) => t.name === 'log_health')).toBe(false)
    expect((await at(noPlan(), {}).run('log_health', { energy: 5 })).wrong).toBeTruthy()
    expect(at().tools.find((t) => t.name === 'planner_command').description).not.toContain('I ran 2 miles')
  })
  it('puts everything of one day in, and it can be undone', async () => {
    const start = noPlan()
    const { after, text, did } = await logged({ day: '2027-03-02', bedtime: '00:15', woke: '05:00', run_miles: 3, run_time: '27:30', effort: 8, note: 'my knee was sore' }, start)
    expect(log(after.data ?? after, '2027-03-02')).toMatchObject({ bedtime: '00:15', wake: '05:00', runMiles: 3, runSeconds: 1650, effort: 8, notes: 'My knee was sore' })
    expect(JSON.parse(text)).toMatchObject({ day: '2027-03-02', in: 'yesterday’s health log' })
    expect(did).toHaveLength(1)
  })
  it('refuses what can’t be right, and saves none of it', async () => {
    for (const bad of [{ day: '2027-03-04', energy: 5 }, { day: 'Monday', energy: 5 }, { energy: 11, effort: 5 }, { bedtime: '11 PM' }, { run_time: 'fast' }, { pounds: 5 }, { workout_done: true }, {}]) {
      const { wrong, after } = await logged(bad)
      expect([bad, Boolean(wrong), after]).toEqual([bad, true, null])
    }
  })
})
