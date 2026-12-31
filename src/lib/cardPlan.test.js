import { describe, expect, it } from 'vitest'
import { normalizeCardRewards } from './cardRewards'
import { abroad, abroadWords, bestSets, cardPlan, cardReminders, cardSpending, kindOf, placesOf, planActions, tripDays, tripsAhead, wouldEarn } from './cardPlan'
import { mergeData } from './syncMerge'

const TODAY = '2028-03-10'
const NAMES = ['Active Cash - Bank A', 'Autograph - Bank A', 'Blue Cash Everyday - Bank B', 'Quicksilver', 'Freedom Flex']
const none = normalizeCardRewards(null)
let n = 0
const tx = (date, description, amount, category, account, x = {}) => ({ id: `t${(n += 1)}`, date, description, amount, category, account, type: 'expense', notes: '', ...x })
const buys = [
  tx('2027-04-01', 'Test Repairs', -900, 'Car', NAMES[3]),
  tx('2027-06-01', 'Test Repairs', -900, 'Car', NAMES[3]),
  tx('2027-09-01', 'Test Kitchen', -800, 'Restaurants', NAMES[3]),
  tx('2027-12-01', 'Amazon', -900, 'Shopping', NAMES[3]),
  tx('2028-01-05', 'Amazon', -900, 'Shopping', NAMES[2]),
  tx('2028-02-05', 'Test Cruise', -2500, 'Travel', NAMES[4]),
]
const bill = (id, name, amount, unit, x = {}) => ({ id, name, amount, dueDate: '2028-04-02', repeat: { unit, interval: 1 }, done: false, payments: [], subscription: null, ...x })
const sub = (account) => ({ subscription: { category: '', account, started: '', endedOn: null, prices: [] } })
const plan = (more = {}, transactions = buys) =>
  cardPlan({ budget: { transactions, overview: { cards: NAMES.map((card) => ({ card })) }, accounts: { list: [] } }, bills: [], cardRewards: none, today: TODAY, ...more })

describe('what a purchase counts as', () => {
  it('goes by your word for the place, then for the category, then what is known of the place, then the category', () => {
    expect(kindOf('Walmart', 'Groceries', 'Groceries and household', none)).toBe('other')
    expect(kindOf('Uber Eats', 'Miscellaneous', '', none)).toBe('dining')
    expect(kindOf('Uber', 'Miscellaneous', '', none)).toBe('travel')
    expect(kindOf('Costco', 'Gas', 'Gas', none)).toBe('gas')
    expect(kindOf('Test Kitchen', 'Food', 'Eating out', none)).toBe('dining')
    expect(kindOf('Test Kitchen', 'Restaurants', '', none)).toBe('dining')
    expect(kindOf('Test Things', 'Things', '', none)).toBe('other')
    expect(kindOf('Test Things', 'Things', '', normalizeCardRewards({ matching: { things: 'online' } }))).toBe('online')
    expect(kindOf('Walmart', 'Groceries', '', normalizeCardRewards({ places: { walmart: 'groceries' }, matching: { groceries: 'gas' } }))).toBe('groceries')
  })
})

describe('the purchases it goes by', () => {
  const spent = (list) => cardSpending({ budget: { transactions: list, accounts: { list: [{ name: 'Test Checking', group: 'cash' }] } }, saved: none, names: NAMES, today: TODAY })
  it('counts a year of card purchases; not moves, income, other accounts, the future, or one very big purchase', () => {
    const s = spent([
      ...buys,
      tx('2027-03-10', 'Too old', -50, 'Car', NAMES[1]),
      tx('2028-03-11', 'Tomorrow', -50, 'Car', NAMES[0]),
      tx('2028-03-01', 'Test Checking buy', -50, 'Car', 'Test Checking'),
      tx('2028-03-01', 'Card payment', 500, 'Payment', NAMES[3], { type: 'transfer' }),
      tx('2028-03-01', 'Cash back', 20, 'Rewards', NAMES[3]),
    ])
    expect(s.rows).toHaveLength(5)
    expect(s.big).toBe(1)
    expect(s.months).toBe(11)
    expect(s.last).toEqual({ [NAMES[3]]: '2027-12-01', [NAMES[2]]: '2028-01-05', [NAMES[4]]: '2028-02-05', [NAMES[1]]: '2027-03-10' })
  })
  it('takes a refund off', () => {
    const p = plan({}, [...buys, tx('2028-01-09', 'Amazon refund', 100, 'Shopping', NAMES[2])])
    expect(p.totals.online).toBe(1700)
  })
  it('uses the categories you changed in the Money Vault', () => {
    const p = plan({ vault: { past: null, byName: { 'Test Repairs': 'Eating out' }, byRow: {} } })
    expect(p.totals).toEqual({ dining: 2600, online: 1800 })
  })
})

