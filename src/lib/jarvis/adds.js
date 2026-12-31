// Adding things by the fixed rules (Step 287), for when Claude is off or money is switched off for it: projects, trips,
// books, the bucket list and routines at once; bills, money coming in, moves, goals, the budget and balances after a
// yes. What's said is read here; adding.js does the rest, the same way as for Claude.

import { accountChoices } from '../transactions'
import { matching, asTitle, yesOrNo } from './words'
import { addDays, fromDateKey, todayKey } from '../dates'
import { seedMoneyPlans } from '../moneyPlans'
import { Problem, saveMoney, saveThing } from './adding'
import { AMT, amountOf, categoriesFor, digits, onlyAmount, readDetails } from './money'
import { readWhen } from './when'

const NEW = '(?:add|create|make|start|enter|set up|new)(?: me)? (?:an? |my |the )?(?:new )?'
const rx = (s) => new RegExp(`^${s}$`, 'i')
const page = (label, view) => ({ label: `Open ${label}`, view })

/** What went wrong, for a person: adding.js words it for Claude. */
const refuse = (e, label, view) => {
  if (!(e instanceof Problem)) throw e
  const why = e.message.match(/^(?:There is already an? [^.]+|It is already like that[^.]*|That (?:day|is too)[^.]+|[^.]+ follows the balance of an account[^.]*)\./)?.[0]
  return { say: [why ?? 'I can’t place all of that by my own rules.', 'I have saved nothing.'], choices: [page(label, view)] }
}

/** One thing, added at once. */
function add(kind, input, { data, now }, label, view) {
  const how = { now, today: todayKey(now) }
  try {
    const done = saveThing(data, kind, input, how)
    return { say: [`${done.words}.`], change: { make: (d) => saveThing(d, kind, input, how).data, back: `${asTitle(input.name)} is gone again.` } }
  } catch (e) {
    return refuse(e, label, view)
  }
}

/** Something about money: shown in full, and saved after a yes. */
function askMoney(input, { data, now }, label, view, first = []) {
  const how = { now, today: todayKey(now) }
  let done
  try {
    done = saveMoney(data, input, how)
  } catch (e) {
    return refuse(e, label, view)
  }
  return {
    say: [...first, [`${done.words}.`, `${done.said}.`], 'Shall I save it?'],
    panel: { title: done.name, rows: done.facts.map((f) => [asTitle(f), '']) },
    choices: yesOrNo({
      yes: 'Save it',
      no: 'Don’t save it',
      stay: 'Nothing was saved.',
      hearYes: /^(save( (it|that))?|log it|add it|(yes|yeah|yep|ok) (save|add) it)$/,
      hearNo: /^(don't( save)?( it| that)?|cancel( (it|that))?|scrap (it|that)|forget (it|that)|no don't)$/,
      run: (later) => {
        try {
          saveMoney(later.data, input, how)
        } catch (e) {
          return refuse(e, label, view)
        }
        return { say: ['Saved.'], change: { make: (d) => saveMoney(d, input, how).data, back: 'That is taken back, so your money is as it was.' } }
      },
    }),
  }
}
const askAmount = (question, then) => ({ say: [question], reply: (_, later) => { const n = onlyAmount(later.said); return n ? then(n, later) : null } })
const accountsLike = (words, budget) => matching(words.replace(/^(?:my|the) | (?:account|card|credit card)$/gi, ''), accountChoices(budget), (a) => a)

// ---------- Bills ----------

const OFTEN = [[/\b(?:every two weeks|every other week|biweekly)\b/i, 'every two weeks'], [/\b(?:every (?:three|3) months|quarterly)\b/i, 'every three months'], [/\b(?:every (?:six|6) months|twice a year)\b/i, 'every six months'], [/(?:\b(?:a|per|each|every) |\/ ?)week\b|\bweekly\b/i, 'weekly'], [/(?:\b(?:a|per|each|every) |\/ ?)(?:month|mo)\b|\bmonthly\b/i, 'monthly'], [/(?:\b(?:a|per|each|every) |\/ ?)year\b|\b(?:yearly|annual(?:ly)?)\b/i, 'yearly'], [/\b(?:just )?once\b|\bone time\b/i, 'once']]

