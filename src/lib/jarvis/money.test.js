import { describe, expect, it } from 'vitest'
import { normalizeBudget } from '../budget'
import { addDays } from '../dates'
import { COMMANDS } from './commands'
import { cleanPrefs } from './prefs'
import { conversation, pretend, TODAY } from './pretend'
import { followAlong } from './voice'

/** Say each in turn; the last answer, and the planner after it. */
function talk(list, data = pretend()) {
  const c = conversation(data)
  let out
  for (const said of list) out = c.say(said)
  return { out, data: c.data }
}
const ask = (said, data) => talk([said], data).out
const row = (out, label) => out.panel?.rows?.find(([l]) => l === label)?.[1]
const newest = (data) => data.budget.transactions.at(-1)
const start = pretend()

describe('JARVIS and money (Step 271): what’s understood', () => {
  it('each question goes to its own command', () => {
    const asked = {
      left: ['how much is left to spend', 'how much is left to eat out', 'whats left in entertainment', 'how is my dining budget', 'what can i spend today', 'can I afford to eat out', 'how much do I have to spend'],
      budget: ['am I over budget', 'how’s my budget', 'did I go over budget'],
      card: ['which card should I use', 'which card for groceries', 'card for gas', 'what should I pay with at the gas station', 'what’s my card of the month'],
      bills: ['what bills are coming up', 'any bills due tomorrow', 'what bills are late'],
      bill: ['when is the rent due', 'how much is the electric bill', 'did I pay the rent', 'did the rent get paid'],
      'next-bill': ['what’s my next bill'],
      subscriptions: ['what do my subscriptions cost', 'what subscriptions do I have'],
      payday: ['when is my next payday', 'when do I get paid', 'how much is my next paycheck'],
      balance: ['what’s my checking balance', 'how much is in savings', 'how much do I owe on the blue card', 'how much do I owe'],
      networth: ['what’s my net worth'],
      debt: ['when will I be debt-free', 'how much debt do I have', 'when is the car loan paid off', 'how much is left on my car loan'],
      goals: ['how are my savings goals', 'how close am I to my beach trip'],
      charges: ['any odd charges', 'any charge alerts', 'anything weird on my cards'],
      spent: ['what did I spend today', 'what did I spend on gas last month', 'biggest purchase this month', 'how often did I buy gas'],
      spend: ['I spent $14 at Joe’s Diner', 'add $20 for gas', 'log lunch $12', 'charge $20 to my gold card at Corner Market', 'add an expense', 'I bought a $25 book at Page One'],
      'bill-paid': ['I paid the rent', 'rent is paid', 'mark the electric bill paid', 'I paid $1,200 for rent'],
      'money-other': ['I paid the car loan', 'I got a refund of $20'],
      'add-bill': ['add a bill', 'New bill: water, $40, due on the 5th', 'add a subscription: Music, $11 a month'],
      'add-income': ['I got paid $900', 'I got $50 from Pat', 'Pat paid me back $20'],
      'add-move': ['move $50 from checking to savings', 'add $15 to my savings', 'I paid $100 on my Blue card'],
      'add-goal': ['new savings goal: laptop', 'I want to save $600 for a bike by June'],
      'add-to-goal': ['put $50 toward the beach trip', 'save $50 for the beach trip'],
      'set-budget': ['set my dining budget to $150', 'budget $80 a month for pets'],
      'set-balance': ['my checking balance is $1,200', 'I owe $310 on my Blue card'],
    }
    for (const [id, list] of Object.entries(asked)) for (const said of list) expect([said, ask(said).id]).toEqual([said, id])
  })

  it('and what isn’t about money still goes where it went', () => {
    for (const [said, id] of [['add gym at 6', 'add'], ['add 3 eggs', 'add'], ['add pay the rent on Friday', 'add'], ['add milk and eggs to my groceries', 'grocery-add'], ['log 20 pushups', 'health-log'], ['I got 12 out of 15 on chapter 5', 'score'], ['what’s next', 'next'], ['I got 5 dollars off', null], ['budget', 'open'], ['bills', 'open'], ['open net worth', 'open']]) expect([said, ask(said).id]).toEqual([said, id])
    for (const said of ['I spent 20 minutes on math', 'spent $0 on gas', 'how much is 14']) expect([said, ask(said).id]).toEqual([said, null])
  })

  it('a planner with no money in it says so, or nothing', () => {
    const empty = pretend({ budget: normalizeBudget({ categories: [] }), bills: [], paychecks: { months: {} }, cardRewards: null })
    const none = pretend({ budget: undefined, bills: [], paychecks: undefined })
    for (const c of COMMANDS.filter((x) => x.group === 'Money')) for (const said of c.examples) for (const data of [empty, none]) expect(ask(said, data).show.length).toBeGreaterThan(0)
    expect(ask('what’s my net worth', empty).choices).toMatchObject([{ view: 'networth' }])
    expect(ask('which card for groceries', empty).say[0]).toMatch(/no credit cards/)
  })
})

