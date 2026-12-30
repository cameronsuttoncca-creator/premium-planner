import { describe, expect, it, vi } from 'vitest'
import { PAGES } from '../../components/pages'
import { newAirforce } from '../airforce'
import { COMMANDS, answer, findPage, plainWords, withName } from './commands'
import { quiet, sayDay, sayMinutes, someOf, whatsNext } from './next'
import { DEFAULTS, JARVIS_KEY, callName, cleanPrefs, readPrefs } from './prefs'
import { shapeOf } from './sphere'
import { pickVoice, rankVoices, speak, voiceName } from './voice'

const NOW = new Date(2027, 2, 3, 14, 0) // Wednesday, March 3, 2027, 2 PM
const TODAY = '2027-03-03'
const task = (title, more = {}) => ({ id: title, title, dueDate: TODAY, time: null, duration: null, completed: false, status: 'todo', priority: 'medium', ...more })
const event = (title, more = {}) => ({ id: title, title, date: TODAY, endDate: null, time: null, endTime: null, category: 'c', repeat: null, skip: [], ...more })
const planner = ({ tasks = [], events = [], dates = [], airforce = null } = {}) => ({ tasks, calendar: { events, categories: [{ id: 'c', name: 'Made up', color: '#000000' }] }, dates, airforce })
const places = [...PAGES, { view: 'project:1', label: 'Paint the shed', crumb: 'Projects', words: 'Paint the shed project' }, { view: 'project:2', label: 'Paint the fence', crumb: 'Projects', words: 'Paint the fence project' }]
const ask = (text, more = {}) => answer(text, { data: planner(), now: NOW, places, name: '', parts: [], offer: null, last: null, ...more })

describe('JARVIS understands (Step 268)', () => {
  it('drops its name, politeness and punctuation', () => {
    expect(plainWords('Hey JARVIS, could you please open the Budget?')).toBe('open the budget')
    expect(plainWords('What’s next, Jarvis?')).toBe("what's next")
    expect(plainWords('  jarvis ')).toBe('')
    expect(ask('Jarvis?').say[0]).toMatch(/listening/)
  })

  it.each([
    ['What’s next?', 'next'],
    ['what is next on my schedule', 'next'],
    ['whats left today', 'next'],
    ['What should I do now?', 'next'],
    ['what do I have to do today', 'next'],
    ["what's on my day", 'next'],
    ['What can you do?', 'help'],
    ['help', 'help'],
    ['what time is it', 'clock'],
    ['What day is it?', 'clock'],
    ['find my passport', 'search'],
    ['where is the spare key', 'search'],
    ['Thank you, Jarvis', 'close'],
    ['that will be all', 'close'],
    ['open notes', 'open'],
  ])('"%s" is %s', (text, id) => expect(ask(text).id).toBe(id))

  it.each([
    ['open my budget', 'budget'],
    ['go to the calendar', 'planner'],
    ['show me my bills', 'bills'],
    ['Take me to net worth', 'networth'],
    ['pull up the air force page', 'airforce'],
    ['open settings', 'settings'],
    ['open jarvis settings', 'settings:jarvis'],
    ['go home', 'home'],
    ['recipes', 'recipes'],
    ['open which card', 'whichcard'],
    ['year in review', 'review'],
    ['open paint the shed', 'project:1'],
    ['open the project paint the shed', 'project:1'],
  ])('"%s" opens %s', (text, view) => {
    const out = ask(text)
    expect(out.go).toBe(view)
    expect(out.say[0]).toMatch(/^Opening .+\.$/)
  })

  it('every page can be opened by the name it has in the menu', () => {
    for (const p of PAGES) expect([p.label, ask(`open ${p.label}`).go ?? ask(`open ${p.label}`).choices?.map((c) => c.view)].flat()).toContain(p.view)
  })

  it('asks one question when it could be several, and offers a search when it is none', () => {
    const out = ask('open paint')
    expect(out.go).toBeUndefined()
    expect(out.choices.map((c) => c.view)).toEqual(['project:1', 'project:2'])
    expect(findPage('zebra', places)).toBe(null)
    expect(ask('open zebra')).toMatchObject({ id: 'open', lookUp: 'zebra' })
    expect(ask('juggle for me')).toMatchObject({ id: null, lookUp: 'juggle for me' })
  })

  it('calls you what you chose, once', () => {
    expect(withName(['Very good.', 'Goodbye.'], 'Sir')).toEqual(['Very good, Sir.', 'Goodbye.'])
    expect(ask('thanks', { name: 'Boss' }).say).toEqual(['You are most welcome, Boss.'])
    expect(ask('thanks').say).toEqual(['You are most welcome.'])
    expect([callName('Sir', 'Sam'), callName('By name', ' Sam '), callName('Nothing', 'Sam')]).toEqual(['Sir', 'Sam', ''])
  })

  it('lists what it can do from the same list, and only a yes or an undo changes the planner', () => {
    const rows = ask('what can you do').panel.rows.map(([x]) => x.slice(1, -1))
    for (const c of COMMANDS) {
      expect(c.changes).toBe(['accept', 'undo'].includes(c.id))
      if (c.id !== 'help' && c.examples.length) expect(rows).toContain(c.examples[0])
      for (const e of c.examples) expect(ask(e).id).toBe(c.id)
    }
  })

  it('tells the time and the day', () => {
    expect(ask('what time is it').say).toEqual(['It is 2:00 PM.'])
    expect(ask('what day is it').say).toEqual(['It is Wednesday, March 3.'])
  })
})

