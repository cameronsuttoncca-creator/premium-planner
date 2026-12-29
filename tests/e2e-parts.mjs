// Runs the browser checks in parts, side by side, so the whole suite finishes sooner.
// Every step still runs exactly once (the last one, "No errors", runs in every part).
// Run with: npx vite build && node tests/e2e-parts.mjs
// (E2E_DIST and E2E_PORT pick another build folder and first port, so two runs can go on at once.)
//
// A part has to hold every step its own steps build on, in order. Each block below begins at a step
// that puts its own data in place or uses its own window, and says which part it runs in.

import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BLOCKS = [
  ['', 0], // tasks, projects, settings, backups, planner
  ['Dashboard: opens first', 1], // its own data
  ['Bills: open Finance tasks are offered', 2], // its own data; the money steps build on each other
  ['Transactions in twice (Step 186)', 1], // its own window, like the phone steps after it
  ['Desktop: no tabs or phone top bar', 2], // carries on from the money steps
  ['Books (Step 84)', 3], // books and recipes only build on each other
  ['+ New menu (Step 83)', 2], // carries on from the money steps
  ['Forms ask first (Step 207)', 3], // from here on, each step opens its own window
  ['Blank backups (Step 260)', 1], // on the part with the most time left
]

const steps = [...readFileSync('tests/e2e.mjs', 'utf8').matchAll(/^await step\((['"`])(.*)$/gm)].map((m) => m[2])
const starts = BLOCKS.map(([name]) => {
  const i = steps.findIndex((s) => s.startsWith(name))
  if (i < 0) throw new Error(`No step starts with "${name}"`)
  return i + 1
})
const parts = [0, 1, 2, 3].map((n) =>
  BLOCKS.flatMap(([, part], i) => (part === n ? [`${starts[i]}-${(starts[i + 1] ?? steps.length + 1) - 1}`] : [])).join(','),
)
const out = process.env.SCREENSHOT_DIR || 'test-results'
const copies = mkdtempSync(join(tmpdir(), 'planner-e2e-'))

const began = Date.now()
const runs = parts.map(
  (part, i) =>
    new Promise((resolve) => {
      const dist = join(copies, `dist${i}`)
      cpSync(process.env.E2E_DIST || 'dist', dist, { recursive: true })
      mkdirSync(out, { recursive: true })
      let text = ''
      const child = spawn(process.execPath, ['tests/e2e.mjs'], {
        env: { ...process.env, E2E_PART: part, E2E_PORT: String(Number(process.env.E2E_PORT || 4179) + i), E2E_DIST: dist, SCREENSHOT_DIR: out },
      })
      child.stdout.on('data', (d) => (text += d))
      child.stderr.on('data', (d) => (text += d))
      child.on('exit', (code) => {
        const [, passed = 0, failed = 0] = text.match(/(\d+) passed, (\d+) failed/) ?? []
        console.log(`Steps ${part}: ${passed} passed, ${failed} failed in ${Math.round((Date.now() - began) / 1000)}s${code && !failed ? ' (stopped early)' : ''}`)
        const problems = text.split('\n').flatMap((l, n, all) => (l.startsWith('FAIL') ? all.slice(n, n + 3) : []))
        if (code) console.log(problems.join('\n') || text.slice(-1500))
        resolve({ code, passed: Number(passed), failed: Number(failed) })
      })
    }),
)

const results = await Promise.all(runs)
rmSync(copies, { recursive: true, force: true })
const failed = results.reduce((n, r) => n + r.failed, 0)
const passed = results.reduce((n, r) => n + r.passed, 0) - (results.length - 1) // "No errors" counted once
console.log(`\n${passed} of ${steps.length} steps passed, ${failed} failed`)
process.exit(results.some((r) => r.code) || passed !== steps.length ? 1 : 0)
