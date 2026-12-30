// What the Bank feed page shows and does (Step 276). feed.js decides what a report means; this keeps what
// the page needs from it, and holds the choices that are yours: which accounts to link, and what's right.

import { sharesWord } from '../bankImport'
import { daysBetween } from '../dates'
import { needsCategory } from '../transactions'
import { compareBalances, notSeen, relink, takeIn } from './feed'
import { normalizeFeed } from './saved'

const STALE = 4 // a bank that says nothing new for this many days is worth knowing about
const lower = (s) => String(s ?? '').trim().toLowerCase()
export const feedOf = (budget) => normalizeFeed(budget?.bankFeed) ?? normalizeFeed({})

/** Takes in a report and keeps what the page shows of it. */
export function takeReport(budget, report, today) {
  const { budget: after, news } = takeIn({ ...budget, bankFeed: feedOf(budget) }, report, today)
  const changed = new Map(news.filter((n) => n.kind === 'amount').map((n) => [n.id, n.from]))
  const log = new Map(after.bankFeed.news.map((n) => [n.id, n]))
  for (const n of news) {
    // A tip and the final charge are one thing to tell.
    if (n.kind === 'amount' && news.some((x) => x.kind === 'final' && x.id === n.id)) continue
    const id = `${today}-${n.kind}-${n.id}`
    log.set(id, { id, day: today, kind: n.kind, tx: n.id, name: n.name, amount: n.amount, ...(changed.has(n.id) ? { from: changed.get(n.id) } : {}), ...(n.category ? { category: n.category } : {}), ...(n.pending ? { pending: true } : {}), ...(n.kept ? { kept: true } : {}) })
  }
  const bankFeed = { ...after.bankFeed, accounts: report.accounts.map(({ id, name, bank, balance, on }) => ({ id, name, bank, balance, on })), problems: report.problems, at: today, news: [...log.values()] }
  return { ...after, bankFeed: normalizeFeed(bankFeed) }
}

/** Your accounts a bank's account can be linked to: open cash and card accounts that aren't taken. */
export function freeAccounts(budget) {
  const feed = feedOf(budget)
  const here = new Set(feed.accounts.map((a) => a.id))
  // One whose bank account is gone from the report is free: the bank gave it a new number.
  const taken = new Set(Object.entries(feed.links).filter(([id]) => here.has(id)).map(([, l]) => lower(l.account)))
  return (budget.accounts?.list ?? []).filter((a) => !a.closed && (a.group === 'cash' || a.group === 'cards') && !taken.has(lower(a.name))).map((a) => a.name)
}

/** The bank's accounts that are neither linked nor left out, each with the one of yours it looks like ('' if unsure). */
export function toLink(budget) {
  const feed = feedOf(budget)
  const free = freeAccounts(budget)
  const waiting = feed.accounts.filter((a) => !feed.links[a.id] && !feed.out.includes(a.id))
  const like = (a) => {
    const same = free.filter((name) => lower(a.name).includes(lower(name)))
    const near = same.length ? same : free.filter((name) => sharesWord(name, a.name))
    return near.length === 1 ? near[0] : ''
  }
  const picks = waiting.map(like)
  return waiting.map((a, i) => ({ ...a, looksLike: picks.filter((p) => p === picks[i]).length === 1 ? picks[i] : '' }))
}

/** Link a bank's account to one of yours, taking in what's dated `from` or later at the next report. */
export function linkAccount(budget, bankId, account, from) {
  const feed = feedOf(budget)
  const here = new Set(feed.accounts.map((a) => a.id))
  const old = Object.entries(feed.links).find(([id, l]) => lower(l.account) === lower(account) && !here.has(id))
  const base = { ...budget, bankFeed: { ...feed, out: feed.out.filter((x) => x !== bankId) } }
  if (old) return relink(base, old[0], bankId)
  if (feed.links[bankId] || !freeAccounts(budget).some((name) => lower(name) === lower(account))) return budget
  return { ...base, bankFeed: { ...base.bankFeed, links: { ...feed.links, [bankId]: { account, from } } } }
}

/**
 * Stop taking in an account. What came in stays, and what was pending is still known to be, so that linking it
 * again finds the final charge instead of adding it a second time.
 */
export function leaveOut(budget, bankId) {
  const feed = feedOf(budget)
  const { [bankId]: _, ...links } = feed.links
  return { ...budget, bankFeed: { ...feed, links, out: [...new Set([...feed.out, bankId])] } }
}

/** "It's right": it isn't asked about again. */
export function sayFine(budget, id) {
  const feed = feedOf(budget)
  return { ...budget, bankFeed: { ...feed, fine: [...new Set([...feed.fine, id])] } }
}

/**
 * What waits for you: {
 *   problems  the banks that failed, in the service's words,
 *   quiet     linked accounts the bank has said nothing new about for days: [{ name, bank, on }],
 *   sort      spending that came in without a category,
 *   doubt     what you typed that the bank hasn't shown after a week,
 *   link      the bank's accounts to link
 * }
 */
export function needsYou(budget, today) {
  const feed = feedOf(budget)
  const fine = new Set(feed.fine)
  return {
    problems: feed.problems,
    quiet: feed.problems.length ? [] : feed.accounts.filter((a) => feed.links[a.id] && a.on && daysBetween(a.on, today) >= STALE),
    sort: needsCategory(budget.transactions).filter((t) => t.bankId),
    doubt: notSeen(budget, today).filter((t) => !fine.has(t.id)),
    link: toLink(budget),
  }
}
export const countNeeds = (n) => n.problems.length + n.quiet.length + n.sort.length + n.doubt.length + n.link.length

/** Each linked account beside the bank's: [{ id, name, bank, on, account, theirs, ours, off }]. */
export function linkedAccounts(budget, today) {
  const feed = feedOf(budget)
  const match = new Map(compareBalances({ ...budget, bankFeed: feed }, feed, today).map((b) => [b.account, b]))
  return feed.accounts.filter((a) => feed.links[a.id]).map((a) => {
    const b = match.get(feed.links[a.id].account)
    return { ...a, account: feed.links[a.id].account, theirs: b?.bank ?? null, ours: b?.planner ?? null, off: b?.off ?? null }
  })
}

/** What came in, newest day first: [{ day, items }]. A category you chose since then is shown. */
export function newsByDay(budget) {
  const now = new Map(budget.transactions.map((t) => [t.id, t]))
  const days = new Map()
  for (const n of feedOf(budget).news) {
    const t = now.get(n.tx)
    if (!days.has(n.day)) days.set(n.day, [])
    days.get(n.day).push({ ...n, name: t?.description || n.name, category: t ? t.category : (n.category ?? ''), gone: !t && n.kind !== 'never' })
  }
  return [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, items]) => ({ day, items }))
}