describe('What’s next', () => {
  const say = (data) => whatsNext(planner(data), NOW).say.join(' ')

  it('the next thing with a time, whichever list it is in', () => {
    expect(say({ tasks: [task('Call the vet', { time: '16:30' })], events: [event('Dentist', { time: '15:00' }), event('Breakfast', { time: '08:00' })] })).toBe('Next is Dentist, at 3 PM. That leaves you 1 hour.')
    expect(say({ events: [event('Dentist', { time: '14:00' })] })).toBe('Dentist is now.')
    expect(say({ events: [event('Dinner', { time: '19:00' })], tasks: [task('Laundry')] })).toBe('Next is Dinner, at 7 PM. Until then, there is still Laundry.')
    expect(say({ events: [event('Dinner', { time: '19:00' })] })).toBe('Next is Dinner, at 7 PM.')
  })

  it('what you are in the middle of', () => {
    expect(say({ events: [event('Class', { time: '13:00', endTime: '14:30' }), event('Dinner', { time: '18:15' })] })).toBe('You are in the middle of Class, until 2:30 PM. After that is Dinner, at 6:15 PM.')
    expect(say({ events: [event('Night shift', { time: '13:00', endTime: '01:00' })], tasks: [task('Laundry')] })).toBe('You are in the middle of Night shift, until 1 AM. After that, there is Laundry.')
  })

  it('what has no time, what is late, and what is done or waiting', () => {
    expect(say({ tasks: [task('Laundry'), task('Old thing', { dueDate: '2027-03-01' })] })).toBe('Nothing has a time today, but there is still Laundry. Old thing is late.')
    expect(say({ tasks: [task('Missed call', { time: '09:00' })] })).toBe('Nothing else has a time today, but there is still Missed call.')
    expect(say({ tasks: [task('Done', { completed: true, completedAt: '2027-03-03T10:00:00.000Z' }), task('Parcel', { status: 'waiting' })] })).toBe('Your day is clear.')
    expect(say({ tasks: ['A', 'B', 'C', 'D', 'E'].map((x) => task(x)) })).toContain('still A, B and 3 more')
  })

  it('looks ahead when today is empty', () => {
    expect(say({ events: [event('Trip', { date: '2027-03-04' }), event('Haircut', { date: '2027-03-04', time: '10:00' })] })).toBe('Your day is clear. The next thing is Haircut, tomorrow at 10 AM.')
    expect([sayDay('2027-03-06', TODAY), sayDay('2027-03-20', TODAY)]).toEqual(['on Saturday', 'on March 20'])
    expect(say({ tasks: [task('Old', { dueDate: '2027-02-01' })] })).toBe('Nothing else is planned for today. Old is late.')
  })

  it('counts today’s part of the Air Force plan once it has started', () => {
    expect(say({ airforce: { ...newAirforce(), start: TODAY } })).toMatch(/there is still /)
    expect(say({ airforce: newAirforce() })).toBe('Your day is clear.')
  })

  it('shows amounts, but never says them', () => {
    const out = whatsNext(planner({ tasks: [task('Pay $1,250.50 rent', { time: '15:00' })] }), NOW)
    expect(out.say[0]).toBe('Next is Pay an amount rent, at 3 PM.')
    expect(out.panel.rows).toEqual([['Pay $1,250.50 rent', '3:00 PM']])
    expect(quiet('Return 40 dollars to Pat at 3')).toBe('Return an amount to Pat at 3')
  })

  it('small words', () => {
    expect([sayMinutes(1), sayMinutes(60), sayMinutes(130)]).toEqual(['1 minute', '1 hour', '2 hours and 10 minutes'])
    expect([someOf(['A']), someOf(['A', 'B']), someOf(['A', 'B', 'C', 'D'])]).toEqual(['A', 'A and B', 'A, B and 2 more'])
  })
})