describe('the cards to carry', () => {
  it('suggests cards while another one adds enough, and says what each is for', () => {
    const p = plan()
    expect(p.totals).toEqual({ other: 1800, dining: 800, online: 1800 })
    // 1.5% on all but the last, which was 3% on the right card.
    expect(p.earned).toBe(79.5)
    expect(p.sets.map((s) => Math.round(s.earned))).toEqual([88, 106, 114, 114])
    expect(p.carry.map((c) => c.short)).toEqual(['Blue Cash Everyday', 'Active Cash'])
    expect(p.carry[0]).toMatchObject({ bank: 'Bank B', rate: 3, kinds: [{ id: 'online', spend: 1800, mostly: ['Amazon'] }, { id: 'groceries', spend: 0 }, { id: 'gas', spend: 0 }] })
    expect(p.would).toBe(106)
    expect(wouldEarn(p, [NAMES[0]])).toBe(88)
    expect(p.year).toBe(2028)
    expect(plan({ today: '2028-12-01' }).year).toBe(2029)
  })
  it('no more than the yearly limit earns the higher rate', () => {
    const infos = plan().infos.filter((i) => i.name === NAMES[2])
    expect(bestSets({ online: 7000 }, infos)[0].earned).toBe(190)
  })
  it('carries what you chose instead, until none of it is left', () => {
    const saved = normalizeCardRewards(planActions.carry(none, [NAMES[1], NAMES[0]]))
    expect(saved.plan).toEqual({ carry: ['autograph - bank a', 'active cash - bank a'] })
    const p = plan({ cardRewards: saved })
    expect([p.chosen, p.carry.map((c) => c.short), p.home.length]).toEqual([true, ['Active Cash', 'Autograph'], 3])
    expect(normalizeCardRewards(planActions.carry(saved, null)).plan).toBe(undefined)
    expect(plan({ cardRewards: normalizeCardRewards({ plan: { carry: ['gone'] } }) }).chosen).toBe(false)
  })
  it('suggests nothing without purchases, or without cards', () => {
    expect(plan({}, []).carry).toEqual([])
    expect(cardPlan({ budget: null, cardRewards: none, today: TODAY }).carry).toEqual([])
  })
})

describe('the cards that stay home', () => {
  const bills = [bill('y', 'Test Storage', 20, 'year', sub('Freedom Flex')), bill('m', 'Test Films', 12, 'month', sub(NAMES[0])), bill('big', 'Test Rent', 900, 'month'), bill('s', 'Netflix', 9, 'month'), bill('g', 'Test Gone', 5, 'month', { subscription: { ...sub('').subscription, endedOn: '2028-01-01' } })]
  it('keeps a small bill where it is, and gives the others to the cards unused the longest', () => {
    const p = plan({ bills })
    expect(p.bills.map((b) => b.id)).toEqual(['s', 'm', 'y'])
    expect(p.home.map((c) => [c.short, c.bill?.id ?? null, c.there])).toEqual([['Autograph', 'm', false], ['Quicksilver', null, false], ['Freedom Flex', 'y', true]])
    expect(p.home.map((c) => c.idle)).toEqual([true, false, false])
  })
  it('takes the bill you choose, no bill, and one you moved', () => {
    let saved = planActions.bill(none, 'Quicksilver', 'm')
    saved = planActions.bill(saved, NAMES[1], 'none')
    saved = normalizeCardRewards(planActions.moved(saved, 'Quicksilver', 'm'))
    const by = Object.fromEntries(plan({ bills, cardRewards: saved }).home.map((c) => [c.short, [c.bill?.id ?? null, c.there]]))
    expect(by).toEqual({ Autograph: [null, false], Quicksilver: ['m', true], 'Freedom Flex': ['y', true] })
    expect(normalizeCardRewards(planActions.moved(saved, 'Quicksilver', null)).plan.moved).toBe(undefined)
  })
  it('says what is owed on one', () => {
    const list = [{ id: 'a', name: 'Freedom Flex', group: 'cards', balance: 2500 }]
    const p = cardPlan({ budget: { transactions: buys, overview: { cards: NAMES.map((card) => ({ card })) }, accounts: { list } }, cardRewards: none, today: TODAY })
    expect(p.home.find((c) => c.short === 'Freedom Flex').owes).toBe(2500)
  })
})

