// Step 260: the night watch. Checks that the planner still works, that what's online is what's in the
// code, and that the backups in Google Drive are real ones. It only looks: it changes nothing.
//
//   npm run night-watch                       everything except the backups
//   npm run night-watch -- --backups <folder>  also looks over backup files saved in that folder
//   npm run night-watch -- --quick            leaves out the long tests
//
// What it prints is safe to share: it says how many things a backup holds, never what they are.
// NIGHT-WATCH.md says how it is run and what may be done about a problem.

import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'

const LIVE = 'https://cameronsuttoncca-creator.github.io/premium-planner/'
const args = process.argv.slice(2)
const quick = args.includes('--quick')
const at = args.indexOf('--backups')
const folder = at >= 0 ? args[at + 1] : null
if (at >= 0 && !folder) throw new Error('Say which folder the backups are in: --backups <folder>')

const results = []
const add = (state, title, detail = '') => {
  results.push({ state, title, detail })
  console.log(`${state.padEnd(11)} ${title}${detail ? `: ${detail}` : ''}`)
}
const ok = (title, detail) => add('OK', title, detail)
const problem = (title, detail) => add('PROBLEM', title, detail)
const notChecked = (title, detail) => add('NOT CHECKED', title, detail)

/** Run one check. One that breaks is a problem too, and never stops the others. */
async function check(title, work) {
  try {
    await work()
  } catch (e) {
    problem(title, String(e?.message ?? e).split('\n')[0])
  }
}
const run = (command, ...rest) =>
  new Promise((resolve) => {
    let text = ''
    const child = spawn(command, rest, { stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', (d) => (text += d))
    child.stderr.on('data', (d) => (text += d))
    child.on('error', (e) => resolve({ good: false, text: e.message }))
    child.on('close', (code) => resolve({ good: code === 0, text }))
  })
/** Fetch, with two more tries: a dropped connection isn't a broken planner. */
async function get(url) {
  for (let tries = 0; ; tries++) {
    try {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) })
      if (res.status < 500 || tries === 2) return res
    } catch (e) {
      if (tries === 2) throw new Error(`no answer (${e.cause?.code ?? e.message})`)
    }
    await new Promise((r) => setTimeout(r, 2000 * (tries + 1)))
  }
}

// ---------- The code ----------
const tests = (title, ...command) =>
  check(title, async () => {
    const r = await run('npm', ...command)
    if (r.good) ok(title, r.text.match(/Tests\s+(\d+ passed)/)?.[1] ?? '')
    else problem(title, `\n${r.text.trim().split('\n').slice(-25).join('\n')}`)
  })
const audit = check('Known security holes in libraries', async () => {
  const report = JSON.parse((await run('npm', 'audit', '--json')).text)
  if (!report.metadata) return notChecked('Known security holes in libraries', 'the list couldn’t be reached')
  const { total, ...levels } = report.metadata.vulnerabilities
  if (!total) return ok('Known security holes in libraries', 'none')
  const names = Object.keys(report.vulnerabilities).join(', ')
  problem('Known security holes in libraries', `${Object.entries(levels).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ')} (${names})`)
})

await Promise.all([tests('Code style', 'run', 'lint'), tests('Logic checks', 'test'), tests('Build', 'run', 'build'), audit])

// ---------- What's online ----------
await check('Live site', async () => {
  // Every file the app needs offline, plus the page and the offline helper's list, must be the ones just built.
  const listOf = (text) => JSON.parse(text.match(/const FILES = (\[.*?\])/)[1])
  const built = readFileSync('dist/sw.js', 'utf8')
  const res = await get(`${LIVE}sw.js`)
  if (!res.ok) return problem('Live site', `answers ${res.status}`)
  const files = ['index.html', ...listOf(built)]
  const different = []
  for (let i = 0; i < files.length; i += 8) {
    await Promise.all(
      files.slice(i, i + 8).map(async (f) => {
        const r = await get(LIVE + f)
        if (!r.ok || !Buffer.from(await r.arrayBuffer()).equals(readFileSync(join('dist', f)))) different.push(f)
      }),
    )
  }
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  if (different.length) problem('Live site', `${different.length} of ${files.length} files aren’t the ones this code makes (v${version}). Look at the last “Test and publish” run on main, and whether this is main.`)
  else ok('Live site', `v${version}, all ${files.length} files are up to date`)
})