describe('How it looks and sounds', () => {
  it('keeps only choices that exist', () => {
    expect(cleanPrefs(null)).toEqual(DEFAULTS)
    expect(cleanPrefs({ sphere: 'cube', rate: 9, pitch: 'x', ears: 'yes', call: 'Captain', voice: 4 })).toEqual(DEFAULTS)
    expect(cleanPrefs({ sphere: 'mind', colour: 'ice', rate: 0.9, on: false, mute: true, ears: 'device', call: 'Boss' })).toMatchObject({ sphere: 'mind', colour: 'ice', rate: 0.9, on: false, mute: true, ears: 'device', call: 'Boss' })
    expect(readPrefs({ getItem: (k) => (k === JARVIS_KEY ? '{broken' : null) })).toEqual(DEFAULTS)
  })

  const v = (name, lang, localService = true) => ({ name, lang, localService, voiceURI: name })
  const voices = [v('Samantha', 'en-US'), v('Google UK English Female', 'en-GB', false), v('Google UK English Male', 'en-GB', false), v('Daniel', 'en_GB'), v('Grandpa (English (UK))', 'en-GB'), v('Thomas', 'fr-FR')]

  it('likes a British man best, and leaves other languages out', () => {
    const ranked = rankVoices(voices).map((x) => x.name)
    expect(ranked.slice(0, 2)).toEqual(['Google UK English Male', 'Daniel'])
    expect(ranked).not.toContain('Thomas')
    expect(voiceName(voices[2])).toBe('UK English Male')
  })

  it('uses the one you picked, or one that works offline when there is no internet', () => {
    expect(pickVoice(voices, 'Samantha').name).toBe('Samantha')
    expect(pickVoice(voices, 'gone').name).toBe('Google UK English Male')
    expect(pickVoice(voices, 'Google UK English Male', false).name).toBe('Daniel')
    expect(pickVoice([], null)).toBe(null)
  })

  it('reaches every word in turn with no voice, and stops when told', async () => {
    vi.useFakeTimers()
    try {
      const words = []
      const all = speak(['Good day.', 'All is well.'], { onWord: (i) => words.push(i) })
      await vi.runAllTimersAsync()
      expect(await all.done).toBe(true)
      expect([...new Set(words)]).toEqual([0, 1, 2, 3, 4])
      const cut = speak(['One two three four.'])
      cut.stop()
      await vi.runAllTimersAsync()
      expect(await cut.done).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each(['globe', 'mind'])('the %s is the same every time, and whole', (kind) => {
    const s = shapeOf(kind)
    expect(shapeOf(kind).points.a).toEqual(s.points.a)
    for (const m of [s.points, s.lines, ...s.rings]) {
      expect(m.a.length / 3).toBe(m.b.length / 2)
      expect(m.a.every(Number.isFinite)).toBe(true)
    }
  })
})
