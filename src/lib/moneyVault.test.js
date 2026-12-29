import { describe, expect, it } from 'vitest'
import { applyVaultImport, liveRow, normalizeVault, openVault, parseVaultFile, setVaultCategory, spendingBy, vaultCsv, vaultFigures, vaultRows, yearChange } from './moneyVault'
import { emptyData, normalizeData } from './storage'
import { mergeData } from './syncMerge'

const file = (more = {}) => ({
  app: 'premium-planner', kind: 'money-vault', version: 1, through: '2025-12-31',
  rows: [
    { id: 'a', date: '2025-11-03', name: 'Corner Cafe', category: 'Eating out', own: 'Miscellaneous', account: 'Blue Card', type: 'out', amount: -12.5, notes: 'Lunch', from: '2025 workbook, November, row 40' },
    { id: 'b', date: '2025-11-14', name: 'Acme', category: 'Paychecks', own: '', account: 'Checking', type: 'in', amount: 900, notes: '', from: '2025 workbook, November, row 41' },
    { id: 'c', date: '2025-12-01', name: 'Bayside Flats', category: 'Rent and utilities', own: '', account: 'Checking', type: 'bill', amount: -700, notes: 'Rent', from: '2025 workbook, December, row 36' },
  ],
  rules: [{ find: ['corner cafe', 'cornercafe'], name: 'Corner Cafe', category: 'Eating out' }, { find: ['acme'], type: 'in', name: 'Acme', category: 'Paychecks' }, { find: ['ride co'], note: ['airport'], category: 'Travel' }, { find: ['ride co'], name: 'Ride Co', category: 'Rides' }],
  accounts: [{ find: ['blue'], name: 'Blue Card' }],
  words: [{ say: ['flat'], categories: ['Rent and utilities'] }],
  checks: [{ month: '2025-11', ok: true, inTab: 900, outTab: 12.5, inRows: 900, outRows: 12.5 }],
  notes: ['Starts in November.'],
  ...more,
})
const read = (f = file()) => applyVaultImport(null, parseVaultFile(JSON.stringify(f)), new Date('2026-02-10T12:00:00Z'))
const tx = (id, date, description, amount, more = {}) => ({ id, date, description, amount, type: amount > 0 ? 'income' : 'expense', category: 'Miscellaneous', account: 'Blue - Bank', notes: '', ...more })
const live = [tx('1', '2026-01-05', 'CornerCafe #4', -8), tx('2', '2026-01-09', 'Acme payroll', 950, { category: 'Paycheck', account: 'Checking' }), tx('3', '2026-02-02', 'Ride Co', -30, { notes: 'Airport to home' }), tx('4', '2026-02-03', 'Ride Co', -9), tx('5', '2026-02-04', 'To savings', -100, { type: 'transfer' })]

