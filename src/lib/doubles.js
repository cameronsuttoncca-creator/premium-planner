// Transactions that are in twice (Step 186).
//
// Each read of the spreadsheet used to give its rows new random ids. When two devices (or tabs) read it
// before syncing, the merge saw two different sets and kept both, so every row was there twice. Rows now
// get their id from what they say (sheetIds), so the same row is the same transaction everywhere.
// findDoubles spots a list that was doubled before this, and removeDoubles takes the extra copies out.

/** A short number for a text (cyrb53): the same text always gives the same one. */
function hashOf(text) {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    a = Math.imul(a ^ ch, 2654435761)
    b = Math.imul(b ^ ch, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

const says = (t) => JSON.stringify([t.date, t.type, t.amount, t.description ?? '', t.category ?? '', t.account ?? '', t.notes ?? '', t.toAccount ?? ''])

/** Rows read from the spreadsheet, each with an id made from what it says. Two rows that say the same are 0 and 1. */
export function sheetIds(rows) {
  const seen = new Map()
  return rows.map((t) => {
    const h = hashOf(says(t))
    const n = seen.get(h) ?? 0
    seen.set(h, n + 1)
    return { ...t, id: `sheet-${h}-${n}` }
  })
}

const fromSheet = (t) => !t.origin || t.origin === 'sheet'

function groupsOf(transactions) {
  const groups = new Map()
  for (const t of transactions) {
    if (!fromSheet(t)) continue
    const k = says(t)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(t)
  }
  return [...groups.values()]
}

/**
 * Was the spreadsheet's whole list copied more than once? Null when it wasn't: a few rows that happen to
 * be alike (two coffees on one day) are never touched. Otherwise { times, extra: [transactions to take
 * out], from, to, unsure }. Real repeats stay: 4 alike in a doubled list become 2. `unsure` counts rows
 * on the same day for the same amount that no longer say the same, because one copy was changed since.
 */
export function findDoubles(transactions) {
  const groups = groupsOf(transactions)
  const several = groups.filter((g) => g.length > 1)
  if (several.length < 5 || several.length < groups.length * 0.6) return null
  // How many copies most rows have.
  const count = new Map()
  for (const g of several) count.set(g.length, (count.get(g.length) ?? 0) + 1)
  const times = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
  // Keep the first ids in order, not the first in the list, so two devices cleaning up keep the same ones.
  const extra = several.flatMap((g) => [...g].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(Math.ceil(g.length / times)))
  if (!extra.length) return null
  const singles = new Map()
  for (const [t] of groups.filter((g) => g.length === 1)) {
    const k = `${t.date} ${t.amount}`
    singles.set(k, (singles.get(k) ?? 0) + 1)
  }
  const dates = extra.map((t) => t.date).sort()
  return { times, extra, from: dates[0], to: dates.at(-1), unsure: [...singles.values()].filter((n) => n > 1).length }
}

/** The budget without the extra copies. Worked out afresh, so it's safe to press twice. */
export function removeDoubles(budget) {
  const found = findDoubles(budget.transactions)
  if (!found) return budget
  const out = new Set(found.extra.map((t) => t.id))
  return { ...budget, transactions: budget.transactions.filter((t) => !out.has(t.id)) }
}
