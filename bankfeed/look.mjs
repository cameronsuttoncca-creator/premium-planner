// npm run bankfeed:look   makes one page to step through the made-up bank's twelve days. See README.md.
import { readFileSync, writeFileSync } from 'node:fs'
import { argv } from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const outDir = here('../node_modules/.cache/bankfeed-look')
await build({ configFile: false, logLevel: 'error', build: { ssr: here('./story.js'), outDir, emptyOutDir: true, copyPublicDir: false } })
const { runStory } = await import(pathToFileURL(`${outDir}/story.js`).href)

const days = runStory().map(({ day, report, news, you, budget, balances }) => ({
  day, news, you, balances,
  problems: report.problems,
  bank: report.rows.map((r) => ({ id: r.bankId, account: budget.bankFeed.links[r.bankAccount].account, date: r.date, text: r.description, amount: r.amount, pending: r.pending })),
  mine: budget.transactions.filter((t) => t.date >= '2027-03-01').map((t) => ({ id: t.id, account: t.account, date: t.date, name: t.description, category: t.category, amount: t.amount, type: t.type, pending: Boolean(t.pending), typed: t.origin !== 'bank', bankId: t.bankId ?? null })),
}))
const out = argv[2] ?? `${outDir}/bank-feed.html`
writeFileSync(out, readFileSync(here('./look.html'), 'utf8').replace('/*DAYS*/[]', () => JSON.stringify(days).replaceAll('<', '\\u003c')))
console.log(out)