await check('Live site in a browser', async () => {
  let chromium
  try {
    ;({ chromium } = createRequire(import.meta.url)('playwright'))
  } catch {
    return notChecked('Live site in a browser', 'Playwright isn’t installed here')
  }
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(LIVE)
    await page.getByRole('button', { name: 'Settings' }).first().waitFor({ timeout: 20_000 })
    // Then once more with no internet, the way it has to work on a ship.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await page.waitForFunction(() => caches.keys().then((k) => k.length > 0))
    await context.setOffline(true)
    await page.reload()
    await page.getByRole('button', { name: 'Settings' }).first().waitFor({ timeout: 20_000 })
    if (errors.length) problem('Live site in a browser', errors[0])
    else ok('Live site in a browser', 'opens, and opens again with no internet')
  } finally {
    await browser.close()
  }
})

await check('Sign-in and reminders service', async () => {
  const address = readFileSync('index.html', 'utf8').match(/name="sign-in-service" content="([^"]+)"/)[1]
  const res = await get(address)
  if (!res.ok) return problem('Sign-in and reminders service', `answers ${res.status}`)
  const now = await res.json()
  // The one without Claude's connector (worker.js), or the one with it (Step 266). Both are fine.
  const wanted = ['service/worker.js', 'connector/worker.js'].map((file) => Number(readFileSync(file, 'utf8').match(/^const VERSION = (\d+)/m)[1]))
  if (!now.ready) problem('Sign-in and reminders service', 'is missing a setting')
  else if (now.reminders !== 'ready') problem('Sign-in and reminders service', `reminders say “${now.reminders}”`)
  else if (!wanted.includes(now.version)) problem('Sign-in and reminders service', `runs version ${now.version}, the code is version ${wanted.join(' or ')}`)
  else ok('Sign-in and reminders service', `version ${now.version}, reminders ready${now.claude ? `, Claude’s connector ${now.claude}` : ''}`)
})

// ---------- Backups ----------
if (!folder) notChecked('Backups in Google Drive', 'no folder was given')
else
  await check('Backups in Google Drive', async () => {
    // Read by the app's own code, so a backup that passes is one the app can restore.
    const cacheDir = mkdtempSync(join(tmpdir(), 'night-watch-'))
    const vite = await createServer({ cacheDir, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
    try {
      const { checkBackups } = await vite.ssrLoadModule('/src/lib/backupHealth.js')
      const files = readdirSync(folder).filter((f) => f.endsWith('.json')).map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8') }))
      const { files: read, problems, notes } = checkBackups(files)
      for (const f of read) {
        const inside = Object.entries(f.inside ?? {}).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`)
        console.log(`            ${f.savedAt?.slice(0, 16).replace('T', ' ') ?? 'no date'} UTC, ${f.state}${f.state === 'good' ? `: ${inside.join(', ')}` : ''}`)
      }
      if (problems.length) problem('Backups in Google Drive', problems.join(' '))
      else ok('Backups in Google Drive', `the newest of ${read.length} is full and can be restored`)
      for (const n of notes) console.log(`            ${n}`)
    } finally {
      await vite.close()
      rmSync(cacheDir, { recursive: true, force: true })
    }
  })

// Last, on their own: they use the whole computer, and anything else running makes them unreliable.
if (quick) notChecked('Browser checks', 'left out with --quick')
else await tests('Browser checks', 'run', 'test:e2e:parts')

const count = (state) => results.filter((r) => r.state === state).length
console.log(`\n${count('OK')} fine, ${count('PROBLEM')} to look at, ${count('NOT CHECKED')} not checked.`)
process.exit(count('PROBLEM') ? 1 : 0)