describe('Its answers are the pages’ own', () => {
  it('what’s left, in all and by category', () => {
    const all = ask('how much is left to spend')
    expect(all.show).toEqual(['You have $1,575.00 left to spend this month, with 29 days to go.', 'That is $12.93 a day once the bills are paid.'])
    expect(ask('how much is left to eat out').show).toEqual(['Dining has $10.00 left of $100.00.'])
    expect(ask('what’s left in entertainment').show).toEqual(['Entertainment is $15.00 over its plan of $50.00.'])
    // "Food" could be either: it asks.
    expect(talk(['how much is left for food', 'groceries']).out.show[0]).toMatch(/^Groceries has \$340/)
    expect(talk(['how much is left to eat out', 'what about gas']).out.show[0]).toMatch(/^Gas has \$40/)
    expect(ask('am I over budget').show.slice(1)).toEqual(['Entertainment is over.', 'Dining is nearly used up.'])
  })

  it('bills, payday, accounts, debt and goals', () => {
    expect(ask('what bills are coming up').show[0]).toBe('3 bills are due in the next two weeks, $1,301.49 in all.')
    expect(ask('any bills due tomorrow').say).toEqual(['No bills are due tomorrow.'])
    expect(ask('when is the rent due').show).toEqual(['Rent is due on Friday: $1,200.00.'])
    expect(ask('when do I get paid')).toMatchObject({ show: ['Payday is on March 12, $900.00.', '$100.00 of it has no job yet.'], panel: { rows: [['Expected', '$900.00'], ['Rent', '$600.00'], ['Savings', '$200.00'], ['No job yet', '$100.00']] } })
    expect(ask('what’s my checking balance').show).toEqual(['Checking has $1,500.00.'])
    // Spending since the check-in is in it, as on the page.
    expect(ask('how much do I owe on the blue card').show).toEqual(['You owe $300.00 on Blue Card.'])
    expect(ask('what’s my net worth').show[0]).toBe('Your net worth is −$1,240.00.')
    expect(ask('when will I be debt-free').say).toEqual(['You will be debt-free in December 2028.'])
    expect(ask('how close am I to my beach trip').say).toEqual(['Beach Trip is 25 percent there.'])
  })

  it('the best card, by what it is or where', () => {
    expect(ask('which card for groceries').say).toEqual(['Use the Blue Card for groceries: 3 percent.'])
    expect(ask('which card at joes diner').say).toEqual(['Use the Gold Card at Joe’s Diner: 4 percent.'])
    expect(talk(['which card should I use', 'gas']).out.say[0]).toMatch(/^Use the Blue Card for gas/)
    expect(talk(['which card should I use', 'at Zorbas']).out.say).toEqual(['Use the Gold Card for everything else: 1.5 percent.', 'I don’t know Zorbas, so that is the rate for anything.'])
    expect(talk(['which card should I use', 'what’s next']).out.id).toBe('next')
  })

  it('past spending, down to the day', () => {
    expect(ask('what did I spend yesterday').show).toEqual(['You spent $150.00 yesterday.', '2 purchases or payments.'])
    expect(ask('what did I spend today').show[0]).toBe('You spent $40.00 today.')
    expect(ask('what did I spend this week').show[0]).toBe('You spent $255.00 this week.')
    expect(ask('what did I spend on gas last month').show[0]).toBe('You spent $38.00 on gas in February 2027.')
    expect(ask('how much did I spend on unicorns').say[0]).toMatch(/found nothing about “unicorns”/)
  })
})