function readBill(kind, words, how, now) {
  let left = digits(words)
  let repeat = how ? OFTEN.find(([re]) => re.test(how))?.[1] : null
  for (const [re, name] of OFTEN) if (!repeat && re.test(left)) { repeat = name; left = left.replace(re, ' ') }
  const m = left.match(new RegExp(`(?:,? (?:for|of|at|is|it's))?[, ]*(?:\\$ ?|(?=\\d[\\d,.]* ?(?:dollars?|bucks)\\b))${AMT.replace('\\$?\\s?', '')}`, 'i'))
  const amount = m ? amountOf(m[1], m[2]) : null
  const parts = m ? [left.slice(0, m.index), left.slice(m.index + m[0].length)] : [left, '']
  const tidy = (s) => s.replace(/\b(?:and |it's |is )*(?:next )?(?:due|paid|starting|comes out)\b/gi, ' ').replace(/[,\s]+/g, ' ').trim()
  const [before, after] = parts.map((p) => readWhen(tidy(p), now))
  const day = after.day ?? before.day
  repeat ??= { week: 'weekly', month: 'monthly', year: 'yearly' }[(after.repeat ?? before.repeat)?.unit] ?? (kind === 'subscription' || /\bthe \d{1,2}(?:st|nd|rd|th)\b/i.test(left) ? 'monthly' : null)
  return { kind, name: before.rest.replace(/ (?:on|by|at)$/i, ''), amount, day, repeat }
}

function askBill(b, ctx) {
  const name = asTitle(b.name ?? '')
  if (!name) return { say: [`What is the ${b.kind} called?`], reply: (_, later) => askBill({ ...b, ...Object.fromEntries(Object.entries(readBill(b.kind, later.said, b.repeat, later.now)).filter(([, v]) => v)) }, later) }
  if (!b.amount) return askAmount(`How much is ${name}?`, (amount, later) => askBill({ ...b, amount }, later))
  if (!b.day) return { say: [`When is ${name} due next?`], reply: (_, later) => { const { day } = readWhen(later.said, later.now); return day ? askBill({ ...b, day, repeat: b.repeat ?? readBill(b.kind, later.said, null, later.now).repeat }, later) : null } }
  if (!b.repeat) return { say: [`How often does ${name} come?`], choices: ['monthly', 'weekly', 'yearly', 'once'].map((r) => ({ label: r === 'once' ? 'Just once' : asTitle(r), hear: (t) => OFTEN.find(([re]) => re.test(t))?.[1] === r, run: (later) => askBill({ ...b, repeat: r }, later) })) }
  return askMoney({ ...b, name }, ctx, 'Bills', 'bills')
}

// ---------- Money in, moves, goals, the budget, balances ----------

const IN = [
  [rx(`(?:i |we )?(?:just )?(?:got|was|were) paid(?: ${AMT})?(?: (.+))?`), 'Paycheck'],
  [rx(`(?:i |we )?(?:just )?(?:got|received|earned|made) ${AMT}(?: (.+))?`), ''],
  [rx(`${NEW}(?:income|paycheck)(?: of|:)? ${AMT}(?: (.+))?`), ''],
]
const PAID_ME = rx(`(.+?) (?:just )?paid (?:me|us)(?: back)? ${AMT}(?: (.+))?`)

function readIncome(said, { data, now }) {
  const words = digits(said)
  const theirs = words.match(PAID_ME)
  const read = (amount, tail, name) => {
    const { rest, date, accounts } = readDetails((tail ?? '').replace(/\binto\b/gi, 'in'), data.budget, now)
    const from = rest.match(/(?:^|\s)(?:from|by) (.+?)(?=\s(?:for|in)\s|$)/i)?.[1] ?? rest.match(/^for (.+)$/i)?.[1]
    return { amount, name: name || (from ? asTitle(from.replace(/^(?:my|the) /i, '')) : ''), day: date, account: accounts?.[0] || null }
  }
  if (theirs && !/^(?:i|we|who|they)$/i.test(theirs[1])) return read(amountOf(theirs[2], theirs[3]), theirs[4], asTitle(theirs[1]))
  for (const [re, name] of IN) {
    const m = words.match(re)
    // "I got 12 out of 15" and "I made 3 pies" aren't money.
    if (!m || (m[1] && !name && !/\$|dollars?|bucks|income|paycheck|\bfrom\b/i.test(words)) || /^(?:out of|off|on (?:chapter|ch))\b/i.test(m[3] ?? '')) continue
    const got = read(m[1] ? amountOf(m[1], m[2]) : null, m[3], '')
    return { ...got, name: got.name || name || (/paycheck/i.test(words) ? 'Paycheck' : '') }
  }
  return null
}
function askIncome(i, ctx) {
  if (!i.amount) return askAmount('How much was it?', (amount, later) => askIncome({ ...i, amount }, later))
  if (!i.name) return { say: ['Who was it from?'], reply: (_, later) => askIncome({ ...i, name: asTitle(later.said.replace(/^(?:it was |it's )?(?:from )?/i, '')) }, later) }
  return askMoney({ kind: 'income', ...i }, ctx, 'Transactions', 'transactions')
}

const MOVED = [
  rx(`(?:i |we )?(?:just )?(moved?|transfer(?:red)?|put|sen[dt]) ${AMT} from (.+?) (?:to|into) (.+)`),
  rx(`(?:i |we )?(?:just )?(moved?|transfer(?:red)?) ${AMT}()(?: (?:to|into)) (.+)`),
  rx(`(?:i |we )?(?:just )?(put|add(?:ed)?|save|deposit(?:ed)?) ${AMT}() (?:to|into|in) (.+)`),
  rx(`(?:i |we )(?:just |already )?(paid)(?: off)? ${AMT}() (?:on|to|toward|towards|off) (.+)`),
]
function readMove(said, { data, now }) {
  for (const re of MOVED) {
    const m = digits(said).match(re)
    if (!m) continue
    const when = readWhen(m[5], now)
    const [to, byFrom] = when.rest.split(/ from (?=[^ ])/i)
    const [a, b] = [accountsLike(m[4] || byFrom || '?', data.budget), accountsLike(to, data.budget)]
    if (b.length !== 1 || (m[4] && a.length !== 1)) continue
    if (/paid/i.test(m[1]) && !(data.budget.accounts?.list ?? []).some((x) => x.name === b[0] && (x.group === 'cards' || x.group === 'loans'))) continue
    const isNew = /^(?:put|add|save|deposit)/i.test(m[1])
    if (isNew && !(data.budget.accounts?.list ?? []).some((x) => x.name === b[0] && x.group === 'cash')) continue
    return { isNew, amount: amountOf(m[2], m[3]), account: a.length === 1 ? a[0] : null, to_account: b[0], day: when.day, asked: /^(?:move|transfer|send|put)\b/i.test(said) }
  }
  return null
}
function askMove({ asked, isNew, ...m }, ctx) {
  if (!m.account) {
    const mine = (ctx.data.budget.accounts?.list ?? []).filter((a) => !a.closed && a.group === 'cash' && a.name !== m.to_account)
    return { say: ['Which account did it come from?'], choices: mine.slice(0, 6).map((a) => ({ label: a.name, run: (later) => askMove({ ...m, asked, account: a.name }, later) })).concat(isNew ? [{ label: 'It’s new money', hear: (t) => /^(?:it's |it is )?(?:new( money)?|none( of (them|those))?|nowhere|neither)$/.test(t), run: (later) => askIncome({ amount: m.amount, day: m.day, account: m.to_account, name: '' }, later) }] : []) }
  }
  return askMoney({ kind: 'move', ...m }, ctx, 'Transactions', 'transactions', asked ? ['I can’t move money, only note that you did.'] : [])
}

const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,? (\\d{4}))?'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
function monthIn(name, year, today) {
  const n = String(MONTHS.indexOf(name.toLowerCase().slice(0, 3)) + 1).padStart(2, '0')
  const y = Number(today.slice(0, 4))
  return `${year ?? (`${y}-${n}` < today.slice(0, 7) ? y + 1 : y)}-${n}`
}
const GOAL = [
  new RegExp(`^${NEW}(savings )?goal(?: (?:called|named|for|to|of))?[: ]+(?:save (?:for )?)?(.+)$`, 'i'),
  rx('()save (?:up )?((?:.+ )?for .+)'), // (“I want to” is taken off before it gets here)
]
function readGoal(said, today) {
  for (const re of GOAL) {
    const m = digits(said).match(re)
    if (!m) continue
    const by = m[2].match(new RegExp(`,? by (?:the end of )?${MONTH}$`, 'i'))
    const words = by ? m[2].slice(0, by.index) : m[2]
    const a = words.match(new RegExp(`^(.*?)(?:,? ?(?:for|of|at))?[, ]*(?:\\$ ?|(?=\\d[\\d,.]* ?(?:dollars?|bucks)\\b))${AMT.replace('\\$?\\s?', '')}(?: (?:for|toward|to) (.+))?$`, 'i'))
    if (!a && !m[1]) continue // "New goal: run a marathon"
    const name = asTitle((a ? a[4] || a[1] : words).replace(/^(?:an? |the |my )/i, '').replace(/^for (?:an? |the |my )?/i, ''))
    if (!name) continue
    return { name, amount: a ? amountOf(a[2], a[3]) : null, month: by ? monthIn(by[1], by[2], today) : null }
  }
  return null
}

const TOWARD = rx(`(?:i |we )?(?:just )?(?:put|add|added|saved?|set aside) ${AMT}(?: aside)? (?:toward|towards|to|into|in|for) (?:my |the )?(.+?)(?: goal)?`)
const PLAN = [
  [rx(`(?:set|change|make|raise|lower|put|move) (?:the |my )?(.+?) budget (?:to|at|be) ${AMT}(?: (?:a|per|each) month)?(?: for ${MONTH})?`), (m) => ({ name: m[1], amount: amountOf(m[2], m[3]), by: [m[4], m[5]] })],
  [rx(`(?:budget|plan) ${AMT}(?: (?:a|per|each) month)? (?:for|on) (.+?)(?: (?:in|for) ${MONTH})?`), (m) => ({ name: m[3], amount: amountOf(m[1], m[2]), by: [m[4], m[5]] })],
]
const BALANCE = [rx(`(?:set |change |update )?(?:my |the )?(.+?) balance (?:is|to|is now|is at) (?:now )?${AMT}`), rx(`(?:my |the )(.+?)(?: account)? (?:is at|is now at|has|now has) \\$ ?${AMT.replace('\\$?\\s?', '')}(?: in it)?`)]
const OWE = rx(`i (?:still |now )?owe ${AMT} on (?:my |the )?(.+)`)

const TIMES_OF = { morning: 'morning', evening: 'evening', afternoon: 'afternoon', night: 'evening', bedtime: 'evening' }
const listOf = (words) => words.split(/, (?:and |then )?| and then | then | and /i).map(asTitle).filter(Boolean)

/** "Lisbon from June 3 to June 10": { rest, from, to }. */
function readStay(words, now) {
  const m = words.match(/^(.*?)(?:,|(?:^|\s+)(?:from|on|for))?(?:^|\s+)((?:[a-z]+ )?\S*\d\S*|(?:next |this )?[a-z]+day|tomorrow|today|next (?:week|month)) (?:to|until|till|through|-|–) (.+)$/i)
  if (m) {
    const start = readWhen(m[2], now)
    const n = m[3].match(/^(?:the )?(\d{1,2})(?:st|nd|rd|th)?$/i)?.[1]
    const end = n && start.day ? { rest: '', day: `${start.day.slice(0, 8)}${n.padStart(2, '0')}` } : readWhen(m[3], start.day ? fromDateKey(addDays(start.day, -1)) : now)
    if (start.day && !start.rest && end.day && !end.rest && end.day >= start.day) return { rest: m[1], from: start.day, to: end.day }
  }
  const one = readWhen(words, now)
  return one.day && one.rest ? { rest: one.rest.replace(/ (?:from|on|starting)$/i, ''), from: one.day } : { rest: words }
}

const things = (id, group, examples, hear, run) => ({ id, group, examples, changes: true, hear: (t, ctx) => hear(ctx.said.replace(/[.!]+$/, ''), ctx, t), run })
/** "New project" with no name asks for it. */
const named = (question, run) => function ask(asked, ctx) {
  return asked.words ? run(asked, ctx) : { say: [question], reply: (_, later) => ask({ ...asked, words: later.said }, later) }
}

export const ADDS = [
  things('add-project', 'Planner', ['New project: paint the fence'], (said) => {
    const m = said.match(new RegExp(`^${NEW}project(?: (?:called|named|for|to))?(?:[:, ]+(.+))?$`, 'i'))
    return m && !/^(?:page|list)$/i.test(m[1] ?? '') ? { words: m[1] } : null
  }, named('What should I call it?', ({ words }, ctx) => {
    const when = readWhen(words, ctx.now)
    const dated = when.day && when.rest
    return add('project', { name: dated ? when.rest.replace(/ (?:by|due|for|on)$/i, '') : words, day: dated ? when.day : null }, ctx, 'Projects', 'projects')
  })),
  things('add-trip', 'Life', ['Plan a trip to Lisbon from June 3 to June 10'], (said) => {
    const m = said.match(/^(?:add|create|make|start|enter|plan|new)(?: me)? (?:an? |my )?(?:new )?trip(?:(?: (?:called|named|for))?( to)?[:, ]+(.+))?$/i)
    return m ? { words: m[2], to: Boolean(m[1]) } : null
  }, named('Where to?', ({ words, to }, ctx) => {
    const { rest, from, to: until } = readStay(words.replace(/^to /i, ''), ctx.now)
    const name = asTitle(rest)
    return add('trip', { name, place: to || /^to /i.test(words) ? name : null, from, to: until }, ctx, 'Travel', 'travel')
  })),
  things('add-book', 'Life', ['Add Dune to my reading list'], (said) => {
    const words = (said.match(/^(?:add|put) (?:the book )?(.+?) (?:to|on) (?:my |the )?(?:reading list|books?(?: list)?|to ?-?read(?: list)?)$/i) ?? said.match(new RegExp(`^${NEW}book(?: (?:called|named))?[: ]+(.+)$`, 'i')))?.[1]
    if (!words || /^club\b/i.test(words)) return null
    const by = words.match(/^(.+) by (\S+ \S.*)$/i) // ("Stand by Me" is a title)
    return { name: by ? by[1] : words, author: by?.[2] }
  }, (b, ctx) => add('book', b, ctx, 'Books', 'books')),
  things('add-bucket', 'Life', ['Add see the northern lights to my bucket list'], (said) => {
    const name = (said.match(/^(?:add|put) (.+?) (?:to|on|in) (?:my |the )?bucket list$/i) ?? said.match(/^(?:new )?bucket list(?: item| goal)?[: ]+(.+)$/i))?.[1]
    return name ? { name } : null
  }, (b, ctx) => add('bucket list', b, ctx, 'Bucket list', 'bucket')),
  things('add-routine', 'Planner', ['New morning routine: stretch, make coffee, journal'], (said) => {
    const m = said.match(new RegExp(`^${NEW}(?:(morning|afternoon|evening|night|bedtime|daily) )?routine(?: (?:called|named) (.+?))?(?:: ?| with |, )(.+)$`, 'i'))
    return m ? { name: m[2] ?? `${m[1] ? asTitle(m[1]) : 'Daily'} routine`, part_of_day: TIMES_OF[m[1]?.toLowerCase()] ?? null, steps: listOf(m[3]) } : null
  }, (r, ctx) => add('routine', r, ctx, 'Habits', 'habits')),
  {
    id: 'add-recipe',
    group: 'Life',
    examples: [],
    changes: false,
    hear: (t) => (/^(?:add|create|save|make me|write|new|give me)(?: me)? (?:an? |the |my )?(?:new )?recipe\b/.test(t) ? {} : null),
    run: () => ({ say: ['A recipe is too long for my own rules.', 'With Talk freely switched on I can write one with you. Until then its page takes it.'], choices: [page('Recipes', 'recipes'), page('JARVIS settings', 'settings:jarvis')] }),
  },
]

const moneyAdd = (id, examples, hear, run) => things(id, 'Money', examples, (said, ctx, t) => (ctx.data.budget ? hear(said, ctx, t) : null), run)
export const ADD_MONEY = [
  things('add-bill', 'Money', ['New bill: water, $40 a month, due on the 5th'], (said, { now }) => {
    const m = said.match(new RegExp(`^${NEW}((?:weekly|monthly|yearly|annual|quarterly) )?(bill|subscription)(?: (?:called|named|for|to))?(?:[:, ]+(.+))?$`, 'i'))
    return m ? readBill(m[2].toLowerCase(), m[3] ?? '', m[1], now) : null
  }, askBill),
  moneyAdd('add-income', ['I got paid $900'], (said, ctx) => (/\bback\b|refund/i.test(said) && !PAID_ME.test(digits(said)) ? null : readIncome(said, ctx)), askIncome),
  moneyAdd('add-to-goal', ['Put $50 toward the beach trip'], (said, { data, now }) => {
    const m = digits(said).match(TOWARD)
    const found = m ? matching(m[3], seedMoneyPlans(data.budget, todayKey(now)).goals) : []
    return found.length === 1 ? { amount: amountOf(m[1], m[2]), name: found[0].name } : null
  }, (g, ctx) => askMoney({ kind: 'add to goal', ...g }, ctx, 'Savings', 'savings')),
  moneyAdd('add-goal', ['I want to save $600 for a bike by June'], (said, { now }) => readGoal(said, todayKey(now)), function ask(g, ctx) {
    return g.amount ? askMoney({ kind: 'goal', ...g }, ctx, 'Savings', 'savings') : askAmount(`How much do you want to save for ${g.name}?`, (amount, later) => ask({ ...g, amount }, later))
  }),
  moneyAdd('add-move', ['I moved $200 from checking to savings'], (said, ctx) => readMove(said, ctx), askMove),
  moneyAdd('set-budget', ['Set my dining budget to $150'], (said, { data, now }) => {
    for (const [re, read] of PLAN) {
      const m = digits(said).match(re)
      if (!m) continue
      const { name, amount, by } = read(m)
      // A new category is only made when its name is said as one.
      const found = categoriesFor(name, data.budget)
      return { name, found, amount, month: by[0] ? monthIn(by[0], by[1], todayKey(now)) : null }
    }
    return null
  }, function ask({ found, ...b }, ctx) {
    if (found.length > 1) return { say: ['Which category?'], choices: found.slice(0, 6).map((name) => ({ label: name, run: (later) => ask({ ...b, name, found: [name] }, later) })) }
    return askMoney({ kind: 'budget', ...b, name: found[0] ?? asTitle(b.name) }, ctx, 'Budget', 'budget')
  }),
  moneyAdd('set-balance', ['My checking balance is $1,200'], (said, { data }) => {
    const words = digits(said)
    const owe = words.match(OWE)
    const m = owe ? [null, owe[3], owe[1], owe[2]] : BALANCE.map((re) => words.match(re)).find(Boolean)
    const found = m ? accountsLike(m[1], data.budget) : []
    return found.length === 1 ? { name: found[0], amount: amountOf(m[2], m[3]) } : null
  }, (a, ctx) => askMoney({ kind: 'account', ...a }, ctx, 'Net worth', 'networth')),
]
