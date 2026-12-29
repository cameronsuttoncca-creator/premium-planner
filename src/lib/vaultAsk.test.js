import { describe, expect, it } from 'vitest'
import { applyVaultImport, openVault, parseVaultFile } from './moneyVault'
import { askVault } from './vaultAsk'

const TODAY = '2026-03-20'
const row = (date, name, category, amount, notes = '', type = amount > 0 ? 'in' : 'out', account = 'Blue Card') => ({ id: `${date}${name}${amount}`, date, name, category, own: '', account, type, amount, notes, from: '' })
const past = [
  row('2024-11-05', 'Acme', 'Paychecks', 1000),
  row('2024-11-20', 'Pizza Hall', 'Eating out', -20, 'Dinner'),
  row('2025-01-31', 'Acme', 'Paychecks', 1100),
  row('2025-02-01', 'Bayside Flats', 'Rent and utilities', -600, 'Rent', 'bill', 'Checking'),
  row('2025-02-08', 'Volt Co', 'Rent and utilities', -40, 'Electricity', 'bill', 'Checking'),
  row('2025-02-10', 'Pizza Hall', 'Eating out', -30),
  row('2025-07-04', 'Big Boat Line', 'Travel', -900, 'Cruise fare'),
  row('2025-07-05', 'Toy Shop', 'Shopping', -25, 'Two chairs for Sam'),
  row('2025-08-01', 'Lender One', 'Student loan', -200, '', 'bill', 'Checking'),
]
const live = [
  ['2026-01-02', 'Acme', 1200, 'Paycheck', '', 'income'],
  ['2026-01-10', 'Pizza Hall', -45, 'Eating Out', ''],
  ['2026-02-03', 'Pizza Hall', -15, 'Eating Out', ''],
  ['2026-02-04', 'Pizza Hall', 5, 'Eating Out', 'Refund'],
  ['2026-02-14', 'Sam', 40, 'Miscellaneous', 'For the boat'],
  ['2026-02-20', 'Card cash back', 12, 'Miscellaneous', 'Reward'],
  ['2026-03-01', 'Gas Hut', -33, 'Gas', ''],
  ['2026-03-05', 'Cut & Co', -22, 'Haircuts', ''],
].map(([date, description, amount, category, notes, type = 'expense'], i) => ({ id: `t${i}`, date, description, amount, category, notes, type, account: 'Blue Card' }))
const v = openVault(applyVaultImport(null, parseVaultFile(JSON.stringify({ app: 'premium-planner', kind: 'money-vault', rows: past, words: [{ say: ['pie'], categories: ['Eating out'] }] }))), live, TODAY)
const ask = (q) => askVault(q, v)
const big = (q) => ask(q).big

describe('questions of the Money Vault (Step 262)', () => {
  it.each([
    ['How much did I spend on eating out in 2026?', '$55.00'],
    ['pie in 2025', '$30.00'],
    ['What did I spend on travel in each of the last three years?', '$900.00'],
    ['How much did I spend in 2025?', '$1,795.00'],
    ['How much did I earn in 2025?', '$1,100.00'],
    ['How much did Acme pay me this year?', '$1,200.00'],
    ['How much did I save in 2025?', '−$695.00'],
    ['did I spend more than I earned in 2026?', '$1,142.00'],
    ['rent in 2025', '$600.00'],
    ['electricity', '$40.00'],
    ['How many times did I go to Pizza Hall?', '4 times'],
    ['When did I last get a haircut?', 'March 5, 2026'],
    ['When did I first go to Pizza Hall?', 'November 20, 2024'],
    ['Which month did I spend the most?', 'July 2025'],
    ['lowest spending month in 2026', 'February 2026'],
    ['best year', '2026'],
    ['What was my biggest purchase in 2025?', '$900.00'],
    ['Where do I spend the most?', 'Big Boat Line'],
    ['What do I spend the most on in 2026?', 'Eating out'],
    ['eating out per month in 2026', '$18.33 a month'],
    ['purchases over $500', '$1,500.00'],
    ['purchases under $20 in 2026', '$15.00'],
    ['How much did Sam pay me back?', '$40.00'],
    ['How much cash back did I get?', '$12.00'],
    ['chairs for Sam', '$25.00'],
    ['cruise', '$900.00'],
    ['How much did I put on my checking card in 2025?', '$840.00'],
    ['bills in 2025', '$840.00'],
    ['spending since July 2025', '$1,183.00'],
    ['spending from November 2024 to February 2025', '$690.00'],
    ['spending in February', '−$42.00'],
    ['eating out last 2 months', '$10.00'],
    ['Q1 2025 income', '$1,100.00'],
    ['How much did I spend in 2019?', 'No records'],
    ['gas in 2025', 'Nothing found'],
  ])('%s → %s', (q, want) => {
    expect(big(q)).toBe(want)
  })

  it('says how it read the question, and gives the rows behind it', () => {
    const a = ask('How much did I spend on eating out in 2026?')
    expect(a.read).toBe('Money spent on eating out, 2026.')
    expect(a.rows).toHaveLength(3)
    expect(a.kind).toBe('months')
    expect(ask('How much did I put on my checking card in 2025?').read).toBe('Money spent, with Checking, 2025.')
  })

  it('compares years, and says when the first one is not a whole year', () => {
    const a = ask('eating out by year')
    expect(a.bars.map((b) => [b.label, b.value])).toEqual([['2024', 20], ['2025', 30], ['2026', 55]])
    expect(a.notes.join(' ')).toMatch(/start in November 2024/)
    expect(Object.is(ask('travel by year').bars[0].value, 0)).toBe(true) // not −0
  })

  it('never uses a word without saying what became of it', () => {
    expect(ask('eating out with zebras in 2026').notes.join(' ')).toMatch(/didn’t use “zebras”/)
    expect(ask('zebras')).toEqual({ ok: false, missing: ['zebras'], near: [] })
    expect(ask('piza').near).toContain('Pizza Hall')
  })

  it.each(['', '   ', '???', '$', '(', '[a-z', '\\', '<img src=x onerror=alert(1)>', 'over', 'from to', 'last', 'top', '2025-', 'constructor', '__proto__'])('takes anything typed: %j', (q) => {
    expect(() => ask(q)).not.toThrow()
  })

  it('has an answer for a planner with no money in it', () => {
    expect(askVault('How much did I spend?', openVault(null, [], TODAY)).big).toBe('No records')
  })
})
