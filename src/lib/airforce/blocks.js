// From single lessons to assignments (Step 226): neighboring lessons of a chapter are done as one assignment
// of up to two hours, and so are its question sets and going over an exam. Every assignment is a checklist.
//
// steps: [{ key, name, text, topic, weight }]   weight = its share of the assignment's time
// An assignment of several lessons is called "c06-05_06": the lessons it's made of.

/** The longest an assignment made of several lessons gets, in minutes. */
export const LONGEST = 120
/** Time for a video in each lesson assignment. */
export const VIDEO = 10
const CARDS = 5

/** Pages in reading order, with ranges that touch or overlap joined: [97, 99] or [[132, 133], [127, 129]]. */
export function joinPages(list) {
  const out = []
  for (const [from, to] of list) {
    const near = out.find((r) => from <= r[1] + 1 && to >= r[0] - 1)
    if (near) {
      near[0] = Math.min(near[0], from)
      near[1] = Math.max(near[1], to)
    } else out.push([from, to])
  }
  return out.length === 1 ? out[0] : out
}
const pageWords = (p) => (Array.isArray(p[0]) ? `pages ${p.map((r) => r.join('–')).join(' and ')}` : p[0] === p[1] ? `page ${p[0]}` : `pages ${p[0]}–${p[1]}`)

const sum = (list) => list.reduce((n, x) => n + x.minutes, 0)
const union = (lists) => [...new Set(lists.flat())]

/** The checklist of an assignment made of these lessons or question sets. */
function stepsOf(list, pages) {
  const several = list.length > 1
  const topic = (x) => x.name.replace(/^Questions: (.)/, (_, c) => c.toUpperCase())
  const doing = (name, share) => list.map((x, i) => ({ key: `do${i + 1}`, name, text: x.do, ...(several ? { topic: topic(x) } : {}), weight: x.minutes * share }))
  if (list[0].questions) return [...doing('Questions', 1), { key: 'cards', name: 'Flashcards', text: 'Make one for every fact you missed. Then enter your score.', weight: CARDS }]
  if (list[0].fix)
    return [
      ...doing('Practice', 1),
      { key: 'watch', name: 'Watch', text: `About ${VIDEO} minutes on the topic you missed most.`, weight: VIDEO },
      { key: 'cards', name: 'Flashcards', text: 'Make one for each rule that tripped you up.', weight: CARDS },
    ]
  return [
    { key: 'read', name: 'Read', text: `${pageWords(pages)[0].toUpperCase()}${pageWords(pages).slice(1)}.`, weight: sum(list) * 0.4 },
    { key: 'watch', name: 'Watch', text: `About ${VIDEO} minutes on ${several ? 'these topics' : 'this topic'}.`, weight: VIDEO },
    ...doing('Practice', 0.6),
    { key: 'cards', name: 'Flashcards', text: 'Make one for each key point or rule you can’t say from memory.', weight: CARDS },
  ]
}

/** An assignment whose steps are written out: `do` is a list of them. */
export const withSteps = (x) => (Array.isArray(x.do) ? { ...x, do: x.do.join(' '), steps: x.do.map((text, i) => ({ key: `do${i + 1}`, text, weight: 1 })) } : x)

function join(list) {
  const [first, ...rest] = list
  const pages = joinPages(list.map((x) => x.pages))
  const steps = stepsOf(list, pages)
  const strip = (x) => x.name.replace(/^Questions: /, '')
  const notes = union(list.map((x) => x.note ?? []))
  const { name, ...base } = first // eslint-disable-line no-unused-vars
  return {
    ...base,
    id: [first.id, ...rest.map((x) => x.id.split('-')[1])].join('_'),
    title: !rest.length ? first.title : first.questions ? `${first.name.startsWith('Questions: ') ? 'Questions: ' : ''}${list.map(strip).join(' + ')} (Chapter ${first.chapter})` : list.map((x) => x.name).join(' + '),
    short: rest.length ? `${first.short} + ${rest.length} more` : first.short,
    pages, steps,
    minutes: sum(list) + (first.questions ? 0 : VIDEO),
    do: steps.map((s, i) => `${i + 1}. ${s.name}: ${s.topic ? `${s.topic}: ` : ''}${s.text}`).join('\n'),
    level: Math.max(...list.map((x) => x.level)),
    know: union(list.map((x) => x.know ?? [])),
    rules: union(list.map((x) => x.rules ?? [])),
    ...(first.questions ? { questions: list.reduce((n, x) => n + x.questions, 0) } : {}),
    ...(notes.length ? { note: notes.join(' ') } : {}),
    members: list,
  }
}

/** What can share an assignment: neighbors in a chapter that are all lessons, all question sets, or all going over misses. */
const sort = (x) => (x.questions ? 'questions' : x.fix ? 'fix' : 'lesson')

/** The plan's single pieces, in order, made into assignments. Each goes where its first piece was. */
export function intoBlocks(pieces) {
  const home = new Map() // piece id → its assignment
  const lessons = pieces.filter((x) => x.kind === 'lesson' || x.kind === 'questions')
  for (const n of new Set(lessons.map((x) => x.chapter))) {
    let group = []
    const close = () => {
      if (!group.length) return
      const block = join(group)
      for (const x of group) home.set(x.id, block)
      group = []
    }
    for (const x of lessons.filter((y) => y.chapter === n)) {
      if (group.length && (sort(group[0]) !== sort(x) || sum(group) + x.minutes + (x.questions ? 0 : VIDEO) > LONGEST)) close()
      group.push(x)
    }
    close()
  }
  const to = (id) => home.get(id)?.id ?? id
  const seen = new Set()
  return pieces.flatMap((x) => {
    const block = home.get(x.id) ?? withSteps(x)
    if (seen.has(block.id)) return []
    seen.add(block.id)
    const after = [...new Set((block.members ?? [x]).flatMap((m) => m.after).map(to))].filter((id) => id !== block.id)
    return [{ ...block, after, ...(block.wait ? { wait: { ...block.wait, id: to(block.wait.id) } } : {}) }]
  })
}
