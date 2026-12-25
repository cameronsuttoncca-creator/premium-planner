import { afterEach, describe, expect, it, vi } from 'vitest'
import { newAirforce } from '../airforce'
import { finishItem, finishWorkout, schedule } from './schedule'
import { STUDY_LOOKS, WORKOUT_LOOKS } from './looks'
import { SHEET_FOLDER, saveSheet, sheetRequests, sheetTabs } from './sheet'
import { clock, customSteps, finished, fresh, goTo, leftInAll, pause, start, tick } from './timer'

const TODAY = '2027-02-01'
const made = () => {
  let af = { ...newAirforce(), start: TODAY, breaks: [{ id: 'b', name: 'Trip', start: '2027-02-12', end: '2027-02-14', minutes: 0, workout: false }] }
  af = finishItem(af, 'c04-07_08', TODAY, { right: 36, total: 40 })
  return finishWorkout(af, TODAY, { kind: 'check', week: 1, felt: 'good', note: '=1+1' }, { pushups: 20, situps: 20, run: 1300 })
}
afterEach(() => vi.unstubAllGlobals())

describe('the Google Sheet', () => {
  it('has a tab for each plan and one for both, in the app’s colours', () => {
    const af = made()
    const plan = schedule(af, TODAY)
    const tabs = sheetTabs(af, plan)
    expect(tabs.map((t) => t.title)).toEqual(['Overview', 'Combined calendar', 'Weekly schedule', 'Study plan', 'Study calendar', 'Exams and scores', 'Workout program', 'Workout calendar', 'Fitness records'])
    const text = (t) => tabs.find((x) => x.title === t).rows.flat().map((c) => String(c.v)).join('|')
    expect(tabs[3].rows).toHaveLength(plan.items.length + 1)
    expect(text('Study plan')).toContain('36 of 40 (90%)')
    expect(text('Combined calendar')).toMatch(/12 · Trip/)
    expect(text('Combined calendar')).toMatch(/✓ Ch 4: questions, easy and medium \+ 1 more.*✓ Fitness check/)
    expect(text('Study calendar')).not.toMatch(/Fitness check/)
    expect(text('Workout calendar')).not.toMatch(/Ch 4/)
    expect(text('Fitness records')).toContain('19:45')
    const colours = [...Object.values(STUDY_LOOKS), ...Object.values(WORKOUT_LOOKS)].map((l) => l.color)
    expect(new Set(colours).size).toBe(colours.length)
  })
  it('text is sent as text, and the old tabs go in the same request', () => {
    const af = made()
    const requests = sheetRequests(sheetTabs(af, schedule(af, TODAY)), [0], 1000)
    expect(JSON.stringify(requests)).toContain('{"stringValue":"=1+1"}')
    expect(JSON.stringify(requests)).not.toContain('formulaValue')
    expect(JSON.stringify(requests).length).toBeLessThan(4_000_000)
    expect(requests.findIndex((r) => r.deleteSheet)).toBe(9)
  })
  it('makes the file once, then updates it and leaves tabs you added alone', async () => {
    const calls = []
    let sheets = [{ properties: { sheetId: 0, title: 'Sheet1' } }]
    vi.stubGlobal('fetch', async (url, o = {}) => {
      calls.push([o.method ?? 'GET', url, o.body])
      const body = url.includes('batchUpdate') ? {} : url.includes('?fields=sheets') ? { sheets } : o.method === 'POST' ? { id: o.body.includes(SHEET_FOLDER) ? 'folder' : 'file' } : url.includes('/files/') ? { id: url.match(/files\/(\w+)/)[1], trashed: false } : { files: [] }
      return new Response(JSON.stringify(body), { status: 200 })
    })
    const af = made()
    const plan = schedule(af, TODAY)
    const sheet = await saveSheet('t', af, plan, () => new Date('2027-02-01T12:00:00Z'))
    expect(sheet).toEqual({ fileId: 'file', folderId: 'folder', link: 'https://docs.google.com/spreadsheets/d/file/edit', savedAt: '2027-02-01T12:00:00.000Z' })
    sheets = [{ properties: { sheetId: 1000, title: 'Overview' } }, { properties: { sheetId: 77, title: 'My notes' } }]
    calls.length = 0
    expect(await saveSheet('t', { ...af, sheet }, plan)).toMatchObject({ fileId: 'file' })
    expect(calls.filter(([m]) => m === 'POST')).toHaveLength(1)
    const { requests } = JSON.parse(calls.at(-1)[2])
    expect(requests.filter((r) => r.deleteSheet)).toEqual([{ deleteSheet: { sheetId: 1000 } }])
    expect(requests[0].addSheet.properties.sheetId).toBe(2000)
  })
})

describe('the timer', () => {
  const steps = [{ name: 'a', seconds: 30 }, { name: 'b', seconds: 60 }, { name: '2 miles', open: true, guess: 600 }, { name: 'c', seconds: 10 }]
  it('goes by the clock, through several steps at once if need be', () => {
    let t = start(fresh(steps), 0)
    t = tick(t, steps, 10_000)
    expect(t).toMatchObject({ i: 0, left: 20_000 })
    expect(tick(t, steps, 40_000)).toMatchObject({ i: 1, left: 50_000 })
    t = tick(t, steps, 100_000)
    expect(t).toMatchObject({ i: 2, left: 10_000 }) // counting up
    expect(clock(t.left, true)).toBe('0:10')
    t = goTo(t, steps, 3, 100_000)
    t = tick(t, steps, 200_000)
    expect(finished(t, steps)).toBe(true)
    expect(leftInAll(t, steps)).toBe(0)
  })
  it('pauses, carries on and starts over', () => {
    let t = pause(start(fresh(steps), 0), steps, 12_000)
    expect(t).toEqual({ i: 0, left: 18_000, at: null })
    expect(tick(t, steps, 99_000)).toBe(t)
    t = tick(start(t, 100_000), steps, 101_000)
    expect(t.left).toBe(17_000)
    expect(leftInAll(t, steps)).toBe(17_000 + 60_000 + 600_000 + 10_000)
    expect(goTo(t, steps, 0, 5)).toEqual({ i: 0, left: 30_000, at: 5 })
  })
  it('makes your own intervals', () => {
    expect(customSteps({ work: 40, rest: 20, rounds: 3 }).map((s) => [s.name, s.seconds])).toEqual([['Get ready', 10], ['Work', 40], ['Rest', 20], ['Work', 40], ['Rest', 20], ['Work', 40]])
    expect([clock(245_000), clock(100), clock(0)]).toEqual(['4:05', '0:01', '0:00'])
  })
})