describe('the Money Vault (Step 262)', () => {
  it('reads an import file, and says what is wrong with others', () => {
    expect(read().past.rows).toHaveLength(3)
    expect(read().past.importedAt).toBe('2026-02-10T12:00:00.000Z')
    expect(parseVaultFile('nope').error).toMatch(/could not be read/)
    expect(parseVaultFile('{"app":"premium-planner","kind":"travel"}').error).toMatch(/not a Premium Planner older years file/)
    expect(parseVaultFile(JSON.stringify(file({ rows: [] }))).error).toMatch(/no rows/)
    // A row that can't be read stops the import, so the totals can never be quietly short.
    expect(parseVaultFile(JSON.stringify(file({ rows: [...file().rows, { id: 'd', date: '2025-13-40', name: 'X', type: 'out', amount: -1 }] }))).error).toMatch(/^1 of this/)
  })

  it('is saved, comes back the same, and is not there while empty', () => {
    const data = normalizeData({ ...emptyData(), moneyVault: read() })
    expect(data.moneyVault).toEqual(read())
    expect(normalizeData(JSON.parse(JSON.stringify(data)))).toEqual(data)
    expect('moneyVault' in normalizeData(emptyData())).toBe(false)
    expect(normalizeVault({ past: { rows: 'x' }, byName: [], byRow: null })).toBe(null)
    expect(normalizeVault({ byName: JSON.parse('{"__proto__":"x","Cafe":"Gifts"}') }).byName).toEqual({ Cafe: 'Gifts' })
  })

  it("gives this year's transactions the older years' names and categories", () => {
    const rows = vaultRows(read(), live)
    expect(rows.map((r) => [r.name, r.category, r.type, r.account])).toEqual([
      ['Ride Co', 'Rides', 'out', 'Blue Card'],
      ['Ride Co', 'Travel', 'out', 'Blue Card'],
      ['Acme', 'Paychecks', 'in', 'Checking'],
      ['Corner Cafe', 'Eating out', 'out', 'Blue Card'],
      ['Bayside Flats', 'Rent and utilities', 'bill', 'Checking'],
      ['Acme', 'Paychecks', 'in', 'Checking'],
      ['Corner Cafe', 'Eating out', 'out', 'Blue Card'],
    ])
  })

  it("sorts by the planner's own category when no rule knows the name", () => {
    const cat = (t) => liveRow({ ...tx('x', '2026-01-01', 'Somewhere', -5), ...t }).category
    expect(cat({ category: 'Tolls & Parking' })).toBe('Parking and tolls')
    expect(cat({ category: 'Pets' })).toBe('Pets')
    expect(cat({})).toBe('Not sorted')
    expect(cat({ amount: 5 })).toBe('Paid back and rewards')
    expect(cat({ amount: 5, notes: 'Refund', category: 'Online Shopping' })).toBe('Shopping')
    expect(cat({ type: 'income', amount: 5, category: 'Interest' })).toBe('Interest')
    expect(liveRow({ ...tx('x', '2026-01-01', 'To savings', -5), type: 'transfer' })).toBe(null)
  })

  it('leaves out a transaction the older years already have, once for each', () => {
    const again = [tx('8', '2025-11-03', 'Corner Cafe', -12.5), tx('9', '2025-11-03', 'Corner Cafe', -12.5), tx('7', '2025-12-30', 'Late one', -4)]
    expect(vaultRows(read(), again).map((r) => r.id).sort()).toEqual(['7', '9', 'a', 'b', 'c'])
  })

  it('a category can be changed for one row or for a name, and a new file keeps that', () => {
    const row = vaultRows(read(), live).find((r) => r.id === '1')
    const one = setVaultCategory(read(), row, 'Gifts', false)
    expect(vaultRows(one, live).filter((r) => r.category === 'Gifts').map((r) => r.id)).toEqual(['1'])
    const all = setVaultCategory(one, row, 'Health', true)
    expect(vaultRows(all, live).filter((r) => r.category === 'Health').map((r) => r.id)).toEqual(['1', 'a'])
    expect(applyVaultImport(all, parseVaultFile(JSON.stringify(file()))).byName).toEqual({ 'Corner Cafe': 'Health' })
    expect(setVaultCategory(undefined, row, 'Gifts', true)).toEqual({ past: null, byName: { 'Corner Cafe': 'Gifts' }, byRow: {} })
  })

  it('adds up by month, year, category and name', () => {
    const v = openVault(read(), live, '2026-03-10')
    expect(v.months).toEqual(['2025-11', '2025-12', '2026-01', '2026-02', '2026-03'])
    expect(vaultFigures(v).months.map((m) => [m.in, m.out, m.net, m.run])).toEqual([[900, 12.5, 887.5, 887.5], [0, 700, -700, 187.5], [950, 8, 942, 1129.5], [0, 39, -39, 1090.5], [0, 0, 0, 1090.5]])
    expect(vaultFigures(v).years).toEqual([{ year: '2025', months: 2, in: 900, out: 712.5, net: 187.5 }, { year: '2026', months: 3, in: 950, out: 47, net: 903 }])
    expect(spendingBy(v, 'name', '2026')).toEqual([{ label: 'Ride Co', value: 39, times: 2 }, { label: 'Corner Cafe', value: 8, times: 1 }])
    expect(yearChange(v, '2025', '2026')[0]).toEqual({ label: 'Rent and utilities', before: 350, after: 0, value: -350 })
    // On January 1 the new year has nothing in it yet.
    expect(openVault(read(), [], '2026-01-01').latest).toBe('2025')
    expect(openVault(null, [], '2026-01-01')).toMatchObject({ rows: [], months: ['2026-01'], latest: '2026' })
  })

  it('saves every row as a spreadsheet, with nothing that could run as a formula', () => {
    const csv = vaultCsv(vaultRows(null, [tx('1', '2026-01-05', '=SUM(A1) "x"', -8)])).split('\r\n')
    expect(csv).toHaveLength(2)
    expect(csv[1]).toBe('"2026-01-05",-8,"\'=SUM(A1) ""x""","Not sorted","Miscellaneous","Blue - Bank","Expense","","Your planner"')
  })

  it('syncs: older years are one piece, and categories changed on two devices are both kept', () => {
    const base = normalizeData({ ...emptyData(), moneyVault: read() })
    const newer = applyVaultImport(base.moneyVault, parseVaultFile(JSON.stringify(file({ rows: file().rows.slice(0, 2) }))))
    const here = { ...base, moneyVault: { ...base.moneyVault, byName: { Cafe: 'Gifts' } } }
    const there = { ...base, moneyVault: { ...newer, byName: { Acme: 'Interest' } } }
    const merged = mergeData(base, here, there).data
    expect(merged.moneyVault.past).toEqual(newer.past)
    expect(merged.moneyVault.byName).toEqual({ Cafe: 'Gifts', Acme: 'Interest' })
    // Imported on one device only: the other gets it.
    expect(mergeData(emptyData(), emptyData(), { ...emptyData(), moneyVault: read() }).data.moneyVault).toEqual(read())
  })
})
