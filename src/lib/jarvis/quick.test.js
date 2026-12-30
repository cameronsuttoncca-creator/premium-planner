// Automatic checks for answering sooner (Step 279). Run: npm test

import { afterEach, describe, expect, it, vi } from 'vitest'
import { claudeEvents, claudeStream } from '../../../tests/claudeStream.mjs'
import { daysIn, lookAhead, namesIn } from './ahead'
import { fillPause } from './filler'
import { think } from './mind'
import { NOW, pretend } from './pretend'
import { CutShort, readStream } from './stream'
import { seen } from './tools'

const OFF = { money: false, health: false }

describe('an answer as it’s written', () => {
  const answer = {
    content: [
      { type: 'thinking', thinking: 'Hm, Friday…', signature: 'abc' },
      { type: 'text', text: 'It’s dry on Friday. Sunny — 20°.', citations: [{ type: 'web_search_result_location', url: 'https://w.test' }] },
      { type: 'tool_use', id: 'u1', name: 'find', input: { words: 'dentist “new”', deep: [1, { a: null }] } },
      { type: 'tool_use', id: 'u2', name: 'undo_last', input: {} },
    ],
    stop_reason: 'tool_use',
    usage: { input_tokens: 9, output_tokens: 4 },
    model: 'claude-haiku-5-5',
  }
  it('is put together to exactly what comes in one go', async () => {
    const texts = []
    expect(await readStream(claudeStream(answer).body, (c) => texts.push(c[1].text))).toEqual(answer)
    expect(texts.length).toBeGreaterThan(2)
    expect(texts[0].length).toBeLessThan(20)
  })
  it('isn’t used when it stops halfway', async () => {
    const all = claudeEvents(answer)
    await expect(readStream(claudeStream(null, all.slice(0, -1)).body)).rejects.toThrow(CutShort)
    await expect(readStream(claudeStream(null, [...all.slice(0, 5), { type: 'error', error: { type: 'overloaded_error' } }]).body)).rejects.toThrow(CutShort)
  })
})

describe('looking things up ahead (NOW is Wednesday 2027-03-03)', () => {
  it('knows which days a question is about', () => {
    const days = {
      'How does my week look?': ['2027-03-03', '2027-03-09'],
      'What have I got on Friday?': ['2027-03-05', '2027-03-05'],
      'Am I free next Friday?': ['2027-03-05', '2027-03-12'],
      'What can wait until tomorrow?': ['2027-03-03', '2027-03-04'],
      'I’m wiped': ['2027-03-03', '2027-03-04'],
      'Any plans this weekend?': ['2027-03-06', '2027-03-07'],
      'How busy is next week?': ['2027-03-08', '2027-03-14'],
      'What have I got on next week?': ['2027-03-08', '2027-03-14'],
    }
    for (const [said, want] of Object.entries(days)) expect([said, daysIn(said, NOW)]).toEqual([said, want])
    for (const said of ['Will it rain on Friday?', 'What did I do last week?', 'What did I spend this week?', 'Tell me a joke', 'How did I sleep today?']) expect([said, daysIn(said, NOW)]).toEqual([said, null])
  })
  it('knows what in the planner is meant, only from what Claude may see', () => {
    const data = pretend()
    expect(namesIn('Shove the dentist to after lunch', seen(data, OFF), NOW)).toEqual(['dentist'])
    expect(namesIn('Pay the electric', seen(data, OFF), NOW)).toEqual([])
    expect(namesIn('Tell me something nice about zebras', seen(data, OFF), NOW)).toEqual([])
    expect(lookAhead('Move the dentist to Friday', seen(data, OFF), NOW)).toEqual([['look_at_days', { from: '2027-03-05', to: '2027-03-05' }], ['find', { words: 'dentist' }]])
  })
  const once = async (said, more = {}, allow = OFF) => {
    const asked = []
    const out = await think(said, { ctx: { data: pretend(), now: NOW, places: [], name: 'Sir', last: null }, allow, ask: async (q) => (asked.push(q), { content: [{ type: 'text', text: 'Very good.' }], stop_reason: 'end_turn' }), ...more })
    return { out, text: asked[0].messages.at(-1).content }
  }
  it('goes along with the question, and is shown as given', async () => {
    const { out, text } = await once('What have I got on Friday?')
    expect(text).toMatch(/^What have I got on Friday\?/)
    expect(text).toContain('Dentist')
    expect(text).not.toContain('Pay Pat')
    expect([out.looks, out.sent[0][0]]).toEqual([1, 'Your days, 2027-03-05'])
  })
  it('stays out of what was only overheard, or isn’t about plans', async () => {
    expect((await once('What have I got on Friday?', { overheard: true })).text).not.toContain('Dentist')
    const plain = await once('Tell me a joke')
    expect([plain.out.sent, plain.text.includes('looked this up')]).toEqual([[], false])
  })
  it('has the voice made for the first sentences only once they are whole, and not before a look-up', async () => {
    const early = []
    const text = (t) => [{ type: 'text', text: t }]
    await once('Hello', {
      onEarly: (part) => early.push(part.say),
      ask: async (q, onText) => {
        onText(text('Good '))
        onText(text('Good day, Sir. All is '))
        onText([...text('One moment. I will look. '), { type: 'tool_use' }])
        return { content: text('Good day, Sir. All is well.'), stop_reason: 'end_turn' }
      },
    }).catch(() => {})
    expect(early).toEqual([[], ['Good day, Sir.']])
  })
})

describe('“One moment”', () => {
  afterEach(() => vi.useRealTimers())
  it('is only said when it takes longer than a moment, and can be stopped', async () => {
    vi.useFakeTimers()
    const said = []
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(text) { this.text = text } })
    vi.stubGlobal('speechSynthesis', { speak: (u) => (said.push(u.text), u.onstart?.(), setTimeout(() => u.onend?.(), 600)), cancel: () => {}, getVoices: () => [] })
    const device = { voice: { lang: 'en-GB' }, rate: 1, pitch: 1 }
    const start = (more) => fillPause({ name: 'Sir', draco: false, rate: 1, device, ...more })
    const quick = start()
    await vi.advanceTimersByTimeAsync(500)
    await quick.over()
    const stopped = start()
    stopped.stop()
    start({ device: { voice: null } })
    start({ draco: true }) // not made yet
    await vi.advanceTimersByTimeAsync(5000)
    expect(said).toEqual([])
    const slow = start()
    await vi.advanceTimersByTimeAsync(1400)
    expect(said).toHaveLength(1)
    let over = false
    slow.over().then(() => (over = true))
    await vi.advanceTimersByTimeAsync(100)
    expect(over, 'the answer waits until it’s said').toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(over).toBe(true)
    vi.unstubAllGlobals()
  })
})