describe('trips and reminders', () => {
  const trip = (id, startDate, endDate, status = 'booked') => ({ id, name: `Trip ${id}`, startDate, endDate, status })
  const travel = { trips: [trip('later', '2028-05-30', '2028-06-02'), trip('soon', '2028-03-20', '2028-03-27'), trip('idea', '2028-03-22', null, 'idea'), trip('far', '2028-12-01', null), trip('past', '2028-03-01', '2028-03-09')] }
  const ask = (p, saved = none, tasks = []) => cardReminders(p, { budget: { overview: { cards: [{ card: 'a', type: 'Cash back', balance: '$10.50' }, { card: 'b', type: 'Points', balance: '900' }] } }, travel, tasks, saved, today: TODAY })
  it('finds the trips ahead and the cards with no fee abroad', () => {
    expect(tripsAhead(travel, TODAY).map((t) => t.id)).toEqual(['soon', 'later'])
    expect(travel.trips.slice(0, 2).map(tripDays)).toEqual(['May 30 to June 2', 'March 20 to 27'])
    const p = plan()
    expect(abroadWords(abroad(p))).toBe('Outside the US, pay with Autograph: it adds no fee. Leave Blue Cash Everyday and Active Cash at home: they add about 3% abroad.')
  })
  it('lists what is still ahead this year, and keeps one that is on your list', () => {
    const p = plan()
    const all = ask(p)
    expect(all.map((r) => [r.id, r.date])).toEqual([
      ['trip-soon', '2028-03-19'], ['trip-later', '2028-05-29'], ['2028-rates', '2028-06-01'], ['2028-cash-2', '2028-09-01'], ['2028-gifts', '2028-11-01'],
    ])
    expect(all.at(-1).text).toBe('Online stores on Blue Cash Everyday, anything in person on Active Cash.')
    const saved = normalizeCardRewards(planActions.tasks(none, { '2028-cash-1': 'k1', '2028-rates': 'gone' }))
    const with1 = ask(p, saved, [{ id: 'k1', completed: true }])
    expect(with1[0]).toMatchObject({ id: '2028-cash-1', text: '$10.50 is waiting on one card, by the balances you typed.', task: { id: 'k1' } })
    expect(with1.find((r) => r.id === '2028-rates').task).toBe(null)
  })
  it('tells of an offer only in its year, to someone with the card', () => {
    const at = (today, names = NAMES) => cardReminders({ ...plan(), year: Number(today.slice(0, 4)), names }, { saved: none, today }).some((r) => /DashPass/.test(r.title))
    expect([at('2027-02-01'), at('2028-02-01'), at('2027-02-01', ['Quicksilver'])]).toEqual([true, false, false])
  })
})

describe('what is saved', () => {
  it('is cleaned, and left out while there is nothing', () => {
    expect(normalizeCardRewards({ plan: { carry: [' ', 4], bills: [], moved: { a: 3 } }, places: { shop: 'nonsense' } })).toEqual({ cards: {}, checkedAt: null, matching: {} })
    const saved = planActions.place(planActions.tasks(none, { x: 'k' }), 'test shop', 'online')
    expect(normalizeCardRewards(JSON.parse(JSON.stringify(saved)))).toEqual({ ...none, places: { 'test shop': 'online' }, plan: { tasks: { x: 'k' } } })
  })
  it('lists places by what was spent there', () => {
    expect(placesOf(plan()).map((p) => [p.id, p.kind, p.spend])).toEqual([['test repairs', 'other', 1800], ['amazon', 'online', 1800], ['test kitchen', 'dining', 800]])
  })
  it('the cards chosen on two devices are never mixed', () => {
    const of = (carry) => ({ cardRewards: normalizeCardRewards({ plan: { carry } }) })
    expect(mergeData(of(['a']), of(['a', 'b']), of(['c'])).data.cardRewards.plan.carry.join()).toMatch(/^(a,b|c)$/)
  })
})
