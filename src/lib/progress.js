// The Learning center's Progress page (Step 152): a plain-English summary, recent activity (study
// sessions and scores together) and, for a topic page, what to practise. Worked out from data you
// already have; nothing new is saved.
import { todayKey, addDays } from './dates'
import { subjectOf, topicOf, formatMinutes } from './learning'
import { goalTable, scoreHistory, topicAttempts, topicFamily, goalFor, goalStatus } from './scores'
import { deckStats, retention } from './flashcards'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const monthMinutes = (sessions, key) => sessions.filter((s) => s.date.slice(0, 7) === key).reduce((a, s) => a + s.minutes, 0)

/**
 * The "In short" summary as parts: strings, or { b: text } for the bold bits. Empty when there's
 * nothing to say yet (no scores, no study, no card reviews).
 */
export function progressSummary(l, now = new Date()) {
  const parts = []
  const say = (...xs) => parts.push(...xs)
  const table = goalTable(l)
  const first = table.find((g) => g.group) ?? table[0] ?? null
  if (first && first.average != null) {
    const rows = first.rows.filter((r) => r.latest != null)
    const name = first.group?.name ?? 'topic'
    say(`Your ${name} average is `, { b: `${first.average}%` })
    if (first.goalAverage != null) say(` against a ${first.goalAverage}% goal`)
    const met = rows.filter((r) => r.status === 'met')
    const worst = rows.filter((r) => r.status === 'below' || r.status === 'close').sort((a, b) => b.toGo - a.toGo)[0]
    if (met.length && worst) say(` — ${met[0].name} is there, ${worst.name} needs the most work`)
    else if (worst) say(` — ${worst.name} needs the most work`)
    else if (met.length && met.length === rows.length && rows.length > 1) say(' — every topic is at its goal')
    say('. ')
  }
  const sessions = l.sessions ?? []
  const today = todayKey(now)
  const thisKey = today.slice(0, 7)
  const prevKey = addDays(`${thisKey}-01`, -1).slice(0, 7)
  const mins = monthMinutes(sessions, thisKey)
  const before = monthMinutes(sessions, prevKey)
  const mem = retention(l.cards ?? [], now)
  if (mins > 0 || mem != null) {
    const bits = []
    if (mins > 0) {
      const diff = mins - before
      const vs = before === 0 ? '' : diff === 0 ? ` (the same as ${MONTHS[Number(prevKey.slice(5)) - 1]})` : ` (${formatMinutes(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${MONTHS[Number(prevKey.slice(5)) - 1]})`
      bits.push(['You studied ', { b: formatMinutes(mins) }, ` this month${vs}`])
    }
    if (mem != null) bits.push([mins > 0 ? ' and remembered ' : 'You remembered ', { b: `${mem}%` }, ' of the cards you reviewed in the last 30 days'])
    for (const b of bits) say(...b)
    say('.')
  }
  return parts
}

/**
 * Recent study sessions and scores, newest first:
 * [{ id, date, text, tag: 'Study' | 'App' | 'Book' | 'Outside', pct?, sessionId?, scoreId?, resultId? }].
 */
export function recentActivity(l, limit = 8) {
  const out = []
  for (const s of l.sessions ?? []) {
    const sub = subjectOf(l, s.subjectId)
    const t = s.topicId ? topicOf(l, s.topicId) : null
    out.push({ id: `s:${s.id}`, sessionId: s.id, date: s.date, at: s.createdAt ?? '', tag: 'Study', text: `Studied ${t ? `${t.name} (${sub?.name ?? ''})` : sub?.name ?? 'something'} · ${formatMinutes(s.minutes)}` })
  }
  for (const h of scoreHistory(l)) {
    const tag = h.kind === 'app' ? 'App' : h.kind === 'outside' ? 'Outside' : 'Book'
    out.push({ id: `h:${h.id}`, scoreId: h.scoreId, resultId: h.resultId, date: h.date, at: h.at ?? '', tag, pct: h.pct, text: `${h.name} · ${h.right} of ${h.total} · ${h.pct}%` })
  }
  out.sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at)))
  return limit ? out.slice(0, limit) : out
}

/**
 * What a topic page offers to practise: its cards (with this topic's subtopics) and its latest score
 * against your goal, plus the questions you could practise.
 */
export function topicPractice(l, topicId, now = new Date()) {
  const fam = topicFamily(l, topicId)
  const cards = deckStats(l, { topicId }, now)
  const attempts = topicAttempts(l, topicId)
  const latest = attempts.length ? attempts[attempts.length - 1].pct : null
  const goal = goalFor(l, topicId)
  const questionIds = (l.questions ?? []).filter((q) => fam.has(q.topicId)).map((q) => q.id)
  return {
    cards: cards.cards,
    due: cards.due,
    fresh: cards.new,
    latest,
    goal,
    status: goalStatus(latest, goal),
    toGo: latest != null && goal != null && latest < goal ? goal - latest : 0,
    scores: attempts.length,
    questionIds,
  }
}