describe('Adding spending', () => {
  it('fills it in like the form, asks, and saves only after a yes', () => {
    const asked = ask('I spent $14 at joes diner', start)
    expect(asked.change).toBeUndefined()
    expect(asked.show).toEqual(['$14.00: Joe’s Diner, under Dining, from Gold Card.', 'Shall I save it?'])
    expect(row(asked, 'Over in Dining')).toBe('$4.00')
    expect(talk(['I spent $14 at joes diner', 'no'], start).data).toBe(start)
    const { out, data } = talk(['I spent $14 at joes diner', 'yes'], start)
    expect(newest(data)).toMatchObject({ amount: -14, type: 'expense', date: TODAY, description: 'Joe’s Diner', category: 'Dining', account: 'Gold Card', origin: 'manual' })
    expect(data.budget.transactions).toHaveLength(start.budget.transactions.length + 1)
    expect(out.show).toEqual(['Saved.', 'Dining is now $4.00 over its plan.'])
    expect(talk(['I spent $14 at joes diner', 'yes', 'undo that'], start).data.budget.transactions).toEqual(start.budget.transactions)
  })

  it('hears the amount, day, card and what it was for in any order', () => {
    const made = (said) => newest(talk([said, 'save it']).data)
    expect(made('I spent twenty dollars on lunch')).toMatchObject({ amount: -20, category: 'Dining', description: 'Lunch' })
    expect(made('spent 5 dollars and 50 cents at Joe’s Diner')).toMatchObject({ amount: -5.5 })
    expect(made('I spent 45 yesterday at Target on groceries with my gold card')).toMatchObject({ amount: -45, date: addDays(TODAY, -1), description: 'Target', category: 'Groceries', account: 'Gold Card' })
    expect(made('I spent $30 on Friday at Corner Market')).toMatchObject({ date: addDays(TODAY, -5), description: 'Corner Market' })
    expect(made('I used my gold card for $20 at Corner Market')).toMatchObject({ amount: -20, account: 'Gold Card' })
    expect(made('I bought coffee for $5 at Joe’s Diner')).toMatchObject({ description: 'Joe’s Diner', notes: 'Coffee' })
    expect(made('I spent twenty-five dollars at Joe’s Diner').amount).toBe(-25)
    expect(made('I spent a hundred and ten dollars at Corner Market').amount).toBe(-110)
    expect(made('groceries $80')).toMatchObject({ amount: -80, category: 'Groceries' })
    expect(ask('spent 30 on gas and 20 on food').say[0]).toMatch(/one at a time/)
  })

  it('asks for what’s missing', () => {
    expect(newest(talk(['add an expense', '15', 'fuel stop', 'yes']).data)).toMatchObject({ amount: -15, description: 'Fuel Stop', category: 'Gas' })
    expect(newest(talk(['I paid for dinner at Corner Market', '30', 'yes']).data)).toMatchObject({ amount: -30, description: 'Corner Market', category: 'Dining' })
    const zorbas = ask('I spent $8 at Zorbas')
    expect(zorbas.say).toEqual(['Which category is Zorbas?'])
    expect(zorbas.choices.map((c) => c.label)).toContain('No category')
    expect(newest(talk(['I spent $8 at Zorbas', 'groceries', 'yes']).data)).toMatchObject({ description: 'Zorbas', category: 'Groceries' })
    expect(newest(talk(['I spent $8 at Zorbas', 'make it 9', 'skip', 'yes']).data)).toMatchObject({ amount: -9, category: '' })
  })

  it('can be put right, before and after it’s saved', () => {
    expect(newest(talk(['I spent $14 at Joe’s Diner', 'make it 15', 'it was yesterday', 'on the blue card', 'put it under groceries', 'yes']).data)).toMatchObject({ amount: -15, date: addDays(TODAY, -1), account: 'Blue Card', category: 'Groceries' })
    expect(newest(talk(['I spent $14 at Joe’s Diner', 'that’s wrong', 'change the amount to 16', 'yes']).data).amount).toBe(-16)
    const said = ['I spent $14 at Joe’s Diner', 'yes', 'make it 15']
    expect(newest(talk(said).data).amount).toBe(-14) // it asks first here too
    const { data } = talk([...said, 'yes'])
    expect(newest(data).amount).toBe(-15)
    expect(data.budget.transactions).toHaveLength(start.budget.transactions.length + 1)
    expect(newest(talk([...said, 'yes', 'undo that']).data).amount).toBe(-14)
  })

  it('money back, and paying a card without an amount, are left to their page', () => {
    for (const said of ['I got a refund of $20', 'I got $20 back from Pat', 'I paid my blue card']) expect(talk([said], start)).toMatchObject({ out: { choices: [{ view: 'transactions' }] }, data: start })
  })
})

