// Automatic checks for “Reads your papers” (Step 291): made-up papers, and the real language model. Run: npm test

import { readFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web/wasm'
import { beforeAll, describe, expect, it } from 'vitest'
import { makeDocx, makePdf } from '../../../../tests/papers.mjs'
import { answer } from '../commands'
import { retell, route, rulesFor, think } from '../mind'
import { NOW, pretend } from '../pretend'
import { makeDesk } from '../tools'
import { usedPanel, withPapers, withoutMarks } from './answer'
import { createMeaning, runWith } from './meaning'
import { pageText, readPdf } from './pdf'
import { keysOf, rank } from './rank'
import { nameFrom, readPaper } from './read'
import { linesOf, passagesOf } from './split'
import { MOST_TOKENS, createTokenizer } from './tokens'

const near = (file) => readFileSync(new URL(file, import.meta.url))
const encode = createTokenizer(near('./model/minilm-words.txt').toString())
const words = (n, word = 'word') => Array.from({ length: n }, (_, i) => `${word}${i}`).join(' ')

describe('reading a file', () => {
  it('reads a PDF page by page, in lines', async () => {
    const seen = []
    const pages = await readPdf(makePdf(), (n, of) => seen.push([n, of]))
    expect(pages.map((p) => p.page)).toEqual([1, 2, 3])
    expect(pages[1].text.split('\n')[1]).toBe('The pet deposit is $150.00 for each animal.')
    expect(seen).toEqual([[1, 3], [2, 3], [3, 3]])
  })
  it('puts a page’s pieces together: a gap is a space, lower down is a new line', () => {
    const at = (str, x, y, width = str.length * 5) => ({ str, width, transform: [10, 0, 0, 10, x, y] })
    expect(pageText([at('Rent', 0, 100), at('$900', 60, 100), at('.', 80, 100), at('Next', 0, 80)])).toBe('Rent $900.\nNext')
  })
  it('reads a Word file, without what was crossed out', async () => {
    const got = await readPaper(new File([await makeDocx()], 'gym_membership.docx'))
    expect(got).toMatchObject({ name: 'Gym membership', file: 'gym_membership.docx', pages: null, blank: [] })
    expect(got.passages).toEqual([{ page: null, text: 'Example Gym membership. Made-up paper for a test.\nYou can cancel by letter & email, 14 days ahead.\nThe sauna is open on Sundays.' }])
  })
  it('reads plain text, and says why it can’t read something', async () => {
    const paper = (body, name, type = '') => readPaper(new File([body], name, { type }))
    expect((await paper('The boiler has five years of guarantee, from the day it was put in.', 'boiler.txt')).passages).toHaveLength(1)
    await expect(paper('x', 'photo.jpg', 'image/jpeg')).rejects.toThrow('PDF, Word (.docx) and text files')
    await expect(paper('PK and then nothing that is a zip', 'broken.docx')).rejects.toThrow('PDF, Word (.docx) and text files')
    await expect(paper('  \n ', 'empty.txt')).rejects.toThrow('no words he can read')
    expect(nameFrom('my_lease  2027.PDF')).toBe('My lease 2027')
    expect(nameFrom('.pdf')).toBe('Paper')
  })
  it('cuts pages into pieces that overlap and lose nothing', () => {
    const lines = Array.from({ length: 40 }, (_, i) => words(10, `l${i}w`))
    const pieces = passagesOf([{ page: 1, text: lines.join('\n') }, { page: 2, text: 'A short last page.' }])
    expect(pieces.at(-1)).toEqual({ page: 2, text: 'A short last page.' })
    const first = pieces.filter((p) => p.page === 1)
    expect(first.length).toBeGreaterThan(3)
    for (const l of lines) expect(first.some((p) => p.text.includes(l))).toBe(true)
    first.slice(1).forEach((p, i) => expect(first[i].text.endsWith(p.text.split('\n')[0]) || first[i].text.includes(p.text.split('\n')[0])).toBe(true))
    for (const p of pieces) expect(p.text.split(/\s+/).length).toBeLessThan(150)
  })
  it('cuts a long paragraph at its sentences, and leaves out empty form lines', () => {
    const long = Array.from({ length: 12 }, (_, i) => `${words(14, `s${i}x`)}.`).join(' ')
    expect(linesOf(long).length).toBeGreaterThan(2)
    expect(linesOf(long).join(' ')).toBe(long)
    expect(linesOf(words(400)).join(' ')).toBe(words(400))
    expect(linesOf('Name: ________\n......\n\n - \nDue . . . . . . . 3')).toEqual(['Name:', 'Due 3'])
  })
})

describe('finding the right piece', () => {
  it('knows the model’s words the way the model does', () => {
    expect(encode("Kayaking isn't allowed: $1,200 fee")).toEqual([101, 10905, 15495, 3475, 1005, 1056, 3039, 1024, 1002, 1015, 1010, 3263, 7408, 102])
    expect(encode('日本語 text')).toEqual([101, 1864, 1876, 1950, 3793, 102])
    expect(encode('Zürich')).toEqual(encode('zurich'))
    expect(encode('x'.repeat(120))).toEqual([101, 100, 102])
    expect(encode(words(900))).toHaveLength(MOST_TOKENS)
  })
  it('goes by the words when there’s no model: rare ones count most, endings don’t', () => {
    expect(keysOf('What do my papers say about the late fees?')).toEqual(keysOf('A late fee'))
    const all = ['Rent is due monthly', 'A late fee of $45.00', 'Rent and rent again'].map((t) => ({ keys: keysOf(t), vector: null }))
    expect(rank(all, { keys: keysOf('late fees'), vector: null })).toEqual([{ at: 1, words: 1, meaning: null }])
    expect(rank(all, { keys: keysOf('zebra'), vector: null })).toEqual([])
    expect(rank([], { keys: ['a'], vector: null })).toEqual([])
  })
})

// The real model on the made-up lease, as the app does it.
let search
beforeAll(async () => {
  ort.env.wasm.numThreads = 1
  ort.env.logLevel = 'error'
  const session = await ort.InferenceSession.create(new Uint8Array(near('./model/minilm.onnx')))
  const meaningOf = createMeaning({ run: runWith(ort, session), encode })
  const lease = await readPaper(new File([makePdf()], 'lease.pdf'))
  const gym = await readPaper(new File([await makeDocx()], 'gym.docx'))
  const all = []
  for (const paper of [lease, gym]) for (const p of paper.passages) all.push({ paper: paper.name, id: paper.name, ...p, keys: [...keysOf(paper.name), ...keysOf(p.text)], vector: await meaningOf(`${paper.name}\n${p.text}`) })
  search = async (about, { only = null, most = 5 } = {}) => {
    const here = all.filter((p) => !only || p.id === only)
    return rank(here, { keys: keysOf(about), vector: await meaningOf(about) }).slice(0, most).map(({ at, ...sure }) => ({ paper: here[at].paper, page: here[at].page, text: here[at].text, ...sure }))
  }
}, 30000)

const LIST = [{ id: 'Lease', name: 'Lease' }, { id: 'Gym', name: 'Gym' }]
const PAPERS = { on: true, list: LIST }
const ctx = (more = {}) => ({ data: pretend(), now: NOW, places: [], name: 'Sir', parts: [], last: null, choices: null, reply: null, papers: { ...PAPERS, search: (...a) => search(...a) }, ...more })
const ask = async (said, more) => {
  const c = ctx(more)
  return withPapers(answer(said, c), said, { papers: c.papers, name: c.name, search })
}

describe('asking without Claude', () => {
  it('finds what was meant, also in other words, and shows the passage with its page', async () => {
    const out = await ask('What does my lease say about having kittens?')
    expect(out.show).toEqual(['I am not sure it answers that, but the closest I have is in Lease, on page 2, Sir.'])
    expect((await ask('What does my lease say about pet deposits?')).show).toEqual(['The closest I have is in Lease, on page 2, Sir.'])
    expect(out.panel).toMatchObject({ title: 'From your papers', papers: true })
    expect(out.panel.groups[0]).toMatchObject({ title: 'Lease, page 2' })
    expect(out.panel.groups[0].rows[0][0]).toContain('Up to two cats are welcome.')
    expect(out.panel.groups.every((g) => g.title.startsWith('Lease'))).toBe(true)
    expect((await ask('Look in my papers for being locked out')).panel.groups[0].title).toBe('Lease, page 3')
    expect((await ask('What do my papers say about quitting the gym?')).panel.groups[0].title).toBe('Gym')
  })
  it('tries your papers for a question nothing else answers, and only when they fit', async () => {
    expect((await ask('Can I have a barbecue on the balcony?')).show[0]).toBe('The closest in your papers is in Lease, on page 2, Sir.')
    for (const other of ['How tall is the Eiffel Tower?', 'Who won the game last night?']) expect(await ask(other)).toEqual(answer(other, ctx()))
    expect((await ask('Barbecue balcony')).id).toBeNull() // not a question
    expect((await ask('What’s next?')).id).toBe('next')
  })
  it('asks what to look for, and says so when there’s nothing', async () => {
    const first = answer('What does my lease say?', ctx())
    expect(first.show).toEqual(['What shall I look for in Lease, Sir?'])
    const c = ctx({ reply: first.reply })
    expect((await withPapers(answer('Quiet hours', c), 'Quiet hours', { papers: c.papers, name: '', search })).panel.groups[0].title).toBe('Lease, page 2')
    const none = await withPapers(answer('Look in my papers for a zebra', ctx()), '', { papers: PAPERS, name: '', search: async () => [] })
    expect(none.show).toEqual(['I found nothing about that in your papers.'])
    expect(answer('What papers do you have?', ctx()).panel.rows).toEqual([['Lease', ''], ['Gym', '']])
  })
  it('stays out of the way of what isn’t about papers, and says how to begin', () => {
    expect(answer('What does my calendar say about Friday?', ctx()).id).not.toBe('papers')
    expect(answer('Find passport', ctx()).id).toBe('search')
    const off = answer('Look in my papers for late fees', ctx({ papers: { on: false, list: [] } }))
    expect(off.show[0]).toBe('I don’t read your papers yet, Sir.')
    expect(off.choices).toEqual([{ label: 'Open my settings', view: 'settings:jarvis' }])
    expect(answer('Look in my papers for late fees', ctx({ papers: { on: true, list: [] } })).show[0]).toBe('I have no papers yet, Sir.')
    expect(answer('Look in my papers for late fees', { ...ctx(), papers: undefined }).show[0]).toBe('I don’t read your papers yet, Sir.')
  })
  it('never says an amount out loud, only shows it', async () => {
    const out = await ask('What does my lease say about late fees?')
    expect(out.panel.groups[0].rows[0][0]).toContain('$45.00')
    expect(out.say.join(' ')).not.toContain('$')
  })
})

const OFF = { money: false, health: false }
const ON = { ...OFF, papers: true }
const says = (...content) => ({ content, stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn' })
const text = (t) => ({ type: 'text', text: t })
const tool = (name, input) => ({ type: 'tool_use', id: `u${name}`, name, input })
/** A pretend Claude with its answers in order. asked keeps what it was sent. */
const claude = (...answers) => {
  const asked = []
  return { asked, ask: async (q) => (asked.push(structuredClone(q)), answers[asked.length - 1]) }
}

describe('asking with Claude', () => {
  it('has no way to them, and isn’t told their names, until that’s on', () => {
    const names = (allow, papers = ctx().papers) => makeDesk({ data: pretend(), now: NOW, allow, papers }).tools.map((t) => t.name)
    expect(names(OFF)).not.toContain('read_papers')
    expect(names(ON)).toContain('read_papers')
    expect(names(ON, { on: true, list: [] })).not.toContain('read_papers')
    expect(rulesFor({ now: NOW, name: '', allow: OFF, papers: ['Lease'] })).not.toContain('Lease')
    expect(rulesFor({ now: NOW, name: '', allow: ON, papers: ['Lease'] })).toContain('documents on this device: Lease.')
    expect(rulesFor({ now: NOW, name: '', allow: OFF })).not.toMatch(/papers/)
  })
  it('keeps a question about them on the device while Claude may not read them', () => {
    const said = 'What does my lease say about pets?'
    const kept = route(said, ctx(), OFF)
    expect(kept).toMatchObject({ here: true, hidden: true })
    expect(retell(said, ctx(), OFF, kept)).toBeNull()
    expect(route(said, ctx(), ON)).toMatchObject({ here: false, hidden: false })
    expect(route('Look in my papers for late fees', ctx(), ON).here).toBe(false)
  })
  it('answers in a sentence, with the passage it used and without its mark', async () => {
    const c = claude(says(tool('read_papers', { about: 'late fees' })), says(text('Rent counts as late after the 5th, and that costs $45.00 [P1]. That is in your lease.')))
    const out = await think('When is rent late?', { ctx: ctx(), allow: ON, ask: c.ask })
    expect(out.show).toEqual(['Rent counts as late after the 5th, and that costs $45.00.', 'That is in your lease.'])
    expect(out.say.join(' ')).not.toContain('45')
    expect(out.panel.groups).toHaveLength(1)
    expect(out.panel.groups[0].title).toBe('Lease, page 1')
    expect(out.read).toBe(true)
    const given = JSON.parse(c.asked[1].messages.at(-1).content[0].content)
    expect(given.passages[0]).toMatchObject({ mark: 'P1', paper: 'Lease', page: 1 })
    expect(out.sent.map(([what]) => what)).toContain('Your papers: “late fees”')
  })
  it('gives the same passage the same mark when it looks twice', async () => {
    const d = makeDesk({ data: pretend(), now: NOW, allow: ON, papers: ctx().papers })
    const look = async (input) => JSON.parse((await d.run('read_papers', input)).text).passages
    const [first] = await look({ about: 'late fee', paper: 'lease' })
    const again = await look({ about: 'fee when rent is late' })
    expect(again.find((p) => p.text === first.text).mark).toBe(first.mark)
    expect(new Set(again.map((p) => p.mark)).size).toBe(again.length)
    expect((await d.run('read_papers', { about: 'x', paper: 'passport' })).text).toMatch(/They have: Lease, Gym/)
  })
  it('changes nothing after reading them without a yes: others wrote them', async () => {
    const d = makeDesk({ data: pretend(), now: NOW, allow: ON, papers: ctx().papers })
    await d.run('read_papers', { about: 'moving out' })
    expect((await d.run('change', { title: 'Give notice', day: '2027-03-05' })).wrong).toBe(true)
    expect(d.result().change).toBeNull()
    await d.run('propose_changes', { changes: [{ title: 'Give notice', day: '2027-03-05' }] })
    expect(d.result().offer.choices[0].label).toBe('Yes')
  })
  it('shows the closest passage when it didn’t say which', () => {
    const given = new Map([['P1', { paper: 'A', page: 1, text: 'Cats are welcome' }], ['P2', { paper: 'B', page: null, text: 'The sauna is open on Sundays' }]])
    expect(usedPanel('The sauna opens on Sundays.', given)).toMatchObject({ title: 'Closest in your papers', groups: [{ title: 'B' }] })
    expect(usedPanel('Yes [P1, P2].', given).groups.map((g) => g.title)).toEqual(['A, page 1', 'B'])
    expect(usedPanel('Yes [P9].', given).title).toBe('Closest in your papers')
    expect(usedPanel('Yes.', new Map())).toBeNull()
    expect(withoutMarks('Two cats [P1], no dogs [P2, P3].')).toBe('Two cats, no dogs.')
  })
})