describe('"I paid the rent"', () => {
  it('asks, then marks it paid the way the Bills page does', () => {
    expect(talk(['I paid the rent'], start).data).toBe(start)
    const { out, data } = talk(['I paid the rent', 'yes'], start)
    expect(data.bills.find((b) => b.id === 'rent')).toMatchObject({ dueDate: '2027-04-05', payments: [{ amount: 1200 }] })
    expect(newest(data)).toMatchObject({ type: 'bill', amount: -1200, category: 'Housing' })
    expect(out.say).toEqual(['Rent is paid.', 'It is next due on April 5.'])
    const back = talk(['I paid the rent', 'yes', 'undo that'], start).data
    expect([back.bills, back.budget.transactions]).toEqual([start.bills, start.budget.transactions])
  })

  it('with another amount, day or account; part of it stays due', () => {
    const { data } = talk(['I paid $600 on the rent from Checking yesterday', 'yes'])
    expect(data.bills.find((b) => b.id === 'rent')).toMatchObject({ dueDate: addDays(TODAY, 2), payments: [{ amount: 600, partial: true, paidOn: addDays(TODAY, -1), account: 'Checking' }] })
    expect(talk(['I paid the rent', 'make it 1150']).out.show[0]).toMatch(/\$1,150/)
    expect(talk(['I paid the bills', 'electric']).out.show[0]).toBe('Shall I mark Electric paid, $85.50?')
    expect(ask('pay the rent').say[0]).toMatch(/can’t send money/)
    // Said as spending, it asks which was meant, so it isn't counted twice.
    expect(ask('I spent $1200 on rent').say).toEqual(['Is that the Rent bill?'])
  })

  it('money kept in the spreadsheet: the bill is paid, and no transaction is added', () => {
    const sheet = pretend({ settings: { moneySource: 'sheet' } })
    const { data } = talk(['I paid the rent', 'yes'], sheet)
    expect(data.budget).toBe(sheet.budget)
    expect(data.bills.find((b) => b.id === 'rent').dueDate).toBe('2027-04-05')
  })
})

describe('Amounts are shown, and only said when asked', () => {
  it('no answer about money says one', () => {
    const c = COMMANDS.filter((x) => x.group === 'Money').flatMap((x) => x.examples)
    for (const said of [...c, 'how much is left to eat out', 'what’s my gold card balance', 'how much do I owe', 'biggest purchase this month', 'average grocery spending', 'how often did I buy gas', 'when did I last go to the movies']) {
      const out = ask(said)
      expect(out.say).toHaveLength(out.show.length)
      expect([said, out.say.join(' ')]).toEqual([said, expect.not.stringMatching(/[$]|\d\.\d\d|an amount/)])
    }
    for (const list of [['I spent $14 at Joe’s Diner', 'yes'], ['I paid the rent', 'yes'], ['I spent $14 at Zorbas']]) expect(talk(list).out.say.join(' ')).not.toMatch(/\$|\d\d|an amount/)
  })

  it('"Say the amounts" says the last answer again, and can be said twice', () => {
    expect(talk(['how much is left to eat out', 'say the amounts']).out).toMatchObject({ aloud: true, say: ['Dining has $10.00 left of $100.00.'] })
    expect(talk(['how much is left to eat out', 'say the amounts', 'read it out loud']).out.aloud).toBe(true)
    expect(ask('say the amounts').say).toEqual(['There is no amount to say.'])
    expect(talk(['how much is left to eat out', 'what’s next', 'say the amounts']).out.aloud).toBeUndefined()
  })

  it('every answer has something to show, even to nothing', () => {
    for (const said of ['?', '', 'qwerty', 'hello']) expect([said, ask(said).show.length > 0, ask(said).say.length]).toEqual([said, true, ask(said).show.length])
  })

  it('the setting is off until it’s turned on', () => {
    expect(cleanPrefs({}).amounts).toBe(false)
    expect(cleanPrefs({ amounts: true }).amounts).toBe(true)
  })

  it('the words on the screen light up in step with fewer words said', () => {
    const { said, wordAt } = followAlong(['You have $5.00 left.', 'That is $1.00 a day.', 'Good.'], ['You are fine.', '', 'Good.'])
    expect(said).toEqual(['You are fine.', 'Good.'])
    expect([0, 1, 2, 3, 9].map(wordAt)).toEqual([1, 2, 3, 9, 9])
    expect(followAlong(['One two'], ['One two']).wordAt(0)).toBe(0)
  })
})
