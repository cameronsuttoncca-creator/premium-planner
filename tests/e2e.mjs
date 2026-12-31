// End-to-end test: opens the real app in a browser and clicks through it
// like a person would. Run with: npm run build && npm run test:e2e
// (Needs Playwright installed; used during development.)

import { claudeStream } from './claudeStream.mjs'
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const PORT = Number(process.env.E2E_PORT) || 4179
// Always a copy: some steps change its files, and the real sign-in service's address is taken out (Step 192),
// so these checks only ever talk to a pretend Google. Parts that run at the same time make their own copy.
const COPY = process.env.E2E_DIST ? null : mkdtempSync(join(tmpdir(), 'planner-e2e-'))
if (COPY) cpSync('dist', COPY, { recursive: true })
const DIST = COPY ?? process.env.E2E_DIST
const builtPage = readFileSync(join(DIST, 'index.html'), 'utf8')
if (!/name="sign-in-service" content="(https:[^"]+)?"/.test(builtPage)) throw new Error('index.html has no sign-in-service line')
// The pretend service stands in for the real one in the content policy too; the rest of the policy is the real one.
const realService = builtPage.match(/name="sign-in-service" content="(https:\/\/[^"/]+)/)?.[1]
const testPage = builtPage.replace(/(name="sign-in-service" content=")[^"]*"/, '$1"')
writeFileSync(join(DIST, 'index.html'), realService ? testPage.replaceAll(realService, 'https://sign-in.test') : testPage)
// E2E_PART="1-80,233-248" runs only those steps (tests/e2e-parts.mjs runs all the parts side by side).
const PART = (process.env.E2E_PART || '1-9999').split(',').map((r) => r.split('-').map(Number))
let stepNumber = 0
const URL = `http://localhost:${PORT}/`
const OUT = process.env.SCREENSHOT_DIR || 'test-results'
mkdirSync(OUT, { recursive: true })

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', DIST, '--port', String(PORT), '--strictPort'], { stdio: 'pipe' })
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => d.toString().includes(String(PORT)) && resolve())
  server.on('exit', () => reject(new Error('preview server failed')))
  setTimeout(() => reject(new Error('preview server timeout')), 20000)
})

const pad = (n) => String(n).padStart(2, '0')
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const plus = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return key(d)
}

const results = []
async function step(name, fn) {
  stepNumber += 1
  if (!PART.some(([from, to]) => stepNumber >= from && stepNumber <= to) && !name.startsWith('No errors in')) return
  let timer
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Step took longer than 30 seconds')), 30000)
      }),
    ])
    results.push(`PASS  ${name}`)
  } catch (e) {
    results.push(`FAIL  ${name}\n      ${process.env.VERBOSE ? e.message.split('\n').slice(0, 8).join(' | ') : e.message.split('\n')[0]}${e.stack?.includes('e2e.mjs:') ? ` (${e.stack.match(/e2e\.mjs:\d+/g).slice(0, 3).join(' < ')})` : ''}`)
    // A failed phone check must not leave the later computer checks at phone size.
    await page.setViewportSize({ width: 1280, height: 820 }).catch(() => {})
  } finally {
    clearTimeout(timer)
  }
  if (process.env.VERBOSE) console.log(results.at(-1))
}

const browser = await chromium.launch()
// JARVIS speaks first when something is worth it (Step 283), which would get in the way of steps about something else.
// The step about that turns it on.
const newContext = browser.newContext.bind(browser)
browser.newContext = async (options) => {
  const own = await newContext(options)
  await own.addInitScript(() => {
    try {
      localStorage.getItem('premium-planner:jarvis') ?? localStorage.setItem('premium-planner:jarvis', '{"nudge":"off","wit":"proper"}')
    } catch {
      // Some steps try a browser that blocks storage.
    }
  })
  return own
}
const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, acceptDownloads: true, reducedMotion: 'reduce', deviceScaleFactor: 2, serviceWorkers: 'block' })
const page = await context.newPage()
page.setDefaultTimeout(8000)
// Step 181: closing something takes its step off the browser's history a moment later. A reload in that
// same moment would be cancelled, which only a script is quick enough to do, so wait it out.
function patientReload(pg) {
  const reloadNow = pg.reload.bind(pg)
  pg.reload = async (options) => {
    await pg.waitForTimeout(60)
    return reloadNow(options)
  }
}
patientReload(page)
// Step 183: going between computer and phone size swaps the layout a moment after the window changes.
// Looking for a button in that moment can miss it, so let the page draw the new layout first.
function patientResize(pg) {
  const resize = pg.setViewportSize.bind(pg)
  pg.setViewportSize = async (size) => {
    await resize(size)
    await pg.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 50)))))
  }
}
patientResize(page)
// Book covers (Step 90) come from Open Library; the checks never reach the internet.
await context.route(/openlibrary\.org/, (route) => route.abort().catch(() => {}))
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
// (The pretend Google Sheets answers "not found" on purpose in some tests, and book covers that
// aren't found are expected (Step 90); the browser logs those.)
page.on('console', (m) => m.type() === 'error' && !m.location().url.includes('sheets.googleapis.com') && !m.location().url.includes('/calendar/v3/') && !m.location().url.includes('openlibrary.org') && errors.push(m.text()))

const tasks = () => page.getByTestId('task')
const taskByTitle = (t) => tasks().filter({ hasText: t })

// Step 201: every page is reached from the sidebar. A page that shares its sidebar entry with
// others (Bills & income, Net worth, Today, Calendar, Travel) is one more click, on the tabs at the top of the page.
// The names the steps use are the pages' own names; this says where each one sits now.
const NAV_ROUTES = {
  Dashboard: ['Home'],
  'Wealth overview': ['Overview'],
  Overview: ['Overview'],
  Bills: ['Bills & income', 'Bills'],
  Paychecks: ['Bills & income', 'Paychecks'],
  'Net worth & accounts': ['Net worth', 'Accounts'],
  'Net worth': ['Net worth', 'Accounts'],
  'Savings & goals': ['Net worth', 'Goals'],
  Savings: ['Net worth', 'Goals'],
  Debt: ['Net worth', 'Debt'],
  Investments: ['Net worth', 'Investments'],
  'Card Guide': ['Cards'],
  'Card plan': ['Cards', 'Card plan'],
  'Monthly Report': ['Reports'],
  'Money Vault': ['Reports', 'Money Vault'], 'Month close': ['Reports', 'Month close'],
  Today: ['Today', 'To do'],
  Completed: ['Today', 'Done'],
  Planner: ['Calendar', 'Calendar'],
  Upcoming: ['Calendar', 'Agenda'],
  'Important Dates': ['Calendar', 'Dates'],
  'Habits & Routines': ['Habits'],
  Travel: ['Travel', 'Travel'],
  'Bucket List': ['Travel', 'Someday'],
}
// In the Heirloom (Step 242) there is no sidebar: a page is opened by its number.
const BOOK_NUMBERS = { Home: 1, Dashboard: 1, Today: 101, 'To do': 101, Calendar: 105, Planner: 105, Upcoming: 107, 'Important Dates': 108, Completed: 109, Projects: 201, Habits: 202, 'Habits & Routines': 202, Notes: 204, 'Wealth overview': 301, Overview: 301, Budget: 302, Transactions: 303, Bills: 304, Paychecks: 305, 'Net worth': 306, 'Net worth & accounts': 306, Savings: 307, 'Savings & goals': 307, Debt: 308, Investments: 309, 'Card Guide': 310, 'Monthly Report': 311, 'Money Vault': 313, 'Month close': 315, 'Card plan': 317, Travel: 401, 'Bucket List': 406, Books: 501, Recipes: 601, Health: 701, 'Air Force': 801, 'Year in review': 901, Settings: 990 }
async function openBook(pg = page) {
  await pg.locator('.hb-jump').waitFor({ state: 'attached' }) // hidden while the cover is shut
  if (await pg.getByTestId('heirloom-cover').count()) await pg.getByTestId('heirloom-cover').click()
  await pg.getByTestId('heirloom-cover').waitFor({ state: 'detached' })
}
async function bookPage(n, pg = page) {
  await openBook(pg)
  await pg.locator('.hb-jump input').fill(String(n))
  await pg.locator('.hb-jump input').press('Enter')
  await pg.locator('.hb-turn').waitFor({ state: 'detached' }) // the leaf has turned
}
// Nothing scrolls in the Heirloom (Step 247). What doesn't fit is folded into a sticky note at the foot of its page, is
// in the note on a long list (Step 250); this opens it.
async function show(which) {
  const what = which.first() // while a note is open, a still picture of the page lies behind it with the same words
  await what.waitFor({ state: 'attached' })
  // Asked again until it stays: a page is fitted once more a moment after its size or something on it changes.
  let calm = 0
  for (let i = 0; i < 60 && calm < 2; i++) {
    const seen = await what.evaluate((el) => {
      el.dispatchEvent(new CustomEvent('book:show', { bubbles: true }))
      return new Promise((r) => setTimeout(() => {
        const main = document.querySelector('.main').getBoundingClientRect()
        const b = el.getBoundingClientRect()
        r(b.height > 0 && b.top >= main.top - 1 && b.top < main.bottom)
      }, 80))
    })
    calm = seen ? calm + 1 : 0
  }
  await what.waitFor()
  return what
}
/** What still scrolls in the open book: there should be nothing. */
const scrolls = () => {
  const main = document.querySelector('.main')
  const long = [...main.querySelectorAll('*')].filter((el) => {
    const s = getComputedStyle(el)
    return el.tagName !== 'TEXTAREA' && ((/auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 2) || (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 2))
  })
  const over = main.getBoundingClientRect()
  const held = (el) => el !== main && (el.style.clipPath || held(el.parentElement)) // on a paper that is itself cut at the leaf
  const cut = [...main.querySelectorAll('*')].filter((el) => {
    if (!el.matches('button, input, select, img') && ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false
    const r = el.getBoundingClientRect()
    // (What is folded away in a closed `details` has a size, though nothing of it is seen.)
    return r.height > 1 && el.checkVisibility() && !held(el) && !el.closest('[aria-hidden="true"], .visually-hidden, svg') && r.bottom > over.bottom + 1
  })
  return [...long, ...cut].map((el) => String(el.className || el.tagName))
}
async function nothingScrolls(name) {
  let found
  // The pages are fitted again a moment after the window or something on them changes.
  for (let i = 0; i < 20 && (found = await page.evaluate(scrolls)).length; i++) await page.waitForTimeout(100)
  assert.equal(found.length, 0, `${name}: nothing scrolls (${found.slice(0, 4)})`)
}
async function nav(name, pg = page) {
  const [side, tab] = NAV_ROUTES[name] ?? [name]
  await pg.locator('.sidenav-nav, .hb-jump').first().waitFor({ state: 'attached' }) // after a reload it may not be drawn yet
  if (await pg.locator('.hb-jump').count()) return bookPage(BOOK_NUMBERS[name], pg)
  if (side === 'Settings') return pg.locator('.sidenav .nav-settings').click()
  await pg.locator('.sidenav-nav .nav-item:not(.nav-project)').filter({ has: pg.locator('.nav-label', { hasText: new RegExp(`^${side.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first().click()
  if (tab) await pg.locator('.section-tabs .section-tab').filter({ has: pg.locator('.tab-label', { hasText: new RegExp(`^(${tab})$`) }) }).click()
}

// The colour a design token (a CSS variable in src/index.css or src/styles/nav.css) stands for right now, the way the browser reports colours.
const token = (name, pg = page) =>
  pg.evaluate((n) => {
    const el = document.createElement('i')
    el.style.backgroundColor = `var(${n})`
    document.body.append(el)
    const c = getComputedStyle(el).backgroundColor
    el.remove()
    return c
  }, name)
// How light a colour is, 0 (black) to 255 (white).
const lightness = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
// The sidebar entry that is marked as the page you are on (a project's own row is marked too, so those are left out).
const sideOn = (pg = page) => pg.locator('.sidenav .nav-item.is-active:not(.nav-project) .nav-label')
// The row of tabs at the top of a page that shares its sidebar entry.
const pageTabLabels = (pg = page) => pg.locator('.section-tabs .section-tab .tab-label').allTextContents()
const pageTabOn = (pg = page) => pg.locator('.section-tabs .section-tab.is-active .tab-label')

// On a computer a new task is a small pop-up (Title, Date, Project, Priority); the other fields
// (time, duration, repeat, category, status, subtasks, notes) are behind "More options". This opens them if they are closed.
async function moreOptions(pg = page) {
  const more = pg.getByRole('dialog').getByRole('button', { name: /More options/ })
  if ((await more.count()) && (await more.getAttribute('aria-expanded')) !== 'true') await more.click()
}

/** Close a form with something typed in it: it asks first (Step 207). */
async function discardForm(pg = page) {
  await pg.keyboard.press('Escape')
  await pg.getByTestId('modal-ask').getByRole('button', { name: 'Discard' }).click()
}

async function addTask({ title, due, priority, category, notes }) {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').fill(title)
  if (due !== undefined) {
    if (due === '') await page.getByRole('button', { name: 'Clear' }).click()
    else await page.locator('input[type=date]').fill(due)
  }
  if (priority) await page.locator('.segment', { hasText: priority }).click()
  if (category || notes) await moreOptions()
  if (category) await page.getByLabel('Category', { exact: true }).selectOption({ label: category })
  if (notes) await page.getByPlaceholder('Optional details').fill(notes)
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
}

await page.goto(URL)

await step('App opens on Home with a greeting; the Overview is first under Wealth', async () => {
  await page.getByRole('heading', { level: 1 }).waitFor()
  // Step 154: the app opens on Home: three rooms (Wealth, Planner, Life) and the next 7 days.
  assert.match(await page.getByRole('heading', { level: 1 }).textContent(), /^Good (morning|afternoon|evening)\.$/)
  assert.equal(await page.locator('.sidenav-nav .nav-item.is-active').textContent(), 'Home')
  assert.equal(await page.getByRole('navigation', { name: 'Main' }).locator('.nav-item').first().textContent(), 'Home')
  assert.equal(await page.locator('.section-tabs').count(), 0, 'Home has no tabs')
  assert.deepEqual(await page.locator('.hr-room').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label'))), ['Wealth', 'Planner', 'Life'])
  assert.equal(await page.getByTestId('home-day').count(), 7, 'the next 7 days')
  assert.match(await page.getByTestId('home-room-planner').textContent(), /Nothing due today.*No tasks due today/)
  assert.equal(await page.getByRole('button', { name: 'Edit Dashboard' }).count(), 0, 'every panel shows on a computer')
  await page.screenshot({ path: `${OUT}/01-empty-dashboard.png` })
  // Step 155: the Wealth overview (OV1), first under Wealth in the sidebar, with the date in its eyebrow line.
  await nav('Wealth overview')
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Where you stand')
  assert.match(await page.locator('.wo-eyebrow').textContent(), /^Wealth · Overview · \w+day, \w+ \d+$/)
  assert.equal(await page.locator('[role=group][aria-label="Wealth"]').locator('.nav-item').first().textContent(), 'Overview')
  assert.equal(await sideOn().textContent(), 'Overview')
  await nav('Today')
  assert.deepEqual(await pageTabLabels(), ['To do', 'Done'], 'Today and Completed share one sidebar entry')
  await page.screenshot({ path: `${OUT}/01-empty-today.png` })
})

await step('Empty title is rejected with a message', async () => {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await page.getByText('Please give the task a title.').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog').count(), 0)
})

await step('Add tasks with all details (today defaults to today)', async () => {
  await addTask({ title: 'Run 2 miles', priority: 'High', category: 'Air Force Prep', notes: 'Track pace' })
  await addTask({ title: 'Pay music streaming', category: 'Finance' })
  await addTask({ title: 'Read chapter 4', priority: 'Low', category: 'Education' })
  assert.equal(await tasks().count(), 3)
  // high priority sorts first
  assert.match(await tasks().first().textContent(), /Run 2 miles/)
  assert.match(await taskByTitle('Run 2 miles').textContent(), /Air Force Prep/)
})

await step('Overdue, upcoming and undated tasks go to the right place', async () => {
  await addTask({ title: 'Renew registration', due: plus(-3), priority: 'High' })
  await addTask({ title: 'Call recruiter', due: plus(1) })
  await addTask({ title: 'Book dentist', due: plus(4), category: 'Health & Fitness' })
  await addTask({ title: 'Plan summer trip', due: plus(30) })
  await addTask({ title: 'Someday idea', due: '' })
  const overdue = await page.getByTestId('task').filter({ hasText: 'Renew registration' }).first().textContent()
  assert.match(overdue, /3 days overdue/)
  assert.match(await page.getByTestId('today-list').locator('[data-testid=task]').first().textContent(), /Renew registration/, 'late tasks come first')
  assert.equal(await tasks().count(), 4) // 3 today + 1 overdue
  assert.match(await page.locator('.nav-item', { hasText: 'Today' }).textContent(), /4/)
})

await step('Complete a task: moves to Completed today and updates progress', async () => {
  await page.getByRole('button', { name: 'Mark "Pay music streaming" as done' }).click()
  assert.match(await page.getByTestId('task').filter({ hasText: 'Pay music streaming' }).getAttribute('data-group'), /done/)
  // Step 169: the Today strip shows what's left, out of how many, and how many are done.
  assert.equal(await page.getByTestId('stat-left').locator('b').textContent(), '3')
  assert.equal(await page.getByTestId('stat-left').locator('small').textContent(), 'of 4 · 1 done')
  assert.match(await page.getByTestId('today-headline').textContent(), /^Good (morning|afternoon|evening)(, .+)? · 3 things today$/)
  await page.screenshot({ path: `${OUT}/02-today-with-tasks.png` })
})

await step('Un-complete a task', async () => {
  await page.getByRole('button', { name: 'Mark "Pay music streaming" as not done' }).click()
  assert.equal(await page.getByTestId('stat-left').locator('small').textContent(), 'of 4 · 0 done')
  await page.getByRole('button', { name: 'Mark "Pay music streaming" as done' }).click()
})

await step('Edit a task (click title, change fields, save)', async () => {
  await taskByTitle('Read chapter 4').locator('.task-body').click()
  const dialog = page.getByRole('dialog')
  assert.equal(await dialog.getByPlaceholder('What needs to get done?').inputValue(), 'Read chapter 4')
  await dialog.getByPlaceholder('What needs to get done?').fill('Read chapter 5')
  await dialog.locator('.segment', { hasText: 'Medium' }).click()
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  assert.equal(await taskByTitle('Read chapter 5').count(), 1)
  assert.equal(await taskByTitle('Read chapter 4').count(), 0)
  assert.match(await taskByTitle('Read chapter 5').textContent(), /Medium/)
})

await step('Edit: moving a due date to the future moves it to Upcoming', async () => {
  await page.getByRole('button', { name: 'Edit "Read chapter 5"' }).click({ force: true })
  await page.getByRole('dialog').locator('input[type=date]').fill(plus(2))
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  assert.equal(await taskByTitle('Read chapter 5').count(), 0)
})

await step('Cancel edit discards changes', async () => {
  await taskByTitle('Run 2 miles').locator('.task-body').click()
  await page.getByPlaceholder('What needs to get done?').fill('CHANGED')
  await page.getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await taskByTitle('Run 2 miles').count(), 1)
})

await step('Subtasks: add steps in the form (Enter adds a step, does not save the form)', async () => {
  await taskByTitle('Run 2 miles').locator('.task-body').click()
  const dialog = page.getByRole('dialog')
  const newStep = dialog.getByLabel('New step')
  await newStep.fill('Stretch')
  await newStep.press('Enter')
  assert.equal(await dialog.count(), 1, 'form should stay open after Enter')
  await newStep.fill('Warm up')
  await newStep.press('Enter')
  await newStep.fill('Cool down') // typed but not added with Enter: should still be saved
  await page.screenshot({ path: `${OUT}/08-subtask-form.png` })
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  assert.match(await taskByTitle('Run 2 miles').textContent(), /0\/3/)
})

await step('Subtasks: expand and tick a step right from the list', async () => {
  await page.getByRole('button', { name: 'Show steps for "Run 2 miles"' }).click()
  await page.getByRole('button', { name: 'Mark step "Stretch" as done' }).click()
  assert.match(await taskByTitle('Run 2 miles').textContent(), /1\/3/)
  await page.screenshot({ path: `${OUT}/09-subtasks-expanded.png` })
  await page.getByRole('button', { name: 'Mark step "Stretch" as not done' }).click()
  assert.match(await taskByTitle('Run 2 miles').textContent(), /0\/3/)
  await page.getByRole('button', { name: 'Mark step "Stretch" as done' }).click()
})

await step('Subtasks: Cancel discards step edits', async () => {
  await taskByTitle('Run 2 miles').locator('.task-body').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Remove step "Cool down"' }).click()
  await dialog.getByLabel('Step 2').fill('CHANGED')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  const text = await taskByTitle('Run 2 miles').textContent()
  assert.match(text, /1\/3/)
  assert.match(text, /Warm up/)
})

await step('Subtasks: rename and remove steps, then save', async () => {
  await taskByTitle('Run 2 miles').locator('.task-body').click()
  const dialog = page.getByRole('dialog')
  assert.equal(await dialog.getByLabel('Step 1').inputValue(), 'Stretch')
  await dialog.getByRole('button', { name: 'Remove step "Cool down"' }).click()
  await dialog.getByLabel('Step 2').fill('Warm up 5 min')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  const text = await taskByTitle('Run 2 miles').textContent()
  assert.match(text, /1\/2/)
  assert.match(text, /Warm up 5 min/)
  assert.doesNotMatch(text, /Cool down/)
})

await step('Categories: all 11 are offered', async () => {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await moreOptions()
  const labels = await page.getByLabel('Category', { exact: true }).locator('option').allTextContents()
  assert.deepEqual(labels, ['Personal', 'Work', 'Education', 'Health & Fitness', 'Finance', 'Household', 'Errands', 'Travel', 'Administrative', 'Air Force Prep', 'Other'])
  await page.keyboard.press('Escape')
})

await step('Upcoming (Step 78): a countdown grouped This week / Next week / Later, with No due date and Waiting on the side', async () => {
  await nav('Upcoming')
  // Step 170 (UP1): the computer headline counts the open tasks ahead.
  assert.match(await page.getByTestId('upcoming-headline').textContent(), /^\d+ open tasks? ahead$/)
  // Which group a date falls in depends on today's weekday (weeks start on Sunday, Step 247).
  const groupOf = (n) => {
    const toSaturday = 6 - new Date().getDay()
    return n <= toSaturday ? 'week' : n <= toSaturday + 7 ? 'next' : 'later'
  }
  for (const [title, n] of [['Call recruiter', 1], ['Read chapter 5', 2], ['Book dentist', 4], ['Plan summer trip', 30]]) {
    assert.match(await page.getByTestId(`upcoming-${groupOf(n)}`).textContent(), new RegExp(title), title)
    assert.equal(await taskByTitle(title).getByTestId('countdown').locator('.countdown-num').textContent(), `${n}${n === 1 ? 'day' : 'days'}`, title)
  }
  // Headings in order, only the groups that have tasks.
  const heads = await page.getByTestId('countdown-list').locator('.section-title').allTextContents()
  const expected = ['week', 'next', 'later'].filter((g) => [1, 2, 4, 30].some((n) => groupOf(n) === g))
  assert.deepEqual(heads.map((h) => h.replace(/\d+$/, '')), expected.map((g) => ({ week: 'This week', next: 'Next week', later: 'Later' })[g]))
  // Rows are in date order.
  const titles = await page.getByTestId('countdown-list').locator('.task-title').allTextContents()
  assert.ok(titles.indexOf('Call recruiter') < titles.indexOf('Read chapter 5') && titles.indexOf('Read chapter 5') < titles.indexOf('Book dentist'))
  // No due date sits in its own card; nothing is waiting yet.
  assert.match(await page.getByTestId('upcoming-nodate').textContent(), /Someday idea/)
  assert.equal(await page.getByTestId('countdown-list').getByText('Someday idea').count(), 0)
  assert.match(await page.getByTestId('upcoming-waiting').textContent(), /Waiting on others0Nothing is waiting/)
  await page.screenshot({ path: `${OUT}/03-upcoming.png` })
})

await step('Upcoming (Step 78): urgent cards for High / Critical, the Waiting card, and a date opens the Planner', async () => {
  assert.equal(await page.getByTestId('urgent-cards').count(), 0, 'no High or Critical tasks yet')
  await taskByTitle('Book dentist').locator('.task-body').click()
  await page.getByRole('dialog').locator('.segment', { hasText: 'High' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  const card = page.getByTestId('urgent-card')
  assert.equal(await card.count(), 1)
  assert.match(await card.textContent(), /^Next up · HighBook dentist\w+, \w+ \d+(, \d{4})? · in 4 days · Health & FitnessDone$/)
  assert.match(await card.getAttribute('class'), /is-first/)
  // Mark it Waiting: it shows in the Waiting card too, and clicking it opens the task.
  await page.getByRole('button', { name: /(Status of|Change status of) "Book dentist"/ }).click({ force: true })
  await page.getByRole('menuitemradio', { name: 'Waiting' }).click()
  const waiting = page.getByTestId('upcoming-waiting')
  assert.match(await waiting.textContent(), /Waiting on others1Book dentist/)
  await waiting.getByTestId('waiting-item').click()
  assert.equal(await page.getByRole('dialog').getByPlaceholder('What needs to get done?').inputValue(), 'Book dentist')
  await page.getByRole('dialog').locator('.segment', { hasText: 'Medium' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('button', { name: /(Status of|Change status of) "Book dentist"/ }).click({ force: true })
  await page.getByRole('menuitemradio', { name: 'Not started' }).click()
  assert.equal(await page.getByTestId('urgent-cards').count(), 0)
  // Step 170: the side cards sit beside the countdown at 1280px and 1600px.
  const side = await page.getByTestId('upcoming-nodate').boundingBox()
  const list = await page.getByTestId('countdown-list').boundingBox()
  assert.ok(side.x >= list.x + list.width, 'side cards beside the list at 1280px')
  await page.setViewportSize({ width: 1600, height: 900 })
  const side2 = await page.getByTestId('upcoming-nodate').boundingBox()
  const list2 = await page.getByTestId('countdown-list').boundingBox()
  assert.ok(side2.x >= list2.x + list2.width, 'side cards beside the list at 1600px')
  await page.screenshot({ path: `${OUT}/95-upcoming-wide.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
  // The date next to a countdown opens that day in the Planner.
  await taskByTitle('Call recruiter').locator('.countdown-date').click()
  await page.locator(`section.day-col[data-day="${plus(1)}"]`).waitFor()
  await nav('Upcoming')
})

await step('Add from Upcoming defaults to tomorrow', async () => {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  assert.equal(await page.locator('input[type=date]').inputValue(), plus(1))
  await page.screenshot({ path: `${OUT}/04-add-task-form.png` })
  await page.keyboard.press('Escape')
})

const noDateRow = (t) => page.getByTestId('nodate-row').filter({ hasText: t })

await step('Delete asks for confirmation; Cancel keeps the task', async () => {
  // Batch 3 (UP1): an undated task is a two-line row; opening it gives the full form with Delete.
  await noDateRow('Someday idea').locator('.nodate-body').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByText('"Someday idea" will be deleted. You can get it back from Settings → Trash for 30 days.').waitFor()
  await page.screenshot({ path: `${OUT}/05-delete-confirm.png` })
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await noDateRow('Someday idea').count(), 1)
})

await step('Delete after confirming removes the task', async () => {
  await noDateRow('Someday idea').locator('.nodate-body').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await noDateRow('Someday idea').count(), 0)
})

const savedEarly = async () => {
  await page.waitForFunction(() => window.premiumPlannerStore)
  return page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))
}

await step('Upcoming (Batch 3, UP1): undated tasks are two-line rows with "+ Date", and "Give them dates" dates several at once', async () => {
  await addTask({ title: 'Test undated one', due: '' })
  await addTask({ title: 'Test undated two', due: '' })
  const card = page.getByTestId('upcoming-nodate')
  assert.match(await noDateRow('Test undated one').textContent(), /Test undated one.*\+ Date/)
  await page.screenshot({ path: `${OUT}/140-nodate.png` })
  // Quick date on one row.
  await noDateRow('Test undated one').getByRole('button', { name: 'Add a date to Test undated one' }).click()
  await noDateRow('Test undated one').getByLabel('Date for Test undated one').fill(plus(3))
  await noDateRow('Test undated one').waitFor({ state: 'detached' })
  assert.equal((await savedEarly()).tasks.find((t) => t.title === 'Test undated one').dueDate, plus(3))
  assert.equal(await page.getByTestId('countdown-list').getByText('Test undated one').count(), 1)
  // Give them dates: only boxes you fill are saved.
  await addTask({ title: 'Test undated three', due: '' })
  await card.getByRole('button', { name: 'Give them dates' }).click()
  const all = page.getByTestId('nodate-all')
  await all.getByLabel('Date for Test undated two').fill(plus(5))
  await all.getByRole('button', { name: 'Save 1 date' }).click()
  await all.waitFor({ state: 'detached' })
  const saved = (await savedEarly()).tasks
  assert.equal(saved.find((t) => t.title === 'Test undated two').dueDate, plus(5))
  assert.equal(saved.find((t) => t.title === 'Test undated three').dueDate ?? null, null)
  // Tidy up so later checks see the same tasks as before.
  for (const t of ['Test undated one', 'Test undated two']) {
    await page.getByRole('button', { name: `Delete "${t}"` }).click({ force: true })
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
  await noDateRow('Test undated three').locator('.nodate-body').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await page.getByTestId('nodate-row').count(), 0)
})

await step('Delete from inside the edit form', async () => {
  await taskByTitle('Plan summer trip').locator('.task-body').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  assert.equal(await taskByTitle('Plan summer trip').count(), 0)
})


// Step 206: on a phone, tap the section in the bottom bar, then the page in the row of buttons under the
// title, then (for pages kept together) its tab. Settings is the gear on Home.
const PHONE_PAGE = {
  'Wealth overview': ['Wealth', 'Overview'], Budget: ['Wealth', 'Budget'], Transactions: ['Wealth', 'Transactions'], Bills: ['Wealth', 'Bills'], Paychecks: ['Wealth', 'Bills', 'Paychecks'],
  'Net worth': ['Wealth', 'Net worth'], Goals: ['Wealth', 'Net worth', 'Goals'], Debt: ['Wealth', 'Net worth', 'Debt'], Investments: ['Wealth', 'Net worth', 'Investments'], 'Card Guide': ['Wealth', 'Cards'], 'Card plan': ['Wealth', 'Cards', 'Card plan'], 'Monthly Report': ['Wealth', 'Reports'], 'Money Vault': ['Wealth', 'Reports', 'Money Vault'], 'Month close': ['Wealth', 'Reports', 'Month close'],
  Today: ['Planner', 'Today'], Completed: ['Planner', 'Today', 'Done'], Planner: ['Calendar', null, 'Calendar'], Upcoming: ['Calendar', null, 'Agenda'], 'Important Dates': ['Calendar', null, 'Dates'],
  Projects: ['Planner', 'Projects'], 'Habits & Routines': ['Planner', 'Habits'], Notes: ['Planner', 'Notes'],
  Travel: ['Life', 'Travel'], 'Bucket List': ['Life', 'Travel', 'Someday'], Books: ['Life', 'Books'], Recipes: ['Life', 'Recipes'], Health: ['Life', 'Health'], 'Air Force': ['Life', 'Air Force'], 'Year in review': ['Life', 'Year'],
}
async function phoneGo(pg, label) {
  if (label === 'Settings') {
    await pg.locator('.tab-bar .tab', { hasText: 'Home' }).click()
    await pg.locator('.top-bar').getByRole('button', { name: 'Settings' }).click()
    return
  }
  const [tab, chip, part] = PHONE_PAGE[label]
  // Step 234: the Calendar is a button at the top of every page.
  if (tab === 'Calendar') await pg.locator('.top-calendar').click()
  else {
    await pg.locator('.tab-bar .tab', { hasText: tab }).click()
    await pg.locator('.page-chips').getByRole('button', { name: chip, exact: true }).click()
  }
  if (part) await pg.locator('.section-tabs .section-tab', { hasText: new RegExp(`^${part}`) }).click()
}
/** The center + button, then what to add. */
async function phoneAdd(pg, kind) {
  await pg.locator('.tab-add').click()
  await pg.getByTestId('new-menu').getByRole('menuitem', { name: kind, exact: true }).click()
}

async function reloadToToday() {
  await page.reload()
  await nav('Today')
}
const goTo = async (name) => {
  await nav(name)
  await page.locator('.page-loading').waitFor({ state: 'detached' }) // Step 123: pages load on demand
}
// Step 120: Settings shows one section at a time; this opens Settings on a section.
const openSettings = async (section, on = page) => {
  await nav('Settings', on)
  await on.getByTestId('settings-section').filter({ hasText: section }).first().click()
}
// Step 67: the phone's Financial Dashboard is the Wealth overview. phoneMoney() switches to phone size and opens it;
// deskAgain() goes back to computer size. homeRoom() is one of Home's three rooms.
async function phoneMoney() {
  await deskAgain()
  await goTo('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('heading', { name: 'Wealth overview', level: 1 }).waitFor()
}
const homeRoom = (name) => page.getByRole('region', { name, exact: true })
const goDashboard = () => nav('Dashboard')
const deskAgain = () => page.setViewportSize({ width: 1280, height: 820 })
const section = (name) => page.locator('.task-section', { has: page.getByRole('heading', { name: new RegExp(`^${name}`) }) })
// Today (Step 75) is one list; each row says which group it's in: overdue, today or done.
const todayRows = (group) => page.getByTestId('today-list').locator(`[data-testid=task][data-group=${group}]`)
const rowsText = async (rows) => (await rows.allTextContents()).join(' | ')

async function deleteAll(title) {
  for (const view of ['Today', 'Upcoming']) {
    await goTo(view)
    for (let i = 0; i < 20 && (await taskByTitle(title).count()) > 0; i++) {
      await page.getByRole('button', { name: `Delete "${title}"` }).first().click({ force: true })
      await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
    }
  }
}

await step('Repeat: add a monthly task (overdue) and it shows "Monthly"', async () => {
  await goTo('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').fill('Pay rent')
  await page.locator('input[type=date]').fill(plus(-3))
  await moreOptions()
  await page.getByLabel('Repeat', { exact: true }).selectOption({ label: 'Monthly' })
  await page.getByText('When you complete this task, the next one is added right away.').waitFor()
  await page.screenshot({ path: `${OUT}/10-repeat-form.png` })
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  assert.match(await rowsText(todayRows('overdue')), /Pay rent/)
  assert.match(await taskByTitle('Pay rent').textContent(), /Monthly/)
})

await step('Repeat: completing it adds next month\'s copy right away', async () => {
  await page.getByRole('button', { name: 'Mark "Pay rent" as done' }).click()
  assert.match(await rowsText(todayRows('done')), /Pay rent/)
  await goTo('Upcoming')
  assert.equal(await taskByTitle('Pay rent').count(), 1)
  assert.match(await taskByTitle('Pay rent').textContent(), /Monthly/)
  await page.screenshot({ path: `${OUT}/11-repeat-next-copy.png` })
  // The copy's date should be one month after the original due date
  const raw = await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks)
  const copy = raw.find((t) => t.title === 'Pay rent' && !t.completed)
  const orig = new Date(plus(-3) + 'T00:00')
  const expected = new Date(orig.getFullYear(), orig.getMonth() + 1, 1)
  const last = new Date(expected.getFullYear(), expected.getMonth() + 1, 0).getDate()
  expected.setDate(Math.min(orig.getDate(), last))
  assert.equal(copy.dueDate, key(expected))
})

await step('Repeat: unticking by mistake removes the copy again', async () => {
  await goTo('Today')
  await page.getByRole('button', { name: 'Mark "Pay rent" as not done' }).click()
  assert.match(await rowsText(todayRows('overdue')), /Pay rent/)
  await goTo('Upcoming')
  assert.equal(await taskByTitle('Pay rent').count(), 0)
})

await step('Repeat: custom "every 2 weeks" fills in today when there is no date', async () => {
  await goTo('Upcoming')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').fill('Water plants')
  await page.getByRole('button', { name: 'Clear' }).click()
  await moreOptions()
  await page.getByLabel('Repeat', { exact: true }).selectOption({ label: 'Custom…' })
  assert.equal(await page.locator('input[type=date]').inputValue(), plus(0))
  await page.getByLabel('Repeat every (number)').fill('0')
  await page.getByLabel('Repeat unit').selectOption('week')
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await page.getByText('Repeat every must be a whole number from 1 to 365.').waitFor()
  await page.getByLabel('Repeat every (number)').fill('2')
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await goTo('Today')
  assert.match(await taskByTitle('Water plants').textContent(), /Every 2 weeks/)
})

await step('Repeat: completing "every 2 weeks" puts the next one 14 days out', async () => {
  await page.getByRole('button', { name: 'Mark "Water plants" as done' }).click()
  const raw = await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks)
  const copy = raw.find((t) => t.title === 'Water plants' && !t.completed)
  assert.equal(copy.dueDate, plus(14))
  await goTo('Upcoming')
  assert.match(await section('Later').textContent(), /Water plants/)
})

await step('Repeat: editing shows the saved repeat, and "Doesn\'t repeat" stops it', async () => {
  await taskByTitle('Water plants').locator('.task-body').click()
  assert.equal(await page.getByLabel('Repeat', { exact: true }).inputValue(), 'custom')
  assert.equal(await page.getByLabel('Repeat every (number)').inputValue(), '2')
  await page.getByLabel('Repeat', { exact: true }).selectOption({ label: "Doesn't repeat" })
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  assert.doesNotMatch(await taskByTitle('Water plants').textContent(), /Every/)
  await page.getByRole('button', { name: 'Mark "Water plants" as done' }).click()
  const raw = await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks)
  assert.equal(raw.filter((t) => t.title === 'Water plants' && !t.completed).length, 0)
})

await step('Repeat: steps are copied unticked to the next one', async () => {
  await goTo('Today')
  await taskByTitle('Pay rent').locator('.task-body').click()
  await page.getByLabel('New step').fill('Transfer money')
  await page.getByLabel('New step').press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('button', { name: 'Show steps for "Pay rent"' }).click()
  await page.getByRole('button', { name: 'Mark step "Transfer money" as done' }).click()
  await page.getByRole('button', { name: 'Mark "Pay rent" as done' }).click()
  await goTo('Upcoming')
  assert.match(await taskByTitle('Pay rent').textContent(), /0\/1/)
})

await step('Repeat: cancelling one occurrence still creates the next copy; restoring removes it', async () => {
  await goTo('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').fill('Pay phone bill')
  await moreOptions()
  await page.getByLabel('Repeat', { exact: true }).selectOption({ label: 'Monthly' })
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await page.getByRole('button', { name: 'Change status of "Pay phone bill"' }).click({ force: true })
  await page.getByRole('menuitemradio', { name: 'Cancelled' }).click()
  assert.equal(await taskByTitle('Pay phone bill').count(), 0)
  await goTo('Upcoming')
  assert.equal(await taskByTitle('Pay phone bill').count(), 1, 'next copy should exist')
  await goTo('Completed')
  await page.getByRole('button', { name: 'Restore "Pay phone bill"' }).click({ force: true })
  await goTo('Upcoming')
  assert.equal(await taskByTitle('Pay phone bill').count(), 0, 'copy should be removed on restore')
  await goTo('Today')
  assert.equal(await taskByTitle('Pay phone bill').count(), 1)
})

await step('Repeat: clean up test tasks', async () => {
  await deleteAll('Pay rent')
  await deleteAll('Water plants')
  await deleteAll('Pay phone bill')
  await goTo('Today')
})

await step('Critical: shows first with a red edge', async () => {
  await goTo('Today')
  await addTask({ title: 'Bring documents to MEPS', priority: 'Critical', category: 'Air Force Prep' })
  assert.match(await todayRows('today').first().textContent(), /Bring documents to MEPS/)
  assert.match(await taskByTitle('Bring documents to MEPS').getAttribute('class'), /is-critical/)
  assert.match(await taskByTitle('Bring documents to MEPS').textContent(), /Critical/)
})

await step('Status: quick menu sets In progress (label appears)', async () => {
  const before = await page.locator('.nav-item', { hasText: 'Today' }).textContent()
  await page.getByRole('button', { name: 'Change status of "Run 2 miles"' }).click({ force: true })
  await page.getByRole('menuitemradio', { name: 'In progress' }).click()
  assert.match(await taskByTitle('Run 2 miles').textContent(), /In progress/)
  assert.equal(await page.locator('.nav-item', { hasText: 'Today' }).textContent(), before)
})

await step('Status: clicking the label changes it to Waiting (moves to Waiting group, not counted)', async () => {
  const countOf = async () => Number((await page.locator('.nav-item', { hasText: 'Today' }).locator('.nav-count').textContent()) || 0)
  const before = await countOf()
  await page.getByRole('button', { name: 'Status of "Run 2 miles": In progress. Change status' }).click()
  await page.getByRole('menuitemradio', { name: 'Waiting' }).click()
  assert.match(await section('Waiting').textContent(), /Run 2 miles/)
  assert.doesNotMatch(await rowsText(todayRows('today')), /Run 2 miles/)
  assert.equal(await countOf(), before - 1)
  assert.match(await page.getByTestId('today-subtitle').textContent(), /1 waiting on someone else/)
  await page.screenshot({ path: `${OUT}/12-critical-status-waiting.png` })
})

await step('Status: Escape closes the menu without changing anything', async () => {
  await page.getByRole('button', { name: 'Status of "Run 2 miles": Waiting. Change status' }).click()
  await page.getByRole('menu').waitFor()
  await page.screenshot({ path: `${OUT}/13-status-menu.png` })
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('menu').count(), 0)
  assert.match(await taskByTitle('Run 2 miles').textContent(), /Waiting/)
})

await step('Status: back to Not started removes the label', async () => {
  await page.getByRole('button', { name: 'Status of "Run 2 miles": Waiting. Change status' }).click()
  await page.getByRole('menuitemradio', { name: 'Not started' }).click()
  assert.doesNotMatch(await taskByTitle('Run 2 miles').textContent(), /Waiting|In progress|Not started/)
  assert.match(await rowsText(todayRows('today')), /Run 2 miles/)
})

await step('Status: can be set in the Edit form', async () => {
  await taskByTitle('Bring documents to MEPS').locator('.task-body').click()
  assert.equal(await page.getByLabel('Status', { exact: true }).inputValue(), 'not-started')
  await page.getByLabel('Status', { exact: true }).selectOption({ label: 'Waiting' })
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  assert.match(await section('Waiting').textContent(), /Bring documents to MEPS/)
})

await step('Cancel: task leaves Today and appears on Completed marked Cancelled', async () => {
  await page.getByRole('button', { name: 'Status of "Bring documents to MEPS": Waiting. Change status' }).click()
  await page.getByRole('menuitemradio', { name: 'Cancelled' }).click()
  assert.equal(await taskByTitle('Bring documents to MEPS').count(), 0)
  await goTo('Completed')
  await page.getByTestId('completed-headline').waitFor()
  const today = section('Today')
  assert.match(await today.textContent(), /Bring documents to MEPS/)
  assert.match(await taskByTitle('Bring documents to MEPS').textContent(), /Cancelled/)
  assert.match(await today.textContent(), /Pay music streaming/)
  assert.equal(await page.getByTestId('completed-headline').textContent(), '1 task done this week')
  await page.screenshot({ path: `${OUT}/14-completed-page.png` })
})

await step('Completed (Step 77): a strip of figures, one list by day with on time or late, and a 14-day chart', async () => {
  assert.equal(await page.getByTestId('stat-week-done').locator('b').textContent(), '1')
  assert.equal(await page.getByTestId('stat-today-done').locator('b').textContent(), '1')
  assert.match(await page.getByTestId('stat-streak').locator('b').textContent(), /^\d+ days?$/)
  assert.match(await page.getByTestId('stat-on-time').locator('b').textContent(), /^(\d+%|—)$/)
  assert.match(await page.getByTestId('journal-busiest').textContent(), /^busiest: Today, 1$/)
  const day = page.getByTestId('journal-day').first()
  assert.equal(await day.getAttribute('data-day'), plus(0))
  assert.match(await day.locator('.journal-head').textContent(), /^Today.*1 done$/)
  // The time it was finished (or cancelled) shows when you point at the row's end (Step 173).
  for (const n of await day.getByTestId('finish-note').all()) assert.match(await n.getAttribute('title'), /^(Finished|Cancelled) at \d{1,2}:\d{2} (am|pm)$/)
  assert.equal(await page.getByTestId('done-14').locator('.co-bar').count(), 14)
  await page.getByLabel('Show days').selectOption('week')
  assert.equal(await day.getAttribute('data-day'), plus(0))
  await page.getByLabel('Show days').selectOption('all')
  assert.match(await taskByTitle('Bring documents to MEPS').textContent(), /Cancelled/)
  await page.screenshot({ path: `${OUT}/96-completed-wide.png` })
})

await step('Completed: Restore brings a cancelled task back', async () => {
  await page.getByRole('button', { name: 'Restore "Bring documents to MEPS"' }).click({ force: true })
  assert.equal(await taskByTitle('Bring documents to MEPS').count(), 0)
  await goTo('Today')
  assert.match(await rowsText(todayRows('today')), /Bring documents to MEPS/)
})

await step('Completed: un-completing from the Completed page puts it back on Today', async () => {
  await goTo('Completed')
  await page.getByRole('button', { name: 'Mark "Pay music streaming" as not done' }).click()
  assert.equal(await taskByTitle('Pay music streaming').count(), 0)
  await goTo('Today')
  assert.match(await rowsText(todayRows('today')), /Pay music streaming/)
  await page.getByRole('button', { name: 'Mark "Pay music streaming" as done' }).click()
})

await step('Clean up Critical/status test task', async () => {
  await deleteAll('Bring documents to MEPS')
  await goTo('Today')
})

const projectNav = (name) => page.locator('nav[aria-label="Projects"]').locator('.nav-item', { hasText: name })
// Step 196: the sidebar lists the projects under Projects, while you are on Projects or a project's page.
const openPlannerMenu = async () => { if (!(await page.locator('nav[aria-label="Projects"]').count())) await goTo('Projects') }

await step('Projects: the two starter projects are in the sidebar', async () => {
  await goTo('Today')
  assert.equal(await page.locator('nav[aria-label="Projects"]').count(), 0, 'the list of projects is not in the sidebar on other pages')
  await goTo('Projects')
  assert.equal(await projectNav('Air Force Preparation').count(), 1)
  assert.equal(await projectNav('Personal Finances').count(), 1)
  assert.ok(await projectNav('Personal Finances').isVisible(), 'in view without opening anything')
  await page.locator('.sidenav').getByRole('button', { name: 'New project' }).waitFor()
})

await step('Projects: create a project (name required, no duplicates)', async () => {
  await openPlannerMenu()
  await page.locator('.sidenav').getByRole('button', { name: 'New project' }).click()
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByText('Please give the project a name.').waitFor()
  await page.getByPlaceholder('e.g. Air Force Enlistment').fill('personal finances')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByText('You already have a project with this name.').waitFor()
  await page.getByPlaceholder('e.g. Air Force Enlistment').fill('Organize garage')
  await page.getByRole('button', { name: 'Color 4' }).click()
  await page.getByLabel('Target date').fill(plus(30))
  await page.getByPlaceholder('What is this project about?').fill('Clear out and add shelves')
  await page.screenshot({ path: `${OUT}/15-new-project-form.png` })
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('heading', { level: 1, name: 'Organize garage' }).waitFor()
  assert.match(await page.locator('.project-view .nw-head').textContent(), /Clear out and add shelves/)
  assert.match(await page.getByTestId('stat-project-target').textContent(), /30 days left/)
})

await step('Projects: Add task from the project page joins that project', async () => {
  await page.getByRole('button', { name: 'Add task' }).click()
  assert.equal(await page.getByLabel('Project', { exact: true }).inputValue() !== '', true)
  await page.getByPlaceholder('What needs to get done?').fill('Buy shelves')
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  assert.match(await page.getByTestId('project-group-nodate').textContent(), /No date1.*Buy shelves/)
  assert.doesNotMatch(await taskByTitle('Buy shelves').textContent(), /Organize garage/, 'no project tag on its own page')
  assert.equal(await page.getByTestId('stat-project-done').locator('b').textContent(), '0 of 1')
  assert.match(await page.getByTestId('stat-project-next').textContent(), /No date.*Buy shelves/)
  assert.match(await page.getByTestId('project-pace').textContent(), /1 task left and 30 days to go: about 1 every 4 weeks\. You haven't finished any.*behind pace/)
  assert.match(await projectNav('Organize garage').textContent(), /1/)
})

await step('Projects: assigning a task in the form shows a project tag on Today', async () => {
  await goTo('Today')
  await taskByTitle('Run 2 miles').locator('.task-body').click()
  await page.getByLabel('Project', { exact: true }).selectOption({ label: 'Air Force Preparation' })
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  assert.match(await taskByTitle('Run 2 miles').textContent(), /Air Force Preparation/)
  await page.screenshot({ path: `${OUT}/16-today-project-tags.png` })
  await openPlannerMenu()
  await projectNav('Air Force Preparation').click()
  assert.match(await page.locator('.view').textContent(), /Run 2 miles/)
})

await step('Projects: completing a task updates progress', async () => {
  await openPlannerMenu()
  await projectNav('Organize garage').click()
  await page.getByRole('button', { name: 'Mark "Buy shelves" as done' }).click()
  assert.equal(await page.getByTestId('stat-project-done').locator('b').textContent(), '1 of 1')
  assert.match(await page.getByTestId('project-pace').textContent(), /Every task is done/)
  assert.equal(await taskByTitle('Buy shelves').count(), 0, 'finished tasks are folded away')
  await page.getByRole('button', { name: /Show 1 finished task/ }).click()
  await taskByTitle('Buy shelves').waitFor()
  await page.screenshot({ path: `${OUT}/17-project-page.png` })
  await page.setViewportSize({ width: 1600, height: 900 })
  const side = await page.getByTestId('project-pace').boundingBox()
  const lists = await page.getByTestId('project-tasks').boundingBox()
  assert.ok(side.x >= lists.x + lists.width, 'cards beside the lists at 1600px')
  await page.screenshot({ path: `${OUT}/97-project-wide.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
})

await step('Projects: edit project name', async () => {
  await page.getByRole('button', { name: 'Edit project' }).click()
  await page.getByPlaceholder('e.g. Air Force Enlistment').fill('Garage cleanup')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('heading', { level: 1, name: 'Garage cleanup' }).waitFor()
  assert.equal(await projectNav('Garage cleanup').count(), 1)
})

await step('Projects: mark complete hides it; "Show completed projects" reveals it; reopen', async () => {
  await page.getByRole('button', { name: 'Mark finished' }).click()
  assert.equal(await projectNav('Garage cleanup').count(), 0)
  await openPlannerMenu()
  await page.getByRole('button', { name: /Show completed projects \(1\)/ }).click()
  assert.equal(await projectNav('Garage cleanup').count(), 1)
  await page.getByRole('button', { name: 'Reopen project' }).click()
  await page.getByRole('button', { name: /Hide completed projects/ }).waitFor({ state: 'detached' })
  assert.equal(await projectNav('Garage cleanup').count(), 1)
})

await step('Projects (Step 177): one page lists every project, opens one, dates a task, and folds finished ones', async () => {
  await goTo('Projects')
  assert.equal(await page.getByTestId('projects-headline').textContent(), '3 projects on the go')
  assert.equal(await sideOn().textContent(), 'Projects')
  const rows = page.getByTestId('project-row')
  assert.equal(await rows.count(), 3)
  assert.match(await rows.first().textContent(), /Garage cleanup.*1 of 1 done.*All done.*30 days left/, 'the one with a target date is first')
  assert.match(await rows.filter({ hasText: 'Air Force Preparation' }).textContent(), /0 of 1 done.*Run 2 miles.*no target/)
  await page.screenshot({ path: `${OUT}/177-projects.png` })
  // The next task opens its form; the project name opens the project, still under Projects in the sidebar.
  await rows.filter({ hasText: 'Air Force Preparation' }).locator('.pj-next').click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await rows.first().locator('.pj-name').click()
  await page.getByRole('heading', { level: 1, name: 'Garage cleanup' }).waitFor()
  assert.equal(await sideOn().textContent(), 'Projects')
  assert.match(await page.getByTestId('project-others').textContent(), /Air Force Preparation0 of 1.*Personal Finances/)
  // A task with no date gets one right in the list, and can be taken off again by undoing it.
  await page.getByRole('button', { name: /Show 1 finished task/ }).click()
  await page.getByRole('button', { name: 'Mark "Buy shelves" as not done' }).click()
  await page.getByRole('button', { name: 'Add a date to Buy shelves' }).click()
  await page.getByLabel('Date for Buy shelves').fill(plus(40))
  await page.getByTestId('project-group-later').getByText('Buy shelves').waitFor()
  await page.getByRole('button', { name: 'Mark "Buy shelves" as done' }).click()
  // Finished projects fold away on the page and can be opened again.
  await page.getByRole('button', { name: 'Mark finished' }).click()
  await page.getByRole('button', { name: '‹ All projects' }).click()
  assert.equal(await page.getByTestId('projects-headline').textContent(), '2 projects on the go')
  await page.getByRole('button', { name: /Finished projects \(1\)/ }).click()
  await page.getByTestId('project-finished').filter({ hasText: 'Garage cleanup' }).click()
  await page.getByRole('button', { name: 'Reopen project' }).click()
  await page.getByRole('button', { name: 'Mark finished' }).waitFor()
})

await step('Projects: deleting asks first and keeps its tasks', async () => {
  await page.getByRole('button', { name: 'Edit project' }).click() // Step 177: Delete is inside Edit
  await page.getByRole('button', { name: 'Delete project' }).click()
  await page.getByText('"Garage cleanup" will be deleted. Its 1 task will be kept and moved to "No project".').waitFor()
  await page.getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await projectNav('Garage cleanup').count(), 1)
  await page.getByRole('button', { name: 'Edit project' }).click()
  await page.getByRole('button', { name: 'Delete project' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click()
  await page.getByTestId('projects-headline').waitFor() // back on the page with every project
  assert.equal(await projectNav('Garage cleanup').count(), 0)
  await goTo('Completed')
  assert.equal(await taskByTitle('Buy shelves').count(), 1)
  assert.doesNotMatch(await taskByTitle('Buy shelves').textContent(), /Garage/)
  await page.getByRole('button', { name: 'Delete "Buy shelves"' }).click({ force: true })
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await goTo('Today')
})

await step('Settings: save name and it appears in the greeting', async () => {
  await openSettings('You')
  // Step 120: a list of sections on the left, each with its state; the chosen one opens on the right.
  await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor()
  const secs = page.getByTestId('settings-section')
  assert.deepEqual(await secs.locator('b').allTextContents(), ['You', 'Categories', 'Money', 'Devices & sync', 'JARVIS', 'Claude', 'Health', 'Backups', 'Trash', 'Import'])
  assert.match(await secs.filter({ hasText: 'Backups' }).innerText(), /No backup yet/)
  await secs.filter({ hasText: 'You' }).first().click()
  const you = page.getByTestId('settings-pane-you')
  assert.deepEqual(await you.locator('.setting-title').allTextContents(), ['Your name', 'Look', 'Size on a phone', 'Fingerprint lock', 'Reminders'])
  assert.equal(await page.getByTestId('settings-pane-backups').isVisible(), false, 'only one section shows at a time')
  const nameRow = await you.locator('.setting-row').first().boundingBox()
  const nameBox = await page.getByLabel('Your name').boundingBox()
  assert.ok(nameBox.x > nameRow.x + nameRow.width / 2, 'the control sits on the right of its row')
  await secs.filter({ hasText: 'Backups' }).click()
  assert.deepEqual(await page.getByTestId('settings-pane-backups').locator('.setting-title').allTextContents(), ['Back up to Google Drive', 'Restore from Google Drive', 'Storage used', 'Undo last import', 'Download a backup', 'Restore from a backup'])
  // Find a setting: typing narrows the list to sections holding a match.
  await page.getByLabel('Find a setting').fill('recipes')
  assert.deepEqual(await secs.locator('b').allTextContents(), ['Import'])
  await secs.click()
  assert.equal(await page.getByLabel('Kind of file').locator('option').count(), 8)
  await page.getByLabel('Find a setting').waitFor()
  await secs.filter({ hasText: 'You' }).click()
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.screenshot({ path: `${OUT}/100-settings-wide.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.getByLabel('Your name').fill('Cameron')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await nav('Today')
  assert.match(await page.getByRole('heading', { level: 1 }).textContent(), /, Cameron( · .+)?$/)
})

// Step 176: words whose colour is too close to what is behind them (contrast under 2.5), for the dark look.
const faintWords = () => {
  const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgba = (c) => {
    cx.clearRect(0, 0, 1, 1)
    cx.fillStyle = c
    cx.fillRect(0, 0, 1, 1)
    const d = cx.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2], d[3] / 255]
  }
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1)
  const light = (c) => {
    const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const found = []
  for (const el of document.querySelectorAll('body *')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || el.closest('[disabled], [aria-hidden="true"], svg')) continue
    const box = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    if (!box.width || box.height < 4 || style.visibility === 'hidden') continue
    const layers = []
    for (let x = el; x; x = x.parentElement) {
      const s = getComputedStyle(x)
      if (s.display === 'contents') continue // it paints nothing
      // The paper in Home's first folder on a phone (Step 239).
      if (x.matches('[data-journal] .phone-home > .phone-summary')) layers.push(rgba(getComputedStyle(x, '::before').backgroundColor))
      // Settings' pockets (Step 246): the front of each is drawn behind its words.
      if (x.matches('.jz-settings .sc-nav-text > span')) layers.push(rgba(getComputedStyle(x.closest('.sc-nav-item'), '::after').backgroundColor))
      if (x.matches('.jz-settings .sc-nav-text > b')) layers.push(rgba(getComputedStyle(x.closest('.sc-nav-item'), '::before').backgroundColor))
      // … and the page under its title and its settings (Step 255).
      if (x.matches('.settings-view.is-ink > .view-header, .jz-settings > .sc-panes')) layers.push(rgba(getComputedStyle(x.closest('.settings-view'), '::before').backgroundColor))
      const gradient = s.backgroundImage.includes('gradient') && s.backgroundImage.match(/(?:rgba?|color|oklab)\([^)]*\)/)
      if (gradient) layers.push(rgba(gradient[0]))
      // The Heirloom (Step 242): its dark wooden desk is a picture, and a torn paper lies behind the words on it.
      const paper = x.querySelector(':scope > :is(.hb-scrap-paper, .hb-strip-paper)')
      if (paper) layers.push(rgba(getComputedStyle(paper).backgroundColor))
      layers.push(s.backgroundImage.includes('/wood') ? [60, 35, 20, 1] : rgba(s.backgroundColor))
      // The Journal look's folder is drawn behind the page's papers; the title above it isn't on it (Step 237),
      // but on the Calendar's and Today's sheets it is (Step 240).
      // The Heirloom's Money pages (Step 243): each half of the view has a paper of its own behind it.
      if (x.matches('.in-book .main > .view:has(.jm-spread)')) {
        const half = x.getBoundingClientRect()
        layers.push(rgba(getComputedStyle(x, box.left < half.left + half.width / 2 ? '::before' : '::after').backgroundColor))
      } else if (x.matches('.main > .view') && !el.closest(x.matches('.is-book > .view') ? '.section-tabs' : '.page-head, .section-tabs')) {
        const folder = getComputedStyle(x, '::before')
        if (folder.content !== 'none') layers.push(rgba(folder.backgroundColor))
      }
      // On a phone the folder belongs to the whole page, under its tabs (Step 239).
      if (x.matches('.main') && el.closest('.main > .view, .main > .desk-bar')) {
        const folder = getComputedStyle(x, '::before')
        if (folder.content !== 'none') layers.push(rgba(folder.backgroundColor))
      }
    }
    const back = layers.reverse().reduce((b, c) => over(c, b), [12, 20, 36, 1])
    const [a, b] = [light(over(rgba(style.color), back)), light(back)]
    const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    if (contrast < 2.5) found.push(`${el.textContent.trim().slice(0, 30)} (${contrast.toFixed(1)})`)
  }
  return found
}

await step('Settings: Look switches between Navy & gold and Midnight Gold, and is remembered', async () => {
  const look = () => page.evaluate(() => document.documentElement.dataset.look)
  const pageColour = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const sideColour = () => page.evaluate(() => getComputedStyle(document.querySelector('.sidenav')).backgroundColor)
  // Step 201: the light look is a light page beside a navy sidebar; the colours come from the design tokens.
  assert.equal(await look(), 'wealth', 'the light look is the default')
  const lightPage = await pageColour()
  const lightSide = await sideColour()
  assert.equal(lightPage, await token('--bg'), 'the page is the --bg colour')
  assert.equal(lightSide, await token('--side-bg'), 'the sidebar is the --side-bg colour')
  assert.ok(lightness(lightSide) < 40 && Number(lightSide.match(/\d+/g)[2]) > Number(lightSide.match(/\d+/g)[0]), `a navy sidebar, got ${lightSide}`)
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.today-view h1')).fontFamily), /Cormorant Garamond/, 'serif page title (Cormorant Garamond)')
  await openSettings('You')
  const card = page.getByTestId('look-card')
  assert.equal(await card.getByRole('radio', { name: /Navy & gold/ }).isChecked(), true)
  await page.screenshot({ path: `${OUT}/101-look-wealth.png` })
  await card.getByText('Midnight Gold (dark)').click()
  assert.equal(await look(), 'navy')
  const darkPage = await pageColour()
  assert.equal(darkPage, await token('--bg'), 'the page is still the --bg colour')
  assert.equal(await sideColour(), await token('--side-bg'))
  assert.ok(lightness(await sideColour()) < lightness(lightSide), 'the sidebar goes darker too')
  assert.ok(lightness(darkPage) < 40 && lightness(lightPage) > 215, `a midnight page (${darkPage}) and a light one (${lightPage})`)
  await reloadToToday()
  assert.equal(await look(), 'navy', 'remembered after reopening')
  const saved = await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).settings.look)
  assert.equal(saved, 'navy', 'saved with your data')
  // Step 176: on every main page, words stand out from what is behind them in the dark look.
  for (const name of ['Home', 'Today', 'Upcoming', 'Planner', 'Projects', 'Habits', 'Notes', 'Budget', 'Transactions', 'Bills', 'Paychecks', 'Net worth', 'Savings', 'Debt', 'Card Guide', 'Monthly Report', 'Travel', 'Bucket List', 'Books', 'Recipes', 'Health', 'Air Force', 'Year in review']) {
    await goTo(name)
    assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${name}`)
  }
  await openSettings('You')
  await page.getByTestId('look-card').getByText('Navy & gold').click()
  assert.equal(await look(), 'wealth')
  assert.equal(await pageColour(), lightPage)
  assert.equal(await sideColour(), lightSide)
  await nav('Today')
})

// In the Heirloom (Step 242): the cards that lie across the fold in the middle of the book.
const acrossTheFold = () => {
  const b = document.querySelector('.hb-gutter').getBoundingClientRect()
  const fold = b.x + b.width / 2
  return [...document.querySelectorAll('.main :is(.bl-card, .dash-card, .nw-strip > div)')].filter((el) => {
    const r = el.getBoundingClientRect()
    return r.width && r.x < fold - 2 && r.right > fold + 2
  }).map((el) => el.className)
}

await step('Settings: the Heirloom (Step 235) is on this device only, and leaves nothing behind', async () => {
  const root = () => page.evaluate(() => [document.documentElement.dataset.look, document.documentElement.hasAttribute('data-journal')])
  const saved = () => page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).settings.look)
  const kept = () => page.evaluate(() => localStorage.getItem('premium-planner:journal-look'))
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('.app')).backgroundImage)
  assert.deepEqual(await root(), ['wealth', false], 'off until it is turned on')
  // Its stylesheet, its textures and its handwriting; the small code files its pages share with the others may be there.
  const early = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\/(journalAll|(kraft|leather|linen|marble|paper|wood)-[^/]*\.webp|la-belle-aurore|reenie-beanie)/.test(n)))
  assert.deepEqual(early, [], 'nothing of it is read in before that')
  await openSettings('You')
  const card = page.getByTestId('look-card')
  assert.equal(await page.getByTestId('journal-note').count(), 0)
  await card.getByText('The Heirloom').click()
  await page.locator('html[data-journal]').waitFor()
  await openBook() // the app closes into a book, which opens at its beginning (Step 251)
  await openSettings('You')
  assert.equal(await (await show(card.getByRole('radio', { includeHidden: true, name: 'The Heirloom' }))).isChecked(), true)
  await show(page.getByTestId('journal-note').getByText(/this device only/))
  assert.equal(await saved(), 'wealth', 'the saved (synced) look is left alone')
  assert.match(await bg(), /wood/, 'the book lies on a desk')
  await reloadToToday()
  assert.deepEqual(await root(), ['wealth', true], 'remembered after reopening')
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.today-view h1')).fontFamily), /La Belle Aurore/)
  assert.equal(await page.evaluate(async () => (await document.fonts.load('20px "La Belle Aurore"')).length), 1, 'the handwriting arrives')
  for (const name of ['Home', 'Today', 'Upcoming', 'Planner', 'Projects', 'Habits', 'Notes', 'Budget', 'Transactions', 'Bills', 'Paychecks', 'Net worth', 'Savings', 'Debt', 'Card Guide', 'Monthly Report', 'Travel', 'Bucket List', 'Books', 'Recipes', 'Health', 'Air Force', 'Year in review']) {
    await goTo(name)
    assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${name}`)
  }
  // It stays on when the window becomes phone-sized (Step 239) and back again.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('html[data-journal] .tab-bar').waitFor()
  await deskAgain()
  await page.locator('html[data-journal]').waitFor()
  await openSettings('You')
  await (await show(page.getByTestId('look-card').getByText('Midnight Gold (dark)'))).click()
  assert.deepEqual(await root(), ['navy', false])
  assert.equal(await page.locator('.hb-still').count(), 0, 'no picture of the book is left behind')
  assert.equal(await saved(), 'navy', 'another look is picked as before')
  await page.getByTestId('look-card').getByText('Navy & gold').click()
  assert.deepEqual(await root(), ['wealth', false])
  assert.equal(await kept(), null)
  assert.equal(await bg(), 'none')
  await nav('Today')
})

await step('The Heirloom (Step 242): one book with a cover, a contents page, chapters, turning pages, ribbons and an index, and no side menu', async () => {
  await page.evaluate(() => {
    localStorage.setItem('premium-planner:journal-look', 'on')
    sessionStorage.removeItem('premium-planner:book-open')
    localStorage.removeItem('premium-planner:ribbons')
  })
  await page.reload()
  // The cover is shut, and nothing under it can be reached; it opens at the beginning (Step 251), before the contents.
  const cover = page.getByTestId('heirloom-cover')
  await cover.waitFor()
  assert.equal(await page.locator('.main').evaluate((m) => m.inert), true)
  await cover.click()
  await cover.waitFor({ state: 'detached' })
  assert.equal(await page.locator('.main').evaluate((m) => m.inert), false)
  assert.equal(await page.locator('.sidenav').count(), 0, 'no side menu')
  await page.locator('.hb-bookplate').waitFor()
  await page.locator('body').click({ position: { x: 640, y: 4 } })
  await page.keyboard.press('ArrowRight')
  const contents = page.getByTestId('book-contents')
  await contents.waitFor()
  assert.deepEqual(await page.evaluate(faintWords), [], 'faint words on the contents')
  assert.equal(await page.getByRole('navigation', { name: 'Chapters' }).getByRole('button').count(), 9)
  // The contents lead to a chapter's opening page, that to a page, and a folded corner to the next one.
  const turned = async () => page.locator('.hb-turn').waitFor({ state: 'detached' })
  await contents.getByRole('button', { name: /^Money/ }).click()
  await turned()
  await page.locator('.main').getByRole('heading', { level: 1, name: 'Money' }).waitFor()
  assert.deepEqual(await page.evaluate(faintWords), [], 'faint words on a chapter’s opening page')
  await page.locator('.main').getByRole('button', { name: /^302 ?Budget/ }).click()
  await turned()
  await page.locator('.jg-book').waitFor()
  assert.equal(await page.locator('.hb-tabs [aria-current]').textContent(), 'Budget')
  await page.emulateMedia({ reducedMotion: 'no-preference' }) // with motion on, a leaf turns over the pages
  const corner = page.locator('.hb-corner.is-right')
  for (let leaf = 0; leaf < 6 && (await page.locator('.jg-book').count()); leaf++) {
    await corner.click() // a long page is on more than one leaf (Step 247), so it can take more than one turn
    await page.locator('.hb-turn').waitFor()
    await turned()
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByTestId('tx-table').or(page.locator('.txl-page')).first().waitFor()
  await page.locator('body').click({ position: { x: 640, y: 4 } })
  await page.keyboard.press('ArrowLeft')
  await turned()
  await page.locator('.jg-book').waitFor()
  // A ribbon stays where it is put, also after the app is opened again.
  await page.getByRole('button', { name: 'Put a ribbon here' }).click()
  await page.getByRole('navigation', { name: 'Chapters' }).getByRole('button', { name: 'Library' }).click()
  await turned()
  await page.reload()
  await page.getByRole('navigation', { name: 'Ribbons' }).getByRole('button', { name: 'Budget, 302' }).click()
  await turned()
  await page.locator('.jg-book').waitFor()
  await page.getByRole('button', { name: 'Take the ribbon out' }).click()
  assert.equal(await page.getByRole('navigation', { name: 'Ribbons' }).getByRole('button', { name: 'Budget, 302' }).count(), 0)
  // A page number; one that isn't there says so. The index at the back finds a page by another name for it.
  await page.locator('.hb-jump input').fill('abc')
  await page.locator('.hb-jump button').click()
  await page.getByText('There’s no page abc').waitFor()
  await bookPage(970)
  await page.locator('.hb-index').getByRole('button', { name: /Groceries/ }).click()
  await turned()
  await page.locator('.recipes-layout, .recipes-view').first().waitFor()
  // The New menu, and Search from anywhere.
  await page.locator('.hb-top .nav-new').click()
  await page.getByRole('menu').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.hb-foot').getByRole('button', { name: 'Search' }).click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  // Another look brings the side menu back, also from a page only the book has.
  await bookPage(300)
  await page.evaluate(() => (localStorage.removeItem('premium-planner:journal-look'), localStorage.removeItem('premium-planner:ribbons')))
  await page.reload()
  await page.locator('.sidenav').waitFor()
  await nav('Today')
})

await step('The Journal look on Today, the Calendar and Projects (Steps 236 and 240): the open book, the ring binder and the week, and it all still works', async () => {
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'))
  await page.evaluate((day) => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const t = (id, title, dueDate, more) => ({ ...d.tasks[0], id, title, dueDate, repeat: null, subtasks: [], completed: false, completedAt: null, status: 'not-started', time: null, duration: null, projectId: null, ...more })
    const plus = (n) => new Date(new Date(`${day}T12:00:00`).getTime() + n * 86400000).toLocaleDateString('en-CA')
    const made = `${day}T08:00:00`
    d.dates = [...(d.dates ?? []), { id: 'jl', title: 'Time away', date: `${day.slice(0, 7)}-03`, endDate: `${day.slice(0, 7)}-25`, category: '', remindDays: [], yearly: false, notes: '', done: false, createdAt: made, updatedAt: made }]
    d.projects = [...d.projects, { id: 'jp', name: 'Paint the porch', color: '#4fc4b8', createdAt: `${day}T08:00:00`, targetDate: plus(20) }]
    d.tasks = [...d.tasks, t('j1', 'Buy the paint', plus(4), { projectId: 'jp' }), t('j2', 'Sand the rail', plus(9), { projectId: 'jp' }), t('j3', 'Early walk', day, { time: '08:00', duration: 60 }), t('j4', 'Walk with Sam', day, { time: '08:30', duration: 60 }), t('j5', 'Fix the gate', null, { category: 'household', priority: 'critical' })]
    window.premiumPlannerStore.setItem('premium-planner:data', JSON.stringify(d))
    localStorage.setItem('premium-planner:journal-look', 'on')
  }, today)
  await reloadToToday()
  await page.locator('html[data-journal]').waitFor()
  const box = async (sel) => {
    const b = await page.locator(sel).first().boundingBox()
    return { ...b, bottom: b.y + b.height, right: b.x + b.width }
  }
  const saved = (id, key) => page.evaluate(([id, key]) => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks.find((t) => t.id === id)?.[key], [id, key])
  const fitsWindow = async (name) => {
    const over = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])
    assert.ok(over[0] <= 1 && over[1] <= 1, `${name}: only the page itself scrolls (${over} over)`)
  }
  // Today is an open book: the tabs on top, the day by the hour on the left page and the list on the right, on ruled lines.
  const [tabs, left, right] = [await box('.hb-tabs'), await box('.jb-book > .is-left'), await box('.jb-book > .is-right')]
  assert.ok(tabs.bottom <= left.y + 1 && Math.abs(left.right - right.x) <= 1, 'two pages under the tabs')
  await nothingScrolls('Today')
  assert.ok((await box('.jb-hours-area')).height > 400, 'the day is drawn by the hour')
  const [a, b] = [await box('[data-testid="ribbon-block"][aria-label^="Early walk"]'), await box('[data-testid="ribbon-block"][aria-label^="Walk with Sam"]')]
  assert.ok(a.right <= b.x + 1 && b.y > a.y && b.y < a.bottom, 'two tasks at one time stand side by side')
  const heights = await page.locator('.jb-page.is-ruled .task-row').evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().height % 34))
  assert.ok(heights.length > 0 && heights.every((h) => h < 0.5 || h > 33.5), `every task stands on the ruled lines (${heights})`)
  await page.getByRole('button', { name: 'Mark "Early walk" as done' }).first().click()
  await page.waitForFunction(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks.find((t) => t.id === 'j3').completed)
  await fitsWindow('Today')

  // The month is a ring binder that fills the window: its weeks start on Sunday (Step 247), so the rings stand between Wednesday and Thursday, the months down the side.
  await goTo('Calendar')
  await page.locator('.jb-binder .month-grid').waitFor()
  await fitsWindow('Calendar')
  const [wed, seam, thu, panel, binder] = [await box('.month-weekday >> nth=3'), await box('.jb-seam'), await box('.month-weekday >> nth=4'), await box('.jb-binder .day-panel'), await box('.jb-binder')]
  assert.ok(wed.right <= seam.x && seam.right <= thu.x, `the rings cover no day (${wed.right}, ${seam.x} to ${seam.right}, ${thu.x})`)
  assert.ok(panel.right <= binder.right && binder.bottom <= (await page.evaluate(() => innerHeight)), 'the day is on the same page')
  // Something that lasts for weeks (Step 248): each of its bars ends on its own last day, and what else is on a day stays inside it.
  const size = page.viewportSize()
  for (const [width, height] of [[1280, 820], [1210, 834], [834, 1210]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    const { bars, wrong } = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('.month-cell')]
      const bars = [...document.querySelectorAll('.month-bar')]
      const right = (el) => el.getBoundingClientRect().right
      const low = (el) => el.getBoundingClientRect().bottom
      return {
        bars: bars.length,
        wrong: [
          ...bars.filter((b) => Math.abs(right(b) - right(cells[cells.findIndex((c) => c.dataset.day === b.dataset.from) + Number(b.dataset.span) - 1])) > 3).map((b) => `bar from ${b.dataset.from}`),
          ...cells.filter((c) => [...c.querySelectorAll('.month-items > *, .month-more')].some((el) => low(el) > low(c) + 1)).map((c) => `too much on ${c.dataset.day}`),
        ],
      }
    })
    assert.ok(bars >= 4, `a bar in each of its weeks (${bars})`)
    assert.deepEqual(wrong, [], `the month at ${width}`)
  }
  await page.setViewportSize(size)
  await page.getByRole('navigation', { name: `Months of ${today.slice(0, 4)}` }).getByRole('button', { name: `January ${today.slice(0, 4)}` }).click()
  await page.getByTestId('planner-summary').filter({ hasText: 'January' }).waitFor()
  await page.locator('.jb-binder').getByRole('button', { name: 'Finances' }).click()
  await page.locator('.jb-binder .fc-grid').waitFor()

  // The week: a sticky note dragged onto today gets today's date, and its tab opens the next week.
  await goTo('Today')
  await goTo('Calendar')
  await page.locator('.section-tab', { hasText: 'Week' }).click()
  await page.getByTestId('sticky-notes').getByRole('listitem').filter({ hasText: 'Fix the gate' }).dragTo(page.locator(`.day-col[data-day="${today}"]`))
  await page.locator(`.day-col[data-day="${today}"]`).getByText('Fix the gate').waitFor()
  await page.waitForFunction((day) => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks.find((t) => t.id === 'j5').dueDate === day, today)
  assert.equal(await saved('j5', 'dueDate'), today)
  await page.locator('.jb-weeks [aria-current] + button').click()
  await page.getByRole('heading', { level: 1, name: 'Next week' }).waitFor()
  await page.locator('.section-tab', { hasText: 'Hours' }).click()
  await page.locator('.jb-sheet .hours-grid, .jb-sheet .hours').first().waitFor()
  await fitsWindow('Hours')

  // Projects: tick a task in its folder, start one there, and open the project.
  await goTo('Projects')
  const folder = page.getByTestId('project-row').filter({ hasText: 'Paint the porch' })
  await folder.getByText('0 of 2 done').waitFor()
  assert.equal(await page.locator('.pj-table').count(), 0)
  await folder.getByRole('button', { name: 'Mark "Buy the paint" as done' }).click()
  await folder.getByText('1 of 2 done').waitFor()
  assert.equal(await folder.getByText('Buy the paint').count(), 0)
  await folder.getByRole('button', { name: 'Add a task to Paint the porch' }).click()
  assert.match(await page.getByRole('dialog').textContent(), /Paint the porch/)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.getByTestId('project-road').waitFor()
  await folder.getByRole('button', { name: 'Open Paint the porch' }).click()
  await page.getByRole('heading', { level: 1, name: 'Paint the porch' }).waitFor()

  // Back in Navy & gold the table is there again, and the planner is as it was.
  await page.evaluate((d) => (localStorage.removeItem('premium-planner:journal-look'), window.premiumPlannerStore.setItem('premium-planner:data', d)), before)
  await reloadToToday()
  await goTo('Projects')
  await page.locator('.pj-table').waitFor()
  assert.equal(await page.locator('.jp-folders').count(), 0)
  await nav('Today')
})

await step('The Heirloom’s Travels, Air Force, Year and Settings pages (Step 246): the suitcase, the trip journal, the passport, the days, the gauges, the drawers, the album and the wastebasket, and it all still works', async () => {
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const plus = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA')
    const today = plus(0)
    const year = today.slice(0, 4)
    const stop = (id, trip, city, state, start, m = {}) => ({ id, trip, destination: city, city, state, country: 'United States', start, end: start, rating: 9, cost: null, with: '', transport: 'Car', stay: '', purpose: '', type: '', highlights: '', notes: '', visitAgain: '', ...m })
    const did = (id, name, trip, category, rating, favorite) => ({ id, name, trip, trips: [trip], city: '', state: '', country: 'United States', category, date: `${year}-01-01`, rating, favorite, recommend: 'yes', notes: '', venue: '' })
    const trip = (id, name, m) => ({ id, name, destination: name, status: 'completed', budget: null, finalCost: null, stay: '', transport: '', companions: '', nextStep: '', notes: '', costs: [], excursions: [], ...m })
    d.travel = {
      trips: [
        trip('ht1', 'Utah', { destination: 'Moab, Utah', startDate: plus(30), endDate: plus(33), status: 'booked', budget: 1500, stay: 'Desert Rose Inn', costs: [{ id: 'hc', category: 'Hotel', amount: 610 }], itinerary: { flights: [{ id: 'hf', route: 'CMH → SLC', date: plus(30), depart: '9:40', arrive: '11:55', seat: '14A' }], days: { [plus(30)]: [{ id: 'hi', time: '2:00', text: 'Pick up the car' }] } } }),
        trip('ht2', 'The coast', { status: 'idea' }),
        trip('ht3', 'Chicago', { startDate: `${year}-01-01`, endDate: `${year}-01-01`, finalCost: 486 }),
      ],
      bucket: [],
      stops: [stop('hs1', 'Chicago', 'Chicago', 'Illinois', `${year}-01-01`, { highlights: 'Wind, pie and the river.', visitAgain: 'yes' }), stop('hs2', 'Lake cabin', 'Kuttawa', 'Kentucky', '2024-07-03', { rating: 10 })],
      experiences: [did('hx1', 'River boat tour', 'Chicago', 'Tour', 9, true), did('hx2', 'Rope swing', 'Lake cabin', 'Outdoor Adventure', 8, false)],
      places: { states: ['Illinois', 'Kentucky'], countries: [{ name: 'United States', continent: 'North America', territory: false }] },
    }
    d.airforce = { start: plus(-10), test: plus(60), workoutDays: '135', items: { ch01: { done: plus(-9), minutes: 55 } }, base: { pushups: 28, situps: 35 }, group: 'm0', afqt: 75, scores: [{ id: 'hq1', what: 'afqt', date: plus(-8), value: 48 }, { id: 'hq2', what: 'afqt', date: plus(-2), value: 61 }] }
    d.books = { items: [{ id: 'hb', title: 'The Martian', author: 'Andy Weir', status: 'finished', finishedOn: today, rating: 5, notes: '', isbn: '', createdAt: `${year}-01-01T12:00:00` }], goals: {} }
    d.moments = [{ id: 'hm', date: `${year}-01-01`, title: 'Garden beds', kind: 'Home', note: 'Worth it.', createdAt: `${year}-01-01T00:00:00Z`, updatedAt: `${year}-01-01T00:00:00Z` }]
    d.trash = [{ id: 'htr', kind: 'task', at: new Date().toISOString(), index: 0, items: [{ id: 'hz', title: 'Call the plumber', category: 'personal', priority: 'medium', dueDate: today, completed: false, createdAt: `${today}T00:00:00` }] }]
    window.premiumPlannerStore.setItem('premium-planner:data', JSON.stringify(d))
    localStorage.setItem('premium-planner:journal-look', 'on')
  })
  await reloadToToday()
  await page.locator('html[data-journal]').waitFor()
  const size = page.viewportSize()
  const data = (f) => page.waitForFunction(`(${f})(JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))`)
  /** Turn to a page and look at it at a computer's and a small window's size: its two halves side by side, nothing across the fold or off the side, no faint words. */
  const lies = async (n, paper, halves = '.jm-spread > .jm-page') => {
    await bookPage(n)
    await page.locator(`.main ${paper}`).first().waitFor({ state: 'attached' })
    for (const width of [size.width, 1000]) {
      await page.setViewportSize({ width, height: size.height })
      const at = await page.evaluate((sel) => {
        const [l, r] = [...document.querySelectorAll(`.main ${sel}`)].map((el) => el.getBoundingClientRect()).sort((a, b) => a.left - b.left)
        const main = document.querySelector('.main')
        return { beside: l.right < r.left, over: main.scrollWidth - main.clientWidth }
      }, halves)
      assert.ok(at.beside, `${n}: two pages side by side at ${width}`)
      assert.ok(at.over <= 0, `${n}: fits at ${width} (${at.over} over)`)
      await nothingScrolls(`${n} at ${width}`)
      assert.deepEqual(await page.evaluate(acrossTheFold), [], `${n}: no paper lies across the fold at ${width}`)
      assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${n} at ${width}`)
    }
    await page.setViewportSize(size)
  }

  // Trips: the label on the suitcase opens the next trip on 410, and a window still covers the whole book.
  await lies(401, '.jt-case')
  await show(page.getByTestId('trip-card').getByText('$486.00 final cost'))
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Edit trip Chicago' }))).click()
  const over = await page.locator('.modal-backdrop').boundingBox()
  assert.ok(over.x <= 0 && over.width >= size.width && over.height >= size.height, 'the form covers the whole window, not one page')
  await page.keyboard.press('Escape')
  await page.locator('.modal-backdrop').waitFor({ state: 'detached' })
  await page.getByTestId('suitcase').getByRole('button', { name: /Utah/ }).click()
  await show(page.locator('.js-receipt'))
  await lies(410, '.js-receipt', '.js-spread > *')

  // The journal: turn to another trip, and heart an experience.
  await lies(402, '.jt-worth')
  await page.getByTestId('journal-trip').getByText('Wind, pie and the river.').waitFor()
  await (await show(page.getByTestId('journal-trips').getByRole('button', { includeHidden: true, name: 'Lake cabin' }))).click()
  await page.getByTestId('journal-trip').getByText('Kuttawa').waitFor()
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Favourite: Rope swing' }))).click()
  await data((d) => d.travel.experiences.find((e) => e.id === 'hx2').favorite)

  // The passport: a state you press gets its stamp.
  await lies(404, '.jt-visas')
  assert.equal(await page.getByTestId('travel-stamp').count(), 2)
  await (await show(page.getByTestId('places-states').getByRole('button', { includeHidden: true, name: 'Ohio', exact: true }))).click()
  await show(page.getByTestId('travel-stamps').getByRole('button', { includeHidden: true, name: 'Open Ohio' }))
  await data((d) => d.travel.places.states.includes('Ohio'))

  // Day by day: the boarding pass, four days, and a day opens the trip plan.
  await lies(412, '.jt-pass')
  assert.equal(await page.getByTestId('trip-day').count(), 4)
  await (await show(page.getByTestId('trip-day').getByRole('button', { includeHidden: true, name: 'Plan this day' }).first())).click()
  await page.getByRole('tab', { name: 'Schedule', selected: true }).waitFor()

  // Air Force: gauges, the road, a drawer of cards and the standards.
  await lies(801, '.jf-panel')
  assert.equal(await page.getByTestId('af-gauges').getByRole('listitem', { includeHidden: true }).count(), 4)
  await lies(803, '.jf-road')
  await show(page.getByRole('img', { includeHidden: true, name: 'Practice AFQT scores 48, 61, goal 75' }))
  await lies(805, '.jf-drawers')
  await (await show(page.getByTestId('af-deck').first().getByRole('button', { includeHidden: true }))).click()
  await show(page.getByText('Press a drawer to practice that deck.'))
  await lies(807, '.jf-taped')

  // The Year: the album and the string of moments.
  await lies(901, '.yr-six')
  await show(page.getByRole('img', { includeHidden: true, name: 'Books finished: The Martian' }))
  await lies(903, '.jy-card')
  await show(page.getByTestId('lt-row').filter({ hasText: 'Garden beds' }).first())

  // Settings: the pockets, and taking a task back out of the wastebasket.
  await lies(990, '.jz-basket', '.jz-settings > *')
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Put back Call the plumber' }))).click()
  await data((d) => d.tasks.some((t) => t.id === 'hz') && !d.trash?.length)
  await show(page.getByTestId('wastebasket').getByText('Nothing in it.'))

  // In Navy & gold: the pages as they were.
  await page.evaluate((d) => (localStorage.removeItem('premium-planner:journal-look'), window.premiumPlannerStore.setItem('premium-planner:data', d)), before)
  await reloadToToday()
  for (const name of ['Travel', 'Air Force', 'Year in review']) {
    await goTo(name)
    await page.locator('.main h1').first().waitFor()
    assert.equal(await page.locator('.jm-spread, [class*="jt-"], [class*="jf-"], [class*="jy-"]').count(), 0, `${name}: nothing of the Heirloom's`)
  }
  await nav('Today')
})

await step('The Heirloom’s Library, Kitchen and Health pages (Step 245): the shelf, a book’s own page, recipe cards, the chalkboard, the tape measure and the clipboard, and it all still works', async () => {
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const plus = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA')
    const today = plus(0)
    const year = today.slice(0, 4)
    const book = (id, title, author, status, m = {}) => ({ id, title, author, status, notes: '', isbn: '', createdAt: `${year}-01-01T12:00:00`, ...m })
    d.books = {
      items: [
        book('hb1', 'Monte Cristo', 'A. Dumas', 'reading', { progress: 30, notes: 'Keep a list of names.' }),
        book('hb2', 'The Martian', 'Andy Weir', 'finished', { finishedOn: today, rating: 5 }),
        book('hb3', 'Project Hail Mary', 'Andy Weir', 'finished', { finishedOn: `${year}-01-01`, rating: 4 }),
        book('hb4', 'Desert Solitaire', 'Edward Abbey', 'want'),
      ],
      goals: { [year]: 4 },
    }
    const recipe = (id, name, section, m = {}) => ({ id, name, section, summary: '', serves: '4', totalMin: 30, prepMin: 10, cookMin: 20, calories: 420, protein: 31, carbs: 30, fat: 12, ingredients: ['1 cup orzo'], steps: ['Cook it.'], swaps: [], storage: '', reheating: '', freezerLife: '', freezerReheat: '', tip: '', notes: '', favorite: false, createdAt: `${year}-01-01T12:00:00`, ...m })
    const cell = (v) => (v?.startsWith('hr') ? { recipeId: v, text: '' } : { recipeId: null, text: v ?? '' })
    const row = (...m) => ({ breakfast: cell(m[0]), lunch: cell(m[1]), dinner: cell(m[2]), snack: cell(m[3]) })
    const week = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
    d.recipes = {
      items: [recipe('hr1', 'Skillet chili', 'dinner', { ingredients: ['2 lb ground beef', '2 cans black beans', '1 onion'], steps: ['Brown the beef.', 'Simmer.'], swaps: ['Beef: turkey'], freezerLife: '3 months', tip: 'Double the beans.' }), recipe('hr2', 'Lemon orzo soup', 'dinner')],
      plan: Object.fromEntries(week.map((w) => [w, row('', '', 'hr1', '')])),
      grocery: [{ id: 'hg1', text: '3 lemons', aisle: 'produce', done: false, from: ['Lemon orzo soup'] }, { id: 'hg2', text: 'Paper towels', aisle: 'other', done: false, from: [] }],
    }
    const day = (n, m) => ({ date: plus(-n), bedtime: '22:45', wake: '06:15', energy: 6, weight: null, runMiles: null, runSeconds: null, pushups: null, situps: null, plankSeconds: null, workoutDone: false, notes: '', ...m })
    const lift = { title: 'Legs', run: '', exercises: ['Squat 5 × 5', 'Plank 3 × 45 sec'] }
    d.health = { ...d.health, entries: [day(0, { weight: 178, runMiles: 2.5, runSeconds: 1300, pushups: 28 }), day(1, { bedtime: '00:30', notes: 'up late' }), day(2, { weight: 180 })], workout: { enabled: true, days: Array.from({ length: 7 }, () => lift) } }
    window.premiumPlannerStore.setItem('premium-planner:data', JSON.stringify(d))
    localStorage.setItem('premium-planner:journal-look', 'on')
  })
  await reloadToToday()
  await page.locator('html[data-journal]').waitFor()
  const size = page.viewportSize()
  const data = (f) => page.waitForFunction(`(${f})(JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))`)
  const turnTo = async (n) => {
    const to = page.locator('.hb-jump input')
    await to.fill(String(n))
    await to.press('Enter')
  }
  /** Both pages side by side at a computer's and a small window's size, nothing across the fold or off the side, no faint words. */
  const lies = async (name, paper, chapter) => {
    await page.locator(`.main ${paper}`).first().waitFor({ state: 'attached' })
    for (const width of [size.width, 1000]) {
      await page.setViewportSize({ width, height: size.height })
      const at = await page.evaluate(() => {
        const [l, r] = [...document.querySelectorAll('.main .jm-spread > .jm-page')].map((el) => el.getBoundingClientRect())
        const main = document.querySelector('.main')
        return { beside: l.right < r.left && Math.abs(l.top - r.top) < 4, over: main.scrollWidth - main.clientWidth, chapter: main.dataset.chapter }
      })
      assert.ok(at.beside, `${name}: two pages side by side at ${width}`)
      assert.ok(at.over <= 0, `${name}: fits at ${width} (${at.over} over)`)
      assert.equal(at.chapter, chapter)
      await nothingScrolls(`${name} at ${width}`)
      assert.deepEqual(await page.evaluate(acrossTheFold), [], `${name}: no paper lies across the fold at ${width}`)
      assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${name} at ${width}`)
    }
    await page.setViewportSize(size)
  }

  // The Library: two spines and two gaps, reading on, and every book on 503.
  await goTo('Books')
  await page.getByRole('heading', { level: 1, name: 'Two of four' }).waitFor()
  await lies('Books', '.jr-reading', 'library')
  assert.equal(await page.getByTestId('book-shelf').getByRole('button').count(), 2)
  assert.equal(await page.locator('.jr-gap').count(), 2)
  await page.getByRole('button', { name: 'Monte Cristo: 5% further' }).click()
  await page.getByTestId('reading-now').getByText('35%').waitFor()
  await data((d) => d.books.items.find((b) => b.id === 'hb1').progress === 35)
  await turnTo(503)
  await page.getByRole('heading', { level: 1, name: 'Every book' }).waitFor()
  await lies('All books', '.jr-all', 'library')
  await show(page.getByTestId('book-authors').getByText('2 books'))
  await page.getByRole('searchbox', { name: 'Search books' }).fill('monte')
  assert.equal(await page.getByTestId('book-row').count(), 1)
  await page.locator('.books-table').getByRole('button', { name: /Monte Cristo/ }).click()

  // A book: its notes are written on the page and kept, and the form still opens.
  await page.getByTestId('book-page').waitFor()
  await lies('a book', '.jr-one', 'library')
  await page.getByLabel('Your notes on this book').fill('Half of these people are the same man.')
  await data((d) => d.books.items.find((b) => b.id === 'hb1').notes === 'Half of these people are the same man.')
  await page.getByRole('button', { name: 'Edit book' }).click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await turnTo(501)
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Start reading Desert Solitaire' }))).click()
  await data((d) => d.books.items.find((b) => b.id === 'hb4').status === 'reading')

  // The Kitchen (Step 251): a page for each kind of recipe, with the one that is picked beside the list.
  assert.deepEqual(await page.locator('.hb-tabs button').count(), 2)
  await goTo('Recipes')
  await page.getByText('No breakfast recipes yet.').waitFor()
  assert.deepEqual(await page.locator('.hb-tabs button').allTextContents(), ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Sides', 'Meal prep', 'Favourites', 'Meal plan', 'Groceries'])
  await turnTo(605)
  await page.getByRole('heading', { level: 1, name: 'Dinner' }).waitFor()
  await lies('Dinner', '.jk-one', 'kitchen')
  const recipePage = page.getByTestId('recipe-page')
  await recipePage.getByRole('heading', { name: 'Skillet chili' }).waitFor() // on tonight, so it is open
  await page.getByTestId('recipe-item').filter({ hasText: 'Lemon orzo soup' }).click()
  await recipePage.getByRole('heading', { name: 'Lemon orzo soup' }).waitFor()
  assert.deepEqual(await recipePage.getByTestId('recipe-stamp').allTextContents(), ['High protein'])
  await page.getByTestId('recipe-item').filter({ hasText: 'Skillet chili' }).click()
  await recipePage.getByRole('heading', { name: 'Skillet chili' }).waitFor()
  assert.deepEqual(await recipePage.getByTestId('recipe-stamp').allTextContents(), ['High protein', 'Freezer'])
  // A star puts it on the page of favourites.
  await recipePage.getByRole('button', { name: 'Add to favourites' }).click()
  await turnTo(613)
  await recipePage.getByRole('heading', { name: 'Skillet chili' }).waitFor()
  assert.equal(await page.getByTestId('recipe-item').count(), 1)
  await turnTo(605)
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'More servings' }).click()
  await show(page.getByTestId('recipe-page').getByText('4 lb ground beef'))
  await page.getByRole('button', { name: 'Add to grocery list' }).click()
  await data((d) => d.recipes.grocery.some((g) => g.text === '4 lb ground beef'))

  // Changed in its form, the recipe starts again from what it is written for.
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Serves').fill('2')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await page.getByTestId('recipe-page').getByText('serves 2').waitFor()
  await show(page.getByTestId('recipe-page').getByText('2 lb ground beef'))

  // The meal plan on the board, and the list by the parts of the store.
  await turnTo(615)
  await page.getByTestId('kitchen-tonight').getByText('Skillet chili').waitFor()
  await lies('Meal plan', '.jk-plan', 'kitchen')
  assert.equal(await page.getByTestId('plan-recipes').getByRole('listitem').count(), 1)
  const lunch = page.getByLabel('Tue Lunch', { exact: true })
  await lunch.fill('lemon orzo soup')
  await lunch.press('Enter')
  await data((d) => d.recipes.plan.tue.lunch.recipeId === 'hr2')
  await show(page.getByTestId('plan-recipes').getByText('Tue lunch'))
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Clear week' }))).click()
  const ask = page.locator('.modal-backdrop')
  await ask.waitFor()
  const over = await ask.boundingBox()
  assert.ok(over.x <= 0 && over.width >= size.width && over.height >= size.height, 'the question covers the whole window, not one page')
  await page.keyboard.press('Escape')
  await ask.waitFor({ state: 'detached' })
  await turnTo(617)
  await lies('Groceries', '.jk-grocery', 'kitchen')
  await (await show(page.getByTestId('grocery-pane').getByRole('checkbox', { includeHidden: true, name: 'Paper towels' }))).check()
  await data((d) => d.recipes.grocery.find((g) => g.id === 'hg2').done)

  // Health: the night circled, the tape at today's weight, and the workout ticked off on its ticket.
  await goTo('Health')
  await page.getByText('7h 30m', { exact: true }).first().waitFor()
  await lies('Health', '.jv-health', 'health')
  await show(page.getByRole('region', { includeHidden: true, name: 'Weight 178 pounds' }))
  await (await show(page.getByTestId('workout-tickets').getByRole('button', { includeHidden: true, name: 'Mark done' }))).click()
  await data((d) => d.health.entries[0].workoutDone)
  await turnTo(703)
  await page.getByRole('heading', { level: 1, name: 'Workouts' }).waitFor()
  await lies('Workouts', '.jv-log', 'health')
  await show(page.locator('.jv-sheet').getByText('Squat 5 × 5'))
  assert.equal(await page.getByTestId('weekly-miles').getByRole('listitem').count(), 8)
  await show(page.locator('.health-table').getByText('up late'))

  // In Navy & gold: the pages as they were.
  await page.evaluate((d) => (localStorage.removeItem('premium-planner:journal-look'), window.premiumPlannerStore.setItem('premium-planner:data', d)), before)
  await reloadToToday()
  await goTo('Recipes')
  await page.locator('.recipes-layout').waitFor()
  assert.equal(await page.locator('.jm-spread').count(), 0)
  await nav('Today')
})

await step('The Heirloom’s Plan pages (Step 244): folders and the ruler, a project’s blueprint, notes on a board, the habit quilt, and it all still works', async () => {
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const plus = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA')
    const at = (n) => new Date(Date.now() + n * 86400000).toISOString()
    const task = (id, title, projectId, dueDate, done) => ({ ...d.tasks[0], id, title, projectId, dueDate, notes: '', subtasks: [], repeat: null, status: done ? 'completed' : 'not-started', completed: Boolean(done), completedAt: done ? at(-1) : null, createdAt: at(-9), updatedAt: at(-1) })
    const project = (id, name, targetDate, m = {}) => ({ id, name, color: '#4fc4b8', description: '', targetDate, completed: false, completedAt: null, createdAt: at(-20), updatedAt: at(-1), ...m })
    d.projects = [project('q1', 'Paint the porch', plus(20)), project('q2', 'Photo boxes', null), project('q3', 'Hall closet', plus(0), { completed: true, completedAt: at(0), completedOn: plus(0) })]
    d.tasks = [task('qt1', 'Sand the rails', 'q1', plus(-1), true), task('qt2', 'Buy the paint', 'q1', plus(3)), task('qt3', 'First coat', 'q1', plus(9)), task('qt4', 'Sort the boxes', 'q2', plus(-2))]
    const note = (id, title, body, m = {}) => ({ id, title, body, category: null, day: null, pinned: false, taskId: null, createdAt: at(-3), updatedAt: at(-3), ...m })
    d.notes = [note('qn1', 'Packing list', 'Boots\nHeadlamp\nMap', { pinned: true }), note('qn2', 'Tire size', '225/60 R17'), note('qn3', 'Gift ideas', 'Gloves')]
    const log = Object.fromEntries([0, 1, 2, 3, 4].map((n) => [plus(-n), 20]))
    d.habits = [{ id: 'qh', name: 'Read', target: 20, unit: 'pages', period: 'day', createdAt: at(-60), log }]
    d.routines = [{ id: 'qr', name: 'Morning reset', timeOfDay: 'morning', days: [0, 1, 2, 3, 4, 5, 6], steps: [{ id: 's1', title: 'Make the bed' }], checks: { [plus(-1)]: ['s1'] }, createdAt: at(-4) }]
    window.premiumPlannerStore.setItem('premium-planner:data', JSON.stringify(d))
    localStorage.setItem('premium-planner:journal-look', 'on')
  })
  await reloadToToday()
  await page.locator('html[data-journal]').waitFor()
  const size = page.viewportSize()
  /** Both pages side by side at a computer's and a small window's size, nothing across the fold or off the side, no faint words. */
  const lies = async (name, paper) => {
    await page.locator(`.main ${paper}`).first().waitFor({ state: 'attached' })
    for (const width of [size.width, 1000]) {
      await page.setViewportSize({ width, height: size.height })
      const at = await page.evaluate(() => {
        const [l, r] = [...document.querySelectorAll('.main .jm-spread > .jm-page')].map((el) => el.getBoundingClientRect())
        const main = document.querySelector('.main')
        return { beside: l.right < r.left && Math.abs(l.top - r.top) < 4, over: main.scrollWidth - main.clientWidth, chapter: main.dataset.chapter }
      })
      assert.ok(at.beside, `${name}: two pages side by side at ${width}`)
      assert.ok(at.over <= 0, `${name}: fits at ${width} (${at.over} over)`)
      assert.equal(at.chapter, 'plan')
      await nothingScrolls(`${name} at ${width}`)
      assert.deepEqual(await page.evaluate(acrossTheFold), [], `${name}: no paper lies across the fold at ${width}`)
      assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${name} at ${width}`)
    }
    await page.setViewportSize(size)
  }

  // Projects: the folders, the road, all of them side by side, what is late and what was finished on time.
  await goTo('Projects')
  await lies('Projects', '.jq-projects')
  assert.equal(await page.getByTestId('project-row').count(), 2)
  await show(page.getByTestId('project-road').getByText(/2 tasks left and 20 days to go/))
  assert.equal(await page.getByTestId('projects-side').getByRole('listitem').count(), 2)
  await show(page.getByTestId('projects-late').getByText('1 task late, in Photo boxes.'))
  await show(page.getByText('1 of 1'))
  await (await show(page.getByTestId('project-finished').filter({ hasText: 'Hall closet' }))).click()
  await page.getByTestId('project-blueprint').getByText('Finished').waitFor()
  await goTo('Projects')
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Write it down' }))).click()
  await page.getByRole('dialog', { name: 'New project' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })

  // A project: ticking a step lays a board in the house.
  await (await show(page.getByTestId('projects-side').getByRole('button', { includeHidden: true, name: /Paint the porch/ }))).click()
  await page.getByTestId('project-blueprint').getByRole('img', { name: '1 of 3 tasks done' }).waitFor()
  await lies('a project', '.jq-project')
  await show(page.getByTestId('blueprint-next').getByText('Buy the paint'))
  const steps = page.getByTestId('project-tasks')
  await show(steps.getByText('Sand the rails')) // a few finished steps show from the start
  await page.keyboard.press('Escape') // (they can be on the list's note, which has only what the page doesn't)
  await (await show(steps.getByRole('button', { includeHidden: true, name: 'Mark "Buy the paint" as done' }))).click()
  await page.getByTestId('project-blueprint').getByRole('img', { name: '2 of 3 tasks done' }).waitFor()
  await page.getByTestId('blueprint-next').getByText('First coat').waitFor()
  assert.equal(await page.getByTestId('stat-project-done').locator('b').textContent(), '2 of 3')
  await (await show(steps.getByRole('button', { includeHidden: true, name: /Hide 2 finished tasks/ }))).click()
  await page.waitForFunction(() => ![...document.querySelectorAll('.main:not(.is-picture) [data-testid="project-tasks"] .task-title')].some((el) => el.textContent === 'Sand the rails'))
  await page.keyboard.press('Escape')

  // Notes: each pinned paper shows its lines; pick one, search, and write on the pad.
  await goTo('Notes')
  await lies('Notes', '.jq-notes')
  await page.getByTestId('note-item').first().getByText(/Boots\s+Headlamp\s+Map/).waitFor()
  await page.getByTestId('note-item').filter({ hasText: 'Tire size' }).click()
  await page.getByTestId('note-item').filter({ hasText: 'Tire size' }).getByText('Open on the right').waitFor()
  await page.getByLabel('Note text').fill('225/60 R17, four of them')
  await page.getByTestId('note-item').filter({ hasText: 'four of them' }).waitFor()
  await page.getByRole('searchbox', { name: 'Search notes' }).fill('gloves')
  assert.equal(await page.getByTestId('note-item').count(), 1)

  // Habits, History: the year as a quilt, with the last 12 weeks, the runs and the routines.
  await goTo('Habits')
  await page.getByRole('group', { name: 'Habits view' }).getByRole('button', { name: 'History' }).click()
  await page.getByRole('heading', { level: 1, name: 'A year of habits' }).waitFor()
  await lies('Habit history', '.jq-history')
  assert.equal(await page.getByTestId('quilt-row').locator('td').count(), 12)
  assert.equal(await page.getByTestId('history-row').getByTestId('history-streak').textContent(), '5 days')
  await show(page.getByTestId('habit-runs').getByText('5 days'))
  await show(page.getByTestId('routine-kept').getByText(/^1 of [34] days$/))

  await page.evaluate((d) => (localStorage.removeItem('premium-planner:journal-look'), window.premiumPlannerStore.setItem('premium-planner:data', d)), before)
  await reloadToToday()
  await goTo('Notes')
  assert.equal(await page.locator('.jm-spread').count(), 0)
  await nav('Today')
})

await step('The Heirloom’s Money pages (Steps 237, 243): two drawn pages each, with the same figures, and paying a bill still works', async () => {
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const plus = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA')
    const today = plus(0)
    const month = today.slice(0, 7)
    const account = (id, name, group, balance) => ({ id, name, group, balance, updatedOn: today })
    const tx = (id, description, amount, category, type) => ({ id, date: today, description, amount, category, type, origin: 'manual', account: 'Checking' })
    d.settings = { ...d.settings, moneySource: 'app', billsMoved: true }
    d.bills = [{ id: 'jw1', name: 'Water', amount: 38, dueDate: today, repeat: { unit: 'month', interval: 1 }, payments: [] }]
    d.budget = {
      ...d.budget,
      categories: [{ id: 'jwg', name: 'Groceries', group: 'variable' }],
      plans: { [month]: { jwg: 320 } },
      transactions: [tx('jt1', 'Kroger', -64.2, 'Groceries', 'expense'), tx('jt2', 'Aldi', -20, 'Groceries', 'expense'), tx('jt3', 'Paycheck', 1640, '', 'income')],
      accounts: { list: [account('ja1', 'Checking', 'cash', 2840), account('ja2', 'Everyday card', 'cards', 86.4), account('ja3', 'Car loan', 'loans', 3150), account('ja4', 'Roth IRA', 'investments', 2210)] },
      moneyPlans: {
        goals: [{ id: 'jg', name: 'New laptop', target: 900, saved: 300 }],
        debt: { extra: 0, loans: [{ id: 'jl', name: 'Car loan', balance: 3150, apr: 6.4, minimum: 145, accountId: 'ja3' }] },
      },
    }
    window.premiumPlannerStore.setItem('premium-planner:data', JSON.stringify(d))
    localStorage.setItem('premium-planner:journal-look', 'on')
  })
  await reloadToToday()
  await page.locator('html[data-journal]').waitFor()

  // Every page: its title first, then the folder's tabs, then its papers inside the folder; nothing runs off the side.
  const papers = {
    'Wealth overview': '.jm-roll',
    Transactions: '[data-testid="tx-table"]',
    Bills: '.jm-envelope',
    'Net worth': '.ji-worth',
    Savings: '.jm-jar',
    Debt: '.jm-paying',
    Investments: '.jm-certificate',
    'Card Guide': '.jm-wallet',
    'Monthly Report': '.jm-story',
  }
  for (const [name, paper] of Object.entries(papers)) {
    await goTo(name)
    await page.locator(`.main ${paper}`).first().waitFor({ state: 'attached' })
    const at = await page.evaluate((sel) => {
      const rect = (el) => el.getBoundingClientRect()
      const main = document.querySelector('.main')
      return { title: rect(main.querySelector('h1')).bottom, paper: rect(main.querySelector(sel)).top, chapter: main.dataset.chapter, wide: document.documentElement.scrollWidth - innerWidth }
    }, paper)
    assert.ok(at.title < at.paper, `${name}: the title is above its papers (${at.title}, ${at.paper})`)
    assert.equal(at.chapter, 'money', `${name}: on Money's green paper`)
    assert.deepEqual(await page.evaluate(acrossTheFold), [], `${name}: no paper lies across the fold`)
    assert.ok(at.wide <= 0, `${name}: fits the window (${at.wide} over)`)
    assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${name}`)
    if (name === 'Transactions') continue
    // Its two pages stay beside each other in a small window too, and nothing sticks out of them (a tilted paper may, by a hair).
    const size = page.viewportSize()
    await page.setViewportSize({ width: 1000, height: 760 })
    const pages = await page.locator('.jm-page').evaluateAll((list) => list.map((el) => ({ x: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right, over: el.scrollWidth - el.clientWidth })))
    assert.equal(pages.length, 2, `${name}: a left and a right page`)
    assert.ok(pages[0].right < pages[1].x, `${name}: side by side at 1000px`)
    assert.ok(pages.every((p) => p.over <= 8), `${name}: fits its pages at 1000px (${pages.map((p) => p.over)})`)
    await page.setViewportSize(size)
  }

  // What is drawn holds the real figures: the headline, the till roll, the jar, the certificate, the cards.
  assert.match(await page.getByTestId('report-headline').textContent(), /You kept \$1,556/)
  await goTo('Wealth overview')
  assert.match(await page.locator('.jm-roll-net').textContent(), /1,813\.60/)
  assert.match(await page.locator('.jm-roll').textContent(), /Checking2,840\.00\+.*Everyday card86\.40−.*Car loan3,150\.00−/)
  await page.locator('.jm-turnto').getByRole('button', { name: /^Goals/ }).click()
  await page.getByTestId('goal-jar').filter({ hasText: '33%' }).getByRole('button', { name: 'Change New laptop' }).waitFor()
  await goTo('Investments')
  assert.equal(await page.getByTestId('stat-investments').textContent(), '$2,210')
  await goTo('Card Guide')
  await page.locator('.jm-wallet').getByText('Everyday card').waitFor()
  await page.getByRole('button', { name: 'Edit rates for Everyday card' }).waitFor()
  // The next bill's envelope: marked paid, it is stamped and its line is ticked.
  await goTo('Bills')
  const water = page.getByTestId('bill-envelope').filter({ hasText: 'Water' })
  await water.getByText('$38.00').waitFor()
  await water.getByRole('button', { name: 'Mark "Water" paid' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Record $38.00' }).click()
  await page.locator('.bl-due-table tr.is-paid').filter({ hasText: 'Water' }).waitFor()
  await page.locator('.jm-envelope.is-paid .jm-paid').waitFor()
  await page.locator('.page-tools').getByRole('button', { name: 'History' }).click()
  await page.getByTestId('paid-row').first().waitFor()
  assert.deepEqual(await page.evaluate(faintWords), [], 'faint words on the bill history')

  // Back in Navy & gold none of it is there, and the money is as it was.
  await page.evaluate((d) => (localStorage.removeItem('premium-planner:journal-look'), window.premiumPlannerStore.setItem('premium-planner:data', d)), before)
  await reloadToToday()
  await goTo('Wealth overview')
  assert.equal(await page.locator('[class*="jw-"], [class*="jm-"]').count(), 0)
  assert.equal(await page.evaluate(() => JSON.stringify(JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).budget)), JSON.stringify(JSON.parse(before).budget))
  await nav('Today')
})

await step('The Journal look on Budget and Habits (Step 241): the ledger with its columns, the month in squares, and it all still works', async () => {
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'))
  const saved = () => page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))
  await page.evaluate((day) => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const month = day.slice(0, 7)
    const tx = (id, description, amount, category, type) => ({ id, date: day, description, amount, category, type, origin: 'manual', account: 'Checking' })
    d.settings = { ...d.settings, moneySource: 'app', billsMoved: true }
    d.budget = {
      ...d.budget,
      categories: [{ id: 'jbg', name: 'Groceries', group: 'variable' }, { id: 'jbf', name: 'Fun', group: 'variable' }, { id: 'jbr', name: 'Rent', group: 'fixed' }],
      plans: { [month]: { jbg: 320, jbf: 50, jbr: 950 } },
      transactions: [tx('jb1', 'Kroger', -64.2, 'Groceries', 'expense'), tx('jb2', 'Movie night', -62, 'Fun', 'expense'), tx('jb3', 'Rent', -950, 'Rent', 'bill'), tx('jb4', 'Paycheck', 1640, '', 'income')],
    }
    const made = '2026-01-01T12:00:00'
    d.habits = [{ id: 'jh1', name: 'Read', target: 20, unit: 'pages', period: 'day', createdAt: made, log: { [day]: 5 } }]
    d.routines = [{ id: 'jr1', name: 'Morning reset', timeOfDay: 'morning', days: [0, 1, 2, 3, 4, 5, 6], steps: [{ id: 's1', title: 'Make the bed' }, { id: 's2', title: 'Plan the day' }], checks: {}, createdAt: made }]
    d.health = { ...d.health, entries: [{ date: day, bedtime: '23:00', wake: '06:30', energy: 7 }] }
    window.premiumPlannerStore.setItem('premium-planner:data', JSON.stringify(d))
    localStorage.setItem('premium-planner:journal-look', 'on')
  }, today)
  await reloadToToday()
  await page.locator('html[data-journal]').waitFor()
  const fits = async (name) => {
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${name}: fits the window`)
    assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${name}`)
  }

  // The ledger: planned, spent and left stand in columns, with the totals under them; no folder.
  await goTo('Budget')
  const cells = (row) => row.locator('td').allTextContents().then((t) => t.slice(0, 3))
  const line = (name) => page.locator('.jg-table tbody tr').filter({ has: page.locator('th', { hasText: name }) })
  assert.deepEqual(await cells(line('Groceries')), ['320.00', '64.20', '255.80'])
  assert.deepEqual(await cells(line('Fun')), ['50.00', '62.00', '−12.00'])
  assert.deepEqual(await cells(line('Everyday total')), ['370.00', '126.20', '243.80'])
  assert.deepEqual(await cells(line('Bills total')), ['950.00', '950.00', '0.00'])
  assert.equal(await page.getByTestId('stat-remaining').textContent(), '$244')
  assert.match(await page.locator('.jg-foot').textContent(), /Income \$1,640\.00, spending \$1,076\.20, kept \$563\.80/)
  assert.equal(await page.getByTestId('budget-receipt').count(), 3)
  await fits('Budget')
  // A line opens that category beside the book, where its plan can be changed.
  await line('Fun').getByRole('button', { name: 'Fun' }).click()
  await page.getByTestId('budget-panel').getByLabel('Planned for Fun').fill('70')
  await page.getByTestId('budget-panel').getByLabel('Planned for Fun').press('Enter')
  await page.waitForFunction((m) => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).budget.plans[m].jbf === 70, today.slice(0, 7))
  assert.deepEqual(await cells(line('Fun')), ['70.00', '62.00', '8.00'])
  await page.getByRole('button', { name: 'Edit plan' }).click()
  await page.getByRole('heading', { level: 1, name: /^Plan for / }).waitFor()
  await page.locator('.jg-page').getByLabel('Planned for Groceries').waitFor()
  await fits('Budget, the plan')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('navigation', { name: 'Pages in Money' }).getByRole('button', { name: 'Reports' }).click()
  await page.locator('.jg-book').waitFor({ state: 'detached' })

  // Habits: a square for every day of the month; one opens that day, and a step of a routine ticks right here.
  await goTo('Habits & Routines')
  const row = page.getByTestId('habit-month').getByTestId('habit')
  const [y, m] = today.split('-').map(Number)
  assert.equal(await row.locator('.jh-sq').count(), new Date(y, m, 0).getDate())
  assert.equal(await row.locator('.jh-sq:disabled').count(), new Date(y, m, 0).getDate() - Number(today.slice(8)))
  const square = row.locator(`[data-day="${today}"]`)
  assert.match(await square.getAttribute('class'), /is-part/)
  await square.click()
  await page.getByTestId('sheet-panel').getByLabel('Amount for "Read"').fill('15')
  await page.getByTestId('sheet-panel').getByRole('button', { name: 'Add', exact: true }).click()
  await page.locator(`.jh-sq.is-met[data-day="${today}"]`).waitFor()
  await page.getByTestId('sheet-panel').getByRole('button', { name: 'Close' }).click()
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Tick "Plan the day" (Morning reset)' }))).click()
  await show(page.getByTestId('routine-count').getByText('1 of 2 steps today'))
  await show(page.getByTestId('jh-sleep').getByText('7h 30m').first())
  await page.waitForFunction((day) => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    return d.habits[0].log[day] === 20 && d.routines[0].checks[day]?.join() === 's2'
  }, today)
  await fits('Habits')
  await page.getByRole('button', { name: 'Previous month' }).click()
  assert.equal(await row.locator('.jh-sq:disabled').count(), 0)
  await page.getByRole('group', { name: 'Habits view' }).getByRole('button', { name: 'Week' }).click()
  await page.locator('.jh-page').getByTestId('habit-sheet').waitFor()
  await fits('Habits, the week')
  await page.getByRole('group', { name: 'Habits view' }).getByRole('button', { name: 'History' }).click()
  await page.locator('.jh-page').getByTestId('habit-history').waitFor()
  await fits('Habits, the history')
  assert.deepEqual((await saved()).health.entries.map((e) => e.date), [today])

  // Back in Navy & gold: the pages as they were.
  await page.evaluate((d) => (localStorage.removeItem('premium-planner:journal-look'), window.premiumPlannerStore.setItem('premium-planner:data', d)), before)
  await reloadToToday()
  await goTo('Budget')
  await page.getByTestId('budget-hero').waitFor()
  assert.equal(await page.locator('[class*="jg-"], [class*="jh-"]').count(), 0)
  await goTo('Habits & Routines')
  assert.deepEqual(await page.getByRole('group', { name: 'Habits view' }).getByRole('button').allTextContents(), ['Week', 'History'])
  await nav('Today')
})

await step('The Journal look on the Life pages (Step 238): each chapter on its own paper, the trip as a scrapbook (Step 240), and starting a book and ticking a goal still work', async () => {
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const plus = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA')
    const today = plus(0)
    const book = (id, title, status, more) => ({ id, title, author: 'A. Writer', status, createdAt: `${today}T00:00:00`, ...more })
    d.travel = {
      ...d.travel,
      trips: [{ id: 'jt', name: 'Savannah', destination: 'Savannah, Georgia', startDate: plus(20), endDate: plus(24), status: 'booked', budget: 1200, costs: [{ id: 'jc', category: 'Hotel', amount: 620 }] }],
      bucket: [{ id: 'jb', title: 'Ride a zip line', category: 'Adventure', priority: 'medium', status: 'not-started' }],
    }
    d.books = { items: [book('jk1', 'Atomic Habits', 'finished', { rating: 5, finishedOn: today }), book('jk2', 'Deep Work', 'want')], goals: { [today.slice(0, 4)]: 12 } }
    d.recipes = { ...d.recipes, items: [{ id: 'jr', name: 'Lemon chicken and rice', section: 'dinner', summary: '', ingredients: ['1 lb chicken breasts', '1 lemon'], steps: ['Bake until done.'] }] }
    d.health = { ...d.health, entries: [{ date: today, bedtime: '22:45', wake: '06:15', energy: 6, pushups: 28 }] }
    d.airforce = { start: plus(-2), test: plus(60), workoutDays: '456', items: {}, base: { pushups: 28, situps: 35 }, group: 'm0' }
    window.premiumPlannerStore.setItem('premium-planner:data', JSON.stringify(d))
    localStorage.setItem('premium-planner:journal-look', 'on')
  })
  await reloadToToday()
  await page.locator('html[data-journal]').waitFor()

  // Every page: its title first, then its papers inside the folder; nothing runs off the side or past the end.
  const papers = {
    Travel: '[data-testid="suitcase"]',
    'Bucket List': '[data-testid="bucket-row"]',
    Books: '[data-testid="jl-slip"]',
    Recipes: '.recipe-list-card',
    Health: '[data-testid="jl-energy"]',
    'Air Force': '[data-testid="af-gauges"]',
    'Year in review': '.yr-six',
  }
  const chapters = { Travel: 'travels', 'Bucket List': 'travels', Books: 'library', Recipes: 'kitchen', Health: 'health', 'Air Force': 'airforce', 'Year in review': 'year' }
  for (const [name, paper] of Object.entries(papers)) {
    await goTo(name)
    await page.locator(`.main ${paper}`).first().waitFor({ state: 'attached' })
    const at = await page.evaluate((sel) => {
      const rect = (el) => el.getBoundingClientRect()
      const main = document.querySelector('.main')
      const root = document.documentElement
      return { title: rect(main.querySelector('h1')).bottom, paper: rect(main.querySelector(sel)).top, chapter: main.dataset.chapter, wide: root.scrollWidth - innerWidth, long: root.scrollHeight - innerHeight }
    }, paper)
    if (name !== 'Travel') assert.ok(at.title < at.paper, `${name}: the title is above its papers (${at.title}, ${at.paper})`)
    assert.equal(at.chapter, chapters[name], `${name}: on its own chapter's paper`)
    assert.ok(at.wide <= 0, `${name}: fits the window (${at.wide} over)`)
    assert.ok(at.long <= 0, `${name}: only the page scrolls, not the window (${at.long} over)`)
  }

  // The parts only this look has, and the pages still doing their work.
  await bookPage(410)
  const hotel = page.getByRole('checkbox', { includeHidden: true, name: 'Hotel is booked' })
  await (await show(hotel)).check()
  await page.waitForFunction(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).travel.trips[0].costs[0].booked)
  await show(page.getByTestId('js-ruler'))
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Trip costs: open costs and budget' }))).click()
  await page.getByRole('tab', { name: 'Costs', selected: true }).waitFor()
  await goTo('Books')
  await show(page.getByTestId('jl-slip').getByText('Atomic Habits'))
  await (await show(page.getByRole('button', { includeHidden: true, name: 'Start reading Deep Work' }))).click()
  await page.locator('.bo-reading').getByText('Deep Work').waitFor()
  await goTo('Bucket List')
  await (await show(page.getByTestId('bucket-row').getByRole('checkbox', { includeHidden: true }))).click()
  await page.waitForFunction(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).travel.bucket[0].status === 'done')
  await goTo('Health')
  assert.equal(await page.locator('.jl-tally').count(), 1, 'the push-ups are tallied')
  await bookPage(803)
  assert.match(await page.getByTestId('jl-trail').getAttribute('aria-label'), /^0 of 17 chapters done; you are at chapter 1$/)

  // Back in Navy & gold none of it is there, and the lists are as they were.
  await page.evaluate((d) => (localStorage.removeItem('premium-planner:journal-look'), window.premiumPlannerStore.setItem('premium-planner:data', d)), before)
  await reloadToToday()
  await goTo('Books')
  await page.getByRole('heading', { level: 1 }).waitFor()
  assert.equal(await page.locator('[class*="jl-"]').count(), 0)
  assert.equal(await page.evaluate(() => JSON.stringify(JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).books)), JSON.stringify(JSON.parse(before).books))
  await nav('Today')
})

await step('The Journal look on a phone (Step 239): picked in its Settings, every page in its section’s folder, and ticking a task still works', async () => {
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  const bar = (name) => page.locator('.tab-bar .tab').filter({ hasText: name }).click()
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const today = new Date().toLocaleDateString('en-CA')
    d.tasks = [{ id: 'jph', title: 'Press the uniform', category: 'personal', priority: 'medium', dueDate: today, completed: false, createdAt: `${today}T00:00:00` }, ...d.tasks]
    window.premiumPlannerStore.setItem('premium-planner:data', JSON.stringify(d))
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await bar('Home')
  await page.locator('.top-settings').click()
  await page.getByTestId('settings-section').filter({ hasText: 'You' }).first().click()
  await page.getByTestId('look-card').getByText('The Heirloom').click()
  await page.locator('html[data-journal]').waitFor()
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.tab-bar')).backgroundImage), /leather/)
  assert.equal(await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).settings.look), JSON.parse(before).settings.look, 'the synced look is left alone')

  // A longer greeting ("Good afternoon", a long name) is cut short, and the page stays as wide as the screen (Step 240).
  await bar('Home')
  const over = await page.evaluate(() => {
    const h1 = document.querySelector('h1.top-title')
    h1.style.letterSpacing = '6px'
    const n = document.documentElement.scrollWidth - innerWidth
    h1.style.letterSpacing = ''
    return n
  })
  assert.ok(over <= 0, `a long greeting fits the screen (${over} over)`)

  // What must hold on every page: nothing off the side, nothing too faint, and the bottom bar can be tapped.
  const check = async (name, folder) => {
    const at = await page.evaluate(() => {
      const main = document.querySelector('.main')
      const root = document.documentElement
      const tab = document.querySelector('.tab-bar .tab').getBoundingClientRect()
      return { folder: getComputedStyle(main, '::before').backgroundImage, wide: Math.max(root.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth), tap: !!document.elementFromPoint(tab.x + tab.width / 2, tab.y + tab.height / 2)?.closest('.tab') }
    })
    if (folder) assert.ok(at.folder.includes(folder), `${name}: its papers lie in the ${folder} folder (${at.folder})`)
    assert.ok(at.wide <= 0, `${name}: fits the screen (${at.wide} over)`)
    assert.ok(at.tap, `${name}: the bottom bar is on top`)
    assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${name}`)
  }
  await bar('Home')
  await page.locator('.phone-home').waitFor()
  await check('Home')
  for (const [section, folder] of [['Wealth', 'leather'], ['Planner', 'kraft'], ['Life', 'linen']]) {
    await bar(section)
    const chips = page.locator('.page-chip')
    await chips.first().waitFor()
    for (let i = 0; i < (await chips.count()); i++) {
      const name = await chips.nth(i).textContent()
      await chips.nth(i).click()
      await page.locator('.page-chip.is-active').getByText(name, { exact: true }).waitFor()
      await page.locator('.main > .view').waitFor()
      await check(name, folder)
      const within = page.locator('.desk-bar .section-tab')
      for (let j = 1; j < (await within.count()); j++) {
        const inner = await within.nth(j).textContent()
        await within.nth(j).click()
        await page.locator('.main > .view').waitFor()
        await check(`${name}, ${inner}`, folder)
      }
    }
  }
  await page.locator('.top-calendar').click()
  for (const name of ['Calendar', 'Agenda', 'Dates']) {
    await page.locator('.section-tab').filter({ hasText: name }).click()
    await page.locator('.main > .view').waitFor()
    await check(name, 'kraft')
  }

  // The section's tabs stay in sight while the page scrolls, and a task can still be ticked.
  await bar('Planner')
  await page.locator('.page-chip').getByText('Today', { exact: true }).click()
  const task = page.locator('.phone-task-list .task').filter({ hasText: 'Press the uniform' })
  await task.locator('.check').click()
  await page.waitForFunction(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks.find((t) => t.id === 'jph').completed)
  await page.locator('.page-chip').getByText('Habits', { exact: true }).click()
  const tabsAt = () => page.locator('.page-chips').evaluate((el) => Math.round(el.getBoundingClientRect().top))
  const top = await tabsAt()
  await page.locator('.main').evaluate((el) => {
    el.querySelector('.view').style.minHeight = '2000px'
    el.scrollTop = 600
  })
  assert.equal(await tabsAt(), top, 'the tabs stay put')

  // Off again from the same place, and nothing of it is left.
  await bar('Home')
  await page.locator('.top-settings').click()
  await page.getByTestId('settings-section').filter({ hasText: 'You' }).first().click()
  await page.getByTestId('look-card').getByText('Navy & gold').click()
  await page.locator('html:not([data-journal])').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('premium-planner:journal-look')), null)
  await page.evaluate((d) => window.premiumPlannerStore.setItem('premium-planner:data', d), before)
  await deskAgain()
  await reloadToToday()
})

let backupPath
await step('Data is still there after closing and reopening (page reload)', async () => {
  await reloadToToday()
  assert.match(await page.getByRole('heading', { level: 1 }).textContent(), /, Cameron( · .+)?$/)
  assert.equal(await taskByTitle('Run 2 miles').count(), 1)
  assert.match(await taskByTitle('Run 2 miles').textContent(), /Air Force Prep/)
  assert.equal(await page.locator('.task.is-done').count(), 1)
  assert.match(await taskByTitle('Run 2 miles').textContent(), /1\/2/) // subtask progress survived
  await page.screenshot({ path: `${OUT}/06-today-named.png` })
})

await step('Download backup creates a valid file', async () => {
  await openSettings('Backups')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download backup' }).click(),
  ])
  assert.match(download.suggestedFilename(), /^premium-planner-backup-\d{4}-\d{2}-\d{2}\.json$/)
  backupPath = `${OUT}/backup.json`
  await download.saveAs(backupPath)
  const json = JSON.parse(readFileSync(backupPath, 'utf8'))
  assert.equal(json.tasks.length, 6)
  const run = json.tasks.find((t) => t.title === 'Run 2 miles')
  assert.deepEqual(run.subtasks.map((x) => [x.title, x.done]), [['Stretch', true], ['Warm up 5 min', false]])
  assert.doesNotMatch(await page.getByTestId('backup-row').textContent(), /Last backup: Never/)
  await page.screenshot({ path: `${OUT}/07-settings.png` })
})

await step('Restore from backup (with confirmation) brings tasks back', async () => {
  // wipe everything, then restore
  await page.evaluate(() => (localStorage.clear(), window.premiumPlannerStore.clear())) // Step 124: both stores
  await reloadToToday()
  assert.equal(await tasks().count(), 0)
  await nav('Settings')
  await page.getByTestId('import-input').setInputFiles(backupPath)
  await page.getByText(/replace your current 0 task\(s\) with the 6 task\(s\)/).waitFor()
  await page.getByRole('button', { name: 'Replace my tasks' }).click()
  await page.getByText('Restored 6 task(s) from backup.').waitFor()
  await nav('Today')
  assert.equal(await taskByTitle('Run 2 miles').count(), 1)
  assert.match(await taskByTitle('Run 2 miles').textContent(), /1\/2/)
  await reloadToToday()
  assert.equal(await taskByTitle('Run 2 miles').count(), 1)
})

await step('Restoring a non-backup file shows an error and changes nothing', async () => {
  const bad = `${OUT}/not-a-backup.json`
  writeFileSync(bad, '{"hello": "world"}')
  await nav('Settings')
  await page.getByTestId('import-input').setInputFiles(bad)
  await page.getByText('This does not look like Premium Planner data.').waitFor()
  await nav('Today')
  assert.equal(await taskByTitle('Run 2 miles').count(), 1)
})

await step('Damaged saved data does not crash the app', async () => {
  await page.evaluate(() => localStorage.setItem('premium-planner:data', '{broken'))
  await page.reload()
  await page.getByText(/could not be read/).waitFor()
  assert.equal(await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:unreadable-copy')), '{broken')
})

await step('Upgrade: data saved by the old version gets projects automatically', async () => {
  const v1 = {
    version: 1,
    settings: { name: 'Cameron', lastBackupAt: null },
    tasks: [
      { id: 'a', title: 'Log music streaming payment', category: 'finance', dueDate: plus(0), notes: 'From spreadsheet: T-0009, T-0017', priority: 'low', completed: false, createdAt: '2026-12-01T12:00:00', updatedAt: '2026-12-01T12:00:00', subtasks: [], repeat: { unit: 'month', interval: 1, anchorDay: 10 } },
      { id: 'b', title: 'Something else', category: 'personal', dueDate: plus(0), notes: '', priority: 'medium', completed: false, createdAt: '2026-12-01T12:00:00', updatedAt: '2026-12-01T12:00:00', subtasks: [], repeat: null },
    ],
  }
  await page.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), v1)
  await reloadToToday()
  assert.match(await taskByTitle('Log music streaming payment').textContent(), /Personal Finances/)
  assert.doesNotMatch(await taskByTitle('Something else').textContent(), /Personal Finances|Air Force/)
  await goTo('Projects')
  assert.match(await projectNav('Personal Finances').textContent(), /1/)
  await goTo('Today')
  const kept = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:copy-before-upgrade-v1'))
  assert.ok(kept && JSON.parse(kept).version === 1, 'old copy kept')
})

// ---------- Planner (Week & Month) ----------
const TODAY = plus(0)
const todayIdx = new Date().getDay() // the calendar's weeks start on Sunday (Step 247)
const mondayIdx = (todayIdx + 6) % 7 // habits, workouts and the meal plan still run Monday to Sunday
const weekKeys = Array.from({ length: 7 }, (_, i) => plus(i - todayIdx))
// Another day this week, in the same month as today (the next day if it can be; on a Saturday at the
// start of a month, Sunday can be in last month, so pick a day from this month instead).
const otherDay =
  weekKeys.find((k) => k > TODAY && k.slice(0, 7) === TODAY.slice(0, 7)) ??
  weekKeys.filter((k) => k < TODAY && k.slice(0, 7) === TODAY.slice(0, 7)).pop() ??
  weekKeys[todayIdx === 6 ? 0 : todayIdx + 1]
const col = (k) => page.locator(`section.day-col[data-day="${k}"]`)
const cell = (k) => page.locator(`.month-cell[data-day="${k}"]`)
const card = (t) => page.getByTestId('plan-card').filter({ hasText: t })
// Step 153: Playwright's one-jump dragTo can miss the browser's drag start; move in small steps like a hand would.
async function dragLikeAPerson(from, to) {
  const a = await from.boundingBox()
  const b = await to.boundingBox()
  const [x0, y0, x1, y1] = [a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2]
  await page.mouse.move(x0, y0)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10)
  await page.mouse.up()
}
const storedTask = (title) =>
  page.evaluate((t) => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks.find((x) => x.title === t), title)
const nextMonthSameDay = (() => {
  const d = new Date()
  const last = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate()
  return key(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), last)))
})()

await step('Planner: opens on Month; Week shows this week with tasks on their days', async () => {
  const t = (id, title, o = {}) => ({ id, title, dueDate: TODAY, createdAt: '2026-12-01T12:00:00', ...o })
  const data = {
    version: 2,
    settings: { name: 'Cameron', lastBackupAt: null },
    projects: [
      { id: 'proj-air-force', name: 'Air Force Preparation', color: '#7db8ff' },
      { id: 'proj-finances', name: 'Personal Finances', color: '#5fd47f' },
    ],
    tasks: [
      t('m', 'Move me', { priority: 'high' }),
      t('c', 'Critical thing', { priority: 'critical' }),
      t('d', 'Done thing', { completed: true, completedAt: new Date().toISOString() }),
      t('x', 'Cancelled thing', { status: 'cancelled', cancelledAt: new Date().toISOString() }),
      t('w', 'Weekly run', { repeat: { unit: 'week', interval: 1 }, projectId: 'proj-air-force' }),
      t('b', 'Monthly bill', { repeat: { unit: 'month', interval: 1, anchorDay: new Date().getDate() }, projectId: 'proj-finances' }),
      t('l', 'Late task', { dueDate: plus(-1) }),
      t('n', 'No date task', { dueDate: null }),
    ],
  }
  await page.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), data)
  await page.reload()
  await nav('Planner')
  // The sidebar opens the Planner on Month.
  await page.locator('.month-cell').first().waitFor()
  assert.equal(await page.getByRole('button', { name: 'Month', exact: true }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  assert.equal(await page.locator('section.day-col').count(), 7)
  assert.match(await col(TODAY).getAttribute('class'), /is-today/)
  const titles = await col(TODAY).getByTestId('plan-card').allTextContents()
  assert.ok(titles[0].startsWith('Critical thing'), `critical first, got ${titles[0]}`)
  assert.ok(titles.at(-1).startsWith('Done thing'), 'completed last')
  assert.match(await card('Done thing').getAttribute('class'), /is-done/)
  assert.equal(await card('Cancelled thing').count(), 0, 'cancelled hidden')
  assert.equal(await card('No date task').count(), 0, 'undated not shown')
  await page.screenshot({ path: `${OUT}/18-planner-week.png` })
})

await step('Calendar on one page (Steps 231, 234): no page scrolling in any view; Schedule and Finances are the same size in every month; busy days say how many more', async () => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await c.newPage()
  try {
    const day = plus(0)
    const [y, m] = day.split('-')
    const tasks = [
      ...Array.from({ length: 9 }, (_, i) => ({ id: `b${i}`, title: `Test busy thing number ${i} with a long name`, dueDate: day })),
      { id: 'i', title: 'Log monthly interest payments', dueDate: day, category: 'personal' },
      { id: 'f', title: 'Test finance chore', dueDate: day, category: 'finance' },
    ]
    const trip = { id: 't', name: 'Test lodge trip', destination: '', stay: 'Test Lodge', startDate: plus(20), endDate: plus(27), status: 'booked', itinerary: { hotelFrom: plus(21), hotelTo: plus(23) } }
    await p.addInitScript((d) => localStorage.setItem('premium-planner:data', d), JSON.stringify({ version: 48, settings: { name: '', backupAuto: false }, projects: [], tasks, travel: { trips: [trip] } }))
    await p.goto(URL)
    await p.locator('.sidenav .nav-item', { hasText: 'Calendar' }).first().click()
    await p.locator('.month-cell').first().waitFor()
    const room = () => p.evaluate(() => { const el = document.querySelector('.main'); return el.scrollHeight - el.clientHeight })
    const view = (name) => p.getByRole('group', { name: 'Planner view' }).getByRole('button', { name }).click()
    const side = (name) => p.getByRole('group', { name: 'Calendar shows' }).getByRole('button', { name, exact: true }).click()
    const cell = p.locator(`.month-cell[data-day="${day}"]`)
    // Where the month, its days, the box beside it and the switch are.
    const frame = () => p.evaluate(() => {
      const at = (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n)).join(' ') }
      const cells = [...document.querySelectorAll('.month-cell, .fc-day')]
      return { grid: at(document.querySelector('.month-grid, .fc-grid')), first: at(cells[0]), last: at(cells.at(-1)), days: cells.length, box: innerWidth > 760 ? at(document.querySelector('.day-panel, .fc-next')) : '', change: at(document.querySelector('.cal-switch')) }
    })
    const same = async (what) => {
      await side('Schedule')
      await p.locator('.month-cell').first().waitFor()
      const schedule = await frame()
      assert.ok((await room()) <= 0, `Schedule, ${what}, scrolls by ${await room()}px`)
      await side('Finances')
      await p.getByTestId('fincal-grid').waitFor()
      assert.deepEqual(await frame(), schedule, what)
      assert.ok((await room()) <= 0, `Finances, ${what}, scrolls by ${await room()}px`)
    }
    assert.deepEqual(await p.getByRole('group', { name: 'Calendar shows' }).getByRole('button').allTextContents(), ['Schedule', 'Finances'])
    for (const [w, h] of [[1280, 720], [1000, 640], [1440, 900], [1920, 1080], [900, 500]]) {
      await p.setViewportSize({ width: w, height: h })
      if (h < 600) {
        await same(`${w}x${h}`)
        await side('Schedule')
        continue
      }
      // Whatever a day shows is whole, and with "+N more" it adds up.
      await p.waitForFunction((d) => {
        const el = document.querySelector(`.month-cell[data-day="${d}"]`)
        const rows = [...el.querySelectorAll('.month-items > li')]
        const more = Number(el.querySelector('.month-more')?.textContent.match(/\d+/)?.[0] ?? 0)
        const bottom = el.getBoundingClientRect().bottom
        return rows.length + more === 9 && [...rows, el.querySelector('.month-more')].filter(Boolean).every((r) => r.getBoundingClientRect().bottom <= bottom + 1)
      }, day, { timeout: 4000 })
      for (const v of ['Hours', 'Week', 'Month']) {
        await view(v)
        assert.ok((await room()) <= 0, `${v} at ${w}x${h} scrolls by ${await room()}px`)
      }
      await same(`${w}x${h}`)
      await side('Schedule')
    }
    await p.screenshot({ path: `${OUT}/231-one-page.png` })
    // A month with six weeks still fits (found by stepping through a year).
    for (let i = 0; i < 12; i++) {
      await p.getByRole('button', { name: 'Next month' }).click()
      await same(`month ${i + 1} after ${y}-${m}`)
    }
    await p.getByRole('button', { name: 'This month' }).click()
    // The chosen day is beside the month; the two money tasks are on Finances, not here or in the count.
    await side('Schedule')
    await cell.locator('.month-date').click()
    const panel = p.locator('.day-panel')
    assert.match(await panel.getByTestId('day-panel-facts').textContent(), /^9 tasks/)
    assert.doesNotMatch(await panel.textContent(), /interest|finance chore/)
    // A phone: the same size too, and only the list under the month scrolls.
    await p.setViewportSize({ width: 390, height: 844 })
    await p.getByRole('group', { name: 'Planner view' }).getByRole('button', { name: 'Month' }).click()
    for (let i = 0; i < 6; i++) {
      await same(`phone, month ${i}`)
      await p.getByRole('button', { name: 'Next month' }).click()
    }
    await p.screenshot({ path: `${OUT}/234-phone-finances.png` })
    await p.getByRole('group', { name: 'Show', exact: true }).getByRole('button', { name: '14 days' }).click()
    assert.ok((await room()) <= 0, 'the next 14 days scroll in their own box')
    await side('Schedule')
    await p.getByTestId('planner-strip').waitFor()
    assert.ok((await room()) <= 0, 'the week scrolls in its own box')
    await p.setViewportSize({ width: 1280, height: 820 })
    // The trip's card counts the hotel's own nights, not the trip's.
    await p.locator('.sidenav .nav-item', { hasText: 'Travel' }).first().click()
    assert.match(await p.getByTestId('trip-plan-facts').textContent(), /Test Lodge · 2 nights/)
  } finally {
    await c.close()
  }
})

await step('Planner: overdue tasks stay on their date, marked red', async () => {
  if (todayIdx === 0) await page.getByRole('button', { name: 'Previous week' }).click()
  assert.match(await col(plus(-1)).getByTestId('plan-card').filter({ hasText: 'Late task' }).getAttribute('class'), /is-overdue/)
  assert.match(await card('Late task').textContent(), /Overdue/)
  if (todayIdx === 0) await page.getByRole('button', { name: 'This week' }).click()
  assert.equal(await page.getByRole('button', { name: 'This week' }).isDisabled(), true, 'already on this week')
})

await step('Planner: drag a task to another day moves it', async () => {
  await dragLikeAPerson(card('Move me'), col(otherDay))
  await col(otherDay).getByTestId('plan-card').filter({ hasText: 'Move me' }).waitFor()
  assert.equal((await storedTask('Move me')).dueDate, otherDay)
  assert.equal(await col(TODAY).getByTestId('plan-card').filter({ hasText: 'Move me' }).count(), 0)
})

await step('Planner: completed tasks cannot be dragged; ticking works from the card', async () => {
  assert.equal(await card('Done thing').getAttribute('draggable'), null)
  await page.getByRole('button', { name: 'Mark "Critical thing" as done' }).click()
  assert.match(await card('Critical thing').getAttribute('class'), /is-done/)
  await page.getByRole('button', { name: 'Mark "Critical thing" as not done' }).click()
})

await step('Planner: next week shows a faint preview of a weekly task', async () => {
  await page.getByRole('button', { name: 'Next week' }).click()
  const preview = col(plus(7)).getByTestId('preview').filter({ hasText: 'Weekly run' })
  await preview.waitFor()
  assert.equal(await preview.getByRole('button').count(), 0, 'previews cannot be ticked')
  assert.equal(await page.getByTestId('plan-card').filter({ hasText: 'Weekly run' }).count(), 0, 'not a real task')
  await page.getByRole('button', { name: 'This week' }).click()
})

await step('Planner: "+" on a day adds a task on that day', async () => {
  await col(otherDay).locator('.day-add').click()
  assert.equal(await page.getByRole('dialog').locator('input[type=date]').inputValue(), otherDay)
  await page.getByPlaceholder('What needs to get done?').fill('Added from planner')
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await col(otherDay).getByTestId('plan-card').filter({ hasText: 'Added from planner' }).waitFor()
})

await step('Planner: clicking a card opens the task to edit', async () => {
  await card('Late task').or(card('Move me')).first().locator('.plan-body').click()
  await page.getByRole('dialog').getByText('Edit task').waitFor()
  await page.keyboard.press('Escape')
})

await step('Planner: filter by project', async () => {
  await page.getByLabel('Show project').selectOption({ label: 'Air Force Preparation' })
  const shown = await page.getByTestId('plan-card').allTextContents()
  assert.deepEqual(shown.map((x) => x.replace(/Overdue|In progress|Waiting/g, '').trim()), ['Weekly run'])
  await page.getByLabel('Show project').selectOption({ label: 'No project' })
  assert.equal(await card('Weekly run').count(), 0)
  assert.ok((await card('Move me').count()) === 1)
  await page.getByLabel('Show project').selectOption({ label: 'All projects' })
})

await step('Planner: month view shows the calendar with today highlighted', async () => {
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  assert.match(await cell(TODAY).getAttribute('class'), /is-today/)
  assert.ok((await cell(TODAY).getByTestId('plan-card').count()) >= 1)
  assert.match(await page.locator('.day-panel h2').textContent(), new RegExp(String(new Date().getDate())))
  await page.screenshot({ path: `${OUT}/19-planner-month.png` })
})

await step('Planner: clicking a day shows its tasks below the calendar', async () => {
  await cell(otherDay).locator('.month-date').click()
  assert.match(await cell(otherDay).getAttribute('class'), /is-selected/)
  const panel = page.locator('.day-panel')
  assert.ok((await panel.getByTestId('task').filter({ hasText: 'Move me' }).count()) === 1 || otherDay.slice(0, 7) !== TODAY.slice(0, 7))
})

await step('Planner: drag in month view moves the task', async () => {
  const target = plus(14) // two weeks out, may be next month
  if (target.slice(0, 7) !== TODAY.slice(0, 7)) {
    // keep the test inside this month's grid: the grid includes some days of next month
    if ((await cell(target).count()) === 0) return
  }
  // The full-width month has taller rows: use a taller window so both days are on screen while dragging.
  await page.setViewportSize({ width: 1280, height: 1300 })
  await dragLikeAPerson(cell(TODAY).getByTestId('plan-card').filter({ hasText: 'Critical thing' }), cell(target))
  await cell(target).getByTestId('plan-card').filter({ hasText: 'Critical thing' }).waitFor()
  await page.setViewportSize({ width: 1280, height: 820 })
  assert.equal((await storedTask('Critical thing')).dueDate, target)
})

await step('Planner: next month shows a preview of a monthly bill', async () => {
  await page.getByRole('button', { name: 'Next month' }).click()
  await cell(nextMonthSameDay).getByTestId('preview').filter({ hasText: 'Monthly bill' }).waitFor()
  await cell(nextMonthSameDay).locator('.month-date').click()
  await page.locator('.day-panel').getByText('Repeats coming up').waitFor()
  await page.screenshot({ path: `${OUT}/20-planner-next-month.png` })
  await page.getByRole('button', { name: 'This month' }).click()
})

await step('Planner (computer, Step 171 PN1): the counts are the headline, the chosen day sits beside the month', async () => {
  const summary = page.getByTestId('planner-summary')
  const monthName = new Date().toLocaleDateString(undefined, { month: 'long' })
  assert.match(await summary.textContent(), new RegExp(`^${monthName}: \\d+ tasks?`))
  assert.match(await page.locator('.nw-eyebrow').textContent(), /^Planner · Month$/)
  assert.match(await page.getByTestId('summary-done').textContent(), /^\d+ done$/)
  if (plus(-1).slice(0, 7) === TODAY.slice(0, 7)) assert.match(await page.getByTestId('summary-overdue').textContent(), /^\d+ overdue$/)
  const grid = await page.locator('.month-grid').boundingBox()
  let panel = await page.locator('.day-panel').boundingBox()
  assert.ok(panel.x >= grid.x + grid.width, 'the day panel sits beside the calendar at 1280px')
  assert.ok(grid.width > 600, `the month is still roomy beside the sidebar and the day panel, got ${grid.width}`) // Step 196: the sidebar takes its share of 1280px
  await page.setViewportSize({ width: 1100, height: 820 })
  panel = await page.locator('.day-panel').boundingBox()
  const grid2 = await page.locator('.month-grid').boundingBox()
  assert.ok(panel.x >= grid2.x + grid2.width, 'beside the calendar at 1100px too')
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.screenshot({ path: `${OUT}/92-planner-month-wide.png` })
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  assert.match(await summary.textContent(), /^Week of \w+ \d+: \d+ tasks?/)
  await page.screenshot({ path: `${OUT}/93-planner-week-wide.png` })
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await page.setViewportSize({ width: 1280, height: 820 })
})

await step('Planner (Step 76): tabs Hours · Week · Month; category chips and colours; the day panel in parts', async () => {
  assert.deepEqual(await page.getByRole('group', { name: 'Planner view' }).getByRole('button').allTextContents(), ['Hours', 'Week', 'Month'])
  // A month chip's colour is its category's colour, not its priority's.
  const chip = cell(TODAY).getByTestId('plan-card').first()
  const [prio, cat] = await chip.evaluate((el) => [el.style.getPropertyValue('--prio'), el.dataset.category])
  const color = await page.evaluate((id) => {
    const data = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    return (data.categories ?? []).find((c) => c.id === id)?.color
  }, cat)
  if (color) assert.equal(prio.toLowerCase(), color.toLowerCase())
  // The category dropdown filters (back from chips in Step 81); "All categories" shows everything.
  const catSelect = page.getByLabel('Category filter', { exact: true })
  const before = await page.locator('.month-grid').getByTestId('plan-card').count()
  await catSelect.selectOption({ label: 'Errands' })
  assert.equal(await page.locator('.month-grid').getByTestId('plan-card').count(), 0)
  await catSelect.selectOption({ label: 'All categories' })
  assert.equal(await page.locator('.month-grid').getByTestId('plan-card').count(), before)
  // The day panel: facts, Important dates, then With a time / Any time.
  await cell(TODAY).locator('.month-date').click()
  const panel = page.locator('.day-panel')
  assert.match(await panel.getByTestId('day-panel-facts').textContent(), /^\d+ tasks? · \d+ done$/)
  assert.match(await panel.getByTestId('day-panel-dates').textContent(), /Important dates/)
  assert.match(await panel.getByTestId('day-panel-anytime').textContent(), /Any time/)
  assert.match(await panel.getByTestId('day-panel-timed').textContent(), /With a time/)
  // Long names wrap instead of being cut off with "…", unless the day is too full for that (Step 231).
  // (In a taller window: at the end of a month, everything above can be on one crowded day.)
  await page.setViewportSize({ width: 1280, height: 1300 })
  assert.equal(await page.locator('.month-cell:not(.is-tight) .month-chip .plan-text').first().evaluate((el) => getComputedStyle(el).whiteSpace), 'normal')
  await page.setViewportSize({ width: 1280, height: 820 })
})

// ---------- Times & duration ----------
const durationButton = (label) => page.getByRole('dialog').locator('label.segment').filter({ hasText: new RegExp(`^${label}$`) })
const todaySection = () => page.getByTestId('today-list')

await step('Times: add a task with a time and a quick duration', async () => {
  await nav('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').fill('Morning workout')
  await moreOptions()
  await page.getByLabel('Time', { exact: true }).fill('07:00')
  await durationButton('1h').click()
  await page.getByRole('dialog').getByText('7:00 – 8:00 AM').waitFor()
  await page.screenshot({ path: `${OUT}/21-time-form.png` })
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  assert.match(await taskByTitle('Morning workout').textContent(), /7:00 – 8:00 AM · 1h/)
})

await step('Times: custom duration (and a bad one is rejected)', async () => {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').fill('Evening study')
  await moreOptions()
  await page.getByLabel('Time', { exact: true }).fill('19:30')
  await durationButton('Custom').click()
  await page.getByLabel('Duration hours').fill('0')
  await page.getByLabel('Duration minutes').fill('0')
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await page.getByText(/Custom duration must be/).waitFor()
  await page.getByLabel('Duration hours').fill('1')
  await page.getByLabel('Duration minutes').fill('15')
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  assert.match(await taskByTitle('Evening study').textContent(), /7:30 – 8:45 PM · 1h 15m/)
})

await step('Times: timed tasks come first in time order', async () => {
  // (late tasks come first; after them, the ones with a time in time order)
  const titles = await todaySection().locator('[data-testid=task]:not([data-group=overdue]) .task-title').allTextContents()
  assert.deepEqual(titles.slice(0, 2), ['Morning workout', 'Evening study'])
})

await step('Times: Today shows planned time', async () => {
  assert.equal(await page.getByTestId('stat-planned').locator('b').textContent(), '2h 15m')
  assert.equal(await page.getByTestId('stat-planned').locator('small').textContent(), '0m done · 2 timed tasks')
  await page.getByRole('button', { name: 'Mark "Morning workout" as done' }).click()
  assert.equal(await page.getByTestId('stat-planned').locator('small').textContent(), '1h done · 2 timed tasks')
  await page.getByRole('button', { name: 'Mark "Morning workout" as not done' }).click()
})

await step('Today (computer): one list, with a slim timeline of the day beside it', async () => {
  const blocks = page.getByTestId('ribbon-block')
  assert.deepEqual(await blocks.locator('.today-ribbon-label').allTextContents(), ['Morning workout', 'Evening study'])
  const mins = new Date().getHours() * 60 + new Date().getMinutes()
  assert.equal(await page.getByTestId('ribbon-now').count(), mins >= 6 * 60 && mins <= 22 * 60 ? 1 : 0)
  assert.match(await page.getByTestId('ribbon-stats').textContent(), /^2h 15m planned · 0m done · .* of day left$/)
  if (mins >= 8 * 60 && mins < 19 * 60 + 30) assert.match(await blocks.first().getAttribute('class'), /is-missed/)
  await page.getByRole('button', { name: 'Mark "Morning workout" as done' }).click()
  assert.match(await blocks.first().getAttribute('class'), /is-done/)
  // Done tasks stay in the list, in time order, crossed off.
  // (late tasks come first; after them, the ones with a time in time order)
  const titles = await todaySection().locator('[data-testid=task]:not([data-group=overdue]) .task-title').allTextContents()
  assert.deepEqual(titles.slice(0, 2), ['Morning workout', 'Evening study'])
  assert.equal(await todaySection().locator('[data-testid=task]:not([data-group=overdue])').first().getAttribute('data-group'), 'done')
  await blocks.first().click()
  await page.getByRole('dialog').getByText('Edit task').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Mark "Morning workout" as not done' }).click()
  assert.equal(await page.locator('.progress-card').count(), 0, 'the old progress bar is gone')
  // Step 169 (TD1): the slim "Your day" timeline sits beside the list; the progress ring became the strip.
  assert.equal(await page.getByTestId('today-progress-card').count(), 0)
  const list = await todaySection().boundingBox()
  const side = await page.getByTestId('today-ribbon').boundingBox()
  assert.ok(side.x >= list.x + list.width, 'Your day beside the list')
  assert.equal(await page.getByTestId('today-ribbon').locator('h2').textContent(), 'Your day')
  assert.deepEqual(await page.getByTestId('today-strip').locator('.nw-label').allTextContents(), ['Left to do', 'Planned time', 'Habits on track', 'Dates to note'])
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.screenshot({ path: `${OUT}/94-today-wide.png` })
  // The title has its own line above the details, so it isn't cut short.
  const row = todaySection().getByTestId('task').filter({ hasText: 'Evening study' })
  assert.ok((await row.locator('.task-meta').boundingBox()).y >= (await row.locator('.task-title').boundingBox()).y + 15, 'details under the title')
  await page.setViewportSize({ width: 1280, height: 820 })
})

await step('Times: editing shows saved values; clearing the time keeps the duration', async () => {
  await page.getByRole('button', { name: 'Edit "Morning workout"' }).click()
  assert.equal(await page.getByLabel('Time', { exact: true }).inputValue(), '07:00')
  assert.match(await durationButton('1h').getAttribute('class'), /is-selected/)
  await page.getByRole('button', { name: 'Clear time' }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  const text = await taskByTitle('Morning workout').textContent()
  assert.match(text, /1h/)
  assert.doesNotMatch(text, /AM/)
  const saved = await storedTask('Morning workout')
  assert.equal(saved.time, null)
  assert.equal(saved.duration, 60)
})

await step('Times: Planner shows times and each day\'s planned total', async () => {
  await nav('Planner')
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  assert.match(await col(TODAY).getByTestId('plan-card').filter({ hasText: 'Evening study' }).textContent(), /7:30p1h 15m/)
  assert.equal(await col(TODAY).locator('.day-total').textContent(), '2h 15m planned')
  const first = await col(TODAY).getByTestId('plan-card').first().textContent()
  assert.ok(first.startsWith('Evening study'), `timed task first, got ${first}`)
  await page.screenshot({ path: `${OUT}/22-planner-times.png` })
})

await step('Times: saved after reload', async () => {
  await page.reload()
  await nav('Today')
  assert.match(await taskByTitle('Evening study').textContent(), /7:30 – 8:45 PM · 1h 15m/)
})

// ---------- Dashboard ----------

await step('Dashboard: opens first, with greeting, overdue alert and today\'s tasks', async () => {
  const at = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString()
  const t = (id, title, o = {}) => ({ id, title, dueDate: TODAY, createdAt: '2026-12-01T12:00:00', ...o })
  const data = {
    version: 2,
    settings: { name: 'Cameron', lastBackupAt: null },
    projects: [
      { id: 'proj-air-force', name: 'Air Force Preparation', color: '#7db8ff', targetDate: plus(40) },
      { id: 'proj-finances', name: 'Personal Finances', color: '#5fd47f' },
    ],
    tasks: [
      t('o', 'Old chore', { dueDate: plus(-2) }),
      t('late', 'Timed later', { time: '23:59', duration: 1 }),
      t('run', 'Run 2 miles', { projectId: 'proj-air-force', duration: 30 }),
      t('done', 'Done today', { completed: true, completedAt: at(0), projectId: 'proj-air-force' }),
      t('y', 'Did yesterday', { dueDate: plus(-1), completed: true, completedAt: at(1) }),
      t('wait', 'Hear back from recruiter', { status: 'waiting', dueDate: plus(2) }),
    ],
    bills: [{ id: 'rent', name: 'Pay rent', dueDate: plus(3), repeat: { unit: 'week', interval: 1 } }],
  }
  await page.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), data)
  await page.reload()
  assert.equal(await page.locator('.sidenav-nav .nav-item.is-active').textContent(), 'Home')
  assert.match(await page.getByRole('heading', { level: 1 }).textContent(), /, Cameron\.$/)
  const panel = homeRoom('Planner')
  assert.equal(await panel.getByTestId('life-tasks-big').textContent(), '3 left')
  assert.deepEqual(await panel.getByTestId('life-task').locator('.ld-title').allTextContents(), ['Old chore', 'Timed later', 'Run 2 miles'])
  assert.match(await panel.getByTestId('life-task').first().textContent(), /late$/)
  assert.match(await panel.getByTestId('life-task').nth(1).textContent(), /11:59 PM$/)
  await page.screenshot({ path: `${OUT}/23-dashboard.png` })
})

await step('Dashboard: ticking a task in the Planner room works and updates the number', async () => {
  const left = homeRoom('Planner').getByTestId('life-tasks-big')
  await homeRoom('Planner').getByRole('button', { name: 'Mark "Run 2 miles" as done' }).click()
  assert.equal(await left.textContent(), '2 left')
  // Put it back from Today.
  await goTo('Today')
  await page.getByRole('button', { name: 'Mark "Run 2 miles" as not done' }).click()
  await goDashboard()
  assert.equal(await left.textContent(), '3 left')
})

await step('Dashboard: Home is short: no Needs you, page links, habits, projects or health (Step 201)', async () => {
  const text = await page.locator('main').textContent()
  assert.doesNotMatch(text, /needs? you|habit|project|streak|energy/i)
  assert.equal(await page.locator('.hr-room').count(), 3)
  for (const name of ['Wealth', 'Planner', 'Life']) assert.ok((await homeRoom(name).locator('.hr-row').count()) <= 3, `${name} has at most three rows`)
})

await step('Dashboard: the next bill opens Bills; a late one says so', async () => {
  const bill = homeRoom('Wealth').getByTestId('home-bill')
  assert.match(await bill.textContent(), /^Pay rent · \w+ \d+/)
  await bill.getByRole('button').click()
  await page.getByTestId('bills-headline').waitFor()
  await goDashboard()
})

await step('Home: rooms open their pages, and the next 7 days lists what is coming', async () => {
  await goDashboard()
  // Each room's Open button goes to its main page.
  await page.getByRole('button', { name: 'Open Planner' }).click()
  assert.match(await page.locator('.nav-item.is-active').first().textContent(), /^Today/)
  await goDashboard()
  await page.getByRole('button', { name: 'Open Life' }).click()
  await page.getByTestId('dates-subtitle').waitFor()
  await goDashboard()
  await page.getByRole('button', { name: 'Open Wealth' }).click()
  await page.getByTestId('overview-band').waitFor()
  await goDashboard()
  // The strip starts today; tasks due today are listed under it, and a day opens in the Planner.
  const days = page.getByTestId('home-day')
  assert.equal(await days.count(), 7)
  assert.match(await days.first().locator('.hr-day-head').textContent(), /^Today \d+$/)
  assert.ok((await days.first().locator('.hr-day-item').count()) >= 1, 'today has something on it')
  // Step 154.1: in a 1280 × 900 window Home fits without scrolling.
  await page.setViewportSize({ width: 1280, height: 900 })
  assert.ok(await page.locator('main').evaluate((m) => m.scrollHeight <= m.clientHeight + 2), 'Home fits one screen')
  await deskAgain()
  await days.nth(1).locator('.hr-day-head').click()
  await pageTabOn().filter({ hasText: /^Calendar$/ }).waitFor() // the Planner is the Calendar tab of Calendar
  assert.equal(await sideOn().textContent(), 'Calendar')
  assert.deepEqual(await pageTabLabels(), ['Calendar', 'Agenda', 'Dates'])
  await goDashboard()
})

// ---------- Search & category filter ----------
// On a computer the sidebar's "Search or jump to" button (also "/" and Ctrl K) opens a palette over the
// page; "See all results" (Ctrl+Enter) opens the Search page, which has the search box itself.
const searchBox = () => page.locator('.search-view').getByRole('searchbox', { name: 'Search tasks' })
const palette = () => page.getByRole('dialog', { name: 'Search or jump to' })
const paletteBox = () => palette().getByRole('combobox', { name: 'Search or jump to' })
// Opens the Search page from wherever you are (the palette's "Search" destination).
async function openSearchPage() {
  if (await searchBox().count()) return
  await page.locator('.sidenav').getByRole('button', { name: 'Search or jump to' }).click()
  await paletteBox().fill('search')
  await palette().getByRole('option', { name: /^Search/ }).first().click()
  await searchBox().waitFor()
}
const resultSection = (name) => page.locator('.task-section', { has: page.locator('h3', { hasText: new RegExp(`^${name}`) }) })

await step('Search: "/" opens Search or jump to; all results shows matches from titles, notes and steps', async () => {
  const t = (id, title, o = {}) => ({ id, title, dueDate: TODAY, createdAt: '2026-12-01T12:00:00', ...o })
  const data = {
    version: 2,
    settings: { name: 'Cameron', lastBackupAt: null },
    projects: [],
    tasks: [
      t('a', 'Pay off AMEX', { category: 'finance' }),
      t('b', 'Card bill', { category: 'finance', dueDate: plus(2), notes: 'AMEX statement arrives' }),
      t('c', 'Bank stuff', { category: 'admin', subtasks: [{ id: 's1', title: 'Call AMEX', done: false }] }),
      t('d', 'Paid AMEX October', { category: 'finance', completed: true, completedAt: new Date().toISOString() }),
      t('e', 'Run 2 miles', { category: 'air-force' }),
      t('f', 'Grocery run', { category: 'errands', dueDate: plus(1) }),
    ],
  }
  await page.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), data)
  await page.reload()
  await page.locator('main').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('/')
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Search or jump to' && Boolean(document.activeElement.closest('[role="dialog"]')))
  // With nothing typed the palette offers things to start and every page to jump to.
  assert.deepEqual(await palette().locator('.gl-cmd-heading').allTextContents(), ['Actions', 'Go to'])
  assert.ok((await palette().getByTestId('cmd-pages').getByRole('option').count()) >= 28, 'all the pages and their tab views')
  await page.keyboard.type('amex')
  // The same search as the results page, the best few shown: open tasks first; arrows move, the first is chosen.
  assert.equal(await palette().getByTestId('cmd-found').locator('.gl-cmd-heading').textContent(), 'Found · 4')
  assert.deepEqual(await palette().getByTestId('cmd-found').locator('.gl-cmd-title').allTextContents(), ['Pay off AMEX', 'Bank stuff', 'Card bill', 'Paid AMEX October', 'See all results'])
  assert.equal(await palette().locator('[role=option][aria-selected=true] .gl-cmd-title').textContent(), 'Pay off AMEX')
  await page.keyboard.press('ArrowDown')
  assert.equal(await palette().locator('[role=option][aria-selected=true] .gl-cmd-title').textContent(), 'Bank stuff')
  assert.match(await palette().getByTestId('cmd-actions').textContent(), /New task “amex”/)
  // Enter on a task opens it; Esc there, then the palette again: "See all results" opens the Search page.
  await page.keyboard.press('Enter')
  assert.equal(await page.getByRole('dialog').getByPlaceholder('What needs to get done?').inputValue(), 'Bank stuff')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.locator('main').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('/')
  await paletteBox().fill('amex')
  await palette().getByRole('option', { name: 'See all results' }).click()
  await palette().waitFor({ state: 'detached' })
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Results for “amex”')
  assert.match(await page.locator('.subtitle').first().textContent(), /4 results: 4 tasks/)
  assert.deepEqual(await resultSection('Open').locator('.task-title').allTextContents(), ['Pay off AMEX', 'Bank stuff', 'Card bill'])
  assert.deepEqual(await resultSection('Completed').locator('.task-title').allTextContents(), ['Paid AMEX October'])
  assert.match(await page.locator('.search-view').getAttribute('class'), /compact-tasks/, 'compact rows on a computer')
  await page.screenshot({ path: `${OUT}/24-search.png` })
})

await step('Search: results update as you type; no-match message', async () => {
  await searchBox().fill('amex statement')
  assert.deepEqual(await page.locator('.task-title').allTextContents(), ['Card bill'])
  await searchBox().fill('zzzz')
  await page.getByText('Nothing matches.').waitFor()
})

await step('Search: tick a task from the results', async () => {
  await searchBox().fill('amex')
  await page.getByRole('button', { name: 'Mark "Pay off AMEX" as done' }).click()
  assert.ok((await resultSection('Completed').locator('.task-title').allTextContents()).includes('Pay off AMEX'))
  await page.getByRole('button', { name: 'Mark "Pay off AMEX" as not done' }).click()
})

await step('Search: Esc clears the box', async () => {
  await searchBox().focus()
  await page.keyboard.press('Escape')
  assert.equal(await searchBox().inputValue(), '')
})

await step('Search (Step 122): needs 3 letters, remembers recent searches, and the box clears when you leave', async () => {
  await searchBox().fill('am')
  await page.getByTestId('search-too-short').waitFor()
  assert.equal(await page.locator('.task-title').count(), 0, 'no results for two letters')
  await searchBox().fill('amex')
  await page.locator('.task-title', { hasText: 'Pay off AMEX' }).waitFor()
  await nav('Today')
  assert.equal(await page.evaluate(() => document.querySelector('.main').scrollTop), 0, 'pages open at the top')
  // The palette offers the recent search; picking it types it in.
  await page.locator('.sidenav').getByRole('button', { name: 'Search or jump to' }).click()
  await palette().getByTestId('cmd-recent').getByRole('option', { name: /amex/ }).click()
  assert.equal(await paletteBox().inputValue(), 'amex')
  await page.keyboard.press('Escape')
  await palette().waitFor({ state: 'detached' })
  await openSearchPage() // an empty search opens the page with your recent searches
  assert.equal(await searchBox().inputValue(), '', 'the box is empty after leaving the results')
  await page.getByTestId('search-recent').getByRole('button', { name: 'amex' }).click()
  assert.equal(await searchBox().inputValue(), 'amex')
  await page.locator('.task-title', { hasText: 'Pay off AMEX' }).waitFor()
  await searchBox().fill('')
})

await step('Pop-ups (Step 123): Tab and Shift+Tab stay inside the window, and closing it puts the focus back', async () => {
  const add = page.getByRole('button', { name: 'Add task' }).first()
  await nav('Today')
  await add.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.waitFor()
  const inside = () => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab')
    assert.ok(await inside(), `Tab ${i + 1} left the pop-up`)
  }
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Shift+Tab')
    assert.ok(await inside(), `Shift+Tab ${i + 1} left the pop-up`)
  }
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Add task', 'focus goes back to the button that opened it')
})

await step('Search: "/" and "n" type normally inside the task form and the results page box', async () => {
  await nav('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').pressSequentially('a/b')
  assert.equal(await page.getByPlaceholder('What needs to get done?').inputValue(), 'a/b')
  await discardForm()
  await openSearchPage()
  await searchBox().pressSequentially('n/N')
  assert.equal(await searchBox().inputValue(), 'n/N')
  assert.equal(await page.locator('[role="menu"], [role="dialog"]').count(), 0, 'no shortcut while typing')
  await searchBox().fill('')
  await nav('Today')
})

await step('Filter: choosing a category filters Today and shows a chip', async () => {
  assert.equal(await tasks().count(), 4) // 3 due today + 1 completed today
  await page.getByLabel('Category filter', { exact: true }).selectOption({ label: 'Finance' })
  assert.match(await page.getByTestId('filter-chip').textContent(), /Showing: Finance/)
  assert.deepEqual(await page.locator('.task-title').allTextContents(), ['Pay off AMEX', 'Paid AMEX October'])
  assert.match(await page.locator('.nav-item', { hasText: 'Today' }).textContent(), /3/, 'sidebar count unfiltered')
  await page.screenshot({ path: `${OUT}/25-filter-today.png` })
})

await step('Filter: stays on across Upcoming, Planner and Search', async () => {
  await nav('Upcoming')
  await page.getByTestId('filter-chip').waitFor()
  assert.deepEqual(await page.locator('.task-title').allTextContents(), ['Card bill'])
  await nav('Planner')
  // On the Planner the filter is the same dropdown again (Step 81).
  await page.getByTestId('filter-chip').waitFor()
  assert.equal(await page.getByLabel('Category filter', { exact: true }).inputValue(), 'finance')
  assert.equal(await card('Grocery run').count(), 0)
  assert.equal(await card('Pay off AMEX').count(), 1)
  await openSearchPage()
  await searchBox().fill('amex')
  assert.equal(await page.locator('.task-title').filter({ hasText: 'Bank stuff' }).count(), 0, 'admin task filtered out')
})

await step('Filter: the Dashboard always shows everything', async () => {
  await goDashboard()
  assert.equal(await page.getByTestId('filter-chip').count(), 0)
  assert.ok((await homeRoom('Planner').locator('.ld-title').allTextContents()).includes('Run 2 miles'))
})

await step('Filter: the chip clears it; reopening the app resets it', async () => {
  await nav('Today')
  await page.getByRole('button', { name: 'Clear category filter' }).click()
  assert.equal(await tasks().count(), 4)
  await page.getByLabel('Category filter', { exact: true }).selectOption({ label: 'Errands' })
  await page.reload()
  await nav('Today')
  assert.equal(await page.getByLabel('Category filter', { exact: true }).inputValue(), 'all')
})

// ---------- Editable categories ----------
const catRow = (name) => page.getByTestId('category-row').filter({ hasText: name })
const goSettings = () => openSettings('Categories')
const formCategoryOptions = async () => {
  await nav('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await moreOptions()
  const options = await page.getByRole('dialog').getByLabel('Category', { exact: true }).locator('option').allTextContents()
  const selected = await page.getByRole('dialog').getByLabel('Category', { exact: true }).inputValue()
  await page.keyboard.press('Escape')
  return { options, selected }
}

await step('Categories: old data is upgraded with the 11 categories (copy kept)', async () => {
  const t = (id, title, o = {}) => ({ id, title, dueDate: TODAY, createdAt: '2026-12-01T12:00:00', ...o })
  const v2 = {
    version: 2,
    settings: { name: 'Cameron', lastBackupAt: null },
    projects: [],
    tasks: [
      t('g', 'Buy groceries', { category: 'errands' }),
      t('p', 'Pick up dry cleaning', { category: 'errands' }),
      t('r', 'Pay rent', { category: 'finance' }),
    ],
  }
  await page.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), v2)
  await page.reload()
  await openSettings('Categories')
  assert.equal(await page.getByTestId('category-row').count(), 11)
  assert.match(await catRow('Finance').textContent(), /1 task/)
  assert.doesNotMatch(await catRow('Finance').textContent(), /Bills/, 'Finance is a normal category now')
  assert.match(await catRow('Personal').textContent(), /Default/)
  assert.match(await catRow('Errands').textContent(), /2 tasks/)
  const kept = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:copy-before-upgrade-v2'))
  assert.ok(kept && JSON.parse(kept).version === 2)
})

await step('Categories: rename and recolor shows everywhere', async () => {
  await page.getByRole('button', { name: 'Edit "Errands"' }).click()
  await page.getByLabel('Category name').fill('Shopping & errands')
  await page.getByRole('group', { name: 'Color' }).getByRole('button', { name: 'Color 10' }).click()
  await page.locator('.category-editor').getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('Saved "Shopping & errands".').waitFor()
  await nav('Today')
  assert.match(await taskByTitle('Buy groceries').textContent(), /Shopping & errands/)
  // The label uses the new colour (on cream its words are darkened a little, so check the colour it was given).
  const color = await taskByTitle('Buy groceries').locator('.chip').evaluate((el) => getComputedStyle(el).getPropertyValue('--chip').trim().toLowerCase())
  assert.equal(color, '#d98cf0')
})

await step('Categories: add one (name required, no duplicates); it appears in the form and filter', async () => {
  await openSettings('Categories')
  await page.getByRole('button', { name: 'Add category' }).click()
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByText('Please give the category a name.').waitFor()
  await page.getByLabel('Category name').fill('work')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByText('You already have a category with this name.').waitFor()
  await page.getByLabel('Category name').fill('Fitness goals')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  assert.equal(await page.getByTestId('category-row').count(), 12)
  const { options } = await formCategoryOptions()
  assert.equal(options.at(-1), 'Fitness goals')
  const filterOptions = await page.getByLabel('Category filter', { exact: true }).locator('option').allTextContents()
  assert.ok(filterOptions.includes('Fitness goals'))
})

await step('Categories: reorder changes the order in every list', async () => {
  await openSettings('Categories')
  await page.getByRole('button', { name: 'Move "Fitness goals" up' }).click()
  await page.getByRole('button', { name: 'Move "Fitness goals" up' }).click()
  const names = await page.getByTestId('category-row').locator('.category-name').allTextContents()
  assert.deepEqual(names.slice(-3), ['Fitness goals', 'Air Force Prep', 'Other'])
  assert.equal(await page.getByRole('button', { name: 'Move "Personal" up' }).isDisabled(), true)
  const { options } = await formCategoryOptions()
  assert.deepEqual(options.slice(-3), ['Fitness goals', 'Air Force Prep', 'Other'])
})

await step('Categories: choose the default for new tasks', async () => {
  await openSettings('Categories')
  await page.getByLabel('Default category for new tasks').selectOption({ label: 'Work' })
  assert.match(await catRow('Work').textContent(), /Default/)
  const { selected } = await formCategoryOptions()
  assert.equal(selected, 'work')
})

await step('Categories: the default cannot be deleted (Finance is a normal category now)', async () => {
  await openSettings('Categories')
  assert.equal(await page.getByRole('button', { name: 'Delete "Finance"' }).isDisabled(), false)
  assert.equal(await page.getByRole('button', { name: 'Delete "Work"' }).isDisabled(), true)
  assert.equal(await page.getByRole('button', { name: 'Delete "Personal"' }).isDisabled(), false)
  await page.setViewportSize({ width: 1280, height: 1300 })
  await page.screenshot({ path: `${OUT}/26-categories.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
})

await step('Categories: deleting one moves its tasks to the category you choose', async () => {
  await page.getByRole('button', { name: 'Delete "Shopping & errands"' }).click()
  await page.getByText('2 tasks use "Shopping & errands"').waitFor()
  await page.getByLabel('Move tasks to').selectOption({ label: 'Household' })
  await page.getByRole('button', { name: 'Move tasks & delete' }).click()
  await page.getByText('moved 2 tasks to Household').waitFor()
  assert.equal(await catRow('Shopping & errands').count(), 0)
  await nav('Today')
  assert.match(await taskByTitle('Buy groceries').textContent(), /Household/)
  assert.match(await taskByTitle('Pick up dry cleaning').textContent(), /Household/)
})

await step('Categories: deleting the filtered category switches the filter off', async () => {
  await page.getByLabel('Category filter', { exact: true }).selectOption({ label: 'Travel' })
  await openSettings('Categories')
  await page.getByRole('button', { name: 'Delete "Travel"' }).click()
  await page.getByRole('button', { name: 'Delete category' }).click()
  await nav('Today')
  assert.equal(await page.getByLabel('Category filter', { exact: true }).inputValue(), 'all')
  assert.equal(await page.getByTestId('filter-chip').count(), 0)
})

await step('Categories: changes are saved after reload', async () => {
  await page.reload()
  await openSettings('Categories')
  const names = await page.getByTestId('category-row').locator('.category-name').allTextContents()
  assert.equal(names.length, 10)
  assert.ok(names.includes('Fitness goals') && !names.includes('Travel'))
  assert.match(await catRow('Work').textContent(), /Default/)
})

// ---------- Habits & routines ----------
const goHabits = () => goTo('Habits & Routines')
const habitCard = (name) => page.getByTestId('habit').filter({ has: page.getByRole('heading', { name, exact: true }) })
const routineCard = (name) => page.getByTestId('routine').filter({ has: page.getByRole('heading', { name, exact: true }) })
// The week sheet (Step 73): a square per day; tapping one opens a panel for that day.
const sheetPanel = () => page.getByTestId('sheet-panel')
const square = (row, key) => row.locator(`.sheet-sq[data-day="${key}"]`)
const openDay = async (row, key) => {
  await square(row, key).click()
  await sheetPanel().waitFor()
}
// Step 124: saved data lives in the big store (IndexedDB), held in memory by the app once it has started.
const stored = async () => {
  await page.waitForFunction(() => window.premiumPlannerStore)
  return page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))
}

await step('Habits: page opens from the sidebar, empty at first', async () => {
  await goHabits()
  await page.getByTestId('habits-headline').waitFor()
  await page.getByText('No habits yet.').waitFor()
  await page.getByText('No routines yet.').waitFor()
  assert.equal((await stored()).version, 63)
})

await step('Habits: the form checks the name and target', async () => {
  await page.getByRole('button', { name: 'Add habit' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Add habit' }).click()
  await dialog.getByText('Please give the habit a name.').waitFor()
  await dialog.getByLabel('Habit name').fill('Run')
  await dialog.getByLabel('Target').fill('0')
  await dialog.getByRole('button', { name: 'Add habit' }).click()
  await dialog.getByText('The target must be a whole number').waitFor()
  await dialog.getByLabel('Target').fill('3')
  await dialog.getByText('Target: 3 times per week').waitFor()
  await dialog.getByLabel('Habit category').selectOption({ label: 'Household' })
  await page.screenshot({ path: `${OUT}/28-habit-form.png` })
  await dialog.getByRole('button', { name: 'Add habit' }).click()
  await habitCard('Run').waitFor()
  assert.match(await habitCard('Run').textContent(), /Household · 3 times per week/)
  assert.match(await habitCard('Run').getByTestId('habit-progress').textContent(), /0 \/ 3 this week/)
})

await step('Habits: +1, −1 and typed amounts update progress', async () => {
  const card = habitCard('Run')
  // The quick +1 on the row logs today; the day panel has −1, +1 and an amount box.
  await card.getByRole('button', { name: 'Add 1 to "Run" for today' }).click()
  await openDay(card, plus(0))
  await sheetPanel().getByRole('button', { name: /^Add 1 to "Run" for / }).click()
  assert.match(await card.getByTestId('habit-progress').textContent(), /2 \/ 3 this week/)
  assert.match(await sheetPanel().getByTestId('sheet-day-amount').textContent(), /2 times/)
  await sheetPanel().getByRole('button', { name: /^Take 1 off "Run" for / }).click()
  assert.match(await card.getByTestId('habit-progress').textContent(), /1 \/ 3 this week/)
  assert.match(await square(card, plus(0)).getAttribute('class'), /is-met/)
  await square(card, plus(0)).click() // tapping the same square again closes the panel
  await sheetPanel().waitFor({ state: 'detached' })
  // Water: 8 glasses per day, typed amounts
  await page.getByRole('button', { name: 'Add habit' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Habit name').fill('Water')
  await dialog.getByLabel('Target').fill('8')
  await dialog.getByLabel('Unit').fill('glasses')
  await dialog.locator('.segment', { hasText: 'per day' }).click()
  await dialog.getByRole('button', { name: 'Add habit' }).click()
  const water = habitCard('Water')
  await openDay(water, plus(0))
  await sheetPanel().getByLabel('Amount for "Water"').fill('5')
  await sheetPanel().getByRole('button', { name: 'Add', exact: true }).click()
  assert.match(await square(water, plus(0)).getAttribute('class'), /is-part/, 'partly done shows gold')
  assert.equal((await square(water, plus(0)).textContent()).trim(), '5')
  await sheetPanel().getByLabel('Amount for "Water"').fill('3')
  await sheetPanel().getByLabel('Amount for "Water"').press('Enter')
  assert.match(await water.getByTestId('habit-progress').textContent(), /8 \/ 8 today/)
  await water.getByText('Target hit').waitFor()
  assert.match(await square(water, plus(0)).getAttribute('class'), /is-met/)
  assert.match(await page.getByTestId('sheet-habits-on-target').textContent(), /1\/2/)
})

await step('Habits: you can log a past day this week, but not a future day', async () => {
  const card = habitCard('Run')
  if (mondayIdx < 6) assert.equal(await square(card, plus(1)).isDisabled(), true)
  if (mondayIdx > 0) {
    const yesterday = plus(-1)
    await openDay(card, yesterday)
    await sheetPanel().getByRole('button', { name: /^Add 1 to "Run" for / }).click()
    assert.equal((await stored()).habits.find((h) => h.name === 'Run').log[yesterday], 1)
    assert.match(await card.getByTestId('habit-progress').textContent(), /2 \/ 3 this week/)
    await sheetPanel().getByRole('button', { name: /^Take 1 off "Run"/ }).click()
  }
  assert.match(await card.getByTestId('habit-progress').textContent(), /1 \/ 3 this week/)
})

await step('Habits: streak and history come from past weeks', async () => {
  await page.evaluate(({ w1, w2 }) => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    const run = d.habits.find((h) => h.name === 'Run')
    run.log[w1] = 3
    run.log[w2] = 3
    run.createdAt = new Date(2020, 0, 1).toISOString()
    localStorage.setItem('premium-planner:data', JSON.stringify(d))
  }, { w1: plus(-mondayIdx - 7), w2: plus(-mondayIdx - 14) })
  await page.reload()
  await goHabits()
  const card = habitCard('Run')
  assert.match(await card.getByTestId('habit-streak').textContent(), /2 weeks/)
  // Look back a week: that week's squares and total; you can't go past this week.
  assert.equal(await page.getByRole('button', { name: 'Next week' }).isDisabled(), true)
  await page.getByRole('button', { name: 'Previous week' }).click()
  assert.match(await card.getByTestId('habit-progress').textContent(), /3 \/ 3 that week/)
  assert.equal((await square(card, plus(-mondayIdx - 7)).textContent()).trim(), '3')
  assert.match(await habitCard('Water').getByTestId('habit-progress').textContent(), /0 \/ 7 days hit/)
  assert.equal(await card.getByRole('button', { name: 'Add 1 to "Run" for today' }).count(), 0, 'no quick +1 on an earlier week')
  await page.getByRole('button', { name: 'This week' }).click()
  assert.match(await card.getByTestId('habit-progress').textContent(), /1 \/ 3 this week/)
})

await step('Habits: edit, reorder, archive and restore', async () => {
  await habitCard('Run').getByRole('button', { name: 'Run', exact: true }).click() // the name opens today's panel
  await page.getByRole('button', { name: 'Edit "Run"' }).click()
  await page.getByRole('dialog').getByLabel('Habit name').fill('Morning run')
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
  await habitCard('Morning run').waitFor()
  const names = () => page.getByTestId('habit').locator('h3').allTextContents()
  assert.deepEqual(await names(), ['Morning run', 'Water'])
  assert.equal(await page.getByRole('button', { name: 'Move "Morning run" up' }).isDisabled(), true)
  await page.getByRole('button', { name: 'Move "Morning run" down' }).click()
  assert.deepEqual(await names(), ['Water', 'Morning run'])
  await page.getByRole('button', { name: 'Move "Morning run" up' }).click()
  await openDay(habitCard('Water'), plus(0))
  await page.getByRole('button', { name: 'Archive "Water"' }).click()
  await sheetPanel().waitFor({ state: 'detached' })
  assert.deepEqual(await names(), ['Morning run'])
  await page.getByRole('button', { name: 'Show archived habits (1)' }).click()
  await page.getByTestId('archived-habit').filter({ hasText: 'Water' }).waitFor()
  await page.getByRole('button', { name: 'Restore "Water"' }).click()
  assert.deepEqual(await names(), ['Morning run', 'Water'])
  assert.equal((await stored()).habits.find((h) => h.name === 'Water').log[plus(0)], 8) // history kept
})

await step('Routines: the form needs a step; steps can be added with Enter', async () => {
  await page.getByRole('button', { name: 'Add routine' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Routine name').fill('Morning')
  await dialog.getByRole('button', { name: 'Add routine' }).click()
  await dialog.getByText('Add at least one step.').waitFor()
  for (const s of ['Make bed', 'Stretch']) {
    await dialog.getByLabel('New step').fill(s)
    await dialog.getByLabel('New step').press('Enter')
  }
  await dialog.getByLabel('New step').fill('Vitamins') // typed but not added: still saved
  await dialog.getByText('Every day').first().waitFor()
  await page.screenshot({ path: `${OUT}/29-routine-form.png` })
  await dialog.getByRole('button', { name: 'Add routine' }).click()
  const card = routineCard('Morning')
  await card.waitFor()
  assert.match(await card.textContent(), /Morning · Every day · 3 steps/)
  assert.match(await card.getByTestId('routine-count').textContent(), /0\/3 today/)
  await openDay(card, plus(0))
  assert.equal(await sheetPanel().locator('.routine-step').count(), 3)
})

await step('Routines: ticking steps; a routine for another day waits under "Not scheduled today"', async () => {
  const card = routineCard('Morning')
  const panel = sheetPanel()
  await panel.getByRole('button', { name: 'Tick "Make bed" (Morning)' }).click()
  await panel.getByRole('button', { name: 'Tick "Stretch" (Morning)' }).click()
  assert.match(await card.getByTestId('routine-count').textContent(), /2\/3/)
  assert.equal((await square(card, plus(0)).textContent()).trim(), '2/3')
  await panel.getByRole('button', { name: 'Tick "Vitamins" (Morning)' }).click()
  assert.match(await square(card, plus(0)).getAttribute('class'), /is-met/)
  assert.match(await card.getByTestId('routine-full').textContent(), /1 of 1 full day/)
  await panel.getByRole('button', { name: 'Untick "Vitamins" (Morning)' }).click()
  assert.match(await card.getByTestId('routine-count').textContent(), /2\/3/)
  assert.match(await page.getByTestId('sheet-steps-today').textContent(), /2\/3/)

  const other = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(mondayIdx + 2) % 7]
  await page.getByRole('button', { name: 'Add routine' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Routine name').fill('Gym')
  await dialog.locator('.segment', { hasText: 'Evening' }).click()
  for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) if (d !== other) await dialog.getByRole('button', { name: d, exact: true }).click()
  await dialog.getByLabel('New step').fill('Lift')
  await dialog.getByRole('button', { name: 'Add routine' }).click()
  const gym = routineCard('Gym')
  await gym.waitFor()
  assert.match(await gym.getByTestId('routine-next').textContent(), /next /)
  assert.equal(await gym.getByTestId('routine-count').count(), 0, 'not scheduled today')
  assert.equal(await gym.locator('.sheet-sq').count(), 1, 'one square, on its day (it is always in this Monday-to-Sunday week)')
  assert.deepEqual(await page.getByTestId('routine').locator('h3').allTextContents(), ['Morning', 'Gym'], 'morning routines first')
  await page.screenshot({ path: `${OUT}/27-habits-page.png`, fullPage: true })
})

await step('Habits (computer): one week sheet, Monday to Sunday, today\'s column marked; squares line up across rows', async () => {
  const heads = page.locator('.sheet-table thead th.sheet-cell')
  assert.equal(await heads.count(), 7)
  assert.match(await heads.nth(mondayIdx).getAttribute('class'), /is-today/)
  const a = await square(habitCard('Morning run'), plus(0)).boundingBox()
  const b = await square(habitCard('Water'), plus(0)).boundingBox()
  assert.ok(Math.abs(a.x - b.x) < 2, 'today\'s squares in one column')
  const r = await routineCard('Morning').boundingBox()
  assert.ok(r.x > a.x + a.width, 'routines have their own card on the right (Step 172)')
  await page.setViewportSize({ width: 1100, height: 820 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide at 1100px`)
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.screenshot({ path: `${OUT}/98-habits-wide.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
  // History: a square a week for 12 weeks, how much was kept and the streaks; routines beside it.
  const views = page.getByRole('group', { name: 'Habits view' })
  await views.getByRole('button', { name: 'History', exact: true }).click()
  const hist = page.getByTestId('history-row').filter({ hasText: 'Morning run' })
  assert.equal(await hist.locator('.plx-heat i').count(), 12)
  assert.equal(await hist.getByTestId('history-kept').textContent(), '19%', 'two full weeks and a third of this one, over 12')
  assert.equal(await hist.getByTestId('history-streak').textContent(), '2 weeks')
  assert.equal(await hist.getByTestId('history-best').textContent(), '2 weeks')
  assert.match(await page.getByTestId('routine-kept').filter({ hasText: 'Morning' }).textContent(), /0 of \d+|Nothing to count yet/)
  assert.equal(await page.getByRole('group', { name: 'Choose a week' }).count(), 0)
  await page.screenshot({ path: `${OUT}/196-habits-history.png` })
  await views.getByRole('button', { name: 'Week', exact: true }).click()
  await page.getByTestId('habit-sheet').waitFor()
})


await step('Today: habits and routine steps tick right on the page', async () => {
  await nav('Today')
  // Today names today's routine and how far it is; its steps open when asked for.
  const routine = page.getByTestId('today-routine')
  const count = routine.getByTestId('today-routine-count')
  assert.equal(await routine.count(), 1, 'Gym is not today')
  assert.equal(await count.textContent(), '2 of 3 steps · next: Vitamins')
  assert.equal(await page.getByText('Make bed').count(), 0)
  // Habits tick right here, with the same rules as the Habits page: +1, or 1 back off once it's done today.
  const habit = (name) => page.getByTestId('today-habit').filter({ hasText: name })
  const logged = async (name) => (await stored()).habits.find((h) => h.name === name).log[plus(0)]
  assert.equal(await habit('Water').getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: 'Take 1 off "Water" for today' }).click()
  assert.match(await habit('Water').textContent(), /\+1Water7\/8/)
  assert.equal(await habit('Water').getAttribute('aria-pressed'), 'false')
  assert.equal(await logged('Water'), 7)
  assert.match(await page.getByTestId('stat-habits').textContent(), /0 of 2/)
  await page.getByRole('button', { name: 'Add 1 to "Water" for today' }).click()
  assert.match(await habit('Water').textContent(), /Water8\/8/)
  assert.equal(await logged('Water'), 8)
  assert.equal(await logged('Morning run'), 1, 'only the pressed habit changed')
  // Routine steps tick here too, one by one or all that is left.
  await routine.getByRole('button', { name: 'Show the steps of "Morning"' }).click()
  assert.equal(await routine.getByRole('button', { name: 'Untick "Make bed" (Morning)' }).getAttribute('aria-pressed'), 'true')
  await routine.getByRole('button', { name: 'Tick "Vitamins" (Morning)' }).click()
  assert.equal(await count.textContent(), '3 of 3 steps · all done')
  await routine.getByRole('button', { name: 'Untick "Vitamins" (Morning)' }).click()
  await routine.getByRole('button', { name: 'Finish "Morning"' }).click()
  assert.equal((await stored()).routines.find((r) => r.name === 'Morning').checks[plus(0)].length, 3)
  await routine.getByRole('button', { name: 'Untick "Vitamins" (Morning)' }).click()
  assert.equal(await count.textContent(), '2 of 3 steps · next: Vitamins')
  await page.screenshot({ path: `${OUT}/197-today-habits.png` })
  await page.getByTestId('today-habits').getByRole('button', { name: 'Open Habits' }).click()
  await page.getByTestId('habits-headline').waitFor()
  await nav('Planner')
  assert.equal(await page.getByText('Make bed').count(), 0)
})

await step('Habits: deleting a category moves habits that use it', async () => {
  await openSettings('Categories')
  await page.getByRole('button', { name: 'Delete "Household"' }).click()
  await page.getByLabel('Move tasks to').selectOption({ label: 'Other' })
  await page.getByRole('button', { name: 'Move tasks & delete' }).click()
  await goHabits()
  assert.match(await habitCard('Morning run').textContent(), /Other · 3 times per week/)
})

await step('Habits: deleting asks first; everything is saved after reload', async () => {
  await routineCard('Gym').getByRole('button', { name: 'Gym', exact: true }).click() // opens its latest day
  await page.getByRole('button', { name: 'Delete "Gym"' }).click()
  await page.getByText('"Gym" and its history will be deleted. You can get it back from Settings → Trash for 30 days.').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await routineCard('Gym').waitFor({ state: 'detached' })
  await page.waitForTimeout(300) // let the save finish before reloading
  await page.reload()
  await goHabits()
  assert.deepEqual(await page.getByTestId('habit').locator('h3').allTextContents(), ['Morning run', 'Water'])
  assert.match(await habitCard('Morning run').getByTestId('habit-progress').textContent(), /1 \/ 3 this week/)
  assert.match(await routineCard('Morning').getByTestId('routine-count').textContent(), /2\/3/)
  assert.equal(await routineCard('Gym').count(), 0)
})

await step('Habits: phone layout fits the screen', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    // Step 94 (HB1): Habits and Routines are two tabs; each habit is a row with this week's squares under its name.
    await page.getByRole('tab', { name: /^Habits/ }).waitFor()
    assert.equal(await page.locator('.sheet-table').count(), 0, 'no week table on a phone')
    const run = habitCard('Morning run')
    const name = await run.locator('.hb-name').boundingBox()
    const sq = await run.locator(`.hb-sq[data-day="${plus(0)}"]`).boundingBox()
    assert.ok(sq.y >= name.y + name.height - 1, 'squares sit under the name')
    assert.match(await run.textContent(), /streak 2 weeks/)
    // Tapping a square opens that day in a bottom panel.
    await run.locator(`.hb-sq[data-day="${plus(0)}"]`).click()
    const sheet = page.getByRole('dialog', { name: 'Morning run' })
    await sheet.getByTestId('sheet-day-amount').waitFor()
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    // Routines: the one due now is a checklist; the rest are rows.
    await page.getByRole('tab', { name: /^Routines/ }).click()
    assert.ok((await page.getByTestId('routine-due').count()) + (await page.getByTestId('routine').count()) > 0, 'routines are listed')
    await page.screenshot({ path: `${OUT}/31-habits-phone.png`, fullPage: true })
    await page.getByRole('tab', { name: /^Habits/ }).click()
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

// ---------- Planner: Hours view ----------
const PXM = 48 / 60 // pixels per minute on the time grid
const hourCol = (day) => page.locator(`[data-hour-col="${day}"]`)
const hourBlock = (title) => page.getByTestId('hour-block').filter({ hasText: title })
const storedTaskBy = async (title) => (await stored()).tasks.find((t) => t.title === title && !t.completed)
/** Scroll the grid so `minute` is in the middle of what's visible. */
const centerOn = (minute) => page.locator('.hours-scroll').evaluate((el, y) => (el.scrollTop = y - el.clientHeight / 2 + 60), minute * PXM)
const pointAt = async (day, minute, dx = 0.5) => {
  const b = await hourCol(day).boundingBox()
  return { x: b.x + b.width * dx, y: b.y + minute * PXM }
}
async function mouseDrag(from, to, whileHeld) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 12 })
  if (whileHeld) await whileHeld()
  await page.mouse.up()
}
const dragDay = weekKeys[todayIdx === 6 ? 5 : todayIdx + 1] // another day in this week

await step('Hours: third Planner view with a time grid, opening near now', async () => {
  await nav('Planner')
  await page.getByRole('button', { name: 'Hours', exact: true }).click()
  await page.getByTestId('hours-grid').waitFor()
  assert.equal(await page.getByTestId('hour-col').count(), 7)
  assert.equal(await page.getByRole('button', { name: 'Hours', exact: true }).getAttribute('aria-pressed'), 'true')
  assert.equal(await hourCol(plus(0)).getByTestId('now-line').count(), 1)
  const top = await page.locator('.hours-scroll').evaluate((el) => el.scrollTop)
  const n = new Date()
  const expected = Math.max(0, (n.getHours() * 60 + n.getMinutes() - 120) * PXM)
  assert.ok(Math.abs(top - Math.min(expected, 24 * 48)) < 60 || top > 0, `scrollTop ${top}`)
  assert.match(await page.locator('.hour-label').first().textContent(), /1 AM/)
})

await step('Hours: clicking an empty slot adds a task with that day and time', async () => {
  await centerOn(10 * 60)
  const p = await pointAt(dragDay, 10 * 60 + 10, 0.9)
  await page.mouse.click(p.x, p.y)
  const dialog = page.getByRole('dialog')
  assert.equal(await dialog.getByLabel('Time', { exact: true }).inputValue(), '10:00')
  assert.equal(await dialog.getByLabel('Due date').inputValue(), dragDay)
  await page.getByPlaceholder('What needs to get done?').fill('Deep work')
  await dialog.locator('.segment', { hasText: /^1h$/ }).click()
  await dialog.getByRole('button', { name: 'Add task' }).click()
  const block = hourBlock('Deep work')
  await block.waitFor()
  const b = await block.boundingBox()
  assert.ok(Math.abs(b.height - 46) <= 2, `height ${b.height}`)
  assert.match(await block.textContent(), /10:00 – 11:00 AM/)
})

await step('Hours: dragging a block moves it to another day and time (15-minute steps)', async () => {
  await centerOn(12 * 60)
  const b = await hourBlock('Deep work').boundingBox()
  const target = await pointAt(plus(0), 14 * 60 + 12)
  await mouseDrag({ x: b.x + b.width / 2, y: b.y + 12 }, target, async () => {
    await page.getByTestId('hour-ghost').waitFor()
    await page.screenshot({ path: `${OUT}/33-hours-dragging.png` })
  })
  const t = await storedTaskBy('Deep work')
  assert.equal(t.dueDate, plus(0))
  assert.equal(t.time, '14:00')
  assert.equal(t.duration, 60)
  assert.equal(await page.getByRole('dialog').count(), 0) // a drag doesn't open the form
  assert.equal(await hourCol(plus(0)).getByTestId('hour-block').filter({ hasText: 'Deep work' }).count(), 1)
})

await step('Hours: dragging the bottom edge changes the duration', async () => {
  await centerOn(15 * 60)
  const b = await hourBlock('Deep work').boundingBox()
  await mouseDrag({ x: b.x + b.width / 2, y: b.y + b.height - 2 }, { x: b.x + b.width / 2, y: b.y + b.height + 48 })
  const t = await storedTaskBy('Deep work')
  assert.equal(t.duration, 120)
  assert.equal(t.time, '14:00')
  assert.match(await hourBlock('Deep work').textContent(), /2:00 – 4:00 PM/)
})

await step('Hours: clicking a block opens the task; Esc cancels a drag', async () => {
  await hourBlock('Deep work').getByRole('button', { name: /^Deep work,/ }).click()
  await page.getByRole('dialog').getByText('Edit task').waitFor()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await centerOn(15 * 60)
  const b = await hourBlock('Deep work').boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + 20)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + 140, { steps: 8 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.equal((await storedTaskBy('Deep work')).time, '14:00')
  assert.equal(await page.getByRole('dialog').count(), 0)
})

await step('Hours: overlapping tasks sit side by side', async () => {
  await centerOn(14 * 60)
  const p = await pointAt(plus(0), 13 * 60 + 40, 0.9) // 1:30 PM, an hour long: overlaps Deep work at 2:00
  await page.mouse.click(p.x, p.y)
  assert.equal(await page.getByRole('dialog').getByLabel('Time', { exact: true }).inputValue(), '13:30')
  await page.getByPlaceholder('What needs to get done?').fill('Call Mom')
  await page.getByRole('dialog').locator('.segment', { hasText: /^1h$/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  const a = await hourBlock('Deep work').boundingBox()
  const c = await hourBlock('Call Mom').boundingBox()
  const col = await hourCol(plus(0)).boundingBox()
  assert.ok(a.width < col.width * 0.55 && c.width < col.width * 0.55, 'both are half width')
  assert.ok(a.x > c.x + c.width - 2, 'side by side (the earlier one on the left)')
})

await step('Hours: Anytime strip; dragging gives a task a time, or takes it away', async () => {
  const strip = page.locator(`[data-anytime="${plus(0)}"]`)
  const chip = strip.getByTestId('anytime-item').first()
  const title = (await chip.textContent()).trim()
  await centerOn(17 * 60)
  const cb = await chip.boundingBox()
  const target = await pointAt(plus(0), 17 * 60 + 5, 0.3)
  await mouseDrag({ x: cb.x + 20, y: cb.y + cb.height / 2 }, target)
  assert.equal((await storedTaskBy(title)).time, '17:00')
  await hourBlock(title).waitFor()
  // and back to Anytime
  const bb = await hourBlock(title).boundingBox()
  const sb = await strip.boundingBox()
  await mouseDrag({ x: bb.x + bb.width / 2, y: bb.y + 8 }, { x: sb.x + sb.width / 2, y: sb.y + sb.height / 2 })
  assert.equal((await storedTaskBy(title)).time, null)
  await strip.getByTestId('anytime-item').filter({ hasText: title }).waitFor()
})

await step('Hours: completed tasks are dimmed and stay put; repeats show as previews', async () => {
  await centerOn(15 * 60)
  await page.getByRole('button', { name: 'Mark "Call Mom" as done' }).click()
  const done = page.getByTestId('hour-block').filter({ hasText: 'Call Mom' })
  assert.match(await done.getAttribute('class'), /is-done/)
  const b = await done.boundingBox()
  await mouseDrag({ x: b.x + b.width / 2 + 10, y: b.y + 8 }, { x: b.x + b.width / 2, y: b.y + 150 })
  assert.equal((await stored()).tasks.find((t) => t.title === 'Call Mom').time, '13:30')
  // make Deep work repeat daily: previews appear on the following days of this week
  await hourBlock('Deep work').getByRole('button', { name: /^Deep work,/ }).click()
  await page.getByRole('dialog').getByLabel('Repeat').selectOption({ label: 'Daily' })
  await page.getByRole('button', { name: 'Save changes' }).click()
  if (todayIdx < 6) {
    const preview = hourCol(plus(1)).getByTestId('hour-preview').filter({ hasText: 'Deep work' })
    assert.equal(await preview.count(), 1)
  }
  await centerOn(13 * 60)
  await page.screenshot({ path: `${OUT}/32-hours-week.png` })
})

await step('Hours (computer): "Anytime" isn\'t cut off; a 15-minute task is tall enough to read', async () => {
  const label = page.locator('.hours-anytime-label')
  assert.ok(await label.evaluate((el) => el.scrollWidth <= el.clientWidth), 'Anytime label fits')
  await centerOn(10 * 60)
  await hourBlock('Deep work').getByRole('button', { name: /^Deep work,/ }).click()
  await page.getByRole('dialog').locator('.segment', { hasText: /^15m$/ }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
  const block = hourBlock('Deep work')
  const h = (await block.boundingBox()).height
  assert.ok(h >= 17, `15-minute block is ${h}px tall`)
  assert.ok(await block.locator('.hour-title').evaluate((el) => el.getBoundingClientRect().height >= 14), 'title has room')
  await block.getByRole('button', { name: /^Deep work,/ }).click()
  await page.getByRole('dialog').locator('.segment', { hasText: /^1h$/ }).click()
  await page.getByRole('button', { name: 'Save changes' }).click()
})

await step('Planner (phone, Step 94 PN1): no Hours view; the week is 7 day chips with the chosen day listed under them', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.getByTestId('planner-strip').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Hours', exact: true }).count(), 0, 'no Hours button on a phone')
    assert.equal(await page.locator('section.day-col').count(), 0, 'no tall day columns')
    assert.equal(await page.getByTestId('planner-strip').getByRole('button').count(), 7)
    const day = page.getByTestId('planner-phone-day')
    assert.equal(await day.getAttribute('data-day'), plus(0), 'today is chosen first')
    await page.getByTestId('planner-strip').locator(`[data-day="${dragDay}"]`).click()
    assert.equal(await day.getAttribute('data-day'), dragDay)
    assert.match(await day.getByRole('button', { name: /^Add to / }).textContent(), /Add to \w+day/)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    await page.screenshot({ path: `${OUT}/34-planner-phone.png` })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Hours: Week and Month views still work', async () => {
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  await page.locator('section.day-col').first().waitFor()
  assert.equal(await page.locator('section.day-col').count(), 7)
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await page.locator('.month-cell').first().waitFor()
})

// ---------- Bills ----------
const goBills = () => nav('Bills')
// Step 56: the Bills page has four views (Overview, All bills, Subscriptions, History).
const goView = (name) => page.getByRole('navigation', { name: 'Bills views' }).getByRole('button', { name, exact: true }).click()
const billRow = (name) => page.getByTestId('ledger-row').filter({ hasText: name })
const storedBill = async (name) => (await stored()).bills.find((b) => b.name === name)

await step('Bills: open Finance tasks are offered as bills to move (nothing moves until you say so)', async () => {
  const t = (id, title, o = {}) => ({ id, title, category: 'finance', createdAt: '2026-11-01T12:00:00', ...o })
  const data = {
    version: 5,
    settings: { name: 'Cameron', lastBackupAt: null },
    projects: [],
    tasks: [
      t('ph', 'Log phone payment', { dueDate: plus(5), amount: 40, autopay: true, repeat: { unit: 'month', interval: 1 } }),
      t('ph-old', 'Log phone payment', { dueDate: plus(-25), amount: 40, completed: true, completedAt: new Date(Date.now() - 24 * 86400000).toISOString() }),
      t('rent', 'Pay rent', { dueDate: plus(10), repeat: { unit: 'month', interval: 1 } }),
      t('stmt', 'Upload bank statement', { dueDate: plus(0) }),
      t('run', 'Go for a run', { category: 'health', dueDate: plus(0) }),
    ],
  }
  await page.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), data)
  await page.reload()
  await goBills()
  const panel = page.getByTestId('move-bills')
  await panel.waitFor()
  const rows = panel.locator('.move-row')
  assert.equal(await rows.count(), 3)
  assert.match(await rows.nth(0).textContent(), /Phone.*was "Log phone payment".*\$40\.00 · Monthly · 1 paid/)
  assert.equal(await rows.nth(0).getByRole('checkbox').isChecked(), true, 'has an amount, so ticked')
  assert.equal(await panel.getByRole('checkbox', { name: /Upload bank statement/ }).isChecked(), false)
  assert.equal(await panel.getByRole('checkbox', { name: /Pay rent/ }).isChecked(), false)
  await page.screenshot({ path: `${OUT}/35-bills-move.png` })
  // "Not now" hides it until next time.
  await panel.getByRole('button', { name: 'Not now' }).click()
  assert.equal(await panel.count(), 0)
  assert.equal((await stored()).tasks.length, 5, 'nothing moved')
  await page.reload()
  await goBills()
  await panel.waitFor()
})

await step('Bills: moving the ticked ones takes them (and their paid copies) out of tasks', async () => {
  const panel = page.getByTestId('move-bills')
  await panel.getByRole('checkbox', { name: /Pay rent/ }).check()
  await panel.getByRole('button', { name: 'Move 2 to Bills' }).click()
  assert.equal(await panel.count(), 0)
  const after = await stored()
  assert.deepEqual(after.tasks.map((x) => x.title).sort(), ['Go for a run', 'Upload bank statement'])
  assert.deepEqual(after.bills.map((b) => b.name).sort(), ['Pay rent', 'Phone'])
  assert.equal(after.settings.billsMoved, true)
  const phone = after.bills.find((b) => b.name === 'Phone')
  assert.equal(phone.amount, 40)
  assert.equal(phone.autopay, true)
  assert.equal(phone.dueDate, plus(5))
  assert.equal(phone.payments.length, 1, 'the earlier paid copy became a payment')
  assert.ok(await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:copy-before-bills-move')), 'a copy was kept first')
  await goView('All bills')
  assert.match(await billRow('Phone').textContent(), /Phone.*Autopay.*\$40\.00/)
  await goView('History')
  await page.getByTestId('paid-row').filter({ hasText: 'Phone' }).waitFor()
  // Never offered again.
  await page.reload()
  await goBills()
  await page.getByTestId('stat-total').waitFor()
  assert.equal(await page.getByTestId('move-bills').count(), 0)
})

await step('Bills: they no longer show up as tasks (Today, Planner)', async () => {
  await nav('Today')
  await taskByTitle('Upload bank statement').waitFor()
  assert.equal(await taskByTitle('Log phone payment').count(), 0)
  assert.equal(await page.getByText('Phone', { exact: true }).count(), 0)
  await nav('Planner')
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await page.locator('.month-cell').first().waitFor()
  // On the Calendar they are bills (read-only), not tasks.
  assert.equal(await page.getByTestId('plan-card').filter({ hasText: /Phone|Pay rent/ }).count(), 0)
  await nav('Upcoming')
  assert.equal(await page.getByTestId('upcoming-headline').textContent(), 'No open tasks ahead')
  const ahead = page.getByTestId('countdown-list')
  assert.equal(await ahead.getByTestId('task').count(), 0)
  assert.match(await ahead.locator(`[data-testid="plan-extra"][data-day="${plus(5)}"]`).textContent(), /^PhoneBill · autopay\$40\.00.*5days$/)

  // Bills, paydays, dates and trips beside tasks, each kind in its colour, with the money kept either way.
  const before = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))
  const load = async (text) => {
    await page.evaluate((d) => localStorage.setItem('premium-planner:data', d), text)
    await page.reload()
    await page.waitForFunction(() => window.premiumPlannerStore)
  }
  const withAll = (moneySource) => {
    const d = JSON.parse(before)
    d.settings.moneySource = moneySource
    d.bills.push({ id: 'cal-bill', name: 'Test insurance', dueDate: plus(0), amount: 148.2, payments: [] })
    const pay = (id, key, actual) => {
      const m = ((d.paychecks ??= { months: {} }).months[key.slice(0, 7)] ??= { checks: [], other: null, distribution: [] })
      m.checks.push({ id, name: 'Test paycheck', date: key, projected: 1842, actual, lines: [] })
    }
    pay('cal-pay', plus(0), 0)
    pay('cal-pay2', plus(7), 0)
    d.dates.push({ id: 'cal-date', title: 'Test holiday', date: plus(0) })
    d.travel.trips.push({ id: 'cal-trip', name: 'Test cruise', destination: 'Bahamas', startDate: plus(0), endDate: null, status: 'booked' }, { id: 'cal-trip2', name: 'Test cabin', destination: '', startDate: plus(3), endDate: plus(5), status: 'booked' })
    return JSON.stringify(d)
  }
  const show = (name) => page.getByTestId('plan-show').getByRole('button', { name, exact: true })
  const kindsIn = (box) => box.getByTestId('plan-extra').evaluateAll((els) => els.map((e) => e.dataset.kind).sort())
  const view = (name) => page.getByRole('group', { name: 'Planner view' }).getByRole('button', { name, exact: true }).click()
  const strip = page.locator(`[data-anytime="${plus(0)}"]`)
  try {
    for (const source of ['app', 'sheet']) {
      await load(withAll(source))
      await nav('Planner')
      await view('Hours')
      await strip.waitFor()
      assert.deepEqual(await kindsIn(strip), ['trip'], `${source}: bills and paydays are on Finances (Step 234)`)
      assert.match(await strip.getByTestId('date-marker').textContent(), /Test holiday/)
      assert.equal(await page.getByTestId('summary-tasks').textContent(), '1 task', 'only tasks are counted')
    }
    const extra = (box, kind) => box.locator(`[data-testid="plan-extra"][data-kind="${kind}"]`)
    // Not draggable: pulling a trip onto the hours moves nothing.
    assert.equal(await strip.locator('[data-testid="plan-extra"][draggable]').count(), 0)
    await nav('Planner')
    await view('Hours')
    // The project filter is for tasks only.
    await page.getByLabel('Show project').selectOption('none')
    assert.equal(await extra(strip, 'trip').count(), 1)
    // Each kind hides on its own, and stays hidden after a reload and on the Agenda.
    assert.equal(await show('Bills').count(), 0, 'no Bills or Paydays to show on Schedule')
    await show('Trips').click()
    assert.deepEqual(await kindsIn(strip), [])
    await show('Trips').click()
    await show('Dates').click()
    assert.equal(await strip.getByTestId('date-marker').count(), 0)
    await show('Tasks').click()
    assert.equal(await strip.getByTestId('anytime-item').count(), 0)
    assert.equal(await page.getByTestId('summary-tasks').textContent(), '1 task')
    await page.reload()
    await nav('Upcoming')
    await ahead.getByTestId('plan-extra').first().waitFor()
    await show('Bills').click() // the Agenda lists bills and paydays with the rest
    assert.equal(await show('Bills').getAttribute('aria-pressed'), 'false')
    assert.equal(await show('Paydays').getAttribute('aria-pressed'), 'true')
    assert.deepEqual([...new Set(await kindsIn(ahead))], ['payday', 'trip'])
    await page.getByTestId('plan-show').screenshot({ path: `${OUT}/197-show-chips.png` })
    for (const k of ['Bills', 'Dates', 'Tasks']) await show(k).click()
    assert.match(await ahead.locator(`[data-kind="payday"][data-day="${plus(7)}"]`).textContent(), /^Test paycheckPayday\+\$1,842\.00.*7days$/)
    assert.equal(await extra(ahead, 'trip').count(), 1, 'a trip of several days is listed once')
    assert.match(await ahead.locator(`[data-kind="trip"][data-day="${plus(3)}"]`).textContent(), /Test cabin/)
    await page.screenshot({ path: `${OUT}/197-agenda-kinds.png` })
    // Month: chips in the day, a longer trip as a bar, and everything in the day panel.
    await nav('Planner')
    await view('Month')
    await page.getByTestId('day-panel-also').waitFor()
    const cell = page.locator(`.month-cell[data-day="${plus(0)}"]`)
    await page.setViewportSize({ width: 1280, height: 1100 }) // tall enough for a day to show all of them (Step 231)
    await page.waitForFunction((d) => document.querySelectorAll(`.month-cell[data-day="${d}"] .plx-extra`).length === 1, plus(0))
    assert.deepEqual(await kindsIn(cell), ['trip'])
    await page.setViewportSize({ width: 1280, height: 820 })
    assert.deepEqual(await kindsIn(page.getByTestId('day-panel-also')), ['trip'])
    if ((await page.locator(`.month-cell[data-day="${plus(3)}"]`).count()) === 1) assert.ok((await page.getByTestId('trip-bar').filter({ hasText: 'Test cabin' }).count()) >= 1)
    await page.screenshot({ path: `${OUT}/197-month-kinds.png` })
    assert.equal(await cell.getByTestId('date-marker').filter({ hasText: 'Test holiday' }).count(), 1, 'an important date shows once')
    await view('Week')
    assert.deepEqual(await kindsIn(page.locator(`.day-col[data-day="${plus(0)}"]`)), ['trip'])
    // Each opens the page it comes from.
    for (const [kind, side, tab] of [['bill', 'Bills & income', 'Bills'], ['payday', 'Bills & income', 'Paychecks'], ['trip', 'Travel', null]]) {
      await nav(kind === 'trip' ? 'Planner' : 'Upcoming')
      if (kind === 'trip') await view('Hours')
      await extra(kind === 'trip' ? strip : ahead, kind).first().getByRole('button').first().click()
      await page.waitForFunction((s) => document.querySelector('.sidenav .nav-item.is-active:not(.nav-project) .nav-label')?.textContent === s, side)
      if (tab) assert.equal(await pageTabOn().textContent(), tab)
    }
  } finally {
    await load(before)
  }
  await nav('Planner')
  assert.equal(await page.getByTestId('plan-extra').filter({ hasText: 'Test' }).count(), 0)
})

await step('Bills: the bill form adds a bill; bad amounts are caught', async () => {
  await goBills()
  await goView('All bills')
  await page.getByRole('button', { name: 'Add bill' }).click()
  const dialog = page.getByTestId('bill-form')
  assert.equal(await dialog.getByLabel('Next due').inputValue(), plus(0))
  assert.equal(await dialog.getByLabel('Repeat').inputValue(), 'monthly')
  await dialog.getByRole('button', { name: 'Add bill' }).click()
  await dialog.getByText('Please give the bill a name.').waitFor()
  await dialog.getByLabel('Name').fill('Apartment lease')
  await dialog.getByLabel('Amount', { exact: true }).fill('12.345')
  await dialog.getByRole('button', { name: 'Add bill' }).click()
  await dialog.getByText('Enter the amount in dollars').waitFor()
  await dialog.getByLabel('Amount', { exact: true }).fill('1,200')
  await dialog.getByLabel('Amount', { exact: true }).blur()
  assert.equal(await dialog.getByLabel('Amount', { exact: true }).inputValue(), '1200.00')
  await dialog.getByRole('checkbox', { name: /Autopay/ }).check()
  await page.screenshot({ path: `${OUT}/36-bill-form.png` })
  await dialog.getByRole('button', { name: 'Add bill' }).click()
  await dialog.waitFor({ state: 'detached' })
  assert.match(await billRow('Apartment lease').textContent(), /Apartment lease.*Autopay.*Today.*Due soon.*Monthly.*≈ \$1,200\.00.*\$1,200\.00/)
  const b = await storedBill('Apartment lease')
  assert.equal(b.amount, 1200)
  assert.equal(b.autopay, true)
  assert.equal((await stored()).tasks.some((x) => x.title === 'Apartment lease'), false, 'not a task')
})

await step('Bills: weekly bills show a monthly estimate and how soon they are due', async () => {
  await page.getByRole('button', { name: 'Add bill' }).click()
  const dialog = page.getByTestId('bill-form')
  await dialog.getByLabel('Name').fill('Laundry card')
  await dialog.getByLabel('Next due').fill(plus(2))
  await dialog.getByLabel('Amount', { exact: true }).fill('20')
  await dialog.getByLabel('Repeat').selectOption({ label: 'Weekly' })
  await dialog.getByRole('button', { name: 'Add bill' }).click()
  await billRow('Laundry card').waitFor()
  assert.equal(await billRow('Laundry card').count(), 1, 'one row per bill')
  assert.match(await billRow('Laundry card').textContent(), /Weekly.*≈ \$86\.67.*\$20\.00/)
  // 1,200 + 86.67 + 40 (Pay rent has no amount yet)
  assert.match(await page.getByTestId('monthly-total').textContent(), /\$1,326\.67/)
  assert.equal(await billRow('Laundry card').getByTestId('ledger-when').textContent(), 'In 2 days')
})

await step('Bills: "Paid" records a payment and moves the bill to its next date; "Undo" takes it back', async () => {
  const money = async (id) => Number((await page.getByTestId(id).textContent()).replace(/[^\d.]/g, ''))
  const paidBefore = await money('ledger-paid')
  // The tick in the All bills table records the payment; the row then says when it was paid.
  await page.getByRole('button', { name: 'Mark "Apartment lease" paid' }).click()
  await billRow('Apartment lease').getByRole('button', { name: 'Undo payment for "Apartment lease"' }).waitFor()
  assert.equal(Math.round((await money('ledger-paid')) * 100), Math.round((paidBefore + 1200) * 100))
  const todayLabel = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  assert.match(await billRow('Apartment lease').textContent(), new RegExp(`Paid ${todayLabel}.*Paid.*\\$1,200\\.00`))
  let b = await storedBill('Apartment lease')
  assert.notEqual(b.dueDate, plus(0), 'moved to next month')
  assert.equal(b.payments.length, 1)
  // History lists it, with Undo.
  await goView('History')
  const paidRow = () => page.getByTestId('paid-row').filter({ hasText: 'Apartment lease' })
  assert.match(await paidRow().textContent(), new RegExp(`Paid ${todayLabel}.*Apartment lease.*Undo.*\\$1,200\\.00`))
  await page.getByRole('button', { name: 'Undo payment for "Apartment lease"' }).click()
  assert.equal(await paidRow().count(), 0)
  b = await storedBill('Apartment lease')
  assert.equal(b.dueDate, plus(0))
  assert.equal(b.payments.length, 0)
  await goView('All bills')
  assert.equal(await money('ledger-paid'), paidBefore)
  // Pay it for real.
  await page.getByRole('button', { name: 'Mark "Apartment lease" paid' }).click()
  await billRow('Apartment lease').getByRole('button', { name: 'Undo payment for "Apartment lease"' }).waitFor()
  await page.screenshot({ path: `${OUT}/37-bills-page.png`, fullPage: true })
})

await step('Bills (computer): the Overview tiles: Next up, this month, how they are paid, the next 6 months', async () => {
  const nameOf = (offset) => new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  await goView('Overview')
  const next = page.getByTestId('bills-next')
  const monthCard = page.getByTestId('bills-month-card')
  assert.equal(await monthCard.locator('.bl-eyebrow').textContent(), nameOf(0))
  // Laundry card (in 2 days) is the first bill still to pay; Phone and Pay rent come after it.
  assert.equal(await next.locator('.bl-next-name').textContent(), 'Laundry card')
  assert.match(await next.getByTestId('bills-next-when').textContent(), /^due .* · in 2 days · paid by hand$/)
  // Phone and Apartment lease are on autopay; Pay rent and Laundry card are paid by hand.
  assert.match(await page.getByTestId('bills-autopay').textContent(), /2 on autopay · 2 by hand/)
  // Step 158 (BL1): the headline says what is still to pay; the month is one table by due date with How and a tick.
  assert.match(await page.getByTestId('bills-headline').textContent(), /^\$[\d,]+ still to pay this month$|^All paid in /)
  assert.deepEqual(await page.getByTestId('bills-this-month').locator('thead th').allTextContents(), ['Due', 'Bill', 'How', 'Status', 'Amount', 'Paid'])
  const dates = await page.getByTestId('month-row').locator('.bl-date').allTextContents()
  assert.ok(dates.every((d, i) => !i || new Date(`${d} 2000`) >= new Date(`${dates[i - 1]} 2000`)), dates.join())
  assert.deepEqual(await page.getByRole('navigation', { name: 'Bills views' }).getByRole('button').allTextContents(), ['All bills', 'Subscriptions', 'History'])
  const chart = page.getByTestId('bills-months')
  const cols = chart.getByTestId('bills-month-col')
  assert.equal(await cols.count(), 6)
  assert.match(await chart.textContent(), /About \$[\d,]+ a month on average/)
  // Focusing a month shows its total.
  await cols.nth(1).focus()
  assert.match(await chart.getByRole('status').textContent(), new RegExp(`^${nameOf(1)}: \\$[\\d,]+`))
  await cols.nth(1).blur()
  assert.ok((await page.getByTestId('month-row').count()) >= 1)
  // 1280 wide: the Next up line across the top, then the table beside this month's card; narrower, they stack.
  const box = async (l) => l.boundingBox()
  const table = page.getByTestId('bills-this-month')
  assert.ok((await box(table)).y > (await box(next)).y + (await box(next)).height - 1, 'table under Next up')
  assert.ok((await box(monthCard)).x > (await box(table)).x + (await box(table)).width - 1, 'side by side at 1280')
  await page.screenshot({ path: `${OUT}/91-bills-wide.png` })
  await page.setViewportSize({ width: 1024, height: 820 })
  assert.ok((await box(monthCard)).y > (await box(table)).y + (await box(table)).height - 1, 'below the table when narrow')
  await page.setViewportSize({ width: 1280, height: 820 })
  // Mark paid on Next up pays that bill.
  await next.getByRole('button', { name: 'Mark "Laundry card" paid' }).click()
  await page.waitForFunction(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).bills.find((x) => x.name === 'Laundry card').payments.length === 1)
  await goView('History')
  await page.getByRole('button', { name: 'Undo payment for "Laundry card"' }).click()
  assert.equal((await storedBill('Laundry card')).dueDate, plus(2))
})

await step('Bills (All bills): filter chips and search', async () => {
  await goView('All bills')
  const filter = (name) => page.getByTestId('bills-ledger').getByRole('group', { name: 'Show' }).getByRole('button', { name: new RegExp(`^${name} \\d+$`) })
  const names = async () => (await page.getByTestId('ledger-row').locator('.bill-name').allTextContents()).sort()
  assert.match(await filter('Autopay').textContent(), /Autopay 2/)
  await filter('Autopay').click()
  assert.deepEqual(await names(), ['Apartment lease', 'Phone'])
  await filter('Paid').click()
  assert.ok((await names()).includes('Apartment lease'), 'paid this month')
  assert.ok(!(await names()).includes('Laundry card'))
  await filter('All').click()
  await page.getByLabel('Search bills').fill('laun')
  assert.deepEqual(await names(), ['Laundry card'])
  await page.getByLabel('Search bills').fill('nothing like this')
  await page.getByText('No bills match.').waitFor()
  await page.getByLabel('Search bills').fill('')
  assert.equal(await page.getByTestId('ledger-row').count(), 4)
})

await step('Bills: click a bill to edit it; delete asks first', async () => {
  await billRow('Laundry card').getByRole('button', { name: 'Laundry card', exact: true }).click()
  const dialog = page.getByTestId('bill-form')
  assert.equal(await page.getByRole('heading', { name: 'Edit bill' }).count(), 1)
  assert.equal(await dialog.getByLabel('Amount', { exact: true }).inputValue(), '20.00')
  assert.equal(await dialog.getByLabel('Repeat').inputValue(), 'weekly')
  await dialog.getByLabel('Amount', { exact: true }).fill('25')
  await dialog.getByRole('button', { name: 'Save' }).click()
  assert.match(await billRow('Laundry card').textContent(), /\$25\.00/)
  assert.equal((await storedBill('Laundry card')).dueDate, plus(2), 'schedule unchanged')
  await billRow('Laundry card').getByRole('button', { name: 'Laundry card', exact: true }).click()
  await page.getByTestId('bill-form').getByRole('button', { name: 'Delete' }).click()
  const confirm = page.getByRole('dialog')
  assert.match(await confirm.textContent(), /Delete this bill\?.*"Laundry card"/)
  await confirm.getByRole('button', { name: 'Delete' }).click()
  assert.equal(await billRow('Laundry card').count(), 0)
  assert.equal(await storedBill('Laundry card'), undefined)
})

await step('Wealth overview (phone, Step 206): net worth, this month in two rows, then what is coming up; the Bills link opens Bills', async () => {
  await phoneMoney()
  await page.getByTestId('overview-phone-networth').waitFor()
  assert.equal(await page.getByTestId('overview-phone-month').locator('.phone-row').count(), 2)
  const coming = page.getByTestId('overview-phone-coming')
  assert.ok((await coming.locator('.phone-row').count()) > 0)
  assert.ok(await page.evaluate(() => document.querySelector('.main').scrollHeight <= window.innerHeight * 1.5), 'the phone overview is at most 1½ screens')
  await page.screenshot({ path: `${OUT}/38-dashboard-bills.png` })
  // A late bill has Pay beside it, which opens the same panel as on the Bills page.
  const pay = coming.getByRole('button', { name: /^Mark .* paid$/ })
  if (await pay.count()) {
    await pay.first().click()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  }
  await coming.getByRole('button', { name: 'Bills', exact: true }).click()
  await page.getByRole('heading', { name: 'Bills', level: 1 }).waitFor()
  await deskAgain()
})

await step('Import bills: wrong files are refused; a preview shows before anything changes', async () => {
  await goSettings()
  await page.getByTestId('bills-import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"tasks":[]}') })
  await page.getByText('This is not a Premium Planner bills import file.').waitFor()
  const file = {
    app: 'premium-planner',
    kind: 'bills',
    bills: [
      { title: 'Pay rent', amount: 950, autopay: false },
      { title: 'Streaming service', amount: 9.99, autopay: true, dueDate: plus(20), repeat: { unit: 'month', interval: 1 } },
    ],
  }
  await page.getByTestId('bills-import-input').setInputFiles({ name: 'bills.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.getByTestId('import-updates').textContent(), /Update 1 existing bill.*Pay rent.*\$950\.00/)
  assert.match(await dialog.getByTestId('import-additions').textContent(), /Add 1 new bill.*Streaming service.*\$9\.99 · Monthly · next .* · Autopay/)
  await page.screenshot({ path: `${OUT}/39-bills-import.png` })
  const before = (await stored()).bills.length
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  assert.equal((await stored()).bills.length, before)
  await page.getByTestId('bills-import-input').setInputFiles({ name: 'bills.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  await page.getByRole('dialog').getByRole('button', { name: 'Import bills' }).click()
  await page.getByText('Bills imported: 1 updated, 1 added.').waitFor()
  const after = await stored()
  assert.equal(after.bills.length, before + 1)
  assert.equal(after.bills.find((b) => b.name === 'Pay rent').amount, 950)
  assert.equal(after.tasks.some((t) => t.title === 'Streaming service'), false, 'bills, not tasks')
})

await step('Protecting your data (Step 121): old copies are cleared on start; Storage used; Undo last import; a failed save shows a bar that frees space', async () => {
  await page.evaluate(() => {
    for (const v of [3, 7, 12]) localStorage.setItem(`premium-planner:copy-before-upgrade-v${v}`, JSON.stringify({ x: 'a'.repeat(2000) }))
    localStorage.setItem('premium-planner:copy-before-bills-move', '{}')
  })
  await page.reload()
  await page.locator('.nav-item').first().waitFor()
  // Step 124: the copies moved into the big store (IndexedDB) on start, and were tidied there.
  const copies = await page.evaluate(() => window.premiumPlannerStore.keys().filter((k) => k.includes('copy-before-upgrade') || k.includes('bills-move')))
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('copy-before')).length), 0, 'nothing big left in the small store')
  assert.deepEqual(copies, ['premium-planner:copy-before-upgrade-v12'], 'only the newest copy is kept')
  await openSettings('Backups')
  assert.match(await page.getByTestId('storage-used').textContent(), /^Storage used\d+ (KB|MB) of about [\d.]+ (MB|GB) in this browserYour data \d+ (KB|MB) · safety copies \d+ (KB|MB)\. Old copies are cleared automatically\.(This browser may clear your data .* to protect it\.)?$/)

  // An import keeps a copy first; Undo puts everything back.
  const before = (await stored()).bills.map((b) => b.name).sort()
  const file = { app: 'premium-planner', kind: 'bills', bills: [{ title: 'Test Undo Bill', amount: 12 }] }
  await page.getByTestId('bills-import-input').setInputFiles({ name: 'bills.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  await page.getByRole('dialog').getByRole('button', { name: 'Import bills' }).click()
  await page.getByText('Bills imported: 0 updated, 1 added.').waitFor()
  assert.ok((await stored()).bills.some((b) => b.name === 'Test Undo Bill'))
  const undo = page.getByTestId('undo-import')
  await undo.getByText(/just before: Bills · /).waitFor()
  await page.screenshot({ path: `${OUT}/121a-backups.png` })
  await undo.getByRole('button', { name: 'Undo import…' }).click()
  await undo.getByRole('button', { name: 'Yes, undo' }).click()
  await page.getByText('Bills undone: everything is back as it was before.').waitFor()
  assert.deepEqual((await stored()).bills.map((b) => b.name).sort(), before)
  assert.equal(await undo.getByRole('button', { name: 'Undo import…' }).count(), 0, 'nothing left to undo')

  // Storage full: a red bar stays until space is freed and the change is saved.
  await page.evaluate(() => (window.premiumPlannerStore.failWrites = true)) // Step 124: pretend the disk is full
  await openSettings('You')
  const oldName = (await stored()).settings.name
  await page.getByLabel('Your name').fill('Test Full')
  await page.getByLabel('Your name').press('Enter')
  const bar = page.getByTestId('save-failed')
  await bar.getByText('Your last change wasn’t saved.').waitFor()
  await page.screenshot({ path: `${OUT}/121b-save-failed.png` })
  await page.evaluate(() => (window.premiumPlannerStore.failWrites = false))
  await bar.getByRole('button', { name: 'Free up space and save' }).click()
  await bar.waitFor({ state: 'detached' })
  assert.equal((await stored()).settings.name, 'Test Full')
  assert.equal(await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:copy-before-upgrade-v12')), null, 'safety copies were cleared to make room')
  await page.getByLabel('Your name').fill(oldName)
  await page.getByLabel('Your name').press('Enter')
})

await step('Larger storage (Step 124): your data lives in IndexedDB, moved there from the small store and checked; changes are saved there', async () => {
  assert.equal(await page.evaluate(() => window.premiumPlannerStore.mode), 'idb')
  assert.equal(await page.evaluate(() => localStorage.getItem('premium-planner:data')), null, 'moved out of the small store')
  // Something in the small store (an older copy of the app) is moved across on the next start.
  const data = await stored()
  const originalName = data.settings.name
  data.settings.name = 'Test Moved'
  await page.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), data)
  await page.reload()
  await page.locator('.nav-item').first().waitFor()
  assert.equal((await stored()).settings.name, 'Test Moved')
  assert.equal(await page.evaluate(() => localStorage.getItem('premium-planner:data')), null)
  // A change is written to IndexedDB itself (read straight from the database here).
  await openSettings('You')
  await page.getByLabel('Your name').fill('Test Saved')
  await page.getByLabel('Your name').press('Enter')
  const onDisk = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const r = indexedDB.open('premium-planner')
          r.onsuccess = () => {
            const g = r.result.transaction('kv').objectStore('kv').get('premium-planner:data')
            g.onsuccess = () => resolve(JSON.parse(g.result).settings.name)
          }
        }),
    )
  for (let i = 0; i < 20 && (await onDisk()) !== 'Test Saved'; i++) await page.waitForTimeout(100)
  assert.equal(await onDisk(), 'Test Saved')
  await page.getByLabel('Your name').fill(originalName)
  await page.getByLabel('Your name').press('Enter')
})

await step('Two tabs (Step 178): a change in one tab shows in the other, and neither overwrites the other', async () => {
  const other = await page.context().newPage()
  await other.goto(URL)
  await other.locator('.nav-item').first().waitFor()
  await openSettings('You')
  const originalName = (await stored()).settings.name
  await page.getByLabel('Your name').fill('Test Tab One')
  await page.getByLabel('Your name').press('Enter')
  await other.waitForFunction(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).settings.name === 'Test Tab One')
  await nav('Today', other)
  await other.getByRole('button', { name: 'Add task' }).first().click()
  await other.getByPlaceholder('What needs to get done?').fill('From the other tab')
  await other.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await page.waitForFunction(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks.some((t) => t.title === 'From the other tab'))
  await other.close()
  await page.getByLabel('Your name').fill(originalName)
  await page.getByLabel('Your name').press('Enter')
  await page.reload()
  await page.locator('.nav-item').first().waitFor()
  const d = await stored()
  assert.equal(d.settings.name, originalName)
  assert.equal(d.tasks.filter((t) => t.title === 'From the other tab').length, 1)
})

await step('Copies kept aside (Step 178): data replaced at the start can be put back from Settings', async () => {
  const before = await stored()
  await page.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), { ...before, tasks: [] })
  await page.reload()
  await page.locator('.nav-item').first().waitFor()
  assert.equal((await stored()).tasks.length, 0)
  await openSettings('Backups')
  const row = page.getByTestId('kept-copy').filter({ hasText: 'An older copy that newer data replaced' })
  await row.getByRole('button', { name: 'Restore…' }).click()
  await page.screenshot({ path: `${OUT}/178a-kept-copy.png` })
  await row.getByRole('button', { name: 'Yes, replace everything' }).click()
  await page.getByText('The copy kept aside was restored.').waitFor()
  assert.deepEqual((await stored()).tasks.map((t) => t.id), before.tasks.map((t) => t.id))
  await row.getByRole('button', { name: 'Remove…' }).click()
  await row.getByRole('button', { name: 'Yes, remove it' }).click()
  await row.waitFor({ state: 'detached' })
})

await step('Saved data that cannot be opened (Step 178): the app says so instead of starting empty', async () => {
  const before = await stored()
  const stuck = await page.context().newPage()
  await stuck.addInitScript(() => {
    if (sessionStorage.getItem('works')) return
    window.IDBFactory.prototype.open = () => {
      const r = {}
      setTimeout(() => r.onerror?.({}), 0)
      return r
    }
  })
  await stuck.goto(URL)
  await stuck.getByRole('heading', { name: 'Your saved data couldn’t be opened' }).waitFor()
  await stuck.screenshot({ path: `${OUT}/178b-storage-blocked.png` })
  await stuck.evaluate(() => sessionStorage.setItem('works', '1'))
  await stuck.getByRole('button', { name: 'Try again' }).click()
  await stuck.locator('.nav-item').first().waitFor()
  assert.equal(await stuck.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).tasks.length), before.tasks.length)
  await stuck.close()
})

await step('Bills: everything is saved after reload; phone layout fits', async () => {
  await page.reload()
  await goBills()
  await goView('All bills')
  assert.match(await billRow('Pay rent').textContent(), /\$950\.00/)
  assert.match(await billRow('Streaming service').textContent(), /Autopay.*\$9\.99/)
  await page.setViewportSize({ width: 390, height: 844 })
  const tooWide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  // Step 93 (BL1): the phone has Due · All bills · Subscriptions; History stays on the computer.
  assert.deepEqual(await page.getByRole('navigation', { name: 'Bills views' }).getByRole('button').allTextContents(), ['Due', 'All bills', 'Subscriptions'])
  for (const view of ['Due', 'All bills', 'Subscriptions']) {
    await goView(view)
    const overflow = await tooWide()
    assert.ok(overflow <= 0, `${view}: page is ${overflow}px too wide`)
    if (view === 'Due') {
      // Next up with Mark paid, the month's bar, then this week and later.
      const next = page.getByTestId('bills-phone-next')
      await next.getByRole('button', { name: /^Mark ".*" paid$/ }).waitFor()
      assert.ok((await next.boundingBox()).y < (await page.getByTestId('bills-phone-month').boundingBox()).y, 'next up comes first')
      assert.match(await page.getByTestId('bills-phone-month').textContent(), /still to pay in/)
      // Late in a month there may be nothing after the next bill; then the page says so.
      assert.ok((await page.getByTestId('bills-phone-row').count()) > 0 || (await page.getByText('Nothing else due in the next 7 days.').count()) === 1)
      await page.screenshot({ path: `${OUT}/39b-bills-phone.png`, fullPage: true })
    }
    if (view === 'All bills') await page.screenshot({ path: `${OUT}/39c-bills-phone-all.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1280, height: 820 })
})

// ---------- Subscriptions (Step 40; made-up names and prices) ----------
const subRow = (name) => page.getByTestId('subscription-row').filter({ hasText: name })
const openSub = async (name) => {
  await subRow(name).getByRole('button', { name, exact: true }).click()
  return page.getByTestId('bill-form')
}

await step('Subscriptions: ticking "This is a subscription" moves a bill from Recurring bills to Subscriptions', async () => {
  await goBills()
  await goView('Subscriptions')
  assert.match(await page.getByTestId('subscriptions').textContent(), /No subscriptions yet/)
  await goView('All bills')
  await billRow('Streaming service').getByRole('button', { name: 'Streaming service', exact: true }).click()
  const dialog = page.getByTestId('bill-form')
  assert.equal(await dialog.getByTestId('subscription-fields').count(), 0)
  await dialog.getByRole('checkbox', { name: /This is a subscription/ }).check()
  await dialog.getByLabel('Category (optional)').fill('Video')
  await dialog.getByLabel('Card or account (optional)').fill('Test Card')
  await dialog.getByLabel('Started (optional)').fill('Jan 2025')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.waitFor({ state: 'detached' })
  await page.getByTestId('bills-ledger').getByRole('button', { name: /^Subscriptions 1$/ }).click()
  assert.deepEqual(await page.getByTestId('ledger-row').locator('.bill-name').allTextContents(), ['Streaming service'])
  await goView('Subscriptions')
  assert.match(await subRow('Streaming service').textContent(), /Streaming service.*Video · Test Card.*Monthly.*\$9\.99.*No change.*≈ \$9\.99/)
  assert.match(await page.getByTestId('subs-monthly-total').textContent(), /\$9\.99/)
  assert.match(await page.getByTestId('subscriptions').locator('tfoot').textContent(), /\$119\.88 a year/)
  await goView('Overview')
  assert.match(await page.getByTestId('stat-subs-month').textContent(), /\$9\.99\/mo/)
  assert.match(await page.getByTestId('stat-subs-year').textContent(), /\$119\.88 a year/)
  const b = await storedBill('Streaming service')
  assert.deepEqual({ ...b.subscription, prices: b.subscription.prices.length }, { category: 'Video', account: 'Test Card', started: 'Jan 2025', endedOn: null, prices: 0 })
  assert.equal(b.autopay, true, 'other details unchanged')
})

await step('Subscriptions: payments and a new price build the price history, with the % change', async () => {
  await goView('All bills')
  await page.getByRole('button', { name: 'Mark "Streaming service" paid' }).click()
  await goView('Subscriptions')
  let dialog = await openSub('Streaming service')
  assert.equal(await dialog.getByTestId('price-item').count(), 1)
  assert.match(await dialog.getByTestId('price-item').textContent(), /\$9\.99.*Paid/)
  await dialog.getByLabel('Amount', { exact: true }).fill('11.99')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.waitFor({ state: 'detached' })
  assert.match(await subRow('Streaming service').getByTestId('sub-last-change').textContent(), /\+\$2\.00 \(\+20%\)/)
  dialog = await openSub('Streaming service')
  const items = dialog.getByTestId('price-item')
  assert.equal(await items.count(), 2)
  assert.match(await items.first().textContent(), /\$11\.99.*\+\$2\.00 \(\+20%\).*Price changed/)
  await dialog.scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${OUT}/97-subscription-form.png` })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  // Undo takes the payment back out of the history too.
  await goView('History')
  await page.getByRole('button', { name: 'Undo payment for "Streaming service"' }).click()
  await goView('Subscriptions')
  dialog = await openSub('Streaming service')
  assert.equal(await dialog.getByTestId('price-item').count(), 1)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.screenshot({ path: `${OUT}/98-bills-subscriptions.png`, fullPage: true })
})

await step('Subscriptions: a cancelled one moves to Past subscriptions and is no longer due', async () => {
  const dialog = await openSub('Streaming service')
  await dialog.getByLabel('Cancelled on').fill(plus(0))
  await dialog.getByText('it moves to Past subscriptions').waitFor()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.waitFor({ state: 'detached' })
  assert.equal(await subRow('Streaming service').count(), 0)
  await goView('All bills')
  assert.equal(await billRow('Streaming service').count(), 0, 'not due any more')
  await goView('Subscriptions')
  const past = page.getByTestId('past-subscription-row').filter({ hasText: 'Streaming service' })
  assert.match(await past.textContent(), /Ended .*Streaming service.*Video · since Jan 2025.*\$11\.99/)
})

await step('Import bills: a file can bring subscriptions with their past prices (shown before anything changes)', async () => {
  await goSettings()
  const file = {
    app: 'premium-planner',
    kind: 'bills',
    bills: [
      { title: 'Pay rent' }, // no amount or autopay: those stay as they are
      { title: 'Old magazine', amount: 6, subscription: { category: 'Reading', started: 'Mar 2024', endedOn: plus(-30), prices: [{ date: plus(-400), amount: 5 }, { date: plus(-60), amount: 6, note: 'Price rise' }] } },
    ],
  }
  await page.getByTestId('bills-import-input').setInputFiles({ name: 'subs.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.getByTestId('import-additions').textContent(), /Old magazine.*\$6\.00.*Past subscription/)
  await dialog.getByRole('button', { name: 'Import bills' }).click()
  await page.getByText('Bills imported: 1 updated, 1 added.').waitFor()
  assert.equal((await storedBill('Pay rent')).amount, 950, 'amount kept')
  await goBills()
  await goView('Subscriptions')
  const past = page.getByTestId('past-subscription-row').filter({ hasText: 'Old magazine' })
  assert.match(await past.textContent(), /Reading · since Mar 2024.*\$6\.00/)
  await past.getByRole('button', { name: 'Old magazine' }).click()
  const form = page.getByTestId('bill-form')
  assert.match(await form.getByTestId('price-item').first().textContent(), /\$6\.00.*\+\$1\.00 \(\+20%\).*Price rise/)
  await form.getByRole('button', { name: 'Cancel' }).click()
  // Phone: the subscription lists fit.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.locator('.bl-tabs').waitFor() // the phone layout has replaced the computer one
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

// ---------- Important dates (Step 41; made-up names) ----------
const goDates = () => nav('Important Dates')
const dateRow = (title) => page.getByTestId('date-row').filter({ hasText: title })
const storedDate = async (title) => (await stored()).dates.find((d) => d.title === title)
const addDate = async ({ title, date, remind, category, yearly }) => {
  await page.getByRole('button', { name: 'Add date' }).click()
  const form = page.getByTestId('date-form')
  await form.getByLabel('Name').fill(title)
  if (date) await form.getByLabel('Date', { exact: true }).fill(date)
  if (category) await form.getByLabel('Category (optional)').fill(category)
  if (remind !== undefined) await form.getByLabel('Remind me (days before)').fill(String(remind))
  if (yearly) await form.getByRole('checkbox', { name: /Every year/ }).check()
  await form.getByRole('button', { name: 'Add date' }).click()
  await form.waitFor({ state: 'detached' })
}

await step('Important Dates: add dates with a countdown; one without a day waits under "Needs a date"', async () => {
  await goDates()
  await page.getByTestId('dates-subtitle').waitFor()
  assert.match(await page.getByTestId('dates-coming-up').textContent(), /No dates yet/)
  // The form checks the name and the reminder.
  await page.getByRole('button', { name: 'Add date' }).click()
  const form = page.getByTestId('date-form')
  await form.getByRole('button', { name: 'Add date' }).click()
  await form.getByText('Please give the date a name.').waitFor()
  await form.getByLabel('Name').fill('Bad reminder')
  await form.getByLabel('Remind me (days before)').fill('-1')
  await form.getByRole('button', { name: 'Add date' }).click()
  await form.getByText('Remind me must be a whole number').waitFor()
  await form.getByRole('button', { name: 'Cancel' }).click()

  await addDate({ title: 'Registration renewal', date: plus(5), category: 'Renewal' })
  await addDate({ title: 'Lease ends', date: plus(60), remind: 30 })
  await addDate({ title: 'Ship day', category: 'Military' })
  await addDate({ title: 'Friend birthday', date: plus(0), category: 'Birthday', remind: 3, yearly: true })
  assert.match(await dateRow('Registration renewal').textContent(), /Registration renewal.*Renewal · Reminds 14 days before.*In 5 days/)
  assert.match(await dateRow('Lease ends').textContent(), /In 60 days/)
  assert.match(await dateRow('Friend birthday').textContent(), /Friend birthday.*every year.*Birthday · Reminds 3 days before.*Today/)
  // The reminder's "since" and "from" show when you open the date (Step 172).
  const reminderOf = async (title) => {
    await dateRow(title).getByRole('button', { name: title, exact: true }).click()
    const text = await page.getByTestId('date-form').getByTestId('date-reminder-text').textContent()
    await page.getByTestId('date-form').getByRole('button', { name: 'Cancel' }).click()
    return text
  }
  assert.match(await reminderOf('Lease ends'), /^Shows on Today from /)
  assert.match(await reminderOf('Registration renewal'), /^On your Today list since /)
  // Dates sit under a heading for their month, soonest first.
  const monthName = (key) => new Date(`${key}T12:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).replace(',', '')
  const heads = await page.getByTestId('dates-month').locator('.dates-month-head').allTextContents()
  assert.ok(heads[0].startsWith(monthName(plus(0))), heads.join(' | '))
  assert.ok(heads.at(-1).startsWith(monthName(plus(60))), heads.join(' | '))
  assert.match(await page.getByTestId('dates-needs-date').textContent(), /Needs a date.*Ship day.*Military/)
  assert.match(await page.getByTestId('dates-subtitle').textContent(), /Next: Friend birthday, today$/)
  // The sidebar counts the dates that are reminding now (today's and the one in 5 days).
  // Step 196: Dates is a tab of Calendar now, so the number sits on its tab.
  assert.equal(await sideOn().textContent(), 'Calendar')
  assert.equal(await pageTabOn().textContent(), 'Dates')
  assert.equal(await page.locator('.section-tab.is-active .nav-count').textContent(), '2')
  assert.equal(await page.getByTestId('stat-reminding').locator('b').textContent(), '2')
  assert.equal(await page.getByTestId('stat-needs-date').locator('b').textContent(), '1')
  // The Kind menu shows one kind at a time.
  await page.getByLabel('Kind of date').selectOption('Renewal')
  assert.equal(await dateRow('Registration renewal').count(), 1)
  assert.equal(await dateRow('Lease ends').count(), 0)
  await page.getByLabel('Kind of date').selectOption('')
  const d = await storedDate('Registration renewal')
  assert.deepEqual([d.date, d.remindDays, d.yearly, d.done], [plus(5), 14, false, false])
  await page.screenshot({ path: `${OUT}/99-important-dates.png`, fullPage: true })
})

await step('Important Dates: they show on Today (once reminding), the Dashboard and the Planner', async () => {
  await nav('Today')
  const strip = page.getByTestId('date-strip')
  assert.deepEqual(await strip.getByTestId('date-chip').locator('.date-chip-title').allTextContents(), ['Friend birthday', 'Registration renewal'])
  assert.equal(await strip.getByText('Lease ends').count(), 0, 'not reminding yet')
  await strip.getByTestId('date-chip').first().click()
  await page.getByTestId('dates-subtitle').waitFor()
  await goDashboard()
  const panel = homeRoom('Life')
  assert.match(await panel.getByTestId('life-date').first().textContent(), /Friend birthday.*Today/)
  assert.equal(await panel.getByTestId('life-date').count(), 3)
  await nav('Planner')
  const cell = page.locator(`.month-cell[data-day="${plus(0)}"]`)
  assert.match(await cell.getByTestId('date-marker').textContent(), /Friend birthday/)
  assert.match(await page.getByTestId('day-panel-dates').textContent(), /Friend birthday/)
  await page.getByRole('group', { name: 'Planner view' }).getByRole('button', { name: 'Week' }).click()
  assert.match(await page.locator(`.day-col[data-day="${plus(0)}"]`).getByTestId('date-marker').textContent(), /Friend birthday/)
  await page.locator(`.day-col[data-day="${plus(0)}"]`).getByTestId('date-marker').getByRole('button').click()
  await page.getByTestId('dates-subtitle').waitFor()
})

await step('Important Dates: Done finishes a one-time date (Undo brings it back); a yearly one moves to next year', async () => {
  await page.getByRole('button', { name: 'Mark "Registration renewal" done' }).click()
  assert.equal(await dateRow('Registration renewal').count(), 0)
  const doneRow = page.getByTestId('date-done-row').filter({ hasText: 'Registration renewal' })
  assert.match(await doneRow.textContent(), /Registration renewal.*Done .* · Renewal/)
  await page.getByRole('button', { name: 'Undo done for "Registration renewal"' }).click()
  await dateRow('Registration renewal').waitFor()
  assert.equal((await storedDate('Registration renewal')).done, false)
  await page.getByRole('button', { name: 'Mark "Friend birthday" done' }).click()
  const b = await storedDate('Friend birthday')
  const nextYear = `${Number(plus(0).slice(0, 4)) + 1}${plus(0).slice(4)}`
  assert.equal(b.date, nextYear)
  assert.match(await dateRow('Friend birthday').textContent(), /In 3\d\d days/)
  // Undo from the form puts it back on this year's day.
  await dateRow('Friend birthday').getByRole('button', { name: 'Friend birthday', exact: true }).click()
  await page.getByTestId('date-form').getByRole('button', { name: 'Undo last Done' }).click()
  assert.equal((await storedDate('Friend birthday')).date, plus(0))
})

await step('Important Dates: edit a date, and delete asks first', async () => {
  await page.getByTestId('date-row').filter({ hasText: 'Ship day' }).getByRole('button', { name: 'Ship day', exact: true }).click()
  const form = page.getByTestId('date-form')
  await form.getByLabel('Date', { exact: true }).fill(plus(90))
  await form.getByRole('button', { name: 'Save' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal(await page.getByTestId('dates-needs-date').count(), 0)
  assert.match(await dateRow('Ship day').textContent(), /In 90 days/)
  await dateRow('Lease ends').getByRole('button', { name: 'Lease ends', exact: true }).click()
  await page.getByTestId('date-form').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  assert.equal(await dateRow('Lease ends').count(), 0)
  assert.equal(await storedDate('Lease ends'), undefined)
})

await step('Important Dates (Step 188): a birthday from 1960 shows on its next day, and its birth year is kept', async () => {
  const born = `1960${plus(4).slice(4)}`.replace('-02-29', '-02-28')
  await addDate({ title: 'Grandparent birthday', date: born, yearly: true })
  assert.match(await dateRow('Grandparent birthday').textContent(), /In [34] days/)
  assert.equal((await storedDate('Grandparent birthday')).date, born)
  // One that passed two days ago isn't overdue any more.
  await addDate({ title: 'Passed anniversary', date: plus(-2), yearly: true })
  assert.match(await dateRow('Passed anniversary').textContent(), /In 36\d days/)
  for (const name of ['Grandparent birthday', 'Passed anniversary']) {
    await dateRow(name).getByRole('button', { name, exact: true }).click()
    await page.getByTestId('date-form').getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  }
})

await step('Important Dates: an optional end date — "on now" until its last day, and on every Planner day in between', async () => {
  await page.getByRole('button', { name: 'Add date' }).click()
  const form = page.getByTestId('date-form')
  await form.getByLabel('Name').fill('Conference')
  await form.getByLabel('Date', { exact: true }).fill(plus(-1))
  await form.getByLabel('End date').fill(plus(-3))
  await form.getByRole('button', { name: 'Add date' }).click()
  await form.getByText('The end date can’t be before the start date.').waitFor()
  await form.getByLabel('End date').fill(plus(2))
  await form.getByRole('button', { name: 'Add date' }).click()
  await form.waitFor({ state: 'detached' })
  const d = await storedDate('Conference')
  assert.deepEqual([d.date, d.endDate], [plus(-1), plus(2)])
  // Started yesterday, so it's on now (not past), and it lasts 4 days.
  const text = await dateRow('Conference').textContent()
  assert.match(text, /On now · ends in 2 days/)
  assert.match(text, / – /)
  assert.match(text, /4 days/)
  assert.match(await dateRow('Conference').getAttribute('class'), /is-today/)
  await page.screenshot({ path: `${OUT}/99-important-dates-end-date.png`, fullPage: true })
  // On the Planner it shows on each of its days.
  await nav('Planner')
  // On the Planner's month it runs as one bar across its days (Step 76), cut where a week or the month ends.
  const bars = page.getByTestId('date-bar').filter({ hasText: 'Conference' })
  const pieces = await bars.evaluateAll((els) => els.map((e) => [e.dataset.from, Number(e.dataset.span)]))
  const covered = pieces.flatMap(([from, n]) => Array.from({ length: n }, (_, i) => { const d = new Date(from + 'T12:00:00'); d.setDate(d.getDate() + i); return d.toLocaleDateString('en-CA') }))
  for (const n of [-1, 0, 1, 2]) {
    if (plus(n).slice(0, 7) !== plus(0).slice(0, 7)) continue
    assert.ok(covered.includes(plus(n)), `bar covers ${plus(n)}: ${JSON.stringify(pieces)}`)
  }
  assert.ok(!covered.includes(plus(3)), 'not past its last day')
  assert.equal(await page.locator('.month-cell').getByTestId('date-marker').filter({ hasText: 'Conference' }).count(), 0, 'a bar, not a marker per day')
  // The day panel still lists it.
  assert.match(await page.getByTestId('day-panel-dates').textContent(), /Conference/)
  // An end date needs a start date; clearing the end date makes it a one-day date again.
  await goDates()
  await dateRow('Conference').getByRole('button', { name: 'Conference', exact: true }).click()
  const edit = page.getByTestId('date-form')
  assert.equal(await edit.getByLabel('End date').inputValue(), plus(2))
  await edit.getByLabel('Date', { exact: true }).fill('')
  await edit.getByRole('button', { name: 'Save' }).click()
  await edit.getByText('Add the start date too, or clear the end date.').waitFor()
  await edit.getByLabel('Date', { exact: true }).fill(plus(10))
  await edit.getByLabel('End date').fill('')
  await edit.getByRole('button', { name: 'Save' }).click()
  await edit.waitFor({ state: 'detached' })
  assert.equal((await storedDate('Conference')).endDate, null)
  assert.match(await dateRow('Conference').textContent(), /In 10 days/)
  await dateRow('Conference').getByRole('button', { name: 'Conference', exact: true }).click()
  await page.getByTestId('date-form').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  assert.equal(await storedDate('Conference'), undefined)
  // A date that has passed but isn't done goes under "Past, still open", at the top.
  await addDate({ title: 'Old form', date: plus(-3), category: 'Deadline' })
  const first = page.getByTestId('dates-month').first()
  assert.match(await first.locator('.dates-month-head').textContent(), /^Past, still open/)
  assert.match(await first.textContent(), /Old form.*3 days ago/)
  assert.equal(await page.getByTestId('stat-overdue-dates').locator('b').textContent(), '1')
  await dateRow('Old form').getByRole('button', { name: 'Old form', exact: true }).click()
  await page.getByTestId('date-form').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  assert.equal(await page.getByTestId('stat-overdue-dates').locator('b').textContent(), '0')
})

await step('Import important dates: wrong files refused; a preview, then matching titles update and the rest are added', async () => {
  await goSettings()
  await page.getByTestId('dates-import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"premium-planner","kind":"bills","bills":[]}') })
  await page.getByText('This is not a Premium Planner important dates import file.').waitFor()
  const file = {
    app: 'premium-planner',
    kind: 'dates',
    dates: [
      { title: 'ship DAY', category: 'Military', remindDays: 30 }, // no date: keeps the one set in the app
      { title: 'Forms arrive', date: plus(20), category: 'Tax', remindDays: 14 },
      { title: 'Trip leaves', category: 'Travel' },
    ],
  }
  await page.getByTestId('dates-import-input').setInputFiles({ name: 'dates.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.getByTestId('dates-import-updates').textContent(), /Update 1 existing date.*Ship day/)
  assert.match(await dialog.getByTestId('dates-import-additions').textContent(), /Add 2 new dates.*Forms arrive.*Tax.*Trip leaves.*no date yet · Travel/)
  await dialog.getByRole('button', { name: 'Import dates' }).click()
  await page.getByText('Important dates imported: 1 updated, 2 added.').waitFor()
  const ship = await storedDate('Ship day')
  assert.deepEqual([ship.date, ship.remindDays], [plus(90), 30])
  await goDates()
  assert.match(await page.getByTestId('dates-needs-date').textContent(), /Trip leaves/)
  // Everything is saved after a reload, and the page fits a phone.
  await page.reload()
  await goDates()
  assert.match(await dateRow('Forms arrive').textContent(), /In 20 days/)
  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
  await page.screenshot({ path: `${OUT}/99b-important-dates-phone.png`, fullPage: true })
  await page.setViewportSize({ width: 1280, height: 820 })
})

// ---------- Chores (Step 42; made-up chores) ----------
await step('Notes (Step 80): write notes, pin, filter by category, search, link to a day in the Planner, make a task, delete', async () => {
  await goTo('Notes')
  await page.getByRole('heading', { level: 1, name: 'Notes' }).waitFor()
  assert.equal(await page.getByTestId('notes-subtitle').textContent(), 'A place to jot things down.')
  const header = page.locator('.notes-view .nw-head')
  const list = page.getByTestId('note-item')
  const pageCard = page.getByTestId('note-page')
  // A new note opens with its title ready for typing.
  await header.getByRole('button', { name: 'New note' }).click()
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Note title')
  await pageCard.getByLabel('Note title').fill('Plumber questions')
  await pageCard.getByLabel('Note text').fill('Ask about the sink\nCan they come Saturday?')
  await pageCard.getByLabel('Category').selectOption({ label: 'Household' })
  await pageCard.getByLabel('Day in the Planner').fill(plus(2))
  assert.match(await pageCard.getByTestId('note-day-link').textContent(), /in the Planner$/)
  assert.equal(await list.count(), 1)
  assert.match(await list.first().textContent(), /Plumber questions.*Ask about the sink/)
  // A second note, pinned: it goes to the top.
  await header.getByRole('button', { name: 'New note' }).click()
  await pageCard.getByLabel('Note title').fill('Gift ideas')
  await pageCard.getByLabel('Note text').fill('A good pen')
  await pageCard.getByLabel('Category').selectOption({ label: 'Personal' })
  await pageCard.getByRole('button', { name: 'Pin to top' }).click()
  assert.equal(await pageCard.getByRole('button', { name: 'Unpin' }).getAttribute('aria-pressed'), 'true')
  await pageCard.getByTestId('note-meta').getByText('Pinned').waitFor()
  assert.match(await list.nth(0).textContent(), /^Pinned: Gift ideas/)
  assert.match(await list.nth(1).textContent(), /^Plumber questions/)
  assert.equal(await page.getByTestId('notes-subtitle').textContent(), '2 notes · 1 pinned')
  // A new note left empty is thrown away when you pick another note.
  await header.getByRole('button', { name: 'New note' }).click()
  assert.equal(await list.count(), 3)
  await list.filter({ hasText: 'Plumber questions' }).click()
  assert.equal(await list.count(), 2)
  // Category chips show only categories that have notes, with counts; tapping one filters.
  const chips = page.locator('.notes-chips .category-chip')
  assert.deepEqual(await chips.allTextContents(), ['All2', 'Personal1', 'Household1'])
  await chips.filter({ hasText: 'Household' }).click()
  assert.deepEqual(await list.allTextContents().then((t) => t.map((x) => x.split('Ask')[0])), ['Plumber questions'])
  await chips.filter({ hasText: 'Household' }).click()
  assert.equal(await list.count(), 2)
  // Search looks through titles and text.
  await page.getByLabel('Search notes').fill('PEN')
  assert.equal(await list.count(), 1)
  assert.match(await list.first().textContent(), /Gift ideas/)
  await page.getByLabel('Search notes').fill('nothing like this')
  await page.getByText('No notes match.').waitFor()
  await page.getByLabel('Search notes').fill('')
  // Make a task: the note keeps a link to it, and the task has the note's title, text and day.
  await list.filter({ hasText: 'Plumber questions' }).click()
  await pageCard.getByRole('button', { name: 'Make a task' }).click()
  await pageCard.getByRole('button', { name: '✓ Task made · Open task' }).click()
  const form = page.getByRole('dialog')
  await form.getByRole('heading', { name: 'Edit task' }).waitFor()
  assert.equal(await form.getByLabel('Title').inputValue(), 'Plumber questions')
  assert.match(await form.locator('textarea').first().inputValue(), /Can they come Saturday\?/)
  await form.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  // With the task deleted, the note offers "Make a task" again.
  await pageCard.getByRole('button', { name: 'Make a task' }).waitFor()
  // The note shows on its day in the Planner, and opens from there.
  await pageCard.getByTestId('note-day-link').click()
  await col(plus(2)).getByTestId('note-marker').filter({ hasText: 'Plumber questions' }).waitFor()
  await col(plus(2)).getByTestId('note-marker').click()
  await page.getByRole('heading', { level: 1, name: 'Notes' }).waitFor()
  assert.equal(await page.getByTestId('note-page').getByLabel('Note title').inputValue(), 'Plumber questions')
  // The month shows a note mark on that day, and the day panel lists the note.
  await goTo('Planner')
  const cell = page.locator(`.month-cell[data-day="${plus(2)}"]:not(.is-outside)`)
  if (await cell.count()) {
    await cell.getByTestId('month-note-mark').waitFor()
    await cell.locator('.month-date').click()
    await page.getByTestId('day-panel-notes').getByText('Plumber questions').waitFor()
  }
  // The search box finds notes too.
  await openSearchPage()
  await searchBox().fill('sink')
  await page.getByTestId('search-notes').getByRole('button', { name: /Plumber questions/ }).click()
  await page.getByRole('heading', { level: 1, name: 'Notes' }).waitFor()
  assert.equal(await page.getByTestId('note-page').getByLabel('Note title').inputValue(), 'Plumber questions')
  await page.screenshot({ path: `${OUT}/80-notes.png` })
  // Delete asks first.
  await list.filter({ hasText: 'Gift ideas' }).click()
  await page.getByTestId('note-page').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  assert.equal(await list.count(), 1)
  assert.equal(await page.getByTestId('notes-subtitle').textContent(), '1 note')
})

await step('Chores: "Count from when it\'s done" makes a late chore\'s next copy due one repeat after today', async () => {
  await goTo('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await moreOptions()
  const dialog = page.getByRole('dialog')
  await dialog.getByPlaceholder('What needs to get done?').fill('Mop floors')
  await dialog.locator('input[type=date]').first().fill(plus(-2))
  await dialog.getByLabel('Repeat', { exact: true }).selectOption({ label: 'Weekly' })
  await dialog.getByRole('checkbox', { name: /Count from when it.s done/ }).check()
  await dialog.getByText('The next one is due one repeat after the day you finish it').waitFor()
  await dialog.getByRole('button', { name: 'Add task' }).click()
  await dialog.waitFor({ state: 'detached' })
  assert.match(await taskByTitle('Mop floors').textContent(), /Weekly after done/)
  await page.getByRole('button', { name: 'Mark "Mop floors" as done' }).click()
  const raw = (await stored()).tasks.filter((t) => t.title === 'Mop floors')
  const copy = raw.find((t) => !t.completed)
  assert.equal(copy.dueDate, plus(7), 'a week after today, not after the missed due date')
  assert.deepEqual(copy.repeat, { unit: 'week', interval: 1, fromDone: true })
  // Editing shows the box ticked.
  await goTo('Upcoming')
  await taskByTitle('Mop floors').locator('.task-body').click()
  assert.equal(await page.getByRole('dialog').getByRole('checkbox', { name: /Count from when it.s done/ }).isChecked(), true)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
})

await step('Import chores: a preview, then daily chores join a routine and the rest become repeating tasks (twice adds nothing)', async () => {
  await goSettings()
  await page.getByTestId('chores-import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"premium-planner","kind":"dates","dates":[]}') })
  await page.getByText('This is not a Premium Planner chores import file.').waitFor()
  const file = {
    app: 'premium-planner',
    kind: 'chores',
    routines: [{ name: 'Daily chores', timeOfDay: 'any', days: [0, 1, 2, 3, 4, 5, 6], steps: ['Make bed', 'Wipe counters'] }],
    tasks: [
      { title: 'Wash towels', category: 'household', dueDate: plus(4), repeat: { unit: 'week', interval: 1, fromDone: true }, notes: 'Best day: Thursday' },
      { title: 'Mop floors', category: 'household', dueDate: plus(3), repeat: { unit: 'week', interval: 1, fromDone: true } },
    ],
  }
  const upload = () => page.getByTestId('chores-import-input').setInputFiles({ name: 'chores.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  await upload()
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.getByTestId('chores-import-routine').textContent(), /New routine: Daily chores.*Make bed.*Wipe counters/)
  assert.match(await dialog.getByTestId('chores-import-tasks').textContent(), /Add 1 repeating task.*Wash towels.*Weekly after done · first/)
  assert.match(await dialog.textContent(), /Already in your tasks, so skipped: Mop floors\./)
  await page.screenshot({ path: `${OUT}/99c-chores-import.png` })
  await dialog.getByRole('button', { name: 'Import chores' }).click()
  await page.getByText('Chores imported: 2 routine steps, 1 repeating task.').waitFor()
  const data = await stored()
  const towels = data.tasks.find((t) => t.title === 'Wash towels')
  assert.deepEqual([towels.category, towels.dueDate, towels.repeat.fromDone, towels.notes], ['household', plus(4), true, 'Best day: Thursday'])
  assert.deepEqual(data.routines.find((r) => r.name === 'Daily chores').steps.map((x) => x.title), ['Make bed', 'Wipe counters'])
  await goHabits()
  await page.getByText('Daily chores').first().waitFor()
  // The same file again: nothing to add.
  await goSettings()
  await upload()
  await page.getByRole('dialog').getByText('Everything in this file is already in the app.').waitFor()
  assert.equal(await page.getByRole('dialog').getByRole('button', { name: 'Import chores' }).isDisabled(), true)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
})

// ---------- Health (Step 43; made-up numbers) ----------
const goHealth = () => nav('Health')
const healthForm = () => page.getByTestId('health-form')
const storedHealth = async () => (await stored()).health
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

await step('Health: log today (sleep, energy, weight, a run, push-ups); sleep hours and pace work themselves out', async () => {
  await goHealth()
  await page.getByTestId('health-headline').waitFor()
  await page.getByText(/No days logged yet/).waitFor()
  assert.equal(await page.getByTestId('health-days').count(), 0, 'no tiles or table before anything is logged')
  assert.equal(await page.getByTestId('workout-today').count(), 0, 'the workout routine starts off')
  await page.getByRole('button', { name: 'Log today' }).click()
  const form = healthForm()
  await form.getByLabel('Bedtime').fill('23:00')
  await form.getByLabel('Wake time').fill('06:15')
  assert.match(await form.getByTestId('health-sleep-hours').textContent(), /7h 15m of sleep/)
  await form.getByLabel('Energy (1–10)').fill('11')
  await form.getByLabel('Weight (lb)').fill('182.5')
  await form.getByLabel('Run (miles)').fill('2')
  await form.getByLabel('Run time').fill('18:75')
  await form.getByRole('button', { name: 'Save' }).click()
  await form.getByText('Run time should look like 18:30').waitFor()
  await form.getByLabel('Run time').fill('18:30')
  assert.match(await form.getByTestId('health-pace').textContent(), /9:15 \/mi/)
  await form.getByRole('button', { name: 'Save' }).click()
  await form.getByText('Energy should be a whole number from 1 to 10.').waitFor()
  await form.getByLabel('Energy (1–10)').fill('7')
  await form.getByLabel('Push-ups (max set)').fill('30')
  await form.getByRole('button', { name: 'Save' }).click()
  await form.waitFor({ state: 'detached' })
  const [entry] = (await storedHealth()).entries
  assert.deepEqual(
    [entry.date, entry.bedtime, entry.wake, entry.energy, entry.weight, entry.runMiles, entry.runSeconds, entry.pushups, entry.situps],
    [plus(0), '23:00', '06:15', 7, 182.5, 2, 1110, 30, null],
  )
  // The recent-days table: Day | Sleep | Energy | Weight | Run | Push-ups | Notes
  const cells = await page.getByTestId('health-row').first().locator('th, td').allTextContents()
  assert.deepEqual(cells, ['Today', '7h 15m', '7', '182.5 lb', '2 mi · 18:30', '30', ''])
  // Step 175 (HE1): the figure strip
  assert.match(await page.getByTestId('stat-avg-sleep').textContent(), /7 days7h 15m7\+ hours on 1 of 1 night/)
  assert.equal(await page.getByTestId('health-headline').textContent(), 'Today is logged · 7h 15m sleep, energy 7')
  assert.match(await page.getByTestId('stat-avg-energy').textContent(), /7 \/ 10best this week 7/)
  assert.match(await page.getByTestId('stat-weight').textContent(), /182.5 lbNo change to show yet/)
  assert.match(await page.getByTestId('stat-runs').textContent(), /2 mi1 run · average 9:15 \/mi/)
  assert.match(await page.getByTestId('sleep-chart').textContent(), /average 7h 15m/)
  assert.match(await page.getByTestId('health-strength').textContent(), /Push-ups30Sit-ups—Longest plank—/)
  assert.equal(await page.getByTestId('stat-workouts').count(), 0, 'no workout tally while the routine is off')
  assert.equal(await page.getByTestId('health-week-plan').count(), 0)
  await page.getByRole('button', { name: 'Edit today' }).waitFor()
  await page.screenshot({ path: `${OUT}/99d-health.png`, fullPage: true })
})

await step('Habits (Step 126): a habit linked to workouts ticks itself from the health log', async () => {
  await goHabits()
  await page.getByRole('button', { name: 'Add habit' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Habit name').fill('Miles run')
  await dialog.getByLabel('Target').fill('10')
  await dialog.getByLabel('Unit').fill('miles')
  await dialog.getByLabel('Ticks itself from').selectOption('workout')
  await dialog.getByTestId('habit-link-hint').getByText(/Use "miles" as the unit/).waitFor()
  await dialog.getByRole('button', { name: 'Add habit' }).click()
  const card = habitCard('Miles run')
  await card.getByText('ticks itself from workouts').waitFor()
  assert.match(await card.getByTestId('habit-progress').textContent(), /2 \/ 10 this week/, "today's 2-mile run counts")
  await openDay(card, plus(0))
  await sheetPanel().getByTestId('habit-auto-note').getByText('2 miles logged by itself from workouts.').waitFor()
  await sheetPanel().getByRole('button', { name: /^Add 1 to "Miles run"/ }).click()
  assert.match(await card.getByTestId('habit-progress').textContent(), /3 \/ 10 this week/, 'a hand tick adds on top')
  const saved = (await stored()).habits.find((h) => h.name === 'Miles run')
  assert.deepEqual([saved.link, saved.log], ['workout', { [plus(0)]: 1 }], 'only the hand tick is saved')
  await sheetPanel().getByRole('button', { name: 'Delete "Miles run"' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Delete/ }).click()
  await card.waitFor({ state: 'detached' })
  await goHealth()
})

await step('Health: log an earlier day by changing the date; tap a day to edit it; delete asks first', async () => {
  await page.getByRole('button', { name: 'Edit today' }).click()
  const form = healthForm()
  await form.getByLabel('Day').fill(plus(1))
  await form.getByRole('button', { name: 'Save' }).click()
  await form.getByText("You can't log a day that hasn't happened yet.").waitFor()
  await form.getByLabel('Day').fill(plus(-1))
  assert.equal(await form.getByLabel('Weight (lb)').inputValue(), '', 'an empty day starts empty')
  await form.getByLabel('Weight (lb)').fill('184')
  await form.getByLabel('Bedtime').fill('22:30')
  await form.getByRole('button', { name: 'Save' }).click()
  await form.getByText('For sleep, fill in both bedtime and wake time (or neither).').waitFor()
  await form.getByLabel('Bedtime').fill('')
  await form.getByLabel('Notes (optional)').fill('Made-up note')
  await form.getByRole('button', { name: 'Save' }).click()
  await form.waitFor({ state: 'detached' })
  assert.deepEqual((await storedHealth()).entries.map((e) => [e.date, e.weight]), [[plus(0), 182.5], [plus(-1), 184]])
  const row = page.getByTestId('health-row').filter({ hasText: 'Made-up note' })
  await row.getByRole('button').click()
  assert.equal(await healthForm().getByLabel('Weight (lb)').inputValue(), '184')
  await healthForm().getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByTestId('health-row').filter({ hasText: 'Made-up note' }).waitFor({ state: 'detached' })
  assert.equal((await storedHealth()).entries.length, 1)
})

await step('Workout routine: kept off until switched on; import a plan, then today\'s workout shows and can be marked done', async () => {
  await openSettings('Health')
  const card = page.getByTestId('workout-settings')
  const toggle = card.getByRole('switch', { name: 'Show my workout plan' })
  assert.equal(await toggle.isChecked(), false)
  await page.getByTestId('workout-import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"premium-planner","kind":"chores"}') })
  await card.getByText('This is not a Premium Planner workout plan import file.').waitFor()
  const today = DAY_NAMES[mondayIdx]
  const file = {
    app: 'premium-planner',
    kind: 'workout',
    days: [
      { day: today, title: 'Test Legs', run: '2 miles', exercises: ['Squats – 2×15', 'Wall Sit – 2×30 seconds'] },
      { day: DAY_NAMES[(mondayIdx + 1) % 7], title: 'Rest Day' },
    ],
  }
  await page.getByTestId('workout-import-input').setInputFiles({ name: 'w.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.getByTestId('workout-import-days').textContent(), new RegExp(`${today}: Test Legs.*Run 2 miles · 2 exercises`))
  await dialog.getByRole('button', { name: 'Import plan' }).click()
  await card.getByText('Your plan has 2 days.').waitFor()
  assert.equal((await storedHealth()).workout.enabled, false, 'importing does not switch it on')
  await goHealth()
  assert.equal(await page.getByTestId('workout-today').count(), 0, 'still hidden while off')
  await openSettings('Health')
  await toggle.check()
  await goHealth()
  const workout = page.getByTestId('workout-today')
  assert.match(await workout.textContent(), /Test Legs.*Run: 2 miles.*Squats – 2×15.*Wall Sit/)
  await workout.getByRole('button', { name: 'Mark done' }).click()
  await workout.getByRole('button', { name: /Done · Undo/ }).waitFor()
  const entry = (await storedHealth()).entries.find((e) => e.date === plus(0))
  assert.deepEqual([entry.workoutDone, entry.weight], [true, 182.5], 'keeps the rest of the day')
  assert.match(await page.getByTestId('stat-workouts').textContent(), /Workouts done1 of 4 planned/)
  // This week's plan: Monday to Sunday, today outlined, days with no plan say so.
  // Step 82: today's workout first, the week as a strip of 7 marks beside it.
  const plan = page.getByTestId('health-week-plan')
  assert.equal(await plan.locator('ol > li').count(), 7)
  assert.equal(await plan.locator('ol > li').nth(mondayIdx).getAttribute('data-testid'), 'health-plan-today')
  assert.match(await plan.locator('ol > li').nth(mondayIdx).textContent(), /✓Test LegsDone$/)
  assert.match(await page.getByTestId('health-plan-summary').textContent(), /^1 done/)
  if (mondayIdx < 6) assert.match(await plan.locator('ol > li').nth(mondayIdx + 1).textContent(), /Rest DayRest day/)
  if (mondayIdx > 0) assert.match(await plan.locator('ol > li').nth(mondayIdx - 1).textContent(), /Nothing planned/)
  // The day's form shows the planned workout too.
  await page.getByRole('button', { name: 'Edit today' }).click()
  assert.equal(await healthForm().getByRole('checkbox', { name: /Did the planned workout/ }).isChecked(), true)
  await healthForm().getByRole('button', { name: 'Cancel' }).click()
  await page.screenshot({ path: `${OUT}/99e-health-workout.png`, fullPage: true })
  // Step 92: on a phone, last night and "Edit today" on top; everything else opens in a bottom panel.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    const summary = page.getByTestId('health-phone-summary')
    assert.match(await summary.textContent(), /Last night.*Edit today/)
    assert.equal(await page.getByTestId('health-week-plan').count(), 0, 'the plan waits behind its row')
    assert.match(await page.getByTestId('health-open-workout').textContent(), /Today’s workout · Test LegsDone/)
    await page.getByTestId('health-open-workout').click()
    await page.getByRole('dialog').getByTestId('workout-today').waitFor()
    await page.keyboard.press('Escape')
    await page.getByTestId('health-open-days').click()
    assert.ok((await page.getByRole('dialog').getByTestId('health-row').count()) >= 1)
    await page.keyboard.press('Escape')
    await page.screenshot({ path: `${OUT}/99f-health-phone.png` })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Workout routine: edit a day\'s plan in Settings; switching it off hides it but keeps the plan', async () => {
  await openSettings('Health')
  const card = page.getByTestId('workout-settings')
  await card.getByRole('button', { name: 'Edit plan…' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: DAY_NAMES[mondayIdx].slice(0, 3), exact: true }).click()
  assert.equal(await dialog.getByLabel('Focus').inputValue(), 'Test Legs')
  await dialog.getByLabel('Focus').fill('Test Legs & Core')
  await dialog.getByLabel('Exercises').fill('Squats – 2×15\nPlank – 2×30 seconds\n')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.waitFor({ state: 'detached' })
  const day = (await storedHealth()).workout.days[mondayIdx]
  assert.deepEqual(day, { title: 'Test Legs & Core', run: '2 miles', exercises: ['Squats – 2×15', 'Plank – 2×30 seconds'] })
  await openSettings('Health')
  await card.getByRole('switch', { name: 'Show my workout plan' }).uncheck()
  await goHealth()
  assert.equal(await page.getByTestId('workout-today').count(), 0)
  assert.equal((await storedHealth()).workout.days[mondayIdx].title, 'Test Legs & Core', 'plan kept')
  // Saved after a reload, and the page fits a phone.
  await page.reload()
  await goHealth()
  assert.match(await page.getByTestId('health-row').first().textContent(), /Workout done/)
  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
  await page.screenshot({ path: `${OUT}/99f-health-phone.png`, fullPage: true })
  await page.setViewportSize({ width: 1280, height: 820 })
})

// ---------- Travel (Step 44; made-up trips) ----------
const goTravel = () => nav('Travel')
const travelTab = (name) => page.locator('.finance-tabs').getByRole('button', { name, exact: true }).click()
const tripCard = (name) => page.getByTestId('trip-card').filter({ hasText: name })
const storedTravel = async () => (await stored()).travel

await step('Travel (Step 88): adding a trip asks only its name and status, then opens its trip plan for everything else', async () => {
  await goTravel()
  await page.getByTestId('travel-subtitle').waitFor()
  assert.match(await page.getByTestId('trips-upcoming').textContent(), /Upcoming trips.*No trips planned/)
  await page.getByRole('button', { name: 'Add trip' }).click()
  const form = page.getByTestId('trip-form')
  await form.getByRole('button', { name: 'Add trip' }).click()
  await form.getByText('Please give the trip a name.').waitFor()
  assert.equal(await form.getByLabel('Trip budget').count(), 0, 'no budget, dates or costs on the form any more')
  assert.equal(await form.getByLabel('Final cost').count(), 0, 'final cost only when editing')
  assert.match(await form.getByTestId('trip-form-hint').textContent(), /trip plan opens/)
  await form.getByLabel('Trip name').fill('Test Beach Trip')
  await form.getByLabel('Status').selectOption('booked')
  await form.getByRole('button', { name: 'Add trip' }).click()
  await form.waitFor({ state: 'detached' })
  // The trip plan opens: "Trip plan" above the trip's name (no more "Itinerary" twice).
  await page.getByRole('heading', { level: 1, name: 'Test Beach Trip' }).waitFor()
  await page.locator('.itin-eyebrow', { hasText: 'Trip plan' }).waitFor()
  assert.equal(await page.getByRole('heading', { level: 1, name: 'Itinerary' }).count(), 0)
  // Trip basics: dates (the end can't be before the start), destination, who's going.
  await page.getByLabel('Start date').fill(plus(30))
  await page.getByLabel('End date').fill(plus(20))
  await page.getByText('The end date is before the start date.').waitFor()
  await page.getByLabel('End date').fill(plus(33))
  await page.getByLabel('Destination').fill('Test Coast')
  await page.getByLabel("Who's going").fill('Test Friend')
  // Costs & budget.
  await page.getByRole('tab', { name: 'Costs' }).click()
  await page.getByLabel('Trip budget').fill('1,000')
  await page.getByLabel('Trip budget').blur()
  await page.getByRole('button', { name: 'Add a cost' }).click()
  const cost = (n) => page.getByTestId('itin-price').nth(n)
  await cost(0).getByLabel('What').fill('Hotel')
  await cost(0).getByLabel('Amount').fill('450.50')
  await cost(0).getByLabel('Amount').blur()
  await cost(0).getByLabel('Notes').fill('3 nights')
  await page.getByRole('button', { name: 'Add a cost' }).click()
  await cost(1).getByLabel('What').fill('Gas')
  await cost(1).getByLabel('Amount').fill('80')
  await cost(1).getByLabel('Amount').blur()
  // Activities & excursions, with a price and a discount.
  await page.getByRole('tab', { name: 'Activities' }).click()
  await page.getByRole('button', { name: 'Add an activity' }).click()
  const act = page.getByTestId('itin-activity').first()
  await act.getByRole('textbox', { name: 'Activity' }).fill('Test kayak tour')
  await act.getByLabel('Place').fill('Test Bay')
  await act.getByLabel('Length').fill('2 hrs')
  await act.getByLabel('Price').fill('120')
  await act.getByLabel('Price').blur()
  await act.getByLabel('Discount').fill('20')
  await act.getByLabel('Discount').blur()
  await page.getByRole('tab', { name: 'Costs' }).click()
  assert.equal(await page.getByTestId('itin-total').textContent(), 'Planned $630.50 · $369.50 left')
  assert.match(await page.getByTestId('plan-subtitle').textContent(), /^Booked · .* · budget \$1,000\.00 · Edit trip$/)
  const [trip] = (await storedTravel()).trips
  assert.deepEqual([trip.budget, trip.costs.length, trip.excursions[0].discount, trip.status, trip.destination, trip.companions], [1000, 2, 20, 'booked', 'Test Coast', 'Test Friend'])
  await page.getByRole('button', { name: '‹ Back to Travel' }).click()
  // The card shows what's in the plan, with the big plan button.
  const card = tripCard('Test Beach Trip')
  assert.match(await card.textContent(), /Test Beach TripBooked.*Test Coast · 4 days · with Test Friend/)
  assert.equal(await card.locator('.cost-head').textContent(), 'Planned so far $630.50 of $1,000.00 budget$369.50 left')
  // Step 174 (TV1): one thin bar with the largest costs listed under it, biggest first.
  assert.equal(await card.locator('.tv-piece').count(), 3)
  assert.equal((await card.getByTestId('cost-small').innerText()).replace(/\s+/g, ' '), 'Hotel $450.50 Activities $100.00 Gas $80.00')
  assert.equal(await card.locator('.tv-budget-line').count(), 0, 'not over budget')
  assert.equal(await card.getByTestId('trip-countdown').textContent(), '30days to go')
  assert.equal(await card.locator('.cost-bar').getAttribute('aria-label'), '$630.50 of $1,000.00: Hotel $450.50, Activities $100.00, Gas $80.00')
  assert.equal(await card.getByRole('button', { name: 'Open trip plan for Test Beach Trip' }).textContent(), 'Open trip plan →')
  assert.match(await page.getByTestId('travel-subtitle').textContent(), /Next trip: Test Beach Trip, in 30 days/)
  const passport = page.getByTestId('travel-passport')
  assert.match(await page.getByTestId('passport-states').textContent(), /U\.S\. states0 \/ 50visited/)
  assert.equal(await page.getByTestId('passport-year').textContent(), 'Trips this year0none completed yet')
  assert.match(await passport.textContent(), /Continents0 \/ 7/)
  assert.equal(await page.getByTestId('travel-continents').locator('li.is-on').count(), 0)
  await page.screenshot({ path: `${OUT}/99g-travel.png`, fullPage: true })
})

await step('Travel (Step 86/88): the trip plan updates the page as you type, prints as a PDF, and the card shows its flights and hotel', async () => {
  await tripCard('Test Beach Trip').getByRole('button', { name: 'Open trip plan for Test Beach Trip' }).click()
  await page.getByRole('heading', { level: 1, name: 'Test Beach Trip' }).waitFor()
  const paper = page.getByTestId('itin-page')
  // Every day of the trip is in the schedule; the page starts from the trip basics.
  await page.getByRole('tab', { name: 'Schedule' }).click()
  assert.equal(await page.getByTestId('itin-days').getByRole('button').count(), 4)
  assert.equal(await page.getByTestId('itin-day').count(), 1, 'a day at a time (Step 223)')
  assert.match(await paper.textContent(), /Test Beach Trip Itinerary.*General information.*Location: Test Coast.*Who's going: Test Friend/)
  await page.getByRole('tab', { name: 'Hotel' }).click()
  await page.getByLabel('Hotel name').fill('Test Inn')
  await page.getByRole('tab', { name: 'Getting there' }).click()
  await page.getByLabel('Flight airline').fill('Test Air')
  await page.getByRole('button', { name: 'Add a flight' }).click()
  await page.getByLabel('Route & flight').fill('AAA to BBB – Flight 12')
  await page.getByLabel('Depart').fill('9:00 AM')
  await page.getByLabel('Reservation').fill('XYZ789')
  // Booked costs print in bold; a new cost line adds to the total.
  await page.getByRole('tab', { name: 'Costs' }).click()
  await page.getByTestId('itin-price').first().getByLabel('Booked').check()
  await page.getByTestId('itin-price').nth(1).getByLabel('What').fill('Food')
  await page.getByTestId('itin-price').nth(1).getByLabel('Amount').fill('100')
  await page.getByTestId('itin-price').nth(1).getByLabel('Amount').blur()
  assert.equal(await page.getByTestId('itin-total').textContent(), 'Planned $650.50 · $349.50 left')
  await page.getByRole('tab', { name: 'Schedule' }).click()
  await page.getByTestId('itin-day').first().getByRole('button', { name: 'Add a time' }).click()
  const item = page.getByTestId('itin-item').first()
  await item.getByLabel('Time').fill('10:00 AM')
  await item.getByLabel('What').fill('Kayak tour')
  assert.equal(await item.getByLabel('Booked').count(), 0, 'nothing on the schedule needs booking (Step 247)')
  await page.getByRole('tab', { name: 'Trip' }).click()
  await page.getByLabel('Next step').fill('Pack the snorkel gear')
  // The live page, in the Google Docs' order, with booked items in bold.
  const text = await paper.textContent()
  assert.match(text, /Flight airline: Test Air.*Hotel: Test Inn.*Activities: Test kayak tour/)
  assert.match(text, /Flight information.*AAA to BBB – Flight 12.*Depart: 9:00 AM.*Test Air \(reservation number: XYZ789\)/)
  assert.match(text, /Prices.*Hotel: \$450\.50.*Food: \$100\.00.*Activities: \$100\.00.*Total = \$650\.50 \(budget \$1,000\.00\).*Activities.*Test kayak tour \(Test Bay, 2 hrs\): \$100\.00.*Daily schedule.*10:00 AM – Kayak tour/)
  assert.ok(!/Transportation|Hotel information/.test(text), 'empty sections are left out')
  assert.deepEqual(await paper.locator('li.is-booked').allTextContents(), ['Hotel: $450.50', 'Total = $650.50 (budget $1,000.00)'])
  // Step 223: the hotel can have its own dates; the page follows, and one press goes back to the trip's.
  await page.getByRole('tab', { name: 'Hotel' }).click()
  assert.equal(await page.getByLabel('Check in date').inputValue(), plus(30))
  assert.match(await page.getByTestId('itin-stay').textContent(), /^3 nights · Same as the trip/)
  await page.getByLabel('Check in date').fill(plus(31))
  assert.match(await page.getByTestId('itin-stay').textContent(), /^2 nights · different/)
  assert.match(await paper.textContent(), /Hotel information.*Reservation dates/)
  assert.equal((await storedTravel()).trips[0].itinerary.hotelFrom, plus(31))
  await page.screenshot({ path: `${OUT}/223-trip-hotel.png` })
  await page.getByRole('button', { name: 'Use the trip’s dates' }).click()
  assert.equal(await page.getByLabel('Check in date').inputValue(), plus(30))
  await page.getByRole('tab', { name: 'Trip' }).click()
  // Saved on the trip itself.
  const [saved] = (await storedTravel()).trips
  assert.deepEqual([saved.itinerary.airline, saved.stay, saved.costs.length, saved.costs[0].booked, saved.nextStep], ['Test Air', 'Test Inn', 2, true, 'Pack the snorkel gear'])
  // Save as PDF prints only the page, named after the trip.
  const printed = await page.evaluate(() => {
    let seen = null
    const real = window.print
    window.print = () => {
      seen = { title: document.title, marked: document.body.classList.contains('print-itinerary'), copy: document.querySelector('.itin-print .itin-paper')?.textContent.includes('Kayak tour') }
    }
    document.querySelector('[data-testid="itin-pdf"]').click()
    window.print = real
    window.dispatchEvent(new Event('afterprint'))
    return { seen, after: document.body.classList.contains('print-itinerary') }
  })
  assert.deepEqual(printed, { seen: { title: 'Test Beach Trip Itinerary', marked: true, copy: true }, after: false })
  await page.screenshot({ path: `${OUT}/99g-itinerary.png`, fullPage: true })
  // "Edit trip" from the plan opens the short form.
  await page.getByTestId('plan-subtitle').getByRole('button', { name: 'Edit trip' }).click()
  const form = page.getByTestId('trip-form')
  assert.match(await form.getByTestId('trip-form-hint').textContent(), /planned in the trip plan/)
  await page.keyboard.press('Escape')
  await form.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: '‹ Back to Travel' }).click()
  const card = tripCard('Test Beach Trip')
  assert.equal((await card.getByTestId('trip-plan-facts').innerText()).replace(/\s+/g, ' '), 'FLIGHTS AAA to BBB – Flight 12 · 9:00 AM HOTEL Test Inn · 3 nights')
  assert.match(await card.textContent(), /Next: Pack the snorkel gear/)
})

await step('Travel: finishing a trip with its final cost moves it to Past and shows if it went over budget', async () => {
  await tripCard('Test Beach Trip').getByRole('button', { name: 'Edit trip Test Beach Trip' }).click()
  const form = page.getByTestId('trip-form')
  assert.equal(await form.getByLabel('Trip name').inputValue(), 'Test Beach Trip')
  await form.getByLabel('Status').selectOption('completed')
  await form.getByLabel('Final cost').fill('abc')
  await form.getByRole('button', { name: 'Save' }).click()
  await form.getByText("Final cost isn't a valid amount.").waitFor()
  await form.getByLabel('Final cost').fill('1,050')
  await form.getByRole('button', { name: 'Save' }).click()
  await form.waitFor({ state: 'detached' })
  // Batch 2 (item 9): completing a trip offers to add it to the Travel Log.
  const offer = page.getByTestId('trip-to-log')
  await offer.waitFor()
  await offer.getByRole('button', { name: 'Not now' }).click()
  await offer.waitFor({ state: 'detached' })
  assert.match(await page.getByTestId('trips-past').textContent(), /Been there1 trip.*Test Beach TripTest Coast.*\$1,050\.00final cost\$50\.00 over/)
  assert.equal(await page.getByTestId('passport-year').textContent(), plus(33).slice(0, 4) === plus(0).slice(0, 4) ? 'Trips this year1completed · $1,050.00 spent' : 'Trips this year0none completed yet', 'counted by the year the trip ends')
  assert.match(await page.getByTestId('trips-upcoming').textContent(), /No trips planned/)
  // A finished trip keeps a small link to its plan.
  await tripCard('Test Beach Trip').getByRole('button', { name: 'Open trip plan for Test Beach Trip' }).waitFor()
})

await step('Bucket List (its own page, the Someday tab of Travel): add goals, tick one done (records today), and the numbers update', async () => {
  assert.deepEqual(await page.locator('[role=group][aria-label="Life"]').locator('.nav-item').allTextContents(), ['Travel', 'Books', 'Recipes', 'Health', 'Air Force', 'Year in review'])
  assert.deepEqual(await pageTabLabels(), ['Travel', 'Someday'], 'the Bucket List is the Someday tab beside Travel')
  assert.deepEqual(await page.locator('.finance-tabs button').allTextContents(), ['Trips', 'Map', 'Journal', 'Experiences', 'Places'], 'Travel no longer has a bucket list tab')
  await goTo('Bucket List')
  await page.getByTestId('bucket-hero-title').waitFor()
  for (const [title, priority] of [['Test zip line', 'high'], ['Test hot air balloon', 'low']]) {
    await page.getByRole('button', { name: 'Add goal' }).click()
    const form = page.getByTestId('bucket-form')
    await form.getByLabel('Goal').fill(title)
    await form.getByLabel('Category').fill('Test Adventures')
    await form.getByLabel('Priority').selectOption(priority)
    await form.getByRole('button', { name: 'Add goal' }).click()
    await form.waitFor({ state: 'detached' })
  }
  await page.getByRole('checkbox', { name: 'Done: Test zip line' }).check()
  assert.equal((await storedTravel()).bucket.find((b) => b.title === 'Test zip line').doneOn, plus(0))
  assert.match(await page.getByTestId('stat-bucket-percent').textContent(), /50%/)
  assert.deepEqual(await page.getByTestId('bucket-row').locator('.bill-name').allTextContents(), ['Test hot air balloon', 'Test zip line'], 'open goals first')
  await page.getByRole('button', { name: 'Test hot air balloon' }).click()
  await page.getByTestId('bucket-form').getByLabel('Status').selectOption('in-progress')
  await page.getByTestId('bucket-form').getByRole('button', { name: 'Save' }).click()
  assert.match(await page.getByTestId('stat-bucket-progress').textContent(), /1/)
  // Step 70: the navy summary, and one card per category with its own count.
  assert.equal(await page.getByTestId('bucket-hero-title').textContent(), '1 goal crossed off, 1 to go')
  assert.match(await page.getByTestId('stat-bucket-latest').textContent(), /^LatestTest zip line\w{3} \d{4}$/)
  assert.match(await page.getByTestId('stat-bucket-high').textContent(), /0/)
  const room = page.getByTestId('bucket-group').filter({ hasText: 'Test Adventures' })
  assert.equal(await room.getByTestId('bucket-group-count').textContent(), '1 of 2 done')
  assert.match(await room.getByTestId('bucket-row').first().textContent(), /Test hot air balloonIn progress/)
  await room.getByRole('button', { name: '+ Add to Test Adventures' }).click()
  const form = page.getByTestId('bucket-form')
  assert.equal(await form.getByLabel('Category').inputValue(), 'Test Adventures', 'the category is filled in')
  await form.getByLabel('Goal').fill('Test cliff jump')
  await form.getByLabel('Priority').selectOption('high')
  await form.getByRole('button', { name: 'Add goal' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal(await room.getByTestId('bucket-group-count').textContent(), '1 of 3 done')
  assert.match(await page.getByTestId('bucket-next').textContent(), /Test cliff jumpNot started/)
  assert.match(await page.getByTestId('bucket-bars').textContent(), /Test Adventures1 of 3/)
  assert.match(await room.getByTestId('bucket-row').filter({ hasText: 'Test cliff jump' }).textContent(), /High$/)
  await page.getByRole('button', { name: /New category/ }).click()
  assert.equal(await page.getByTestId('bucket-form').getByLabel('Category').inputValue(), '')
  await page.getByTestId('bucket-form').getByRole('button', { name: 'Cancel' }).click()
  await room.getByRole('button', { name: 'Test cliff jump' }).click()
  await page.getByTestId('bucket-form').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  assert.equal(await room.getByTestId('bucket-group-count').textContent(), '1 of 2 done')
})

await step('Bucket List: Travel has one line about your travel goals, which opens the Bucket List', async () => {
  await page.getByRole('button', { name: 'Add goal' }).click()
  const form = page.getByTestId('bucket-form')
  await form.getByLabel('Goal').fill('Test northern lights')
  await form.getByLabel('Category').fill('Travel & Unique Journeys')
  await form.getByRole('button', { name: 'Add goal' }).click()
  await form.waitFor({ state: 'detached' })
  await goTravel()
  const card = page.getByTestId('travel-goals-card')
  assert.match(await card.textContent(), /Travel goals 0 of 1 done/)
  await card.getByRole('button', { name: /Open Bucket List/ }).click()
  await page.getByTestId('bucket-hero-title').waitFor()
  await page.getByRole('checkbox', { name: 'Done: Test northern lights' }).check()
  assert.equal((await storedTravel()).bucket.find((b) => b.title === 'Test northern lights').status, 'done')
  await goTravel()
  assert.equal(await page.getByTestId('travel-goals-count').textContent(), '1 of 1 done')
})

await step('Places: tick states and add countries; territories and continents are counted separately', async () => {
  await goTravel()
  await travelTab('Places')
  await page.getByRole('button', { name: 'Texas', exact: true }).click()
  await page.getByRole('button', { name: 'Ohio', exact: true }).click()
  await page.getByRole('button', { name: 'Ohio', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: 'Texas', exact: true }).getAttribute('aria-pressed'), 'true')
  // Step 71 / Batch 3 (TR2): states sit in their Census region, A–Z, visited ones filled in.
  const south = page.getByRole('region', { name: 'South', exact: true })
  assert.equal(await south.getByTestId('place-region-count').textContent(), '1 of 16 states')
  assert.deepEqual(await south.getByTestId('place-region-states').locator('button[aria-pressed="true"]').allTextContents(), ['Texas'])
  assert.equal(await south.getByTestId('place-region-states').locator('.place-state').count(), 16)
  assert.deepEqual(await page.getByTestId('place-region').locator('h2').allTextContents(), ['Northeast', 'Midwest', 'South', 'West'])
  assert.equal(await page.getByRole('region', { name: 'Midwest', exact: true }).getByTestId('place-region-count').textContent(), '0 of 12 states', 'Ohio was ticked and unticked')
  const addCountry = async (name, continent, territory) => {
    await page.getByLabel('Country visited').fill(name)
    await page.getByLabel('Continent', { exact: true }).selectOption(continent)
    if (territory) await page.getByRole('checkbox', { name: 'Territory' }).check()
    await page.getByTestId('places-countries').getByRole('button', { name: 'Add' }).click()
  }
  await addCountry('Testland', 'Europe')
  await addCountry('Test Isle', 'North America', true)
  await addCountry('testland', 'Asia')
  await page.getByText('testland is already on your list.').waitFor()
  assert.match(await page.getByTestId('stat-states').textContent(), /1\s*of 50/)
  assert.match(await page.getByTestId('stat-countries').textContent(), /1\s*of 195/)
  assert.match(await page.getByTestId('stat-continents').textContent(), /2\s*of 7/)
  assert.deepEqual(await page.getByTestId('place-continent').filter({ has: page.locator('.place-continent-count', { hasNotText: 'still to go' }) }).allTextContents(), ['North America1 territory', 'Europe1 country'])
  assert.deepEqual((await storedTravel()).places.states, ['Texas'])
  await page.getByRole('button', { name: 'Remove Test Isle' }).click()
  assert.match(await page.getByTestId('stat-continents').textContent(), /1\s*of 7/)
  // The Trips tab's passport and stamps follow the places (Step 69).
  await addCountry('Test Isle', 'North America', true)
  await travelTab('Trips')
  assert.match(await page.getByTestId('passport-states').textContent(), /1 \/ 50/)
  assert.match(await page.getByTestId('passport-countries').textContent(), /Countries1 \/ 195\+ 1 territory/)
  assert.deepEqual(await page.getByTestId('travel-continents').locator('li.is-on b').allTextContents(), ['North America', 'Europe'])
  assert.deepEqual(await page.getByTestId('travel-stamp').allTextContents(), ['Test IsleTerritory', 'TestlandEurope'])
  assert.equal(await page.getByTestId('travel-stamps').locator('.section-count').textContent(), '1 country · 1 territory')
  await page.getByTestId('travel-stamps').getByRole('button', { name: '+ Add a stamp' }).click()
  await page.getByTestId('places-countries').waitFor()
  await page.getByRole('button', { name: 'Remove Test Isle' }).click()
})

await step('Phone Life pages (Step 99): Travel shows the next trip first, the trip plan is rows that open panels, and the Bucket List is categories as rows', async () => {
  await nav('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  try {
    // TR1: Travel
    await phoneGo(page, 'Travel')
    const next = page.getByTestId('trip-phone-next')
    await next.waitFor()
    assert.equal(await page.locator('.passport-layout').count(), 0, 'no passport on a phone')
    assert.equal(await page.locator('.travel-view .finance-tabs').count(), 0, 'no Trips/Places tabs on a phone')
    const places = page.getByTestId('trip-phone-places')
    assert.deepEqual(await places.locator('.phone-row-title').allTextContents(), ['U.S. states', 'Countries', 'Continents'])
    assert.match(await places.textContent(), /U\.S\. states1 of 50/)
    assert.ok((await overflow()) <= 0, 'Travel does not scroll sideways')
    // Step 108 (PL2): each Places row opens its own list, and each place opens its own page.
    await places.getByText('Countries').click()
    await page.getByTestId('places-phone-countries').waitFor()
    await page.locator('.travel-view .note-back').click()
    await page.getByTestId('places-phone-rows').waitFor()
    assert.deepEqual(await page.getByTestId('places-phone-rows').locator('.phone-row-title').allTextContents(), ['U.S. states', 'Countries', 'Continents'])
    await page.getByTestId('places-row-states').click()
    await page.getByTestId('places-phone-states').getByRole('button', { name: 'Texas' }).click()
    await page.getByTestId('place-page').waitFor()
    assert.match(await page.getByTestId('place-page-sub').textContent(), /^U\.S\. state · South · Visited/)
    assert.match(await page.getByTestId('place-page').textContent(), /Trips there.*Bucket list goals there/)
    assert.equal(await page.locator('.pl-title').textContent(), 'Texas')
    assert.ok((await overflow()) <= 0, 'a place page does not scroll sideways')
    await page.screenshot({ path: `${OUT}/108a-place-phone.png` })
    await page.locator('.travel-view .note-back').click() // to the states
    await page.locator('.travel-view .note-back').click() // to Places
    await page.getByTestId('places-row-continents').click()
    await page.getByTestId('places-phone-continents').getByRole('button', { name: /^Antarctica/ }).click()
    assert.match(await page.getByTestId('place-page-sub').textContent(), /still to go/)
    await page.locator('.travel-view .note-back').click()
    await page.locator('.travel-view .note-back').click()
    await page.getByTestId('places-phone').waitFor()
    await page.screenshot({ path: `${OUT}/108b-places-phone.png` })
    await page.locator('.travel-view .note-back').click()
    await next.waitFor()

    // The trip plan: one row per section; tapping one opens its fields in a bottom panel.
    const open = next.getByRole('button', { name: 'Open trip plan →' })
    if (await open.count()) await open.click()
    else await page.getByTestId('trip-phone-row').first().click()
    const rows = page.getByTestId('plan-phone-row')
    await rows.first().waitFor()
    assert.deepEqual(await rows.locator('.phone-row-title').allTextContents(), ['Trip basics', 'Transportation', 'Flight information', 'Hotel information', 'Costs & budget', 'Activities & excursions', 'Daily schedule', 'Notes'])
    assert.equal(await page.getByTestId('itin-page').count(), 0, 'the live page preview stays on the computer')
    await rows.filter({ hasText: 'Costs & budget' }).click()
    const sheet = page.getByRole('dialog', { name: 'Costs & budget' })
    await sheet.getByLabel('Trip budget').first().waitFor()
    await sheet.getByRole('button', { name: 'Done' }).click()
    await sheet.waitFor({ state: 'detached' })
    assert.ok((await overflow()) <= 0, 'the trip plan does not scroll sideways')
    // Step 99.1: a short header; Save as PDF and the links come after the rows.
    assert.match(await page.getByTestId('plan-subtitle').textContent(), /^Trip plan/)
    assert.equal(await page.locator('.itinerary-view .itin-actions').count(), 0)
    const below = await page.evaluate(() => document.querySelector('[data-testid="itin-pdf"]').getBoundingClientRect().top > document.querySelector('[data-testid="plan-phone-rows"]').getBoundingClientRect().bottom)
    assert.ok(below, 'Save as PDF sits under the rows')
    await page.screenshot({ path: `${OUT}/99-phone-trip-plan.png` })
    await page.getByRole('button', { name: '‹ Travel' }).click()
    await next.waitFor()

    // BK1: Bucket List
    await phoneGo(page, 'Bucket List')
    await page.getByTestId('bucket-hero').waitFor()
    const cats = page.getByTestId('bucket-phone-category')
    assert.ok((await cats.count()) >= 1, 'a row per category')
    const first = (await cats.first().locator('.phone-row-title').textContent()).trim()
    await cats.first().click()
    const catSheet = page.getByRole('dialog', { name: first })
    await catSheet.getByTestId('bucket-phone-goal').first().waitFor()
    await catSheet.getByRole('button', { name: `Add a goal to ${first}` }).click()
    const form = page.getByTestId('bucket-form')
    assert.equal(await form.getByLabel('Category').inputValue(), first, 'adding from a category fills it in')
    await form.getByRole('button', { name: 'Cancel' }).click()
    assert.ok((await overflow()) <= 0, 'the Bucket List does not scroll sideways')
    await page.screenshot({ path: `${OUT}/99-phone-bucket.png` })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
  await nav('Wealth overview')
})

await step('Import travel: a preview, then trips, bucket list goals and places are added (a trip with the same name is updated)', async () => {
  await goSettings()
  await page.getByTestId('travel-import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"premium-planner","kind":"chores"}') })
  await page.getByText('This is not a Premium Planner travel import file.').waitFor()
  const file = {
    app: 'premium-planner',
    kind: 'travel',
    trips: [
      { name: 'test beach trip', startDate: plus(-60), endDate: plus(-57), status: 'completed', budget: 1200, finalCost: 1100 },
      { name: 'Test Mountain Trip', startDate: plus(10), endDate: plus(12), status: 'researching', budget: 500, costs: [{ category: 'Cabin', amount: 300 }] },
    ],
    bucket: [{ title: 'Test zip line' }, { title: 'Test skydive', category: 'Test Adventures', priority: 'high' }],
    places: { states: ['Texas', 'Florida'], countries: [{ name: 'Testland', continent: 'Europe' }, { name: 'Testonia', continent: 'Asia' }] },
  }
  await page.getByTestId('travel-import-input').setInputFiles({ name: 'travel.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.getByTestId('travel-import-trips').textContent(), /Update: Test Beach Trip.*Completed · budget \$1,200\.00 · final \$1,100\.00.*Add: Test Mountain Trip.*budget \$500\.00 · estimated \$300\.00/)
  assert.match(await dialog.getByTestId('travel-import-bucket').textContent(), /Add 1 bucket list goal.*Test skydive/)
  assert.match(await dialog.textContent(), /Already on your bucket list, so skipped: Test zip line\./)
  assert.match(await dialog.getByTestId('travel-import-places').textContent(), /States: Florida.*Testonia/)
  await dialog.getByRole('button', { name: 'Import travel' }).click()
  await page.getByText('Travel imported: 2 trips, 1 bucket list goal, 2 places.').waitFor()
  const t = await storedTravel()
  assert.deepEqual(t.trips.map((x) => [x.name, x.budget]), [['Test Beach Trip', 1200], ['Test Mountain Trip', 500]])
  assert.deepEqual(t.places.states, ['Florida', 'Texas'])
  // The Dashboard shows the next trip.
  await goDashboard()
  assert.match(await homeRoom('Life').textContent(), /Test Mountain Trip/)
  assert.equal(await page.getByTestId('life-stat-trip').textContent(), 'In 10 days')
  // Saved after a reload, and the page fits a phone.
  await page.reload()
  await goTravel()
  await tripCard('Test Mountain Trip').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    await page.screenshot({ path: `${OUT}/99h-travel-phone.png`, fullPage: true })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

// ---------- Budget ----------
const goBudget = () => nav('Budget')
const goFinance = () => nav('Net worth & accounts') // Step 164: Other Financials is phone-only now
const financeTab = async (name, testId) => {
  // Step 206: the phone has the same Net worth tabs as the computer.
  if ((page.viewportSize()?.width ?? 1280) <= 760) {
    await phoneGo(page, name === 'Accounts' || name === 'Net worth' ? 'Net worth' : name === 'Savings' ? 'Goals' : name)
  } else if (name === 'Accounts' || name === 'Net worth') await nav('Net worth & accounts') // Step 160: their own page on a computer
  else if (name === 'Savings' || name === 'Goals') await nav('Savings & goals') // Step 161
  else if (name === 'Debt') await nav('Debt') // Step 162
  else if (name === 'Investments') await nav('Investments') // Step 163
  else {
    if (!(await page.getByRole('group', { name: 'Show', exact: true }).count())) await nav('Other Financials') // coming from Net worth & accounts
    await page.getByRole('group', { name: 'Show', exact: true }).getByRole('button', { name, exact: true }).click()
  }
  await page.getByTestId(testId).waitFor()
}
const budgetRow = (name) => page.getByTestId('budget-row').filter({ has: page.getByRole('rowheader', { name, exact: true }) })
const planned = (name) => page.getByLabel(`Planned for ${name}`, { exact: true })
const thisMonthKey = key(new Date()).slice(0, 7)
const monthKey = (offset) => key(new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1)).slice(0, 7)
// Computer (Step 52): the month picker, header links, "Edit plan" for the tables and the "Import & sync" menu.
const monthPicker = () => page.locator('.bd-head').getByLabel('Month', { exact: true })
const headLink = (name) => page.locator('.bd-head').getByRole('button', { name, exact: true })
const editPlan = async () => {
  await headLink('Edit plan').click()
  await page.getByTestId('budget-group-variable').waitFor()
}
const backToMonth = async () => {
  // "Done" leaves Edit plan; "Back to month" leaves the transactions list.
  await page.locator('.bd-head').getByRole('button', { name: /^(Back to month|Done)$/ }).click()
  await page.getByTestId('budget-hero').waitFor()
}
// Bills & fixed costs is one line on the Budget page; clicking it opens the checklist.
const showFixed = async () => {
  const head = page.locator('.mb-fixed-head')
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click()
  await page.getByTestId('budget-fixed').waitFor()
}
const budgetMenu = async (label) => {
  await page.getByRole('button', { name: 'Import & sync' }).click()
  await page.getByRole('dialog').getByRole('button', { name: label }).click()
}
const envelope = (name) => page.locator(`[data-testid="budget-envelope"][aria-label="${name}"]`)
const fixedRow = (name) => page.getByTestId('budget-fixed-row').filter({ has: page.getByRole('button', { name, exact: true }) })
const csvDate = (d) => `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}`
const inMonth = (offset, day) => csvDate(new Date(new Date().getFullYear(), new Date().getMonth() + offset, day))
const monthName = (offset) => new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
// Made-up transactions, laid out like the spreadsheet's Transactions tab.
const CSV = [
  '  TRANSACTIONS',
  '  One ledger for every dollar in or out.',
  '',
  'Date,Description,Category,Account,Income,Amount,Notes,Period,Check',
  `${inMonth(0, 1)},Card payment,Credit Card Payment,Checking,Transfer,-$500.00,,`,
  `${inMonth(0, 1)},Paycheck,Paycheck,Checking,Income,"$1,200.00",,`,
  `${inMonth(0, 1)},Storage unit,Storage,Card,Bill,-$130.00,,`,
  `${inMonth(0, 2)},Supermarket,Groceries,Card,Expense,-$280.00,Weekly shop,`,
  `${inMonth(0, 2)},Returned item,Groceries,Card,Expense,$10.00,,`,
  `${inMonth(0, 2)},Gas station,Gas,Debit,Expense,-$110.00,,`,
  `${inMonth(0, 3)},Vet,Pet Care,Card,Expense,-$60.00,,`,
  `${inMonth(-1, 15)},Supermarket,Groceries,Card,Expense,-$95.50,,`,
  'oops,Broken row,Gas,Card,Expense,-$1.00,,',
].join('\n')
const csvFile = (text) => ({ name: 'Transactions.csv', mimeType: 'text/csv', buffer: Buffer.from(text) })

await step('Budget: opens from the sidebar with the 19 spreadsheet categories', async () => {
  await goBudget()
  await page.getByTestId('budget-headline').waitFor()
  // Computer: the month picker starts on this month; with nothing planned, every category waits as a "+" chip.
  assert.equal(await monthPicker().inputValue(), thisMonthKey)
  assert.equal(await monthPicker().locator('option:checked').textContent(), monthName(0))
  assert.equal(await page.getByTestId('budget-not-planned').getByRole('button').count(), 19)
  await page.getByText('Bring in your spending').waitFor()
  assert.match(await page.getByTestId('budget-imported').textContent(), /No transactions imported yet/)
  // "Edit plan" shows the category tables.
  await editPlan()
  assert.equal(await page.getByTestId('budget-group-variable').getByTestId('budget-row').count(), 13)
  assert.equal(await page.getByTestId('budget-group-fixed').getByTestId('budget-row').count(), 6)
  assert.match(await page.locator('.bd-head-eyebrow').textContent(), /Editing the plan$/)
  assert.equal(await headLink('Done').count(), 1)
})

await step('Budget: typing planned amounts saves them; a bad amount is not saved', async () => {
  await planned('Groceries').fill('300')
  await planned('Groceries').press('Enter')
  await planned('Gas').fill('$100')
  await planned('Gas').press('Tab')
  await planned('Storage').fill('130')
  await planned('Storage').press('Enter')
  await planned('Haircuts').fill('abc')
  await planned('Haircuts').press('Enter')
  assert.equal(await planned('Haircuts').getAttribute('aria-invalid'), 'true')
  const plan = (await stored()).budget.plans[thisMonthKey]
  assert.deepEqual(plan, { groceries: 300, gas: 100, storage: 130 })
  await planned('Haircuts').fill('')
  await planned('Haircuts').press('Enter')
})

await step('Budget: import transactions — wrong files refused, preview first, then totals and statuses', async () => {
  await page.getByTestId('tx-import-input').setInputFiles(csvFile('hello,world\n1,2'))
  await page.getByText(/This file has no Date, Category and Amount columns/).waitFor()
  await page.getByTestId('tx-import-input').setInputFiles(csvFile(CSV))
  const dialog = page.getByRole('dialog')
  const summary = await dialog.getByTestId('tx-import-summary').textContent()
  assert.match(summary, /Transactions found8/)
  assert.match(summary, /Rows skipped.*1/)
  await page.screenshot({ path: `${OUT}/40-budget-import.png` })
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  assert.equal((await stored()).budget.transactions.length, 0)
  await page.getByTestId('tx-import-input').setInputFiles(csvFile(CSV))
  await page.getByRole('dialog').getByRole('button', { name: 'Import transactions' }).click()
  await page.getByText('Imported 8 transactions.').waitFor()
  assert.match(await page.getByTestId('budget-imported').textContent(), /Last imported .* · 8 transactions/)
  // Groceries: 280 − 10 refund = 270 of 300 → 90% → Near limit; last month $95.50
  const groceries = await budgetRow('Groceries').textContent()
  assert.match(groceries, /\$95\.50.*\$270\.00\$30\.00Near limit/)
  assert.equal(await budgetRow('Gas').getAttribute('data-status'), 'over')
  assert.match(await budgetRow('Gas').textContent(), /-\$10\.00/)
  assert.equal(await budgetRow('Storage').getAttribute('data-status'), 'ok') // fixed costs used in full are on track
  assert.match(await page.getByTestId('budget-group-unbudgeted').textContent(), /Pet Care——\$60\.00.*Unbudgeted/)
  // Spent 270 + 110 + 130 + 60 = 570 (the card payment transfer is ignored)
  // Computer, Edit plan: the plan tables with the bills checklist beside them; the tables fit without sideways scrolling.
  await page.getByRole('complementary', { name: 'Bills and fixed costs' }).getByTestId('budget-fixed-row').first().waitFor()
  const table = page.getByTestId('budget-group-variable')
  const mainBox = await page.locator('.budget-main').boundingBox()
  assert.ok((await table.boundingBox()).width > mainBox.width - 2, 'tables use the full width of their column')
  assert.ok(await table.locator('.mb-plan-wrap').evaluate((el) => el.scrollWidth <= el.clientWidth), 'table fits')
  await page.setViewportSize({ width: 1600, height: 900 })
  assert.ok(await table.locator('.mb-plan-wrap').evaluate((el) => el.scrollWidth <= el.clientWidth), 'table fits when wide')
  await page.screenshot({ path: `${OUT}/90-budget-wide.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
  assert.equal(await page.locator('.budget-stats').count(), 0, 'no number tiles on a computer')
  await page.screenshot({ path: `${OUT}/41-budget.png`, fullPage: true })
})

await step('Budget: the month picker; a new month starts as a copy of the month before', async () => {
  await monthPicker().selectOption(monthKey(-1))
  assert.match(await budgetRow('Groceries').textContent(), /\$95\.50/)
  assert.equal(await planned('Groceries').inputValue(), '') // no plan before the first one
  await monthPicker().selectOption(monthKey(1))
  assert.equal(await planned('Groceries').inputValue(), '300')
  await page.getByText(`No transactions for ${monthName(1)} in your last import.`).waitFor()
  await planned('Groceries').fill('350')
  await planned('Groceries').press('Enter')
  await monthPicker().selectOption(thisMonthKey)
  assert.equal(await planned('Groceries').inputValue(), '300') // changing next month left this month alone
})

await step('Budget (Step 224): its links open the one Transactions list, on that month and category, and it goes back to Budget', async () => {
  const names = () => page.getByTestId('tx-item').locator('.txl-name').allTextContents()
  const back = page.getByTestId('tx-from').getByRole('button', { name: 'Back to Budget' })
  await backToMonth()
  assert.equal(await headLink('All transactions').count(), 0, 'no "All transactions" in the header (Step 54.3): the All link by This month\'s spending opens it')
  await page.getByRole('button', { name: 'All transactions', exact: true }).click()
  await back.waitFor()
  assert.equal(await sideOn().textContent(), 'Transactions')
  assert.equal(await page.getByLabel('Show month').inputValue(), thisMonthKey)
  assert.equal((await names()).length, 7) // this month only; last month's row isn't here
  // Money in: 1,200 paycheck. Money out: 130 + 280 + 110 + 60, less the 10 refund; the 500 moved isn't either (Step 194).
  assert.match(await page.getByTestId('tx-headline').textContent(), /\$570 out, \$1,200 in/)
  // Search looks in notes too; filters combine.
  await page.getByLabel('Search transactions').fill('weekly')
  assert.deepEqual(await names(), ['Supermarket'])
  await page.getByLabel('Search transactions').fill('')
  await page.getByLabel('Account', { exact: true }).selectOption('Debit')
  assert.deepEqual(await names(), ['Gas station'])
  await page.getByLabel('Account', { exact: true }).selectOption('')
  await page.getByLabel('Type', { exact: true }).selectOption('income')
  assert.deepEqual(await names(), ['Paycheck'])
  await page.getByRole('button', { name: 'Clear filters' }).click()
  assert.equal((await names()).length, 7)
  await page.screenshot({ path: `${OUT}/41b-budget-transactions.png`, fullPage: true })
  // Another month on Budget opens that month, and Back returns to it.
  await back.click()
  await monthPicker().selectOption(monthKey(-1))
  await page.getByRole('button', { name: 'All transactions', exact: true }).click()
  await back.waitFor()
  assert.deepEqual(await names(), ['Supermarket'])
  await back.click()
  assert.equal(await monthPicker().inputValue(), monthKey(-1))
  await monthPicker().selectOption(thisMonthKey)
  // Clicking an everyday row shows it on the right: the plan, last month and this month's transactions; a link opens them all.
  await envelope('Groceries').getByRole('button', { name: 'Groceries' }).click()
  const panel = page.getByTestId('budget-panel')
  assert.equal(await panel.getByLabel('Planned for Groceries').inputValue(), '300')
  assert.match(await panel.textContent(), /Spent\$270\.00Left\$30\.00Last month\$95\.502 transactions/)
  assert.equal(await panel.getByTestId('budget-panel-tx').count(), 2)
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await page.getByTestId('budget-day').first().waitFor() // the latest spending is back
  await envelope('Groceries').getByRole('button', { name: 'Groceries' }).click()
  await panel.getByRole('button', { name: 'Open in transactions' }).click()
  assert.equal(await page.getByLabel('Category', { exact: true }).inputValue(), 'Groceries')
  assert.deepEqual((await names()).sort(), ['Returned item', 'Supermarket'])
  // Phone: the category shows as a button that clears it.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    const pick = page.getByRole('button', { name: 'Show every category' })
    assert.match(await pick.textContent(), /^Groceries/)
    assert.equal(await page.getByTestId('tx-item').count(), 2)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling on a phone')
    await page.screenshot({ path: `${OUT}/41c-budget-transactions-phone.png` })
    await pick.click()
    assert.equal(await page.getByTestId('tx-item').count(), 7)
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
  await back.click()
  await editPlan()
})

await step('Budget: edit categories — add, duplicate name refused, rename, delete', async () => {
  await page.getByRole('button', { name: 'Edit categories' }).click()
  const edit = page.getByRole('region', { name: 'Edit budget categories' })
  await edit.getByLabel('New category name').fill('gas')
  await edit.getByRole('button', { name: 'Add' }).click()
  await edit.getByText('There is already a category with that name.').waitFor()
  await edit.getByLabel('New category name').fill('Pet Care')
  await edit.getByLabel('New category group').selectOption('fixed')
  await edit.getByRole('button', { name: 'Add' }).click()
  await edit.getByLabel('Name of Pet Care').waitFor()
  await edit.getByLabel('Name of Gifts').fill('Presents')
  await edit.getByLabel('Name of Gifts').press('Enter')
  await edit.getByLabel('Name of Presents').waitFor()
  await page.screenshot({ path: `${OUT}/42-budget-edit.png`, fullPage: true })
  await edit.getByRole('button', { name: 'Delete Tolls & Parking' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete category' }).click()
  await page.getByRole('button', { name: 'Done editing' }).click()
  assert.equal(await page.getByTestId('budget-group-unbudgeted').count(), 0) // Pet Care now has a category
  assert.equal(await budgetRow('Pet Care').getAttribute('data-status'), 'unbudgeted') // spending, nothing planned
  assert.equal(await budgetRow('Tolls & Parking').count(), 0)
  assert.equal(await budgetRow('Presents').count(), 1)
})

await step('Budget: importing again replaces the transactions; a plan file sets planned amounts', async () => {
  const smaller = [CSV.split('\n').slice(0, 4).join('\n'), `${inMonth(0, 5)},Supermarket,Groceries,Card,Expense,-$40.00,,`].join('\n')
  await page.getByTestId('tx-import-input').setInputFiles(csvFile(smaller))
  await page.getByRole('dialog').getByText('This replaces the 8 transactions from your last import.').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Import transactions' }).click()
  await page.getByText('Imported 1 transactions.').waitFor()
  assert.equal((await stored()).budget.transactions.length, 1)
  assert.match(await budgetRow('Groceries').textContent(), /\$40\.00/)
  // Put the full set back for the Dashboard check.
  await page.getByTestId('tx-import-input').setInputFiles(csvFile(CSV))
  await page.getByRole('dialog').getByRole('button', { name: 'Import transactions' }).click()
  await page.getByText('Imported 8 transactions.').waitFor()

  await page.getByTestId('plan-import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"premium-planner","kind":"bills"}') })
  await page.getByText('This is not a Premium Planner budget plan file.').waitFor()
  const planFile = { app: 'premium-planner', kind: 'budget-plan', plans: { [thisMonthKey]: { Groceries: 300, Gas: 100, Storage: 130, 'Pet Care': 50, Haircuts: 45 } } }
  await page.getByTestId('plan-import-input').setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(planFile)) })
  await page.getByRole('dialog').getByRole('button', { name: 'Import plan' }).click()
  await page.getByText('Budget plan imported for 1 months.').waitFor()
  assert.equal(await planned('Haircuts').inputValue(), '45')
  assert.equal(await budgetRow('Pet Care').getAttribute('data-status'), 'over') // $60 spent of $50
})

await step('Budget (computer): envelopes, bills & fixed costs with a linked bill, a calendar, and header links', async () => {
  await backToMonth()
  // Planned 300 + 100 + 130 + 50 + 45 = 625; spent 570 → $55 left.
  // Step 156 (BU1): the headline says what is left; the strip has planned, spent with its pace, bills and per day.
  assert.equal(await page.getByTestId('budget-headline').textContent(), '$55 left to spend')
  assert.equal(await page.getByTestId('stat-remaining').textContent(), '$55')
  assert.match(await page.getByTestId('budget-hero').textContent(), /^Planned\$625.*Spent so far\$570.*91% of plan · (on pace|ahead of pace)Bills still to come/)
  assert.match(await page.locator('.bd-head-eyebrow').textContent(), /^Wealth · Budget · \w+day, \w+ \d+ · \d+ days? left$/)
  // The month arrows step through months; the later arrow stops at the newest month offered.
  await page.getByRole('button', { name: 'Earlier month' }).click()
  assert.notEqual(await monthPicker().inputValue(), thisMonthKey)
  await page.getByRole('button', { name: 'Later month' }).click()
  assert.equal(await monthPicker().inputValue(), thisMonthKey)
  // Import & sync and the last-updated line sit at the bottom of the page.
  assert.match(await page.locator('.bd-foot').textContent(), /transactions.*Import & sync$/)
  // Everyday spending, what needs attention first: Gas $10 over, Groceries $30 left (near), then Haircuts untouched.
  assert.deepEqual(
    await page.getByTestId('budget-envelope').evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label')}:${e.dataset.status}`)),
    ['Gas:over', 'Groceries:near', 'Haircuts:untouched'],
  )
  assert.deepEqual(await page.getByTestId('budget-envelopes').locator('h3').allTextContents(), ['Needs attention', 'On track'])
  assert.equal(await envelope('Groceries').textContent(), 'GroceriesNear limit$270 of $300$30 left')
  assert.match(await page.getByTestId('budget-everyday-total').textContent(), /^Total\$380 of \$445\$65 left$/)
  await showFixed()
  // Fixed costs: Storage used in full and Pet Care over plan both count as paid.
  assert.equal(await fixedRow('Storage').getByRole('img').getAttribute('aria-label'), 'Paid')
  assert.match(await page.getByTestId('budget-fixed-summary').textContent(), /^2 of 2 paid/)
  // "Not planned" is one line; "Plan one" shows the chips, and a chip plans a category on the spot.
  await page.getByRole('button', { name: 'Plan one', exact: true }).click()
  await page.getByRole('button', { name: 'Plan Insurance' }).click()
  await page.getByLabel('Planned for Insurance').fill('90')
  await page.getByLabel('Planned for Insurance').press('Enter')
  await fixedRow('Insurance').waitFor()
  assert.equal((await stored()).budget.plans[thisMonthKey].insurance, 90)
  assert.equal(await fixedRow('Insurance').getByRole('img').getAttribute('aria-label'), 'Not paid yet')
  // A bill linked to Insurance on the Bills page shows on its row.
  await goBills()
  await page.getByRole('button', { name: 'Add bill' }).click()
  const form = page.getByTestId('bill-form')
  await form.getByLabel('Name').fill('Test Insurer')
  await form.getByLabel('Amount', { exact: true }).fill('90')
  await form.getByLabel('Budget category').selectOption({ label: 'Insurance' })
  await form.getByRole('button', { name: 'Add bill' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal((await storedBill('Test Insurer')).budgetCategory, 'insurance')
  await goBudget()
  await showFixed()
  assert.match(await fixedRow('Insurance').textContent(), /Test Insurer · pay by hand/)
  assert.match(await page.getByTestId('budget-fixed-summary').textContent(), /^2 of 3 paid/)
  // The rail lists the month's spending by day, with a note.
  assert.ok((await page.getByTestId('budget-day').count()) >= 3)
  await page.getByTestId('budget-note').waitFor()
  await page.screenshot({ path: `${OUT}/43a-budget-desk.png`, fullPage: true })
  // Step 234: the Calendar has one way in, its own place in the sidebar; Budget and Bills & income no longer lead to it.
  assert.equal(await page.getByRole('main').getByRole('button', { name: /calendar/i }).count(), 0)
  const calSide = page.getByRole('group', { name: 'Calendar shows' })
  await nav('Planner')
  await calSide.getByRole('button', { name: 'Finances' }).click()
  // Step 166 (FC1): the headline counts the month's bills and paydays; the next 7 days list sits on the right.
  assert.match(await page.getByTestId('fincal-headline').textContent(), /^[A-Z][a-z]+: \d+ bills?, \d+ paydays?$/)
  assert.equal(await sideOn().textContent(), 'Calendar')
  assert.equal(await pageTabOn().textContent(), 'Calendar')
  assert.equal(await page.locator('.fc-mini').count(), 0, 'no second, small month calendar')
  await page.getByTestId('fincal-next').waitFor()
  assert.match(await page.locator(`[data-testid="fincal-day"][data-day="${key(new Date())}"]`).textContent(), /Test Insurer|\+\d+ more/) // the 1st of a month can be too full to show it
  const day2 = page.locator(`[data-testid="fincal-day"][data-day="${thisMonthKey}-02"]`)
  if (new Date().getDate() > 1) assert.match(await day2.textContent(), /\$380\.00 spent/) // 280 − 10 refund + 110
  // Step 219: the switch keeps the month, and the side is remembered.
  await page.getByRole('button', { name: 'Previous month' }).click()
  const shownMonth = await page.getByLabel('Month', { exact: true }).inputValue()
  await calSide.getByRole('button', { name: 'Schedule' }).click()
  await page.locator(`.month-cell[data-day="${shownMonth}-15"]:not(.is-outside)`).waitFor()
  await page.getByTestId('gcal-button').getByText('Connect Google Calendar').waitFor() // not signed in to Google yet
  assert.equal(await page.getByTestId('plan-show').getByRole('button', { name: 'Bills' }).count(), 0)
  assert.equal(await page.locator('[data-testid="plan-extra"]:is([data-kind="bill"], [data-kind="payday"])').count(), 0)
  assert.equal(await page.evaluate(() => localStorage.getItem('premium-planner:calendar-side')), 'plans')
  await calSide.getByRole('button', { name: 'Finances' }).click()
  assert.equal(await page.evaluate(() => localStorage.getItem('premium-planner:calendar-side')), 'money')
  assert.equal(await page.getByLabel('Month', { exact: true }).inputValue(), shownMonth)
  await page.getByRole('button', { name: 'This month' }).click()
  // A task added here is a money task, so it shows here.
  await page.getByRole('main').getByRole('button', { name: 'Add task' }).click()
  await moreOptions()
  assert.equal(await page.getByRole('dialog').getByLabel('Category', { exact: true }).inputValue(), 'finance')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.screenshot({ path: `${OUT}/43b-financial-calendar.png` })
  await calSide.getByRole('button', { name: 'Schedule' }).click()
  await goBudget()
  // Header links: Year, then back to the month.
  // Step 168: on a computer, Budget's Year link opens the Report's Year side.
  await headLink('Year').click()
  await page.locator('[data-testid="year-summary"], [data-testid="year-empty"]').first().waitFor()
  assert.equal(await monthPicker().count(), 0, 'no month picker in the Year view')
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Month' }).click()
  await goBudget()
  // Put the plan back for the Dashboard check.
  await editPlan()
  await planned('Insurance').fill('')
  await planned('Insurance').press('Enter')
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByTestId('budget-hero').waitFor()
})

await step('Wealth overview (computer, Step 155 OV1): the band shows net worth, this month and what is left; panels open their pages', async () => {
  await goTo('Wealth overview')
  const month = new Date().toLocaleDateString('en-US', { month: 'long' })
  await page.getByTestId('overview-band').waitFor()
  assert.match(await page.getByTestId('overview-band').textContent(), new RegExp(`Kept in ${month}`))
  // $625 planned, $570 spent: $55 left, with the days left and a daily amount.
  assert.equal(await page.getByTestId('overview-left').textContent(), '$55')
  assert.match(await page.getByTestId('overview-band').textContent(), /\d+ days? · \$\d[\d,]* a day( after \$\d[\d,]* in bills)?/)
  assert.deepEqual(await page.locator('.wo-panel h2').allTextContents(), ['Coming up', 'Cash flow', 'Savings goals', 'What you have and owe'])
  await page.screenshot({ path: `${OUT}/43-wealth-overview.png` })
  await page.getByRole('button', { name: 'Open Report' }).click()
  await page.getByTestId('report-headline').waitFor() // Step 167: "<Month>: you kept $X"
  await goTo('Wealth overview')
  await nav('Budget')
})

await step('Budget: everything is saved after reload; phone layout fits', async () => {
  await page.reload()
  await goBudget()
  await editPlan()
  assert.equal(await planned('Groceries').inputValue(), '300')
  assert.match(await page.getByTestId('budget-imported').textContent(), /8 transactions/)
  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
  await page.screenshot({ path: `${OUT}/44-budget-phone.png`, fullPage: true })
  await page.setViewportSize({ width: 1280, height: 820 })
})

await step('A completed task\'s "Completed on" day can be corrected (e.g. a task ticked off a day late)', async () => {
  await nav('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByRole('dialog').getByPlaceholder('What needs to get done?').fill('Drop off storage key')
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await page.getByRole('button', { name: 'Mark "Drop off storage key" as done' }).click()
  await goTo('Completed')
  await page.getByRole('button', { name: 'Edit "Drop off storage key"' }).click()
  const edit = page.getByRole('dialog')
  assert.equal(await edit.getByLabel('Completed on', { exact: true }).inputValue(), plus(0))
  await page.screenshot({ path: `${OUT}/51-completed-on.png` })
  await edit.getByLabel('Completed on', { exact: true }).fill(plus(1))
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await edit.getByText("Completed on can't be in the future.").waitFor()
  await edit.getByLabel('Completed on', { exact: true }).fill(plus(-1))
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await edit.waitFor({ state: 'detached' })
  const saved = (await stored()).tasks.find((t) => t.title === 'Drop off storage key')
  assert.equal(key(new Date(saved.completedAt)), plus(-1))
  // Open tasks don't show the field.
  await nav('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  assert.equal(await page.getByRole('dialog').getByLabel('Completed on', { exact: true }).count(), 0)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
})

await step('A finished task says how late it was, not "N days overdue"', async () => {
  await addTask({ title: 'Return library book', due: plus(-4) })
  assert.match(await taskByTitle('Return library book').textContent(), /4 days overdue/)
  await page.getByRole('button', { name: 'Mark "Return library book" as done' }).click()
  await goTo('Completed')
  const row = await taskByTitle('Return library book').textContent()
  assert.match(row, /4 days late/)
  assert.doesNotMatch(row, /overdue/)
})

await step('Completed (Step 77): finished late or early is labelled; older days load with "Show earlier days"', async () => {
  // "Return library book" was due 4 days ago and finished today.
  assert.match(await taskByTitle('Return library book').getByTestId('finish-note').textContent(), /^4 days late$/)
  const before = await page.getByTestId('journal-day').count()
  assert.ok(before <= 7, `at most 7 days at first, got ${before}`)
  const more = page.getByRole('button', { name: 'Show earlier days' })
  if (await more.count()) {
    await more.click()
    assert.ok((await page.getByTestId('journal-day').count()) > before)
  }
})

// ---------- Sync across devices (with a pretend Google sign-in and Google Drive) ----------
const fakeDrive = { file: null, writes: 0, slowRead: 0, slowWrite: 0 }
// Step 87: the itinerary folder and Google Docs the app saves (separate from the sync file).
const fakeItin = { folder: null, docs: {}, creates: 0, updates: 0, scopes: [] }
// Step 106: the backups folder and backup files (made-up data only).
const fakeBackups = { folder: null, files: [], made: 0 }
// A pretend spreadsheet (made-up numbers), laid out like the Transactions tab.
// Step 85: a made-up Paycheck Log (added under the Income Tracker tab), dated in the current month so statuses are predictable.
const payToday = new Date()
const payM = payToday.getMonth() + 1
const payY = payToday.getFullYear()
const payLast = new Date(payY, payM, 0).getDate()
const payLabel = `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][payM - 1]} ${payY}`
const payLogRows = () => [
  [],
  ['  PAYCHECK LOG  ·  PROJECTED VS ACTUAL, WITH YOUR ALLOCATION NOTES'],
  ['Month', 'Pay #', 'Pay Date', 'Projected', 'Actual', 'Variance', 'Allocation Notes'],
  [payLabel, 'Paycheck 1', `${payM}/1/${payY}`, '$500.00', '$520.00', '$20.00', '- $400: Test Card Bill\n- $120 - Test Fund'],
  [payLabel, 'Paycheck 2', `${payM}/${payLast}/${payY}`, '$500.00', '', '', '- $250: Test Car Loan\n- $250: Test Fund'],
  [payLabel, 'Paycheck 3', `${payM}/${payLast}/${payY}`, '$600.00', '', '', '- $350: Test Card Bill\n- $250: Test Fund (extra)'],
]
const fakeSheet = {
  id: '1FakeSheetIdForTestsOnly_abcdefghijklmnop',
  title: 'Test finances',
  missingTab: false,
  missingTabs: new Set(), // tab names to pretend don't exist
  reads: 0,
  // Made-up debt and savings tabs, laid out like the real spreadsheet.
  debtRows: [
    ['  DEBT PAYOFF PLANNER'],
    [],
    ['Payoff strategy', 'Snowball', '', 'TOTAL DEBT', '', 'MONTHLY PAYMENT', '', 'DEBT-FREE DATE', '', 'PROJECTED INTEREST', '', 'MONTHS TO DEBT-FREE'],
    ['Extra monthly payment', '$40.00', '', '$6,000', '', '$300', '', 'Mar 2029', '', '$500', '', '27'],
    ['Projection starts', 'Jan 2027'],
    [],
    ['Debt', 'Lender', 'Type', 'Current Balance', 'APR', 'Minimum Payment', 'Extra (now)', 'Total Monthly Payment', 'Priority', 'Months to Payoff', 'Est. Payoff Date', 'Projected Interest', 'Notes'],
    ['Car loan', 'Test Auto', 'Auto Loan', '$4,000.50', '9.50%', '$200.00', '–', '$200.00', '#2', '27', 'Mar 2029', '$400.25', ''],
    ['School loan', 'Test Bank', 'Student Loan', '$1,999.50', '4.00%', '$60.00', '$40.00', '$100.00', '#1', '21', 'Sep 2028', '$99.75', 'Pay this first'],
    ['Total', '', '', '$6,000.00'],
    [],
    ['Loan Paid Off', 'Payment Moves To', 'When', 'Amount That Moves', 'New Monthly Payment on That Loan'],
    ['School loan', 'Car loan', 'Sep 2028', '$100.00', '$300.00'],
    ['Car loan', 'Debt-free!', 'Mar 2029', '$300.00'],
  ],
  savingsRows: [
    ['  SAVINGS TRACKER'],
    [],
    ['Account', 'Current Balance', 'YTD Contributions', 'YTD Interest', 'Avg / Month', 'Linked Goal', 'Goal Target', '% of Goal'],
    ['Rainy Day', '$1,500.00', '$1,200.00', '$20.10', '$100.00', 'Cushion', '$3,000', '50%'],
    ['Vacation', '$250.25', '-$50.00', '$1.15', '-$4.17'],
    ['Total', '$1,750.25'],
    [],
    // Step 85.2: planned and actual contributions by month (the same every month so far, so any test date works).
    ['  ACTUAL CONTRIBUTIONS BY MONTH (YOUR "ACTUAL DISTRIBUTION")'],
    ['Destination', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Total'],
    ['Test Fund', ...Array.from({ length: 12 }, (_, i) => (i <= new Date().getMonth() ? '$120' : '')), '$1,440'],
    ['Total', ...Array(12).fill('$120')],
    [],
    ['  PLANNED CONTRIBUTIONS BY MONTH (YOUR "PROJECTED DISTRIBUTION")'],
    ['Destination', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Total'],
    ['Test Fund', ...Array(12).fill('$300'), '$3,600'],
    ['Test IRA', ...Array(12).fill('$10'), '$120'],
    ['Total', ...Array(12).fill('$310')],
  ],
  goalsRows: [
    ['  FINANCIAL GOALS'],
    [],
    ['Goal', 'Linked Account', 'Target Amount', 'Manual Current', 'Current Savings', 'Remaining', 'Planned Monthly', 'Monthly Used', 'Target Date', 'Complete', 'Progress', 'Est. Completion', 'Needed / Month', 'Status', 'Notes'],
    ['Cushion', 'Rainy Day', '$3,000', '', '$1,500', '$1,500', '', '$100', '06/01/2027', '50%', '', 'Jun 2027', '$250', 'Behind', ''],
    ['Big trip', 'Big trip', '$1,000', '', '–', '$1,000', '', '–', '', '0%', '', 'No contributions', '', 'Not Funded', ''],
  ],
  netWorthRows: [
    ['  NET WORTH TRACKER'],
    [],
    ['Item', 'Amount', '% of Total'],
    ['ASSETS'],
    ['Cash & savings', '$1,000.00', '25%'],
    ['Retirement accounts', '$3,000.00', '75%'],
    ['Property & vehicles', '–', '–'],
    ['Total assets', '$4,000.00'],
    ['LIABILITIES'],
    ['Credit cards', '$500.00', '10%'],
    ['Auto loans', '$4,500.00', '90%'],
    ['Total liabilities', '$5,000.00'],
    ['NET WORTH', '-$1,000.00'],
    ['Debt-to-asset ratio', '125.0%'],
    [],
    ['Month-End', 'Recorded Assets', 'Recorded Liabilities', 'Assets', 'Liabilities', 'Net Worth', 'Change'],
    ['Sep 2026', '', '', '$3,200', '$5,700', '-$2,500', ''],
    ['Oct 2026', '', '', '$3,500', '$5,500', '-$2,000', '$500'],
    ['Nov 2026', '', '', '$3,800', '$5,300', '-$1,500', '$500'],
    ['Dec 2026', '', '', '$4,000', '$5,000', '-$1,000', '$500'],
  ],
  investmentRows: [
    ['  INVESTMENT TRACKER'],
    [],
    ['  ACCOUNTS'],
    ['Account', 'Institution', 'Type', 'Balance (you enter)', 'Contributions YTD', 'Last Updated', 'Notes'],
    ['Test Brokerage', 'Test Broker', 'Taxable Brokerage', '$100.50', '–', '11/01/2026'],
    ['Test IRA', 'Test Broker', 'Roth IRA', '$1,200.25', '$300.00', '11/02/2026', 'Max out yearly'],
    [],
    ['Total', '', '', '$1,300.75', '–'],
    [],
    ['  HOLDINGS'],
    ['Account', 'Ticker', 'Name', 'Shares', 'Notes'],
    ['Test Brokerage', 'AAA', 'Made-up Bond Fund', '0.1500'],
    ['Test IRA', 'BBB', 'Made-up World Fund', '12.5000'],
    ['Test IRA', 'CCC', 'Made-up Stock Fund', '3.2500'],
  ],
  // Made-up Account Balances, Financial Overview, Income/Expense Tracker, Annual Financial Summary and Main Dashboard tabs (Step 26).
  accountRows: [
    ['  ACCOUNT BALANCES'],
    [],
    ['AVAILABLE CASH', '', 'TOTAL ASSETS', '', 'TOTAL LIABILITIES', '', 'OVERALL UTILIZATION'],
    ['$1,500', '', '$3,000', '', '$2,100', '', '2.0%'],
    [],
    ['Account Name', 'Institution', 'Account Type', 'Class', 'Current Balance', 'Credit Limit', 'Utilization', 'Last Updated', 'Days Since'],
    ['Test Checking', 'Test Bank', 'Checking', 'Asset', '$500.00', '', '', '12/04/2026', '0'],
    ['Test Savings', 'Test Bank', 'Savings', 'Asset', '$1,000.00', '', '', '12/01/2026', '3'],
    ['Test Plain Card', 'Test Card Co', 'Credit Card', 'Liability', '$40.00', '$1,000', '4.0%', '11/29/2026', '5'],
    ['Test Rewards Card', 'Test Card Co', 'Credit Card', 'Liability', '$100.00', '$5,000', '2.0%', '12/02/2026', '2'],
    ['Test Roth', 'Test Broker', 'Retirement', 'Asset', '$1,500.00', '', '', '10/01/2026', '64'],
    ['Test Car Loan', 'Test Lender', 'Auto Loan', 'Liability', '$2,000.00', '', '', '11/20/2026', '14'],
  ],
  overviewRows: [
    ['  FINANCIAL OVERVIEW'],
    [],
    ['NET WORTH', '', 'EMERGENCY COVER', '', 'DEBT PMTS ÷ INCOME'],
    ['-$1,000', '', '3.0 mo', '', '20%'],
    ['Card of the month (December): Rewards Card'],
    ['Card', 'Issuer', 'Ledger Account', 'Credit Limit', 'Balance', 'Utilization', 'YTD Spend', 'Reward Type', 'Rewards Balance', 'Est. $ Value', 'Last Updated', 'Rotation Month'],
    ['Rewards Card', 'Test Card Co', 'Test Rewards Card', '$5,000', '$100.00', '2.0%', '$900', 'Cash Back ($)', '7.50', '$7.50', '11/20/2026', 'December'],
    ['Plain Card', 'Test Card Co', 'Test Plain Card', '$1,000', '$40.00', '4.0%', '$10', 'Points', '120', '$1.20', '11/20/2026', 'June'],
    ['Total'],
  ],
  incomeRows: [
    ['  INCOME TRACKER'],
    [],
    ['Month', 'Projected', 'Paychecks', 'Interest', 'Other Income', 'Total Income', 'vs Projected', '# Paychecks', 'YTD Income', 'Avg Paycheck'],
    ['January', '$1,000.00', '$1,000.00', '–', '–', '$1,000.00', '$0.00', '2', '$1,000.00', '$500.00'],
    ['February', '$1,000.00', '$1,100.00', '$5.00', '–', '$1,105.00', '$105.00', '2', '$2,105.00', '$550.00'],
    ['March', '$1,000.00', '$900.00', '–', '–', '$900.00', '-$100.00', '2', '$3,005.00', '$450.00'],
    ['Total', '$3,000.00', '$3,000.00', '$5.00', '–', '$3,005.00', '', '6', '', '$500.00'],
    [],
    ['Source', 'This Year', '% of Income', 'Prior Year', 'Change'],
    ['Paycheck', '$3,000.00', '99.8%', '–', '$3,000.00'],
    ['Interest', '$5.00', '0.2%', '–', '$5.00'],
  ],
  expenseRows: [
    ['  EXPENSE TRACKER'],
    [],
    ['Metric', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'YTD Total', 'Monthly Avg'],
    ['Total income', '$1,000', '$1,105', '$900', '–', '–', '–', '–', '–', '–', '–', '–', '–', '$3,005', '$1,002'],
    ['Total spending', '$800', '$900', '$1,200', '–', '–', '–', '–', '–', '–', '–', '–', '–', '$2,900', '$967'],
    ['Net cash flow', '$200', '$205', '-$300', '–', '–', '–', '–', '–', '–', '–', '–', '–', '$105', '$35'],
    [],
    ['Category', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'YTD Total', 'Monthly Avg', '% of Total'],
    ['Snacks', '$300', '$400', '$700', '–', '–', '–', '–', '–', '–', '–', '–', '–', '$1,400', '$467', '48.3%'],
    ['Rent', '$500', '$500', '$500', '–', '–', '–', '–', '–', '–', '–', '–', '–', '$1,500', '$500', '51.7%'],
  ],
  annualRows: [
    ['  ANNUAL FINANCIAL SUMMARY'],
    [],
    ['Metric', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Year Total', 'Monthly Avg'],
    ['Total income', '$1,000', '$1,105', '$900', '–', '–', '–', '–', '–', '–', '–', '–', '–', '$3,005', '$1,002'],
    ['Total spending', '$800', '$900', '$1,200', '–', '–', '–', '–', '–', '–', '–', '–', '–', '$2,900', '$967'],
    [],
    ['  YEAR-OVER-YEAR COMPARISON', '', '', '', '', '', '', '  WEALTH SNAPSHOT'],
    ['Metric', 'This Year (2027)', 'Prior Year (2026)', 'Change', '% Change', 'Note'],
    ['Total income', '$3,005', '$2,000', '$1,005', '50.3%', '', '', 'Net worth (live)', '', '', '-$1,000'],
    ['Total spending', '$2,900', '$2,500', '$400', '16.0%', '', '', 'Investments & retirement', '', '', '$1,500'],
    ['Savings rate', '3.5%', '–', '–', '', 'No prior-year data'],
    [],
    ['Category', 'This Year', 'Prior Year', 'Change', '% of Spending', 'Monthly Avg'],
    ['Snacks', '$1,400', '$1,000', '$400', '48.3%', '$467'],
    ['Rent', '$1,500', '$1,500', '–', '51.7%', '$500'],
  ],
  mainRows: [
    ['', 'PERSONAL WEALTH COMMAND CENTER'],
    ['', 'REPORTING MONTH', '', 'Current Month', '', '→ March 2027'],
    [],
    ['', 'FINANCIAL INSIGHTS  ·  GENERATED FROM YOUR DATA'],
    ['', '• Cash flow: March net -$300.'],
    ['', '• Budget: Snacks is over budget.'],
  ],
  reportRows: [
    ['', 'MONTHLY FINANCIAL REPORT — MARCH 2027'],
    ['', 'Prepared March 3, 2027  ·  change the month on Main Dashboard (D4)'],
    [],
    ['', '1 · INCOME SUMMARY'],
    ['', '', 'This Month', 'Prior Month', 'Change'],
    ['', 'Paychecks', '$1,000.00', '$900.00', '$100.00'],
    ['', 'Total income', '$1,000.00', '$900.00', '$100.00'],
    [],
    ['', '2 · EXPENSE SUMMARY'],
    ['', '', 'This Month', 'Prior Month'],
    ['', 'Total spending', '$300.00', '$450.00'],
    [],
    ['', '3 · BUDGET COMPARISON (TOP CATEGORIES)'],
    ['', 'Category', 'Actual', 'Budget', 'Status'],
    ['', 'Snacks', '$50', '$40', 'Over Budget'],
    ['', 'All categories', '$300', '$400', 'On Track'],
    [],
    ['', '4 · SAVINGS REPORT'],
    ['', '', 'This Month'],
    ['', 'Net cash flow (income − spending)', '$700.00'],
    ['', 'Savings rate', '70.0%'],
    [],
    ['', '5 · INSIGHTS'],
    ['', '• Cash flow: up $250 vs last month.'],
    ['', '• Budget: Snacks is over budget.'],
  ],
  rows: [
    ['  TRANSACTIONS'],
    [],
    ['Date', 'Description', 'Category', 'Account', 'Income', 'Amount', 'Notes'],
    [inMonth(0, 1), 'Paycheck', 'Paycheck', 'Checking', 'Income', '$2,000.00'],
    [inMonth(0, 2), 'Supermarket', 'Groceries', 'Card', 'Expense', '-$150.00'],
    [inMonth(0, 2), 'Storage unit', 'Storage', 'Card', 'Bill', '-$130.00'],
    [inMonth(0, 3), 'Card payment', 'Credit Card Payment', 'Checking', 'Transfer', '-$400.00'],
  ],
}
// A pretend Google Calendar (Step 54): made-up calendars and events this month.
const fakeCal = {
  apiOff: false,
  reads: 0,
  asked: [], // each events read: calendar + first day
  whole: [], // what copying reads: repeats with their rules (Step 232)
  calendars: [
    { id: 'me@test', summary: 'a.very.long.made.up.address.for.testing@example.com', primary: true, backgroundColor: '#4986e7' },
    { id: 'work', summary: 'Test Work', backgroundColor: '#9a9cff' },
    { id: 'cards', summary: 'Test Card Bills', backgroundColor: '#d06b64' },
  ],
  events: [
    { cal: 'cards', id: 'c1', summary: 'Test Plain Visa', start: { date: `${thisMonthKey}-09` }, end: { date: `${thisMonthKey}-10` } },
    { cal: 'me@test', id: 'e2', summary: 'Test Card Statement Posts', start: { date: `${thisMonthKey}-09` }, end: { date: `${thisMonthKey}-10` } },
    { cal: 'me@test', id: 'e1', summary: 'Test dentist', start: { date: `${thisMonthKey}-09` }, end: { date: `${thisMonthKey}-10` } },
    ...['08', '09', '10', '11', '12', '13', '14', '15'].map((h, i) => ({ cal: 'work', id: `w${i}`, summary: `Test meeting ${i + 1}`, start: { dateTime: new Date(`${thisMonthKey}-16T${h}:00:00`).toISOString() }, end: { dateTime: new Date(`${thisMonthKey}-16T${h}:30:00`).toISOString() } })),
  ],
}
let driveClock = 0
const driveStamp = () => new Date(Date.UTC(2026, 11, 3, 12, 0, ++driveClock)).toISOString()
const FAKE_GSI = `window.google = { accounts: { oauth2: {
  initTokenClient: (c) => ({ requestAccessToken: () => { window.__askedScopes = c.scope; setTimeout(() => c.callback({ access_token: 'fake-token', expires_in: 3600, scope: c.scope }), 10) } }),
  revoke: (t, cb) => cb && cb(),
} } }`
// Step 265: what passes between the planner and Claude's connector. [{ id, name, createdTime, content }]
const fakeClaude = { files: [], made: 0, asked: 0 }
async function useFakeGoogle(ctx) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS' }
  const json = (route, body) => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  await ctx.route('https://accounts.google.com/gsi/client', (route) => route.fulfill({ contentType: 'text/javascript', body: FAKE_GSI }))
  await ctx.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request()
    const path = new globalThis.URL(req.url()).pathname
    const f = fakeDrive.file
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (path.startsWith('/calendar/v3/')) {
      if (fakeCal.apiOff) return route.fulfill({ status: 403, headers: cors, body: '{"error":{"code":403,"errors":[{"reason":"accessNotConfigured"}]}}' })
      fakeCal.reads++
      if (path === '/calendar/v3/users/me/calendarList') return json(route, { items: fakeCal.calendars })
      const id = decodeURIComponent(path.match(/^\/calendar\/v3\/calendars\/([^/]+)\/events$/)?.[1] ?? '')
      if (new globalThis.URL(req.url()).searchParams.get('singleEvents') === 'false') return json(route, { items: fakeCal.whole.filter((e) => e.cal === id).map(({ cal, ...e }) => e) })
      fakeCal.asked.push(`${id} ${new globalThis.URL(req.url()).searchParams.get('timeMin')}`)
      return json(route, { items: fakeCal.events.filter((e) => e.cal === id).map(({ cal, ...e }) => e) })
    }
    // Step 265: the window and the notes, in the same hidden folder as the sync file.
    if (path === '/drive/v3/files' && req.url().includes('fields=files(id,name,createdTime)&orderBy=createdTime&')) {
      fakeClaude.asked++
      return json(route, { files: fakeClaude.files.map(({ id, name, createdTime }) => ({ id, name, createdTime })) })
    }
    if (req.method() === 'POST' && path === '/upload/drive/v3/files' && (req.postData() ?? '').includes('"name":"claude-')) {
      const parts = req.postData().split(/--premium-planner-[\w-]+/).map((x) => x.split('\r\n\r\n').slice(1).join('\r\n\r\n').trim())
      const id = `claude-file-${++fakeClaude.made}`
      fakeClaude.files.push({ id, name: JSON.parse(parts[1]).name, createdTime: driveStamp(), content: parts[2] })
      return json(route, { id })
    }
    if (path.includes('/claude-file-')) {
      const file = fakeClaude.files.find((x) => path.endsWith(`/${x.id}`))
      if (!file) return route.fulfill({ status: 404, headers: cors, body: '{}' })
      if (req.method() === 'DELETE') {
        fakeClaude.files = fakeClaude.files.filter((x) => x !== file)
        return route.fulfill({ status: 204, headers: cors })
      }
      if (req.method() === 'PATCH') file.content = req.postData()
      return route.fulfill({ status: 200, headers: cors, body: req.method() === 'PATCH' ? '{}' : file.content })
    }
    // Step 87: itinerary docs. Kept apart from the sync file's handlers below.
    const qs = new globalThis.URL(req.url()).searchParams
    const auth = req.headers().authorization ?? ''
    const docId = path.match(/^\/(?:upload\/)?drive\/v3\/files\/([^/]+)$/)?.[1]
    // Step 106: backup files.
    const q = qs.get('q') ?? ''
    const body = req.postData() ?? ''
    if (req.method() === 'GET' && path === '/drive/v3/files' && q.includes('Premium Planner Backups')) return json(route, { files: fakeBackups.folder ? [{ id: fakeBackups.folder }] : [] })
    if (req.method() === 'POST' && path === '/drive/v3/files' && body.includes('Premium Planner Backups')) {
      fakeBackups.folder = 'backup-folder-1'
      return json(route, { id: fakeBackups.folder })
    }
    if (fakeBackups.folder && req.method() === 'GET' && path === '/drive/v3/files' && q.includes(`'${fakeBackups.folder}' in parents`))
      return json(route, { files: fakeBackups.files.map(({ id, name, createdTime, content }) => ({ id, name, createdTime, size: String(content.length) })) })
    if (fakeBackups.folder && req.method() === 'POST' && path === '/upload/drive/v3/files' && body.includes(`"parents":["${fakeBackups.folder}"]`)) {
      const parts = body.split('--premium-planner-backup')
      const content = parts[2].split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '')
      const id = `backup-${++fakeBackups.made}`
      fakeBackups.files.push({ id, name: JSON.parse(parts[1].split('\r\n\r\n')[1]).name, createdTime: driveStamp(), content })
      return json(route, { id })
    }
    if (docId && docId === fakeBackups.folder && req.method() === 'GET') return json(route, { id: docId, trashed: false })
    const backupFile = docId && fakeBackups.files.find((x) => x.id === docId)
    if (backupFile && req.method() === 'DELETE') {
      fakeBackups.files = fakeBackups.files.filter((x) => x !== backupFile)
      return route.fulfill({ status: 204, headers: cors })
    }
    if (backupFile && req.method() === 'GET') return route.fulfill({ status: 200, headers: cors, body: backupFile.content })
    if (req.method() === 'GET' && path === '/drive/v3/files' && (qs.get('q') ?? '').includes('Premium Planner Itineraries'))
      return json(route, { files: fakeItin.folder ? [{ id: fakeItin.folder }] : [] })
    if (req.method() === 'POST' && path === '/drive/v3/files' && (req.postData() ?? '').includes('application/vnd.google-apps.folder')) {
      fakeItin.folder = 'itin-folder-1'
      return json(route, { id: fakeItin.folder })
    }
    // Step 179: the sync file is made and filled in one request.
    if (req.method() === 'POST' && path === '/upload/drive/v3/files' && body.includes('"name":"premium-planner-data.json"')) {
      const content = body.split('\r\n\r\n').slice(2).join('\r\n\r\n').replace(/\r\n--premium-planner-[\w-]+--\r\n$/, '')
      fakeDrive.file = { id: 'file-1', modifiedTime: driveStamp(), content }
      fakeDrive.writes++
      return json(route, { id: 'file-1', modifiedTime: fakeDrive.file.modifiedTime })
    }
    if (req.method() === 'POST' && path === '/upload/drive/v3/files' && qs.get('uploadType') === 'multipart') {
      const id = `itin-doc-${++fakeItin.creates}`
      fakeItin.docs[id] = { body: req.postData(), auth }
      return json(route, { id, webViewLink: `https://docs.google.com/document/d/${id}/edit`, trashed: false })
    }
    if (docId && (fakeItin.docs[docId] || docId === fakeItin.folder)) {
      if (req.method() === 'GET') return json(route, { id: docId, trashed: false })
      if (req.method() === 'PATCH' && qs.get('uploadType') === 'multipart') {
        fakeItin.docs[docId] = { body: req.postData(), auth }
        fakeItin.updates++
        return json(route, { id: docId, webViewLink: `https://docs.google.com/document/d/${docId}/edit`, trashed: false })
      }
    }
    if (req.method() === 'GET' && path === '/drive/v3/files') return json(route, { files: f ? [{ id: f.id, modifiedTime: f.modifiedTime }] : [] })
    if (req.method() === 'GET') {
      const { content } = f
      if (fakeDrive.slowRead) await new Promise((r) => setTimeout(r, fakeDrive.slowRead))
      return route.fulfill({ status: 200, headers: cors, body: content })
    }
    if (req.method() === 'PATCH') {
      if (fakeDrive.slowWrite) await new Promise((r) => setTimeout(r, fakeDrive.slowWrite))
      fakeDrive.file = { ...fakeDrive.file, content: req.postData(), modifiedTime: driveStamp() }
      fakeDrive.writes++
      return json(route, { id: fakeDrive.file.id, modifiedTime: fakeDrive.file.modifiedTime })
    }
    return route.fulfill({ status: 404, headers: cors })
  })
  await ctx.route('https://sheets.googleapis.com/**', (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const path = decodeURIComponent(new globalThis.URL(req.url()).pathname)
    const [, id, rest] = path.match(/^\/v4\/spreadsheets\/([^/]+)(.*)$/) ?? []
    if (id !== fakeSheet.id) return route.fulfill({ status: 404, headers: cors, body: '{"error":{"code":404}}' })
    if (!rest) return json(route, { properties: { title: fakeSheet.title } })
    const tab = rest.match(/\/values\/'([^']+)'/)?.[1]
    if (fakeSheet.missingTab || fakeSheet.missingTabs.has(tab)) return route.fulfill({ status: 400, headers: cors, body: '{"error":{"code":400,"message":"Unable to parse range"}}' })
    fakeSheet.reads++
    const values = {
      'Debt Payoff Planner': fakeSheet.debtRows,
      'Savings Tracker': fakeSheet.savingsRows,
      'Financial Goals': fakeSheet.goalsRows,
      'Net Worth Tracker': fakeSheet.netWorthRows,
      'Investment Tracker': fakeSheet.investmentRows,
      'Monthly Reports': fakeSheet.reportRows,
      'Account Balances': fakeSheet.accountRows,
      'Financial Overview': fakeSheet.overviewRows,
      'Income Tracker': [...fakeSheet.incomeRows, ...payLogRows()],
      'Expense Tracker': fakeSheet.expenseRows,
      'Annual Financial Summary': fakeSheet.annualRows,
      'Main Dashboard': fakeSheet.mainRows,
    }[tab] ?? fakeSheet.rows
    return json(route, { range: `'${tab}'!A1:Z`, values })
  })
}
const driveTitles = () => (fakeDrive.file?.content ? JSON.parse(fakeDrive.file.content).tasks.map((t) => t.title) : [])
async function waitForDrive(check, what) {
  for (let i = 0; i < 60; i++) {
    if (check()) return
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error(`Google Drive never got: ${what}`)
}
const syncStatusOf = (p) => p.getByTestId('sync-status')
const comeBack = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
let phoneContext
let phone

await step('Sync: off at first; turning it on uploads everything to Google Drive', async () => {
  await useFakeGoogle(context)
  await openSettings('Devices & sync')
  const card = page.getByTestId('sync-card')
  await card.getByRole('switch', { name: 'Turn on sync (sign in with Google)' }).waitFor()
  assert.equal(await syncStatusOf(page).count(), 0)
  await page.screenshot({ path: `${OUT}/45-sync-off.png` })
  await card.getByRole('switch', { name: 'Turn on sync (sign in with Google)' }).click()
  await syncStatusOf(page).getByText('Synced just now').waitFor()
  const local = await stored()
  assert.equal(driveTitles().length, local.tasks.length)
  assert.ok(JSON.parse(fakeDrive.file.content).budget.transactions.length > 0, 'budget is synced too')
  await card.getByText(/^On: changes go/).waitFor()
  await page.screenshot({ path: `${OUT}/46-sync-on.png` })
})

await step('Sync: a change uploads by itself a few seconds later', async () => {
  await nav('Today')
  await addTask({ title: 'Synced task' })
  await waitForDrive(() => driveTitles().includes('Synced task'), 'Synced task')
})

await step('Sync: a second device asks which copy to use, then gets everything from Drive', async () => {
  phoneContext = await browser.newContext({ viewport: { width: 1280, height: 820 }, acceptDownloads: true, reducedMotion: 'reduce', deviceScaleFactor: 2, serviceWorkers: 'block' })
  await useFakeGoogle(phoneContext)
  phone = await phoneContext.newPage()
  phone.setDefaultTimeout(8000)
  phone.on('pageerror', (e) => errors.push(`second device: ${e.message}`))
  await phone.goto(URL)
  await openSettings('Devices & sync', phone)
  await phone.getByRole('switch', { name: 'Turn on sync (sign in with Google)' }).click()
  const dialog = phone.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Use your Google Drive copy?' }).waitFor()
  const copies = await dialog.getByTestId('sync-copies').textContent()
  assert.match(copies, new RegExp(`Google Drive \\(saved .*\\)${driveTitles().length} tasks`))
  assert.match(copies, /This device0 tasks \(0 open\)/)
  await phone.screenshot({ path: `${OUT}/47-sync-first-choice.png` })
  await dialog.getByRole('button', { name: 'Use the Google Drive copy' }).click()
  await syncStatusOf(phone).getByText('Synced just now').waitFor()
  await nav('Today', phone)
  await phone.getByTestId('task').filter({ hasText: 'Synced task' }).waitFor()
})

await step('Sync: a change on one device shows on the other when you come back to it', async () => {
  const writes = fakeDrive.writes
  await phone.getByRole('button', { name: 'Add task' }).first().click()
  await phone.getByPlaceholder('What needs to get done?').fill('Task from phone')
  await phone.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await waitForDrive(() => fakeDrive.writes > writes && driveTitles().includes('Task from phone'), 'Task from phone')
  await comeBack(page)
  await taskByTitle('Task from phone').waitFor()
  await syncStatusOf(page).getByText('Synced just now').waitFor()
})

await step('Sync (Step 125): offline edits on both devices are combined item by item', async () => {
  await context.setOffline(true)
  await syncStatusOf(page).getByText('Offline: will sync later').waitFor()
  await addTask({ title: 'Merged from computer' })
  await phone.getByRole('button', { name: 'Add task' }).first().click()
  await phone.getByPlaceholder('What needs to get done?').fill('Merged from phone')
  await phone.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await waitForDrive(() => driveTitles().includes('Merged from phone'), 'Merged from phone')
  await context.setOffline(false)
  await waitForDrive(() => driveTitles().includes('Merged from computer') && driveTitles().includes('Merged from phone'), 'both new tasks')
  await taskByTitle('Merged from phone').waitFor()
  await taskByTitle('Merged from computer').waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0, 'no "which copy?" question')
  await openSettings('Devices & sync')
  await page.getByTestId('sync-merged').getByText('Combined changes from your other device').waitFor()
  await page.screenshot({ path: `${OUT}/48-sync-merged.png` })
  await comeBack(phone)
  await phone.getByTestId('task').filter({ hasText: 'Merged from computer' }).waitFor()
  await nav('Today')
})

await step('Sync (Step 187): a repeating task ticked on both devices gets one next copy', async () => {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').fill('Water the plants')
  await moreOptions()
  await page.getByLabel('Repeat', { exact: true }).selectOption({ label: 'Monthly' })
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await waitForDrive(() => driveTitles().includes('Water the plants'), 'Water the plants')
  await comeBack(phone)
  const done = { name: 'Mark "Water the plants" as done' }
  await phone.getByRole('button', done).waitFor()
  await context.setOffline(true)
  await syncStatusOf(page).getByText('Offline: will sync later').waitFor()
  await page.getByRole('button', done).click()
  await phone.getByRole('button', done).click()
  const plants = () => JSON.parse(fakeDrive.file.content).tasks.filter((t) => t.title === 'Water the plants')
  await waitForDrive(() => plants().length === 2, 'the next copy from the phone')
  const writes = fakeDrive.writes
  await context.setOffline(false)
  await waitForDrive(() => fakeDrive.writes > writes, 'the combined copy')
  await syncStatusOf(page).getByText('Synced just now').waitFor()
  await comeBack(phone)
  for (const list of [plants(), (await stored()).tasks.filter((t) => t.title === 'Water the plants')])
    assert.deepEqual(list.map((t) => t.completed).sort(), [false, true])
})

await step('Sync (Step 179): something typed while a change is downloading is kept', async () => {
  await phone.getByRole('button', { name: 'Add task' }).first().click()
  await phone.getByPlaceholder('What needs to get done?').fill('Slow from phone')
  await phone.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await waitForDrive(() => driveTitles().includes('Slow from phone'), 'Slow from phone')
  fakeDrive.slowRead = 2500
  try {
    await comeBack(page)
    await addTask({ title: 'Typed during download' })
    await taskByTitle('Slow from phone').waitFor()
  } finally {
    fakeDrive.slowRead = 0
  }
  await taskByTitle('Typed during download').waitFor()
  await waitForDrive(() => driveTitles().includes('Typed during download') && driveTitles().includes('Slow from phone'), 'both tasks')
  await comeBack(phone)
  await phone.getByTestId('task').filter({ hasText: 'Typed during download' }).waitFor()
})

await step('Sync (Step 179): two devices uploading at the same moment both keep their changes', async () => {
  fakeDrive.slowWrite = 3000
  const writes = fakeDrive.writes
  try {
    await phone.getByRole('button', { name: 'Add task' }).first().click()
    await phone.getByPlaceholder('What needs to get done?').fill('Same moment phone')
    await phone.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
    await addTask({ title: 'Same moment computer' })
    await waitForDrive(() => fakeDrive.writes >= writes + 2, 'both uploads')
    assert.ok(!(driveTitles().includes('Same moment phone') && driveTitles().includes('Same moment computer')), 'one upload replaced the other')
  } finally {
    fakeDrive.slowWrite = 0
  }
  await syncStatusOf(page).getByText('Synced just now').waitFor()
  await syncStatusOf(phone).getByText('Synced just now').waitFor()
  await comeBack(page)
  await comeBack(phone)
  await waitForDrive(() => driveTitles().includes('Same moment phone') && driveTitles().includes('Same moment computer'), 'both changes')
  await comeBack(page)
  await comeBack(phone)
  await taskByTitle('Same moment phone').waitFor()
  await phone.getByTestId('task').filter({ hasText: 'Same moment computer' }).waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0, 'no "which copy?" question')
})

await step('Sync: with no record of the last sync, it still asks which copy to keep, and saves the other as a backup file', async () => {
  await page.evaluate(() => window.premiumPlannerStore.removeItem('premium-planner:sync-base'))
  await context.setOffline(true)
  await syncStatusOf(page).getByText('Offline: will sync later').waitFor()
  await addTask({ title: 'Edited while offline' })
  await phone.getByRole('button', { name: 'Add task' }).first().click()
  await phone.getByPlaceholder('What needs to get done?').fill('Edited on phone')
  await phone.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
  await waitForDrive(() => driveTitles().includes('Edited on phone'), 'Edited on phone')
  await context.setOffline(false)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Both copies changed' }).waitFor()
  await page.screenshot({ path: `${OUT}/48b-sync-conflict.png` })
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: "Keep this device's copy" }).click()])
  assert.match(download.suggestedFilename(), /^premium-planner-google-drive-copy-\d{4}-\d{2}-\d{2}\.json$/)
  const saved = JSON.parse(readFileSync(await download.path(), 'utf8'))
  assert.ok(saved.tasks.some((t) => t.title === 'Edited on phone'), 'the backup file holds the copy that was not kept')
  await waitForDrive(() => driveTitles().includes('Edited while offline') && !driveTitles().includes('Edited on phone'), "this device's copy")
  await comeBack(phone)
  await phone.getByTestId('task').filter({ hasText: 'Edited while offline' }).waitFor()
  assert.equal(await phone.getByTestId('task').filter({ hasText: 'Edited on phone' }).count(), 0)
})

await step('Sync: when the Google sign-in runs out, the sidebar asks to sign in again', async () => {
  await page.evaluate(() => {
    const a = JSON.parse(localStorage.getItem('premium-planner:google'))
    localStorage.setItem('premium-planner:google', JSON.stringify({ ...a, expiresAt: Date.now() - 1000 }))
  })
  await page.reload()
  const status = syncStatusOf(page)
  await status.getByText('Sync paused').waitFor()
  assert.match(await page.getByTestId('sync-status').getAttribute('class'), /is-sign-in/)
  await page.screenshot({ path: `${OUT}/49-sync-sign-in.png` })
  assert.equal(await page.getByTestId('sync-phone-button').isVisible(), false) // desktop uses the sidebar
  await page.setViewportSize({ width: 390, height: 844 })
  // Step 108.2: on a phone, a sync icon in the top bar (next to the search) instead of a notice on the page.
  const syncButton = page.locator('.top-bar').getByRole('button', { name: 'Sync is paused: sign in with Google' })
  await syncButton.waitFor()
  const [syncBox, newBox] = [await syncButton.boundingBox(), await page.locator('.top-bar .top-calendar').boundingBox()]
  assert.ok(Math.abs(syncBox.y - newBox.y) < 2 && syncBox.x < newBox.x, 'the sync icon sits just left of the Calendar and the search')
  await page.screenshot({ path: `${OUT}/50-sync-phone.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
  await status.getByRole('button', { name: 'Sign in', exact: true }).click()
  await status.getByText('Synced just now').waitFor()
})

await step('Sync: turning it off keeps everything on this device', async () => {
  await openSettings('Devices & sync')
  const before = (await stored()).tasks.length
  await page.getByRole('switch', { name: 'Turn off sync & sign out' }).click()
  await page.getByRole('switch', { name: 'Turn on sync (sign in with Google)' }).waitFor()
  assert.equal(await syncStatusOf(page).count(), 0)
  assert.equal((await stored()).tasks.length, before)
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('premium-planner:sync')).enabled), false)
  await phoneContext.close()
})

// ---------- Live spreadsheet (pretend Google Sheets) ----------
const sheetLink = `https://docs.google.com/spreadsheets/d/${fakeSheet.id}/edit#gid=0`

await step('Other Financials: before a spreadsheet is linked, the page explains where the numbers come from', async () => {
  await goFinance()
  const empty = page.getByTestId('finance-empty')
  await empty.getByText('Connect your spreadsheet').waitFor()
  await empty.getByRole('button', { name: 'Go to Budget' }).click()
  await page.getByTestId('budget-headline').waitFor()
  // The Monthly Report page explains the same.
  await nav('Monthly Report')
  await page.getByTestId('report-empty').getByText(/"Monthly Reports" tab/).waitFor()
  await page.getByTestId('report-empty').getByRole('button', { name: 'Go to Budget' }).click()
  await page.getByTestId('budget-headline').waitFor()
})

await step('Budget: connect the spreadsheet by pasting its link (bad links explained, preview first)', async () => {
  await goBudget()
  await budgetMenu('Connect spreadsheet')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Spreadsheet link').fill('my finances')
  await dialog.getByRole('button', { name: 'Connect' }).click()
  await dialog.getByText(/doesn’t look like a Google Sheets link/).waitFor()
  await dialog.getByLabel('Spreadsheet link').fill('https://docs.google.com/spreadsheets/d/1SomeoneElsesSheetIdThatDoesNotExist/edit')
  await dialog.getByRole('button', { name: 'Connect' }).click()
  await dialog.getByText(/couldn't be opened/).waitFor()
  await page.screenshot({ path: `${OUT}/52-sheet-connect.png` })
  await dialog.getByLabel('Spreadsheet link').fill(sheetLink)
  await dialog.getByRole('button', { name: 'Connect' }).click()
  await dialog.getByRole('heading', { name: 'Connect this spreadsheet?' }).waitFor()
  await dialog.getByText('Test finances').waitFor()
  assert.match(await dialog.getByTestId('tx-import-summary').textContent(), /Transactions found4/)
  await page.screenshot({ path: `${OUT}/53-sheet-preview.png` })
  await dialog.getByRole('button', { name: 'Connect and import' }).click()
  await page.getByText('Connected. 4 transactions brought in.').waitFor()
  await page.getByTestId('budget-imported').getByText(/Live from "Test finances" · Updated just now · 4 transactions/).waitFor()
  await page.getByRole('button', { name: 'Import & sync' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Refresh now/ }).waitFor()
  assert.equal(await page.getByRole('dialog').getByRole('button', { name: /Import transactions/ }).count(), 0)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await editPlan()
  assert.match(await budgetRow('Groceries').textContent(), /\$150\.00/)
  assert.equal((await stored()).budget.sheet.id, fakeSheet.id)
  await page.screenshot({ path: `${OUT}/54-sheet-connected.png`, fullPage: true })
})

await step('Budget: "Refresh now" reads the latest from the spreadsheet', async () => {
  fakeSheet.rows.push([inMonth(0, 4), 'Bakery', 'Groceries', 'Card', 'Expense', '-$25.00'])
  await budgetMenu('Refresh now')
  await page.getByTestId('budget-imported').getByText(/5 transactions/).waitFor()
  assert.match(await budgetRow('Groceries').textContent(), /\$175\.00/)
})

await step('Budget: if the Transactions tab goes missing, the last transactions are kept with a clear message', async () => {
  fakeSheet.missingTab = true
  await budgetMenu('Refresh now')
  await page.getByTestId('sheet-error').getByText(/no tab named "Transactions".*Your last transactions are kept/).waitFor()
  assert.equal((await stored()).budget.transactions.length, 5)
  fakeSheet.missingTab = false
  await budgetMenu('Refresh now')
  await page.getByTestId('sheet-error').waitFor({ state: 'detached' })
})

await step('Budget: a sign-in without the Sheets permission (or one that ran out) asks to sign in, then updates', async () => {
  await page.evaluate(() => {
    const a = JSON.parse(localStorage.getItem('premium-planner:google'))
    localStorage.setItem('premium-planner:google', JSON.stringify({ ...a, scopes: ['https://www.googleapis.com/auth/drive.appdata'] }))
  })
  fakeSheet.rows.push([inMonth(0, 5), 'Cinema', 'Entertainment', 'Card', 'Expense', '-$12.00'])
  await page.reload()
  await goBudget()
  const notice = page.getByTestId('sheet-sign-in')
  await notice.waitFor()
  await page.screenshot({ path: `${OUT}/55-sheet-sign-in.png` })
  const reads = fakeSheet.reads
  await notice.getByRole('button', { name: 'Sign in' }).click()
  await notice.waitFor({ state: 'detached' })
  await page.getByTestId('budget-imported').getByText(/6 transactions/).waitFor()
  assert.ok(fakeSheet.reads > reads)
})

await step('One calendar (Steps 54, 219): Schedule has your Google events (read-only), and you choose which calendars show; Finances has bills, paydays, spending and events about money', async () => {
  // An older sign-in without the calendar permission asks to connect.
  await page.evaluate(() => {
    const a = JSON.parse(localStorage.getItem('premium-planner:google'))
    localStorage.setItem('premium-planner:google', JSON.stringify({ ...a, scopes: a.scopes.filter((s) => !s.includes('calendar')) }))
  })
  await page.reload()
  const side = page.getByRole('group', { name: 'Calendar shows' })
  const goAll = async () => {
    await nav('Planner')
    await side.waitFor()
    if ((await page.viewportSize()).width > 760) await page.getByRole('group', { name: 'Planner view' }).getByRole('button', { name: 'Month' }).click()
  }
  const gcal = page.getByTestId('gcal-button')
  const panel = page.getByTestId('gcal-panel')
  const closePanel = async () => {
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })
  }
  await goAll()
  assert.equal(await page.getByTestId('plan-show').getByRole('button', { name: 'Events' }).count(), 0, 'no Events chip before connecting')
  await gcal.getByText('Connect Google Calendar').click()
  await panel.getByRole('button', { name: 'Connect Google Calendar' }).click()
  const longName = 'a.very.long.made.up.address.for.testing@example.com'
  await panel.getByText(longName).waitFor()
  assert.deepEqual(await panel.locator('.fc-check').allTextContents(), [longName, 'Test Card Bills', 'Test Work'])
  // A long calendar name (an email address) stays inside the panel, cut with "…", and shows in full on hover.
  assert.equal(await panel.locator('.fc-check', { hasText: longName }).getAttribute('title'), longName)
  assert.ok(await panel.evaluate((el) => [...el.querySelectorAll('.fc-check')].every((r) => r.getBoundingClientRect().right <= el.getBoundingClientRect().right + 0.5)), 'every calendar name stays inside')
  await page.screenshot({ path: `${OUT}/219-google-panel.png` })
  await closePanel()
  const dayOf = (d) => page.locator(`.month-cell[data-day="${thisMonthKey}-${d}"]:not(.is-outside)`)
  await dayOf('09').getByText('Test dentist').waitFor()
  // Steps 223, 234: a statement in Google is money, and so is a calendar about money: they're on Finances, not here.
  assert.doesNotMatch(await dayOf('09').textContent(), /Statement|Visa/)
  await side.getByRole('button', { name: 'Finances' }).click()
  await page.locator(`.fc-day[data-day="${thisMonthKey}-09"]`).locator('.fc-ev, .fc-more').filter({ hasText: /Test Card Statement|Visa|more/ }).first().waitFor()
  await side.getByRole('button', { name: 'Schedule' }).click()
  // Five meetings on one day: the first few show with "+N more"; the day's panel lists them all with their times.
  assert.match(await dayOf('16').textContent(), /8am Test meeting 1.*\+\d+ more/)
  await dayOf('16').locator('.month-date').click()
  assert.match(await page.getByTestId('day-panel-also').textContent(), /Test meeting 1.*8am.*Test meeting 5/)
  assert.equal(await page.getByTestId('day-panel-also').getByRole('button').filter({ hasText: 'Test meeting' }).count(), 0, 'events are read-only')
  await page.screenshot({ path: `${OUT}/219-schedule.png` })
  // Kept in memory (Step 54.2): leaving and coming back shows the events at once without asking Google again,
  // and the months either side were read in the background, so the arrows don't wait either.
  const settled = async () => {
    for (let last = -1; last !== fakeCal.reads; ) {
      last = fakeCal.reads
      await page.waitForTimeout(400)
    }
    return fakeCal.reads
  }
  await settled()
  fakeCal.asked = []
  await goBudget()
  await goAll()
  assert.match(await dayOf('09').textContent(), /Test dentist/)
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('button', { name: 'Previous month' }).click()
  assert.match(await dayOf('16').textContent(), /Test meeting 1/)
  await settled()
  assert.equal(new Set(fakeCal.asked).size, fakeCal.asked.length, 'no month is read twice')
  assert.ok(fakeCal.asked.length <= 3, 'only the month after next was read (once per calendar)')
  // The Events chip hides them all; Week and Hours show them too.
  const chip = page.getByTestId('plan-show').getByRole('button', { name: 'Events' })
  await chip.click()
  assert.equal(await page.locator('.month-cell [data-kind="event"]').count(), 0)
  await chip.click()
  // Untick Test Work: its events go; the choice is remembered.
  await gcal.click()
  await panel.getByLabel('Test Work').uncheck()
  await closePanel()
  assert.doesNotMatch(await dayOf('16').textContent(), /Test meeting/)
  const readsBeforeReload = await settled()
  await page.reload() // the app opens on the Dashboard…
  await page.getByRole('heading', { level: 1 }).first().waitFor()
  await settled()
  assert.ok(fakeCal.reads > readsBeforeReload, '…and reads this month from Google in the background')
  await goAll()
  await dayOf('09').getByText('Test dentist').waitFor()
  await gcal.getByText('Google calendars').click()
  assert.equal(await panel.getByLabel('Test Work').isChecked(), false)
  await panel.getByLabel('Test Work').check()
  // Events are never saved with your data.
  assert.doesNotMatch(JSON.stringify(await stored()), /Test meeting|Test dentist/)
  // The Calendar API switched off in Google Cloud: explained, and Refresh tries again.
  fakeCal.apiOff = true
  await panel.getByRole('button', { name: 'Refresh', exact: true }).click()
  const off = page.getByTestId('gcal-api-off')
  await off.waitFor()
  assert.match(await off.textContent(), /Google Calendar API → Enable/)
  fakeCal.apiOff = false
  await off.getByRole('button', { name: 'Refresh' }).click()
  await panel.getByLabel('Test Work').waitFor()
  await closePanel()
  // Finances: the same calendar with bills, paydays, spending and money events.
  await side.getByRole('button', { name: 'Finances', exact: true }).click()
  assert.equal(await sideOn().textContent(), 'Calendar')
  assert.doesNotMatch(await page.getByTestId('fincal-grid').textContent(), /Test meeting|Test dentist/)
  assert.match(await page.getByTestId('fincal-sums').textContent(), /^Coming in\$[\d,]+Going out\$[\d,]+(Left|Short)\$[\d,]+$/)
  // Nothing in a day is cut off.
  const cut = await page.evaluate(() => [...document.querySelectorAll('.fc-day .fc-ev, .fc-day .fc-ev-name, .fc-day .fc-spent')].filter((el) => {
    const day = el.closest('.fc-day').getBoundingClientRect()
    const r = el.getBoundingClientRect()
    // Step 233: in a day too full for whole names, a long one ends in "…" but has the line to itself.
    const short = el.matches('.is-tight .fc-ev-name') ? el.clientWidth < 60 && el.scrollWidth > el.clientWidth + 1 : el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display === 'block'
    return short || r.right > day.right + 0.5 || r.bottom > day.bottom + 0.5
  }).map((el) => el.textContent))
  assert.deepEqual(cut, [])
  await page.screenshot({ path: `${OUT}/219-money.png` })
  // A bill opens its day's list, with whole names and amounts.
  const aBill = page.locator('.fc-day .fc-ev.is-bill').first()
  const billName = (await aBill.locator('.fc-ev-name').textContent()).trim()
  await aBill.click()
  assert.match(await page.getByRole('dialog').textContent(), new RegExp(billName.replace(/[^\w ]/g, '.')))
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  // Next month and back.
  await page.getByRole('button', { name: 'Next month' }).click()
  assert.notEqual(await page.getByLabel('Month', { exact: true }).inputValue(), thisMonthKey)
  await page.getByRole('button', { name: 'This month' }).click()
  assert.equal(await page.getByLabel('Month', { exact: true }).inputValue(), thisMonthKey)
  // Phone (Step 93, FC2): the next 14 days, starting today, with money in / out.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('group', { name: 'Show', exact: true }).getByRole('button', { name: '14 days' }).click()
  const noSideways = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
  await page.getByTestId('fincal-agenda').waitFor()
  assert.equal(await page.getByTestId('fincal-agenda-day').first().getAttribute('data-day'), key(new Date()))
  assert.match(await page.getByTestId('fincal-phone-totals').textContent(), /^Coming in\$[\d,]+Going out\$[\d,]+(Left|Short)\$[\d,]+$/)
  await page.screenshot({ path: `${OUT}/219-phone-money.png` })
  // The month grid is one tap away; tapping a day lists its money below.
  await page.getByRole('group', { name: 'Show', exact: true }).getByRole('button', { name: 'Month', exact: true }).click()
  await page.locator(`[data-testid="fincal-day"][data-day="${thisMonthKey}-${new Date().getDate() > 1 ? '02' : '01'}"]`).click()
  assert.match(await page.getByTestId('fincal-daylist').textContent(), new Date().getDate() > 1 ? /Spent\$[\d,.]+/ : /Paycheck.*\$/)
  await noSideways()
  await page.screenshot({ path: `${OUT}/219-phone-money-month.png` })
  // Schedule on a phone: a dot per thing, and the day's events under the month.
  await side.getByRole('button', { name: 'Schedule' }).click()
  await page.getByRole('group', { name: 'Planner view' }).getByRole('button', { name: 'Month' }).click()
  await dayOf('16').click()
  assert.ok((await dayOf('16').locator('.month-dots .is-event').count()) >= 1)
  assert.match(await page.getByTestId('day-panel-also').textContent(), /Test meeting 1.*Test meeting 5/)
  await noSideways()
  await page.screenshot({ path: `${OUT}/219-phone-everything.png`, fullPage: true })
  await page.setViewportSize({ width: 1280, height: 820 })
})


await step('Your own events (Step 232): copying from Google Calendar, then no longer reading it; add, change and delete events and categories; phone', async () => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await c.newPage()
  p.on('pageerror', (e) => errors.push(`events: ${e.message}`))
  try {
    await useFakeGoogle(c)
    const next = (n) => { const d = new Date(new Date().getFullYear(), new Date().getMonth() + 1, n); return key(d) }
    const all = (id, cal, summary, day, extra = {}) => ({ id, cal, summary, status: 'confirmed', start: { date: day }, end: { date: key(new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)) + 1)) }, ...extra })
    fakeCal.whole = [
      all('s1', 'cards', 'Test Visa due', '2025-01-07', { recurrence: ['RRULE:FREQ=MONTHLY'] }),
      all('s2', 'cards', 'Test Phone (Mom)', '2025-06-12', { recurrence: ['RRULE:FREQ=MONTHLY;BYDAY=2TH'] }),
      all('s3', 'cards', 'Test ended', '2024-01-07', { recurrence: ['RRULE:FREQ=MONTHLY;UNTIL=20250101'] }),
      all('s4', 'work', 'Test odd one', '2025-01-07', { recurrence: ['RRULE:FREQ=MONTHLY;BYMONTHDAY=1,15'] }),
      all('s5', 'work', 'Test review', next(9)),
    ]
    await p.addInitScript((d) => {
      if (localStorage.getItem('test:set')) return
      localStorage.setItem('test:set', '1')
      localStorage.setItem('premium-planner:data', d)
      localStorage.setItem('premium-planner:google', JSON.stringify({ token: 'fake-token', expiresAt: Date.now() + 3600e3, scopes: ['https://www.googleapis.com/auth/calendar.readonly'] }))
    }, JSON.stringify({ version: 49, settings: { name: '', backupAuto: false }, projects: [], tasks: [], bills: [{ id: 'b', name: 'Test Phone', amount: 40, dueDate: plus(3), repeat: { unit: 'month', interval: 1 }, payments: [] }] }))
    await p.goto(URL)
    await p.locator('.sidenav .nav-item', { hasText: 'Calendar' }).first().click()
    const button = p.getByTestId('gcal-button')
    const panel = p.getByTestId('gcal-panel')
    await button.getByText('Google calendars').click()
    await panel.getByRole('button', { name: 'Copy into the planner' }).click()
    // The list before anything is copied: what's over is left out, a repeat it can't follow says so, and look-alikes are pointed out.
    const copy = p.getByTestId('gcal-copy')
    await copy.getByTestId('gcal-copy-event').first().waitFor()
    const row = (t) => copy.getByTestId('gcal-copy-event').filter({ hasText: t })
    assert.equal(await copy.getByTestId('gcal-copy-event').count(), 4)
    assert.match(await row('Test Phone (Mom)').textContent(), /Every month on the second Thursday.*Also in Bills: Test Phone/)
    assert.match(await row('Test odd one').textContent(), /Can’t be copied/)
    assert.equal(await row('Test odd one').getByRole('checkbox').isDisabled(), true)
    await copy.getByRole('button', { name: 'Copy 3 events in 2 categories' }).waitFor()
    await copy.getByRole('button', { name: 'Leave it out' }).click()
    await copy.getByRole('button', { name: 'Copy 2 events in 2 categories' }).waitFor()
    await row('Test Phone (Mom)').getByRole('checkbox').check()
    await p.screenshot({ path: `${OUT}/232-copy.png` })
    await copy.getByRole('button', { name: 'Copy 3 events in 2 categories' }).click()
    await copy.waitFor({ state: 'detached' })
    await p.getByText('3 events copied').waitFor()
    // Now they're here, and Google isn't read, not after a reload either.
    await button.getByText('Events & categories').waitFor()
    await p.waitForTimeout(400)
    const reads = fakeCal.reads
    await p.reload()
    await p.locator('.sidenav .nav-item', { hasText: 'Calendar' }).first().click()
    const cell = (k) => p.locator(`:is(.month-cell, .fc-day)[data-day="${k}"]`)
    const side = (n) => p.getByRole('group', { name: 'Calendar shows' }).getByRole('button', { name: n }).click()
    await p.getByRole('button', { name: 'Next month' }).click()
    // Step 234: a category about money is on Finances, the rest on Schedule.
    await cell(next(9)).getByText('Test review').waitFor()
    assert.equal(await p.locator('.month-cell').getByText(/Test Visa due|Test Phone/).count(), 0)
    assert.equal(await p.locator('.month-cell').getByText('Test dentist').count(), 0)
    await side('Finances')
    await cell(next(7)).getByText('Test Visa due').waitFor()
    const thursday = [8, 9, 10, 11, 12, 13, 14].map(next).find((k) => new Date(`${k}T12:00`).getDay() === 4)
    await cell(thursday).getByText('Test Phone (Mom)').waitFor()
    assert.equal(fakeCal.reads, reads, 'Google is no longer read')
    // Delete one day of a repeat, then take the change further: the rest from a day on.
    const form = p.getByTestId('event-form')
    await cell(next(7)).getByText('Test Visa due').click()
    assert.equal(await form.getByLabel('Repeats').inputValue(), 'month')
    await form.getByRole('button', { name: 'Delete' }).click()
    await p.getByTestId('event-delete').getByRole('button', { name: /^Only / }).click()
    await p.waitForFunction((d) => !document.querySelector(`.fc-day[data-day="${d}"]`).textContent.includes('Test Visa due'), next(7))
    await p.getByRole('button', { name: 'Next month' }).click()
    await p.locator('.fc-day:not(.is-out)').getByText('Test Visa due').waitFor()
    await p.getByRole('button', { name: 'Previous month' }).click()
    // Rename one: every repeat changes.
    await cell(thursday).getByText('Test Phone (Mom)').click()
    assert.equal(await form.getByLabel('Repeats').inputValue(), 'month-nth')
    await form.getByLabel('Name', { exact: true }).fill('Test Phone plan')
    await form.getByRole('button', { name: 'Save' }).click()
    await form.waitFor({ state: 'detached' })
    await cell(thursday).getByText('Test Phone plan').waitFor()
    await side('Schedule')
    // A new one from the chosen day, in a new category, with a time.
    await cell(next(20)).locator('.month-date').click()
    await p.locator('.day-panel').getByRole('button', { name: 'Add event' }).click()
    await form.getByRole('button', { name: 'Add event' }).click()
    await form.getByText('Please give the event a name.').waitFor()
    await form.getByLabel('Name', { exact: true }).fill('Test haircut')
    await form.getByLabel('Category').selectOption({ label: 'New category…' })
    await form.getByLabel('Name of the new category').fill('Test errands')
    await form.getByLabel('Time (optional)').fill('14:30')
    await p.screenshot({ path: `${OUT}/232-event-form.png` })
    await form.getByRole('button', { name: 'Add event' }).click()
    await form.waitFor({ state: 'detached' })
    await cell(next(20)).getByText('2:30pm Test haircut').waitFor()
    assert.ok((await p.evaluate(() => { const el = document.querySelector('.main'); return el.scrollHeight - el.clientHeight })) <= 0, 'still one page')
    await p.screenshot({ path: `${OUT}/232-month.png` })
    // Deleting a whole event can be taken back.
    await cell(next(20)).getByText('Test haircut').click()
    await form.getByRole('button', { name: 'Delete' }).click()
    await cell(next(20)).getByText('Test haircut').waitFor({ state: 'detached' })
    await p.getByRole('button', { name: 'Undo' }).click()
    await cell(next(20)).getByText('Test haircut').waitFor()
    // Categories: hide one, rename one, delete one (its events stay).
    await button.click()
    assert.deepEqual(await panel.locator('.fc-check').allTextContents(), ['Test Card Bills', 'Test Work', 'Test errands'])
    await panel.getByLabel('Test errands', { exact: true }).uncheck()
    await p.screenshot({ path: `${OUT}/232-categories.png` })
    await panel.getByRole('button', { name: 'Edit Test Work' }).click()
    await p.getByTestId('event-category-form').getByLabel('Name').fill('Test job')
    await p.getByTestId('event-category-form').getByRole('button', { name: 'Save' }).click()
    await panel.getByLabel('Test job', { exact: true }).waitFor()
    await panel.getByRole('button', { name: 'Edit Test job' }).click()
    await p.getByTestId('event-category-form').getByRole('button', { name: 'Delete' }).click()
    await p.getByText('Its 1 event will stay').waitFor()
    await p.getByRole('button', { name: 'Delete category' }).click()
    await panel.getByLabel('Test job', { exact: true }).waitFor({ state: 'detached' })
    await p.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })
    await cell(next(9)).getByText('Test review').waitFor()
    assert.equal(await cell(next(20)).getByText('Test haircut').count(), 0, 'its category is hidden')
    // + New has it too, and turning Google back on doesn't show copied events twice.
    await p.getByRole('button', { name: 'New', exact: true }).first().click()
    await p.keyboard.press('v')
    await form.waitFor()
    await p.keyboard.press('Escape')
    await form.waitFor({ state: 'detached' })
    await button.click()
    await panel.getByRole('button', { name: 'Read Google Calendar again' }).click()
    await panel.getByRole('button', { name: 'Copy into the planner' }).click()
    await copy.getByText('Already copied').first().waitFor()
    assert.equal(await copy.getByText('Already copied').count(), 3)
    await copy.getByRole('button', { name: 'Cancel' }).click()
    await button.click()
    await panel.getByRole('button', { name: 'Stop reading Google Calendar' }).click()
    await panel.getByTestId('gcal-off').waitFor()
    await p.keyboard.press('Escape')
    // Phone: an event opens the same form.
    await p.setViewportSize({ width: 390, height: 844 })
    await p.getByRole('group', { name: 'Planner view' }).getByRole('button', { name: 'Month' }).click()
    await p.getByRole('button', { name: 'Next month' }).click()
    await cell(next(9)).locator('.month-date').click()
    await p.locator('.day-panel').getByText('Test review').click()
    await form.waitFor()
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll')
    await p.screenshot({ path: `${OUT}/232-phone-form.png` })
    await form.getByRole('button', { name: 'Cancel' }).click()
    await button.click()
    await p.screenshot({ path: `${OUT}/232-phone-panel.png` })
  } finally {
    fakeCal.whole = []
    await c.close()
  }
})

await step('Calendar, Finances (Steps 233, 234): shows every task and event Schedule leaves out, on a computer and a phone; tick and open them there', async () => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await c.newPage()
  p.on('pageerror', (e) => errors.push(`money side: ${e.message}`))
  try {
    const t = (id, title, category, extra = {}) => ({ id, title, category, status: 'todo', completed: false, priority: 'medium', dueDate: plus(0), createdAt: new Date().toISOString(), ...extra })
    await p.addInitScript((d) => localStorage.getItem('premium-planner:data') ?? localStorage.setItem('premium-planner:data', d), JSON.stringify({
      version: 51,
      settings: { name: '', backupAuto: false },
      projects: [],
      categories: [{ id: 'finance', label: 'Finance', color: '#5fd47f' }, { id: 'mine', label: 'Test bills', color: '#ffa25e' }, { id: 'personal', label: 'Personal', color: '#6fa0f0' }],
      tasks: [t('t1', 'Test sheet', 'finance'), t('t2', 'Test office call', 'mine'), t('t3', 'Log test interest payments', 'personal'), t('t4', 'Test plants', 'personal'), t('t5', 'Test savings move', 'finance', { dueDate: plus(2), repeat: { unit: 'week', interval: 1 } })],
      bills: [{ id: 'b', name: 'Test Power', amount: 40, dueDate: plus(1), repeat: { unit: 'month', interval: 1 }, payments: [] }],
      calendar: { categories: [{ id: 'k', name: 'Test card due dates credit cards', color: '#d06b64' }, { id: 'f', name: 'Test fun', color: '#9a9cff' }], events: [{ id: 'e1', title: 'Test Visa', category: 'k', date: plus(0) }, { id: 'e2', title: 'Test picnic', category: 'f', date: plus(0) }], googleOff: true },
    }))
    await p.goto(URL)
    await p.locator('.sidenav .nav-item', { hasText: 'Calendar' }).first().click()
    const side = (n) => p.getByRole('group', { name: 'Calendar shows' }).getByRole('button', { name: n, exact: true }).click()
    const names = ['Test sheet', 'Test office call', 'Log test interest payments', 'Test plants', 'Test savings move', 'Test Power', 'Test Visa', 'Test picnic']
    // The chosen days can fall in two months, so a day shows Schedule and the next 7 days show Finances.
    await p.getByRole('group', { name: /view/i }).getByRole('button', { name: 'Month' }).click()
    await side('Schedule')
    const today = p.locator(`.month-cell[data-day="${plus(0)}"]`)
    await today.click({ position: { x: 5, y: 5 } })
    await p.locator('.day-panel').getByText('Test picnic').waitFor()
    const plain = await p.locator('.day-panel').textContent()
    assert.deepEqual(names.filter((n) => plain.includes(n)), ['Test plants', 'Test picnic'])
    await side('Finances')
    const next = p.getByTestId('fincal-next')
    await next.getByText('Test Visa').waitFor()
    const money = await next.textContent()
    assert.deepEqual(names.filter((n) => money.includes(n)), names.filter((n) => !['Test plants', 'Test picnic'].includes(n)), 'Finances has all that Schedule leaves out')
    const cell = p.locator(`.fc-day[data-day="${plus(0)}"]`)
    await cell.locator('.fc-ev, .fc-more').first().waitFor()
    assert.ok((await p.evaluate(() => { const el = document.querySelector('.main'); return el.scrollHeight - el.clientHeight })) <= 0, 'still one page')
    await p.screenshot({ path: `${OUT}/233-money.png` })
    // Ticked and opened from here.
    await next.getByRole('button', { name: 'Mark "Test sheet" as done' }).click()
    await next.getByRole('button', { name: 'Mark "Test sheet" as not done' }).waitFor()
    await next.getByRole('button', { name: 'Test office call', exact: true }).click()
    await p.getByRole('dialog').getByRole('heading', { name: 'Edit task' }).waitFor()
    await p.keyboard.press('Escape')
    await p.getByRole('dialog').waitFor({ state: 'detached' })
    await next.getByRole('button', { name: 'Test Visa', exact: true }).click()
    await p.getByTestId('event-form').waitFor()
    await p.keyboard.press('Escape')
    await p.getByTestId('event-form').waitFor({ state: 'detached' })
    // Unticking a category hides it here too, from the same button.
    await p.getByTestId('gcal-button').click()
    await p.getByTestId('gcal-panel').getByRole('checkbox').first().uncheck()
    await p.keyboard.press('Escape')
    await next.getByText('Test Visa').waitFor({ state: 'detached' })
    await p.getByTestId('gcal-button').click()
    await p.getByTestId('gcal-panel').getByRole('checkbox').first().check()
    await p.keyboard.press('Escape')
    await p.getByTestId('gcal-panel').waitFor({ state: 'detached' })
    // Phone: the next 14 days, then the month's day list.
    await p.setViewportSize({ width: 390, height: 844 })
    await p.locator('.fc-phone-switch').getByRole('button', { name: '14 days' }).click()
    const agenda = p.getByTestId('fincal-agenda')
    await agenda.getByText('Test Visa').waitFor()
    await agenda.getByText('Test office call').waitFor()
    assert.equal(await agenda.getByText('Test plants').count(), 0)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll')
    await p.screenshot({ path: `${OUT}/233-phone-money.png` })
    await p.locator('.fc-phone-switch').getByRole('button', { name: 'Month' }).click()
    await p.getByTestId('fincal-daylist').getByText('Test Visa').waitFor()
    await p.screenshot({ path: `${OUT}/233-phone-month.png` })
  } finally {
    await c.close()
  }
})

await step('Other Financials (Step 57): linking the spreadsheet also read the other tabs; on a computer each has its own page (Step 164)', async () => {
  // Step 164: on a computer Other Financials is gone from the menu; each of its tabs is its own page (Step 196: a tab of Net worth).
  await nav('Wealth overview')
  assert.equal(await page.locator('.sidenav .nav-item, .section-tabs .section-tab', { hasText: 'Other Financials' }).count(), 0)
  await goFinance()
  assert.equal(await sideOn().textContent(), 'Net worth')
  assert.deepEqual(await pageTabLabels(), ['Accounts', 'Goals', 'Debt', 'Investments'])
  assert.equal(await pageTabOn().textContent(), 'Accounts')
  await financeTab('Accounts', 'accounts-tab')
  assert.match(await page.locator('.finance-view').getAttribute('class'), /is-wide/, 'full width on a computer')
  // Step 160 (NW1): Accounts and Net worth share a page; the headline and strip are worked out from the accounts,
  // then the register (Step 58), one table grouped by type.
  assert.equal(await page.getByTestId('nw-headline').textContent(), 'Net worth $860')
  assert.match(await page.getByTestId('nw-have').textContent(), /^You have\$3,000/)
  assert.match(await page.getByTestId('nw-owe').textContent(), /^You owe\$2,140cards and loans$/)
  {
    const table = await page.getByTestId('register').boundingBox()
    const side = await page.getByTestId('networth-tab').boundingBox()
    assert.ok(side.x > table.x + table.width - 1, 'net worth beside the accounts')
  }
  assert.deepEqual(await page.locator('#accounts-cash, #accounts-cards, #accounts-investments, #accounts-loans').allTextContents(), [
    'Cash & savings · $1,500.00',
    'Credit cards · $140.00 owed',
    'Investments & retirement · $1,500.00',
    'Loans · $2,000.00 owed',
  ])
  const rows = page.getByTestId('account-row')
  const names = () => rows.locator('.of-reg-name').allTextContents()
  // The card of the month comes first in Credit cards, labelled, with its rewards.
  assert.deepEqual(await names(), ['Test Checking', 'Test Savings', 'Test Rewards Card', 'Test Plain Card', 'Test Roth', 'Test Car Loan'])
  assert.deepEqual(
    await rows.nth(2).locator('td:not(:first-child)').allTextContents(),
    ['Test Card Co', 'Credit Card', '', '−$100.00', '$5,000', '2%', '$7.50 cash back', '2 days ago'],
  )
  assert.equal(await page.getByTestId('card-of-month').count(), 1)
  assert.match(await rows.nth(3).textContent(), /Test Plain Card.*−\$40\.00\$1,0004%120 points · worth \$1\.205 days ago$/)
  assert.match(await rows.first().textContent(), /Test Checking.*\$500\.00.*Today$/)
  // A balance not updated for over 14 days is marked; 14 days exactly isn't.
  assert.match(await rows.nth(4).locator('.of-reg-when').getAttribute('class'), /is-stale/)
  assert.doesNotMatch(await rows.nth(5).locator('.of-reg-when').getAttribute('class'), /is-stale/)
  assert.equal(await page.getByTestId('register-total').textContent(), '$860.00')
  assert.match(await page.locator('.of-reg-foot-label').textContent(), /^Net worth \$3,000 own − \$2,140 owe$/)
  await page.screenshot({ path: `${OUT}/80-accounts.png`, fullPage: true })
  // Chips with counts, search and sorting.
  const chips = page.getByRole('group', { name: 'Show accounts' }).getByRole('button')
  assert.deepEqual(await chips.allTextContents(), ['All 6', 'Cash 2', 'Cards 2', 'Investments 1', 'Loans 1', 'Needs updating 1'])
  await chips.filter({ hasText: 'Needs updating' }).click()
  assert.deepEqual(await names(), ['Test Roth'])
  assert.match(await page.locator('.of-reg-foot-label').textContent(), /Showing 1 of 6 accounts/)
  assert.equal(await page.getByTestId('register-total').textContent(), '')
  await chips.filter({ hasText: 'All' }).click()
  await page.getByLabel('Search accounts').fill('card co')
  assert.deepEqual(await names(), ['Test Rewards Card', 'Test Plain Card'])
  await page.getByLabel('Search accounts').fill('nothing like this')
  await page.getByTestId('register-none').getByRole('button', { name: 'Show all' }).click()
  assert.equal(await rows.count(), 6)
  const sortBy = (name) => page.getByTestId('register').getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await sortBy('Balance')
  assert.deepEqual(await names(), ['Test Savings', 'Test Checking', 'Test Rewards Card', 'Test Plain Card', 'Test Roth', 'Test Car Loan'])
  assert.equal(await page.getByRole('columnheader', { name: /Balance/ }).getAttribute('aria-sort'), 'descending')
  await sortBy('Updated')
  assert.deepEqual(await names(), ['Test Savings', 'Test Checking', 'Test Plain Card', 'Test Rewards Card', 'Test Roth', 'Test Car Loan'])
  await sortBy('Updated')
  assert.deepEqual((await names()).slice(0, 2), ['Test Checking', 'Test Savings'])
  await page.screenshot({ path: `${OUT}/80-accounts.png`, fullPage: true })
  await financeTab('Net worth', 'networth-tab')
  assert.equal(await page.getByTestId('stat-net-worth').textContent(), '-$1,000.00')
  assert.equal(await page.getByTestId('stat-ratio').textContent(), 'Debt to assets71%was 178% in Sep') // from the accounts; was, from the Net Worth Tracker
  // Step 59: "You own $X and owe $Y. The gap is your net worth", and the summary in plain English.
  assert.equal(await page.getByTestId('stat-assets').textContent(), '$4,000')
  assert.equal(await page.getByTestId('stat-liabilities').textContent(), '$5,000')
  assert.deepEqual(await page.getByTestId('networth-story').locator('p').allTextContents(), [
    'Your net worth is up $500 from Nov.',
    'What you own grew by $200 to $4,000, and what you owe came down by $300 to $5,000.',
    "That's the 3rd month in a row it went up.",
    'The biggest part of what you own is Retirement accounts (75%).',
    'The biggest part of what you owe is Auto loans (90%).',
    'For every $1 you own, you owe $1.25.',
  ])
  // Owe stayed above own the whole time, so there is no "Own passed owe" mark.
  assert.equal(await page.getByTestId('gap-crossing').count(), 0)
  const own = page.getByTestId('assets-list')
  assert.deepEqual(await own.locator('.networth-row').allTextContents(), ['Retirement accounts75%$3,000.00', 'Cash & savings25%$1,000.00'])
  assert.match(await page.getByTestId('liabilities-list').textContent(), /Auto loans90%\$4,500\.00/)
  await page.screenshot({ path: `${OUT}/63-networth.png`, fullPage: true })
})

await step('Other Financials: the own-and-owe gap chart shows each month on hover and by keyboard, with the table below', async () => {
  const chart = page.getByTestId('networth-chart')
  assert.equal(await chart.locator('.of-gap-dot.is-own').count(), 4)
  assert.equal(await chart.locator('.of-gap-dot.is-owe').count(), 4)
  assert.match(await chart.locator('svg').getAttribute('aria-label'), /own \$3,200 to \$4,000, owe \$5,700 to \$5,000; net worth from -\$2,500 to -\$1,000/)
  assert.equal(await chart.locator('.of-gap-fill.is-owe').count(), 3)
  const dots = chart.locator('.of-gap-dot.is-own')
  await chart.scrollIntoViewIfNeeded()
  const box = await dots.nth(1).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  const tip = page.getByTestId('networth-tooltip')
  await tip.getByText('Oct 2026').waitFor()
  assert.match(await tip.textContent(), /Own \$3,500 · Owe \$5,500Net worth -\$2,000Up \$500 from the month before/)
  await page.screenshot({ path: `${OUT}/64-networth-hover.png` })
  await page.mouse.move(5, 5)
  await chart.locator('svg').focus()
  await tip.getByText('Dec 2026').waitFor()
  await page.keyboard.press('ArrowLeft')
  await tip.getByText('Nov 2026').waitFor()
  // Month by month: newest first, with what you owned and owed and the change.
  const months = page.getByTestId('networth-months').locator('tbody tr')
  assert.equal(await months.count(), 4)
  assert.equal(await months.first().textContent(), 'Dec 2026$4,000$5,000-$1,000.00+$500.00')
  assert.equal(await months.last().textContent(), 'Sep 2026$3,200$5,700-$2,500.00')
})

await step('Savings & goals (Step 161, SG1): the headline, the strip, and a goals table with a row per goal', async () => {
  await financeTab('Goals', 'goals-tab')
  assert.equal(await page.getByTestId('sg-headline').textContent(), '$1,750 saved · 38% of your goals')
  assert.equal(await page.getByTestId('stat-goals-saved').textContent(), '$1,500 saved of $4,000')
  assert.match(await page.getByTestId('sg-savings').textContent(), /^In savings\$1,750\.252 accounts$/)
  assert.equal(await page.getByTestId('sg-goals').textContent(), 'Goals0 of 2 reached2 need a look')
  const rows = page.getByTestId('goal-row')
  assert.equal(await rows.count(), 2)
  const cushion = rows.filter({ hasText: 'Cushion' })
  assert.equal(await cushion.textContent(), 'CushionRainy Day$1,500 of $3,00006/01/2027behind · needs $250/moest. Jun 2027 · $100 a month in')
  assert.equal(await cushion.getByRole('progressbar').getAttribute('aria-valuenow'), '50')
  assert.match(await rows.filter({ hasText: 'Big trip' }).textContent(), /\$0 of \$1,000nothing going in yet/)
  // The savings accounts sit beside the goals table.
  const table = await page.getByTestId('goals-tab').boundingBox()
  const side = await page.getByTestId('savings-tab').boundingBox()
  assert.ok(side.x > table.x + table.width - 2, 'savings accounts to the right of the goals')
  await page.screenshot({ path: `${OUT}/65-goals.png`, fullPage: true })
})

await step('Debt (Step 162, DB1): its own page with the debt-free date, a payoff table, the chart and milestones', async () => {
  await financeTab('Debt', 'debt-tab')
  assert.match(await page.getByTestId('finance-updated').textContent(), /Live from "Test finances"/)
  // Step 162 (DB1): its own page: "Debt-free by …", a strip of four figures, one payoff table.
  assert.equal(await page.getByTestId('debt-headline').textContent(), 'Debt-free by Mar 2029')
  assert.equal(await page.getByTestId('stat-total-debt').textContent(), '$6,000.00')
  assert.equal(await page.getByTestId('stat-months').textContent(), '27')
  assert.equal(await page.getByTestId('stat-debt-free').textContent(), 'Mar 2029')
  assert.match(await page.getByTestId('debt-settings').textContent(), /^27 months · Strategy: Snowball · Extra payment: \$40\.00 a month/)
  // The falling balance, worked out from each loan's balance, rate and payment.
  assert.match(await page.getByTestId('payoff-chart').getByRole('img').getAttribute('aria-label'), /\$6,000 in Jan 2027, paid off in Oct 2028\. School loan gone Sep 2028/)
  assert.equal(await page.getByTestId('payoff-chart').locator('.of-payoff-bars span').count(), 22)
  const cards = page.getByTestId('debt-card')
  assert.deepEqual(await cards.locator('.of-name').allTextContents(), ['School loan', 'Car loan']) // priority order
  assert.equal(await cards.first().textContent(), '1School loanTest Bank · Student LoanPay this first4%$1,999.50$100.00incl. $40.00 extraSep 202821 months$99.75')
  // The balance chart and milestones sit beside the table.
  const table = await page.locator('.db-order').boundingBox()
  const chart = await page.getByTestId('payoff-chart').boundingBox()
  assert.ok(chart.x > table.x + table.width - 2, 'chart to the right of the payoff table')
  const milestones = page.getByTestId('milestone')
  assert.equal(await milestones.count(), 2)
  assert.match(await milestones.first().textContent(), /Sep 2028School loan paid off\$100\.00 a month moves to Car loan \(\$300\.00 a month in total\)/)
  assert.match(await milestones.last().textContent(), /Debt-free!/)
  await page.screenshot({ path: `${OUT}/60-debt.png`, fullPage: true })
})

await step('Savings & goals: the savings accounts (Step 81) are just the accounts and their balances, biggest first', async () => {
  await financeTab('Savings', 'savings-tab')
  assert.equal(await page.getByTestId('stat-total-savings').textContent(), '$1,750.25')
  const rows = page.getByTestId('savings-row')
  assert.equal(await rows.count(), 2)
  assert.equal(await rows.first().locator('.of-sv-name').textContent(), 'Rainy Dayfor Cushion')
  assert.equal(await rows.first().locator('.of-sv-bal').textContent(), '$1,500.00')
  assert.match(await rows.last().locator('.of-sv-name').textContent(), /^Vacation/)
  // Step 122: no fill bar; each row shows its share of savings instead.
  assert.equal(await page.locator('.of-sv-meter').count(), 0)
  assert.equal(await rows.first().locator('.of-sv-amount small').textContent(), '86% of savings')
  await page.screenshot({ path: `${OUT}/61-savings.png`, fullPage: true })
})

await step('Investments (Step 163, IN1): its own page: figures, one table of accounts with their holdings, and the mix', async () => {
  await financeTab('Investments', 'investments-tab')
  assert.equal(await page.getByTestId('in-headline').textContent(), '$1,301 invested')
  assert.equal(await page.getByTestId('stat-investments').textContent(), '$1,300.75')
  assert.equal(await page.getByTestId('stat-investments-added').textContent(), '+$300')
  const rows = page.getByTestId('investment-row')
  assert.equal(await rows.count(), 2)
  const ira = rows.filter({ hasText: 'Test IRA' })
  assert.match(await ira.textContent(), /^Test IRATest Broker · Roth IRA · updated 11\/02\/2026Max out yearly\+\$300\$1,200\.2592\.3%$/)
  // A balance not updated for more than 14 days is marked.
  assert.equal(await ira.locator('.of-inv-stale').textContent(), ' · updated 11/02/2026')
  // Every holding is listed under its account (no folding on a computer).
  const holdings = await page.getByTestId('holding').allTextContents()
  assert.deepEqual([...holdings].sort(), ['AAA Made-up Bond Fund0.15', 'BBB Made-up World Fund12.5', 'CCC Made-up Stock Fund3.25'])
  assert.equal(await page.getByTestId('in-mix').locator('li').count(), 2)
  const table = await page.getByTestId('investment-row').first().boundingBox()
  const mix = await page.getByTestId('in-mix').boundingBox()
  assert.ok(mix.x > table.x + table.width - 2, 'mix to the right of the table')
  await page.screenshot({ path: `${OUT}/67-investments.png`, fullPage: true })
})

await step('Card Guide (Steps 100, 165): a cheat sheet of the best card per purchase, with rates you can check and change', async () => {
  await nav('Card Guide')
  const sheet = page.getByTestId('which-sheet')
  await sheet.waitFor()
  // The made-up spreadsheet has two cards the app doesn't know, so every rate starts at 1% and ties go to the first card.
  assert.equal(await page.getByTestId('which-row').count(), 8)
  assert.match(await page.getByTestId('which-row').first().textContent(), /Groceries.*Rewards Card.*1%/)
  // Step 165 (CG1): the headline names the card to use this month; the navy card repeats it.
  assert.equal(await page.getByTestId('cg-headline').textContent(), 'Use the Rewards Card this month')
  assert.match(await page.getByTestId('which-month').textContent(), /Rewards Card.*Use it at least once in .+ to keep it active/)
  assert.match(await page.getByTestId('cg-strip').textContent(), /Card of the monthRewards Carduse once in .*Rewards balances.*Cards2in your wallet/)
  assert.equal(await page.getByTestId('which-quarter').count(), 0, 'the 5% categories are gone (Step 222)')
  assert.match(await page.getByTestId('which-cards').textContent(), /Plain Card.*Not a card the app knows/)
  assert.match(await page.getByTestId('which-checked').textContent(), /pre-filled/)
  // Change one rate: Plain Card earns 4% on groceries, so it becomes the best grocery card.
  await page.getByRole('button', { name: 'Edit rates for Plain Card' }).click()
  const editor = page.getByTestId('which-rates')
  await editor.getByLabel('Groceries rate for Plain Card').fill('4')
  await editor.getByRole('button', { name: 'Save Plain Card' }).click()
  await editor.getByRole('status').waitFor()
  await editor.getByRole('button', { name: 'All look right' }).click()
  await editor.waitFor({ state: 'detached' })
  const groceries = page.getByTestId('which-row').first()
  assert.match(await groceries.textContent(), /Plain Card.*4%/)
  assert.match(await page.getByTestId('which-checked').textContent(), /Rates last checked/)
  assert.match(await page.getByTestId('which-cards').textContent(), /Plain Card.*Your rates/)
  await page.screenshot({ path: `${OUT}/100-which-card.png`, fullPage: true })
  // Saved in the app: still there after a reload.
  await page.reload()
  await nav('Card Guide')
  assert.match(await page.getByTestId('which-row').first().textContent(), /Plain Card.*4%/)
  const saved = (await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))).cardRewards
  assert.deepEqual(saved.cards['plain card'].rates, { groceries: 4 })
  // Phone: a row on the Money hub; the page is one short list with a "Check your rates" button.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await phoneGo(page, 'Card Guide')
    await sheet.waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight * 1.5), 'about one screen')
    await page.screenshot({ path: `${OUT}/100b-which-card-phone.png`, fullPage: true })
    // Batch 3 (CW6): the phone Card Guide is three tabs; rates are on Cards, balances on Balances.
    await page.getByRole('tab', { name: 'Balances' }).click()
    await page.getByTestId('which-balances').waitFor()
    await page.getByRole('tab', { name: 'Cards' }).click()
    assert.match(await page.getByTestId('which-cards').textContent(), /Plain Card/)
    await page.screenshot({ path: `${OUT}/140-card-guide-phone-cards.png`, fullPage: true })
    await page.getByRole('button', { name: 'Check your rates' }).click()
    await page.getByTestId('which-rates').waitFor()
    await page.keyboard.press('Escape')
    await page.getByTestId('which-rates').waitFor({ state: 'detached' })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Money source (Step 101): Copy reads every tab once; on App the spreadsheet is no longer read and Refresh goes away', async () => {
  await openSettings('Money')
  const source = page.getByTestId('money-source')
  await source.waitFor()
  assert.equal(await source.getByRole('radio', { name: 'Spreadsheet' }).isChecked(), true)
  assert.match(await page.getByTestId('money-copy').textContent(), /Not copied yet/)
  // Copy: everything is read once more, and a panel lists what the app now holds.
  const before = fakeSheet.reads
  await page.getByTestId('money-copy').getByRole('button', { name: 'Copy' }).click()
  const result = page.getByTestId('money-copy-result')
  await result.waitFor()
  assert.ok(fakeSheet.reads > before, 'Copy read the spreadsheet')
  assert.match(await result.textContent(), /Transactions\d+.*Accounts\d+.*Cards2/)
  await page.screenshot({ path: `${OUT}/100c-money-copy.png` })
  await result.getByRole('button', { name: 'Done' }).click()
  assert.match(await page.getByTestId('money-copy').textContent(), /Last copied .*Copy again/)
  assert.ok((await stored()).budget.copiedAt, 'the copy time is saved')
  await page.getByTestId('money-held').getByRole('button', { name: 'Show' }).click()
  await page.getByTestId('money-held-list').getByRole('button', { name: 'Done' }).click()
  // Switch to App: saved with your settings (so it syncs), and the money pages stop offering Refresh.
  await source.getByText('App', { exact: true }).click()
  assert.equal((await stored()).settings.moneySource, 'app')
  await page.getByTestId('settings-pane-money').screenshot({ path: `${OUT}/100d-money-settings.png` })
  const reads = fakeSheet.reads
  await page.reload()
  await goTo('Budget')
  await page.getByTestId('budget-imported').getByText(/^Kept in the app · copied/).waitFor()
  await page.getByRole('button', { name: 'Import & sync' }).click()
  assert.equal(await page.getByRole('dialog').getByRole('button', { name: /Refresh now|Connect spreadsheet/ }).count(), 0)
  await page.keyboard.press('Escape')
  await goFinance()
  await page.getByTestId('networth-tab').waitFor()
  assert.equal(await page.getByRole('button', { name: /Refresh now/ }).count(), 0)
  assert.equal(await page.getByTestId('finance-disconnected').count(), 0)
  assert.equal(fakeSheet.reads, reads, 'nothing was read from the spreadsheet on App')
  // Back to Spreadsheet: reading starts again.
  await goTo('Settings')
  await source.getByText('Spreadsheet', { exact: true }).click()
  await goTo('Budget')
  await page.getByTestId('budget-imported').getByText(/^Live from/).waitFor()
})

await step('Transactions (Step 102): add with the keypad panel, change, sort, import a bank file, and bills add their payment on App', async () => {
  const txs = async () => (await stored()).budget.transactions
  await goTo('Transactions')
  // Step 157 (TR1): the headline is the month's money out and in; the long spreadsheet note is gone on a computer.
  assert.match(await page.getByTestId('tx-headline').textContent(), /^\w+: \$[\d,]+ out, \$[\d,]+ in$/)
  assert.equal(await page.getByTestId('tx-sheet-note').count(), 0)
  // Add one: amount, where, a category chip, an account.
  await page.getByRole('button', { name: '＋ Transaction' }).click()
  let form = page.getByTestId('tx-form')
  await form.getByLabel('Amount').fill('24.6')
  await form.getByLabel('Where or what').fill('Test Grocer')
  const chip = form.getByRole('group', { name: 'Most used' }).getByRole('button').first()
  const chipName = (await chip.textContent()).trim()
  await chip.click()
  const acct = await form.getByTestId('tx-account').locator('option').nth(1).getAttribute('value')
  assert.ok(acct, 'every account is in the list')
  await form.getByTestId('tx-account').selectOption(acct)
  await form.getByRole('button', { name: 'Save $24.60' }).click()
  await form.waitFor({ state: 'detached' })
  let t = (await txs()).find((x) => x.description === 'Test Grocer')
  assert.deepEqual({ amount: t.amount, origin: t.origin, category: t.category, account: t.account }, { amount: -24.6, origin: 'manual', category: chipName, account: acct })
  // Step 157 (TR1): a day ledger: each day has a label and its total; rows show place, category, account and amount.
  const table = page.getByTestId('tx-table')
  assert.ok((await table.getByTestId('tx-day').count()) >= 1)
  assert.match(await table.locator('.txl-day-head span').first().textContent(), /\w{3}, \w{3} \d+/)
  const row = page.getByTestId('tx-item').filter({ hasText: 'Test Grocer' })
  assert.match(await row.textContent(), new RegExp(`^TTest Grocer${chipName}${acct}-\\$24\\.60$`))
  // The side panel: the month in five figures, and the top places.
  assert.deepEqual(await page.getByTestId('tx-figures').locator('dt').allTextContents(), ['Money in', 'Spending', 'Money back', 'Bills', 'Kept'])
  const placeCount = await page.getByTestId('tx-places').locator('dt').count()
  assert.ok(placeCount >= 1 && placeCount <= 3, `${placeCount} top places`)
  // The month picker also offers All time; the arrows step back and forth.
  await page.getByRole('combobox', { name: 'Show month' }).selectOption('all')
  assert.match(await page.getByTestId('tx-headline').textContent(), /^All time: /)
  await page.getByRole('combobox', { name: 'Show month' }).selectOption(key(new Date()).slice(0, 7))
  // The Type filter hides it; Clear filters brings it back.
  await page.getByRole('combobox', { name: 'Type' }).selectOption('income')
  await row.waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await row.waitFor()
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption(chipName)
  await row.waitFor()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  // Change it: tap the row, new amount.
  await row.click()
  form = page.getByTestId('tx-form')
  await form.getByLabel('Amount').fill('30')
  await form.getByRole('button', { name: 'Save $30.00' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal((await txs()).find((x) => x.description === 'Test Grocer').amount, -30)
  // The same place again fills its category by itself; a new place needs one ("Sort them").
  await page.getByRole('button', { name: '＋ Transaction' }).click()
  form = page.getByTestId('tx-form')
  await form.getByLabel('Amount').fill('5')
  await form.getByLabel('Where or what').fill('Mystery Shop')
  await form.getByRole('button', { name: 'Save $5.00' }).click()
  await form.waitFor({ state: 'detached' })
  await page.getByTestId('tx-unsorted').click()
  // On a computer, sorting is its own view: the one being sorted, and the list of those waiting beside it.
  const sort = page.getByTestId('tx-sort')
  await page.getByRole('heading', { name: 'Sort by category' }).waitFor()
  await sort.getByRole('region', { name: 'Sort this one' }).getByText('Mystery Shop').waitFor()
  await sort.getByRole('button', { name: chipName, exact: true }).click()
  assert.equal((await txs()).find((x) => x.description === 'Mystery Shop').category, chipName)
  await sort.getByRole('button', { name: 'Undo last' }).click()
  assert.equal((await txs()).find((x) => x.description === 'Mystery Shop').category, '')
  // Key 1 picks the first category, which is the one used most.
  const firstName = (await sort.getByRole('group', { name: 'Category' }).getByRole('button').first().textContent()).slice(1)
  await page.keyboard.press('1')
  assert.equal((await txs()).find((x) => x.description === 'Mystery Shop').category, firstName)
  await page.screenshot({ path: `${OUT}/101c-transactions-sort.png` })
  await page.keyboard.press('Escape')
  await sort.waitFor({ state: 'detached' })
  // The quick-add row: a place used before brings its category and account; Enter adds it and empties the row.
  const quickAdd = page.getByTestId('tx-quick')
  await quickAdd.getByLabel('Quick add amount').fill('3.75')
  await quickAdd.getByLabel('Quick add where or what').fill('Test Grocer')
  await quickAdd.getByLabel('Quick add where or what').press('Enter')
  await page.getByText(/^Added \$3\.75 at Test Grocer, /).waitFor()
  assert.equal(await quickAdd.getByLabel('Quick add amount').inputValue(), '')
  const quickOne = (await txs()).find((x) => x.amount === -3.75)
  assert.deepEqual([quickOne.description, quickOne.category, quickOne.account, quickOne.type, quickOne.origin], ['Test Grocer', chipName, acct, 'expense', 'manual'])
  // "More" opens the full form with what was typed.
  await quickAdd.getByLabel('Quick add amount').fill('8')
  await quickAdd.getByLabel('Quick add where or what').fill('Half typed')
  await quickAdd.getByRole('button', { name: 'More' }).click()
  form = page.getByTestId('tx-form')
  assert.equal(await form.getByLabel('Amount').inputValue(), '8')
  assert.equal(await form.getByLabel('Where or what').inputValue(), 'Half typed')
  await page.keyboard.press('Escape')
  await form.waitFor({ state: 'detached' })
  await page.getByTestId('tx-item').filter({ hasText: '$3.75' }).click()
  await form.getByRole('button', { name: 'Delete' }).click()
  await form.getByRole('button', { name: 'Delete for sure' }).click()
  await form.waitFor({ state: 'detached' })
  // A spreadsheet read keeps what was added in the app.
  await page.reload()
  await goTo('Transactions')
  await page.getByTestId('tx-item').filter({ hasText: 'Mystery Shop' }).waitFor()
  assert.equal((await txs()).filter((x) => x.origin === 'manual').length, 2)
  // Bank file: one already in the app (skipped), one guessed, one without a category, one paycheck.
  const d = plus(0)
  const us = `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`
  const csv = `Posted Date,Description,Amount,Balance\n${us},Test Grocer,-30.00,100\n${us},TEST GROCER #12,-12.00,88\n${us},Unknown Place,-7.00,81\n${us},Payroll,900.00,981\n`
  await page.getByRole('button', { name: 'Import bank file' }).click()
  const bank = page.getByTestId('bank-import')
  await bank.getByLabel('Bank file').setInputFiles({ name: 'test-bank.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await bank.getByTestId('bank-file').getByText(/new layout/).waitFor()
  await bank.getByPlaceholder('e.g. Bank A').fill('Bank A')
  await bank.getByPlaceholder('e.g. Checking').fill('Checking')
  assert.match(await bank.getByTestId('bank-plan').textContent(), /New3Already in the app \(skipped\)1Category guessed1Need a category1/)
  await page.screenshot({ path: `${OUT}/101a-bank-import.png` })
  await bank.getByRole('button', { name: 'Add 3 transactions' }).click()
  await page.getByText('Added 3 transactions from Bank A.').waitFor()
  const fromBank = (await txs()).filter((x) => x.origin === 'bank')
  assert.deepEqual(fromBank.map((x) => [x.description, x.amount, x.category, x.account]), [
    ['TEST GROCER #12', -12, chipName, 'Checking'],
    ['Unknown Place', -7, '', 'Checking'],
    ['Payroll', 900, 'Income', 'Checking'],
  ])
  assert.equal(Object.keys((await stored()).budget.bankMaps).length, 1, 'the layout is remembered')
  // The same file again: the layout is remembered and nothing is new.
  await page.getByRole('button', { name: 'Import bank file' }).click()
  await bank.getByLabel('Bank file').setInputFiles({ name: 'test-bank.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await bank.getByTestId('bank-file').getByText(/looks like Bank A \(remembered\)/).waitFor()
  await bank.getByRole('button', { name: 'Nothing new to add' }).waitFor()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.screenshot({ path: `${OUT}/101b-transactions.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
  // Delete asks once more.
  for (const name of ['Mystery Shop', 'Unknown Place', 'TEST GROCER #12', 'Payroll', 'Test Grocer']) {
    await page.getByTestId('tx-item').filter({ hasText: name }).first().click()
    form = page.getByTestId('tx-form')
    await form.getByRole('button', { name: 'Delete' }).click()
    await form.getByRole('button', { name: 'Delete for sure' }).click()
    await form.waitFor({ state: 'detached' })
  }
  assert.equal((await txs()).filter((x) => x.origin !== 'sheet').length, 0)
  // + New → Transaction opens the same panel from any page.
  await goTo('Today')
  await page.locator('.sidenav').getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menu', { name: 'Add new' }).getByRole('menuitem', { name: /^Transaction/ }).click()
  await page.getByRole('dialog').getByRole('heading', { name: 'Add a transaction' }).waitFor()
  await page.keyboard.press('Escape')
  // On App, marking a bill paid adds its payment to Transactions; the note's Undo takes both back.
  await openSettings('Money')
  await page.getByTestId('money-source').getByText('App', { exact: true }).click()
  try {
  await goTo('Bills')
  await goView('All bills')
  // The first bill with an amount that is still to pay.
  const bills = (await stored()).bills
  const payButtons = page.getByRole('button', { name: /^Mark ".*" paid$/ })
  let billName = null
  for (const label of await payButtons.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))) {
    const name = label.slice(6, -6)
    if (bills.find((b) => b.name === name)?.amount > 0) {
      billName = name
      break
    }
  }
  assert.ok(billName, 'a bill to pay')
  const bill = bills.find((b) => b.name === billName)
  // Batch 1 (item 15): Mark paid opens a panel with the amount, date and account to check first.
  const yesterday = await page.evaluate(() => {
    const d = new Date()
    d.setDate(d.getDate() - 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
  const payFor = async () => {
    await page.getByRole('button', { name: `Mark "${billName}" paid`, exact: true }).first().click()
    const f = page.getByTestId('pay-bill-form')
    await f.waitFor()
    return f
  }
  let pay = await payFor()
  assert.equal(await pay.getByLabel('Amount paid').inputValue(), bill.amount.toFixed(2))
  // A part payment: recorded with its date and account, and the bill stays due for the rest.
  const part = Math.max(0.01, Math.round(bill.amount * 40) / 100)
  await pay.getByLabel('Amount paid').fill(part.toFixed(2))
  await pay.getByLabel('Paid on').fill(yesterday)
  await pay.getByLabel('Paid from').fill('Test Checking')
  await pay.getByTestId('pay-bill-part').waitFor()
  await page.screenshot({ path: `${OUT}/b1-pay-bill-panel.png` })
  await pay.getByRole('button', { name: /^Record / }).click()
  await pay.waitFor({ state: 'detached' })
  const toast = page.getByTestId('app-toast')
  await toast.getByText(`Part paid ${billName} · added to Transactions`).waitFor()
  t = (await txs()).find((x) => x.origin === 'bill')
  assert.deepEqual({ amount: t.amount, type: t.type, description: t.description, date: t.date, account: t.account }, { amount: -part, type: 'bill', description: billName, date: yesterday, account: 'Test Checking' })
  assert.match(t.id, /^bill-/)
  assert.equal((await storedBill(billName)).dueDate, bill.dueDate, 'a part payment leaves the bill due')
  // Paying the rest: the panel offers what's left and remembers the account; one transaction each.
  pay = await payFor()
  await pay.getByTestId('pay-bill-sofar').waitFor()
  assert.equal(Number(await pay.getByLabel('Amount paid').inputValue()), Math.round((bill.amount - part) * 100) / 100)
  assert.equal(await pay.getByLabel('Paid from').inputValue(), 'Test Checking')
  await pay.getByRole('button', { name: /^Record / }).click()
  await toast.getByText(`Paid ${billName} · added to Transactions`).waitFor()
  await page.screenshot({ path: `${OUT}/101d-bill-paid.png` })
  const billTx = (await txs()).filter((x) => x.origin === 'bill')
  assert.equal(billTx.length, 2)
  assert.equal(new Set(billTx.map((x) => x.id)).size, 2, 'no duplicate transactions')
  assert.equal(Math.round(billTx.reduce((n, x) => n + x.amount, 0) * 100) / 100, -bill.amount)
  // Undo takes each payment and its transaction back out.
  await toast.getByRole('button', { name: 'Undo' }).click()
  assert.equal((await txs()).filter((x) => x.origin === 'bill').length, 1)
  // The part payment is undone from History, which removes its transaction too.
  await goView('History')
  await page.getByRole('button', { name: `Undo payment for "${billName}"` }).first().click()
  await page.waitForFunction(() => !JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).budget.transactions.some((x) => x.origin === 'bill'))
  await goView('All bills')
  assert.equal((await storedBill(billName)).payments.length, bill.payments.length)
  } finally {
    await openSettings('Money')
    await page.getByTestId('money-source').getByText('Spreadsheet', { exact: true }).click()
  }
  // Phone: the quick expense panel from the center + button (Step 206).
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await phoneGo(page, 'Transactions')
    await phoneAdd(page, 'Expense')
    form = page.getByTestId('tx-form')
    const pad = form.getByRole('group', { name: 'Number pad' })
    for (const k of ['1', '2', '.', '5']) await pad.getByRole('button', { name: k, exact: true }).click()
    assert.equal(await form.getByTestId('tx-amount').textContent(), '$12.50')
    await pad.getByRole('button', { name: 'Delete last digit' }).click()
    assert.equal(await form.getByTestId('tx-amount').textContent(), '$12.00')
    assert.equal(await form.getByRole('radiogroup', { name: 'Kind' }).count(), 0, 'just an expense at first')
    assert.equal(await form.getByLabel('Date', { exact: true }).count(), 0)
    await page.screenshot({ path: `${OUT}/101c-keypad-phone.png` })
    await form.getByRole('button', { name: 'More options' }).click()
    await form.getByRole('radiogroup', { name: 'Kind' }).waitFor()
    await form.getByLabel('Date', { exact: true }).waitFor()
    assert.equal(await form.getByTestId('tx-amount').textContent(), '$12.00', 'the amount is kept')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
    await discardForm()
    await form.waitFor({ state: 'detached' })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Money totals (Step 180): bank files count moves and paid bills once, and every page shows the same net worth', async () => {
  const own = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`money totals: ${e.message}`))
  try {
    await p.goto(URL)
    const day = (n) => plus(-n)
    const account = (id, name, group, balance) => ({ id, name, group, balance, updatedOn: day(0) })
    await p.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), {
      version: 35,
      settings: { name: 'Test', moneySource: 'app' },
      tasks: [],
      budget: {
        accounts: { totals: [], cardOfMonth: null, list: [account('a', 'Test Checking', 'cash', 5000), account('b', 'Test Savings', 'cash', 2000), account('c', 'Test Card', 'cards', 750)] },
        transactions: [{ id: 'bill-p1', origin: 'bill', type: 'bill', amount: -120, date: day(3), description: 'Electric', category: 'Utilities', account: 'Test Checking' }],
      },
    })
    await p.reload()
    await p.locator('.nav-item').first().waitFor()
    const money = () => p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).budget.transactions)
    // Every page: no check-in has been saved, and they all add up the accounts.
    await p.getByText('$6,250').first().waitFor()
    await nav('Overview', p)
    await p.getByText('$6,250').first().waitFor()
    await nav('Net worth & accounts', p)
    assert.equal(await p.getByTestId('nw-headline').textContent(), 'Net worth $6,250')
    await nav('Transactions', p)
    const pickFile = async (accountName, rows) => {
      await p.getByRole('button', { name: 'Import bank file' }).click()
      const form = p.getByTestId('bank-import')
      await form.getByLabel('Bank file').setInputFiles({ name: 'test.csv', mimeType: 'text/csv', buffer: Buffer.from(`Date,Description,Amount\n${rows.join('\n')}\n`) })
      await form.getByPlaceholder('e.g. Checking').fill(accountName)
      return form
    }
    let form = await pickFile('Test Checking', [`${day(4)},ACME PAYROLL,3000`, `${day(3)},CARD AUTOPAY,-500`, `${day(2)},TO SAVINGS,-1000`, `${day(1)},CITY ELEC CO 88,-120`])
    const matches = form.getByTestId('bank-matches')
    await matches.getByText(/Your payment of Electric on/).waitFor()
    assert.equal(await matches.getByRole('checkbox').count(), 3)
    // Unticking makes it ordinary; ticking brings the match back.
    await matches.getByRole('checkbox').last().uncheck()
    await form.getByRole('button', { name: 'Add 4 transactions' }).waitFor()
    await matches.getByRole('checkbox').last().check()
    await p.screenshot({ path: `${OUT}/180a-bank-matches.png` })
    await form.getByRole('button', { name: 'Add 3 transactions' }).click()
    await p.getByText(/Added 3 transactions from your bank file\. Linked 1 bill payment\./).waitFor()
    form = await pickFile('Test Card', [`${day(4)},CORNER GROCER,-500`, `${day(2)},PAYMENT THANK YOU,500`])
    await p.setViewportSize({ width: 390, height: 844 })
    await form.getByText(/Moved from Test Checking/).waitFor()
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
    await p.screenshot({ path: `${OUT}/180b-bank-matches-phone.png` })
    await p.setViewportSize({ width: 1280, height: 900 })
    await form.getByRole('button', { name: 'Add 2 transactions' }).click()
    await form.waitFor({ state: 'detached' })
    const list = await money()
    const sum = (test) => list.filter(test).reduce((n, t) => n + t.amount, 0)
    assert.equal(sum((t) => t.type === 'income'), 3000)
    assert.equal(sum((t) => t.type === 'expense' || t.type === 'bill'), -620)
    assert.equal(list.filter((t) => t.type === 'transfer').length, 3)
  } finally {
    await own.close()
  }
})

await step('Store rules retired (Batch 1, item 14): no Store rules button, saving spending makes no rule, saved rules are kept', async () => {
  const before = (await stored()).budget.storeRules ?? []
  await goTo('Transactions')
  assert.equal(await page.getByRole('button', { name: 'Store rules' }).count(), 0)
  await page.getByRole('button', { name: '＋ Transaction' }).click()
  const form = page.getByTestId('tx-form')
  await form.getByLabel('Amount').fill('7')
  await form.getByLabel('Where or what').fill('Corner Bakery')
  await form.getByRole('group', { name: 'Most used' }).getByRole('button').first().click()
  await form.getByRole('button', { name: 'Save $7.00' }).click()
  await form.waitFor({ state: 'detached' })
  assert.deepEqual((await stored()).budget.storeRules ?? [], before, 'no new rule, old ones kept')
  await page.getByTestId('tx-item').filter({ hasText: 'Corner Bakery' }).first().click()
  await page.getByTestId('tx-form').getByRole('button', { name: 'Delete' }).click()
  await page.getByTestId('tx-form').getByRole('button', { name: 'Delete for sure' }).click()
  await page.getByTestId('tx-form').waitFor({ state: 'detached' })
})

await step('Trip spending (Step 129): spending during a trip is suggested, added or set aside, the form links it, and the card shows what was spent', async () => {
  const trips = async () => (await stored()).travel.trips
  const addTx = async (amount, what, trip = null) => {
    await page.getByRole('button', { name: '＋ Transaction' }).click()
    const form = page.getByTestId('tx-form')
    await form.getByLabel('Amount').fill(String(amount))
    await form.getByLabel('Where or what').fill(what)
    if (trip) await form.getByTestId('tx-trip').selectOption({ label: trip })
    await form.getByRole('button', { name: `Save $${amount}.00` }).click()
    await form.waitFor({ state: 'detached' })
  }
  // A trip that's on now, with a budget.
  await goTravel()
  await page.getByRole('button', { name: 'Add trip' }).click()
  const tf = page.getByTestId('trip-form')
  await tf.getByLabel('Trip name').fill('Test Spend Trip')
  await tf.getByLabel('Status').selectOption('booked')
  await tf.getByRole('button', { name: 'Add trip' }).click()
  await tf.waitFor({ state: 'detached' })
  await page.getByLabel('End date').fill(plus(2))
  await page.getByLabel('Start date').fill(plus(-2))
  await page.getByRole('tab', { name: 'Costs' }).click()
  await page.getByLabel('Trip budget').fill('500')
  await page.getByLabel('Trip budget').blur()
  await page.getByRole('button', { name: '‹ Back to Travel' }).click()
  // Spending today: one picked on the form, two left for the trip to suggest.
  await goTo('Transactions')
  await addTx(30, 'Test Pier Grill')
  await addTx(5, 'Test Snack Stand')
  await addTx(20, 'Test Taxi', 'Test Spend Trip')
  await goTravel()
  const card = tripCard('Test Spend Trip')
  const box = card.getByTestId('trip-spending')
  await box.waitFor()
  assert.equal(await box.getByTestId('trip-spent').textContent(), '$20.00')
  await box.getByRole('button', { name: 'Add Test Pier Grill to Test Spend Trip' }).click()
  await box.getByRole('button', { name: 'Test Snack Stand is not for Test Spend Trip' }).click()
  await box.getByRole('button', { name: 'Test Snack Stand is not for Test Spend Trip' }).waitFor({ state: 'detached' })
  assert.equal(await box.getByTestId('trip-spent').textContent(), '$50.00')
  assert.match(await box.locator('.cost-head').textContent(), /Spent so far \$50\.00 of \$500\.00 budget · 2 transactions\$450\.00 left/)
  let t = (await trips()).find((x) => x.name === 'Test Spend Trip')
  assert.deepEqual([t.spending.linked.length, t.spending.dismissed.length], [2, 1])
  await page.screenshot({ path: `${OUT}/trip-spending.png` })
  // Changing a linked transaction keeps it on the trip; the form shows its trip.
  await goTo('Transactions')
  await page.getByTestId('tx-item').filter({ hasText: 'Test Taxi' }).first().click()
  let form = page.getByTestId('tx-form')
  assert.equal(await form.getByTestId('tx-trip').locator('option:checked').textContent(), 'Test Spend Trip')
  await form.getByLabel('Amount').fill('25')
  await form.getByRole('button', { name: /^Save/ }).click()
  await form.waitFor({ state: 'detached' })
  await goTravel()
  assert.equal(await tripCard('Test Spend Trip').getByTestId('trip-spent').textContent(), '$55.00')
  // Clean up: the trip and the three transactions.
  await tripCard('Test Spend Trip').getByRole('button', { name: 'Edit trip Test Spend Trip' }).click()
  await page.getByTestId('trip-form').getByRole('button', { name: 'Delete trip' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await tripCard('Test Spend Trip').waitFor({ state: 'detached' })
  await goTo('Transactions')
  for (const name of ['Test Pier Grill', 'Test Snack Stand', 'Test Taxi']) {
    await page.getByTestId('tx-item').filter({ hasText: name }).first().click()
    await page.getByTestId('tx-form').getByRole('button', { name: 'Delete' }).click()
    await page.getByTestId('tx-form').getByRole('button', { name: 'Delete for sure' }).click()
    await page.getByTestId('tx-form').waitFor({ state: 'detached' })
  }
})

await step('Accounts (Step 103): on App, add and change an account, check in every balance at once, net worth recorded, close an account', async () => {
  const budget = async () => (await stored()).budget
  await openSettings('Money')
  await page.getByTestId('money-source').getByText('App', { exact: true }).click()
  try {
    await goFinance()
    await financeTab('Accounts', 'accounts-tab')
    await page.getByTestId('balances-bar').waitFor()
    // Add one.
    await page.getByRole('button', { name: '＋ Account' }).click()
    let form = page.getByTestId('account-form')
    await form.getByPlaceholder('e.g. Checking').fill('Test Vault')
    await form.getByPlaceholder('e.g. Bank A').fill('Bank T')
    await form.getByPlaceholder('0').fill('500')
    await form.getByRole('button', { name: 'Add account' }).click()
    await form.waitFor({ state: 'detached' })
    let acct = (await budget()).accounts.list.find((a) => a.name === 'Test Vault')
    assert.deepEqual({ group: acct.group, balance: acct.balance, institution: acct.institution }, { group: 'cash', balance: 500, institution: 'Bank T' })
    // A name that's taken is refused.
    await page.getByRole('button', { name: '＋ Account' }).click()
    await form.getByPlaceholder('e.g. Checking').fill('test vault')
    await form.getByRole('button', { name: 'Add account' }).click()
    await form.getByRole('alert').getByText(/already have an account/).waitFor()
    await discardForm()
    // Change it from its row.
    await page.getByRole('button', { name: 'Change Test Vault' }).click()
    form = page.getByTestId('account-form')
    await form.getByPlaceholder('0').fill('600')
    await form.getByRole('button', { name: 'Save' }).click()
    await form.waitFor({ state: 'detached' })
    assert.equal((await budget()).accounts.list.find((a) => a.name === 'Test Vault').balance, 600)
    // Step 188: overdrawn, from the form's tick box, and back.
    for (const balance of [-600, 600]) {
      await page.getByRole('button', { name: 'Change Test Vault' }).click()
      await form.getByLabel('Overdrawn (below zero)').click()
      if (balance < 0) await page.screenshot({ path: `${OUT}/102a1-account-form.png` })
      await form.getByRole('button', { name: 'Save' }).click()
      await form.waitFor({ state: 'detached' })
      assert.equal((await budget()).accounts.list.find((a) => a.name === 'Test Vault').balance, balance)
    }
    // Batch 2 (item 1): a card's rewards are typed by hand on App.
    const cardAcct = (await budget()).accounts.list.find((a) => a.group === 'cards' && !a.closed)
    if (cardAcct) {
      await page.getByRole('button', { name: `Change ${cardAcct.name}`, exact: true }).click()
      form = page.getByTestId('account-form')
      const rw = form.getByTestId('account-rewards')
      await rw.getByLabel('Rewards kind').selectOption('Cash back')
      await rw.getByLabel('Rewards balance').fill('42.10')
      await form.getByRole('button', { name: 'Save' }).click()
      await form.waitFor({ state: 'detached' })
      const typed = (await budget()).moneyPlans.rewards[cardAcct.name.trim().toLowerCase()]
      assert.deepEqual([typed.type, typed.balance], ['Cash back', 42.1])
      await page.getByRole('button', { name: `Change ${cardAcct.name}`, exact: true }).click()
      assert.equal(await form.getByTestId('account-rewards').getByLabel('Rewards balance').inputValue(), '42.10')
      await page.keyboard.press('Escape')
      await form.waitFor({ state: 'detached' })
    } else console.log('  (no card account in the test data: rewards form not checked)')
    // The check-in: every open account, net worth updates as you type, one save records the month.
    await page.getByTestId('balances-bar').getByRole('button', { name: 'Check in' }).click()
    const panel = page.getByTestId('checkin')
    const rows = panel.getByTestId('checkin-row')
    const open = (await budget()).accounts.list.filter((a) => !a.closed)
    assert.equal(await rows.count(), open.length)
    const netBefore = await panel.getByTestId('checkin-net').textContent()
    await panel.getByLabel('Test Vault balance').fill('650')
    assert.notEqual(await panel.getByTestId('checkin-net').textContent(), netBefore, 'net worth updates as you type')
    // Step 188: a balance can be below zero, typed or with the ± button.
    const minus = panel.getByRole('button', { name: 'Test Vault is overdrawn' })
    await minus.click()
    assert.equal(await panel.getByLabel('Test Vault balance').inputValue(), '-650')
    await page.screenshot({ path: `${OUT}/102a2-overdrawn.png` })
    await minus.click()
    await rows.first().getByRole('button', { name: 'Same' }).click()
    assert.match(await panel.getByTestId('checkin-progress').textContent(), /^2 of \d+ updated/)
    await page.screenshot({ path: `${OUT}/102a-check-in.png` })
    await panel.getByRole('button', { name: /^Save \w+ check-in$/ }).click()
    await panel.waitFor({ state: 'detached' })
    const b = await budget()
    const today = plus(0)
    assert.equal(b.accounts.list.find((a) => a.name === 'Test Vault').balance, 650)
    assert.ok(b.accounts.list.filter((a) => !a.closed).every((a) => a.updatedOn === today), 'every open account counts as checked today')
    const last = b.netWorth.history.at(-1)
    assert.equal(last.checkIn, today)
    assert.equal(last.netWorth, b.netWorth.netWorth)
    assert.equal(await page.getByTestId('balances-stale').count(), 0, 'no reminder right after a check-in')
    await page.setViewportSize({ width: 1280, height: 1000 })
    await page.screenshot({ path: `${OUT}/102b-accounts.png` })
    await page.setViewportSize({ width: 1280, height: 820 })
    // Close it: hidden from the list, kept in saved data.
    await page.getByRole('button', { name: 'Change Test Vault' }).click()
    form = page.getByTestId('account-form')
    await form.getByRole('button', { name: 'Close account' }).click()
    await form.getByRole('button', { name: 'Close it for sure' }).click()
    await form.waitFor({ state: 'detached' })
    assert.equal(await page.getByRole('button', { name: 'Change Test Vault' }).count(), 0)
    assert.equal((await budget()).accounts.list.find((a) => a.name === 'Test Vault').closed, true)
    // Phone: the check-in fits the screen.
    await page.setViewportSize({ width: 390, height: 844 })
    try {
      await financeTab('Accounts', 'accounts-tab')
      await page.getByTestId('balances-bar').getByRole('button', { name: 'Check in' }).click()
      await page.getByTestId('checkin').waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
      await page.screenshot({ path: `${OUT}/102c-check-in-phone.png` })
      await page.keyboard.press('Escape')
    } finally {
      await page.setViewportSize({ width: 1280, height: 820 })
    }
  } finally {
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await openSettings('Money')
    await page.getByTestId('money-source').getByText('Spreadsheet', { exact: true }).click()
  }
})

await step('Goals, debt and investments (Step 104): on App, goals follow accounts, a payoff plan with order and extra, holdings, and the card rotation', async () => {
  const plans = async () => (await stored()).budget.moneyPlans
  await openSettings('Money')
  await page.getByTestId('money-source').getByText('App', { exact: true }).click()
  try {
    await goFinance()
    // Goals: one that follows Test Savings, one with money added by hand.
    await financeTab('Goals', 'goals-tab')
    await page.getByRole('button', { name: '＋ Goal', exact: true }).click()
    let form = page.getByTestId('goal-form')
    await form.getByPlaceholder('e.g. Emergency fund').fill('Test Rainy Day')
    await form.getByLabel('Target').fill('2000')
    await form.getByLabel('Counts money in').selectOption({ label: 'Test Savings ($1,000)' })
    await form.getByLabel('You plan to add each month').fill('100')
    assert.equal(await form.getByTestId('goal-need').count(), 0, 'no date, no "you need" line')
    const inAYear = `${Number(thisMonthKey.slice(0, 4)) + 1}${thisMonthKey.slice(4)}`
    await form.getByLabel('By (optional)').fill(inAYear)
    await form.getByTestId('goal-need').getByText('$84 a month').waitFor() // $1,000 to go over 12 months
    await form.getByRole('button', { name: 'Add goal' }).click()
    await form.waitFor({ state: 'detached' })
    const savingsId = (await stored()).budget.accounts.list.find((a) => a.name === 'Test Savings').id
    let g = (await plans()).goals.find((x) => x.name === 'Test Rainy Day')
    assert.deepEqual([g.accountId, g.target, g.targetMonth, g.monthly], [savingsId, 2000, inAYear, 100])
    // Step 121: switching to Spreadsheet and reading it again keeps the account's id, so the goal stays linked.
    await openSettings('Money')
    await page.getByTestId('money-source').getByText('Spreadsheet', { exact: true }).click()
    await goFinance()
    await page.getByRole('button', { name: 'Refresh now' }).click()
    await page.getByRole('button', { name: 'Refresh now' }).waitFor()
    await page.waitForTimeout(400)
    assert.equal((await stored()).budget.accounts.list.find((a) => a.name === 'Test Savings').id, savingsId, 'the account keeps its id')
    await openSettings('Money')
    await page.getByTestId('money-source').getByText('App', { exact: true }).click()
    await goFinance()
    await financeTab('Goals', 'goals-tab')
    g = (await plans()).goals.find((x) => x.name === 'Test Rainy Day')
    assert.equal(g.accountId, savingsId, 'the goal is still linked')
    await page.getByTestId('goal-row').filter({ hasText: 'on track' }).getByRole('button', { name: 'Change Test Rainy Day' }).waitFor()
    await page.getByRole('button', { name: '＋ Goal', exact: true }).click()
    await form.getByPlaceholder('e.g. Emergency fund').fill('Test Gadget')
    await form.getByLabel('Target').fill('300')
    await form.getByRole('button', { name: 'Add goal' }).click()
    await form.waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Add money to Test Gadget' }).click()
    const add = page.getByTestId('add-money')
    await add.getByLabel('Amount').fill('120')
    await add.getByRole('button', { name: 'Add $120' }).click()
    await add.waitFor({ state: 'detached' })
    assert.equal((await plans()).goals.find((x) => x.name === 'Test Gadget').saved, 120)
    await page.screenshot({ path: `${OUT}/104a-goals.png` })
    await page.getByRole('button', { name: 'Change Test Gadget' }).click()
    await form.getByRole('button', { name: 'Delete goal' }).click()
    await form.getByRole('button', { name: 'Delete goal for sure' }).click()
    await form.waitFor({ state: 'detached' })
    assert.equal((await plans()).goals.some((x) => x.name === 'Test Gadget'), false)

    // Debt (Step 107): its own list copied from the Debt Payoff Planner. Cards never show, loan
    // groups stay separate, and the auto loan is paid last.
    await financeTab('Debt', 'debt-tab')
    await page.getByTestId('debt-plan').waitFor()
    const debtNames = async () => page.getByTestId('debt-card').locator('.of-name').allTextContents()
    assert.deepEqual((await debtNames()).sort(), ['Car loan', 'School loan'], 'cards are not debts here')
    await page.getByRole('button', { name: 'Change School loan' }).click()
    let df = page.getByTestId('debt-form')
    await df.getByLabel('Still owed').fill('1500')
    await df.getByRole('button', { name: 'Save' }).click()
    await df.waitFor({ state: 'detached' })
    assert.equal((await plans()).debt.loans.find((l) => l.name === 'School loan').balance, 1500)
    await page.getByTestId('debt-add').click()
    df = page.getByTestId('debt-form')
    await df.getByLabel('Name').fill('Test Group B')
    await df.getByLabel('Lender').fill('Test Bank')
    await df.getByLabel('Still owed').fill('2500')
    await df.getByLabel('Interest rate (APR %)').fill('5')
    await df.getByLabel('Minimum a month').fill('30')
    await df.getByRole('button', { name: 'Add debt' }).click()
    await df.waitFor({ state: 'detached' })
    assert.equal(await page.getByTestId('debt-missing').count(), 0)
    const before = await page.getByTestId('stat-debt-free').textContent()
    assert.match(before, /^[A-Z][a-z]{2} \d{4}$/)
    await page.getByLabel('Extra each month, dollars').fill('100')
    await page.getByLabel('Extra each month, dollars').press('Enter')
    await page.getByTestId('debt-saves').getByText(/^Saves \$\d+ interest · \d+ months? sooner$/).waitFor()
    assert.notEqual(await page.getByTestId('stat-debt-free').textContent(), before, 'paying extra brings the date closer')
    assert.equal((await plans()).debt.extra, 100)
    // Highest interest first (the 5% group), with no order switch; the car loan (9.5%) is paid last.
    assert.equal(await page.getByTestId('debt-plan').getByRole('button', { name: 'Smallest first' }).count(), 0)
    await page.getByTestId('debt-order-rule').getByText(/highest interest first/i).waitFor()
    await page.getByTestId('debt-card').first().getByText('Test Group B').waitFor()
    // Step 122: the Milestones card works on App too: each loan as it's paid off, ending Debt-free.
    const ms = page.getByTestId('milestone')
    assert.equal(await ms.count(), await page.getByTestId('debt-card').count())
    assert.match(await ms.first().textContent(), /Test Group B paid off.* a month moves to /)
    assert.match(await ms.last().textContent(), /Debt-free!/)
    assert.equal((await debtNames()).at(-1), 'Car loan')
    await page.setViewportSize({ width: 1280, height: 1000 })
    await page.screenshot({ path: `${OUT}/104b-debt.png` })
    await page.setViewportSize({ width: 1280, height: 820 })

    // Investments: add a holding to Test Roth.
    await financeTab('Investments', 'investments-tab')
    await page.getByRole('button', { name: 'Add holding to Test Roth' }).click()
    const hf = page.getByTestId('holding-form')
    await hf.getByLabel('Ticker').fill('tstx')
    await hf.getByLabel('Shares').fill('3')
    await hf.getByLabel('Fund name').fill('Test Index Fund')
    await hf.getByRole('button', { name: 'Add holding' }).click()
    await hf.waitFor({ state: 'detached' })
    await page.getByTestId('holding').filter({ hasText: 'TSTX' }).waitFor()
    const h = (await plans()).holdings.find((x) => x.ticker === 'TSTX')
    assert.equal(h.shares, 3)

    // Which card?: this month's card comes from the rotation.
    await nav('Card Guide')
    await page.getByTestId('rotation').getByLabel(`${new Date().toLocaleDateString('en-US', { month: 'short' })} card`).selectOption('Test Plain Card')
    await page.getByTestId('cg-headline').getByText('Use the Test Plain Card this month').waitFor()
    assert.equal((await plans()).rotation[String(new Date().getMonth() + 1)], 'Test Plain Card')
    // Batch 3 (CW6): on App you type every card's rewards balance in one place.
    await page.getByRole('button', { name: 'Rewards balances' }).click()
    const rw = page.getByTestId('cg-rewards-form')
    await rw.getByLabel('Rewards balance for Test Plain Card').fill('12.5')
    await rw.getByRole('button', { name: 'Save balances' }).click()
    await rw.waitFor({ state: 'detached' })
    assert.equal((await plans()).rewards['test plain card'].balance, 12.5)
    await page.getByTestId('which-balance').filter({ hasText: 'Test Plain Card' }).getByText('$12.50').waitFor()
    await page.screenshot({ path: `${OUT}/140-card-guide.png`, fullPage: true })
    // Phone: the rotation fits with no sideways scroll.
    await page.setViewportSize({ width: 390, height: 844 })
    try {
      await page.locator('.tab-bar').waitFor() // the phone layout has replaced the computer one
      await page.getByRole('tab', { name: 'Cards' }).click() // Batch 3: the rotation is on the Cards tab
      await page.getByTestId('rotation').waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
      await page.getByTestId('rotation').scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${OUT}/104c-rotation-phone.png` })
    } finally {
      await page.setViewportSize({ width: 1280, height: 820 })
    }
  } finally {
    await page.keyboard.press('Escape')
    await openSettings('Money')
    await page.getByTestId('money-source').getByText('Spreadsheet', { exact: true }).click()
  }
})

await step('Monthly Report on App (Step 105): worked out from transactions, a check card against the spreadsheet copy, written insights and the Year view', async () => {
  const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const longName = `${LONG[Number(thisMonthKey.slice(5)) - 1]} ${thisMonthKey.slice(0, 4)}`
  const saved = fakeSheet.reportRows.map((r) => [...r])
  const dollars = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  try {
    // Make the spreadsheet's report about this month, with the same totals as its own transactions.
    const mine = (await stored()).budget.transactions.filter((t) => t.date.startsWith(thisMonthKey) && t.origin === 'sheet')
    const inc = mine.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0)
    const sp = -mine.filter((t) => t.type === 'expense' || t.type === 'bill').reduce((a, t) => a + t.amount, 0)
    const groceries = -mine.filter((t) => t.category === 'Groceries' && t.type !== 'income').reduce((a, t) => a + t.amount, 0)
    fakeSheet.reportRows[0][1] = `MONTHLY FINANCIAL REPORT — ${longName.toUpperCase()}`
    fakeSheet.reportRows[5] = ['', 'Paychecks', dollars(inc), '', '']
    fakeSheet.reportRows[6] = ['', 'Total income', dollars(inc), '', '']
    fakeSheet.reportRows[10] = ['', 'Total spending', dollars(sp), '']
    fakeSheet.reportRows[14] = ['', 'Groceries', dollars(groceries), '$200', 'On Track']
    fakeSheet.reportRows[15] = ['', 'All categories', dollars(sp), '$400', 'On Track']
    fakeSheet.reportRows[19] = ['', 'Net cash flow (income − spending)', dollars(inc - sp)]
    fakeSheet.reportRows[20] = ['', 'Savings rate', `${(((inc - sp) / inc) * 100).toFixed(1)}%`]
    await openSettings('Money')
    await page.getByTestId('money-copy').getByRole('button', { name: /^Copy/ }).click()
    await page.getByTestId('money-copy-result').getByRole('button', { name: 'Done' }).click()
    await page.getByTestId('money-source').getByText('App', { exact: true }).click()
    // Step 207: with money kept in the app, copying again asks first.
    await page.getByTestId('money-copy').getByRole('button', { name: 'Copy again' }).click()
    await page.getByRole('dialog', { name: 'Copy from your spreadsheet again?' }).getByRole('button', { name: 'Cancel' }).click()
    assert.equal(await page.getByTestId('money-copy-result').count(), 0)

    // Add one transaction in the app, so it's only in the app.
    await goTo('Transactions')
    await page.getByRole('button', { name: '＋ Transaction' }).click()
    const form = page.getByTestId('tx-form')
    await form.getByLabel('Amount').fill('25')
    await form.getByLabel('Where or what').fill('Test Cafe')
    await form.getByRole('group', { name: 'Most used' }).getByRole('button').first().click()
    await form.getByRole('button', { name: 'Save $25.00' }).click()
    await form.waitFor({ state: 'detached' })

    await nav('Monthly Report')
    await page.getByTestId('report-headline').filter({ hasText: new RegExp(`^${longName.split(' ')[0]}: you (kept|were)`) }).waitFor()
    assert.equal(await page.getByTestId('report-updated').textContent(), 'Worked out from your transactions')
    assert.equal(await page.getByRole('button', { name: 'Refresh now' }).count(), 0)
    assert.match(await page.getByTestId('stat-report-spending').textContent(), new RegExp(`^Went out${dollars(sp + 25).replace('$', '\\$')}`))
    // The check card: "Went out" differs by the $25 only in the app; "Came in" matches.
    const check = page.getByTestId('report-check')
    await check.waitFor()
    const rows = await check.getByTestId('report-check-row').allTextContents()
    assert.ok(rows.some((r) => r.startsWith('Came in') && r.endsWith('✓')), rows.join(' | '))
    assert.ok(rows.some((r) => r.startsWith('Went out') && r.endsWith('≠')), rows.join(' | '))
    assert.match(await check.getByTestId('report-check-why').textContent(), /\$25 apart: 1 transaction is only in the app/)
    await page.screenshot({ path: `${OUT}/105a-report-check.png` })
    await check.getByTestId('report-check-why').click()
    await page.getByTestId('report-check-list').getByText('Test Cafe').waitFor()
    await page.keyboard.press('Escape')
    // Insights are written from the transactions.
    const insights = await page.getByLabel('Worth knowing').locator('li').allTextContents()
    assert.ok(insights.length >= 2 && insights.length <= 5, insights.join(' | '))
    assert.ok(insights.some((x) => /^You kept \$|^You spent \$/.test(x)), insights.join(' | '))
    assert.ok(insights.some((x) => x.startsWith('Biggest single purchase:')), insights.join(' | '))
    // The arrows: last month (no transactions there) and back; no later month than this one.
    assert.equal(await page.getByRole('button', { name: 'Later month' }).isDisabled(), true)
    await page.getByRole('button', { name: 'Earlier month' }).click()
    // Last month has nothing in this made-up data, so it says so and offers to go back.
    await page.getByTestId('report-empty').getByRole('button', { name: `Go to ${longName}` }).click()
    await page.getByTestId('report-check').waitFor()

    // The Year view, worked out from transactions.
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Year' }).click()
    await page.getByTestId('report-headline').filter({ hasText: new RegExp(`^(${thisMonthKey.slice(0, 4)}: you|Year summary: ${thisMonthKey.slice(0, 4)})`) }).waitFor()
    await page.getByTestId('year-chart').waitFor()
    assert.match(await page.getByTestId('year-from').textContent(), /^Worked out from your transactions\./)
    await page.screenshot({ path: `${OUT}/105b-report-year.png` })
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Month' }).click()

    // Phone: the check card fits with no sideways scroll.
    await page.setViewportSize({ width: 390, height: 844 })
    try {
      assert.equal(await page.getByTestId('report-check').count(), 0, 'Step 215: the comparison is in the full report')
      await page.getByTestId('report-phone-full').click()
      await page.getByTestId('report-full').getByTestId('report-check').scrollIntoViewIfNeeded()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
      await page.screenshot({ path: `${OUT}/105c-report-phone.png` })
      await page.keyboard.press('Escape')
      await page.getByRole('dialog').waitFor({ state: 'detached' })
    } finally {
      await page.setViewportSize({ width: 1280, height: 820 })
    }

  } finally {
    await page.keyboard.press('Escape')
    // Tidy up: delete the added transaction.
    await goTo('Transactions')
    const cafe = page.getByTestId('tx-item').filter({ hasText: 'Test Cafe' })
    if (await cafe.count()) {
      await cafe.click()
      const form = page.getByTestId('tx-form')
      await form.getByRole('button', { name: 'Delete' }).click()
      await form.getByRole('button', { name: 'Delete for sure' }).click()
      await form.waitFor({ state: 'detached' })
    }
    fakeSheet.reportRows.splice(0, fakeSheet.reportRows.length, ...saved)
    await openSettings('Money')
    await page.getByTestId('money-source').getByText('Spreadsheet', { exact: true }).click()
    await nav('Monthly Report')
    await page.getByRole('button', { name: 'Refresh now' }).click()
    await page.getByTestId('report-headline').filter({ hasText: /^March: you kept/ }).waitFor()
  }
})

await step('Switch off the spreadsheet (Step 106): a backup goes to Drive first, then App only; Back up now removes the oldest; restore from Drive; remove the old numbers; Link again', async () => {
  await openSettings('Money')
  await page.getByTestId('money-source').getByText('App', { exact: true }).click()
  try {
    // The panel says what will happen; Switch off saves a backup to Drive first.
    await page.getByTestId('money-off').getByRole('button', { name: 'Switch off spreadsheet' }).click()
    const panel = page.getByTestId('money-off-panel')
    await panel.getByText('A backup file is saved to your Google Drive first.').waitFor()
    await page.screenshot({ path: `${OUT}/106a-switch-off.png` })
    await panel.getByRole('button', { name: 'Not yet' }).click()
    await panel.waitFor({ state: 'detached' })
    // On a phone: open the Money group, and the panel comes up from the bottom.
    await page.setViewportSize({ width: 390, height: 844 })
    try {
      if (await page.locator('[data-testid="settings-back"]:visible').isVisible()) await page.locator('[data-testid="settings-back"]:visible').click()
      await page.getByTestId('settings-section').filter({ hasText: 'Money' }).first().click()
      await page.getByTestId('money-off').getByRole('button', { name: 'Switch off spreadsheet' }).click()
      await panel.getByRole('button', { name: 'Switch off' }).waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
      await page.screenshot({ path: `${OUT}/106b-switch-off-phone.png` })
      await panel.getByRole('button', { name: 'Not yet' }).click()
      await panel.waitFor({ state: 'detached' })
    } finally {
      await page.setViewportSize({ width: 1280, height: 820 })
    }
    await page.getByTestId('money-off').getByRole('button', { name: 'Switch off spreadsheet' }).click()
    const before = fakeBackups.files.length
    await panel.getByRole('button', { name: 'Switch off' }).click()
    await panel.waitFor({ state: 'detached' })
    assert.equal(fakeBackups.files.length, before + 1, 'a backup was saved first')
    const saved = JSON.parse(fakeBackups.files.at(-1).content)
    assert.equal(saved.app, 'premium-planner')
    assert.ok(Array.isArray(saved.tasks) && saved.budget.transactions.length > 0, 'the backup holds everything')
    assert.match(fakeBackups.files.at(-1).name, /^Premium Planner backup \d{4}-\d{2}-\d{2}\.json$/)
    let s = (await stored()).settings
    assert.ok(s.sheetOffAt, 'the switch-off date is saved')
    assert.deepEqual([s.moneySource, s.driveBackupFolder], ['app', 'backup-folder-1'])
    // After: App only, no Copy row, old numbers kept with a Remove button.
    assert.match(await page.getByTestId('money-source').textContent(), /App only.*Link again/)
    assert.equal(await page.getByTestId('money-copy').count(), 0)
    await page.getByTestId('money-old').waitFor()
    assert.match(await page.getByTestId('drive-backup-last').textContent(), /^Last: .* · \d+ KB$/)
    await page.getByTestId('money-source').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${OUT}/106c-settings-after.png` })

    // The Monthly Report no longer compares with the spreadsheet.
    await nav('Monthly Report')
    await page.getByTestId('report-updated').getByText('Worked out from your transactions').waitFor()
    assert.equal(await page.getByTestId('report-check').count(), 0)
    assert.equal(await page.getByTestId('report-check-other').count(), 0)

    // Back up now, with 24 older backups already there: the newest 12 are kept, and one for each month before
    // (Step 288). Two of the old ones share a month, so the earlier of them goes.
    for (let i = 1; i <= 12; i++) fakeBackups.files.unshift({ id: `day-${i}`, name: 'Premium Planner backup 2026-01-05.json', createdTime: `2026-01-05T00:00:${10 + i}Z`, content: '{}' })
    for (let i = 1; i <= 12; i++) fakeBackups.files.unshift({ id: `old-${i}`, name: `Premium Planner backup 2025-${String(i).padStart(2, '0')}-01.json`, createdTime: `2025-${String(i).padStart(2, '0')}-01T00:00:00Z`, content: '{}' })
    await openSettings('Backups')
    await page.getByTestId('drive-backup').getByRole('button', { name: 'Back up now' }).click()
    await page.getByTestId('drive-backup').getByRole('button', { name: 'Back up now' }).waitFor()
    for (let i = 0; i < 40 && fakeBackups.files.length !== 24; i++) await page.waitForTimeout(100)
    assert.equal(fakeBackups.files.length, 24, 'the oldest backups were removed')
    assert.deepEqual(['day-1', 'day-12', 'old-1', 'old-12'].map((id) => fakeBackups.files.some((f) => f.id === id)), [false, true, true, true])
    assert.equal(fakeBackups.files.filter((f) => f.id.startsWith('backup-')).length, before + 2)

    // Restore from Drive: lists the backups; picking one asks first (cancelled here).
    await page.getByRole('button', { name: 'Restore from Drive…' }).click()
    const list = page.getByTestId('drive-backup-list')
    await list.getByRole('button', { name: 'Restore' }).first().waitFor()
    assert.equal(await list.getByRole('button', { name: 'Restore' }).count(), 24)
    await list.getByRole('button', { name: 'Restore' }).first().click()
    await page.getByRole('heading', { name: 'Restore this backup?' }).waitFor()
    await page.getByRole('button', { name: 'Cancel' }).click()

    // Remove the old spreadsheet numbers.
    await openSettings('Money')
    await page.getByTestId('money-old').getByRole('button', { name: 'Remove…' }).click()
    await page.getByRole('button', { name: 'Remove them' }).click()
    await page.getByTestId('money-old').waitFor({ state: 'detached' })
    const b = (await stored()).budget
    assert.deepEqual([b.report, b.annual], [null, null])
    assert.ok(b.transactions.length > 0, 'transactions are kept')

    // Link again: back to reading the spreadsheet.
    await page.getByTestId('money-source').getByRole('button', { name: 'Link again' }).click()
    s = (await stored()).settings
    assert.deepEqual([s.moneySource, s.sheetOffAt], ['sheet', null])
  } finally {
    await page.keyboard.press('Escape')
    await openSettings('Money')
    const again = page.getByTestId('money-source').getByRole('button', { name: 'Link again' })
    if (await again.count()) await again.click()
    await page.getByTestId('money-source').getByText('Spreadsheet', { exact: true }).click()
    await nav('Monthly Report')
    await page.getByRole('button', { name: 'Refresh now' }).click()
    await page.getByTestId('report-headline').filter({ hasText: /^March: you kept/ }).waitFor()
  }
})

await step('Step 107: money back stays a +, totals count it as less spent, the account list, wider search, and no jump when switching the money source', async () => {
  const txs = async () => (await stored()).budget.transactions
  await goTo('Transactions')
  await page.getByTestId('tx-page').waitFor()
  await page.getByRole('button', { name: '＋ Transaction' }).click()
  let form = page.getByTestId('tx-form')
  await form.getByLabel('Amount').fill('16')
  await form.getByLabel('Where or what').fill('Test Payback')
  await form.getByRole('radiogroup', { name: 'Kind' }).getByText('Money back', { exact: true }).click()
  await form.getByRole('group', { name: 'Most used' }).getByRole('button').first().click()
  assert.ok((await form.getByTestId('tx-account').locator('option').count()) > 1, 'accounts are listed')
  await form.getByRole('button', { name: 'Save $16.00' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal((await txs()).find((x) => x.description === 'Test Payback').amount, 16, 'money back is a +')
  try {
  // Change it: it stays money back.
  await page.getByTestId('tx-item').filter({ hasText: 'Test Payback' }).click()
  form = page.getByTestId('tx-form')
  assert.equal(await form.getByRole('radiogroup', { name: 'Kind' }).getByRole('radio', { name: 'Money back' }).isChecked(), true)
  await form.getByLabel('Amount').fill('17')
  await form.getByRole('button', { name: 'Save $17.00' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal((await txs()).find((x) => x.description === 'Test Payback').amount, 17, 'still a + after a change')
  // Step 116: a move is entered once (From → To) and saved as two linked rows, one under each account.
  await page.getByRole('button', { name: '＋ Transaction' }).click()
  form = page.getByTestId('tx-form')
  await form.getByRole('radiogroup', { name: 'Kind' }).getByText('Moved', { exact: true }).click()
  await form.getByLabel('Amount').fill('50')
  await form.getByLabel('Where or what').fill('Test Card Payment')
  await form.getByLabel('Kind of move').selectOption('Credit Card Payment')
  const fromName = await form.getByLabel('From', { exact: true }).inputValue()
  assert.ok(fromName, 'From starts on your first account')
  await form.getByLabel('To', { exact: true }).selectOption({ index: 1 })
  const toName = await form.getByLabel('To', { exact: true }).inputValue()
  await form.getByRole('button', { name: 'Save $50.00' }).click()
  await form.waitFor({ state: 'detached' })
  let both = (await txs()).filter((x) => x.description === 'Test Card Payment')
  assert.deepEqual(both.map((x) => [x.account, x.amount, x.category]), [[fromName, -50, 'Credit Card Payment'], [toName, 50, 'Credit Card Payment']])
  assert.ok(both[0].pairId && both[0].pairId === both[1].pairId, 'the two rows are linked')
  assert.equal(await page.getByTestId('tx-item').filter({ hasText: 'Test Card Payment' }).count(), 2)
  // Change the To side: both rows change.
  await page.getByTestId('tx-item').filter({ hasText: 'Test Card Payment' }).last().click()
  form = page.getByTestId('tx-form')
  assert.equal(await form.getByLabel('From', { exact: true }).inputValue(), fromName)
  assert.equal(await form.getByLabel('To', { exact: true }).inputValue(), toName)
  await form.getByLabel('Amount').fill('55')
  await form.getByRole('button', { name: 'Save $55.00' }).click()
  await form.waitFor({ state: 'detached' })
  both = (await txs()).filter((x) => x.description === 'Test Card Payment')
  assert.deepEqual(both.map((x) => x.amount), [-55, 55])
  // Delete one: both go.
  await page.getByTestId('tx-item').filter({ hasText: 'Test Card Payment' }).first().click()
  await page.getByTestId('tx-form').getByRole('button', { name: 'Delete' }).click()
  await page.getByTestId('tx-form').getByRole('button', { name: 'Delete for sure' }).click()
  await page.getByTestId('tx-form').waitFor({ state: 'detached' })
  assert.equal((await txs()).filter((x) => x.description === 'Test Card Payment').length, 0)
  // Search finds transactions, not only tasks and notes.
  await page.locator('main').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('/')
  await page.keyboard.type('Test Payback')
  await page.keyboard.press('Control+Enter') // all results (plain Enter would open the first one)
  await page.getByTestId('search-transactions').waitFor()
  assert.match(await page.getByTestId('search-transactions').textContent(), /Test Payback/)
  } finally {
    await page.keyboard.press('Escape')
    await goTo('Transactions')
    await page.getByTestId('tx-item').filter({ hasText: 'Test Payback' }).click()
    await page.getByTestId('tx-form').getByRole('button', { name: 'Delete' }).click()
    await page.getByTestId('tx-form').getByRole('button', { name: 'Delete for sure' }).click()
    await page.getByTestId('tx-form').waitFor({ state: 'detached' })
  }
  // Switching the money source keeps the page still.
  await openSettings('Money')
  const box = page.getByTestId('money-source')
  await box.scrollIntoViewIfNeeded()
  const y0 = await page.evaluate(() => [scrollY, document.scrollingElement.scrollHeight - innerHeight])
  await box.getByText('App', { exact: true }).click()
  await box.getByText('Spreadsheet', { exact: true }).click()
  const y1 = await page.evaluate(() => [scrollY, document.scrollingElement.scrollHeight - innerHeight])
  assert.deepEqual(y1, y0, 'no jump')
})

await step('Monthly Report: the Month view (Step 64) is a scoreboard — four figures against last month, the budget lines, income and insights', async () => {
  await nav('Monthly Report')
  assert.equal(await page.getByTestId('report-headline').textContent(), 'March: you kept $700') // Step 167 (MR1)
  // Net cash flow and the savings rate have no prior-month column in this sheet, so last month's are worked out.
  assert.equal(await page.getByTestId('stat-report-income').textContent(), 'Came in$1,000.00Last month $900.00▲ better by $100')
  assert.equal(await page.getByTestId('stat-report-spending').textContent(), 'Went out$300.00Last month $450.00▲ better by $150')
  assert.equal(await page.getByTestId('stat-report-net').textContent(), 'Kept$700.00Last month $450.00▲ better by $250')
  assert.equal(await page.getByTestId('stat-report-rate').textContent(), 'Savings rate70.0%Last month 50.0%▲ better by 20.0 pts')
  const sections = page.getByTestId('report-section')
  assert.deepEqual(await sections.locator('h2').allTextContents(), [
    'Budget, category by category',
    'Where the money came from',
    'Worth knowing',
    'Savings', // Step 167: the Expense summary folds into the four figures
  ])
  // Budget lines: a dot per line (red when over), the tally, and the "All categories" total on its own.
  assert.equal(await page.getByTestId('budget-tally').textContent(), '1 over · from Budget comparison')
  const line = page.getByTestId('budget-line')
  assert.deepEqual(await line.allTextContents(), ['Snacks$50 of $40$10 over'])
  assert.match(await line.first().getAttribute('class'), /is-over/)
  assert.equal(await page.getByTestId('budget-total').textContent(), 'All categories$300 of $400')
  // Income: this month, last month and the change.
  const income = sections.filter({ hasText: 'Where the money came from' })
  assert.deepEqual(await income.locator('thead th').allTextContents(), ['', 'This Month', 'Prior Month', 'Change'])
  assert.deepEqual(await sections.filter({ hasText: 'Worth knowing' }).locator('li').allTextContents(), ['Cash flow: up $250 vs last month.', 'Budget: Snacks is over budget.'])
  await page.getByText(/Prepared March 3, 2027\. To see a different month/).waitFor()
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.screenshot({ path: `${OUT}/99-monthly-report-wide.png`, fullPage: true })
  await page.setViewportSize({ width: 1280, height: 820 })
  // Step 81: the cards sit together in two columns (no Net Worth Statement or Debt Summary), with no big empty gap.
  assert.equal(await page.locator('.rp-cards').count(), 1)
  assert.doesNotMatch(await page.locator('.rp-cards').textContent(), /Net Worth Statement|Debt Summary/i)
  const boxes = await page.locator('.rp-cards > *').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), top: r.top, bottom: r.bottom } }))
  assert.equal(new Set(boxes.map((b) => b.x)).size, 2, 'two columns')
  for (const col of new Set(boxes.map((b) => b.x))) {
    const inCol = boxes.filter((b) => b.x === col).sort((a, b) => a.top - b.top)
    for (let i = 1; i < inCol.length; i++) assert.ok(inCol[i].top - inCol[i - 1].bottom < 40, 'no big gap between cards')
  }
  await page.screenshot({ path: `${OUT}/68-monthly-report.png`, fullPage: true })
  // A change in the spreadsheet shows after Refresh now.
  fakeSheet.reportRows[5][2] = '$1,100.00'
  fakeSheet.reportRows[6][2] = '$1,100.00'
  await page.getByRole('button', { name: 'Refresh now' }).click()
  await page.getByTestId('stat-report-income').getByText('$1,100.00').waitFor()
  assert.match(await page.getByTestId('stat-report-income').textContent(), /better by \$200$/)
  await goFinance()
  await financeTab('Savings', 'savings-tab')
})

await step('Monthly Report: the Year view (Step 64) shows four cards, income and spending as paired bars, and the tables', async () => {
  await nav('Monthly Report')
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Year' }).click()
  assert.equal(await page.getByTestId('report-headline').filter({ hasText: /^2027: / }).textContent(), '2027: you kept $105')
  assert.equal(await page.getByTestId('stat-year-income').textContent(), 'Came in$3,005Last year $2,000')
  assert.equal(await page.getByTestId('stat-year-spending').textContent(), 'Went out$2,9003 months · $967 a month')
  assert.equal(await page.getByTestId('stat-year-net').textContent(), 'Kept$1053.5% savings rate')
  assert.equal(await page.getByTestId('stat-year-best').textContent(), 'Best monthFeb$205 kept')
  // Twelve months on the chart; the three with numbers have bars and a pill (red when more went out than came in).
  const chart = page.getByTestId('year-chart')
  assert.equal(await chart.getByTestId('year-chart-month').count(), 12)
  assert.equal(await chart.locator('.rp-bars-in').count(), 3)
  assert.deepEqual(await chart.locator('.rp-pill text').allTextContents(), ['+$200', '+$205', '−$300'])
  assert.equal(await chart.locator('.rp-pill.is-neg').count(), 1)
  assert.match(await chart.locator('svg').getAttribute('aria-label'), /Mar in \$900, out \$1,200, short \$300/)
  // The arrow keys step through the months.
  await chart.locator('svg').focus()
  assert.equal(await page.getByTestId('year-tooltip').textContent(), 'MarIn $900 · Out $1,200Spent $300 more than came in')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.getByTestId('year-tooltip').textContent(), 'FebIn $1,105 · Out $900Kept $205')
  await page.keyboard.press('Escape')
  assert.equal(await page.getByTestId('year-tooltip').count(), 0)
  const sections = page.getByTestId('year-section')
  assert.deepEqual(await sections.locator('h2').allTextContents(), ['This year vs last year', 'Where it went'])
  assert.match(await page.getByTestId('year-snapshot').textContent(), /Net worth \(live\)-\$1,000Investments & retirement\$1,500/)
  await page.screenshot({ path: `${OUT}/81-report-year.png`, fullPage: true })
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Month' }).click()
  await page.getByTestId('report-headline').filter({ hasText: /^March: you kept/ }).waitFor()
})

await step('Budget: the Year view (Steps 55, 168) now lives in the Report: a tile per month and where the money came from', async () => {
  await goBudget()
  await headLink('Year').click()
  // Step 168: Budget's Year link opens the Report's Year side, which now holds Budget's month tiles and income sources.
  assert.equal(await page.getByTestId('report-headline').filter({ hasText: /^2027: / }).textContent(), '2027: you kept $105')
  assert.equal(await monthPicker().count(), 0, 'no month picker in the Year view')
  assert.equal(await page.getByTestId('year-months-note').textContent(), '$967 spent in an average month · +$605 more kept than 2026 · click a month to open it on Budget')
  // A tile for every month: kept, overspent, or nothing yet.
  const tiles = page.getByTestId('year-month')
  assert.equal(await tiles.count(), 12)
  // (The month it is now says neither yet, if it has numbers.)
  const nowIn2027 = new Date().getFullYear() === 2027 ? new Date().getMonth() : -1
  assert.deepEqual((await tiles.evaluateAll((els) => els.map((e) => e.dataset.state))).slice(0, 4), ['kept', 'kept', 'over', 'empty'].map((x, i) => (i === nowIn2027 && x !== 'empty' ? 'current' : x)))
  if (nowIn2027 !== 2) assert.match(await tiles.nth(2).textContent(), /^MarOverspent−\$300\$900 in\$1,200 out$/)
  assert.equal(await tiles.nth(3).textContent(), 'AprNothing yet')
  // Where it went is the Report's own table (checked in the Report's Year step).
  assert.equal(await page.getByTestId('year-categories').count(), 0)
  // Where the money came from: each source, and against the projection.
  assert.deepEqual(await page.getByTestId('year-source').allTextContents(), ['Paycheck$3,000', 'Interest$5'])
  assert.equal(await page.getByTestId('year-projected').textContent(), 'Projected $3,000 · $5 ahead')
  assert.match(await page.getByTestId('year-sources').locator('svg').getAttribute('aria-label'), /Paycheck \$3,000, Interest \$5/)
  await page.screenshot({ path: `${OUT}/82-budget-year.png`, fullPage: true })
  // Clicking a month opens it in the Month view.
  await tiles.nth(1).click()
  await page.getByTestId('budget-hero').waitFor()
  assert.equal(await monthPicker().inputValue(), '2027-02')
  await monthPicker().selectOption(thisMonthKey)
  await goFinance()
  await financeTab('Savings', 'savings-tab')
})

await step('Other Financials: Refresh now picks up changes; a missing tab keeps the last numbers with a message', async () => {
  fakeSheet.savingsRows[3][1] = '$1,600.00'
  await page.getByRole('button', { name: 'Refresh now' }).click()
  await page.getByTestId('stat-total-savings').getByText('$1,850.25').waitFor()
  fakeSheet.missingTabs.add('Debt Payoff Planner')
  await page.getByRole('button', { name: 'Refresh now' }).click()
  await page.getByTestId('finance-error').getByText(/no tab named "Debt Payoff Planner".*The last numbers from that tab are kept/).waitFor()
  assert.equal((await stored()).budget.debt.debts.length, 2)
  fakeSheet.missingTabs.clear()
  await page.getByRole('button', { name: 'Refresh now' }).click()
  await page.getByTestId('finance-error').waitFor({ state: 'detached' })
})

await step('Other Financials: phone layout fits the screen', async () => {
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await financeTab('Debt', 'debt-tab')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    // Step 108 (OP1): a card with the debt-free date, then one row per debt in payoff order.
    assert.equal(await page.getByTestId('stat-debt-free').textContent(), 'Mar 2029')
    assert.ok((await page.getByTestId('debt-card').count()) > 0)
    assert.equal(await page.locator('.of-view table').count(), 0, 'no table on a phone')
    await page.screenshot({ path: `${OUT}/62-debt-phone.png` })
    await financeTab('Net worth', 'networth-tab')
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(wide <= 0, `net worth page is ${wide}px too wide`)
    // Step 108 (OP1): net worth in a card, then month rows (no chart or table on a phone).
    assert.equal(await page.getByTestId('networth-chart').count(), 0)
    assert.equal(await page.getByTestId('networth-months').isVisible(), false, 'the months are folded away')
    await page.locator('.phone-fold > summary').click()
    assert.ok((await page.getByTestId('networth-months').locator('li').count()) > 0)
    await page.screenshot({ path: `${OUT}/66-networth-phone.png` })
    await financeTab('Investments', 'investments-tab')
    const tabs = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(tabs <= 0, `with six tabs the page is ${tabs}px too wide`)
    await financeTab('Accounts', 'accounts-tab')
    const accounts = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(accounts <= 0, `the Accounts tab is ${accounts}px too wide`)
    await page.screenshot({ path: `${OUT}/83-accounts-phone.png` })
    await page.getByTestId('account-group-cards').scrollIntoViewIfNeeded()
    {
      // Step 108 (OP1): net worth in a card, then two-line rows grouped by kind; no table.
      assert.equal(await page.getByTestId('register').count(), 0)
      assert.ok(await page.getByTestId('account-row').first().locator('.phone-row-sub').isVisible())
      assert.match(await page.getByTestId('account-group-cards').locator('.phone-group-title').textContent(), /^Credit cards · /)
    }
    await page.screenshot({ path: `${OUT}/84-accounts-cards-phone.png` })
    // The Budget Year view: the month tables become short lists.
    await phoneGo(page, 'Budget')
    // Step 206: what's left on top, then each everyday category with a bar; a row opens its plan.
    await page.getByTestId('budget-phone-summary').waitFor()
    assert.equal(await page.locator('.budget-view table').count(), 0, 'no tables on the phone Budget')
    const firstCat = page.getByTestId('budget-phone-row').first()
    const catName = await firstCat.locator('.phone-row-title').textContent()
    await firstCat.click()
    await page.getByRole('dialog').getByLabel(`Planned for ${catName}`).waitFor()
    await page.screenshot({ path: `${OUT}/84b-budget-phone-plan.png` })
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.screenshot({ path: `${OUT}/84c-budget-phone.png`, fullPage: true })
    await page.getByRole('button', { name: 'Year in numbers' }).click()
    await page.getByTestId('budget-year').waitFor()
    const year = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(year <= 0, `the Budget Year view is ${year}px too wide`)
    // Step 108 (BY1): what you kept on top, then a row per month with a green or red bar; no chart or tables.
    await page.getByTestId('year-hero').waitFor()
    assert.match(await page.getByTestId('year-kept-sub').textContent(), / in · .* out · [\d.]+% saved$/)
    const monthTops = await page.getByTestId('year-month').evaluateAll((els) => els.slice(0, 2).map((e) => Math.round(e.getBoundingClientRect().top)))
    assert.ok(monthTops[1] > monthTops[0], 'one month per row')
    assert.equal(await page.getByTestId('year-categories').count(), 0, 'the category tables stay on the computer')
    await page.screenshot({ path: `${OUT}/85-budget-year-phone.png`, fullPage: true })
    await page.getByTestId('year-month').first().locator('button').click()
    await page.getByTestId('budget-phone-summary').waitFor() // a month row opens that month
    // The Monthly Report's tables become stacked rows on a phone.
    await phoneGo(page, 'Monthly Report')
    // Step 215: what you kept, in and out, the biggest costs, and one row for everything else.
    const sum = page.getByTestId('report-phone-sum')
    await sum.waitFor()
    assert.match(await sum.textContent(), /^You kept\$[\d,]+\$[\d,]+ better than last monthCame in\$[\d,]+Went out\$[\d,]+$/)
    assert.match(await page.getByTestId('report-phone-cost').first().textContent(), /^Snacks\$50\$10 over plan$/)
    assert.equal(await page.getByTestId('report-phone-row').count() + (await page.getByTestId('stat-report-income').count()), 0, 'the rest is out of the way')
    assert.ok(await page.locator('.main').evaluate((el) => el.scrollHeight <= el.clientHeight + 1), 'the Month tab fits one screen')
    await page.screenshot({ path: `${OUT}/215-report-phone.png` })
    await page.getByTestId('report-phone-full').click()
    // Step 93 (MR1): the full report: the figures, the insights, then each table as a row that opens it in a panel.
    await page.getByTestId('report-phone-row').first().waitFor()
    assert.equal(await page.getByTestId('report-section').count(), 0)
    await page.getByTestId('report-phone-row').filter({ hasText: 'Where the money came from' }).click()
    await page.getByRole('dialog').last().getByTestId('report-section').waitFor()
    assert.ok((await page.getByRole('dialog').last().getByTestId('report-row').count()) > 0)
    await page.screenshot({ path: `${OUT}/69b-report-phone-table.png` })
    await page.keyboard.press('Escape')
    await page.getByTestId('report-section').waitFor({ state: 'detached' })
    assert.equal(await page.getByTestId('report-full').count(), 1, 'closing a table goes back to the full report')
    // The four figures go two across.
    const scoreTops = await Promise.all(['stat-report-income', 'stat-report-spending', 'stat-report-net'].map(async (id) => (await page.getByTestId(id).boundingBox()).y))
    assert.ok(Math.abs(scoreTops[0] - scoreTops[1]) < 2 && scoreTops[2] > scoreTops[0] + 20, 'figures sit two across')
    const report = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(report <= 0, `the report is ${report}px too wide`)
    await page.screenshot({ path: `${OUT}/69-report-phone.png` })
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Year' }).click()
    await page.getByTestId('year-summary').waitFor()
    // Step 108 (RY1): four figures two across, an "In short" sentence and the three biggest costs; no chart.
    const cardTops = await Promise.all(['stat-year-income', 'stat-year-spending', 'stat-year-net'].map(async (id) => (await page.getByTestId(id).boundingBox()).y))
    assert.ok(Math.abs(cardTops[0] - cardTops[1]) < 2 && cardTops[2] > cardTops[0] + 20, 'year cards sit two across')
    assert.equal(await page.locator('.rp-bars-label').count(), 0, 'the chart stays on the computer')
    assert.ok((await page.getByTestId('year-in-short').textContent()).length > 20)
    assert.ok((await page.getByTestId('year-top-cost').count()) >= 1)
    const yearReport = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(yearReport <= 0, `the year summary is ${yearReport}px too wide`)
    await page.screenshot({ path: `${OUT}/87-report-year-phone.png` })
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Month' }).click()
    await financeTab('Debt', 'debt-tab')
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Other Financials: the Dashboard card shows net worth, total debt, debt-free date, savings and investments', async () => {
  // Step 155: the Wealth overview's band shows net worth; What you have and owe splits it up.
  await goTo('Wealth overview')
  assert.match(await page.getByTestId('overview-net-worth').textContent(), /^[−-]\$1,000$/)
  assert.match(await page.getByTestId('overview-band').textContent(), /▲ \$500 since/)
  const have = await page.getByTestId('overview-have-item').allTextContents()
  assert.ok(have.some((t) => t.startsWith('Cash')), have.join(' | '))
  assert.ok(have.some((t) => /^Loans[−-]\$/.test(t)), have.join(' | '))
  // The phone's Wealth overview (Step 206): net worth with its change; tapping it opens Net worth.
  await phoneMoney()
  const nw = page.getByTestId('overview-phone-networth')
  assert.match(await nw.textContent(), /^Net worth[−-]\$1,000▲ \$500 since the last month-end/)
  await nw.screenshot({ path: `${OUT}/88-money-insights.png` })
  await page.getByTestId('overview-phone-kept').click()
  await page.getByRole('heading', { name: /Monthly Report: March 2027/, level: 1 }).waitFor()
  await phoneMoney()
  await nw.click()
  await page.getByTestId('networth-tab').waitFor()
  await deskAgain()
  await goBudget()
})

await step('Paychecks (Step 85): read from the Paycheck Log, distribution accounts from the Savings Tracker, edit a line, add a line, refresh asks first, Dashboard next payday', async () => {
  await goTo('Paychecks')
  await page.getByTestId('pay-headline').waitFor() // Step 159: the title says what's still to come
  // Step 211: every paycheck is a card with its lines showing.
  const rows = page.getByTestId('pay-card')
  const card = async (i) => rows.nth(i)
  // Read this month from the Income Tracker's Paycheck Log (the button shows when nothing is stored yet).
  if (await page.getByTestId('pay-empty').count()) await page.getByTestId('pay-empty').getByRole('button').click()
  await rows.first().waitFor()
  assert.equal(await rows.count(), 3)
  assert.match(await (await card(0)).textContent(), /Paycheck 1Received\$520\.00\$20\.00 over plan/)
  assert.match(await (await card(1)).textContent(), /Paycheck 2Next/)
  assert.match(await (await card(2)).textContent(), /Paycheck 3Expected/)
  const strip = await page.getByTestId('pay-strip').textContent()
  assert.match(strip, /Came in so far\$520\.001 of 3 paychecks · \$20\.00 more than planned/)
  assert.match(strip, /Still to come\$1,100\.002 paychecks/)
  assert.match(strip, /To savings\$620\.00bills \$750\.00 · loans \$250\.00/)
  assert.equal(await page.getByTestId('pay-headline').textContent(), '$1,100 still to come this month')
  assert.equal(await page.getByTestId('pay-leftover').count(), 0, 'nothing needs a job')
  // Side by side, all lines showing, savings after the last paycheck.
  {
    const [a, z] = [await rows.nth(0).boundingBox(), await rows.nth(1).boundingBox()]
    assert.ok(z.x > a.x + a.width && Math.abs(z.y - a.y) < 2, 'cards sit side by side')
    assert.equal(await page.getByTestId('pay-cards').getByTestId('pay-dist').count(), 0, 'savings are apart from the paychecks (Step 223)')
    assert.ok((await page.getByTestId('pay-dist').boundingBox()).y > z.y + z.height)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false)
  }
  assert.match(await (await card(2)).getByTestId('pay-line').nth(1).textContent(), /Test Fundextra\$250\.00/)
  assert.match(await page.getByTestId('pay-source').textContent(), /^As in your spreadsheet/)
  // Distribution accounts: this month's planned vs actual from the Savings Tracker.
  assert.deepEqual(
    (await page.getByTestId('pay-dist-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()),
    ['Test Fund $120.00 of $300.00 −$180.00', 'Test IRA — of $10.00 −$10.00'],
  )
  assert.match((await page.getByTestId('pay-dist-total').innerText()).replace(/\s+/g, ' '), /Total \$120\.00 of \$310\.00 −\$190\.00/)
  // Step 92: on a phone, one line per paycheck; tap one to see it in a bottom panel; savings open on tap.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    const rows = page.getByTestId('pay-row')
    await rows.first().waitFor()
    // Step 211: the next paycheck is open; the others are short cards, still to come first, then newest first.
    assert.equal(await rows.count(), 2)
    assert.equal(await page.getByTestId('pay-card').count(), 1)
    assert.match(await page.getByTestId('pay-card').textContent(), /Paycheck 2Next/)
    assert.match(await rows.nth(0).textContent(), /Paycheck 3Expected.*All assigned/)
    assert.match(await rows.nth(1).textContent(), /Paycheck 1Received\$520\.00All assigned/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false)
    await page.screenshot({ path: `${OUT}/211-paychecks-phone.png`, fullPage: true })
    await rows.nth(0).click()
    const panel = page.getByRole('dialog')
    assert.equal(await panel.getByTestId('pay-line').count(), 2)
    await page.keyboard.press('Escape')
    await page.getByTestId('pay-dist-open').click()
    assert.deepEqual(
      (await page.getByTestId('pay-dist-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()),
      ['Test Fund $120.00 of $300.00 planned −$180.00', 'Test IRA — of $10.00 planned −$10.00'],
    )
    await page.keyboard.press('Escape')
    const h = await page.locator('.paychecks-view').evaluate((el) => el.scrollHeight)
    assert.ok(h < 844 * 1.6, `the phone page stays short (${h}px)`)
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
  // Edit a line: the card now has money not assigned, and the month counts as yours.
  await (await card(2)).getByTestId('pay-line').nth(1).click()
  const lineForm = page.getByTestId('pay-line-form')
  await lineForm.getByLabel('Amount').fill('200')
  await lineForm.getByRole('button', { name: 'Save' }).click()
  await lineForm.waitFor({ state: 'detached' })
  assert.equal(await (await card(2)).getByTestId('pay-leftover').textContent(), 'Give $50.00 a job')
  assert.match(await page.getByTestId('pay-source').textContent(), /^Edited in the app/)
  // Batch 2: give the leftover a job. First time asks for a rule; percentages must add up to 100%.
  await (await card(2)).getByTestId('pay-leftover').click()
  const lp = page.getByTestId('pay-leftover-panel')
  const rf = lp.getByTestId('pay-rule-form')
  await rf.getByRole('radio', { name: 'Split by percentages' }).click()
  await rf.getByLabel('Account 1').fill('Test Fund')
  await rf.getByLabel('Percent 1').fill('60')
  await rf.getByRole('button', { name: 'Save rule' }).click()
  await rf.getByRole('alert').getByText(/add up to 60%/).waitFor()
  await rf.getByRole('radio', { name: 'All to one account' }).click()
  await rf.getByLabel('Account', { exact: true }).fill('Test Fund')
  await rf.getByRole('button', { name: 'Save rule' }).click()
  assert.match(await lp.getByTestId('pay-leftover-rule').textContent(), /All to Test Fund/)
  assert.deepEqual((await lp.getByTestId('pay-leftover-line').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()), ['Test Fund $50.00'])
  await page.screenshot({ path: `${OUT}/139-leftover.png` })
  await lp.getByRole('button', { name: 'Add this line' }).click()
  await lp.waitFor({ state: 'detached' })
  assert.equal(await (await card(2)).getByTestId('pay-left').textContent(), 'Every dollar has a job')
  assert.equal(await (await card(2)).getByTestId('pay-leftover').count(), 0)
  assert.equal((await stored()).paychecks.leftoverRule.to, 'Test Fund')
  // Take the suggested line off again so the rest of this check starts from $50 not assigned.
  await (await card(2)).getByTestId('pay-line').last().click()
  await lineForm.getByRole('button', { name: 'Delete' }).click()
  await lineForm.waitFor({ state: 'detached' })
  assert.equal(await (await card(2)).getByTestId('pay-leftover').textContent(), 'Give $50.00 a job')
  // Add a line: every dollar has a job again. A name and amount are needed.
  await (await card(2)).getByRole('button', { name: 'Add a line to Paycheck 3' }).click()
  await lineForm.getByRole('button', { name: 'Add line' }).click()
  await lineForm.getByText('Please say where this money goes.').waitFor()
  await lineForm.getByLabel('Goes to').fill('Test Gym')
  await lineForm.getByLabel('Amount').fill('50')
  await lineForm.getByRole('radio', { name: 'Other' }).click()
  await lineForm.getByRole('button', { name: 'Add line' }).click()
  await lineForm.waitFor({ state: 'detached' })
  assert.equal(await (await card(2)).getByTestId('pay-left').textContent(), 'Every dollar has a job')
  // Mark Paycheck 2 as arrived.
  await (await card(1)).getByRole('button', { name: 'Edit Paycheck 2 amount and date' }).click()
  const checkForm = page.getByTestId('pay-check-form')
  await checkForm.getByLabel(/Amount that came in/).fill('510')
  await checkForm.getByRole('button', { name: 'Save' }).click()
  await checkForm.waitFor({ state: 'detached' })
  assert.match(await (await card(1)).textContent(), /Paycheck 2Received/)
  assert.match(await (await card(2)).textContent(), /Paycheck 3Next/)
  await page.screenshot({ path: `${OUT}/85-paychecks.png`, fullPage: true })
  await page.getByTestId('pay-cards').screenshot({ path: `${OUT}/211-paychecks-cards.png` })
  const saved = (await stored()).paychecks.months
  const key = `${payY}-${String(payM).padStart(2, '0')}`
  assert.equal(saved[key].edited, true)
  // Step 155: the Wealth overview lists the next payday under Coming up and opens Paychecks.
  await goTo('Wealth overview')
  const pay = page.getByTestId('overview-coming-row').filter({ hasText: '+$600.00' }).first()
  if (await pay.count()) await pay.getByRole('button').click()
  else await nav('Paychecks') // late in some months the payday has already gone by
  await page.getByTestId('pay-headline').waitFor() // Step 159: the title says what's still to come
  // Refresh asks before replacing your edits; Cancel keeps them, Replace brings the spreadsheet's back.
  await page.getByRole('button', { name: 'Refresh from spreadsheet' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Replace your edits?' }).waitFor()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await (await card(2)).getByTestId('pay-line').count(), 3)
  await page.getByRole('button', { name: 'Refresh from spreadsheet' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Replace' }).click()
  await page.getByTestId('pay-source').getByText(/^As in your spreadsheet/).waitFor()
  assert.equal(await (await card(2)).getByTestId('pay-line').count(), 2)
  assert.match(await (await card(1)).textContent(), /Paycheck 2Next/)
  // Other months: nothing stored yet.
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByTestId('pay-empty').waitFor()
  // Step 85.3: no Distribution card there, but a line saying why.
  const sameYear = await page.evaluate(() => new Date().getMonth() < 11)
  if (sameYear) await page.getByTestId('pay-dist').waitFor() // the test tracker has amounts every month
  else assert.match(await page.getByTestId('pay-dist-missing').textContent(), /only show for the months of \d{4}/)
  await page.getByRole('button', { name: 'Previous month' }).click()
  await rows.first().waitFor()
  assert.equal(await page.getByTestId('pay-dist-missing').count(), 0)

  // Step 114: with money kept in the app, actual comes from Moved transactions with a To account.
  const setSource = async (label) => {
    await openSettings('Money')
    await page.getByTestId('money-source').getByText(label, { exact: true }).click()
  }
  await setSource('App')
  try {
    await goTo('Transactions')
    await page.getByRole('button', { name: '＋ Transaction' }).click()
    const form = page.getByTestId('tx-form')
    await form.getByRole('radiogroup', { name: 'Kind' }).getByText('Moved', { exact: true }).click()
    await form.getByLabel('Amount').fill('40')
    await form.getByLabel('Where or what').fill('Test to savings')
    await form.getByLabel('Kind of move').selectOption('Account Transfer')
    assert.ok(await form.getByLabel('To', { exact: true }).locator('option', { hasText: 'Test Fund' }).count(), 'Savings Tracker accounts are offered')
    await form.getByLabel('To', { exact: true }).selectOption('Test Fund')
    await form.getByRole('button', { name: 'Save $40.00' }).click()
    await form.waitFor({ state: 'detached' })
    const moved = (await stored()).budget.transactions.filter((x) => x.description === 'Test to savings')
    assert.deepEqual(moved.map((x) => [x.amount, x.toAccount]), [[-40, 'Test Fund'], [40, '']])
    assert.equal(await page.getByTestId('tx-item').filter({ hasText: 'Test to savings' }).filter({ hasText: '→ Test Fund' }).count(), 1)
    await goTo('Paychecks')
    const row = page.getByTestId('pay-dist-row').filter({ hasText: 'Test Fund' })
    // Planned as copied from the Savings Tracker; actual from the move; only tracker accounts listed.
    assert.match((await row.innerText()).replace(/\s+/g, ' '), /^Test Fund \$40\.00 of \$300\.00 −\$260\.00/)
    const names = (await page.getByTestId('pay-dist-row').locator('.pay-save-name').allTextContents())
    assert.ok(names.every((x) => ['Test Fund', 'Test IRA'].includes(x)), `only tracker accounts (${names})`)
    assert.match(await page.getByTestId('pay-dist').textContent(), /savings-to-savings moves don’t count/)
    await page.screenshot({ path: `${OUT}/114-distribution-app.png` })
    await goTo('Transactions')
    await page.getByTestId('tx-item').filter({ hasText: 'Test to savings' }).first().click()
    await page.getByTestId('tx-form').getByRole('button', { name: 'Delete' }).click()
    await page.getByTestId('tx-form').getByRole('button', { name: 'Delete for sure' }).click()
    await page.getByTestId('tx-form').waitFor({ state: 'detached' })
  } finally {
    await setSource('Spreadsheet')
  }
  assert.equal((await stored()).settings.moneySource, 'sheet')
  await goBudget() // the next step starts on Budget
})

await step('Paychecks (Step 130): a month ahead is planned from your weekly pay, like your last paycheck or copying last month, and can be removed', async () => {
  await goTo('Paychecks')
  await page.getByTestId('pay-headline').waitFor() // Step 159: the title says what's still to come
  const months = page.getByTestId('pay-months').getByRole('button')
  assert.equal(await months.count(), 7)
  await months.nth(1).click()
  const empty = page.getByTestId('pay-empty')
  await empty.waitFor()
  const days = (await empty.getByTestId('pay-plan-days').textContent()).match(/has (\d) paydays/)
  assert.ok(days, 'the empty month lists its weekly paydays')
  const n = Number(days[1])
  assert.ok(n === 4 || n === 5)
  await empty.getByRole('button', { name: /like your last paycheck$/ }).click()
  const cards = page.getByTestId('pay-card')
  await cards.first().waitFor()
  assert.equal(await cards.count(), n)
  assert.match(await cards.nth(0).textContent(), /Paycheck 1.*Next/)
  assert.match(await cards.nth(1).textContent(), /Paycheck 2.*Planned/)
  assert.ok((await cards.nth(1).getByTestId('pay-line').count()) > 0, 'lines copied from the last paycheck')
  assert.match(await months.nth(1).textContent(), new RegExp(`· ${n}$`))
  assert.match(await page.getByTestId('pay-source').textContent(), /^Planned ahead in the app/)
  const key = Object.keys((await stored()).paychecks.months).sort().at(-1)
  assert.equal((await stored()).paychecks.months[key].planned, true)
  await page.screenshot({ path: `${OUT}/130-paychecks-planned.png` })
  // Remove the plan; then copy last month instead, and remove that too.
  const remove = async () => {
    await page.getByTestId('pay-source').getByRole('button', { name: 'Remove this plan' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await empty.waitFor()
  }
  await remove()
  await empty.getByRole('button', { name: /^Copy / }).click()
  await cards.first().waitFor()
  assert.equal(await cards.count(), n)
  await remove()
  assert.equal((await stored()).paychecks.months[key], undefined)
  await months.nth(0).click()
  await cards.first().waitFor()
})

await step('Travel Log (Step 131): a file brings in past trips and experiences, the Journal and Experiences tabs show them, you can add and favourite, and a place page lists them', async () => {
  const file = {
    app: 'premium-planner',
    kind: 'travel',
    stops: [
      { trip: 'Test Log Weekend', city: 'Testville', state: 'Colorado', country: 'United States', start: '2026-03-06', rating: 8, cost: 300, type: 'Road trip', transport: 'Car', highlights: 'Test hike · Test museum' },
      { trip: 'Test Log Weekend', city: 'Test Peak', state: 'Colorado', country: 'United States', start: '2026-03-07', end: '2026-03-08', rating: 9, visitAgain: 'yes' },
      { trip: 'Test Island Trip', city: 'Test Cay', country: 'Testonia', start: '2025-08', rating: 10 },
    ],
    experiences: [
      { name: 'Test hike', trip: 'Test Log Weekend', city: 'Test Peak', state: 'Colorado', country: 'United States', category: 'Nature', rating: 9, favorite: true, recommend: 'Yes' },
      { name: 'Test snorkel', trip: 'Test Island Trip', country: 'Testonia', category: 'Tour', rating: 10 },
    ],
  }
  await goSettings()
  await page.getByTestId('travel-import-input').setInputFiles({ name: 'log.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.getByTestId('travel-import-log').textContent(), /3 places on 2 past trips, and 2 experiences\./)
  await dialog.getByRole('button', { name: 'Import travel' }).click()
  await page.getByText(/Travel imported: .*3 Travel Log stops, 2 experiences\./).waitFor()
  assert.deepEqual([(await storedTravel()).stops.length, (await storedTravel()).experiences.length], [3, 2])

  // Journal: newest trip first, with stops, ratings, tags and figures.
  await goTravel()
  await travelTab('Journal')
  const trips = page.getByTestId('journal-trip')
  await trips.first().waitFor()
  assert.deepEqual(await trips.locator('h3').allTextContents(), ['Test Log Weekend', 'Test Island Trip'])
  assert.match(await trips.first().textContent(), /Mar 2026.*Road trip · Car\$300.*8\.5.*Testville.*Test Peak.*Test hike ★/)
  assert.equal(await page.getByTestId('log-trips').textContent(), '2')
  assert.match(await page.getByTestId('log-go-back').textContent(), /Test Cay.*10.*Test Peak.*9/)

  // Log a stop on an existing trip.
  await trips.first().getByRole('button', { name: '+ Add a stop' }).click()
  const sf = page.getByTestId('stop-form')
  assert.equal(await sf.getByLabel('Trip name').inputValue(), 'Test Log Weekend')
  await sf.getByLabel('City or place').fill('Test Springs')
  await sf.getByLabel('State / province').fill('Colorado')
  await sf.getByLabel('Rating').selectOption('7')
  await sf.getByRole('button', { name: 'Add stop' }).click()
  await sf.waitFor({ state: 'detached' })
  assert.equal(await trips.first().getByTestId('journal-stop').count(), 3)
  await page.screenshot({ path: `${OUT}/131-journal.png`, fullPage: true })

  // Experiences: chips, table, favourite star, add.
  await travelTab('Experiences')
  const rows = page.getByTestId('experience-row')
  await rows.first().waitFor()
  assert.deepEqual(await rows.locator('.log-name').allTextContents(), ['Test hike', 'Test snorkel'])
  await page.getByRole('button', { name: 'Favourite: Test snorkel' }).click()
  assert.equal((await storedTravel()).experiences.find((e) => e.name === 'Test snorkel').favorite, true)
  await page.getByRole('button', { name: /^Tour 1$/ }).click()
  assert.deepEqual(await rows.locator('.log-name').allTextContents(), ['Test snorkel'])
  await page.getByRole('button', { name: /^All 2$/ }).click()
  await page.getByRole('button', { name: 'Add an experience' }).click()
  const ef = page.getByTestId('experience-form')
  await ef.getByLabel('Experience').fill('Test food tour')
  await ef.getByLabel('Trip', { exact: true }).fill('Test Log Weekend')
  // Batch 2 (items 4 and 8): Kind is a list, and an experience can belong to more than one trip.
  assert.ok((await ef.getByLabel('Kind').locator('option').allTextContents()).includes('Sports & Events'))
  await ef.getByLabel('Kind').selectOption('Food & Dining')
  await ef.getByRole('button', { name: '+ Another trip' }).click()
  await ef.getByLabel('Trip 2', { exact: true }).fill('Test Island Trip')
  await ef.getByRole('button', { name: 'Add experience' }).click()
  await ef.waitFor({ state: 'detached' })
  assert.equal(await rows.count(), 3)
  const food = (await storedTravel()).experiences.find((e) => e.name === 'Test food tour')
  assert.deepEqual([food.trips, food.category], [['Test Log Weekend', 'Test Island Trip'], 'Food & Dining'])
  assert.match(await page.getByTestId('experience-row').filter({ hasText: 'Test food tour' }).textContent(), /Test Log Weekend.*Test Island Trip/)
  await page.screenshot({ path: `${OUT}/131-experiences.png`, fullPage: true })

  // A place page from Places.
  await travelTab('Places')
  // Batch 3 (TR2): a logged state shows its number of stops; tapping the number opens its place page.
  assert.match(await page.getByTestId('stat-logged').textContent(), /^\d+stops in your Travel Log$/)
  // A logged country on your countries list gets a number badge too; only places on neither list go under "Also in your Travel Log".
  await page.getByRole('button', { name: 'Open Testonia: 1 stop in your Travel Log' }).waitFor()
  assert.equal(await page.getByTestId('logged-places').count(), 0, 'every logged place here already has its own badge')
  await page.getByRole('button', { name: 'Open Colorado: 3 stops in your Travel Log' }).click()
  const place = page.getByTestId('place-log')
  assert.match(await place.getByTestId('place-log-sub').textContent(), /3 stops on 1 trip · average 8 · \d+ experiences? · would go back/)
  // Batch 3 (TR1): Stops and Experiences in two cards, each stop with its date once.
  assert.equal(await place.getByRole('region', { name: 'Stops' }).count(), 1)
  assert.match(await place.getByTestId('place-log-stops').textContent(), /TestvilleTest Log WeekendMar 6, 2026/)
  assert.doesNotMatch(await place.getByTestId('place-log-stops').textContent(), /Test hike|Test museum/, 'only the trip under a stop (Step 228)')
  assert.equal((await storedTravel()).stops.find((s) => s.city === 'Testville').highlights, 'Test hike · Test museum')
  assert.match(await place.getByTestId('place-log-experiences').textContent(), /Test hike ★.*Test food tour.*Test Log Weekend · Test Island Trip/)
  await page.screenshot({ path: `${OUT}/140-place-page.png` })
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click()
  await page.screenshot({ path: `${OUT}/140-places.png`, fullPage: true })
  await page.getByRole('button', { name: 'Open Colorado: 3 stops in your Travel Log' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click()

  // Phone: Travel Log rows open the Journal; a trip opens as a panel.
  await travelTab('Trips')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.getByTestId('trip-phone-journal').click()
    assert.match(await page.getByTestId('log-phone-figures').textContent(), /2 trips · 4 places/)
    await page.getByTestId('journal-phone-row').first().click()
    await page.getByRole('dialog', { name: 'Test Log Weekend' }).getByRole('button', { name: 'Done' }).click()
    await page.screenshot({ path: `${OUT}/131-phone-journal.png` })
    await page.getByTestId('phone-journal').locator('.note-back').click()
    await page.getByTestId('trip-phone-experiences').click()
    await page.getByTestId('experiences-phone-rows').waitFor()
    await page.getByTestId('phone-experiences').locator('.note-back').click()
    await page.getByTestId('trip-phone-next').waitFor()
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }

  // Batch 2 (item 9): marking a trip completed offers to add it to the Journal, once, with its activities.
  const editBeach = async (status) => {
    await tripCard('Test Beach Trip').getByRole('button', { name: 'Edit trip Test Beach Trip' }).click()
    const tf = page.getByTestId('trip-form')
    await tf.getByLabel('Status').selectOption(status)
    await tf.getByRole('button', { name: 'Save' }).click()
    await tf.waitFor({ state: 'detached' })
  }
  await editBeach('booked')
  await editBeach('completed')
  const offer = page.getByTestId('trip-to-log')
  await offer.waitFor()
  assert.equal(await offer.getByLabel('Where').inputValue(), 'Test Coast')
  await page.screenshot({ path: `${OUT}/139-trip-to-log.png` })
  await offer.getByRole('button', { name: 'Add to Journal' }).click()
  await offer.waitFor({ state: 'detached' })
  const t = await storedTravel()
  assert.equal(t.stops.filter((x) => x.trip === 'Test Beach Trip').length, 1)
  await page.getByTestId('journal').getByText('Test Beach Trip').first().waitFor()
  await travelTab('Trips')
  await editBeach('booked')
  await editBeach('completed')
  await page.waitForTimeout(300)
  assert.equal(await page.getByTestId('trip-to-log').count(), 0, 'not offered again once it is in the Journal')
})

await step('Travel (Step 87): Save to Drive makes a Google Doc in the app folder, asks for the Drive permission once, and saving again updates it', async () => {
  await nav('Travel')
  await tripCard('Test Beach Trip').getByRole('button', { name: 'Open trip plan for Test Beach Trip' }).click()
  await page.getByRole('heading', { level: 1, name: 'Test Beach Trip' }).waitFor()
  const status = page.getByTestId('itin-drive-status')
  assert.match(await status.textContent(), /Google Doc in a “Premium Planner Itineraries” folder/)
  await page.getByTestId('itin-drive').click()
  await status.getByText('Saved to Drive just now').waitFor()
  // The first save asked Google for the "files this app creates" permission, on top of the usual ones.
  assert.match(await page.evaluate(() => window.__askedScopes), /auth\/drive\.file/)
  assert.equal(fakeItin.folder, 'itin-folder-1')
  assert.equal(fakeItin.creates, 1)
  const doc = fakeItin.docs['itin-doc-1'].body
  assert.match(doc, /"mimeType":"application\/vnd\.google-apps\.document"/)
  assert.match(doc, /"parents":\["itin-folder-1"\]/)
  assert.match(doc, /"name":"Test Beach Trip Itinerary"/)
  assert.match(doc, /<b>Location:<\/b> Test Coast/)
  assert.match(doc, /<li><b>Hotel: \$450\.50<\/b><\/li>/) // booked, so bold like the Google Docs
  assert.match(doc, /<li>Food: \$100\.00<\/li>/) // not booked
  assert.equal(await status.getByRole('link', { name: 'Open in Drive ↗' }).getAttribute('href'), 'https://docs.google.com/document/d/itin-doc-1/edit')
  assert.equal((await stored()).travel.trips.find((t) => t.name === 'Test Beach Trip').itinerary.drive.fileId, 'itin-doc-1')
  // A change shows "changed since"; saving again updates the same doc, without asking to sign in again.
  await page.getByRole('tab', { name: 'Getting there' }).click()
  await page.getByLabel('Flight airline').fill('Test Air Two')
  await status.getByText('Changed since').waitFor()
  await page.evaluate(() => { window.__askedScopes = null })
  await page.getByTestId('itin-drive').click()
  await page.waitForFunction(() => !document.querySelector('[data-testid="itin-drive-status"]')?.textContent.includes('Changed since'))
  assert.equal(await page.evaluate(() => window.__askedScopes), null)
  assert.equal(fakeItin.creates, 1)
  assert.equal(fakeItin.updates, 1)
  assert.match(fakeItin.docs['itin-doc-1'].body, /Test Air Two/)
  await page.screenshot({ path: `${OUT}/87-itinerary-drive.png` })
  await page.getByRole('button', { name: '‹ Back to Travel' }).click()
  await goBudget() // the next step starts on Budget
})

await step('Budget: disconnecting keeps the transactions and brings back file import', async () => {
  await page.getByRole('button', { name: 'Disconnect spreadsheet' }).click()
  await page.getByRole('button', { name: 'Import & sync' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Import transactions…/ }).waitFor()
  await page.keyboard.press('Escape')
  const saved = await stored()
  assert.equal(saved.budget.sheet, null)
  assert.equal(saved.budget.transactions.length, 6)
})

await step('Other Financials: after disconnecting, the last numbers stay with a note', async () => {
  await goFinance()
  await page.getByTestId('finance-disconnected').waitFor()
  await page.getByTestId('networth-tab').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Refresh now' }).count(), 0)
})

await step('Step 108.3: one tap reconnects the last spreadsheet (Other Financials, Report, Budget)', async () => {
  // Other Financials: the note offers Reconnect with the spreadsheet's name; one tap links and reads it again.
  const button = page.getByTestId('finance-disconnected').getByTestId('sheet-reconnect')
  assert.match(await button.textContent(), /^Reconnect “.+”$/)
  await page.screenshot({ path: `${OUT}/108c-reconnect.png` })
  await button.click()
  await page.getByTestId('finance-disconnected').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Refresh now' }).first().waitFor()
  let saved = await stored()
  assert.ok(saved.budget.sheet?.id, 'linked again')
  assert.deepEqual(saved.budget.lastSheet, saved.budget.sheet)
  // Budget: unlink again; the note and the Import & sync menu both offer Reconnect.
  await goBudget()
  await page.getByRole('button', { name: 'Disconnect spreadsheet' }).click()
  await page.getByTestId('budget-disconnected').getByTestId('sheet-reconnect').waitFor()
  await page.getByRole('button', { name: 'Import & sync' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Reconnect spreadsheet/ }).click()
  await page.getByTestId('budget-disconnected').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Disconnect spreadsheet' }).waitFor()
  // Monthly Report: same note and button.
  await page.getByRole('button', { name: 'Disconnect spreadsheet' }).click()
  await nav('Monthly Report')
  const report = page.getByTestId('report-disconnected')
  await report.getByTestId('sheet-reconnect').click()
  await report.waitFor({ state: 'detached' })
  saved = await stored()
  assert.ok(saved.budget.sheet?.id)
  await goBudget()
  await page.getByRole('button', { name: 'Disconnect spreadsheet' }).click()
  // Leave it unlinked, as the steps after this expect.
  saved = await stored()
  assert.equal(saved.budget.sheet, null)
  assert.ok(saved.budget.lastSheet?.id, 'still remembered')
})

// ---------- Install on this device (Step 15) ----------
// A fresh browser with the offline helper allowed (the tests above block it).
const appContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', deviceScaleFactor: 2 })
const appPage = await appContext.newPage()
appPage.on('console', (m) => m.type() === 'error' && errors.push(`[installed app] ${m.text()}`))
appPage.on('pageerror', (e) => errors.push(`[installed app] ${e.message}`))

await step('Install: the app describes itself for home screens (name "Planner", icons)', async () => {
  await appPage.goto(URL)
  const href = await appPage.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await (await appPage.request.get(new globalThis.URL(href, URL).href)).json()
  assert.equal(manifest.short_name, 'Planner')
  assert.equal(manifest.display, 'standalone')
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'))
  for (const icon of manifest.icons) {
    const res = await appPage.request.get(new globalThis.URL(icon.src, URL).href)
    assert.equal(res.status(), 200, icon.src)
    assert.equal(res.headers()['content-type'], 'image/png')
  }
})

await step('Home-screen shortcuts (Step 185): each one opens its form, Back closes it, and a reload does not open it again', async () => {
  const own = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', deviceScaleFactor: 2, serviceWorkers: 'block' })
  const p = await own.newPage()
  // Closing a form steps Back once; opening the app again before that has happened would be undone by it.
  await p.addInitScript(() => window.addEventListener('popstate', () => (window.wentBack = true)))
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`shortcuts: ${e.message}`))
  const saved = () => p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data') ?? '{}'))
  const greeting = p.getByRole('heading', { name: /Good (morning|afternoon|evening)/ })
  try {
    await p.goto(URL)
    const { shortcuts } = await (await p.request.get(new globalThis.URL('manifest.webmanifest', URL).href)).json()
    for (const s of shortcuts) assert.equal((await p.request.get(new globalThis.URL(s.icons[0].src, URL).href)).status(), 200, s.icons[0].src)
    const open = (name) => p.goto(new globalThis.URL(shortcuts.find((s) => s.name === name).url, URL).href)
    // Expense: the keypad, saved like any other transaction.
    await open('Add expense')
    const form = p.getByRole('dialog')
    await form.waitFor()
    await p.screenshot({ path: `${OUT}/185a-expense.png` })
    assert.equal(new globalThis.URL(p.url()).search, '', 'the address is cleaned')
    await p.waitForTimeout(200)
    await p.evaluate(() => window.history.back())
    await form.waitFor({ state: 'detached' })
    await greeting.waitFor()
    await p.waitForTimeout(100)
    await p.reload()
    await greeting.waitFor()
    assert.equal(await form.count(), 0, 'a reload opens nothing')
    // Task, with today's date.
    await open('Add task')
    await form.waitFor()
    await p.screenshot({ path: `${OUT}/185b-task.png` })
    await form.locator('input[type="text"]').first().fill('Call the dentist')
    await p.keyboard.press('Enter')
    await form.waitFor({ state: 'detached' })
    await p.waitForFunction(() => window.wentBack)
    assert.deepEqual((await saved()).tasks.filter((t) => t.title === 'Call the dentist').map((t) => t.dueDate), [plus(0)])
    // Note: a new one, open and ready. What was just saved is still there after the app restarts.
    await open('Add note')
    await p.getByTestId('note-page').waitFor()
    const after = await saved()
    assert.equal(after.notes.length, 1)
    assert.ok(after.tasks.some((t) => t.title === 'Call the dentist'))
    await p.screenshot({ path: `${OUT}/185c-note.png` })
  } finally {
    await own.close()
  }
})

await step('Install: after the first visit, the app opens with no internet and its pages work', async () => {
  await appPage.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 })
  // Step 191: the privacy page is its own page, also when the app is installed.
  const privacy = await appPage.context().newPage()
  await privacy.goto(`${URL}privacy.html`)
  await privacy.getByRole('heading', { name: 'Privacy', exact: true }).waitFor()
  await privacy.screenshot({ path: `${OUT}/191-privacy.png` })
  await privacy.close()
  await appContext.setOffline(true)
  await appPage.reload()
  await appPage.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }).waitFor()
  await appPage.screenshot({ path: `${OUT}/56-offline-phone.png` })
  // Pages still work offline.
  await phoneGo(appPage, 'Today')
  await appPage.getByTestId('today-phone-summary').waitFor()
  await appContext.setOffline(false)
})

await step('Install: Settings explains how to install on Android when there is no Install button', async () => {
  await phoneGo(appPage, 'Settings')
  // On a phone Settings is a list of sections: open Devices & sync like a person would.
  await appPage.getByTestId('settings-section').filter({ hasText: 'Devices & sync' }).click()
  const card = appPage.getByTestId('install-card')
  await card.getByTestId('install-steps').getByText(/Add to home screen/).waitFor()
  await card.scrollIntoViewIfNeeded()
  await appPage.screenshot({ path: `${OUT}/57-install-steps.png` })
})

await step('Install: when Chrome offers it, an "Install app" button shows; after installing it says Installed', async () => {
  await appPage.evaluate(() => {
    const e = new Event('beforeinstallprompt')
    e.prompt = async () => {}
    e.userChoice = Promise.resolve({ outcome: 'accepted' })
    window.dispatchEvent(e)
  })
  const card = appPage.getByTestId('install-card')
  const button = card.getByRole('button', { name: 'Install app' })
  await button.waitFor()
  await appPage.screenshot({ path: `${OUT}/58-install-button.png` })
  await button.click()
  await button.waitFor({ state: 'detached' })
  await appPage.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
  await card.getByTestId('install-done').getByText('Installed ✓').waitFor()
})

await step('Add to iPhone or iPad (Step 257): Settings shows the taps, on an iPad that says it is a Mac, on an iPhone and on a computer', async () => {
  const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'
  const kinds = [
    { name: 'ipad', viewport: { width: 1210, height: 834 }, platform: 'MacIntel', touch: 5 },
    { name: 'iphone', viewport: { width: 390, height: 844 }, platform: 'iPhone', touch: 5, userAgent: iPhone },
    { name: 'computer', viewport: { width: 1280, height: 820 }, platform: 'Win32', touch: 0 },
    { name: 'added', viewport: { width: 390, height: 844 }, platform: 'iPhone', touch: 5, userAgent: iPhone, added: true },
  ]
  for (const k of kinds) {
    const own = await browser.newContext({ viewport: k.viewport, reducedMotion: 'reduce', serviceWorkers: 'block', ...(k.userAgent ? { userAgent: k.userAgent } : {}) })
    try {
      const p = await own.newPage()
      p.setDefaultTimeout(8000)
      p.on('pageerror', (e) => errors.push(`${k.name}: ${e.message}`))
      await p.addInitScript((d) => {
        Object.defineProperty(navigator, 'platform', { get: () => d.platform })
        Object.defineProperty(navigator, 'maxTouchPoints', { get: () => d.touch })
        if (d.added) Object.defineProperty(navigator, 'standalone', { get: () => true })
      }, k)
      await p.goto(URL)
      assert.equal(await p.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content'), 'Planner')
      if (k.viewport.width < 760) {
        await phoneGo(p, 'Settings')
        await p.getByTestId('settings-section').filter({ hasText: 'Devices & sync' }).click()
      } else {
        await p.getByRole('button', { name: 'Settings', exact: true }).first().click()
        await p.locator('.sc-nav-item').filter({ hasText: 'Devices & sync' }).click()
      }
      if (k.added) {
        // Opened from the home screen: nothing left to add, and what to do when it is empty.
        await p.getByTestId('install-done').getByText('Turn on “Sync across devices” above', { exact: false }).waitFor()
        assert.equal(await p.getByTestId('apple-card').count(), 0)
        continue
      }
      // Android's steps are only for other devices.
      assert.equal(await p.getByTestId('install-steps').count(), k.name === 'computer' ? 1 : 0, k.name)
      await p.getByTestId('apple-card').getByRole('button', { name: 'Show me how' }).click()
      const box = p.getByRole('dialog', { name: 'Add to iPhone or iPad' })
      await box.getByTestId('apple-sync').getByText('Turn on sync first.').waitFor()
      const steps = box.getByTestId('apple-steps').getByRole('listitem')
      assert.equal(await steps.count(), 5)
      await steps.nth(2).getByText('Add to Home Screen').waitFor()
      // Elsewhere the first step gives the address to open.
      assert.equal(await steps.nth(0).locator('code').count(), k.name === 'computer' ? 1 : 0, k.name)
      if (k.name === 'computer') assert.equal(await steps.nth(0).locator('code').textContent(), URL)
      assert.ok(await box.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${k.name}: fits across`)
      await p.screenshot({ path: `${OUT}/257-${k.name}.png` })
      await box.getByRole('button', { name: 'Done' }).click()
      await box.waitFor({ state: 'detached' })
    } finally {
      await own.close()
    }
  }
})

await step('Install: a newly published version waits, shows "Reload", and switches when pressed', async () => {
  // Pretend a new version was published: change the version inside the built helper file
  // (same length, so the test server keeps serving it correctly), then put it back at the end.
  const swFile = `${DIST}/sw.js`
  const original = readFileSync(swFile, 'utf8')
  writeFileSync(swFile, original.replace(/const VERSION = '(\w+)'/, (_, v) => `const VERSION = '${'f'.repeat(v.length)}'`))
  // The new file stays in place until the end, so the check after Reload finds nothing newer.
  try {
    await appPage.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()))
    const notice = appPage.getByTestId('update-notice')
    await notice.waitFor({ timeout: 15000 })
    await appPage.screenshot({ path: `${OUT}/59-update-ready.png` })
    const box = await notice.boundingBox()
    assert.ok(box.y + box.height <= 844, 'the notice is on screen')
    const before = await appPage.evaluate(() => navigator.serviceWorker.controller.scriptURL)
    assert.ok(before)
    await Promise.all([appPage.waitForEvent('load'), notice.getByRole('button', { name: 'Reload' }).click()])
    await appPage.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }).waitFor()
    assert.equal(await appPage.getByTestId('update-notice').count(), 0)
  } finally {
    writeFileSync(swFile, original)
  }
})

await appContext.close()

// ---------- Phone layout (bottom tabs, More menu, + button, compact rows, full-screen forms) ----------
const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true })
const mobile = await mobileContext.newPage()
patientReload(mobile)
mobile.on('pageerror', (e) => errors.push(`phone: ${e.message}`))
const tab = (name) => mobile.locator('.tab', { hasText: name })

await step('Transactions in twice (Step 186): the notice shows what would go, removes only the extra copies, and it can be undone', async () => {
  const own = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 2, serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`doubled: ${e.message}`))
  const rows = Array.from({ length: 12 }, (_, i) => ({ date: plus(-i), type: 'expense', description: `Test Shop ${i}`, category: 'Food', account: 'Test Checking', amount: -(i + 1), notes: '' }))
  const count = () => p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).budget.transactions.length)
  try {
    await p.goto(URL)
    await p.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), {
      version: 35,
      settings: { name: 'Test', moneySource: 'app' },
      tasks: [],
      budget: { categories: [{ id: 'food', name: 'Food', group: 'variable' }], transactions: [...['a', 'b'].flatMap((side) => rows.map((t, i) => ({ ...t, id: `${side}${i}`, origin: 'sheet' }))), { ...rows[0], id: 'mine', origin: 'manual' }] },
    })
    await p.reload()
    await nav('Transactions', p)
    const notice = p.getByTestId('doubled-notice')
    assert.match(await notice.textContent(), /here twice\..*12 are extra copies/)
    await notice.getByRole('button', { name: 'Review' }).click()
    const dialog = p.getByRole('dialog')
    await dialog.getByText('And 6 more.').waitFor()
    await p.screenshot({ path: `${OUT}/186-doubled.png` })
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    assert.equal(await count(), 25, 'nothing goes before you say so')
    await notice.getByRole('button', { name: 'Review' }).click()
    await dialog.getByRole('button', { name: 'Remove 12 copies' }).click()
    await p.getByTestId('doubled-done').waitFor()
    await notice.waitFor({ state: 'detached' })
    await p.waitForTimeout(300)
    assert.equal(await count(), 13)
    await openSettings('Backups', p)
    const undo = p.getByTestId('undo-import')
    await undo.getByText(/Extra copies/).waitFor()
    await undo.getByRole('button', { name: 'Undo import…' }).click()
    await undo.getByRole('button', { name: 'Yes, undo' }).click()
    await p.getByText('Extra copies undone: everything is back as it was before.').waitFor()
    await p.waitForTimeout(300)
    assert.equal(await count(), 25, 'undo puts every copy back')
  } finally {
    await own.close()
  }
})

await step('Usual places (Step 190): tap a place, type the amount, save; the category and card come from the last visit', async () => {
  const own = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`places: ${e.message}`))
  const t = (id, days, description, category, account, origin = 'manual') => ({ id, date: plus(-days), type: 'expense', description, category, account, amount: -20, notes: '', origin })
  try {
    await p.goto(URL)
    await p.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), {
      version: 35,
      settings: { name: 'Test', moneySource: 'app' },
      tasks: [],
      budget: {
        categories: ['Food', 'Gas', 'Clothes'].map((name) => ({ id: name, name, group: 'variable' })),
        accounts: { list: [{ id: 'c', name: 'Test Checking', group: 'cash', balance: 10 }, { id: 'a', name: 'Test Card A', group: 'cards', balance: 0 }, { id: 'b', name: 'Test Card B', group: 'cards', balance: 0 }] },
        transactions: [
          t('1', 9, 'TEST GROCER #12', 'Food', 'Test Card B', 'bank'), t('2', 5, 'TEST GROCER #12', 'Food', 'Test Card B', 'bank'), t('3', 2, 'TEST GROCER #12', 'Food', 'Test Card B', 'bank'),
          t('4', 8, 'Test Fuel', 'Gas', 'Test Card A'), t('5', 1, 'Test Fuel', 'Gas', 'Test Card A'),
          t('6', 3, 'Test Boutique', 'Clothes', 'Test Checking', 'bank'),
        ],
      },
    })
    await p.goto(`${URL}?add=expense`)
    const form = p.getByTestId('tx-form')
    const places = form.getByTestId('tx-places')
    const what = form.getByLabel('Where or what')
    const now = async () => [await what.inputValue(), await form.getByLabel('Category', { exact: true }).inputValue(), await form.getByTestId('tx-account').inputValue()]
    await places.waitFor()
    assert.deepEqual(await places.getByRole('button').allTextContents(), ['Test Grocer', 'Test Fuel'], 'places you went once wait until you type')
    assert.deepEqual(await now(), ['', '', 'Test Card A'], 'starts on the card you last typed spending for')
    // A tap fills it in; another place replaces it; a second tap takes it off.
    await places.getByRole('button', { name: 'Test Grocer' }).tap()
    assert.deepEqual(await now(), ['Test Grocer', 'Food', 'Test Card B'])
    await places.getByRole('button', { name: 'Test Fuel' }).tap()
    assert.deepEqual(await now(), ['Test Fuel', 'Gas', 'Test Card A'])
    await places.getByRole('button', { name: 'Test Fuel' }).tap()
    assert.deepEqual(await now(), ['', '', 'Test Card A'])
    // Typing finds a place you've been to once.
    await what.pressSequentially('bou')
    await places.getByRole('button', { name: 'Test Boutique' }).tap()
    assert.deepEqual(await now(), ['Test Boutique', 'Clothes', 'Test Checking'])
    // Your own choice stays when you pick another place, and somewhere new keeps nothing.
    await what.fill('Somewhere new')
    await what.blur()
    assert.deepEqual(await now(), ['Somewhere new', '', 'Test Card A'])
    await form.getByTestId('tx-account').selectOption('Test Checking')
    await what.fill('')
    await places.getByRole('button', { name: 'Test Grocer' }).tap()
    assert.deepEqual(await now(), ['Test Grocer', 'Food', 'Test Checking'])
    await form.getByTestId('tx-account').selectOption('Test Card B')
    for (const k of ['7', '.', '5']) await form.getByRole('group', { name: 'Number pad' }).getByRole('button', { name: k, exact: true }).tap()
    assert.ok(await form.getByRole('button', { name: 'Save' }).evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight), 'Save is on the screen without scrolling')
    await p.screenshot({ path: `${OUT}/190-usual-places.png` })
    await form.getByRole('button', { name: 'Save' }).tap()
    await form.waitFor({ state: 'detached' })
    await p.waitForTimeout(300)
    const saved = await p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).budget.transactions.at(-1))
    assert.deepEqual([saved.description, saved.category, saved.account, saved.amount, saved.date], ['Test Grocer', 'Food', 'Test Card B', -7.5, plus(0)])
  } finally {
    await own.close()
  }
})

await step('Staying signed in (Step 191): one Google sign-in, then new access by itself; the older window is the fallback', async () => {
  const { handle } = await import('../service/worker.js')
  const driveBefore = fakeDrive.file
  fakeDrive.file = null
  const own = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await useFakeGoogle(own)
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`stay signed in: ${e.message}`))
  await p.clock.install()
  // The real service, talking to a pretend Google.
  const google = { down: false, ended: false, email: 'test@example.com', asked: [], cancel: false }
  const googleTokens = async (_url, { body }) => {
    const f = Object.fromEntries(body)
    google.asked.push(f.grant_type)
    if (google.ended) return new Response('{"error":"invalid_grant"}', { status: 400 })
    const who = Buffer.from(JSON.stringify({ aud: f.client_id, email: google.email, email_verified: true })).toString('base64url')
    return new Response(JSON.stringify({ access_token: `fake-token-${google.asked.length}`, expires_in: 3600, scope: google.scope, ...(f.grant_type === 'authorization_code' ? { refresh_token: 'fake-refresh', id_token: `x.${who}.x` } : {}) }))
  }
  await own.route('https://sign-in.test/**', async (route) => {
    if (google.down) return route.abort()
    const q = route.request()
    const res = await handle(new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.postData() ?? undefined }), { GOOGLE_CLIENT_SECRET: 'fake-secret', ALLOWED_EMAIL: 'test@example.com', APP_URL: URL }, googleTokens)
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() })
  })
  await own.route('https://accounts.google.com/o/oauth2/v2/auth**', (route) => {
    const q = new globalThis.URL(route.request().url()).searchParams
    google.page = Object.fromEntries(q)
    google.scope = q.get('scope')
    const to = `${q.get('redirect_uri')}?state=${q.get('state')}&${google.cancel ? 'error=access_denied' : 'code=fake-code'}`
    return route.fulfill({ contentType: 'text/html', body: `<script>location.href=${JSON.stringify(to)}</script>` })
  })
  await own.route((u) => u.origin + '/' === URL && u.pathname === '/', async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, body: (await res.text()).replace('name="sign-in-service" content=""', 'name="sign-in-service" content="https://sign-in.test/"') })
  })
  const auth = () => p.evaluate(() => JSON.parse(localStorage.getItem('premium-planner:google')))
  const age = () => p.evaluate(() => {
    const a = JSON.parse(localStorage.getItem('premium-planner:google'))
    localStorage.setItem('premium-planner:google', JSON.stringify({ ...a, expiresAt: Date.now() - 1000 }))
  })
  const toast = p.getByTestId('app-toast')
  const status = p.getByTestId('sync-card-status')
  try {
    await p.goto(URL)
    await openSettings('Devices & sync', p)
    const turnOn = p.getByRole('switch', { name: 'Turn on sync (sign in with Google)' })
    // Changing your mind on Google's page.
    google.cancel = true
    await turnOn.click()
    await toast.getByText('Google sign-in was cancelled.').waitFor()
    assert.equal(p.url(), URL, 'the address is clean again')
    google.cancel = false
    // The wrong account is turned away and nothing is kept.
    google.email = 'someone-else@example.com'
    await openSettings('Devices & sync', p)
    await turnOn.click()
    await toast.getByText(/isn’t the Google account/).waitFor()
    assert.equal((await auth())?.pass, undefined)
    google.email = 'test@example.com'
    // Signing in turns sync on.
    await openSettings('Devices & sync', p)
    await turnOn.click()
    await toast.getByText('Signed in to Google').waitFor()
    assert.deepEqual([google.page.access_type, google.page.prompt, google.page.code_challenge_method, p.url()], ['offline', 'consent', 'S256', URL])
    await openSettings('Devices & sync', p)
    await p.getByTestId('stays-signed-in').waitFor()
    await status.getByText(/^Synced/).waitFor()
    const { pass, token } = await auth()
    assert.ok(pass.length > 40 && !pass.includes('fake-refresh'), 'the pass is sealed')
    // Left open, it gets a new hour a few minutes before the old one ends.
    const askedBefore = google.asked.length
    await p.clock.fastForward('54:00')
    await p.waitForTimeout(300)
    assert.equal(google.asked.length, askedBefore, 'not before it is needed')
    await p.clock.fastForward('02:00')
    await p.waitForFunction((t) => JSON.parse(localStorage.getItem('premium-planner:google')).token !== t, token)
    assert.equal(google.asked.length, askedBefore + 1, 'one renewal, not several')
    assert.equal(await p.getByRole('button', { name: 'Sign in with Google' }).count(), 0)
    const renewed = (await auth()).token
    // The hour runs out: opening the app gets a new one without asking.
    await age()
    await p.reload()
    await p.waitForFunction((t) => { const a = JSON.parse(localStorage.getItem('premium-planner:google')); return a.token !== t && a.expiresAt > Date.now() }, renewed)
    assert.equal(google.asked.at(-1), 'refresh_token')
    assert.equal((await auth()).pass, pass)
    assert.equal(await p.getByRole('button', { name: 'Sign in', exact: true }).count(), 0, 'no sign-in asked for')
    // PDF notes (Step 218): the Drive permission is asked for on Google's page too, never in the pop-up
    // window, and the app comes back to the notes on the Air Force page.
    await p.getByRole('button', { name: "Keep this device's copy" }).click() // an empty planner is asked which copy to keep
    await nav('Air Force', p)
    await p.getByRole('button', { name: 'Make my plan' }).click()
    await p.getByRole('button', { name: 'Study', exact: true }).first().click()
    const notes = p.getByTestId('study-notes')
    const popups = own.pages().length
    google.cancel = true
    await notes.getByRole('button', { name: 'Connect Google Drive' }).click()
    await notes.getByRole('alert').getByText('Google sign-in was cancelled.').waitFor()
    google.cancel = false
    await notes.getByRole('button', { name: 'Connect Google Drive' }).click()
    await notes.getByText('Connected to Google Drive. Now tap Add PDFs').waitFor()
    assert.match(google.page.scope, /drive\.file/)
    assert.equal(own.pages().length, popups)
    const chooser = p.waitForEvent('filechooser')
    await notes.getByRole('button', { name: 'Add PDFs' }).click()
    assert.equal((await chooser).isMultiple(), true)
    // The permission outlives the hour.
    await age()
    await p.reload()
    await p.waitForFunction(() => { const a = JSON.parse(localStorage.getItem('premium-planner:google')); return a.expiresAt > Date.now() && a.scopes.some((s) => s.endsWith('drive.file')) })
    const pass2 = (await auth()).pass
    // The service is down: the pass is kept, and Sign in opens Google's older window.
    google.down = true
    await age()
    await p.reload()
    await openSettings('Devices & sync', p)
    await p.getByRole('button', { name: 'Sign in with Google' }).click()
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('premium-planner:google')).token === 'fake-token')
    assert.equal((await auth()).pass, pass2)
    google.down = false
    // Google ends the sign-in: the pass goes, and the app asks again.
    google.ended = true
    await age()
    await p.reload()
    await p.waitForFunction(() => !JSON.parse(localStorage.getItem('premium-planner:google')).pass)
    await openSettings('Devices & sync', p)
    await p.getByRole('button', { name: 'Sign in with Google' }).waitFor()
    await p.screenshot({ path: `${OUT}/191-signed-out.png` })
  } finally {
    fakeDrive.file = driveBefore
    await own.close()
  }
})

await step('Reminders (Step 208): turned on in Settings, the locked list goes to the service, its timer sends one, and the phone shows it', async () => {
  const full = await chromium.launch({ channel: 'chromium' }) // the light test browser never allows notifications
  const own = await full.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true, isMobile: true })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`reminders: ${e.message}`))
  // The real service, with pretend storage and a pretend phone address.
  const { handle, runTimer } = await import('../service/worker.js')
  const kept = new Map()
  const env = {
    GOOGLE_CLIENT_SECRET: 'fake-secret', ALLOWED_EMAIL: 'test@example.com', APP_URL: URL,
    REMINDERS: { get: async (k, type) => (type === 'json' ? JSON.parse(kept.get(k) ?? 'null') : (kept.get(k) ?? null)), put: async (k, v) => void kept.set(k, v), delete: async (k) => void kept.delete(k) },
  }
  const { subtle } = globalThis.crypto
  const EC = { name: 'ECDH', namedCurve: 'P-256' }
  const pair = await subtle.generateKey(EC, true, ['deriveBits'])
  const mine = new Uint8Array(await subtle.exportKey('raw', pair.publicKey))
  const secret = globalThis.crypto.getRandomValues(new Uint8Array(16))
  const pushes = []
  const push = async (url, { body }) => url.startsWith('https://oauth2.') ? new Response('{"access_token":"a"}') : (pushes.push({ url, body }), new Response(null, { status: 201 }))
  const hkdf = async (from, salt, info, n) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: Buffer.from(info) }, await subtle.importKey('raw', from, 'HKDF', false, ['deriveBits']), n * 8))
  const opened = async (body) => {
    const theirs = body.slice(21, 86)
    const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', theirs, EC, false, []) }, pair.privateKey, 256))
    const ikm = await hkdf(shared, secret, Buffer.concat([Buffer.from('WebPush: info\0'), mine, theirs]), 32)
    const key = await subtle.importKey('raw', await hkdf(ikm, body.slice(0, 16), 'Content-Encoding: aes128gcm\0', 16), 'AES-GCM', false, ['decrypt'])
    const out = await subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(ikm, body.slice(0, 16), 'Content-Encoding: nonce\0', 12) }, key, body.slice(86))
    return Buffer.from(out).subarray(0, -1).toString()
  }
  const who = Buffer.from(JSON.stringify({ aud: '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com', email: 'test@example.com', email_verified: true })).toString('base64url')
  const signedIn = await handle(
    new Request('https://sign-in.test/sign-in', { method: 'POST', headers: { origin: new globalThis.URL(URL).origin }, body: '{"code":"c","verifier":"v"}' }), env,
    async () => new Response(JSON.stringify({ access_token: 'a', expires_in: 3600, refresh_token: 'r', id_token: `x.${who}.x` })),
  )
  const { pass } = await signedIn.json()
  await own.route('https://sign-in.test/**', async (route) => {
    const q = route.request()
    const res = await handle(new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.postData() ?? undefined }), env, push)
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() })
  })
  await own.grantPermissions(['notifications'], { origin: new globalThis.URL(URL).origin })
  await p.addInitScript(({ mine, secret, pass, day }) => {
    document.addEventListener('readystatechange', () => document.querySelector('meta[name="sign-in-service"]')?.setAttribute('content', 'https://sign-in.test/'), { once: true })
    // No real notification service in a test: hand out an address that goes nowhere.
    let sub = null
    const keys = { p256dh: new Uint8Array(mine).buffer, auth: new Uint8Array(secret).buffer }
    PushManager.prototype.getSubscription = async () => sub
    PushManager.prototype.subscribe = async ({ applicationServerKey }) => (sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', options: { applicationServerKey }, getKey: (k) => keys[k], unsubscribe: async () => ((sub = null), true) })
    if (localStorage.getItem('premium-planner:google')) return
    localStorage.setItem('premium-planner:google', JSON.stringify({ token: 'a', expiresAt: Date.now() + 3_600_000, scopes: ['x'], pass }))
    localStorage.setItem('premium-planner:data', JSON.stringify({ version: 35, settings: { name: 'Test', moneySource: 'app' }, tasks: [{ id: 'a', title: 'Dentist visit', dueDate: day, time: '10:00', duration: 45, createdAt: '2026-12-01T12:00:00' }] }))
  }, { mine: [...mine], secret: [...secret], pass, day: plus(1) })
  const list = () => JSON.parse(kept.get('list') ?? 'null')
  const until = async (what, why) => {
    for (let i = 0; i < 120; i++) if (await what()) return
    else await p.waitForTimeout(100)
    assert.fail(why)
  }
  try {
    await p.goto(URL)
    await phoneGo(p, 'Settings')
    await p.getByTestId('settings-section').filter({ hasText: 'You' }).first().click()
    const row = p.getByTestId('reminders-row')
    await row.getByRole('button', { name: 'Turn on…' }).click()
    await p.getByText('Reminders are on for this device. Send a test to see one.').waitFor()
    assert.equal(Object.keys(JSON.parse(kept.get('phones'))).length, 1)
    const at = new Date(`${plus(1)}T09:50:00`).getTime()
    const nudge = list().find((i) => i.at === at)
    assert.ok(nudge, 'ten minutes before the task')
    assert.ok(list().some((i) => i.at === new Date(`${plus(1)}T07:30:00`).getTime()), 'and that morning’s summary')
    assert.doesNotMatch(JSON.stringify(list().map((i) => Buffer.from(i.text, 'base64url').toString('latin1'))), /Dentist/, 'the service can’t read it')
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'fits the screen')
    await row.scrollIntoViewIfNeeded()
    await p.screenshot({ path: `${OUT}/208-reminders.png` })
    await row.getByRole('button', { name: 'Send a test' }).click()
    await p.getByText(/the timer in Cloudflare isn’t running yet/).waitFor()
    assert.equal(pushes.length, 1)
    // The timer sends it, and this phone's helper unlocks and shows it with the app's page not involved.
    await runTimer(env, at, push)
    assert.equal(pushes.length, 2)
    const cdp = await own.newCDPSession(p)
    let registrationId = null
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => (registrationId ??= registrations.find((r) => !r.isDeleted)?.registrationId))
    await cdp.send('ServiceWorker.enable')
    await until(() => registrationId, 'the helper is there')
    const shown = () => p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body]))
    const deliver = async (data) => cdp.send('ServiceWorker.deliverPushMessage', { origin: new globalThis.URL(URL).origin, registrationId, data })
    await deliver(await opened(pushes[1].body))
    await until(async () => (await shown()).length, 'a notification shows')
    assert.deepEqual(await shown(), [['Dentist visit', 'At 10:00 AM · 45m']])
    await deliver('damaged')
    await until(async () => (await shown()).length === 2, 'something always shows')
    assert.ok((await shown()).some(([, body]) => body === 'You have a reminder.'))
    // Hiding the details and switching timed tasks off reach the service by themselves.
    const before = kept.get('list')
    await row.getByRole('switch', { name: 'Hide the details' }).click()
    await row.getByRole('switch', { name: 'Timed tasks' }).click()
    await until(() => kept.get('list') !== before, 'the new choices go out')
    assert.equal(list().some((i) => i.at === at), false)
    // A tapped reminder opens Today.
    // Step 222: balances are part of the morning summary; one that is only about them opens Accounts.
    assert.equal(await row.getByRole('switch', { name: 'Balances' }).isChecked(), true)
    await row.scrollIntoViewIfNeeded()
    await p.screenshot({ path: `${OUT}/222-balances.png` })
    await p.goto(`${URL}?open=balances`)
    await p.locator('.page-chips').getByRole('button', { name: 'Net worth', exact: true, pressed: true }).or(p.locator('.page-chips [aria-current]').filter({ hasText: 'Net worth' })).first().waitFor()
    assert.equal(p.url(), URL)
    await p.goto(`${URL}?open=today`)
    await p.getByTestId('today-phone-summary').waitFor()
    assert.equal(p.url(), URL)
    // Step 269: tapping the morning summary itself opens JARVIS with the briefing, over Today; a task's nudge doesn't.
    const tap = (tag) =>
      own.serviceWorkers()[0].evaluate((tag) => {
        self.dispatchEvent(Object.assign(new ExtendableEvent('notificationclick'), { notification: { close() {}, tag }, waitUntil() {} }))
      }, tag)
    await tap('task-1-2027-03-03')
    await p.waitForTimeout(300)
    assert.equal(await p.getByTestId('jarvis').count(), 0)
    await tap('day-2027-03-03')
    await p.getByTestId('jarvis').waitFor()
    await p.getByTestId('jarvis').getByRole('button', { name: 'Close JARVIS' }).click()
    await p.getByTestId('jarvis').waitFor({ state: 'detached' })
    await p.getByTestId('today-phone-summary').waitFor()
    // A lost phone (Step 220): the others are forgotten, this one signs up again at once.
    await phoneGo(p, 'Settings')
    await p.getByTestId('settings-section').filter({ hasText: 'You' }).first().click()
    const mineOnly = Object.keys(JSON.parse(kept.get('phones')))
    kept.set('phones', JSON.stringify({ ...JSON.parse(kept.get('phones')), 'lost-phone-1': { endpoint: 'https://fcm.googleapis.com/fcm/send/lost', p256dh: 'x', auth: 'x' } }))
    await row.getByRole('button', { name: 'Stop on other devices' }).click()
    await p.getByText(/Reminders are stopped on your other devices/).waitFor()
    assert.deepEqual(Object.keys(JSON.parse(kept.get('phones'))), mineOnly)
    assert.ok(list().length)
    await row.scrollIntoViewIfNeeded()
    await p.screenshot({ path: `${OUT}/220-lost.png` })
    // Off: the service forgets the phone and the list.
    await row.getByRole('button', { name: 'Turn off' }).click()
    await p.getByText('Reminders are off for this device.').waitFor()
    await until(() => !kept.has('phones') && !kept.has('list'), 'nothing is left there')
  } finally {
    await full.close()
  }
})

await step('Phone: the Back button goes back one thing at a time and only leaves from Home (Step 181)', async () => {
  const own = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: true, isMobile: true })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`back button: ${e.message}`))
  const steps = () => p.evaluate(() => window.history.state?.ppBack ?? 0)
  const settled = (n) => p.waitForFunction((want) => (window.history.state?.ppBack ?? 0) === want, n)
  const back = () => p.evaluate(() => window.history.back())
  const title = (name) => p.getByRole('heading', { name, level: 1 }).waitFor()
  try {
    await p.goto('about:blank')
    await p.goto(URL)
    await p.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), {
      version: 35,
      settings: { name: 'Test' },
      tasks: [{ id: 'a', title: 'Water the plants', dueDate: plus(0), createdAt: '2026-12-01T12:00:00' }],
      notes: [{ id: 'n1', title: 'Garden ideas', body: 'Tomatoes', createdAt: '2026-12-01T12:00:00', updatedAt: '2026-12-01T12:00:00' }],
      bills: [{ id: 'b1', name: 'Phone', amount: 40, dueDate: plus(3), repeat: { unit: 'month', interval: 1 } }],
    })
    await p.reload()
    await p.getByRole('heading', { name: /Good / }).waitFor()
    // Section → page → panel: Back undoes them one by one.
    const chip = (name) => p.locator('.page-chips').getByRole('button', { name, exact: true })
    await p.locator('.tab', { hasText: 'Wealth' }).click()
    await title('Wealth overview')
    await chip('Bills').click()
    await title('Bills')
    await settled(2)
    await p.locator('.tab-add').click()
    await p.getByTestId('new-menu').waitFor()
    await settled(3)
    await back()
    await p.getByTestId('new-menu').waitFor({ state: 'detached' })
    await title('Bills')
    await back()
    await title('Wealth overview')
    // Going there yourself leaves no extra press behind.
    await chip('Bills').click()
    await title('Bills')
    await settled(2)
    await chip('Overview').click()
    await title('Wealth overview')
    await settled(1)
    // A level inside a page: an open note goes back to the list, then the section's first page, then Home.
    await phoneGo(p, 'Notes')
    await p.locator('.note-item').first().click()
    await p.getByTestId('note-page').waitFor()
    await settled(3)
    await back()
    await p.getByTestId('note-page').waitFor({ state: 'detached' })
    await p.locator('.note-item').first().waitFor()
    await back()
    await title('Today')
    // A search comes back with its words and results.
    await p.locator('.top-bar').getByRole('button', { name: /search/i }).click()
    const box = p.locator('.top-bar input')
    await box.fill('Garden')
    await p.locator('.main').getByText('Garden ideas').first().click()
    await p.getByTestId('note-page').waitFor()
    await settled(3)
    await back()
    await p.locator('.main').getByText('Garden ideas').first().waitFor()
    assert.equal(await box.inputValue(), 'Garden')
    await back()
    await title('Today')
    await back()
    await p.getByRole('heading', { name: /Good / }).waitFor()
    await settled(0)
    // Two quick presses, and a reload in the middle, leave nothing behind.
    await p.locator('.tab', { hasText: 'Wealth' }).click()
    await chip('Bills').click()
    await title('Bills')
    await settled(2)
    await p.evaluate(() => (window.history.back(), window.history.back()))
    await p.getByRole('heading', { name: /Good / }).waitFor()
    await p.locator('.tab', { hasText: 'Life' }).click()
    await settled(1)
    await p.reload()
    await p.getByRole('heading', { name: /Good / }).waitFor()
    await settled(0)
    assert.equal(await steps(), 0)
    // From Home, Back leaves the app.
    await back().catch(() => {}) // the page is gone before it can answer
    await p.waitForURL('about:blank')
  } finally {
    await own.close()
  }
})

await step('Phone (Step 206): Home · Wealth · + · Planner · Life; a section opens on its first page, with its other pages in a row', async () => {
  await mobile.goto(URL)
  const t = (id, title, o = {}) => ({ id, title, dueDate: plus(0), createdAt: '2026-12-01T12:00:00', ...o })
  await mobile.evaluate(
    (d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)),
    {
      version: 6,
      settings: { name: 'Sam', billsMoved: true },
      projects: [{ id: 'p1', name: 'Garden project', color: '#7db8ff' }],
      tasks: [
        t('a', 'Water the plants', { category: 'household', time: '08:00', duration: 15 }),
        t('b', 'Email the landlord', { category: 'admin' }),
        t('c', 'Buy seeds', { category: 'errands', projectId: 'p1' }),
      ],
      bills: [{ id: 'b1', name: 'Phone', amount: 40, dueDate: plus(3), repeat: { unit: 'month', interval: 1 } }],
    },
  )
  await mobile.reload()
  await mobile.getByRole('heading', { name: /Good (morning|afternoon|evening), Sam/ }).waitFor()
  assert.equal(await mobile.locator('.sidebar').isVisible(), false)
  assert.deepEqual(await mobile.locator('.tab .tab-label').allTextContents(), ['Home', 'Wealth', 'Planner', 'Life'])
  assert.match(await tab('Home').getAttribute('class'), /is-active/)
  assert.equal(await tab('Planner').locator('.tab-badge').textContent(), '3', 'tasks left today')
  // The + sits in the middle of the bar, round, and lifted above it.
  const plusBox = await mobile.locator('.tab-add').boundingBox()
  assert.ok(Math.abs(plusBox.width - plusBox.height) < 1 && plusBox.width >= 56, 'a big round button')
  assert.ok(Math.abs(plusBox.x + plusBox.width / 2 - (await mobile.evaluate(() => innerWidth)) / 2) < 2, 'in the middle')
  await tab('Wealth').click()
  assert.equal(await mobile.locator('.top-bar .top-title').textContent(), 'Wealth')
  await mobile.getByTestId('overview-phone-networth').waitFor()
  await mobile.locator('.page-chip', { hasText: 'Bills' }).click()
  await mobile.getByRole('heading', { name: 'Bills', level: 1 }).waitFor()
  assert.match(await tab('Wealth').getAttribute('class'), /is-active/, 'Wealth stays lit on its pages')
  assert.equal(await mobile.locator('.page-chip[aria-current="page"]').textContent(), 'Bills')
  await tab('Planner').click()
  assert.match(await mobile.getByTestId('today-phone-summary').textContent(), /^3 left/)
  await mobile.locator('.top-calendar').click()
  assert.equal(await mobile.locator('.top-bar .top-title').textContent(), 'Calendar')
  // On a phone the Planner opens on Week (a computer opens on Month): a strip of 7 days (Step 94).
  await mobile.getByTestId('planner-strip').waitFor()
  assert.equal(await mobile.getByRole('button', { name: 'Week', exact: true }).getAttribute('aria-pressed'), 'true')
  const box = await mobile.locator('.tab-bar').boundingBox()
  const screenH = await mobile.evaluate(() => innerHeight)
  assert.ok(box.y + box.height <= screenH + 1 && box.y > screenH - 160, 'tabs sit at the bottom of the screen')
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
})

await step('Phone (Step 206): the page buttons and tabs reach every page, the open one is always in sight, and Settings is on Home', async () => {
  const chips = () => mobile.locator('.page-chip').allTextContents()
  await tab('Wealth').click()
  assert.deepEqual(await chips(), ['Overview', 'Budget', 'Transactions', 'Bills', 'Net worth', 'Cards', 'Reports'])
  await tab('Life').click()
  assert.deepEqual(await chips(), ['Travel', 'Books', 'Recipes', 'Health', 'Air Force', 'Year'])
  await tab('Planner').click()
  assert.deepEqual(await chips(), ['Today', 'Projects', 'Habits', 'Notes'])
  const wide = []
  for (const name of Object.keys(PHONE_PAGE)) {
    await phoneGo(mobile, name)
    await mobile.locator('.page-loading').waitFor({ state: 'detached' })
    const m = await mobile.evaluate(() => {
      const on = document.querySelector('.page-chip.is-active, .top-calendar.is-active').getBoundingClientRect()
      return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, seen: on.left >= 0 && on.right <= innerWidth, h1: document.querySelectorAll('.main h1').length }
    })
    if (m.over > 0 || !m.seen || m.h1 < 1) wide.push(`${name}: ${JSON.stringify(m)}`)
  }
  assert.deepEqual(wide, [], 'every page fits, says what it is, and its button is in sight')
  await phoneGo(mobile, 'Settings')
  await mobile.getByTestId('settings-section').first().waitFor()
  assert.equal(await mobile.locator('.page-chips').count(), 0)
  // Step 177: Projects lists every project; tapping one opens it.
  await phoneGo(mobile, 'Projects')
  assert.match(await mobile.getByTestId('project-row').textContent(), /Garden project.*no target.*0 of 1 done.*Buy seeds/)
  await mobile.screenshot({ path: `${OUT}/177-projects-phone.png` })
  await mobile.getByTestId('project-row').getByRole('button').click()
  await mobile.getByRole('button', { name: '‹ All projects' }).waitFor()
  await mobile.getByRole('heading', { name: 'Garden project', level: 1 }).waitFor()
  assert.match(await tab('Planner').getAttribute('class'), /is-active/, 'Planner is lit while on a project')
})

await step('Phone: Search in the top bar opens a search box in the top bar; results show as you type; Cancel goes back', async () => {
  await mobile.getByRole('button', { name: 'Search', exact: true }).click()
  const box = mobile.locator('.top-bar').getByRole('searchbox', { name: 'Search tasks' })
  assert.equal(await box.evaluate((el) => el === document.activeElement), true, 'ready to type')
  assert.equal(await mobile.locator('.sidebar').isVisible(), false, 'the menu stays closed')
  await mobile.keyboard.type('landlord')
  await mobile.getByRole('heading', { name: 'Results for “landlord”' }).waitFor() // no Enter needed
  await mobile.keyboard.press('Enter')
  assert.equal(await box.evaluate((el) => el === document.activeElement), false, 'Enter hides the keyboard; results stay')
  await mobile.getByRole('heading', { name: 'Results for “landlord”' }).waitFor()
  await mobile.locator('.top-bar').getByRole('button', { name: 'Cancel' }).click()
  await mobile.getByRole('heading', { name: 'Garden project', level: 1 }).waitFor() // back where it started
  assert.equal(await mobile.locator('.top-bar').getByRole('searchbox').count(), 0)
  // Picking a tab while searching also closes the search.
  await mobile.getByRole('button', { name: 'Search', exact: true }).click()
  await mobile.keyboard.type('plants')
  await tab('Home').click()
  assert.equal(await mobile.locator('.top-bar').getByRole('searchbox').count(), 0)
})

await step('Phone: compact task rows; tap a task to edit, delete is inside the form', async () => {
  await phoneGo(mobile, 'Today')
  const row = mobile.getByTestId('task').filter({ hasText: 'Email the landlord' })
  await row.waitFor()
  assert.equal(await row.getByRole('button', { name: 'Delete "Email the landlord"' }).isVisible(), false)
  assert.equal(await row.locator('.meta-priority').isVisible(), false)
  const h = (await row.boundingBox()).height
  assert.ok(h <= 72, `row is ${h}px tall`)
  await mobile.screenshot({ path: `${OUT}/71-phone-today.png` })
  await row.locator('.task-body').click()
  const form = mobile.getByRole('dialog')
  await form.getByRole('heading', { name: 'Edit task' }).waitFor()
  await form.getByRole('button', { name: 'Delete' }).click()
  await mobile.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  assert.equal(await mobile.getByTestId('task').filter({ hasText: 'Email the landlord' }).count(), 0)
})

await step('Phone: Notes are a list, then the note as its own screen with a way back', async () => {
  await phoneGo(mobile, 'Notes')
  await mobile.getByRole('heading', { level: 1, name: 'Notes' }).waitFor()
  await phoneAdd(mobile, 'Note')
  const pageCard = mobile.getByTestId('note-page')
  await pageCard.getByLabel('Note title').fill('Phone note')
  await pageCard.getByLabel('Note text').fill('Written on a phone')
  assert.equal(await mobile.getByTestId('note-item').count(), 0, 'the list is hidden while a note is open')
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
  await mobile.screenshot({ path: `${OUT}/80-phone-note.png` })
  await pageCard.getByRole('button', { name: 'All notes' }).click()
  await mobile.getByTestId('note-item').filter({ hasText: 'Phone note' }).waitFor()
  assert.equal(await mobile.getByTestId('note-page').count(), 0)
  await mobile.getByTestId('note-item').filter({ hasText: 'Phone note' }).click()
  assert.equal(await mobile.getByTestId('note-page').getByLabel('Note title').inputValue(), 'Phone note')
  // Back to Today, where the next checks start.
  await phoneGo(mobile, 'Today')
  await mobile.getByTestId('task').first().waitFor()
})

await step('Phone: Today, Upcoming, Completed, Important Dates and Notes are short pages (Step 94: TD1, UP1, CO1, ID1, NT1)', async () => {
  const fits = async (name) => {
    const r = await mobile.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, h: document.documentElement.scrollHeight }))
    assert.ok(r.over <= 0, `${name} is ${r.over}px too wide`)
    assert.ok(r.h <= 844 * 1.6, `${name} is ${(r.h / 844).toFixed(1)} screens long`)
  }
  // Today: one line of facts, then habits and the lists; no day ribbon.
  await phoneGo(mobile, 'Today')
  const sum = mobile.getByTestId('today-phone-summary')
  await sum.waitFor()
  assert.match(await sum.textContent(), /\d+ left|All done|Nothing due/)
  assert.equal(await mobile.locator('.today-ribbon-head').count(), 0, 'no day ribbon on a phone')
  await fits('Today')
  // Upcoming: no row of urgent cards; groups and rows instead.
  await phoneGo(mobile, 'Upcoming')
  await mobile.getByRole('heading', { level: 1, name: 'Upcoming' }).waitFor()
  assert.equal(await mobile.getByTestId('urgent-cards').count(), 0)
  await fits('Upcoming')
  // Completed: four figures, then a row per day that opens in a panel.
  await phoneGo(mobile, 'Completed')
  await mobile.getByTestId('completed-strip').waitFor()
  assert.equal(await mobile.getByTestId('journal-day').count(), 0, 'days are rows, not cards')
  if (await mobile.getByTestId('completed-day-row').count()) {
    await mobile.getByTestId('completed-day-row').first().click()
    await mobile.getByRole('dialog').getByTestId('journal-day').waitFor()
    await mobile.keyboard.press('Escape')
    await mobile.getByRole('dialog').waitFor({ state: 'detached' })
  }
  await fits('Completed')
  // Important Dates: no month headings on a phone.
  await phoneGo(mobile, 'Important Dates')
  await mobile.getByRole('heading', { level: 1, name: 'Important Dates' }).waitFor()
  assert.equal(await mobile.getByTestId('dates-month').count(), 0)
  await fits('Important Dates')
  // Notes: one category menu beside search instead of chips that scroll sideways.
  await phoneGo(mobile, 'Notes')
  await mobile.getByLabel('Show category').waitFor()
  assert.equal(await mobile.locator('.notes-chips').count(), 0)
  await fits('Notes')
  await phoneGo(mobile, 'Today')
  await mobile.getByTestId('task').first().waitFor()
})

await step('Phone (Step 206): the center + slides up Expense, Task and eleven more; Task opens a short form in a panel', async () => {
  await mobile.locator('.tab-add').click()
  const menu = mobile.getByTestId('new-menu')
  assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Expense', 'Task', 'Bill', 'Note', 'Date', 'Event', 'Habit', 'Project', 'Trip', 'Health log', 'Book', 'Recipe', 'Routine'])
  await mobile.waitForTimeout(250)
  await mobile.screenshot({ path: `${OUT}/72a-phone-add.png` })
  await mobile.locator('.new-menu-backdrop').click({ position: { x: 100, y: 60 } })
  await menu.waitFor({ state: 'detached' })
  await phoneAdd(mobile, 'Task')
  const dialog = mobile.getByRole('dialog')
  await mobile.waitForTimeout(250) // let it finish sliding up
  // Step 123: the panel itself has the focus (so the keyboard stays inside it), but no box is typed into yet.
  assert.ok(!['INPUT', 'TEXTAREA', 'SELECT'].includes(await mobile.evaluate(() => document.activeElement?.tagName)), 'no box is typed into yet, so the keyboard stays away')
  const box = await dialog.boundingBox()
  const [vw, vh] = await mobile.evaluate(() => [innerWidth, innerHeight])
  assert.ok(box.width >= vw - 1, 'full width')
  assert.ok(Math.abs(box.y + box.height - vh) <= 1, `sits on the bottom edge (${box.y + box.height})`)
  assert.ok(box.y > 150, `the page stays visible above it (top at ${box.y})`)
  const save = await dialog.getByRole('button', { name: 'Add task' }).boundingBox()
  assert.ok(save.y < box.y + 120, 'Save is near the top of the panel')
  // Short at first: Title, Due date and Category only.
  assert.equal(await dialog.getByLabel('Due date').isVisible(), true)
  assert.equal(await dialog.getByLabel('Category').isVisible(), true)
  for (const label of ['Time', 'Project', 'Status', 'Repeat']) assert.equal(await dialog.getByLabel(label, { exact: true }).count(), 0, `${label} is hidden`)
  assert.equal(await dialog.getByPlaceholder('Optional details').count(), 0, 'Notes is hidden')
  await mobile.screenshot({ path: `${OUT}/72-phone-form.png` })
  await dialog.getByPlaceholder('What needs to get done?').fill('Fix the gate')
  await dialog.getByRole('button', { name: /More options/ }).click()
  assert.equal(await dialog.getByLabel('Time', { exact: true }).isVisible(), true, 'More options shows the rest')
  await dialog.getByPlaceholder('Optional details').fill('Before the weekend')
  await dialog.getByRole('button', { name: 'Add task' }).click()
  await mobile.getByTestId('task').filter({ hasText: 'Fix the gate' }).waitFor()
  // A task that uses an extra field (here Notes) opens with everything shown.
  await mobile.getByTestId('task').filter({ hasText: 'Fix the gate' }).locator('.task-body').click()
  assert.equal(await mobile.getByRole('dialog').getByPlaceholder('Optional details').inputValue(), 'Before the weekend')
  assert.equal(await mobile.getByRole('dialog').getByRole('button', { name: /More options/ }).count(), 0)
  // Small questions are a short panel too.
  await mobile.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  const confirm = await mobile.getByRole('dialog').boundingBox()
  assert.ok(confirm.height < 400, 'confirm is a small panel')
  await mobile.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  // Swiping down on the title closes a panel.
  await phoneAdd(mobile, 'Task')
  await mobile.getByRole('dialog').locator('.modal-header').evaluate((el) => {
    const touch = (y) => new Touch({ identifier: 1, target: el, clientX: 100, clientY: y })
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(300)], changedTouches: [touch(300)] }))
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(420)] }))
  })
  assert.equal(await mobile.getByRole('dialog').count(), 0, 'closed by swiping down')
})

await step('Phone: + then Bill adds a bill; Home and Planner screenshots', async () => {
  await phoneGo(mobile, 'Bills')
  await phoneAdd(mobile, 'Bill')
  await mobile.getByTestId('bill-form').waitFor()
  assert.notEqual(await mobile.evaluate(() => document.activeElement?.tagName), 'INPUT', 'the bill form does not open the keyboard either')
  await mobile.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await tab('Home').click()
  await mobile.getByRole('heading', { name: /Good (morning|afternoon|evening), Sam/ }).waitFor()
  await mobile.screenshot({ path: `${OUT}/73-phone-home.png` })
  await phoneGo(mobile, 'Planner')
  await mobile.getByTestId('planner-phone-day').waitFor()
  await mobile.screenshot({ path: `${OUT}/74-phone-planner.png` })
})

await step('Phone (Step 206): Home is the greeting, then left to spend (once there is money), Today and Coming up; ticking works there', async () => {
  await tab('Home').click()
  await mobile.locator('.top-bar').getByRole('heading', { name: /Good (morning|afternoon|evening), Sam/, level: 1 }).waitFor()
  assert.equal(await mobile.getByTestId('phone-left').count(), 0, 'no money card without money')
  assert.deepEqual(await mobile.locator('.phone-home h2').allTextContents(), ['Today · 3 left', 'Coming up'])
  const today = mobile.getByTestId('phone-home-today')
  assert.equal(await today.getByTestId('life-task').count(), 3, 'the next three tasks')
  assert.equal(await today.getByTestId('life-task').locator('.phone-row-title').first().textContent(), 'Water the plants')
  assert.ok((await mobile.getByTestId('life-coming').count()) > 0)
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
  const h = await mobile.evaluate(() => document.querySelector('.main').scrollHeight / window.innerHeight)
  assert.ok(h < 1.4, `Home is short (${h.toFixed(2)} screens)`)
  await mobile.screenshot({ path: `${OUT}/73a-phone-dashboard.png` })
  await today.getByRole('button', { name: 'Mark "Water the plants" as done' }).click()
  await mobile.getByRole('heading', { name: 'Today · 2 left' }).waitFor()
  await phoneGo(mobile, 'Today')
  await mobile.getByRole('button', { name: 'Mark "Water the plants" as not done' }).click()
})

await step('Phone (Step 206): swiping a task to the right finishes it; a short swipe or a scroll does not', async () => {
  await phoneGo(mobile, 'Today')
  const row = mobile.getByTestId('task').filter({ hasText: 'Water the plants' })
  await row.scrollIntoViewIfNeeded()
  const cdp = await mobile.context().newCDPSession(mobile)
  const swipe = async (dx, dy = 0) => {
    const b = await row.boundingBox()
    const [x, y] = [b.x + 120, b.y + b.height / 2]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await mobile.waitForTimeout(150)
  }
  const done = async () => /is-done/.test(await row.getAttribute('class'))
  await swipe(50)
  assert.equal(await done(), false, 'too short')
  await swipe(20, -120)
  assert.equal(await done(), false, 'scrolling')
  assert.equal(await mobile.getByRole('dialog').count(), 0, 'and it does not open the task')
  await swipe(170)
  assert.equal(await done(), true)
  await mobile.waitForTimeout(400)
  await row.getByRole('button', { name: /as not done/ }).click()
  assert.equal(await done(), false)
})

await step('Fingerprint lock (Step 206): off at first; turning it on needs a PIN and a fingerprint; it locks when opened, hides the app, and opens by either', async () => {
  const own = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: true, isMobile: true })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`lock: ${e.message}`))
  try {
    const cdp = await own.newCDPSession(p)
    await cdp.send('WebAuthn.enable')
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    })
    const person = (isUserVerified) => cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified })
    const lock = p.getByTestId('lock-screen')
    const reopen = async () => {
      // Like closing the app and opening it again: this tab no longer remembers it was just in use.
      await p.evaluate(() => sessionStorage.setItem('test-reopen', '1'))
      await p.reload()
    }
    await p.addInitScript(() => {
      if (!sessionStorage.getItem('test-reopen')) return
      sessionStorage.removeItem('test-reopen')
      sessionStorage.removeItem('premium-planner:lock-seen')
    })
    await p.goto(URL)
    await p.locator('.tab-add').waitFor()
    await phoneGo(p, 'Settings')
    await p.getByTestId('settings-section').filter({ hasText: 'You' }).first().click()
    await p.getByTestId('lock-row').getByRole('button', { name: 'Turn on…' }).click()
    const form = p.getByRole('dialog', { name: 'Turn on fingerprint lock' })
    const pin = async (a, b) => {
      await form.getByLabel('New PIN', { exact: true }).fill(a)
      await form.getByLabel('New PIN again').fill(b)
      await form.getByRole('button', { name: 'Add fingerprint' }).click()
    }
    await pin('12', '12')
    await form.getByText('Choose a PIN of 4 to 8 numbers.').waitFor()
    await pin('2580', '2581')
    await form.getByText('The two PINs aren’t the same.').waitFor()
    await pin('2580', '2580')
    await p.getByText('Fingerprint lock is on for this device.').waitFor()
    assert.equal(await p.evaluate(() => JSON.stringify(localStorage).includes('2580')), false, 'the PIN is not kept as typed')
    assert.equal(await p.evaluate(() => (window.premiumPlannerStore.getItem('premium-planner:data') ?? '').includes('credentialId')), false, 'not part of your data')
    // A reload straight away does not ask; opening the app again does, and the fingerprint opens it.
    await p.reload()
    await p.locator('.tab-add').waitFor()
    assert.equal(await lock.count(), 0)
    await reopen()
    await p.locator('.tab-add').waitFor()
    // The wrong finger: it stays locked, with nothing of the app drawn.
    await person(false)
    await reopen()
    await lock.waitFor()
    assert.equal(await p.locator('.app').count(), 0, 'the app is not on the page')
    await p.screenshot({ path: `${OUT}/206-lock-phone.png` })
    await lock.getByRole('button', { name: 'Use PIN instead' }).click()
    await lock.getByLabel('PIN', { exact: true }).fill('0000')
    await lock.getByRole('button', { name: 'Unlock' }).click()
    await lock.getByText('That’s not the PIN.').waitFor()
    await lock.getByLabel('PIN', { exact: true }).fill('2580')
    await lock.getByRole('button', { name: 'Unlock' }).click()
    await p.locator('.tab-add').waitFor()
    // Away for more than 5 minutes: it locks over the open app, which keeps what you were typing.
    await phoneAdd(p, 'Task')
    await p.getByPlaceholder('What needs to get done?').fill('Half typed')
    const show = (state) =>
      p.evaluate((s) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s })
        document.dispatchEvent(new Event('visibilitychange'))
      }, state)
    await show('hidden')
    await show('visible')
    assert.equal(await lock.count(), 0, 'a quick look elsewhere does not lock it')
    await show('hidden')
    await p.evaluate(() => sessionStorage.setItem('premium-planner:lock-seen', String(Date.now() - 6 * 60_000)))
    await show('visible')
    await lock.waitFor()
    assert.equal(await p.locator('.lock-app').evaluate((el) => el.inert), true, 'nothing underneath can be reached')
    await person(true)
    await lock.getByRole('button', { name: 'Unlock with fingerprint' }).click()
    await lock.waitFor({ state: 'detached' })
    assert.equal(await p.getByPlaceholder('What needs to get done?').inputValue(), 'Half typed')
    await p.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    // Turning it off takes the PIN or the fingerprint.
    await phoneGo(p, 'Settings')
    await p.getByTestId('settings-section').filter({ hasText: 'You' }).first().click()
    await p.getByTestId('lock-row').getByRole('button', { name: 'Turn off…' }).click()
    await p.getByRole('dialog').getByLabel('Your PIN').fill('2580')
    await p.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click()
    await p.getByText('Fingerprint lock is off.').waitFor()
    await reopen()
    await p.locator('.tab-add').waitFor()
    assert.equal(await lock.count(), 0)
  } finally {
    await own.close()
  }
})

await step('Phone: Budget is what is left, then a row per category; tapping one changes its plan (Step 206)', async () => {
  const month = plus(0).slice(0, 7)
  await mobile.evaluate((m) => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    d.budget = {
      categories: [
        { id: 'groceries', name: 'Groceries', group: 'variable' },
        { id: 'gas', name: 'Gas', group: 'variable' },
        { id: 'household-supplies', name: 'Household Supplies', group: 'variable' },
      ],
      plans: { [m]: { groceries: 300, gas: 100 } },
      transactions: [
        { date: `${m}-01`, description: 'Shop', category: 'Groceries', type: 'expense', amount: -1234.56 },
        { date: `${m}-01`, description: 'Fuel', category: 'Gas', type: 'expense', amount: -90 },
      ],
      importedAt: new Date().toISOString(),
    }
    localStorage.setItem('premium-planner:data', JSON.stringify(d))
  }, month)
  await mobile.reload()
  await phoneGo(mobile, 'Budget')
  assert.match(await mobile.getByTestId('budget-phone-summary').textContent(), /\$925 over plan.*\$1,325 of \$400 spent/)
  const rows = mobile.getByTestId('budget-phone-row')
  assert.deepEqual(await rows.locator('.phone-row-title').allTextContents(), ['Groceries', 'Gas'])
  assert.match(await rows.nth(0).textContent(), /Groceries\$935 over\$1,235 of \$300/)
  // "Edit plan" lists every category, also the ones with nothing planned or spent.
  await mobile.getByRole('button', { name: 'Edit plan' }).click()
  assert.equal(await mobile.getByTestId('budget-phone-plan').locator('li').count(), 3)
  await mobile.keyboard.press('Escape')
  await mobile.getByRole('dialog').waitFor({ state: 'detached' })
  // Tap Gas to change its plan.
  await rows.nth(1).click()
  const sheet = mobile.getByRole('dialog', { name: 'Gas' })
  await sheet.getByLabel('Planned for Gas').fill('120')
  await sheet.getByRole('button', { name: 'Save plan' }).click()
  assert.match(await rows.nth(1).textContent(), /Gas\$30 left\$90 of \$120/)
  const plan = await mobile.evaluate((m) => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).budget.plans[m].gas, month)
  assert.equal(plan, 120)
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `the page is ${overflow}px too wide`)
  await mobile.screenshot({ path: `${OUT}/75-phone-budget.png` })
})

await step('Phone: Budget import buttons sit behind one "Import & sync" button that lists each action', async () => {
  // (Still on the Budget page from the step before.)
  for (const name of ['Import plan…', 'Import transactions…', 'Connect spreadsheet']) {
    assert.equal(await mobile.getByRole('button', { name, exact: true }).count(), 0, `${name} is not on the page itself`)
  }
  await mobile.getByRole('button', { name: 'Import & sync' }).click()
  const menu = mobile.getByRole('dialog', { name: 'Import & sync' })
  assert.equal(await menu.evaluate((el) => el.classList.contains('is-sheet')), true, 'fills the screen')
  const labels = await menu.locator('.action-list-label').allTextContents()
  assert.deepEqual(labels, ['Connect spreadsheet', 'Import transactions…', 'Import plan…'])
  // Picking an action closes the list and does the same thing as on a computer.
  const chooser = mobile.waitForEvent('filechooser')
  await menu.getByRole('button', { name: /Import plan…/ }).click()
  const plan = { app: 'premium-planner', kind: 'budget-plan', plans: { [plus(0).slice(0, 7)]: { Gas: 120 } } }
  await (await chooser).setFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(plan)) })
  assert.equal(await menu.count(), 0)
  await mobile.getByRole('dialog').getByRole('button', { name: 'Import plan' }).click()
  await mobile.getByText('Budget plan imported for 1 months.').waitFor()
  await mobile.getByRole('button', { name: 'Import & sync' }).click()
  await menu.getByRole('button', { name: /Connect spreadsheet/ }).click()
  assert.equal(await menu.count(), 0)
  await mobile.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
})

await step('Phone (Step 107): Habits & Routines has an Add routine button on the Routines tab', async () => {
  await phoneGo(mobile, 'Habits & Routines')
  await mobile.getByRole('tab', { name: 'Routines' }).click()
  await mobile.getByTestId('phone-add-routine').click()
  const dlg = mobile.getByRole('dialog', { name: 'New routine' })
  await dlg.waitFor()
  await dlg.getByRole('button', { name: 'Cancel' }).click()
  await dlg.waitFor({ state: 'detached' })
})

await step('Phone (Step 120): Settings is a list of sections that fits one screen; tapping opens one, ‹ All settings goes back', async () => {
  await phoneGo(mobile, 'Settings')
  const secs = mobile.getByTestId('settings-section')
  assert.equal(await secs.count(), 10)
  const last = await secs.last().boundingBox()
  assert.ok(last.y + last.height < (await mobile.evaluate(() => innerHeight)) - 60, 'every section is on the first screen')
  assert.equal(await mobile.getByLabel('Your name').isVisible(), false, 'no section is open at first')
  await secs.filter({ hasText: 'You' }).first().click()
  // On a phone a row's control goes under its words, except a lone switch, which stays on the right.
  const name = await mobile.getByLabel('Your name').boundingBox()
  const title = await mobile.getByRole('heading', { name: 'Your name', exact: true }).boundingBox()
  assert.ok(name.y > title.y + title.height, 'the name box is under its title')
  assert.equal(await secs.count(), 0, 'the list is hidden while a section is open')
  await mobile.getByRole('button', { name: '‹ All settings' }).filter({ visible: true }).click()
  await secs.filter({ hasText: 'Health' }).click()
  const sw = await mobile.getByRole('switch', { name: 'Show my workout plan' }).boundingBox()
  const wt = await mobile.getByRole('heading', { name: 'Workout routine', exact: true }).boundingBox()
  assert.ok(sw.x > wt.x + wt.width && sw.y < wt.y + 40, 'the switch is beside its title')
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scrolling')
  await mobile.screenshot({ path: `${OUT}/120-settings-phone.png` })
  await mobile.getByRole('button', { name: '‹ All settings' }).filter({ visible: true }).click()
  await secs.first().waitFor()
})

await step('Phone: the app opens at 85% size; Settings → You → "Size on a phone" changes it and is remembered on the device (Step 95)', async () => {
  const meta = () => mobile.evaluate(() => document.querySelector('meta[name="viewport"]').content)
  assert.match(await meta(), /initial-scale=0\.85/)
  assert.ok((await mobile.evaluate(() => innerWidth)) > 440, 'the page has more room than the 390px screen')
  // Step 189: at any size, no words smaller than 12px on the glass, and buttons are big enough to tap.
  const tooSmall = () =>
    mobile.evaluate(() => {
      const zoom = window.visualViewport.scale
      const shown = (el) => el.getClientRects().length && !el.closest('svg')
      const out = [...document.querySelectorAll('body *')]
        .filter((el) => shown(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) * zoom < 11.9)
        .map((el) => `text ${el.className}: ${el.textContent.slice(0, 20)}`)
      for (const el of document.querySelectorAll('.button, .tab, .page-chip, .section-tab, .phone-row, .sc-nav-item, .view-switch button, select')) {
        if (shown(el) && el.getBoundingClientRect().height * zoom < 39.5) out.push(`button ${el.className}: ${el.textContent.slice(0, 20)}`)
      }
      return out
    })
  for (const page of ['Budget', 'Bills', 'Today', 'Important Dates', 'Books']) {
    await phoneGo(mobile, page)
    const small = await tooSmall()
    assert.deepEqual(small, [], `${page} at 85%: ${small.slice(0, 6).join('; ')}`)
  }
  await phoneGo(mobile, 'Settings')
  await mobile.getByTestId('settings-section').filter({ hasText: 'You' }).first().click()
  const row = mobile.getByTestId('phone-size')
  await row.waitFor()
  assert.equal(await row.getByRole('radio', { name: '85%' }).isChecked(), true)
  await row.getByText('90%', { exact: true }).click()
  assert.equal(await mobile.evaluate(() => localStorage.getItem('premium-planner:phone-size')), '90')
  assert.match(await meta(), /initial-scale=0\.9$/)
  await mobile.reload()
  await mobile.locator('.tab-bar').waitFor()
  assert.match(await meta(), /initial-scale=0\.9$/, 'remembered after a reload')
  assert.deepEqual(await tooSmall(), [], 'at 90%')
  await phoneGo(mobile, 'Settings')
  await mobile.getByTestId('settings-section').filter({ hasText: 'You' }).first().click()
  await mobile.getByTestId('phone-size').getByText('85%', { exact: true }).click()
  assert.match(await meta(), /initial-scale=0\.85/)
  await mobile.locator('[data-testid="settings-back"]:visible').click()
  await mobile.getByTestId('settings-section').filter({ hasText: 'Categories' }).first().click()
})

await step('Phone: category rows fit the screen; tapping one opens a full-screen form to rename, recolour, move and delete', async () => {
  const overflow = await mobile.evaluate(() => {
    const l = document.querySelector('.category-list')
    return l.scrollWidth - l.clientWidth
  })
  assert.ok(overflow <= 0, `the list is ${overflow}px too wide`)
  assert.equal(await mobile.getByRole('button', { name: 'Delete "Work"' }).count(), 0, 'no small buttons on each row')
  const rows = mobile.getByTestId('category-row')
  const before = await rows.allTextContents()
  const workAt = before.findIndex((t) => t.startsWith('Work'))

  await mobile.getByRole('button', { name: 'Edit "Work"' }).click()
  const sheet = mobile.getByRole('dialog', { name: 'Edit category' })
  assert.equal(await sheet.evaluate((el) => el.classList.contains('is-sheet')), true)
  await sheet.getByLabel('Name').fill('Job')
  await sheet.getByRole('button', { name: 'Color 3' }).click()
  await sheet.getByRole('button', { name: 'Move down' }).click()
  assert.match(await sheet.textContent(), new RegExp(`Position: ${workAt + 2} of ${before.length}`))
  await sheet.getByRole('button', { name: 'Save' }).click()
  assert.equal(await sheet.count(), 0)
  assert.match(await rows.nth(workAt + 1).textContent(), /^Job/)
  assert.match(await mobile.locator('.notice').textContent(), /Saved "Job"/)

  await mobile.getByRole('button', { name: 'Edit "Job"' }).click()
  await mobile.getByRole('dialog', { name: 'Edit category' }).getByRole('button', { name: 'Delete category' }).click()
  await mobile.getByRole('dialog', { name: 'Delete category?' }).getByRole('button', { name: /Delete category|Move tasks & delete/ }).click()
  assert.equal(await mobile.getByRole('button', { name: 'Edit "Job"' }).count(), 0)

  await mobile.getByRole('button', { name: 'Add category' }).click()
  const add = mobile.getByRole('dialog', { name: 'New category' })
  await add.getByLabel('Name').fill('Hobbies')
  await add.getByRole('button', { name: 'Add' }).click()
  assert.equal(await mobile.getByRole('button', { name: 'Edit "Hobbies"' }).count(), 1)
  assert.equal(await rows.count(), before.length)
})

await step('Desktop: no tabs or phone top bar; the light page and navy sidebar, with search, + New, sync and Settings in the sidebar', async () => {
  assert.equal(await page.locator('.tab-bar').isVisible(), false)
  assert.equal(await page.locator('.top-bar').isVisible(), false)
  await goTo('Today')
  assert.equal(await page.locator('.page-chips').isVisible(), false, 'the phone page buttons are not on a computer (Step 206)')
  assert.equal(await page.locator('.meta-status').filter({ visible: true }).count(), 0, 'a status shows once, as its pill')
  const side = page.locator('.sidenav')
  assert.equal(await side.isVisible(), true)
  assert.equal(await page.locator('.topnav').count(), 0, 'the old top bar is gone')
  const colour = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor)
  assert.equal(await colour('body'), await token('--bg'), 'the page is the --bg colour')
  assert.ok(lightness(await colour('body')) > 215, 'a light page')
  assert.equal(await colour('.sidenav'), await token('--side-bg'), 'the sidebar is the --side-bg colour')
  assert.ok(lightness(await colour('.sidenav')) < 40, 'a navy sidebar')
  // Step 196: the sidebar is always in view, the whole height of the window, on the left of the page.
  const sideBox = await side.boundingBox()
  const mainBox = await page.locator('main').boundingBox()
  assert.ok(sideBox.x === 0 && sideBox.y === 0 && Math.abs(sideBox.height - 820) <= 1, JSON.stringify(sideBox))
  assert.ok(mainBox.x >= sideBox.width - 1, 'the page sits beside the sidebar')
  assert.equal(await side.getByRole('button', { name: 'Search or jump to' }).count(), 1)
  assert.ok(await side.getByRole('button', { name: 'Search or jump to' }).isVisible())
  assert.ok(await side.locator('.gl-search-label').evaluate((el) => el.scrollWidth <= el.clientWidth), 'the search label is not cut short')
  assert.ok(await side.getByRole('button', { name: 'New', exact: true }).isVisible())
  assert.ok(await side.locator('.sidenav-foot').getByRole('button', { name: 'Settings' }).isVisible())
  assert.equal(await side.locator('.sidenav-sync').count(), 1, 'sync status at the foot')
  // Home, then Money, Plan and Life with every page one click away: nothing opens or folds.
  assert.deepEqual(await side.locator('.sidenav-nav .nav-heading').allTextContents(), ['Wealth', 'Planner', 'Life'])
  const labels = (group) => side.locator(`[role=group][aria-label="${group}"] .nav-item:not(.nav-project):not(.nav-add):not(.nav-toggle) .nav-label`).allTextContents()
  assert.deepEqual(await side.locator('.sidenav-nav > .nav-item .nav-label').allTextContents(), ['Home', 'Calendar'])
  assert.deepEqual(await labels('Wealth'), ['Overview', 'Budget', 'Transactions', 'Bills & income', 'Net worth', 'Cards', 'Reports'])
  assert.deepEqual(await labels('Planner'), ['Today', 'Projects', 'Habits', 'Notes'])
  assert.deepEqual(await labels('Life'), ['Travel', 'Books', 'Recipes', 'Health', 'Air Force', 'Year in review'])
  for (const item of await side.locator('.sidenav-nav .nav-item').all()) assert.ok(await item.isVisible(), `${await item.textContent()} is in view`)
  // Pages that share a sidebar entry are tabs at the top of the page.
  for (const [name, on, tabs] of [
    ['Paychecks', 'Bills & income', ['Bills', 'Paychecks']],
    ['Debt', 'Net worth', ['Accounts', 'Goals', 'Debt', 'Investments']],
    ['Completed', 'Today', ['To do', 'Done']],
    ['Important Dates', 'Calendar', ['Calendar', 'Agenda', 'Dates']],
    ['Bucket List', 'Travel', ['Travel', 'Someday']],
  ]) {
    await goTo(name)
    assert.equal(await sideOn().textContent(), on, name)
    assert.deepEqual(await pageTabLabels(), tabs, name)
    assert.equal(await pageTabOn().textContent(), tabs[tabs.indexOf(NAV_ROUTES[name][1])], name)
    assert.equal(await page.locator('.section-tabs [aria-current="page"]').count(), 1, name)
  }
  await nav('Wealth overview')
})

await step('Wealth overview (Step 155 OV1): navy band, then Coming up · Cash flow · Savings goals, then What you have and owe; links open their pages', async () => {
  await nav('Wealth overview')
  await page.getByTestId('overview-band').waitFor()
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Where you stand')
  assert.equal(await sideOn().textContent(), 'Overview')
  assert.equal(await page.locator('.section-tabs').count(), 0, 'the Overview is a page on its own, with no tabs')
  const box = (name) => page.getByRole('region', { name, exact: true }).boundingBox()
  const band = await page.getByTestId('overview-band').boundingBox()
  const [coming, flow, goals, have] = await Promise.all(['Coming up', 'Cash flow', 'Savings goals', 'What you have and owe'].map(box))
  assert.ok(coming.y > band.y + band.height && Math.abs(coming.y - flow.y) < 2 && Math.abs(coming.y - goals.y) < 2 && coming.x < flow.x && flow.x < goals.x, 'three across under the band')
  assert.ok(have.y > coming.y + coming.height && Math.abs(have.width - band.width) < 4, 'What you have and owe runs the full width')
  // Savings goals: the first three goals with a bar each.
  assert.ok((await page.getByTestId('overview-goal').count()) <= 3)
  // Nothing scrolls sideways.
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: `${OUT}/89-wealth-overview.png` })
  await page.getByRole('button', { name: 'Open Savings' }).click()
  await page.getByTestId('goals-tab').waitFor()
  await page.getByTestId('sg-headline').waitFor() // Step 161: its own page on a computer
  assert.equal(await sideOn().textContent(), 'Net worth')
  assert.equal(await pageTabOn().textContent(), 'Goals')
  await nav('Wealth overview')
  assert.equal(await page.getByRole('button', { name: 'Open Calendar' }).count(), 0, 'the Calendar has one way in (Step 234)')
  await page.getByRole('button', { name: 'Open Bills' }).first().click()
  assert.equal(await sideOn().textContent(), 'Bills & income')
  assert.equal(await pageTabOn().textContent(), 'Bills')
  await nav('Wealth overview')
  // A narrower window: the band and panels wrap to fewer columns, still no sideways scroll.
  await page.setViewportSize({ width: 1024, height: 768 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: `${OUT}/89b-wealth-overview-narrow.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
})

await step('Sidebar: "/" and Ctrl K open search, the gear opens Settings, + New → Task adds a task', async () => {
  await nav('Wealth overview')
  const inSideSearch = () => document.activeElement?.getAttribute('aria-label') === 'Search or jump to' && Boolean(document.activeElement.closest('[role="dialog"]'))
  await page.locator('main').click({ position: { x: 5, y: 80 } })
  await page.keyboard.press('/')
  await page.waitForFunction(inSideSearch)
  await page.keyboard.press('Escape')
  await palette().waitFor({ state: 'detached' })
  await page.keyboard.press('Control+k')
  await page.waitForFunction(inSideSearch)
  // Type to jump: "goals" is the Goals view of Net worth; Enter goes there.
  await page.keyboard.type('goals')
  assert.match(await palette().locator('[role=option][aria-selected=true]').textContent(), /^Goals\s*Wealth › Net worth/)
  await page.keyboard.press('Enter')
  await palette().waitFor({ state: 'detached' })
  assert.equal(await sideOn().textContent(), 'Net worth')
  assert.equal(await pageTabOn().textContent(), 'Goals')
  // "N" (not while typing) opens + New; one more letter picks: T is a task.
  await page.locator('main').click({ position: { x: 5, y: 80 } })
  await page.keyboard.press('n')
  await page.getByRole('menu', { name: 'Add new' }).waitFor()
  await page.keyboard.press('t')
  await page.getByRole('dialog').getByPlaceholder('What needs to get done?').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await nav('Wealth overview')
  await page.locator('.sidenav-foot').getByRole('button', { name: 'Settings' }).click()
  await page.locator('.sidenav-foot .nav-settings[aria-current="page"]').waitFor()
  assert.equal(await page.locator('.sidenav-nav [aria-current="page"]').count(), 0, 'nothing else is marked while Settings is open')
  await page.locator('.sidenav').getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Task/ }).click()
  await page.getByRole('dialog').getByPlaceholder('What needs to get done?').waitFor()
  await page.keyboard.press('Escape')
  await nav('Wealth overview')
})

await step('Books (Step 84): add, progress, goal, finish with a rating, tabs, search, Dashboard Reading line, delete', async () => {
  await goTo('Books')
  await page.getByTestId('books-subtitle').waitFor()
  const form = page.getByTestId('book-form')
  const rows = page.getByTestId('book-row')
  // A title is required; % read must be 0–100.
  await page.getByRole('button', { name: 'Add book' }).click()
  await form.getByRole('button', { name: 'Add book' }).click()
  await form.getByText('Please give the book a title.').waitFor()
  await form.getByLabel('Title').fill('Test Book One')
  await form.getByLabel('Author (optional)').fill('T. Author')
  await form.getByRole('radio', { name: 'Reading' }).click()
  await form.getByLabel('How far through (%)').fill('150')
  await form.getByRole('button', { name: 'Add book' }).click()
  await form.getByText('How far through must be a number from 0 to 100.').waitFor()
  await form.getByLabel('How far through (%)').fill('40')
  await form.getByRole('button', { name: 'Add book' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal(await rows.count(), 1)
  assert.match(await rows.first().innerText(), /Test Book One\s+T\. Author\s+Reading\s+40%/)
  assert.equal(await rows.first().getByRole('img', { name: '40% read' }).count(), 1)

  // A goal for this year.
  const year = String(new Date().getFullYear())
  await page.getByRole('button', { name: 'Set a goal' }).click()
  await page.getByLabel('Books to finish').fill('3')
  await page.getByRole('button', { name: 'Save goal' }).click()
  assert.equal(await page.getByTestId('book-goal-big').textContent(), '0 of 3 books read this year')
  assert.match(await page.getByTestId('book-goal-sub').textContent(), /^\d+ days? left in \d{4}$/)
  assert.match(await page.getByTestId('book-goal').textContent(), new RegExp(`${year} reading goal3 to go`))

  // Finish it with 4 stars: the goal, average rating and the Finished column update.
  await rows.first().getByRole('button', { name: 'Test Book One' }).click()
  await form.getByRole('radio', { name: 'Finished' }).click()
  await form.getByRole('radio', { name: '4 stars' }).click()
  await form.getByLabel('Notes (optional)').fill('A made-up note')
  await form.getByRole('button', { name: 'Save' }).click()
  assert.equal(await page.getByTestId('book-goal-big').textContent(), '1 of 3 books read this year')
  assert.equal(await page.getByTestId('book-avg').textContent(), '4')
  assert.equal(await rows.first().getByRole('img', { name: '4 out of 5 stars' }).count(), 1)
  assert.match(await rows.first().innerText(), new RegExp(`A made-up note[\\s\\S]*Finished[\\s\\S]*${year}`))

  // Tabs and search.
  await page.getByRole('button', { name: 'Add book' }).click()
  await form.getByLabel('Title').fill('Test Book Two')
  await form.getByRole('button', { name: 'Add book' }).click()
  assert.deepEqual(await page.getByRole('tab').allInnerTexts(), ['All 2', 'Reading 0', 'Want to read 1', 'Finished 1'])
  await page.getByRole('tab', { name: /^Want to read/ }).click()
  assert.deepEqual(await rows.getByRole('button').allTextContents(), ['Test Book Two'])
  await page.getByRole('tab', { name: /^All/ }).click()
  await page.getByLabel('Search books').fill('made-up note')
  assert.deepEqual(await rows.getByRole('button').allTextContents(), ['Test Book One'])
  await page.getByLabel('Search books').fill('')

  // Delete.
  await rows.getByRole('button', { name: 'Test Book Two' }).click()
  await form.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  assert.equal(await rows.count(), 1)
  await nav('Wealth overview')
})

await step('Import books (Step 89): a wrong file is refused; a preview, then new books are added and a matching one updated', async () => {
  await goSettings()
  await page.getByTestId('books-import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"premium-planner","kind":"travel"}') })
  await page.getByText('This is not a Premium Planner books import file.').waitFor()
  const year = String(new Date().getFullYear())
  const file = {
    app: 'premium-planner',
    kind: 'books',
    books: [
      { title: 'test book one', author: 't. author', status: 'finished', rating: 5, finishedOn: `${year}-01-05`, notes: 'Re-read it' },
      { title: 'Test Import Reading', author: 'I. Writer', status: 'reading', progress: 25, addedOn: '2021-01-18' },
      { title: 'Test Import Wish', author: 'I. Writer', status: 'want', addedOn: '2021-01-19' },
    ],
    goals: { [year]: 5 },
  }
  await page.getByTestId('books-import-input').setInputFiles({ name: 'books.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  const dialog = page.getByRole('dialog')
  assert.equal(
    await dialog.locator('.modal-message').textContent(),
    `This adds 2 books (0 finished, 1 reading, 1 want to read) and updates 1 book already in the app with the same title and author (keeping your ratings, dates and notes where the file has none). Nothing is removed. Reading goal ${year}: 5 books.`,
  )
  await dialog.getByRole('button', { name: 'Import books' }).click()
  await page.getByText('Books imported: 2 added, 1 updated.').waitFor()
  const books = (await stored()).books
  assert.equal(books.items.length, 3)
  assert.deepEqual(books.goals[year], 5)
  const one = books.items.find((b) => b.title === 'Test Book One')
  assert.equal(one.author, 'T. Author')
  assert.equal(one.rating, 5)
  assert.equal(one.notes, 'Re-read it')
  await goTo('Books')
  await page.getByTestId('books-subtitle').waitFor()
  assert.match(await page.getByTestId('book-row').first().innerText(), /Test Import Reading\s+I\. Writer\s+Reading\s+25%/)
  assert.equal(await page.getByTestId('book-goal-big').textContent(), '1 of 5 books read this year')
  await nav('Wealth overview')
})

await step('Book covers (Step 90): ISBN field, list thumbnails, Covers grid with a picture by ISBN, a looked-up picture and a letter; Show more', async () => {
  // A 2x3 PNG stands in for a cover; one ISBN has a cover, a search finds another, the rest have none.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEElEQVR4nGMQUbQFIgYUCgAbLQKtdvScyQAAAABJRU5ErkJggg==', 'base64')
  const searched = []
  await page.route('https://covers.openlibrary.org/**', (route) => {
    const url = route.request().url()
    if (url.includes('/isbn/9780000000002-') || url.includes('/id/777-')) return route.fulfill({ status: 200, contentType: 'image/png', body: png }).catch(() => {})
    return route.fulfill({ status: 404, body: '' }).catch(() => {})
  })
  await page.route('https://openlibrary.org/search.json**', (route) => {
    const q = new globalThis.URL(route.request().url()).searchParams
    searched.push(q.get('title') ?? q.get('q'))
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ docs: q.get('title') === 'Test Import Wish' ? [{}, { cover_i: 777 }] : [] }) }).catch(() => {})
  })
  await page.evaluate(() => {
    localStorage.removeItem('premium-planner:covers')
    localStorage.removeItem('premium-planner:books-view')
  })
  await page.reload()
  await goTo('Books')
  const form = page.getByTestId('book-form')
  // A wrong ISBN is refused; a good one is kept without its dashes.
  await page.getByTestId('book-row').getByRole('button', { name: 'Test Import Reading' }).click()
  await form.getByLabel('ISBN (optional, for the cover)').fill('12345')
  await form.getByRole('button', { name: 'Save' }).click()
  await form.getByText('An ISBN has 10 or 13 digits.').waitFor()
  await form.getByLabel('ISBN (optional, for the cover)').fill('978-0-00-000000-2')
  await form.getByRole('button', { name: 'Save' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal((await stored()).books.items.find((b) => b.title === 'Test Import Reading').isbn, '9780000000002')
  searched.length = 0 // from here, a book with an ISBN that has a cover is never searched
  // List: each row has a small cover.
  const rowCover = (title) => page.getByTestId('book-row').filter({ hasText: title }).getByTestId('book-cover')
  await page.waitForFunction(() => document.querySelector('[data-testid="book-row"] img')?.naturalWidth > 0)
  assert.equal(await rowCover('Test Import Reading').getAttribute('data-cover'), 'picture')
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="book-row"]')].find((r) => r.textContent.includes('Test Book One'))?.querySelector('[data-cover="letter"]'))
  assert.equal((await rowCover('Test Book One').textContent()).trim(), 'T')
  // Covers view, remembered after a reload.
  await page.getByRole('group', { name: 'Show as' }).getByRole('button', { name: 'Covers' }).click()
  const tiles = page.getByTestId('book-tile')
  assert.equal(await tiles.count(), 3)
  const reading = tiles.filter({ hasText: 'Test Import Reading' })
  assert.match(await reading.innerText(), /Reading\s+Test Import Reading\s+I\. Writer/)
  assert.equal(await reading.getByRole('img', { name: '25% read' }).count(), 1)
  assert.equal(await tiles.filter({ hasText: 'Test Book One' }).getByRole('img', { name: '5 out of 5 stars' }).count(), 1)
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="book-tile"]')].find((t) => t.textContent.includes('Test Import Wish'))?.querySelector('img')?.naturalWidth > 0)
  assert.match(await tiles.filter({ hasText: 'Test Import Wish' }).locator('img').getAttribute('src'), /\/b\/id\/777-M\.jpg/, 'a book with no ISBN gets the cover its title search found')
  assert.ok(!searched.includes('Test Import Reading'), 'a book whose ISBN has a cover is not searched by title')
  assert.ok(searched.includes('isbn:9780000000002'), 'an ISBN is looked up for its cover id first (Step 231)')
  await page.screenshot({ path: `${OUT}/90-book-covers.png` })
  await page.reload()
  await goTo('Books')
  await tiles.first().waitFor()
  // The search answer is remembered: no second search after a reload.
  const before = searched.length
  const wish = tiles.filter({ hasText: 'Test Import Wish' })
  assert.equal(await page.getByTestId('next-title').textContent(), 'Test Import Wish') // it's suggested above too (Step 282)
  await wish.scrollIntoViewIfNeeded() // a cover loads once it's near the screen
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="book-tile"]')].find((t) => t.textContent.includes('Test Import Wish'))?.querySelector('img')?.naturalWidth > 0)
  assert.ok(!searched.slice(before).includes('Test Import Wish'), 'the found cover is remembered on this device')
  // Clicking a cover opens the book.
  await tiles.filter({ hasText: 'Test Import Wish' }).getByRole('button').click()
  await form.waitFor()
  assert.equal(await form.getByLabel('Title').inputValue(), 'Test Import Wish')
  await form.getByRole('button', { name: 'Cancel' }).click()
  // Step 231: your own picture for a book with no cover, saved small, and taken off again.
  const own = tiles.filter({ hasText: 'Test Book One' })
  await own.getByRole('button').click()
  await form.getByLabel('Cover picture').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png })
  await form.getByRole('button', { name: 'Remove picture' }).waitFor()
  await form.getByRole('button', { name: 'Save' }).click()
  await form.waitFor({ state: 'detached' })
  assert.match(await own.locator('img').getAttribute('src'), /^data:image\/jpeg/)
  assert.match((await stored()).books.items.find((b) => b.title === 'Test Book One').cover, /^data:image\/jpeg;base64,/)
  await own.getByRole('button').click()
  await form.getByLabel('Cover picture').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') })
  await form.getByText('couldn’t be read as a picture').waitFor()
  await form.getByRole('button', { name: 'Remove picture' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await form.waitFor({ state: 'detached' })
  assert.equal(await own.getByTestId('book-cover').getAttribute('data-cover'), 'letter')
  // Show more after 60 covers.
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    for (let i = 0; i < 62; i++) d.books.items.push({ id: `bulk-${i}`, title: `Bulk Test Book ${i}`, author: '', status: 'want', createdAt: `2020-01-01T00:00:${String(i % 60).padStart(2, '0')}.000Z` })
    localStorage.setItem('premium-planner:data', JSON.stringify(d))
  })
  await page.reload()
  await goTo('Books')
  assert.equal(await tiles.count(), 60)
  await page.getByRole('button', { name: 'Show more (5 left)' }).click()
  assert.equal(await tiles.count(), 65)
  // A phone shows two-line rows with small covers (Step 92); the Covers grid stays on the computer.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.getByRole('tab', { name: /Want/ }).click()
    const rows = page.getByTestId('book-row')
    assert.equal(await rows.count(), 60, 'the first 60, then Show more')
    assert.equal(await page.getByTestId('books-grid').count(), 0)
    assert.equal(await rows.first().locator('.book-cover').count(), 1, 'each row has its cover')
    await page.getByText('The ratings table and the Covers grid stay on the computer.').waitFor()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
  // Tidy up: back to the list and the three test books.
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    d.books.items = d.books.items.filter((b) => !b.id.startsWith('bulk-'))
    localStorage.setItem('premium-planner:data', JSON.stringify(d))
    localStorage.setItem('premium-planner:books-view', 'list')
  })
  await page.unroute('https://covers.openlibrary.org/**', { behavior: 'ignoreErrors' })
  await page.unroute('https://openlibrary.org/search.json**', { behavior: 'ignoreErrors' })
  await page.reload()
  await nav('Wealth overview')
})

await step('Recipes (Step 91): import, list and page, star and notes, grocery list, meal plan, cooking mode, add/edit/delete, phone screens', async () => {
  await goSettings()
  await page.getByTestId('recipes-import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"premium-planner","kind":"books"}') })
  await page.getByText('This is not a Premium Planner recipes import file.').waitFor()
  const file = {
    app: 'premium-planner',
    kind: 'recipes',
    recipes: [
      {
        name: 'Test Pepper Chicken', section: 'dinner', summary: 'A made-up test recipe.', prepMin: 10, cookMin: 20, serves: '4', difficulty: 'easy',
        calories: 410, protein: 46, carbs: 6, fat: 22, ingredients: ['For the chicken:', '1 lb chicken breasts', '1 tbsp olive oil', '1 lemon, sliced'],
        steps: ['Heat the oven.', 'Season the chicken.', 'Bake until done.'], storage: 'Fridge up to 4 days.', reheating: 'Microwave 1 minute.',
        swaps: ['Use thighs.'], tip: 'Rest it before slicing.', freezerLife: '3 months', freezerReheat: 'Thaw overnight',
      },
      { name: 'Test Oat Jars', section: 'breakfast', prepMin: 5, calories: 300, protein: 12, ingredients: ['1/2 cup rolled oats', '1 tbsp olive oil'], steps: ['Mix.', 'Chill.'] },
    ],
    plan: { mon: { breakfast: { recipe: 'Test Oat Jars', text: 'Test Oat Jars' }, snack: { recipe: null, text: 'Apple + almonds' } } },
  }
  await page.getByTestId('recipes-import-input').setInputFiles({ name: 'recipes.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  const dialog = page.getByRole('dialog')
  assert.equal(await dialog.locator('.modal-message').textContent(), 'This adds 2 recipes. Nothing is removed. Your empty meal plan gets the file’s sample week.')
  await dialog.getByRole('button', { name: 'Import recipes' }).click()
  await page.getByText('Recipes imported: 2 added, 0 updated.').waitFor()
  assert.equal((await stored()).version, 63)

  await goTo('Recipes')
  assert.equal(await page.getByTestId('recipes-headline').textContent(), '2 recipes · 2 meals planned this week')
  assert.match(await page.getByTestId('recipes-strip').textContent(), /This week2 mealsplanned · 0 items to buy/)
  // Breakfast comes first, and the first recipe is open.
  assert.deepEqual(await page.locator('.recipe-item-name').allTextContents(), ['Test Oat Jars', 'Test Pepper Chicken'])
  await page.getByTestId('recipe-item').filter({ hasText: 'Test Pepper Chicken' }).click()
  const pg = page.getByTestId('recipe-page')
  await pg.getByRole('heading', { name: 'Test Pepper Chicken' }).waitFor()
  assert.match(await pg.getByTestId('recipe-facts').innerText(), /^Prep 10 min · Cook 20 min · Total 30 min · Serves 4 · Easy\s*❄ Freezes 3 months\s*High protein$/)
  assert.deepEqual(await pg.getByTestId('recipe-nutrition').locator('dd').allTextContents(), ['410', '46 g', '6 g', '22 g'])
  assert.equal(await pg.locator('.recipe-ing-heading').textContent(), 'For the chicken')
  assert.equal(await pg.locator('.recipe-steps li').count(), 3)
  assert.match(await pg.getByTestId('recipe-freezer').textContent(), /keeps 3 months\. Thaw overnight\./)
  // Ticking an ingredient crosses it off (not saved).
  await pg.getByLabel('1 tbsp olive oil').check()
  assert.equal(await pg.locator('label.is-ticked').count(), 1)
  // Star and notes are saved.
  await pg.getByRole('button', { name: 'Add to favourites' }).click()
  await pg.getByRole('button', { name: 'Favourite', exact: true }).waitFor()
  await pg.locator('.recipe-fold > summary').click() // storage, swaps and notes fold away (Step 175)
  await pg.getByLabel('Your notes').fill('Extra lemon')
  let rec = (await stored()).recipes.items.find((r) => r.name === 'Test Pepper Chicken')
  assert.equal(rec.favorite, true)
  assert.equal(rec.notes, 'Extra lemon')
  // Filters: favourites, search by ingredient. (High protein and Freezer are marks on a recipe, Step 251.)
  assert.equal(await page.getByRole('group', { name: 'Show recipes' }).getByRole('button', { name: /protein|Freezer/ }).count(), 0)
  await page.getByRole('group', { name: 'Show recipes' }).getByRole('button', { name: /Favourites/ }).click()
  assert.deepEqual(await page.locator('.recipe-item-name').allTextContents(), ['Test Pepper Chicken'])
  await page.getByRole('group', { name: 'Show recipes' }).getByRole('button', { name: /Favourites/ }).click()
  await page.getByLabel('Search recipes').fill('oats')
  assert.deepEqual(await page.locator('.recipe-item-name').allTextContents(), ['Test Oat Jars'])
  await page.getByLabel('Search recipes').fill('')

  // Grocery list: add a recipe, then the week's meals; the shared olive oil is listed once.
  await pg.getByRole('button', { name: 'Add to grocery list' }).click()
  await page.getByText('3 items added to your grocery list.').waitFor()
  await page.getByRole('button', { name: 'Grocery list 3', exact: true }).click()
  const gp = page.getByTestId('grocery-pane')
  assert.deepEqual(await gp.locator('.grocery-text').allTextContents(), ['1 lemon', '1 lb chicken breasts', '1 tbsp olive oil'])
  await gp.getByRole('button', { name: "Add this week's meals (1 recipe)" }).click()
  await page.getByText('1 item added to your grocery list.').waitFor()
  assert.equal(await gp.getByTestId('grocery-item').count(), 4)
  await gp.getByLabel('Add a grocery item').fill('Paper towels')
  await gp.getByLabel('Add a grocery item').press('Enter')
  await gp.getByTestId('grocery-item').filter({ hasText: 'Paper towels' }).waitFor()
  await gp.getByTestId('grocery-item').filter({ hasText: '1 lemon' }).getByRole('checkbox').check()
  await gp.getByText('1 of 5 ticked').waitFor()
  assert.equal(await page.getByTestId('recipes-headline').textContent(), 'Grocery list: 4 items to buy')
  await page.getByRole('button', { name: 'Clear ticked' }).click()
  assert.equal((await stored()).recipes.grocery.length, 4)

  // Meal plan: the sample week came in; typing a recipe's name links it, other text stays text.
  await page.getByRole('button', { name: 'Meal plan', exact: true }).click()
  const pp = page.getByTestId('plan-pane')
  assert.equal(await pp.getByLabel('Mon Breakfast').inputValue(), 'Test Oat Jars')
  assert.equal(await pp.getByLabel('Mon Snack').inputValue(), 'Apple + almonds')
  await pp.getByLabel('Tue Dinner').fill('test pepper chicken')
  await pp.getByLabel('Tue Dinner').press('Enter')
  await pp.getByRole('button', { name: 'Open Test Pepper Chicken' }).waitFor()
  await pp.getByLabel('Wed Lunch').fill('Leftovers')
  await pp.getByLabel('Wed Lunch').press('Enter')
  const plan = (await stored()).recipes.plan
  assert.equal(plan.tue.dinner.recipeId, rec.id)
  assert.deepEqual(plan.wed.lunch, { recipeId: null, text: 'Leftovers' })
  assert.match(await pp.getByTestId('plan-summary').textContent(), /^4 of 28 meals planned · about 355 cal and 29 g protein a day from recipes$/)
  await pp.getByRole('button', { name: 'Open Test Pepper Chicken' }).click()

  // Step 175: a recipe can be put on the plan from its own page, which says what it replaces.
  await pg.getByRole('button', { name: 'Add to meal plan' }).click()
  const toPlan = page.getByTestId('add-to-plan')
  await toPlan.getByLabel('Day').selectOption('wed')
  await toPlan.getByLabel('Meal').selectOption('lunch')
  await toPlan.getByText('This replaces “Leftovers”.').waitFor()
  await toPlan.getByLabel('Day').selectOption('fri')
  await toPlan.getByLabel('Meal').selectOption('dinner')
  await toPlan.getByRole('button', { name: 'Add to plan' }).click()
  await page.getByText('Test Pepper Chicken is planned for Fri dinner.').waitFor()
  assert.equal((await stored()).recipes.plan.fri.dinner.recipeId, rec.id)

  // Cooking mode: one step at a time; Done closes it.
  await pg.getByRole('button', { name: 'Start cooking' }).click()
  const cook = page.getByTestId('cooking-mode')
  await cook.getByText('Heat the oven.').waitFor()
  await cook.getByRole('button', { name: 'Next step →' }).click()
  await cook.getByText('Season the chicken.').waitFor()
  await page.keyboard.press('ArrowRight')
  await cook.getByText('Bake until done.').waitFor()
  await cook.getByText('Step 3 of 3').waitFor()
  await cook.getByRole('button', { name: 'Done ✓' }).click()
  await cook.waitFor({ state: 'detached' })

  // Add: a name is needed and can't repeat; numbers must be numbers; total = prep + cook.
  await page.getByRole('button', { name: 'Add recipe' }).first().click()
  const form = page.getByTestId('recipe-form')
  await form.getByRole('button', { name: 'Add recipe' }).click()
  await form.getByText('Please give the recipe a name.').waitFor()
  await form.getByLabel('Name').fill('Test Oat Jars')
  await form.getByRole('button', { name: 'Add recipe' }).click()
  await form.getByText('You already have a recipe with this name.').waitFor()
  await form.getByLabel('Name').fill('Test Side Salad')
  await form.getByLabel('Section').selectOption('sides')
  await form.getByLabel('Prep (min)').fill('8')
  await form.getByLabel('Cook (min)').fill('2')
  await form.getByLabel('Calories').fill('-3')
  await form.getByRole('button', { name: 'Add recipe' }).click()
  await form.getByText('Calories must be a number (0 or more).').waitFor()
  await form.getByLabel('Calories').fill('120')
  await form.getByLabel('Ingredients (one per line)').fill('2 cups lettuce\n1 tomato')
  await form.getByLabel('Steps (one per line)').fill('Toss.')
  await form.getByRole('button', { name: 'Add recipe' }).click()
  await pg.getByRole('heading', { name: 'Test Side Salad' }).waitFor()
  assert.equal(await pg.getByTestId('recipe-facts').innerText(), 'Prep 8 min · Cook 2 min · Total 10 min')
  // Edit, then delete: the meal plan keeps a deleted recipe's name as text.
  await pg.getByRole('button', { name: 'Edit' }).click()
  await form.getByLabel('Serves').fill('2')
  await form.getByRole('button', { name: 'Save' }).click()
  await pg.getByText(/Serves 2/).waitFor()
  await page.getByTestId('recipe-item').filter({ hasText: 'Test Pepper Chicken' }).click()
  await pg.getByRole('button', { name: 'Edit' }).click()
  await form.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog', { name: 'Delete this recipe?' }).getByRole('button', { name: 'Delete' }).click()
  const after = (await stored()).recipes
  assert.equal(after.items.length, 2)
  assert.deepEqual(after.plan.tue.dinner, { recipeId: null, text: 'Test Pepper Chicken' })

  // Phone: the list and the recipe are two screens.
  await nav('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await phoneGo(page, 'Recipes')
    // Step 99 (RC1): sections first; tapping one lists its recipes.
    await page.getByTestId('recipe-phone-home').waitFor()
    assert.equal(await page.getByTestId('recipe-page').count(), 0)
    assert.ok((await page.getByTestId('recipe-phone-section').count()) >= 1, 'a row per section')
    await page.getByTestId('recipe-phone-section').first().click()
    await page.getByTestId('recipe-item').first().waitFor()
    await page.locator('.recipes-view .note-back').click()
    await page.getByTestId('recipe-phone-home').waitFor()
    await page.getByLabel('Search recipes').fill('Oat Jars')
    await page.getByTestId('recipe-item').filter({ hasText: 'Test Oat Jars' }).click()
    await pg.getByRole('heading', { name: 'Test Oat Jars' }).waitFor()
    assert.equal(await page.getByTestId('recipe-item').count(), 0)
    // A recipe shows one part at a time: Ingredients, Steps or Notes.
    assert.ok((await pg.locator('.recipe-ingredients').count()) === 1 && (await pg.locator('.recipe-steps').count()) === 0)
    await pg.getByRole('tab', { name: 'Steps' }).click()
    assert.ok((await pg.locator('.recipe-steps').count()) === 1 && (await pg.locator('.recipe-ingredients').count()) === 0)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    await pg.getByRole('button', { name: 'All recipes' }).click()
    await page.getByTestId('recipe-item').first().waitFor()
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
  await nav('Wealth overview')
})

await step('+ New menu (Step 83): seven choices; each opens its page with the add form showing; Esc closes; phone bottom panel', async () => {
  const newButton = page.locator('.sidenav').getByRole('button', { name: 'New', exact: true })
  const menu = page.getByRole('menu', { name: 'Add new' })
  const pick = async (name) => {
    await newButton.click()
    await menu.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click()
  }
  await newButton.click()
  assert.equal(await newButton.getAttribute('aria-expanded'), 'true')
  // Step 196: on a computer the menu opens right under its button in the sidebar, all of it on the screen
  // (measured here, checked at the end of the step so the menu is not left open over the steps that follow).
  await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const [newBox, menuBox, win] = [await newButton.boundingBox(), await menu.boundingBox(), page.viewportSize()]
  assert.deepEqual(
    await menu.getByRole('menuitem').locator('b').allTextContents(),
    ['Task', 'Note', 'Important date', 'Event', 'Habit', 'Routine', 'Project', 'Transaction', 'Bill', 'Trip', 'Health log', 'Book', 'Recipe'],
  )
  // Each kind shows its one-key shortcut.
  assert.deepEqual(await menu.getByRole('menuitem').locator('kbd').allTextContents(), ['T', 'N', 'D', 'V', 'H', 'U', 'J', 'E', 'B', 'P', 'L', 'K', 'R'])
  // Grouped like the sidebar.
  assert.deepEqual(await menu.locator('.new-menu-heading').allTextContents(), ['Planner', 'Wealth', 'Life'])
  // The first choice has the focus; arrow keys move, Esc closes without adding anything.
  await page.waitForFunction(() => document.activeElement?.textContent?.startsWith('Task'))
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => document.activeElement?.textContent?.startsWith('Note'))
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })

  await pick('Task')
  await page.getByRole('dialog').getByPlaceholder('What needs to get done?').waitFor()
  await page.keyboard.press('Escape')
  // A project can be started here too, and a kind's letter picks it while the menu is open.
  await pick('Project')
  await page.getByRole('dialog').getByRole('heading', { name: 'New project' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await newButton.click()
  await page.keyboard.press('b')
  await page.getByRole('dialog').getByRole('heading', { name: 'New bill' }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached' })

  // The computer's page headings say how things stand, so each page is recognised by its headline's id.
  for (const [name, headline, title] of [
    ['Important date', 'dates-subtitle', 'New important date'],
    ['Habit', 'habits-headline', 'New habit'],
    ['Routine', 'habits-headline', 'New routine'],
    ['Bill', 'bills-headline', 'New bill'],
    ['Book', 'book-goal-big', 'New book'],
    ['Recipe', 'recipes-headline', 'New recipe'],
    ['Trip', 'travel-subtitle', 'New trip'],
    ['Health log', 'health-headline', /^(Log health|Edit health log)$/],
  ]) {
    await pick(name)
    await page.getByTestId(headline).waitFor()
    await page.getByRole('dialog').getByRole('heading', { name: title }).waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  }
  // Picking the same page again (already open) shows its form again.
  await pick('Health log')
  await page.getByRole('dialog').getByRole('heading', { name: /^(Log health|Edit health log)$/ }).waitFor()
  await page.keyboard.press('Escape')

  // Note: a new, empty note opens with the cursor in its title; leaving it empty throws it away.
  await goTo('Notes')
  const before = await page.locator('.note-item').count()
  await pick('Note')
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Note title')
  await goTo('Today')
  await goTo('Notes')
  assert.equal(await page.locator('.note-item').count(), before)

  // Phone: the + in the top bar slides the same list up from the bottom.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Add new' }).click()
  const box = await menu.boundingBox()
  assert.ok(Math.abs(box.y + box.height - 844) <= 1 && box.width >= 389, JSON.stringify(box))
  await menu.getByRole('menuitem', { name: /^Bill/ }).click()
  await page.getByRole('dialog').getByRole('heading', { name: 'New bill' }).waitFor()
  await page.keyboard.press('Escape')
  await deskAgain()
  await nav('Wealth overview')
  const where = `button ${JSON.stringify(newBox)}, menu ${JSON.stringify(menuBox)}`
  assert.ok(menuBox.x >= 0 && menuBox.y >= 0 && menuBox.x + menuBox.width <= win.width && menuBox.y + menuBox.height <= win.height, `the whole menu is on the screen: ${where}`)
  assert.ok(menuBox.y >= newBox.y + newBox.height - 1 && menuBox.y <= newBox.y + newBox.height + 16 && menuBox.x <= newBox.x, `the menu opens under its button: ${where}`)
})

await step('Year in review (Step 134): six numbers from your data, area cards, a saved reflection, the Home line, phone rows', async () => {
  await deskAgain()
  const now = new Date()
  const year = now.getFullYear()
  await goTo('Year in review')
  // Until January 15 it opens on last year, to finish it.
  const early = now.getMonth() === 0 && now.getDate() <= 15
  const thisYear = async () => {
    await page.getByTestId('yr-year').waitFor()
    if (early) await page.getByTestId('yr-year').selectOption(String(year))
  }
  await thisYear()
  await page.getByRole('heading', { name: `Your ${year} in review`, level: 1 }).waitFor()

  // The six numbers come from what the app holds: tasks done this year match the saved tasks.
  const data = await stored()
  const doneThisYear = data.tasks.filter((t) => t.completed && t.completedAt && new Date(t.completedAt).getFullYear() === year).length
  const band = page.getByTestId('yr-band')
  assert.equal(await band.locator('[data-testid^="yr-six-"]').count(), 6)
  assert.equal((await page.getByTestId('yr-six-tasks').locator('dd').innerText()).replace(/,/g, ''), String(doneThisYear))
  const booksThisYear = data.books.items.filter((b) => b.status === 'finished' && b.finishedOn?.startsWith(String(year))).length
  assert.equal(await page.getByTestId('yr-six-books').locator('dd').innerText(), String(booksThisYear))
  // The sixth number is workouts logged in Health this year (it used to be hours studied).
  const workoutsThisYear = (data.health?.entries ?? []).filter((e) => e.date?.startsWith(String(year)) && (e.workoutDone || e.runMiles || e.pushups || e.situps || e.plankSeconds)).length
  assert.equal(await page.getByTestId('yr-six-workouts').locator('dd').innerText(), String(workoutsThisYear))
  assert.equal(await page.getByTestId('yr-six-study').count(), 0)
  assert.doesNotMatch(await page.getByTestId('yr-card-growth').innerText(), /stud|exam/i)
  for (const id of ['money', 'planner', 'travel', 'growth']) await page.getByTestId(`yr-card-${id}`).waitFor()
  assert.match(await page.getByTestId('yr-card-planner').innerText(), /tasks done/)

  // Item 13: the formula under the Money card.
  assert.match(await page.getByTestId('yr-note-money').innerText(), /Kept = money in/)
  // Item 16: the reflection shows as text; Edit reflection opens a window with Save and Cancel.
  await page.getByTestId('yr-refl-read').waitFor()
  await page.getByTestId('yr-edit-reflection').click()
  let rf = page.getByTestId('yr-refl-form')
  await rf.waitFor()
  await rf.getByRole('textbox', { name: `Highlights for ${year}` }).fill('Not kept')
  await rf.getByRole('button', { name: 'Cancel' }).click()
  await rf.waitFor({ state: 'detached' })
  assert.equal((await stored()).yearReviews?.[String(year)]?.highlights ?? '', '', 'Cancel saves nothing')
  await page.getByTestId('yr-edit-reflection').click()
  rf = page.getByTestId('yr-refl-form')
  await rf.getByRole('textbox', { name: `Highlights for ${year}` }).fill('Test highlight: learned to plan ahead')
  await rf.getByRole('textbox', { name: `Goals for next year for ${year}` }).fill('Test goal: read more')
  await rf.getByRole('button', { name: 'Save reflection' }).click()
  await rf.waitFor({ state: 'detached' })
  await page.getByTestId('yr-refl-read').getByText('Test goal: read more').waitFor()
  const saved = await stored()
  assert.equal(saved.version, 63)
  assert.equal(saved.yearReviews[String(year)].highlights, 'Test highlight: learned to plan ahead')
  // Reopening shows what was saved.
  await page.getByTestId('yr-edit-reflection').click()
  assert.equal(await page.getByTestId('yr-refl-form').getByRole('textbox', { name: `Highlights for ${year}` }).inputValue(), 'Test highlight: learned to plan ahead')
  await page.getByTestId('yr-refl-form').getByRole('button', { name: 'Cancel' }).click()
  await page.screenshot({ path: `${OUT}/134-year-in-review.png`, fullPage: true })

  // Last year is in the year list when there's anything from it; switching shows its own reflection,
  // and a finished year (after Jan 15) is frozen (item 17).
  const years = await page.getByTestId('yr-year').locator('option').allInnerTexts()
  assert.equal(years[0], String(year))
  if (years.length > 1) {
    await page.getByTestId('yr-year').selectOption(years[1])
    await page.getByRole('heading', { name: `Your ${years[1]} in review`, level: 1 }).waitFor()
    assert.doesNotMatch(await page.getByTestId('yr-refl-read').innerText(), /Test highlight/)
    const md0 = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    if (Number(years[1]) < year - 1 || md0 >= '01-15') {
      await page.getByTestId('yr-frozen').getByText(/Figures kept as they were/).waitFor()
      assert.ok((await stored()).yearReviews[years[1]].frozen.review.six.length === 6)
    } else await page.getByTestId('yr-finish').waitFor()
    await page.getByTestId('yr-year').selectOption(String(year))
  }
  await page.getByTestId('yr-refl-read').getByText('Test highlight: learned to plan ahead').waitFor()

  // Phone: a curved band with four numbers, and a row per area that opens it.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await phoneGo(page, 'Year in review')
    await page.getByTestId('yr-band').waitFor()
    await thisYear()
    assert.equal(await page.getByTestId('yr-band').locator('[data-testid^="yr-six-"]').count(), 4)
    await page.getByTestId('yr-row-planner').click()
    const sheet = page.getByRole('dialog', { name: `Planner & habits · ${year}` })
    await sheet.waitFor()
    assert.match(await sheet.innerText(), /tasks done/)
    await page.screenshot({ path: `${OUT}/134-year-in-review-phone.png` })
    await page.keyboard.press('Escape')
    await page.getByTestId('yr-row-reflection').click()
    assert.equal(await page.getByTestId('yr-refl-form').getByRole('textbox', { name: `Highlights for ${year}` }).inputValue(), 'Test highlight: learned to plan ahead')
    await page.getByTestId('yr-refl-form').getByRole('button', { name: 'Cancel' }).click()
  } finally {
    await deskAgain()
  }
  await nav('Wealth overview')
})

await step('Life timeline (Step 135): moments by year, filters, add/edit/delete your own, Spine look, rows open their page, phone list', async () => {
  await deskAgain()
  await goTo('Year in review')
  await page.getByRole('tab', { name: 'Timeline' }).click()
  const tl = page.getByTestId('life-timeline')
  await tl.waitFor()
  const rows = tl.getByTestId('lt-row')
  const before = await rows.count()
  assert.ok(before > 0, 'the timeline shows moments from the app')
  assert.match(await page.getByTestId('lt-subtitle').innerText(), /moments? from \d{4} to today/)

  // A filter chip narrows the list; All brings everything back.
  await page.getByTestId('lt-chip-goals').click()
  assert.ok((await rows.count()) <= before)
  for (const t of await rows.allInnerTexts()) assert.match(t, /goal|Project|date/)
  await page.getByTestId('lt-chip-all').click()
  assert.equal(await rows.count(), before)

  // Add your own moment; it's saved and shows under its year.
  await page.getByRole('button', { name: 'Add a moment' }).click()
  let dlg = page.getByRole('dialog', { name: 'Add a moment' })
  await dlg.getByRole('button', { name: 'Add moment' }).click()
  await dlg.getByRole('alert').waitFor()
  await dlg.getByRole('textbox', { name: 'What happened' }).fill('Test moment: started a new job')
  await dlg.getByLabel('Date').fill('2024-03-08')
  await dlg.getByLabel('Kind').selectOption('Work')
  await dlg.getByRole('textbox', { name: 'Note (optional)' }).fill('Test note')
  await dlg.getByRole('button', { name: 'Add moment' }).click()
  await dlg.waitFor({ state: 'detached' })
  let saved = await stored()
  assert.equal(saved.version, 63)
  const m = saved.moments.find((x) => x.title === 'Test moment: started a new job')
  assert.ok(m)
  assert.equal(m.date, '2024-03-08')
  assert.equal(m.kind, 'Work')
  const y2024 = tl.locator('section[aria-label="2024"]')
  await y2024.getByText('Test moment: started a new job').waitFor()
  await page.getByTestId('lt-chip-moments').click()
  assert.equal(await rows.count(), 1)
  await page.screenshot({ path: `${OUT}/135-life-timeline.png`, fullPage: true })

  // Clicking your own moment opens it to edit; then delete it.
  await rows.first().click()
  dlg = page.getByRole('dialog', { name: 'Edit moment' })
  await dlg.getByRole('textbox', { name: 'What happened' }).fill('Test moment: new job')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await dlg.waitFor({ state: 'detached' })
  assert.ok((await stored()).moments.some((x) => x.title === 'Test moment: new job'))
  await rows.first().click()
  dlg = page.getByRole('dialog', { name: 'Edit moment' })
  await dlg.getByRole('button', { name: 'Delete' }).click()
  await dlg.waitFor({ state: 'detached' })
  assert.equal((await stored()).moments.length, 0)
  await page.getByTestId('lt-chip-all').click()

  // The Spine look shows the same moments down a line.
  await page.getByRole('tab', { name: 'Spine' }).click()
  await page.getByTestId('lt-spine').waitFor()
  await page.screenshot({ path: `${OUT}/135-life-timeline-spine.png`, fullPage: true })
  await page.getByRole('tab', { name: 'List' }).click()

  // Books are not on it (Step 251); a goal or a project opens where it lives.
  assert.equal(await page.getByTestId('lt-chip-books').count(), 0)
  assert.equal(await rows.filter({ hasText: /Book by/ }).count(), 0)
  await page.getByTestId('lt-chip-goals').click()
  if (await rows.count()) {
    await rows.first().click()
    await tl.waitFor({ state: 'detached' })
  }

  // Important dates can now be marked as a Milestone.
  await goTo('Important Dates')
  await page.getByRole('button', { name: 'Add date' }).first().click()
  const vals = await page.locator('#date-categories option').evaluateAll((os) => os.map((o) => o.value))
  assert.ok(vals.includes('Milestone'))
  await page.keyboard.press('Escape')

  // Phone: the same list by year, with a Moment button and chips that wrap (no sideways scrolling).
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await phoneGo(page, 'Year in review')
    await page.getByRole('tab', { name: 'Timeline' }).click()
    await page.getByTestId('life-timeline').waitFor()
    assert.ok((await page.getByTestId('lt-row').count()) > 0)
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    assert.equal(wide, false)
    await page.getByRole('button', { name: 'Moment', exact: true }).click()
    await page.getByRole('dialog', { name: 'Add a moment' }).waitFor()
    await page.keyboard.press('Escape')
    await page.screenshot({ path: `${OUT}/135-life-timeline-phone.png` })
  } finally {
    await deskAgain()
  }
  await nav('Wealth overview')
})

await step('Forms ask first (Step 207): a form with typing in it asks before Escape, a tap outside or Back closes it, and covers the top bar', async () => {
  await nav('Today')
  const title = page.getByPlaceholder('What needs to get done?')
  const ask = page.getByTestId('modal-ask')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  // Nothing behind the pop-up can be pressed, the top bar included.
  assert.equal(await page.evaluate(() => Boolean(document.elementFromPoint(300, 30).closest('.topnav'))), false)
  await title.fill('Half a tho')
  await page.keyboard.press('Escape')
  await ask.waitFor()
  await ask.getByRole('button', { name: 'Keep editing' }).click()
  assert.equal(await title.inputValue(), 'Half a tho')
  await page.mouse.click(12, 400)
  await ask.waitFor()
  await page.keyboard.press('Escape') // Escape on the question keeps editing
  await ask.waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
  await page.goBack()
  await ask.waitFor()
  assert.equal(await title.inputValue(), 'Half a tho')
  await page.screenshot({ path: `${OUT}/207-form-asks.png` })
  await ask.getByRole('button', { name: 'Discard' }).click()
  await title.waitFor({ state: 'detached' })
  // Nothing typed, or typed and taken out again: it closes at once.
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await moreOptions() // showing more of the form isn't a change
  await title.fill('x')
  await title.fill('')
  await page.keyboard.press('Escape')
  await title.waitFor({ state: 'detached' })
})

const quickOnes = async (options) => {
  const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', deviceScaleFactor: 2, ...options })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`step 209: ${e.message}`))
  const now = new Date()
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 15)
  const day = (n) => key(new Date(now.getFullYear(), now.getMonth(), n))
  const task = (id, title, n, category, more) => ({ id, title, dueDate: day(n), category, createdAt: '2026-01-01T12:00:00', ...more })
  await p.addInitScript((data) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('premium-planner:data', JSON.stringify(data))
    }
  }, {
    version: 35,
    settings: { name: 'Test', moneySource: 'app' },
    tasks: [
      ...[1, 2, 3, 4, 5].map((i) => task(`busy${i}`, `Busy ${i}`, 10, i % 2 ? 'work' : 'personal')),
      task('one', 'Alone', 20, 'health'),
    ],
    dates: [{ id: 'd1', title: 'Renewal', date: day(20) }],
    notes: [{ id: 'n1', title: 'Note', body: 'x', day: day(20) }],
    budget: {
      transactions: [
        ...Array.from({ length: 80 }, (_, i) => ({ id: `t${i}`, date: key(new Date(last.getFullYear(), last.getMonth(), 28)), description: `Filler ${i}`, amount: -1, type: 'expense', category: 'Groceries', origin: 'manual' })),
        { id: 'wanted', date: key(last), description: 'Bicycle pump', amount: -23.5, type: 'expense', category: 'Gifts', origin: 'manual' },
      ],
    },
  })
  return { own, p, last }
}

await step('Phone calendar (Step 209): a month day shows dots, and a chosen category keeps the page on the screen', async () => {
  const { own, p } = await quickOnes({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  try {
    await p.goto(URL)
    await phoneGo(p, 'Planner')
    await p.getByRole('button', { name: 'Month', exact: true }).click()
    const cell = (n) => p.locator(`.month-cell:not(.is-outside)`).nth(n - 1)
    assert.equal(await cell(10).locator('.month-dots i').count(), 3)
    assert.equal(await cell(10).locator('.month-dots').textContent(), '+2')
    assert.equal(await cell(20).locator('.month-dots i').count(), 3, 'a task, a date and a note')
    assert.equal(await cell(3).locator('.month-dots').count(), 0)
    const heights = await p.locator('.month-cell').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))])
    assert.equal(heights.length, 1, `every week is the same height, got ${heights}`)
    await cell(10).click()
    await p.locator('.task-title', { hasText: 'Busy 5' }).waitFor()
    await p.screenshot({ path: `${OUT}/209-phone-month.png` })
    const filter = p.getByLabel('Category filter', { exact: true })
    await p.evaluate(() => (window.__wide = window.innerWidth)) // too wide a page makes a phone zoom out
    for (const { value } of await filter.locator('option').evaluateAll((els) => els.map((o) => ({ value: o.value })))) {
      await filter.selectOption(value)
      const right = await filter.evaluate((e) => e.getBoundingClientRect().right - window.innerWidth)
      assert.ok(right <= 0, `${value}: the filter runs ${right} past the edge`)
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && window.innerWidth === window.__wide), `${value}: no sideways scrolling`)
    }
    await filter.selectOption('health')
    assert.equal(await p.locator('.month-dots').count(), 1, 'only the 20th has anything left')
    await p.screenshot({ path: `${OUT}/209-phone-filter.png` })
  } finally {
    await own.close()
  }
})

await step('Search (Step 209): a transaction opens in its own month with its details showing, on a phone and a computer', async () => {
  for (const phone of [true, false]) {
    const { own, p, last } = await quickOnes(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 820 } })
    try {
      await p.goto(URL)
      if (phone) {
        await p.getByRole('button', { name: 'Search', exact: true }).first().click()
        await p.getByRole('searchbox').first().fill('bicycle')
        await p.getByTestId('search-hit').filter({ hasText: 'Bicycle pump' }).click()
      } else {
        await p.locator('.sidenav').getByRole('button', { name: 'Search or jump to' }).click()
        await p.getByRole('combobox', { name: 'Search or jump to' }).fill('bicycle')
        await p.getByRole('option', { name: /Bicycle pump/ }).click()
      }
      const form = p.getByRole('dialog', { name: /transaction/i })
      await form.waitFor()
      assert.ok((await form.locator('input').evaluateAll((els) => els.map((e) => e.value))).includes('Bicycle pump'))
      await p.screenshot({ path: `${OUT}/209-found-form-${phone ? 'phone' : 'desk'}.png` })
      await p.keyboard.press('Escape')
      await form.waitFor({ state: 'detached' })
      const row = p.locator('[data-found]')
      assert.match(await row.textContent(), /Bicycle pump/)
      const box = await row.boundingBox()
      assert.ok(box.y > 0 && box.y + box.height < (await p.evaluate(() => window.innerHeight)) - 60, `the row is in sight, at ${box.y}`)
      assert.ok((await p.locator('.tx-month-nav, .desk-month').first().evaluate((e) => (e.tagName === 'SELECT' ? e.selectedOptions[0].textContent : e.textContent))).includes(last.toLocaleDateString('en-US', { month: 'short' })))
      await p.screenshot({ path: `${OUT}/209-found-${phone ? 'phone' : 'desk'}.png` })
      // Leaving and coming back opens the page as usual.
      if (phone) await phoneGo(p, 'Bills'), await phoneGo(p, 'Transactions')
      else await nav('Budget', p), await nav('Transactions', p)
      await p.getByTestId('tx-page').waitFor()
      assert.equal(await p.getByRole('dialog').count() + (await p.locator('[data-found]').count()), 0)
    } finally {
      await own.close()
    }
  }
})

await step('Look (Step 209): dark on a schedule or with the device, and remembered', async () => {
  const { own, p } = await quickOnes({ viewport: { width: 1280, height: 820 }, colorScheme: 'light' })
  const look = () => p.evaluate(() => document.documentElement.dataset.look)
  const day = new Date()
  const at = (h, m = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m)
  try {
    await p.clock.install({ time: at(19, 58) })
    await p.goto(URL)
    await openSettings('You', p)
    const card = p.getByTestId('look-card')
    assert.equal(await p.getByTestId('look-times').count(), 0)
    await card.getByText('On a schedule').click()
    assert.equal(await card.getByLabel('Dark from').inputValue(), '20:00')
    assert.equal(await look(), 'wealth')
    await p.clock.runFor('03:00')
    assert.equal(await look(), 'navy', 'goes dark at 8 PM while the app is open')
    await card.screenshot({ path: `${OUT}/209-look.png` })
    await p.setViewportSize({ width: 390, height: 844 })
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the choices fit a phone')
    assert.ok(await card.locator('.look-pill').evaluateAll((els) => els.every((e) => e.getBoundingClientRect().right <= window.innerWidth)))
    await card.screenshot({ path: `${OUT}/209-look-phone.png` })
    await p.setViewportSize({ width: 1280, height: 820 })
    await card.getByLabel('Dark from').fill('21:30')
    assert.equal(await look(), 'wealth')
    await p.clock.runFor(1000)
    await p.reload()
    await openSettings('You', p)
    assert.equal(await card.getByLabel('Dark from').inputValue(), '21:30')
    await card.getByText('Match my device').click()
    assert.equal(await look(), 'wealth')
    await p.emulateMedia({ colorScheme: 'dark' })
    await p.waitForFunction(() => document.documentElement.dataset.look === 'navy')
  } finally {
    await own.close()
  }
})

await step('Balances (Step 210): accounts follow transactions, on a phone and a computer, and a check-in starts them again', async () => {
  for (const phone of [true, false]) {
    const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', deviceScaleFactor: 2, ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 820 } }) })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`step 210: ${e.message}`))
    try {
      await p.goto(URL)
      await p.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), {
        version: 38,
        settings: { name: 'Test', moneySource: 'app' },
        tasks: [],
        budget: {
          accounts: { totals: [], cardOfMonth: null, list: [{ id: 'a', name: 'Test Checking', group: 'cash', balance: 1000, updatedOn: plus(-3) }, { id: 'b', name: 'Test Card', group: 'cards', balance: 200, limit: 1000, updatedOn: plus(-3) }] },
          transactions: [
            { id: 't1', origin: 'manual', type: 'expense', amount: -40, date: plus(-1), description: 'Test Shop', category: 'Food', account: 'Test Checking' },
            { id: 't2', origin: 'manual', type: 'transfer', amount: -150, date: plus(-1), description: 'Pay card', category: 'Credit Card Payment', account: 'Test Checking', toAccount: 'Test Card' },
          ],
        },
      })
      await p.reload()
      const go = (name) => (phone ? phoneGo(p, name) : nav(name, p))
      const row = (name) => p.getByTestId('account-row').filter({ hasText: name })
      const open = async (name) => (await go('Net worth'), (phone ? row(name).getByRole('button').first() : p.getByRole('button', { name: `Change ${name}`, exact: true })).click())
      const form = p.getByTestId('account-form')
      await go('Net worth')
      assert.match(await row('Test Checking').textContent(), /2 (transactions )?since check-in.*\$810\.00/)
      assert.match(await row('Test Card').textContent(), /5% of \$1,000 used.*1 (transaction )?since check-in.*\$50\.00/)
      await p.screenshot({ path: `${OUT}/210-accounts-${phone ? 'phone' : 'desk'}.png` })
      await open('Test Checking')
      assert.match(await p.getByTestId('account-since').textContent(), /^\$1,000\.00 on .+, then −\$190\.00 from 2 transactions since\./)
      await p.screenshot({ path: `${OUT}/210-account-${phone ? 'phone' : 'desk'}.png` })
      await p.keyboard.press('Escape')
      await form.waitFor({ state: 'detached' })
      // Deleting a transaction puts its money back.
      await go('Transactions')
      if (new Date().getDate() === 1) await p.getByRole('button', { name: 'Previous month' }).click() // yesterday was in it
      await p.getByTestId('tx-item').filter({ hasText: 'Test Shop' }).click()
      const tx = p.getByRole('dialog')
      await tx.getByRole('button', { name: 'Delete', exact: true }).click()
      await tx.getByRole('button', { name: /^(Delete|Yes)/ }).last().click({ timeout: 1500 }).catch(() => {}) // it asks once more
      await tx.waitFor({ state: 'detached' })
      await go('Net worth')
      assert.match(await row('Test Checking').textContent(), /1 (transaction )?since check-in.*\$850\.00/)
      // A check-in offers the balance as it is now, and starts from what you type.
      await p.getByTestId('balances-bar').getByRole('button', { name: /^Check in/ }).click()
      const panel = p.getByTestId('checkin')
      assert.equal(await panel.getByLabel('Test Checking balance').getAttribute('placeholder'), '850')
      await panel.getByLabel('Test Checking balance').fill('845.50')
      await panel.getByRole('button', { name: /^Save \w+ check-in$/ }).click()
      await panel.waitFor({ state: 'detached' })
      assert.match(await row('Test Checking').textContent(), /\$845\.50/)
      assert.doesNotMatch(await row('Test Checking').textContent(), /since/)
      assert.match(await row('Test Card').textContent(), /\$50\.00/, 'left out, so it goes on as it was')
    } finally {
      await own.close()
    }
  }
})

await step('Reload (Step 210): the new version opens even when the phone never says it has taken over', async () => {
  const swFile = `${DIST}/sw.js`
  const original = readFileSync(swFile, 'utf8')
  const own = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true, isMobile: true })
  const p = await own.newPage()
  p.setDefaultTimeout(12000)
  try {
    await p.goto(URL)
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.reload()
    writeFileSync(swFile, original.replace(/const VERSION = '(\w+)'/, (_, v) => `const VERSION = '${'e'.repeat(v.length)}'`))
    await p.evaluate(() => {
      ServiceWorker.prototype.postMessage = () => {} // the message never arrives
      return navigator.serviceWorker.getRegistration().then((r) => r.update())
    })
    const notice = p.getByTestId('update-notice')
    await Promise.all([p.waitForEvent('load'), notice.getByRole('button', { name: 'Reload' }).click().then(() => notice.getByRole('button', { name: 'Reloading…' }).waitFor({ timeout: 2000 }))])
  } finally {
    writeFileSync(swFile, original)
    await own.close()
  }
})

await step('Charge alerts (Step 212): worth a look on Transactions and Home, and subscriptions found in your charges', async () => {
  const back = (n) => {
    const d = new Date()
    d.setDate(d.getDate() - n)
    return d.toLocaleDateString('en-CA')
  }
  let k = 0
  const tx = (n, description, amount, account = 'Travel Card') => ({ id: `ca${k++}`, date: back(n), description, amount: -amount, category: 'Dining', account, type: 'expense', origin: 'bank' })
  const monthly = (name, amounts, last, account) => amounts.map((a, i) => tx(last + 30 * (amounts.length - 1 - i), name, a, account))
  const seed = {
    version: 40,
    settings: { name: 'Sam', moneySource: 'app', billsMoved: true },
    tasks: [],
    bills: [{ id: 'cab', name: 'StreamBox', amount: 15.49, dueDate: back(-20), repeat: { unit: 'month', interval: 1 }, subscription: { category: 'Video', account: 'Travel Card', started: 'Jan 2025' } }],
    budget: {
      transactions: [
        tx(1, 'Corner Bistro', 48.2),
        tx(1, 'Corner Bistro', 48.2),
        ...monthly('STREAMBOX.COM', [15.49, 15.49, 17.99], 2),
        ...monthly('City Power', [95, 130, 110, 214.6], 3),
        ...monthly('PhotoVault Pro', [9.99, 9.99, 9.99, 9.99], 5, 'Cash Back Card'),
        ...monthly('Old Gym', [30, 30, 30], 100),
        tx(4, 'Fresh Market', 86.4),
      ],
    },
  }
  const open = async (options) => {
    const own = await browser.newContext({ reducedMotion: 'reduce', ...options })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`charge alerts: ${e.message}`))
    await p.addInitScript((d) => {
      if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
      sessionStorage.setItem('seeded', '1')
    }, JSON.stringify(seed))
    await p.goto(URL)
    return { own, p }
  }
  const shot = (p, name) => p.screenshot({ path: `${OUT}/charge-${name}.png` })
  const alerts = (p) => p.getByTestId('charge-alert')

  // A computer.
  const c = await open({ viewport: { width: 1440, height: 900 } })
  try {
    const { p } = c
    const line = p.getByTestId('home-charge-alerts')
    assert.match(await line.textContent(), /Worth a look · Corner Bistro · \$48\.20 twice3/)
    assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'Home still fits one screen')
    await shot(p, 'home')
    await line.getByRole('button').click()
    await p.getByTestId('tx-page').waitFor()
    assert.deepEqual(await alerts(p).evaluateAll((l) => l.map((e) => e.dataset.kind)), ['double', 'price', 'odd'])
    await shot(p, 'transactions')
    // See both: only those two, then everything again.
    await alerts(p).nth(0).getByRole('button', { name: 'See both' }).click()
    await p.getByTestId('tx-only').waitFor()
    assert.equal(await p.getByTestId('tx-item').count(), 2)
    await p.getByRole('button', { name: 'Show everything' }).click()
    await p.getByTestId('tx-only').waitFor({ state: 'detached' })
    // Dismissing can be undone; without that it stays away, also after opening the app again.
    await alerts(p).nth(0).getByRole('button', { name: 'Both are right' }).click()
    assert.equal(await alerts(p).count(), 2)
    await p.getByTestId('app-toast').getByRole('button', { name: 'Undo' }).click()
    assert.equal(await alerts(p).count(), 3)
    await alerts(p).nth(0).getByRole('button', { name: 'Both are right' }).click()
    // The new price goes to the bill.
    await alerts(p).filter({ hasText: 'StreamBox' }).getByRole('button', { name: 'Update the bill' }).click()
    assert.equal(await alerts(p).count(), 1)
    await alerts(p).getByRole('button', { name: 'That’s right' }).click()
    assert.equal(await p.getByTestId('charge-alerts').count(), 0)
    await p.waitForTimeout(700)
    await p.reload()
    await p.getByTestId('home-room-wealth').waitFor()
    assert.equal(await line.count(), 0)
    // Subscriptions: what isn't on the list yet.
    await p.locator('.sidenav-nav .nav-item', { hasText: 'Bills' }).first().click()
    await p.getByRole('button', { name: 'Subscriptions', exact: true }).click()
    assert.match(await p.getByTestId('subscriptions').textContent(), /StreamBox.*\$17\.99/)
    const found = p.getByTestId('found-subscription')
    assert.equal(await found.count(), 1, 'not the gym that stopped, nor the power bill that varies')
    assert.match(await found.textContent(), /PhotoVault Pro.*Cash Back Card · about every month since .*\$9\.99 a month/)
    await shot(p, 'subscriptions')
    await found.getByRole('button', { name: 'PhotoVault Pro is not a subscription' }).click()
    assert.equal(await found.count(), 0)
    await p.getByTestId('app-toast').getByRole('button', { name: 'Undo' }).click()
    await found.getByRole('button', { name: 'Add PhotoVault Pro as subscription' }).click()
    assert.equal(await found.count(), 0)
    assert.match(await p.getByTestId('subscriptions').textContent(), /PhotoVault Pro.*\$9\.99/)
  } finally {
    await c.own.close()
  }

  // A phone: only the most important one on Home, the rest on Transactions.
  const f = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' })
  try {
    const { p } = f
    await alerts(p).first().waitFor()
    assert.equal(await alerts(p).count(), 1)
    await shot(p, 'phone')
    await alerts(p).getByRole('button', { name: 'See both' }).click()
    await p.getByTestId('tx-only').waitFor()
    assert.equal(await p.getByTestId('tx-item').count(), 2)
    assert.equal(await alerts(p).count(), 1, 'the one you came from, to answer it here')
    await shot(p, 'phone-both')
    await p.goBack()
    await p.getByRole('button', { name: 'See all 3' }).click()
    await p.getByTestId('tx-page').waitFor()
    assert.equal(await alerts(p).count(), 3)
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways')
  } finally {
    await f.own.close()
  }
})

await step('Home (Step 213): a small line for reading and one for health, on a phone and a computer; each opens its page, and neither shows with nothing to say', async () => {
  for (const phone of [true, false]) {
    const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', deviceScaleFactor: 2, ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 820 } }) })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`step 213: ${e.message}`))
    const seed = async (more) => {
      await p.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), { version: 39, settings: { name: 'Test' }, tasks: [], ...more })
      await p.reload()
      await p.getByTestId(phone ? 'phone-home-coming' : 'home-room-life').waitFor()
    }
    try {
      await p.goto(URL)
      await seed({})
      assert.equal(await p.getByTestId('home-reading').count() + (await p.getByTestId('home-health').count()), 0, 'nothing to say')
      await seed({
        books: { items: [{ id: 'b1', title: 'Test Book With A Rather Long Title That Goes On And On', status: 'reading', progress: 62 }, { id: 'b2', title: 'Other', status: 'reading', progress: 5 }], goals: {} },
        health: { entries: [{ date: plus(0), bedtime: '23:00', wake: '06:15', energy: 7, weight: 170 }] },
      })
      assert.match(await p.getByTestId('home-reading').textContent(), /^Reading.*Test Book.*62%$/)
      const line = await p.getByTestId('home-health').textContent()
      assert.match(line, /^Health.*7h 15m sleep · Energy 7/)
      assert.doesNotMatch(line, /170/)
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false)
      await p.screenshot({ path: `${OUT}/213-home-${phone ? 'phone' : 'desk'}.png` })
      for (const [id, heading] of [['home-reading', /Test Book/], ['home-health', /Energy/]]) {
        const row = p.getByTestId(id)
        await ((await row.evaluate((el) => el.tagName)) === 'BUTTON' ? row : row.getByRole('button')).click()
        await row.waitFor({ state: 'detached' })
        await p.locator('.main').getByText(heading).first().waitFor()
        await p.reload()
        if (!(await row.count())) await (phone ? p.locator('.tab-bar').getByText('Home', { exact: true }) : p.locator('.nav-item').first()).click()
        await row.waitFor()
      }
    } finally {
      await own.close()
    }
  }
})

await step('Trash (Step 214): Undo right after deleting, restore from Settings, and delete for good', async () => {
  const today = new Date().toLocaleDateString('en-CA')
  const old = (n) => new Date(Date.now() - n * 86400000).toISOString()
  const task = (id, title, more = {}) => ({ id, title, dueDate: today, priority: 'medium', category: 'personal', projectId: null, createdAt: old(40), updatedAt: old(40), ...more })
  const seed = {
    version: 41,
    settings: { name: 'Sam', moneySource: 'app', billsMoved: true },
    projects: [{ id: 'garden', name: 'Garden', color: '#2f7a4f' }],
    tasks: [task('t1', 'Water the plants'), task('t2', 'Dig a bed', { projectId: 'garden' })],
    notes: [{ id: 'n1', title: 'Seed list', body: 'Tomatoes, basil', createdAt: old(2), updatedAt: old(2) }],
    bills: [],
    budget: { transactions: [{ id: 'x1', date: today, description: 'Fresh Market', amount: -86.4, category: 'Groceries', account: 'Travel Card', type: 'expense', origin: 'manual' }] },
    trash: [
      { id: 'task:gone', kind: 'task', at: old(31), index: 0, items: [task('gone', 'Too old')] },
      { id: 'task:last', kind: 'task', at: old(28), index: 0, items: [task('last', 'Nearly gone')] },
    ],
  }
  const open = async (options) => {
    const own = await browser.newContext({ reducedMotion: 'reduce', ...options })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`trash: ${e.message}`))
    await p.addInitScript((d) => {
      if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
      sessionStorage.setItem('seeded', '1')
    }, JSON.stringify(seed))
    await p.goto(URL)
    await p.waitForTimeout(300)
    return { own, p }
  }
  const row = (p, name) => p.getByTestId('trash-row').filter({ hasText: name })
  const undo = (p) => p.getByTestId('app-toast').getByRole('button', { name: 'Undo' })

  const c = await open({ viewport: { width: 1440, height: 900 } })
  try {
    const { p } = c
    const nav = (name) => p.locator('.sidenav .nav-item', { hasText: name }).first().click()
    // A transaction: deleted, taken back with Undo, deleted again.
    const deleteTx = async () => {
      await p.getByTestId('tx-item').filter({ hasText: 'Fresh Market' }).click()
      const form = p.getByRole('dialog')
      await form.getByRole('button', { name: 'Delete', exact: true }).click()
      await form.getByRole('button', { name: /^(Delete|Yes)/ }).last().click({ timeout: 1500 }).catch(() => {})
      await form.waitFor({ state: 'detached' })
    }
    await nav('Transactions')
    await deleteTx()
    assert.match(await p.getByTestId('app-toast').textContent(), /Deleted “Fresh Market · \$86\.40”/)
    assert.equal(await p.getByTestId('tx-item').count(), 0)
    await undo(p).click()
    await p.getByTestId('tx-item').filter({ hasText: 'Fresh Market' }).waitFor()
    await deleteTx()
    // A project takes its tasks' link along.
    await nav('Projects')
    await p.locator('.main').getByText('Garden', { exact: true }).first().click()
    await p.getByRole('button', { name: /^Edit/ }).first().click()
    await p.getByRole('dialog').getByRole('button', { name: /Delete/ }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click()
    await p.waitForTimeout(700)
    // Still there after the app is opened again.
    await p.reload()
    await nav('Settings')
    const sec = p.getByTestId('settings-section').filter({ hasText: 'Trash' })
    assert.match(await sec.innerText(), /3 deleted things/)
    await sec.click()
    const rows = p.getByTestId('trash-row')
    assert.deepEqual(await rows.locator('.trash-name').allTextContents(), ['Garden', 'Fresh Market · $86.40', 'Nearly gone'], 'newest first; what is over 30 days old is gone')
    assert.match(await row(p, 'Nearly gone').textContent(), /Task · deleted .* · 2 days left/)
    await p.screenshot({ path: `${OUT}/trash-computer.png` })
    await row(p, 'Garden').getByRole('button', { name: 'Restore Garden' }).click()
    assert.match(await p.getByTestId('app-toast').textContent(), /“Garden” is back/)
    await row(p, 'Nearly gone').getByRole('button', { name: 'Delete Nearly gone for good' }).click()
    await row(p, 'Nearly gone').getByRole('button', { name: 'Delete for good' }).click()
    assert.equal(await rows.count(), 1)
    await p.getByRole('button', { name: 'Empty trash…' }).click()
    await p.getByRole('button', { name: 'Yes, delete all for good' }).click()
    await p.getByTestId('trash-empty').waitFor()
    await nav('Projects')
    await p.locator('.main').getByText('Garden', { exact: true }).first().click()
    await p.locator('.main').getByText('Dig a bed').first().waitFor()
  } finally {
    await c.own.close()
  }

  const f = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  try {
    const { p } = f
    await p.getByTestId('life-task').filter({ hasText: 'Water the plants' }).locator('.ld-title').click()
    await p.getByRole('dialog').getByRole('button', { name: /Delete/ }).click()
    await p.getByText('You can get it back from Settings → Trash for 30 days.').waitFor()
    await p.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).last().click()
    await undo(p).waitFor()
    await p.screenshot({ path: `${OUT}/trash-undo.png` })
    await undo(p).click()
    await p.getByTestId('life-task').filter({ hasText: 'Water the plants' }).waitFor()
    await p.getByRole('button', { name: 'Settings' }).first().click()
    await p.getByTestId('settings-section').filter({ hasText: 'Trash' }).click()
    assert.equal(await p.getByTestId('trash-row').count(), 1)
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways')
    await p.screenshot({ path: `${OUT}/trash-phone.png` })
  } finally {
    await f.own.close()
  }
})

await step('Kept safe (Step 216): last words before closing, crashes, blocked storage, and days that stay put', async () => {
  const seed = (more = {}) => ({
    version: 41,
    settings: { name: 'Sam', moneySource: 'app', billsMoved: true },
    tasks: [{ id: 't1', title: 'Call the bank', dueDate: plus(0), priority: 'medium', category: 'personal', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }],
    notes: [{ id: 'n1', title: 'Seed list', body: 'Basil', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }],
    bills: [],
    budget: { transactions: [] },
    ...more,
  })
  const open = async (data, { setup, ...options } = {}) => {
    const own = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block', ...options })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    await setup?.(p)
    await p.addInitScript((d) => {
      try {
        if (!localStorage.seeded) localStorage.setItem('premium-planner:data', d)
        localStorage.seeded = 1
      } catch {
        // blocked: nothing to seed
      }
    }, JSON.stringify(data))
    await p.goto(URL)
    return p
  }
  const nav = (p, name) => p.locator('.sidenav .nav-item', { hasText: name }).first().click()
  const saved = (p) => p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))
  // Makes the app fail where it draws these words.
  const breaks = (words) => async (p) =>
    p.route('**/assets/*.js', async (route) => {
      const answer = await route.fetch()
      let text = await answer.text()
      for (const q of ['"', "'", '`']) text = text.split(q + words + q).join('(()=>{throw Error("test problem")})()')
      await route.fulfill({ response: answer, body: text })
    })

  const typing = async () => {
    // With years of money saved, each save takes longer than a keystroke.
    const transactions = Array.from({ length: 12000 }, (_, i) => ({ id: `x${i}`, date: plus(-(i % 900) - 1), type: 'expense', description: `Shop ${i % 300}`, category: 'Food', account: 'Card', amount: -(5 + (i % 700) / 10), notes: '', origin: 'manual' }))
    const p = await open(seed({ budget: { transactions } }))
    await nav(p, 'Notes')
    const body = p.locator('.main textarea').first()
    await body.click()
    await p.keyboard.press('End')
    await p.keyboard.type(' and twenty letters more')
    await p.waitForTimeout(80) // closed right after the last letter; before Step 216 most of the words were still waiting
    await p.reload()
    await p.waitForFunction(() => window.premiumPlannerStore)
    assert.equal((await saved(p)).notes[0].body, 'Basil and twenty letters more')
    assert.equal(await p.evaluate(() => window.premiumPlannerStore.keys().filter((k) => k.includes('left')).length), 0)
    // A new note left empty goes without a trace.
    await nav(p, 'Notes')
    await p.locator('.main').getByRole('button', { name: /New note/ }).first().click()
    await nav(p, 'Today')
    await p.waitForTimeout(300)
    const after = await saved(p)
    assert.equal(after.notes.length, 1)
    assert.equal(after.trash, undefined)
    assert.equal(await p.getByTestId('app-toast').count(), 0)
    // This browser hasn't promised to keep the data, and nothing syncs: Settings says so.
    await nav(p, 'Settings')
    await p.getByTestId('settings-section').filter({ hasText: 'Backups' }).click()
    await p.getByTestId('may-be-cleared').waitFor()
    await p.screenshot({ path: `${OUT}/safe-storage.png` })
    // A save that fails for another reason than a full disk doesn't blame the disk.
    await p.evaluate(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('no', 'UnknownError')
      }
    })
    await nav(p, 'Notes')
    await p.locator('.main textarea').first().fill('Mint')
    await p.getByTestId('save-failed').getByText(/couldn’t write it/).waitFor()
    await p.context().close()
  }
  const crashes = async () => {
    const p = await open(seed(), { setup: breaks('Edit task') })
    await nav(p, 'Today')
    await p.getByText('Call the bank').first().click()
    const box = p.getByTestId('popup-safety')
    await box.waitFor()
    await p.screenshot({ path: `${OUT}/safe-form.png` })
    await box.getByRole('button', { name: 'Close' }).click()
    await box.waitFor({ state: 'detached' })
    await p.getByText('Call the bank').first().waitFor()
    await p.context().close()
    const q = await open(seed(), { setup: breaks('Search or jump to') })
    await q.getByTestId('app-safety').waitFor()
    await q.screenshot({ path: `${OUT}/safe-app.png` })
    const [file] = await Promise.all([q.waitForEvent('download'), q.getByRole('button', { name: 'Download a backup' }).click()])
    assert.equal(JSON.parse(readFileSync(await file.path(), 'utf8')).tasks[0].title, 'Call the bank')
    await q.context().close()
  }
  const blocked = async () => {
    const p = await open(seed(), {
      setup: (page) =>
        page.addInitScript(() => {
          const no = () => {
            throw new DOMException('denied', 'SecurityError')
          }
          for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) Object.defineProperty(window, name, { get: no })
        }),
    })
    await p.getByTestId('storage-off').getByText('This browser window can’t save anything').waitFor()
    await p.screenshot({ path: `${OUT}/safe-off.png` })
    await p.context().close()
  }
  const zones = async () => {
    // Finished late on Monday in New York, already Tuesday in Paris.
    const done = { ...seed().tasks[0], completed: true, completedAt: '2026-12-22T04:30:00.000Z' }
    const p = await open(seed({ tasks: [done] }), { timezoneId: 'America/New_York' })
    await nav(p, 'Today')
    await p.waitForFunction(() => window.premiumPlannerStore)
    const home = { ...seed(), version: 42, tasks: [{ ...done, closedOn: '2026-12-21' }] }
    await p.context().close()
    const q = await open(home, { timezoneId: 'Europe/Paris' })
    await nav(q, 'Notes')
    await q.locator('.main textarea').first().fill('Saved in Paris')
    await q.waitForTimeout(300)
    assert.equal((await saved(q)).tasks[0].closedOn, '2026-12-21')
    await q.context().close()
  }
  await Promise.all([typing(), crashes(), blocked(), zones()])
})

// ---------- Air Force (Step 225) ----------
// Its own window each time, on Monday, February 1, 2027: a workday, with workouts on Thu, Fri and Sat.
const airforce = async (af, { data = {}, drive = false, ...options } = {}) => {
  const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: 'America/New_York', viewport: { width: 1440, height: 950 }, ...options })
  if (drive) await useFakeGoogle(own)
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`air force: ${e.message}`))
  await p.clock.install({ time: new Date('2027-02-01T09:00:00-05:00') })
  await p.addInitScript((d) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
    sessionStorage.setItem('seeded', '1')
  }, JSON.stringify({ version: 48, settings: { name: 'Test', backupAuto: false }, tasks: [], projects: [], ...(af ? { airforce: af } : {}), ...data }))
  await p.goto(URL)
  if (options.isMobile) await phoneGo(p, 'Air Force')
  else await nav('Air Force', p)
  await p.getByTestId(af ? 'af-calendar' : 'af-setup').waitFor()
  const cell = (day) => p.locator(`.af-cell[data-date="2027-02-${String(day).padStart(2, '0')}"]`)
  return {
    own, p, cell,
    toast: (text) => p.getByTestId('app-toast').getByText(text).waitFor(),
    entries: (day) => cell(day).locator('.af-entry').allTextContents(),
    tab: (name) => p.locator('.af-tabs').getByRole('button', { name, exact: true }).click(),
    dialog: () => p.getByRole('dialog').last(),
    press: (name) => p.getByRole('button', { name, exact: true }).first().click(),
    saved: async () => (await p.waitForTimeout(350), p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).airforce)),
    fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
    // Nothing in the plan is on the calendar twice, and nothing open sits in the past.
    whole: async () => {
      const ids = await p.locator('.af-entry').evaluateAll((all) => all.map((x) => x.dataset.id))
      assert.equal(new Set(ids).size, ids.length, 'no assignment twice')
    },
  }
}
const ready = { start: '2027-02-01', group: 'm0', base: { pushups: 10, situps: 10 } }
// Chapters 1 to 3, which are only read, already done: Chapter 4 is next.
const begun = { ...ready, items: { ch01: { done: '2027-01-20' }, ch02: { done: '2027-01-20' }, ch03: { done: '2027-01-20' } } }

await step('Air Force (Step 225): setting it up moves an old project’s study section over, and the month opens first', async () => {
  const study = { on: true, target: 70, subjects: {}, scores: [{ id: 's1', what: 'afqt', value: 63, date: '2027-01-20' }], log: [{ id: 'l1', subject: 'wk', minutes: 75, date: '2027-01-30' }], files: [{ id: 'f1', fileId: 'pdf-1', name: 'Chapter 4 Word Knowledge.pdf', size: 9, subject: 'wk' }], folderId: 'notes-folder-1' }
  const { own, p, cell, press, tab, saved } = await airforce(null, { data: { version: 43, projects: [{ id: 'enlist', name: 'Enlistment', color: '#7db8ff', study }], travel: { trips: [{ id: 't1', name: 'Lake trip', startDate: '2027-03-01', endDate: '2027-03-03', status: 'planned' }], bucket: [] } } })
  try {
    await p.getByLabel('Fitness test group').selectOption({ label: 'Male, under 25' })
    await p.getByLabel('Push-ups you can do in 1 minute').fill('10')
    await p.getByLabel('Sit-ups you can do in 1 minute').fill('10')
    await p.getByLabel(/Lake trip/).check()
    await p.getByLabel('Vacation name').fill('Cruise')
    await p.getByLabel('First day').fill('2027-02-21')
    await p.getByLabel('Last day').fill('2027-02-18')
    await press('Make my plan')
    await p.getByRole('alert').getByText(/Pick the first and last day/).waitFor()
    await p.getByLabel('First day').fill('2027-02-18')
    await p.getByLabel('Last day').fill('2027-02-21')
    await press('Make my plan')
    const calendar = p.getByTestId('af-calendar')
    await calendar.getByRole('heading', { name: 'February 2027' }).waitFor()
    assert.equal(await calendar.getByRole('button', { name: 'Month', exact: true }).getAttribute('aria-pressed'), 'true')
    assert.equal(await calendar.getByRole('button', { name: 'Combined' }).getAttribute('aria-pressed'), 'true')
    for (const d of [18, 19, 20, 21]) assert.match(await cell(d).textContent(), new RegExp(`^${d}Cruise$`), 'a full break')
    assert.match(await cell(1).textContent(), /^1RestCh 1: readCh 2: read$/)
    assert.match(await cell(4).textContent(), /Ch \d+: .*Wk 1: run \+ strength/)
    assert.match(await cell(8).textContent(), /^8Rest/)
    // The chapters about the test itself are only read.
    await cell(1).locator('.af-entry').first().click()
    assert.match(await p.getByTestId('af-checklist').textContent(), /^Checklist 0 of 1 done.*Read the chapterPages 7–17\.$/)
    await p.keyboard.press('Escape')
    await p.screenshot({ path: `${OUT}/225-airforce-month.png`, fullPage: true })
    // What the project held is here now, and the project is an ordinary one again.
    const af = await saved()
    assert.deepEqual([af.afqt, af.scores.length, af.log.length, af.files.length, af.breaks.map((b) => b.name)], [70, 1, 1, 1, ['Lake trip', 'Cruise']])
    await tab('Study')
    assert.match(await p.getByTestId('study-afqt').textContent(), /63of 70 target/)
    assert.equal(await p.getByTestId('study-file').getByRole('link').getAttribute('href'), 'https://drive.google.com/file/d/pdf-1/view')
    await p.locator('.sidenav .nav-item', { hasText: 'Projects' }).first().click()
    await p.locator('.sidenav').getByText('Enlistment').first().click()
    await p.getByTestId('project-tasks').waitFor()
    assert.equal(await p.getByRole('group', { name: 'Show' }).count(), 0)
  } finally {
    await own.close()
  }
})

await step('Air Force study (Step 225): finish, undo, do early, delay by one day or several, skip and put back; the rest of the plan follows', async () => {
  const { own, p, cell, entries, dialog, press, tab, saved, toast, whole } = await airforce(begun)
  try {
    const today = p.getByTestId('af-today')
    const [first] = await entries(1)
    assert.equal(first, 'Ch 4: read')
    // Do today's part: a check on the calendar, and the rest of the chapter carries on.
    await today.locator('.af-tick').first().click()
    await toast(/^Done for now. Next: Chapter 4: .* \(notes, problems\)/)
    assert.equal((await entries(1))[0], `✓ ${first}`)
    assert.deepEqual((await saved()).items, { ...begun.items, ch04: { steps: { read1: '2027-02-01', read2: '2027-02-01' } } })
    // Undo it from the calendar.
    await cell(1).locator('.af-entry').first().click()
    await press('Not done after all')
    await toast(/is back in the plan/)
    assert.deepEqual(await entries(1), [first])
    assert.deepEqual((await saved()).items, begun.items)
    // One day later: it moves, everything after it waits, nothing doubles.
    await today.getByRole('button', { name: /^Not today/ }).first().click()
    await toast(/Moved to Tue, Feb 2/)
    assert.match((await entries(2))[0], /^↷ Ch 4: read/)
    assert.deepEqual(await entries(1), [])
    await whole()
    await p.getByTestId('app-toast').getByRole('button', { name: 'Undo' }).click()
    assert.deepEqual(await entries(1), [first])
    // The whole day, a week later.
    await press('Change today')
    await dialog().getByRole('button', { name: '1 week' }).click()
    await toast(/Study from Mon, Feb 1 moved/)
    await whole()
    assert.match((await entries(8))[0], /^↷ Ch 4: read/)
    assert.deepEqual([...(await entries(1)), ...(await entries(2))], [], 'nothing jumps ahead')
    await p.getByTestId('app-toast').getByRole('button', { name: 'Undo' }).click()
    // A test done early, with a score for every part; then a date of your own for a chapter.
    await tab('Study')
    const chapters = p.getByTestId('af-chapters')
    assert.equal(await chapters.locator('.af-next').count(), 18)
    await p.getByRole('region', { name: 'Practice tests' }).getByRole('button', { name: 'Practice Exam 1', exact: true }).click()
    await dialog().getByText('General Science').waitFor()
    await press('Enter score and finish')
    await dialog().getByLabel(/^Arithmetic Reasoning/).fill('40')
    await press('Save and finish')
    await p.getByRole('alert').getByText('Arithmetic Reasoning has 30 questions: enter 0 to 30.').waitFor()
    await dialog().getByLabel(/^Arithmetic Reasoning/).fill('24')
    await dialog().getByLabel(/^Mechanical/).fill('10')
    await press('Save and finish')
    await toast(/Done: Practice Exam 1/)
    await tab('Calendar')
    assert.ok((await entries(1)).some((t) => /✓ Practice Exam 1/.test(t)))
    const [monday] = await entries(8)
    await cell(8).locator('.af-entry.is-study').first().click()
    await dialog().getByLabel('Or move it to').fill('2027-02-24')
    await dialog().getByRole('button', { name: 'Move', exact: true }).click()
    await toast(/Moved to Wed, Feb 24. What comes after it moved too/)
    assert.deepEqual([await entries(9), (await entries(24))[0].startsWith(`↷ ${monday.split(',')[0]}`)], [[], true])
    // A chapter under 80 percent: it says so, and adds nothing to the plan.
    await tab('Study')
    await chapters.getByRole('button', { name: 'Chapter 17: Assembling Objects' }).click()
    await dialog().getByRole('checkbox').first().waitFor()
    for (const n of [0, 1, 2, 3]) await dialog().getByRole('checkbox').nth(n).click()
    await dialog().getByLabel('Right answers, out of 16').fill('1')
    await press('Save and finish')
    await toast(/under 80%, so look at what you missed/)
    assert.equal(await chapters.locator('.af-next').count(), 18)
    // Skip, and put back.
    await p.getByRole('region', { name: 'Practice tests' }).getByRole('button', { name: 'Practice Exam 3' }).click()
    await press('Skip it')
    await p.getByTestId('af-skipped').getByRole('button', { name: 'Put back' }).click()
    await p.getByTestId('af-skipped').waitFor({ state: 'detached' })
    await tab('Overview')
    assert.match(await p.getByTestId('af-overview').textContent(), /Mechanical Comprehension 40%/)
    // Everything is still there after a restart.
    const was = await saved()
    await p.reload()
    await nav('Air Force', p)
    assert.deepEqual(await saved(), was)
  } finally {
    await own.close()
  }
})

await step('Air Force, restoring the study plan (Step 234): lists what was moved, skipped or changed, puts it back, keeps finished work; Undo; a phone', async () => {
  const minutes = { 0: 120, 1: 45, 2: 120, 3: 120, 4: 240, 5: 240, 6: 240 }
  const changed = { ...begun, minutes, items: { ...begun.items, ch04: { on: '2027-02-10', moves: 1 }, ch06: { skip: true } }, days: { '2027-02-03': { kind: 'out' } } }
  const { own, p, dialog, saved, toast, fits } = await airforce(changed)
  const plain = await airforce(begun)
  try {
    const all = (q) => q.locator('.af-entry').evaluateAll((els) => els.map((e) => [e.dataset.id, e.closest('[data-date]').dataset.date, e.textContent]))
    const before = await all(p)
    assert.notDeepEqual(before, await all(plain.p))
    const open = async () => {
      await p.locator('.af-head').getByRole('button', { name: 'Settings' }).click()
      await dialog().getByRole('button', { name: 'Restore the study plan…' }).click()
      await p.getByTestId('af-restore').waitFor()
    }
    await open()
    assert.equal(await p.getByTestId('af-restore').getByRole('checkbox').count(), 4)
    await p.screenshot({ path: `${OUT}/234-restore.png` })
    // Untick one to keep it.
    await dialog().getByLabel(/marked: not available/).uncheck()
    await dialog().getByRole('button', { name: 'Restore', exact: true }).click()
    await toast(/The study plan is restored\./)
    assert.deepEqual((await saved()).days, { '2027-02-03': { kind: 'out' } })
    await p.getByRole('button', { name: 'Undo', exact: true }).click()
    await p.waitForTimeout(100)
    assert.deepEqual(await all(p), before, 'Undo brings the changes back')
    await open()
    await dialog().getByRole('button', { name: 'Restore', exact: true }).click()
    await toast(/The study plan is restored\./)
    assert.deepEqual(await all(p), await all(plain.p), 'the same calendar as a plan nobody touched')
    assert.equal((await saved()).items.ch01.done, '2027-01-20', 'finished work stays')
    await open()
    await dialog().getByText(/Nothing was moved, skipped or marked/).waitFor()
    await p.setViewportSize({ width: 390, height: 844 })
    await fits()
    await p.screenshot({ path: `${OUT}/234-restore-phone.png` })
  } finally {
    await own.close()
    await plain.own.close()
  }
})

await step('Air Force workouts (Step 225): do one with the timer, move one, a day off, overtime, results and a vacation', async () => {
  const { own, p, cell, entries, dialog, press, tab, saved, toast } = await airforce(ready)
  try {
    await press('Workouts')
    assert.deepEqual([await entries(1), (await entries(4)).length], [[], 1])
    // An unexpected day off: more study time, and a workout only if you add it.
    await p.getByRole('button', { name: 'Change today' }).click()
    await dialog().getByRole('button', { name: 'Day off' }).click()
    await toast(/up to 4h of study/)
    assert.deepEqual(await entries(1), [], 'offered, not added')
    await dialog().getByRole('button', { name: 'Add a workout' }).click()
    await p.keyboard.press('Escape')
    assert.equal((await entries(1)).length, 1)
    // Overtime tomorrow: 30 minutes of study at most.
    await cell(2).locator('.af-cell-day').click()
    await dialog().getByRole('button', { name: 'Overtime' }).click()
    await p.keyboard.press('Escape')
    await press('Combined')
    assert.match(await cell(2).textContent(), /Overtime/)
    assert.ok((await entries(2)).length <= 1)
    // The next chapter in line gets started, and carries on the day after.
    assert.deepEqual([await entries(2), (await entries(3))[0].startsWith('Ch 4: read')], [['Ch 4: start reading'], true])
    await press('Workouts')
    // The timer runs the workout step by step.
    await cell(1).locator('.af-entry').click()
    await press('Start timer')
    const timer = p.getByTestId('af-timer')
    await timer.getByRole('button', { name: 'Start', exact: true }).click()
    await p.clock.runFor(100_000)
    await timer.getByRole('button', { name: 'Pause' }).click()
    const left = await timer.getByRole('timer').textContent()
    assert.match(left, /^3:[12]\d$/)
    await p.clock.runFor(60_000)
    assert.equal(await timer.getByRole('timer').textContent(), left, 'paused')
    await timer.getByRole('button', { name: 'Resume' }).click()
    await p.clock.runFor(205_000)
    assert.match(await timer.textContent(), /^Sit-ups0:\d\dSet 1 of 2 · Aim for 5Next: Push-ups, 0:30/)
    await timer.getByRole('button', { name: 'Reset' }).click()
    assert.match(await timer.textContent(), /^Warm-up5:00/)
    await timer.getByRole('button', { name: 'Start', exact: true }).click()
    await p.clock.fastForward('27:00')
    await p.clock.runFor(1000)
    await timer.getByText('All done').waitFor()
    await timer.getByRole('button', { name: 'Mark done' }).click()
    await dialog().getByLabel('Easy').check()
    await dialog().getByLabel('Miles covered (optional)').fill('1.2')
    await press('Save')
    await toast(/^Done: Week 1/)
    assert.match((await entries(1))[0], /^✓ Wk 1/)
    assert.deepEqual((await saved()).workouts, { '2027-02-01': { kind: 'main', week: 1, felt: 'easy', miles: 1.2 } })
    // Move Thursday's to Wednesday. Missed or moved, they never pile up.
    const month = await p.locator('.af-entry').count()
    await cell(4).locator('.af-entry').click()
    await dialog().getByLabel('Or move it to').fill('2027-02-03')
    await dialog().getByRole('button', { name: 'Move', exact: true }).click()
    await toast(/Workout moved to Wed, Feb 3/)
    assert.deepEqual([(await entries(3)).length, await entries(4)], [1, []])
    assert.equal(await p.locator('.af-entry').count(), month)
    // Results: the standards, points and records follow.
    await tab('Fitness')
    await press('Add results')
    await dialog().getByLabel('Push-ups in 1 minute').fill('34')
    await dialog().getByLabel('Sit-ups in 1 minute').fill('20')
    await dialog().getByLabel('2-mile time (minutes:seconds)').fill('19:30')
    await press('Save')
    await toast('Results saved.')
    assert.match(await p.getByTestId('af-event-pushups').textContent(), /34 ✓ minimum met.*Minimum 30/)
    assert.doesNotMatch(await p.getByTestId('af-event-situps').textContent(), /minimum met/)
    assert.match(await p.getByTestId('af-event-run').textContent(), /19:30 ✓ minimum met.*Minimum 19:45.*9:45 a mile/)
    assert.match(await p.getByTestId('af-records').textContent(), /Longest distance1.2 miles/)
    await p.screenshot({ path: `${OUT}/225-airforce-fitness.png`, fullPage: true })
    // A vacation: nothing planned on it, nothing lost, and no cramming after it.
    await tab('Calendar')
    await press('Combined')
    const heaviest = () => p.locator('.af-cell').evaluateAll((l) => Math.max(...l.map((c) => c.querySelectorAll('.af-entry.is-study').length)))
    const load = await heaviest()
    await press('Vacations')
    await dialog().getByLabel('Name').fill('Cruise')
    await dialog().getByLabel('First day').fill('2027-02-11')
    await dialog().getByLabel('Last day').fill('2027-02-16')
    await press('Add vacation')
    await p.getByTestId('af-break').getByText('Cruise').waitFor()
    await dialog().getByRole('button', { name: 'Close', exact: true }).last().click()
    for (const d of [11, 12, 13, 14, 15, 16]) assert.deepEqual(await entries(d), [], `February ${d}`)
    assert.ok((await entries(17)).length > 0, 'back to it the day after')
    assert.ok((await heaviest()) <= load + 1, 'nothing crammed in')
    // Too late for a date: it says so and offers ways out, and changes nothing by itself.
    await p.locator('.af-head').getByRole('button', { name: 'Settings' }).click()
    await dialog().getByLabel('I want to be ready by').fill('2027-02-26')
    await press('Save')
    const late = p.getByTestId('af-late')
    await late.getByText(/It ends .* and you want to be ready by Fri, Feb 26/).waitFor()
    await late.locator('li', { hasText: 'Move your ready-by date' }).getByRole('button').click()
    await late.waitFor({ state: 'detached' })
  } finally {
    await own.close()
  }
})

await step('Air Force chapters (Steps 226 and 227): four steps a chapter, in order; stop partway, notes and Grammar Hero from their step; older work comes along', async () => {
  const pace = { 0: 90, 1: 90, 2: 90, 3: 90, 4: 150, 5: 150, 6: 150 }
  const files = [{ id: 'f1', fileId: 'pdf-1', name: 'Ch 04 - Word Knowledge.pdf', size: 9, subject: 'wk' }, { id: 'f2', fileId: 'pdf-2', name: 'Ch 14 - Shop.pdf', size: 9, subject: 'as' }]
  const old = { ...ready, files, minutes: pace, items: { ...begun.items, 'c17-01': { done: '2027-01-30' }, 'c17-02': { done: '2027-01-30' }, 'c17-03': { done: '2027-01-31' }, 'c06-13_14_15': { done: '2027-01-31', right: 30, total: 40 }, 'r17-1': { done: '2027-01-31' } } }
  const { own, p, cell, entries, dialog, press, tab, saved, toast, whole, fits } = await airforce(old, { data: { version: 46 } })
  try {
    assert.deepEqual(await entries(1), ['Ch 4: read'])
    // An overtime day has room for the start of the reading.
    await press('Change today')
    await dialog().getByRole('button', { name: 'Overtime' }).click()
    await p.keyboard.press('Escape')
    assert.deepEqual(await entries(1), ['Ch 4: start reading'])
    assert.match((await entries(2))[0], /^Ch 4: read, notes/)
    await whole()
    await press('Change today')
    await dialog().getByRole('button', { name: 'Normal' }).click()
    await p.keyboard.press('Escape')
    await cell(1).locator('.af-entry').first().click()
    const list = p.getByTestId('af-checklist')
    const steps = list.getByRole('checkbox')
    assert.match(await list.textContent(), /0 of 5 done.*Read the chapterThis dayPages 41–49.*Read your study notesYour notes.*Do the practice problemsQuestions 1–40, starting on page 58.*Watch Grammar HeroAbout 30 minutes/)
    // Your own notes for this chapter, and no other's, open from their step.
    assert.deepEqual(await list.getByTestId('study-file').getByRole('link').evaluateAll((l) => l.map((a) => a.href)), ['https://drive.google.com/file/d/pdf-1/view'])
    assert.equal(await list.getByRole('link', { name: 'Context clues' }).getAttribute('href'), 'https://www.youtube.com/@GrammarHero/search?query=Context%20clues')
    await press('Save a video you like')
    await list.getByLabel('Video address').fill('a video')
    await press('Save video')
    await list.getByRole('alert').getByText(/starting with https/).waitFor()
    await list.getByLabel('Video address').fill('https://youtu.be/test')
    await press('Save video')
    assert.equal(await list.getByRole('link', { name: 'Your saved video' }).getAttribute('href'), 'https://youtu.be/test')
    await steps.nth(0).click()
    await list.getByText('1 of 5 done').waitFor()
    await p.screenshot({ path: `${OUT}/227-airforce-chapter.png` })
    // What the older plans had done counts: questions as a step, and the time and score are kept.
    const af = await saved()
    assert.deepEqual(af.items, { ...begun.items, ch04: { steps: { read1: '2027-02-01' }, video: 'https://youtu.be/test' }, ch06: { steps: { do1: '2027-01-31', do2: '2027-01-31' } }, ch17: { steps: { read1: '2027-01-31' } } })
    assert.deepEqual([af.scores.map((s) => s.value), af.log.map((l) => l.minutes), af.minutes[0], af.minutes[4]], [[75], [25], 120, 240])
    // Move the rest to tomorrow: today keeps what was done.
    await dialog().getByRole('button', { name: '1 day later' }).click()
    await toast(/Moved to Tue, Feb 2/)
    assert.deepEqual(await entries(1), ['✓ Ch 4: read'])
    assert.match((await entries(2))[0], /^↷ Ch 4: read, notes/)
    await whole()
    // Still ticked when it's opened again; the last tick asks for the score and finishes it.
    await cell(2).locator('.af-entry').first().click()
    for (const n of [1, 2, 3, 4]) await steps.nth(n).click()
    await dialog().getByLabel('Right answers, out of 40').fill('36')
    await press('Save and finish')
    await toast(/^Done: Chapter 4/)
    await list.waitFor({ state: 'detached' })
    assert.equal((await saved()).items.ch04.done, '2027-02-01')
    // Closing the score box leaves the chapter open.
    await tab('Study')
    await p.getByTestId('af-chapters').getByRole('button', { name: /^Chapter 5/ }).click()
    const count = await steps.count()
    for (let n = 0; n < count; n += 1) await steps.nth(n).click()
    await dialog().getByLabel('Right answers, out of 45').waitFor()
    await press('Cancel')
    assert.equal((await saved()).items.ch05.done, undefined)
    await fits()
  } finally {
    await own.close()
  }
})

await step('Air Force copy (Step 225): both plans go to one Google Sheet, made once and then updated; notes, study time and flashcards', async () => {
  const { own, p, press, tab, dialog, saved } = await airforce({ ...ready, items: { ch01: { done: '2027-02-01' } } }, { drive: true })
  try {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const reply = (route, body) => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const drive = { made: [], batches: [], tabs: [{ sheetId: 0, title: 'Sheet1' }], sent: 0 }
    await own.route('https://www.googleapis.com/drive/v3/files**', (route) => {
      const r = route.request()
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      if (r.method() === 'POST') return drive.made.push(r.postDataJSON()), reply(route, { id: /spreadsheet/.test(r.postData()) ? 'sheet-1' : 'folder-1' })
      return reply(route, /files\/[\w-]+/.test(r.url()) ? { id: r.url().match(/files\/([\w-]+)/)[1], trashed: false } : { files: [] })
    })
    await own.route('https://www.googleapis.com/upload/drive/v3/files**', (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      drive.sent += 1
      return drive.sent === 2 ? route.abort() : reply(route, { id: `pdf-${drive.sent}` })
    })
    await own.route('https://sheets.googleapis.com/v4/spreadsheets/sheet-1**', (route) => {
      const r = route.request()
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      if (r.method() === 'GET') return reply(route, { sheets: drive.tabs.map((properties) => ({ properties })) })
      const { requests } = r.postDataJSON()
      drive.batches.push(requests)
      drive.tabs = requests.flatMap((q) => (q.updateSheetProperties ? [q.updateSheetProperties.properties] : []))
      return reply(route, {})
    })
    const card = p.getByTestId('af-sheet')
    await card.getByRole('button', { name: 'Save to Google Sheets' }).click()
    assert.equal(await card.getByRole('link', { name: 'Open the Sheet' }).getAttribute('href'), 'https://docs.google.com/spreadsheets/d/sheet-1/edit')
    assert.deepEqual(drive.tabs.map((t) => t.title), ['Overview', 'Combined calendar', 'Weekly schedule', 'Study plan', 'Study calendar', 'Tests and scores', 'Workout program', 'Workout calendar', 'Fitness records'])
    await card.getByRole('button', { name: 'Update the Sheet' }).click()
    await p.waitForFunction(() => /Update the Sheet/.test(document.querySelector('[data-testid=af-sheet]').textContent))
    for (let i = 0; i < 40 && drive.batches.length < 2; i += 1) await p.waitForTimeout(100)
    assert.deepEqual([drive.made.length, drive.batches.length, drive.batches[1].filter((q) => q.deleteSheet).length], [2, 2, 9], 'the same file, its tabs replaced')
    // Notes: a lost connection keeps what got through, and picking again carries on.
    await tab('Study')
    const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4 ${name}`) })
    const all = ['Chapter 4 Word Knowledge.pdf', 'Chapter 5 Paragraph Comprehension.pdf', 'Chapter 6 Math.pdf'].map(pdf)
    await p.getByTestId('study-pick').setInputFiles(all)
    await p.getByTestId('study-notes').getByRole('alert').getByText(/1 of 3 were added/).waitFor()
    await p.getByTestId('study-pick').setInputFiles([...all, { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') }])
    await p.getByTestId('study-notes').getByText('2 added. 1 skipped: only PDFs can be added. 1 already on the list.').waitFor()
    // Study time and a practice AFQT added by hand.
    await press('Log study time')
    await dialog().getByLabel('Minutes').fill('75')
    await dialog().getByRole('button', { name: 'Save' }).click()
    await p.getByTestId('study-afqt').getByRole('button', { name: 'Add a score' }).click()
    await dialog().getByLabel('Score (1 to 99)').fill('120')
    await dialog().getByRole('button', { name: 'Save' }).click()
    await p.getByRole('alert').getByText('Enter a whole number from 1 to 99.').waitFor()
    await dialog().getByLabel('Score (1 to 99)').fill('57')
    await dialog().getByRole('button', { name: 'Save' }).click()
    assert.match(await p.getByTestId('study-afqt').textContent(), /57Today/)
    // The chapter's own notes open from its step.
    await p.getByTestId('af-chapters').getByRole('button', { name: /^Chapter 4/ }).click()
    await dialog().getByTestId('study-file').getByText('Chapter 4 Word Knowledge').waitFor()
    await p.keyboard.press('Escape')
    // Flashcards: one known, one missed, one of your own.
    await tab('Flashcards')
    await p.getByTestId('af-due').getByRole('button', { name: 'Start' }).click()
    await press('Show answer')
    await press('Knew it')
    await press('Show answer')
    await press('Missed it')
    await p.getByText('Card 3 of 10').waitFor()
    await press('Stop')
    await p.getByLabel('Front').fill('Ohm’s law')
    await p.getByLabel('Back').fill('V = I × R')
    await press('Add card')
    const af = await saved()
    assert.deepEqual([Object.values(af.cards).map((c) => c.box).sort(), af.myCards[0].front, af.log[0].minutes, af.files.length], [[0, 1], 'Ohm’s law', 75, 3])
  } finally {
    await own.close()
  }
})

await step('Air Force on a phone (Step 225): the month, a day, the week, finishing and moving, and nothing too wide', async () => {
  const { own, p, dialog, press, tab, saved, toast, fits } = await airforce({ ...begun, breaks: [{ id: 'b', name: 'Cruise', start: '2027-02-18', end: '2027-02-21', minutes: 0, workout: false }] }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  try {
    const day = (n) => p.locator(`.af-cell button[data-date="2027-02-${String(n).padStart(2, '0')}"]`)
    await day(4).click()
    const list = p.getByTestId('af-day')
    assert.match(await list.textContent(), /Chapter \d+.*run and strength/)
    await fits()
    await p.screenshot({ path: `${OUT}/225-airforce-phone.png`, fullPage: true })
    await list.locator('.af-row.is-workout .af-row-main').click()
    await dialog().getByText('about 5 reps each').first().waitFor()
    await dialog().getByRole('button', { name: '2 days' }).click()
    await toast(/Workout moved to Sat, Feb 6/)
    await day(19).click()
    assert.match(await list.textContent(), /Cruise/)
    await press('Week')
    assert.equal(await list.count(), 7)
    await fits()
    await p.getByTestId('af-today').locator('.af-row-main').first().click()
    await p.getByTestId('af-checklist').getByRole('checkbox').first().click()
    await press('Save a video you like')
    await fits()
    await p.screenshot({ path: `${OUT}/227-airforce-chapter-phone.png` })
    await dialog().getByRole('button', { name: 'Close', exact: true }).first().click()
    await p.getByTestId('af-today').getByRole('button', { name: /^Mark done: Chapter 4/ }).click()
    await toast(/^Done/)
    assert.equal(Object.keys((await saved()).items).length, 4)
    for (const t of ['Overview', 'Study', 'Fitness', 'Flashcards']) {
      await p.locator('.af-tabs button', { hasText: t }).click()
      await fits()
    }
    await press('Timer')
    await dialog().getByLabel('Work (seconds)').fill('40')
    await dialog().getByLabel('Rest (seconds)').fill('20')
    await dialog().getByLabel('Rounds').fill('2')
    await press('Set timer')
    assert.match(await p.getByTestId('af-timer').textContent(), /Get ready0:10.*Next: Work, 0:40/)
    await fits()
  } finally {
    await own.close()
  }
})

await step('Air Force on Home (Step 230): today’s study and workout with the tasks, on a computer and a phone; tick, open, undo, a break, and nothing before it’s set up', async () => {
  const tasks = [{ id: 't1', title: 'Water the plants', status: 'todo', dueDate: '2027-02-01', priority: 'medium' }]
  const cruise = { id: 'b', name: 'Cruise', start: '2027-01-30', end: '2027-02-05', minutes: 0, workout: false }
  for (const phone of [false, true]) {
    const options = { data: { tasks }, ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { deviceScaleFactor: 2 }) }
    const home = async (p) => {
      await (phone ? p.locator('.tab-bar').getByText('Home', { exact: true }) : p.locator('.sidenav .nav-item', { hasText: 'Home' }).first()).click()
      await p.getByTestId(phone ? 'phone-home-today' : 'home-room-planner').waitFor()
    }
    const { own, p, dialog, press, saved, toast, fits } = await airforce({ ...begun, workoutDays: '1' }, options)
    try {
      await home(p)
      const part = p.getByTestId('home-airforce')
      const rows = part.getByTestId('home-airforce-row')
      const names = () => rows.locator(phone ? '.phone-row-title' : '.hr-row-label').allTextContents()
      const heading = p.getByTestId('phone-home-today').locator('h2')
      await rows.first().waitFor()
      assert.deepEqual(await names(), ['Ch 4: read', 'Workout: run + strength'])
      if (phone) assert.equal(await heading.textContent(), 'Today · 3 left')
      await fits()
      await p.screenshot({ path: `${OUT}/230-home-airforce-${phone ? 'phone' : 'desk'}.png` })
      // Ticked off, taken back, and ticked off again.
      await rows.first().locator('.af-tick').click()
      await toast(/^Done for now\. Next: Chapter 4/)
      assert.deepEqual(await names(), ['Workout: run + strength'])
      await p.getByTestId('app-toast').getByRole('button', { name: 'Undo' }).click()
      assert.deepEqual(await names(), ['Ch 4: read', 'Workout: run + strength'])
      // The name opens the assignment, with its checklist.
      await rows.first().getByRole('button', { name: /Ch 4: read/ }).click()
      await p.getByTestId('af-checklist').getByRole('checkbox').first().click()
      await fits()
      await p.screenshot({ path: `${OUT}/230-home-airforce-open-${phone ? 'phone' : 'desk'}.png` })
      await press('Done for today')
      await toast(/^Done for now/)
      assert.deepEqual((await saved()).items.ch04.steps, { read1: '2027-02-01', read2: '2027-02-01' })
      // A workout asks how it went.
      await rows.first().locator('.af-tick').click()
      await dialog().getByText('How did it feel?').waitFor()
      await press('Save')
      await part.getByText(/Done for today\. Next: Ch 4: notes.*, tomorrow/).waitFor()
      if (phone) await heading.filter({ hasText: /^Today · 1 left$/ }).waitFor() // the count follows the row a moment later
      if (phone) assert.ok(await part.locator('.phone-row-sub').evaluate((el) => el.scrollWidth <= el.clientWidth), 'the whole line shows')
      assert.equal((await saved()).workouts['2027-02-01'].felt, 'good')
      await part.getByRole('button', { name: /^Air Force/ }).click()
      await p.getByTestId('af-calendar').waitFor()
    } finally {
      await own.close()
    }
    const away = await airforce({ ...begun, breaks: [cruise] }, options)
    try {
      await home(away.p)
      await away.p.getByTestId('home-airforce').getByText(/^Cruise: enjoy the break\. Study starts again Sat, Feb 6/).waitFor()
      await away.fits()
      await away.p.screenshot({ path: `${OUT}/230-home-airforce-break-${phone ? 'phone' : 'desk'}.png` })
    } finally {
      await away.own.close()
    }
    const none = await airforce(null, options)
    try {
      await home(none.p)
      await none.p.waitForTimeout(300)
      assert.equal(await none.p.getByTestId('home-airforce').count(), 0)
    } finally {
      await none.own.close()
    }
  }
})

await step('Closing right after a change (Step 219): the last thing you added is there at the next start, every time', async () => {
  const own = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`closing: ${e.message}`))
  const ready = () => p.getByRole('heading', { name: /Good (morning|afternoon|evening)/ }).waitFor()
  const titles = () => p.evaluate(() => (JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data') ?? '{}').tasks ?? []).map((t) => t.title))
  try {
    await p.goto(URL)
    await ready()
    const added = []
    for (let i = 1; i <= 12; i++) {
      added.push(`Task ${i}`)
      // Saved and restarted in the same instant, before the save can finish.
      await Promise.all([
        p.waitForEvent('load'),
        p.evaluate((title) => {
          const store = window.premiumPlannerStore
          const d = JSON.parse(store.getItem('premium-planner:data') ?? '{"version":43,"projects":[],"tasks":[]}')
          d.tasks.push({ id: title, title, status: 'todo' })
          store.setItem('premium-planner:data', JSON.stringify(d))
          // The guarantee: by the time the app has heard it is closing, the change is already stored. A write
          // that only gets in line (IndexedDB) can be dropped with the page.
          window.dispatchEvent(new Event('pagehide'))
          const aside = Object.keys(localStorage).filter((k) => k.startsWith('premium-planner:left:')).map((k) => localStorage.getItem(k))
          window.sessionStorage.setItem('aside', String(aside.some((t) => t.includes(title))))
          window.location.reload()
        }, `Task ${i}`),
      ])
      await ready()
      assert.equal(await p.evaluate(() => window.sessionStorage.getItem('aside')), 'true', 'stored before the page goes')
      assert.deepEqual((await titles()).sort(), [...added].sort(), `after restart ${i}`)
    }
    assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('premium-planner:left:')).length), 0, 'nothing stays put aside once it is saved')
  } finally {
    await own.close()
  }
})

await step('Only known sites (Step 220): the app can’t send anything to, or load code from, a site that isn’t on its list', async () => {
  const own = await browser.newContext({ serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const reached = []
  await own.route(/elsewhere\.test/, (route) => (reached.push(route.request().url()), route.fulfill({ body: 'window.bad = 1', headers: { 'access-control-allow-origin': '*' } })))
  await own.route(/www\.googleapis\.com/, (route) => route.fulfill({ body: '{}', headers: { 'access-control-allow-origin': '*' } }))
  await p.goto(URL)
  await p.locator('.sidenav').waitFor()
  const got = await p.evaluate(async () => {
    const tryIt = (url) => fetch(url).then(() => 'reached', () => 'blocked')
    const load = (make) => new Promise((done) => {
      const el = make()
      el.onload = () => done('loaded')
      el.onerror = () => done('blocked')
      document.head.append(el)
    })
    const script = await load(() => Object.assign(document.createElement('script'), { src: 'https://elsewhere.test/a.js' }))
    const picture = await load(() => Object.assign(new Image(), { src: 'https://elsewhere.test/a.png?data=secret' }))
    document.head.append(Object.assign(document.createElement('script'), { textContent: 'window.bad = 2' }))
    return { other: await tryIt('https://elsewhere.test/'), google: await tryIt('https://www.googleapis.com/drive/v3/files'), script, picture, bad: window.bad ?? null }
  })
  assert.deepEqual(got, { other: 'blocked', google: 'reached', script: 'blocked', picture: 'blocked', bad: null })
  assert.deepEqual(reached, [])
  await own.close()
})

await step('The Heirloom on an 11-inch iPad (Step 247): the arrow keys go from cover to cover, nothing scrolls on the way, and its settings, endpaper, month and closing work', async () => {
  const own = await browser.newContext({ viewport: { width: 1210, height: 834 }, reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: true })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const wrong = []
  p.on('pageerror', (e) => wrong.push(e.message))
  await own.addInitScript(() => localStorage.setItem('premium-planner:journal-look', 'on'))
  await p.goto(URL)
  const cover = p.locator('.hb-cover') // the front one or the back one
  await cover.waitFor()
  assert.equal((await cover.innerText()).replace(/\s+/g, ' ').trim(), 'Premium Planner', 'the cover says only the planner’s name')

  // From the front cover to the back one, and back again.
  const number = () => p.locator('.hb-jump input').getAttribute('placeholder')
  const walk = async (key, look) => {
    const seen = []
    await p.keyboard.press(key)
    await cover.waitFor({ state: 'detached' })
    for (let i = 0; i < 160 && !(await cover.count()); i++) {
      const n = await number()
      if (seen.at(-1) !== n) seen.push(n)
      if (look) {
        let found
        for (let t = 0; t < 20 && (found = await p.evaluate(scrolls)).length; t++) await p.waitForTimeout(80)
        assert.equal(found.length, 0, `${n}: nothing scrolls (${found.slice(0, 4)})`)
      }
      await p.keyboard.press(key)
      await p.waitForTimeout(20)
    }
    await cover.waitFor()
    return seen
  }
  const there = await walk('ArrowRight', true)
  assert.ok(there.length > 30, `every page is passed (${there})`)
  assert.deepEqual((await walk('ArrowLeft', false)).reverse(), there, 'the same pages on the way back')

  // Settings from any page, and another endpaper.
  await cover.click()
  await cover.waitFor({ state: 'detached' })
  const foot = p.locator('.hb-foot')
  await foot.getByRole('button', { name: 'Settings' }).click()
  await p.getByTestId('settings-section').first().waitFor()
  const behind = () => p.evaluate(() => getComputedStyle(document.querySelector('.settings-view')).getPropertyValue('--endpaper'))
  const cloth = await behind()
  await (await show(p.getByTestId('endpaper').getByText('Cream'))).click()
  assert.notEqual(await behind(), cloth)

  // The month starts on Sunday, and keeps its place when it shows the finances.
  await bookPage(105, p)
  await p.locator('.jb-binder .month-grid').waitFor()
  assert.match(await p.locator('.month-weekday').first().textContent(), /^Sun/)
  const place = (sel) => p.locator(sel).first().boundingBox()
  const [title, grid] = [await place('.jb-binder h1'), await place('.jb-binder .month-grid')]
  await p.locator('.jb-binder').getByRole('button', { name: 'Finances' }).click()
  await p.locator('.jb-binder .fc-grid').waitFor()
  const [title2, grid2] = [await place('.jb-binder h1'), await place('.jb-binder .fc-grid')]
  assert.ok(Math.abs(title.x - title2.x) < 2 && Math.abs(title.y - title2.y) < 2, 'the title stays where it is')
  assert.ok(Math.abs(grid.x - grid2.x) < 2 && Math.abs(grid.y - grid2.y) < 2 && Math.abs(grid.width - grid2.width) < 2, `the days stay where they are (${JSON.stringify([grid, grid2])})`)

  await foot.getByRole('button', { name: 'Close book' }).click()
  await cover.waitFor()
  assert.deepEqual(wrong, [])
  await own.close()
})

await step('The Heirloom (Step 249): all of "Next up" is on the left page of the Agenda, and Health has no empty leaf', async () => {
  const at = `${plus(0)}T08:00:00`
  const task = (id, over) => ({ id, title: `Test errand ${id}`, priority: 'medium', category: 'personal', status: 'not-started', completed: false, createdAt: at, updatedAt: at, ...over })
  const tasks = [task('first', { title: 'Test: pack the bags', priority: 'high', dueDate: plus(3) }), ...Array.from({ length: 30 }, (_, i) => task(`t${i}`, { dueDate: plus(4 + i) }))]
  const entries = Array.from({ length: 30 }, (_, n) => ({ date: plus(-n), bedtime: '22:45', wake: '06:15', energy: 4 + (n % 6), notes: '' }))
  for (const viewport of [{ width: 1440, height: 900 }, { width: 834, height: 1210 }]) {
    const own = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    await p.addInitScript((d) => {
      localStorage.setItem('premium-planner:journal-look', 'on')
      localStorage.setItem('premium-planner:data', d)
    }, JSON.stringify({ version: 48, settings: { name: 'Test', backupAuto: false }, projects: [], tasks, health: { entries } }))
    await p.goto(URL)
    await p.locator('.hb-cover').click()
    await p.locator('.hb-cover').waitFor({ state: 'detached' })
    await bookPage(107, p)
    const card = p.getByTestId('urgent-cards')
    await card.waitFor()
    const middle = await p.evaluate(() => { const r = document.querySelector('.main').getBoundingClientRect(); return r.left + r.width / 2 })
    const b = await card.boundingBox()
    assert.ok(b.x + b.width < middle, `the slip is on the left page (${b.x + b.width} of ${middle})`)
    assert.ok(await card.evaluate((el) => !el.style.clipPath), 'all of it shows')

    // The chart's table for screen readers doesn't count: the page would have a second leaf with nothing on it.
    await bookPage(701, p)
    await p.locator('.health-sleep').waitFor()
    await p.waitForTimeout(300)
    assert.equal(await p.getByTestId('overleaf-left').count(), 0, 'Health has no empty leaf')
    await own.close()
  }
})

await step('The Heirloom (Step 250): every page is one opening, and a long list opens as a sticky note that scrolls', async () => {
  const at = `${plus(0)}T08:00:00`
  const task = (id, over) => ({ id, title: `Test errand ${id}`, priority: 'medium', category: 'personal', status: 'not-started', completed: false, createdAt: at, updatedAt: at, ...over })
  const tasks = Array.from({ length: 45 }, (_, i) => task(`t${i}`, { dueDate: plus(1 + i) }))
  const books = Array.from({ length: 30 }, (_, i) => ({ id: `b${i}`, title: `Test book ${i}`, author: 'A. Writer', status: 'finished', finishedOn: plus(-i * 5), rating: 4, notes: '', isbn: '', createdAt: at }))
  const entries = Array.from({ length: 60 }, (_, n) => ({ date: plus(-n), bedtime: '22:45', wake: '06:15', energy: 4 + (n % 6), notes: 'Test note' }))
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1210, height: 834 }, { width: 834, height: 1210 }]) {
    const own = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' })
    await own.route(/openlibrary/, (route) => route.abort())
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    const wrong = []
    p.on('pageerror', (e) => wrong.push(e.message))
    await p.addInitScript((d) => {
      localStorage.setItem('premium-planner:journal-look', 'on')
      if (!localStorage.getItem('premium-planner:data')) localStorage.setItem('premium-planner:data', d)
    }, JSON.stringify({ version: 48, settings: { name: 'Test', backupAuto: false }, projects: [], tasks, books: { items: books, goals: {} }, health: { entries } }))
    await p.goto(URL)
    await p.locator('.hb-cover').click()
    await p.locator('.hb-cover').waitFor({ state: 'detached' })
    const size = `${viewport.width}x${viewport.height}`
    for (const n of [1, 101, 103, 107, 108, 201, 202, 301, 304, 305, 404, 501, 503, 701, 703, 801, 803, 807, 809, 901, 990]) {
      await bookPage(n, p)
      await p.waitForFunction(() => !document.querySelector('.main').innerText.trim().startsWith('Loading'))
      await p.waitForTimeout(60)
      assert.equal(await p.getByTestId(/^overleaf-/).count(), 0, `page ${n} is one opening at ${size}`)
      assert.deepEqual(await p.evaluate(scrolls), [], `page ${n} doesn't scroll at ${size}`)
    }

    // The Agenda: the first tasks show, the note has the rest of them (Step 251), and the page lies still under it.
    await bookPage(107, p)
    const list = p.locator('.main:not(.is-picture)').getByTestId('countdown-list')
    const last = list.getByText('Test errand t44', { exact: true })
    assert.ok(await list.getByText('Test errand t0', { exact: true }).isVisible(), 'the first task is on the page')
    assert.equal(await last.isVisible(), false, 'the last one is not')
    const note = p.locator('.hb-note').first()
    const more = async () => Number(((await note.textContent()) ?? '').match(/^(\d+) more/)?.[1])
    const rest = await more()
    assert.ok(rest > 0 && rest < 45, `the note says how many more there are (${await note.textContent()})`)
    const beside = p.locator('.main h1:not(.hb-still *)')
    const before = await beside.boundingBox()
    await note.click()
    await p.waitForFunction(() => document.querySelector('.main [data-testid="countdown-list"]').matches(':popover-open'))
    assert.ok(await list.evaluate((el) => el.scrollHeight > el.clientHeight + 100), 'the note scrolls')
    await last.scrollIntoViewIfNeeded()
    assert.ok(await last.isVisible(), 'the last task is on it')
    assert.equal(await list.getByText('Test errand t0', { exact: true }).isVisible(), false, 'what the page shows is not on it again')
    assert.ok(await p.locator('.hb-still').getByText('Test errand t0', { exact: true }).isVisible(), 'the page still shows its own')
    const [red, , blue] = (await list.evaluate((el) => getComputedStyle(el).backgroundColor)).match(/[\d.]+/g).map(Number)
    assert.ok(red - blue < 45, `notebook paper, not yellow (${red}, ${blue})`)
    const b = await list.boundingBox()
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= viewport.width && b.y + b.height <= viewport.height, `the note is on the screen (${JSON.stringify(b)})`)
    assert.deepEqual(await beside.boundingBox(), before, 'the page behind it stays where it is')

    // Ticking off on the note works, and it stays open.
    await list.getByRole('button', { name: 'Mark "Test errand t40" as done' }).click()
    await list.getByText('Test errand t40', { exact: true }).waitFor({ state: 'detached' })
    assert.ok(await list.evaluate((el) => el.matches(':popover-open')), 'the note stays open')
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => !document.querySelector('.main :popover-open'))
    await p.waitForFunction((n) => document.querySelector('.hb-note')?.textContent.startsWith(`${n} more`), rest - 1)
    assert.equal(await last.isVisible(), false, 'back to the first tasks')

    // The cross in its corner closes it too.
    await note.click()
    await p.waitForFunction(() => document.querySelector('.main :popover-open'))
    const open = await list.boundingBox()
    await p.mouse.click(open.x + open.width - 26, open.y + 26)
    await p.waitForFunction(() => !document.querySelector('.main :popover-open'))
    assert.deepEqual(wrong, [])
    await own.close()
  }
})

await step('The Heirloom (Step 251): notes with only the rest on notebook paper, five paychecks, steady Settings, and the timeline without books or a Spine', async () => {
  const at = `${plus(0)}T08:00:00`
  const [year, month] = [Number(plus(0).slice(0, 4)), plus(0).slice(0, 7)]
  const transactions = Array.from({ length: 95 }, (_, i) => ({ id: `x${i}`, date: plus(0), description: `Test shop ${i}`, amount: -5 - i, category: 'Groceries', type: 'expense', origin: 'manual' }))
  const line = (name, i) => ({ id: `l${i}`, name, amount: 100 })
  const checks = [1, 8, 15, 22, 28].map((d, i) => ({ id: `p${i}`, name: `Paycheck ${i + 1}`, projected: 900, actual: null, date: `${month}-${String(d).padStart(2, '0')}`, lines: ['Rent', 'Gas', 'Food', 'Car', 'Fun', 'Phone', 'Trip', 'Gym', 'Gifts'].map(line) }))
  const own = await browser.newContext({ viewport: { width: 1210, height: 834 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await own.route(/openlibrary/, (route) => route.abort())
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const wrong = []
  p.on('pageerror', (e) => wrong.push(e.message))
  await p.addInitScript((d) => {
    localStorage.setItem('premium-planner:journal-look', 'on')
    if (!localStorage.getItem('premium-planner:data')) localStorage.setItem('premium-planner:data', d)
  }, JSON.stringify({
    version: 48, settings: { name: 'Test', backupAuto: false }, projects: [], tasks: [],
    airforce: { start: plus(-10), test: plus(80), workoutDays: '135', items: {} },
    budget: { transactions }, paychecks: { months: { [month]: { readAt: null, edited: true, planned: true, checks } } },
    books: { items: [{ id: 'b1', title: 'Test book', author: 'A. Writer', status: 'finished', finishedOn: plus(0), rating: 4, notes: '', isbn: '', createdAt: at }], goals: {} },
    moments: [{ id: 'm1', date: plus(0), title: 'Test: a new job', kind: 'Work', note: '', createdAt: at }],
  }))
  await p.goto(URL)
  const cover = p.locator('.hb-cover')
  await cover.click()
  await cover.waitFor({ state: 'detached' })
  await p.locator('.hb-bookplate').waitFor()
  const main = p.locator('.main:not(.is-picture)')

  // Transactions: the button for more is not on the page any more; the note has every one that isn't, and loads them.
  await bookPage(303, p)
  const note = p.getByTestId('list-note').first()
  await note.waitFor()
  assert.equal(await main.getByRole('button', { name: /^Show more/ }).count(), 0, '"Show more" is a part of the note')
  await note.click()
  await p.waitForFunction(() => document.querySelector('.main:not(.is-picture) :popover-open'))
  await p.waitForFunction(() => {
    const paper = document.querySelector('.main:not(.is-picture) :popover-open')
    paper.scrollTop = paper.scrollHeight // the next ones come by themselves near the end
    return [...paper.querySelectorAll('*')].some((el) => el.childElementCount === 0 && el.textContent === 'Test shop 0')
  }, null, { polling: 100 })
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => !document.querySelector('.main :popover-open') && !document.querySelector('.hb-still'))

  // Paychecks: a month with five of them, there and back.
  await bookPage(305, p)
  await main.getByText('Rent', { exact: true }).first().waitFor()
  await p.waitForTimeout(200)
  const cards = await p.getByTestId('list-note').count()
  assert.ok(cards >= 4, `each long paycheck has its note (${cards})`)
  await main.getByRole('button', { name: /^Next month/ }).first().click()
  await p.waitForTimeout(250)
  assert.equal(await p.getByTestId('list-note').count(), 0, 'no note is left behind by the month before')
  await main.getByRole('button', { name: /^Previous month/ }).first().click()
  await p.waitForFunction((n) => document.querySelectorAll('[data-testid="list-note"]').length === n, cards)

  // Settings: the pages keep their size whatever is picked.
  await bookPage(990, p)
  const items = main.locator('.sc-nav-item')
  const sizes = new Set()
  for (let i = 0; i < (await items.count()); i++) {
    await items.nth(i).click()
    await p.waitForTimeout(120)
    sizes.add(await main.locator('.view').first().evaluate((v) => v.style.zoom || '1'))
  }
  assert.equal(sizes.size, 1, `one size for every card (${[...sizes]})`)

  // The Air Force calendar: the copy for Google Sheets stays where it is from month to month.
  await bookPage(801, p)
  const copy = p.locator('.hb-note', { hasText: 'Copy in Google Sheets' })
  const place = await copy.boundingBox()
  for (let i = 0; i < 3; i++) {
    await main.getByRole('button', { name: /^Next month/ }).first().click()
    await p.waitForTimeout(150)
    const now = await copy.boundingBox()
    assert.ok(Math.abs(now.x - place.x) < 2 && Math.abs(now.y - place.y) < 2, `it stays there (${JSON.stringify([place, now])})`)
  }

  // The timeline has your moments and no books, on a string or as a list. The year itself keeps its reading.
  await bookPage(903, p)
  await main.getByText('Test: a new job').first().waitFor()
  assert.deepEqual(await main.getByRole('tablist', { name: 'Look' }).getByRole('tab').allTextContents(), ['String', 'List'])
  assert.equal(await main.getByText('Finished Test book').count(), 0)
  await bookPage(901, p)
  await main.getByText(String(year)).first().waitFor()
  await main.getByText(/books? finished/).first().waitFor({ state: 'attached' })

  // Closed and opened again, it is at its beginning.
  await p.locator('.hb-foot').getByRole('button', { name: 'Close book' }).click()
  await cover.click()
  await cover.waitFor({ state: 'detached' })
  await p.locator('.hb-bookplate').waitFor()
  assert.deepEqual(wrong, [])
  await own.close()
})

await step('The Heirloom (Step 252): every note stays in the window, has a cross, and has the whole list on it', async () => {
  const files = Array.from({ length: 17 }, (_, i) => ({ id: `f${i}`, fileId: `test-file-${i}`, name: `Ch ${String(i + 1).padStart(2, '0')} - Test chapter`, size: 100, subject: null, addedAt: `${plus(0)}T08:00:00` }))
  const own = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const wrong = []
  p.on('pageerror', (e) => wrong.push(e.message))
  await p.addInitScript((d) => {
    localStorage.setItem('premium-planner:journal-look', 'on')
    if (!localStorage.getItem('premium-planner:data')) localStorage.setItem('premium-planner:data', d)
  }, JSON.stringify({
    version: 48, settings: { name: 'Test', backupAuto: false }, projects: [], tasks: [],
    airforce: { start: plus(-10), test: plus(80), workoutDays: '135', items: {}, files, scores: [48, 55, 61].map((value, i) => ({ id: `s${i}`, what: 'afqt', date: plus(i * 3 - 9), value })) },
  }))
  await p.goto(URL)
  await p.locator('.hb-cover').click()
  await p.locator('.hb-cover').waitFor({ state: 'detached' })
  const main = p.locator('.main:not(.is-picture)')
  const open = main.locator(':popover-open')
  const shut = () => p.waitForFunction(() => !document.querySelector('.main :popover-open') && !document.querySelector('.hb-still'))

  // The chapter notes: 8 at first, all 17 between the page and its note, whether the whole paper is on the note (a
  // small window) or only the rest of the list (a big one).
  for (const [width, height] of [[1366, 768], [1920, 1080]]) {
    await p.setViewportSize({ width, height })
    await bookPage(803, p)
    await p.waitForTimeout(400)
    const names = () => main.locator('.st-files li:visible').evaluateAll((rows) => rows.map((r) => r.textContent.slice(0, 5)))
    const onPage = await names()
    const note = p.locator('.hb-note').and(p.locator('[title*="Chapter notes"], [aria-label*="Chapter notes"]'))
    await note.click()
    await open.waitFor()
    await p.waitForFunction(() => [...document.querySelectorAll('.main:not(.is-picture) :popover-open li')].some((li) => li.checkVisibility() && li.textContent.startsWith('Ch 17')))
    const onNote = await names()
    if (width === 1920) assert.equal(onPage.length, 8, 'all that the app shows at first is on the page')
    assert.equal(new Set([...onPage, ...onNote]).size, 17, `every chapter can be reached at ${width} (${onPage.length} on the page, ${onNote.length} on the note)`)
    // The cross in its corner closes it.
    const b = await open.boundingBox()
    await p.mouse.click(b.x + b.width - 26, b.y + 26)
    await shut()
  }

  // Fitness: the lines that open keep to the width of the note, and the note to the window.
  for (const [width, height] of [[1366, 768], [1210, 834], [1920, 1080]]) {
    await p.setViewportSize({ width, height })
    await bookPage(807, p)
    await p.waitForTimeout(400)
    await p.locator('.hb-note').and(p.locator('[title*="Added to the plan"], [aria-label*="Added to the plan"]')).click()
    await open.waitFor()
    const before = await open.boundingBox()
    for (const line of await open.locator('summary:visible').all()) await line.click()
    const b = await open.boundingBox()
    assert.ok(Math.abs(b.width - before.width) < 2 && b.x >= 0 && b.x + b.width <= width, `it keeps its width at ${width} (${before.width} to ${b.width}, from ${b.x})`)
    for (const line of await open.locator('summary:visible').all()) await line.click()
    await p.keyboard.press('Escape')
    await shut()
  }
  assert.deepEqual(wrong, [])
  await own.close()
})

await step('The Heirloom (Step 253): cooking covers the whole book, a day of a trip shows its times, and the week of habits keeps to its pages', async () => {
  const own = await browser.newContext({ viewport: { width: 1210, height: 834 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const wrong = []
  p.on('pageerror', (e) => wrong.push(e.message))
  const at = `${plus(-30)}T08:00:00`
  await p.addInitScript((d) => {
    localStorage.setItem('premium-planner:journal-look', 'on')
    if (!localStorage.getItem('premium-planner:data')) localStorage.setItem('premium-planner:data', d)
  }, JSON.stringify({
    version: 48, settings: { name: 'Test', backupAuto: false }, projects: [], tasks: [],
    habits: ['Test brush', 'Test read', 'Test walk'].map((name, i) => ({ id: `h${i}`, name, target: 2, unit: 'times', period: 'day', createdAt: at, log: {} })),
    recipes: { items: [{ id: 'r1', name: 'Test pancakes', section: 'breakfast', ingredients: ['1 egg'], steps: ['Blend it.', 'Bake it.'], createdAt: at }] },
    travel: { trips: [{ id: 't1', name: 'Test cruise', destination: 'Test port', startDate: plus(10), endDate: plus(11), status: 'booked', createdAt: at,
      itinerary: { days: { [plus(10)]: [{ id: 'a', time: '11:00 AM', text: 'Test drive to the port' }, { id: 'b', time: '12:00 PM - 12:30 PM', text: 'Test arrival' }] } } }] },
  }))
  await p.goto(URL)
  await p.locator('.hb-cover').click()
  await p.locator('.hb-cover').waitFor({ state: 'detached' })
  const main = p.locator('.main:not(.is-picture)')

  // Cooking lies over the fold, the corners and the notes, and the arrows are the steps', not the book's.
  await bookPage(601, p)
  await main.getByRole('button', { name: 'Start cooking' }).first().click()
  const cook = p.getByTestId('cooking-mode')
  await cook.getByText('Blend it.').waitFor()
  assert.deepEqual(await p.evaluate(() => {
    const over = document.querySelector('.cooking-mode')
    return [['.hb-corner.is-left'], ['.hb-corner.is-right'], ['.hb-number'], ['.hb-gutter'], ['.hb-foot button']].flatMap(([s]) => {
      const b = document.querySelector(s)?.getBoundingClientRect()
      return !b || over.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) ? [] : [s]
    })
  }), [], 'nothing of the book shows through')
  assert.ok(await cook.evaluate((el) => !el.closest('.main')), 'it is on top of the book, not on its page')
  await p.keyboard.press('ArrowRight')
  await cook.getByText('Bake it.').waitFor()
  await p.keyboard.press('Escape')
  await cook.waitFor({ state: 'detached' })
  assert.equal(await p.locator('.hb-number').first().textContent(), '601')

  // A day of the trip: both things on it show, each time on one line.
  await bookPage(412, p)
  const day = main.getByTestId('trip-day').first()
  await day.getByText('Test arrival').waitFor()
  const time = day.getByText('12:00–12:30 PM')
  assert.ok((await time.boundingBox()).height < 30, 'the time is on one line')

  // The week of habits: inside its paper, on its own page, wide or narrow.
  await bookPage(202, p)
  await main.getByRole('button', { name: 'Week', exact: true }).click()
  for (const [width, height] of [[1210, 834], [1600, 900], [834, 1210]]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(400)
    const [paper, ...parts] = await main.getByTestId('habit-sheet').evaluate((el) => {
      const b = (x) => (({ left, right }) => ({ left, right }))(x.getBoundingClientRect())
      return [b(el), ...[...el.querySelectorAll('h3, .sheet-sq, .sheet-sofar')].filter((x) => x.checkVisibility()).map(b)]
    })
    assert.ok(paper.right < width / 2 - 10, `the paper ends before the fold at ${width}`)
    assert.ok(parts.length > 9 && parts.every((x) => x.left >= paper.left + 10 && x.right <= paper.right - 10), `there is a margin on both sides at ${width}`)
  }
  await p.setViewportSize({ width: 1210, height: 834 })
  await main.locator('.sheet-sq').first().click()
  const panel = await main.getByTestId('sheet-panel').boundingBox()
  assert.ok(panel.x > 605, 'a day opens on the right page')
  assert.deepEqual(wrong, [])
  await own.close()
})

await step('The Heirloom (Step 254): the timeline is one opening, in order from the left page to the right, and Settings is one sheet', async () => {
  const own = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const wrong = []
  p.on('pageerror', (e) => wrong.push(e.message))
  const moments = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, title: `Test moment ${i + 1}`, date: `${2024 - Math.floor(i / 4)}-${String(12 - (i % 4) * 2).padStart(2, '0')}-10`, kind: 'Home', note: i % 5 ? '' : 'A longer note, so that some of the cards are taller than others are.', createdAt: `${plus(-9)}T08:00:00` }))
  await p.addInitScript((d) => {
    localStorage.setItem('premium-planner:journal-look', 'on')
    if (!localStorage.getItem('premium-planner:data')) localStorage.setItem('premium-planner:data', d)
  }, JSON.stringify({ version: 48, settings: { name: 'Test', backupAuto: false }, projects: [], tasks: [], moments }))
  await p.goto(URL)
  await p.locator('.hb-cover').click()
  await p.locator('.hb-cover').waitFor({ state: 'detached' })
  const main = p.locator('.main:not(.is-picture)')
  await bookPage(903, p)
  for (const [width, height] of [[1440, 900], [1210, 834], [834, 1210], [1000, 700], [1900, 1050]]) {
    await p.setViewportSize({ width, height })
    for (const look of ['String', 'List']) {
      await main.getByRole('tab', { name: look }).click()
      await p.waitForTimeout(300)
      const at = `${look} at ${width}`
      assert.equal(await p.getByTestId(/^overleaf-/).count(), 0, `there is nothing overleaf: ${at}`)
      const rows = await main.getByTestId('lt-row').evaluateAll((all) => all.map((el) => ({ n: Number(el.textContent.match(/Test moment (\d+)/)[1]), on: el.checkVisibility(), left: el.getBoundingClientRect().left < innerWidth / 2 - 20, bottom: el.getBoundingClientRect().bottom })))
      assert.deepEqual(rows.map((r) => r.n), moments.map((_, i) => i + 1), `newest first: ${at}`)
      const seen = rows.filter((r) => r.on)
      assert.ok(rows.slice(0, seen.length).every((r) => r.on), `only the oldest are on the note: ${at}`)
      assert.ok(seen.some((r) => r.left) && seen.some((r) => !r.left), `both pages are used: ${at}`)
      assert.ok(seen.every((r) => r.bottom < height - 60), `they are on the page: ${at}`)
      const notes = await p.locator('.app > .hb-note').allTextContents()
      assert.deepEqual(notes, seen.length === 30 ? [] : [`${30 - seen.length} more moments`], at)
    }
  }

  // The settings are written on the left page, with no box of their own on it.
  await p.setViewportSize({ width: 1440, height: 900 })
  await bookPage(990, p)
  await main.locator('.settings-group-card').first().waitFor()
  assert.equal(await main.locator('.settings-group-card').first().evaluate((el) => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)')
  const page990 = await main.locator('.settings-view').evaluate((el) => Number.parseFloat(getComputedStyle(el, '::before').height))
  assert.ok(page990 > 700, `the paper is the whole page (${page990})`)
  assert.deepEqual(wrong, [])
  await own.close()
})

await step('The Heirloom (Step 255): pages are written on the page itself, and the trip plan keeps its tabs, its form and its itinerary', async () => {
  const own = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const wrong = []
  p.on('pageerror', (e) => wrong.push(e.message))
  const day = (n) => plus(n)
  const row = { note: '', amount: null, createdAt: `${plus(-9)}T08:00:00` }
  const trip = {
    id: 'tp1', name: 'Test Canyon', destination: 'Test City', startDate: day(20), endDate: day(25), status: 'booked', budget: 900, stay: 'Test Inn',
    costs: Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, category: `Test cost ${i + 1}`, amount: 40 + i })),
    excursions: Array.from({ length: 4 }, (_, i) => ({ id: `x${i}`, name: `Test walk ${i + 1}`, listPrice: 10 })),
    itinerary: {
      flights: [{ id: 'f1', route: 'AAA to BBB', date: day(20), depart: '9:00' }, { id: 'f2', route: 'BBB to AAA', date: day(25), depart: '15:00' }],
      days: Object.fromEntries([20, 21, 22, 23, 24, 25].map((n) => [day(n), Array.from({ length: 7 }, (_, i) => ({ id: `i${n}${i}`, time: `${8 + i}:00`, text: `Test thing ${i + 1}` }))])),
    },
  }
  await p.addInitScript((d) => {
    localStorage.setItem('premium-planner:journal-look', 'on')
    if (!localStorage.getItem('premium-planner:data')) localStorage.setItem('premium-planner:data', d)
  }, JSON.stringify({
    version: 48, settings: { name: 'Test', backupAuto: false }, projects: [],
    tasks: Array.from({ length: 24 }, (_, i) => ({ ...row, id: `t${i}`, title: `Test task ${i + 1}`, category: 'personal', priority: i ? 'medium' : 'high', status: 'not-started', completed: false, dueDate: i < 20 ? plus(1 + i) : null })),
    dates: Array.from({ length: 14 }, (_, i) => ({ id: `d${i}`, title: `Test date ${i + 1}`, category: 'Personal', date: plus(3 + i * 20), remindDays: 7, notes: '', done: false, createdAt: `${plus(-9)}T08:00:00` })),
    travel: { trips: [trip], wishlist: [], bucket: Array.from({ length: 24 }, (_, i) => ({ id: `b${i}`, title: `Test goal ${i + 1}`, category: i % 2 ? 'Places' : 'Milestones', status: 'not-started', priority: 'medium' })) },
  }))
  await p.goto(URL)
  await p.locator('.hb-cover').click()
  await p.locator('.hb-cover').waitFor({ state: 'detached' })
  const main = p.locator('.main:not(.is-picture)')
  const notes = () => p.locator('.app > .hb-note').allTextContents()
  const bare = (sel) => main.locator(sel).evaluateAll((all) => all.filter((el) => getComputedStyle(el).boxShadow !== 'none' || !/, 0\)$/.test(getComputedStyle(el).backgroundColor)).length)

  for (const [width, height] of [[1440, 900], [1210, 834], [834, 1210]]) {
    await p.setViewportSize({ width, height })
    // The Agenda: what's next, the days, and the filters as words.
    await bookPage(107, p)
    await main.getByTestId('urgent-card').getByText('Test task 1', { exact: true }).waitFor()
    assert.equal(await bare('.task, .nodate-card, .waiting-card, .plx-key'), 0, `no boxes on the Agenda at ${width}`)
    const show = main.getByTestId('plan-show')
    assert.equal(await show.getByRole('button', { name: 'Everything' }).getAttribute('aria-pressed'), 'true')
    await show.getByRole('button', { name: 'Tasks' }).click()
    assert.equal(await main.getByTestId('countdown-list').getByTestId('task').count(), 0)
    await show.getByRole('button', { name: 'Everything' }).click()
    assert.equal(await main.getByTestId('countdown-list').getByTestId('task').count(), 20)
    // Dates: a year of days, the ones with a date on them ringed.
    await bookPage(108, p)
    const year = main.getByTestId('dates-year')
    await year.getByRole('group').first().waitFor()
    assert.equal(await year.getByRole('group').count(), 12)
    assert.ok(await year.getByRole('button', { name: /Test date 1$/ }).isVisible(), `the year is on the page at ${width}`)
    assert.ok((await main.getByTestId('date-row').count()) === 14)
    // Goals: over both pages, all of them on the page or on the note.
    await bookPage(406, p)
    await p.waitForTimeout(300)
    const goals = await main.getByTestId('bucket-row').evaluateAll((all) => all.map((el) => ({ on: el.checkVisibility(), left: el.getBoundingClientRect().left < innerWidth / 2 - 20 })))
    assert.equal(goals.length, 24)
    assert.ok(goals.some((g) => g.on && g.left) && goals.some((g) => g.on && !g.left), `goals on both pages at ${width}`)

    // The trip plan: the tabs, the form and the itinerary are always there, whichever part is open.
    await bookPage(410, p)
    await main.locator('.trip-plan-button').first().evaluate((el) => el.click())
    for (const [tab, field] of [['Trip', 'Destination'], ['Getting there', 'Mode of transportation'], ['Hotel', 'Hotel name'], ['Costs', 'Trip budget'], ['Activities', 'Activity'], ['Schedule', 'Time']]) {
      await main.getByRole('tab', { name: tab }).click()
      await p.waitForTimeout(250)
      const at = `${tab} at ${width}`
      assert.equal(await main.getByRole('tab').evaluateAll((all) => all.filter((el) => el.checkVisibility()).length), 6, `all the tabs: ${at}`)
      const form = await main.getByLabel(field, { exact: true }).first().boundingBox()
      assert.ok(form && form.x + form.width < width / 2, `the form is on the left page: ${at}`)
      const paper = await main.getByTestId('itin-page').evaluate((el) => ({ x: el.getBoundingClientRect().left, days: [...el.querySelectorAll('.itin-paper-day')].filter((d) => d.checkVisibility()).length }))
      assert.ok(paper.x > width / 2 && paper.days > 0, `the itinerary is on the right page: ${at}`)
      assert.ok(await main.getByRole('button', { name: /^(Add (a group|a cost|an activity|a time)|Edit trip)$/ }).last().isVisible(), `what adds one is on the page: ${at}`)
    }
    // A time you add opens where it landed.
    await main.getByRole('button', { name: 'Add a time' }).click()
    await p.waitForTimeout(500)
    const last = main.getByTestId('itin-item').last()
    await last.getByLabel('What').fill('Test stars')
    assert.ok(await last.isVisible(), 'the new time can be seen and written on')
    await last.getByRole('button', { name: /^Remove/ }).click()
    await p.keyboard.press('Escape')
    assert.ok((await notes()).some((n) => /more days?$/.test(n)), 'the later days are on a note')
    await main.getByRole('button', { name: /Back to Travel/ }).click()
  }
  assert.deepEqual(wrong, [])
  await own.close()
})

await step('The Heirloom (Step 256): what is done, the net worth and the recipes are written on the page', async () => {
  const own = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const wrong = []
  p.on('pageerror', (e) => wrong.push(e.message))
  const account = (i, group, balance) => ({ id: `a${i}`, name: `Test account ${i}`, group, balance, updatedOn: plus(i === 2 ? -40 : 0), closed: i === 12 })
  const recipe = (i, section, more = {}) => ({ id: `r${i}`, name: `Test dish ${i}`, section, totalMin: 30, servings: 2, ingredients: ['1 test onion'], steps: ['Cook it.'], ...more })
  await p.addInitScript((d) => {
    localStorage.setItem('premium-planner:journal-look', 'on')
    if (!localStorage.getItem('premium-planner:data')) localStorage.setItem('premium-planner:data', d)
  }, JSON.stringify({
    version: 48, settings: { name: 'Test', backupAuto: false, moneySource: 'app' }, projects: [],
    tasks: Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, title: `Test task ${i + 1}`, category: 'personal', priority: 'medium', status: 'completed', completed: true, note: '', amount: null, dueDate: plus(-Math.floor(i / 5) - (i === 1 ? 2 : 0)), createdAt: `${plus(-60)}T08:00:00`, completedAt: `${plus(-Math.floor(i / 5))}T12:00:00` })),
    budget: {
      categories: [], plans: {}, transactions: [],
      accounts: { list: [...[1, 2, 3, 4, 5, 6].map((i) => account(i, i % 2 ? 'cash' : 'investments', 1000 * i)), account(7, 'cards', 250), account(8, 'loans', 4000), account(12, 'cash', 999)] },
      netWorth: { history: [['Oct', 14000], ['Nov', 15500], ['Dec', 16750]].map(([m, netWorth], i) => ({ month: `${m} 2025`, assets: 21000, liabilities: 21000 - netWorth, netWorth, change: i ? 1500 : null })) },
    },
    recipes: { items: [recipe(1, 'dinner', { freezerLife: '3 months' }), recipe(2, 'dinner', { protein: 40, favorite: true }), recipe(3, 'lunch'), ...Array.from({ length: 24 }, (_, i) => recipe(10 + i, 'snacks'))], grocery: [], plan: {} },
  }))
  await p.goto(URL)
  await p.locator('.hb-cover').click()
  await p.locator('.hb-cover').waitFor({ state: 'detached' })
  const main = p.locator('.main:not(.is-picture)')
  const seen = (locator) => locator.evaluateAll((all) => all.filter((el) => el.checkVisibility()).length)

  for (const [width, height] of [[1440, 900], [1210, 834], [834, 1210]]) {
    await p.setViewportSize({ width, height })
    // Done: crossed off day by day, and a stroke for each of them.
    await bookPage(109, p)
    await main.getByTestId('done-14').waitFor()
    assert.equal(await main.locator('.ji-strokes > span').count(), 14)
    assert.equal(await main.locator('.ji-strokes i').count(), 30, 'a stroke for every task')
    assert.equal(await main.getByTestId('journal-day').first().getByTestId('task').count(), 5)
    assert.ok((await main.getByTestId('finish-note').allTextContents()).includes('2 days late'))
    assert.deepEqual(await p.evaluate(faintWords), [], `faint words on Done at ${width}`)

    // Net worth: every open account is on the page, or on the note of its own list.
    await bookPage(306, p)
    await main.getByTestId('worth-line').waitFor()
    assert.equal(await main.getByTestId('assets-list').getByTestId('account-row').count(), 6)
    assert.equal(await main.getByTestId('liabilities-list').getByTestId('account-row').count(), 2)
    assert.equal(await seen(main.getByTestId('account-row')), 8, `every account is on the page at ${width}`)
    assert.equal(await main.getByTestId('register-total').textContent(), '$16,750.00')
    assert.deepEqual(await p.evaluate(acrossTheFold), [])
    assert.deepEqual(await p.evaluate(faintWords), [], `faint words on Net worth at ${width}`)

    // The recipes: a menu on the left, the one that is picked beside it.
    await bookPage(605, p)
    await main.getByRole('heading', { level: 1, name: 'Dinner' }).waitFor()
    await main.getByTestId('recipe-item').filter({ hasText: 'Test dish 2' }).click()
    await main.getByTestId('recipe-page').getByRole('heading', { name: 'Test dish 2' }).waitFor()
    assert.match(await main.getByTestId('recipe-item').filter({ hasText: 'Test dish 2' }).textContent(), /high protein/)
    assert.equal(await main.locator('.ji-menu [aria-current]').count(), 1)
    const find = main.getByLabel('Search recipes')
    await find.fill('dish 3')
    await main.getByTestId('recipe-item').filter({ hasText: 'Test dish 3' }).first().waitFor()
    assert.ok(await find.evaluate((el) => el === document.activeElement), 'you can go on typing')
    await find.fill('')
    // A long menu goes on on its note.
    await bookPage(607, p)
    await p.waitForTimeout(300)
    const rows = main.getByTestId('recipe-item')
    assert.equal(await rows.count(), 24)
    assert.ok((await seen(rows)) >= 5, `recipes on the page at ${width}`)
    if ((await seen(rows)) < 24) await p.locator('.hb-note', { hasText: /more recipes/ }).waitFor()
    assert.equal(await p.locator('[data-testid^="overleaf"]').count(), 0)
  }

  // An account opens in its form, and what you change is on the page.
  await bookPage(306, p)
  await main.getByRole('button', { name: 'Change Test account 3' }).click()
  await p.getByRole('dialog').waitFor()
  await p.keyboard.press('Escape')
  assert.deepEqual(wrong, [])
  await own.close()
})

await step('The Heirloom (Step 259): on an iPad every tab is there, names and amounts are whole, and nothing runs off its page', async () => {
  const own = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: true })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  const wrong = []
  p.on('pageerror', (e) => wrong.push(e.message))
  const month = plus(0).slice(0, 7)
  const task = (i, title, more = {}) => ({ id: `t${i}`, title, category: 'health', priority: 'medium', status: 'not_started', completed: false, note: '', amount: null, dueDate: plus(0), createdAt: `${plus(-3)}T08:00:00`, updatedAt: `${plus(-3)}T08:00:00`, ...more })
  await p.addInitScript((d) => {
    localStorage.setItem('premium-planner:journal-look', 'on')
    if (!localStorage.getItem('premium-planner:data')) localStorage.setItem('premium-planner:data', d)
  }, JSON.stringify({
    version: 48, settings: { name: 'Test', backupAuto: false, moneySource: 'app' },
    projects: ['Apply for the test program', 'Digitize the test photos', 'Test fund: three months', 'Plan the test garden', 'Repaint the test room'].map((name, i) => ({ id: `p${i}`, name, color: '#9b87f5', deadline: plus(40 + i), description: '', status: 'active', createdAt: `${plus(-9)}T08:00:00` })),
    tasks: [task(1, 'Test lunch at the corner bistro downtown', { priority: 'critical' }), task(2, 'Test walk along the river', { dueDate: plus(-4), time: '06:30', duration: 45 }), task(3, 'Test cards to mail', { status: 'waiting' })],
    budget: {
      plans: {}, categories: ['Groceries', 'Eating out', 'Household'].map((name, i) => ({ id: `c${i}`, name, group: 'everyday', monthly: 1180 })),
      transactions: [['Test Corner Bistro', 'Eating out', 1156.4], ['Test Market', 'Groceries', 62.92], ['Test Hardware Store', 'Household', 27.24]].map(([name, category, amount], i) => ({ id: `x${i}`, date: `${month}-01`, name, amount, kind: 'out', category, account: 'Test Everyday Checking' })),
    },
    recipes: { items: [{ id: 'r1', name: 'Test blueberry protein pancakes', section: 'breakfast', totalMin: 30, servings: 2, ingredients: ['1 test onion'], steps: ['Cook it.'] }], grocery: [], plan: Object.fromEntries([0, 1, 2].map((i) => [plus(i), { breakfast: { recipeId: 'r1', text: 'Test blueberry protein pancakes' } }])) },
  }))
  await p.goto(URL)
  await p.locator('.hb-cover').click()
  await p.locator('.hb-cover').waitFor({ state: 'detached' })
  // The words that go past the sides of the book's pages.
  const offThePage = () => {
    const main = document.querySelector('.main:not(.is-picture)')
    const M = main.getBoundingClientRect()
    const off = []
    for (const el of main.querySelectorAll('*')) {
      if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || el.closest('.visually-hidden, [aria-hidden="true"], .hb-still, svg, option') || getComputedStyle(el).textOverflow === 'ellipsis') continue
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.data.trim()) continue
        const r = document.createRange()
        r.selectNodeContents(n)
        for (const b of r.getClientRects()) if (b.width > 3 && (b.right > M.right + 2 || b.left < M.left - 2)) off.push(n.data.trim().slice(0, 40))
      }
    }
    return off
  }
  // A word that is broken in the middle: two of its letters are on different lines.
  const brokenWords = (selector) => {
    const broken = []
    for (const el of document.querySelectorAll(`.main:not(.is-picture) :is(${selector})`)) {
      if (!el.checkVisibility()) continue
      const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      while (words.nextNode()) {
        for (const m of words.currentNode.data.matchAll(/[A-Za-z]{2,}/g)) {
          const at = [m.index, m.index + m[0].length - 1].map((i) => {
            const r = document.createRange()
            r.setStart(words.currentNode, i)
            r.setEnd(words.currentNode, i + 1)
            return r.getBoundingClientRect()
          })
          if (at[0].width && at[1].width && at[1].top - at[0].bottom > -4) broken.push(m[0])
        }
      }
    }
    return broken
  }

  for (const [width, height] of [[1180, 820], [820, 1180]]) {
    await p.setViewportSize({ width, height })
    // Every tab of the chapter can be read and pressed, the projects' ones with a shorter name.
    for (const page of [302, 201]) {
      await bookPage(page, p)
      await p.waitForTimeout(300)
      const top = await p.locator('.hb-top-tools').boundingBox()
      const tabs = await p.locator('.hb-tabs .section-tab').evaluateAll((all) => all.map((el) => { const b = el.getBoundingClientRect(); return { name: el.textContent, whole: el.classList.contains('is-project') || el.scrollWidth <= el.clientWidth + 1, left: b.left, right: b.right, bottom: b.bottom } }))
      assert.ok(tabs.length >= 7)
      for (const t of tabs) assert.ok(t.whole && t.left >= 0 && t.right <= width && (t.right <= top.x + 1 || t.bottom <= top.y + 1 || t.right <= width - 70), `the tab ${t.name} is there at ${width}`)
      assert.ok(tabs.every((t) => t.right - t.left > 40), `none is too narrow at ${width}`)
    }
    for (const page of [101, 103, 302, 303, 304, 305, 311, 313, 315, 317, 408, 615]) {
      await bookPage(page, p)
      await p.waitForTimeout(300)
      assert.deepEqual(await p.evaluate(offThePage), [], `nothing runs off page ${page} at ${width}`)
      assert.deepEqual(await p.evaluate(acrossTheFold), [], `nothing across the fold on ${page} at ${width}`)
    }
    // Whole words on the chalkboard, and a day's box to tick beside the bar that says it is critical.
    assert.deepEqual(await p.evaluate(brokenWords, '.meal-text'), [], `whole words at ${width}`)
    await bookPage(101, p)
    const task1 = p.locator('.main:not(.is-picture) .is-ruled .task.is-critical').first()
    await task1.waitFor()
    assert.match(await task1.evaluate((el) => getComputedStyle(el).boxShadow), /-9px 0px 0px -2px/)
    // The hours go on to the evening whatever the page is short of.
    assert.ok((await p.locator('.main:not(.is-picture) .jb-hour').evaluateAll((all) => all.filter((el) => el.checkVisibility()).length)) >= 12, `the hours of the whole day at ${width}`)
  }
  // The bar of an empty month's note stays on its own page.
  await bookPage(305, p)
  const missing = p.locator('.main:not(.is-picture)').getByTestId('pay-dist-missing')
  if (await missing.isVisible()) assert.ok((await missing.boundingBox()).width < 400)
  assert.deepEqual(wrong, [])
  await own.close()
})

await step('Blank backups (Step 260): a new device doesn’t back up an empty planner, by itself or when asked, and never restores one; a planner with something in it still backs itself up', async () => {
  const before = { folder: fakeBackups.folder, files: fakeBackups.files }
  Object.assign(fakeBackups, { folder: 'backup-folder-1', files: [] })
  const device = async (data) => {
    const own = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
    await useFakeGoogle(own)
    await own.addInitScript((d) => {
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('premium-planner:google', JSON.stringify({ token: 'fake-token', expiresAt: Date.now() + 3600_000, scopes: ['https://www.googleapis.com/auth/drive.file'] }))
      if (d) localStorage.setItem('premium-planner:data', JSON.stringify(d))
    }, data)
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`step 260: ${e.message}`))
    await p.goto(URL)
    await p.locator('.sidenav-nav').first().waitFor()
    return { own, p }
  }
  const first = await device(null)
  const second = await device({ version: 51, tasks: [{ id: 't1', title: 'Test task', category: 'personal', createdAt: '2026-01-01T12:00:00' }] })
  try {
    // Both are signed in with a backup due. Only the one with a task in it saves one.
    for (let i = 0; i < 40 && !fakeBackups.files.length; i++) await second.p.waitForTimeout(100)
    await first.p.waitForTimeout(1000)
    assert.deepEqual(fakeBackups.files.map((f) => JSON.parse(f.content).tasks.length), [1], 'one backup, of the planner with a task in it')
    // Asked for on the new device: it says why not.
    await openSettings('Backups', first.p)
    const row = first.p.getByTestId('drive-backup')
    await row.getByRole('button', { name: 'Back up now' }).click()
    await row.getByText('There’s nothing in the planner on this device yet, so nothing was backed up.').waitFor()
    await first.p.screenshot({ path: `${OUT}/260-nothing-to-back-up.png` })
    assert.equal(fakeBackups.files.length, 1)
    // A blank backup made before this step can't replace what's here.
    const blank = { app: 'premium-planner', exportedAt: '2026-12-28T03:00:34.000Z', version: 50, settings: {}, tasks: [], projects: JSON.parse(fakeBackups.files[0].content).projects }
    fakeBackups.files.push({ id: 'blank-1', name: 'Premium Planner backup 2026-12-27.json', createdTime: '2099-01-01T00:00:00Z', content: JSON.stringify(blank) })
    await openSettings('Backups', second.p)
    await second.p.getByRole('button', { name: 'Restore from Drive…' }).click()
    const list = second.p.getByTestId('drive-backup-list')
    await list.getByRole('button', { name: 'Restore' }).first().click()
    await list.getByText('This backup is blank, so it wasn’t restored. Pick another one.').waitFor()
    await list.getByRole('button', { name: 'Restore' }).nth(1).click()
    await second.p.getByRole('heading', { name: 'Restore this backup?' }).waitFor()
  } finally {
    await first.own.close()
    await second.own.close()
    Object.assign(fakeBackups, before)
  }
})

// Two open devices with sync on (Step 288). Each has its own clock, so half a minute passes at once.
await step('Quicker updates (Step 288): an open planner shows another device’s changes within half a minute, never while you type, and then both are quiet; a weekly backup waits until this device has caught up', async () => {
  const before = { file: fakeDrive.file, folder: fakeBackups.folder, files: fakeBackups.files }
  fakeDrive.file = null
  Object.assign(fakeBackups, { folder: 'backup-folder-1', files: [] })
  const seed = { version: 62, settings: { name: 'Test', driveBackupAt: new Date(Date.now() - 8 * 86400_000).toISOString() }, projects: [], tasks: [{ id: 't1', title: 'Test start', category: 'personal', createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z' }] }
  const device = async () => {
    const own = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
    await useFakeGoogle(own)
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`step 288: ${e.message}`))
    await p.clock.install()
    await p.addInitScript((d) => {
      if (location.protocol === 'about:' || sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('premium-planner:google', JSON.stringify({ token: 'fake-token', expiresAt: Date.now() + 24 * 3600_000, scopes: ['https://www.googleapis.com/auth/drive.appdata'] }))
      localStorage.setItem('premium-planner:sync', JSON.stringify({ enabled: true }))
      localStorage.setItem('premium-planner:data', JSON.stringify(d))
    }, seed)
    await p.goto(URL)
    await syncStatusOf(p).getByText('Synced just now').waitFor()
    await nav('Today', p)
    return { own, p, task: (title) => p.getByTestId('task').filter({ hasText: title }) }
  }
  const add = async (d, title) => {
    await d.p.getByRole('button', { name: 'Add task' }).first().click()
    await d.p.getByPlaceholder('What needs to get done?').fill(title)
    await d.p.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
    await waitForDrive(() => driveTitles().includes(title), title)
  }
  const halfMinute = (d) => d.p.clock.fastForward(30_000)
  const one = await device()
  const two = await device()
  try {
    // Nobody comes back to the second one: it was open all along.
    await add(one, 'Test from one')
    await two.p.waitForTimeout(500)
    assert.equal(await two.task('Test from one').count(), 0)
    await halfMinute(two)
    await two.task('Test from one').waitFor()

    // Not while something is being typed. Saved, both changes are there.
    await two.p.getByRole('button', { name: 'Add task' }).first().click()
    const typing = two.p.getByPlaceholder('What needs to get done?')
    await typing.fill('Test half typed')
    await add(one, 'Test while typing')
    for (let i = 0; i < 3; i++) await halfMinute(two)
    await two.p.waitForTimeout(500)
    assert.equal(await typing.inputValue(), 'Test half typed')
    assert.equal(await two.task('Test while typing').count(), 0)
    await two.p.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
    await waitForDrive(() => driveTitles().includes('Test half typed') && driveTitles().includes('Test while typing'), 'both tasks')
    await two.task('Test while typing').waitFor()
    await halfMinute(one)
    await one.task('Test half typed').waitFor()

    // Not while it's out of sight.
    const sight = (d, value) => d.p.evaluate((v) => Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }), value)
    await sight(two, 'hidden')
    await add(one, 'Test out of sight')
    await halfMinute(two)
    await two.p.waitForTimeout(500)
    assert.equal(await two.task('Test out of sight').count(), 0)
    await sight(two, 'visible')
    await halfMinute(two)
    await two.task('Test out of sight').waitFor()

    // Five minutes with nothing changed: neither sends anything, and neither says it's syncing.
    const writes = fakeDrive.writes
    for (let i = 0; i < 10; i++) {
      await Promise.all([halfMinute(one), halfMinute(two)])
      await one.p.waitForTimeout(80)
      assert.equal(await syncStatusOf(one.p).getByText('Syncing').count(), 0)
    }
    assert.equal(fakeDrive.writes, writes, 'two open devices don’t keep sending each other the same thing')
    assert.equal(fakeBackups.files.length, 0, 'no permission for backup files, so none yet')

    // The second one opens with old data and a backup due: it catches up first.
    await two.p.goto('about:blank')
    await add(one, 'Test newest')
    fakeDrive.slowRead = 1500
    await two.p.goto(URL)
    await two.p.evaluate(() => {
      const a = JSON.parse(localStorage.getItem('premium-planner:google'))
      localStorage.setItem('premium-planner:google', JSON.stringify({ ...a, scopes: [...a.scopes, 'https://www.googleapis.com/auth/drive.file'] }))
    })
    await two.p.reload()
    await two.p.waitForTimeout(700)
    assert.equal(fakeBackups.files.length, 0, 'still catching up')
    for (let i = 0; i < 60 && !fakeBackups.files.length; i++) await two.p.waitForTimeout(100)
    assert.ok(JSON.parse(fakeBackups.files[0].content).tasks.some((t) => t.title === 'Test newest'), 'the backup has the newest task')
    await waitForDrive(() => Date.now() - Date.parse(JSON.parse(fakeDrive.file.content).settings.driveBackupAt) < 86400_000, 'the date of the backup')
    assert.equal(fakeBackups.files.length, 1)
  } finally {
    fakeDrive.slowRead = 0
    await one.own.close()
    await two.own.close()
    fakeDrive.file = before.file
    Object.assign(fakeBackups, { folder: before.folder, files: before.files })
  }
})

// A made-up cruise, from Saturday, February 5 to Wednesday, February 9, 2028. The ship keeps Central time.
const cruise = {
  id: 'cruise', name: 'Test Cruise', destination: 'Caribbean', startDate: '2028-02-05', endDate: '2028-02-09', status: 'booked', budget: 1000,
  excursions: [
    { id: 'x1', name: 'Test snorkel', day: '2028-02-07', time: '9:00 AM', duration: '2.5 hrs', booked: true },
    { id: 'x2', name: 'Test river boat', day: '2028-02-07', time: '1:00 PM', duration: '3.5 hrs' },
  ],
  voyage: {
    ship: 'Test Ship', money: 200, clock: -360,
    stops: {
      '2028-02-05': { place: 'Galveston, Texas', leave: '16:00', aboard: '14:00' },
      '2028-02-06': { place: 'At sea' },
      '2028-02-07': { place: 'Harvest Caye, Belize', arrive: '07:00', leave: '17:00' },
      '2028-02-08': { place: 'Cozumel, Mexico', arrive: '08:00', leave: '17:00' },
      '2028-02-09': { place: 'Galveston, Texas', arrive: '08:00' },
    },
  },
}
const onCruise = async (time, options = {}, trip = cruise) => {
  const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: 'America/Chicago', viewport: { width: 390, height: 844 }, ...options })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`day by day: ${e.message}`))
  await p.clock.install({ time: new Date(time) })
  await p.addInitScript((d) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
    sessionStorage.setItem('seeded', '1')
  }, JSON.stringify({ version: 52, settings: { name: 'Test', backupAuto: false }, tasks: [], projects: [], travel: { trips: [trip] } }))
  await p.goto(URL)
  return {
    own, p,
    press: (name) => p.getByTestId('trip-days').getByRole('button', { name, exact: typeof name === 'string' }).click(),
    voyage: async () => (await p.waitForTimeout(350), p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).travel.trips[0].voyage)),
    fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
  }
}

await step('Day by day (Step 261): on the trip a phone opens on today, with when to be back aboard, tours that end too late, the map, spending, packing and a journal', async () => {
  const { own, p, press, voyage, fits } = await onCruise('2028-02-07T10:48:00-06:00', { geolocation: { latitude: 16.4768, longitude: -88.4055 }, permissions: ['geolocation'] })
  try {
    await phoneGo(p, 'Travel')
    const card = p.getByTestId('aboard-card')
    await p.getByRole('heading', { name: 'Harvest Caye', level: 1 }).waitFor()
    assert.match(await card.textContent(), /Be back aboard by4:00 PM5 h 12 min from now\. The ship leaves at 5:00 PM\./)
    assert.equal(await p.getByTestId('ask-clock').count(), 0, 'the port and the ship agree here')
    const plan = await p.getByTestId('day-plan').locator('li').allTextContents()
    assert.equal(plan.length, 3)
    assert.match(plan[1], /Test river boat.*Runs until about 4:30 PM, after you’re due aboard/)
    assert.doesNotMatch(plan[0], /Runs until|Ends about/)
    await fits()
    await p.screenshot({ path: `${OUT}/261-day.png`, fullPage: true })

    await press('Map')
    await p.getByTestId('port-map').getByText('Pier to the ship').waitFor()
    await press('Show where I am')
    await p.getByTestId('map-me').waitFor()
    await own.setGeolocation({ latitude: 40, longitude: -100 })
    await p.getByText('You’re not on this map right now.').waitFor()
    await press('Zoom in')
    await fits()
    await press('‹ Harvest Caye')

    await press('Guide')
    assert.match(await p.getByTestId('port-guide').textContent(), /Emergency911/)
    await p.getByLabel('Your notes for this stop').fill('Meet at the marina')
    await p.waitForTimeout(200) // only a script types and goes back before the guide is a step in the browser's history (see Step 181)
    await p.goBack() // Android's Back goes up one screen, not out of the trip
    await p.getByText('Meet at the marina').waitFor()

    await press('Spend')
    await press(/^Add to/)
    await p.getByRole('alert').getByText('Type an amount').waitFor()
    await p.getByRole('textbox', { name: 'Amount' }).fill('31.50')
    await press('Cash')
    await p.getByLabel('What it was (optional)').fill('Test lunch')
    await press(/^Add to/)
    await p.getByRole('heading', { name: '$31.50 of $200' }).waitFor()
    await p.getByRole('textbox', { name: 'Amount' }).fill('5')
    await press(/^Add to/)
    await press('Remove Food and drink, $5.00')
    await press('Remove')
    await fits()
    await press('‹ Harvest Caye')

    await press('Journal')
    await p.getByLabel('What happened').fill('Test monkeys were loud.')
    await press('Loved it')
    const png = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; c.getContext('2d').fillRect(0, 0, 900, 900); return c.toDataURL('image/png').split(',')[1] }), 'base64')
    await p.locator('input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png })
    await p.getByTestId('day-photo').waitFor()
    await press('‹ Harvest Caye')

    await press(/^Packing/)
    await press('Start with a cruise list')
    await p.getByRole('checkbox').first().check()
    await p.getByLabel('Add something').fill('Test hat')
    await press('Add')
    await p.getByRole('checkbox', { name: 'Test hat' }).waitFor()
    await fits()
    const v = await voyage()
    assert.deepEqual(v.spending.map(({ day, amount, kind, paid, what }) => [day, amount, kind, paid, what]), [['2028-02-07', 31.5, 'Food and drink', 'Cash', 'Test lunch']])
    assert.equal(v.stops['2028-02-07'].notes, 'Meet at the marina')
    assert.deepEqual([v.journal['2028-02-07'].text, v.journal['2028-02-07'].rating], ['Test monkeys were loud.', 'Loved it'])
    assert.match(v.journal['2028-02-07'].photo, /^data:image\/.{100,}/)
    assert.equal(v.packing.filter((x) => x.done).length, 1)
    await p.reload()
    await phoneGo(p, 'Travel')
    await p.getByText(/^1 of \d+ packed/).waitFor()

    // Past the time, then gone.
    await p.clock.setSystemTime(new Date('2028-02-07T16:10:00-06:00'))
    await p.clock.runFor(31000)
    await card.getByText('You’re due aboard now.').waitFor()
    await p.clock.setSystemTime(new Date('2028-02-07T17:10:00-06:00'))
    await p.clock.runFor(31000)
    await card.getByText('The ship left at').waitFor()
  } finally {
    await own.close()
  }
})

await step('Day by day (Step 261): a port on another clock asks which time the ship shows, and counts the safer one until you say', async () => {
  const { own, p, press, voyage, fits } = await onCruise('2028-02-08T12:00:00-06:00')
  try {
    await phoneGo(p, 'Travel')
    const left = p.getByTestId('aboard-left')
    assert.equal(await left.textContent(), '3 h from now, to be safe.')
    const ask = p.getByTestId('ask-clock')
    assert.match(await ask.textContent(), /Clocks ashore in Cozumel are an hour ahead of that/)
    await fits()
    await p.screenshot({ path: `${OUT}/261-clock.png`, fullPage: true })
    await ask.getByRole('button', { name: '12:00 PM' }).click()
    await ask.waitFor({ state: 'detached' })
    assert.equal(await left.textContent(), '4 h from now.')
    await press('Set the clock')
    await press('1 hour later')
    await press('Done')
    assert.equal(await left.textContent(), '3 h from now.')
    assert.equal((await voyage()).clock, -300)
    await press('The day before')
    await press('The day before')
    assert.match(await p.getByTestId('aboard-card').textContent(), /Next portHarvest CayeMonday from 7:00 AM/)
    await press('Back to today')
    await p.getByRole('heading', { name: 'Cozumel', level: 1 }).waitFor()
    await press('‹ Travel')
    await p.getByTestId('trip-phone-days').click()
    await p.getByRole('heading', { name: 'Cozumel', level: 1 }).waitFor()
  } finally {
    await own.close()
  }
})

await step('Day by day (Step 261): before the trip, ports and times are filled in on a computer, in a window over the trip plan', async () => {
  const { own, p, press, voyage } = await onCruise('2028-01-26T09:00:00-06:00', { viewport: { width: 1280, height: 820 } }, { ...cruise, voyage: undefined })
  try {
    await nav('Travel', p)
    await p.getByRole('button', { name: 'Start trip plan for Test Cruise' }).click()
    await p.getByTestId('itin-days-open').click()
    const box = p.getByRole('dialog', { name: 'Test Cruise' })
    await box.getByText('10 days to go').waitFor()
    await press(/On a ship\?/)
    await box.getByLabel('Spending money for the trip').fill('250')
    const third = box.getByTestId('stop-row').nth(2)
    await third.getByLabel('Place').fill('Roatán, Honduras')
    await third.getByLabel('Arrives').fill('08:00')
    await third.getByLabel('Leaves').fill('17:00')
    await third.getByText('4:00 PM').waitFor()
    await p.screenshot({ path: `${OUT}/261-ports.png` })
    await box.getByRole('button', { name: /^‹/ }).click()
    await press('The day after')
    await press('The day after')
    await box.getByRole('heading', { name: 'Roatán' }).waitFor()
    assert.match(await box.getByTestId('aboard-card').textContent(), /Be aboard by4:00 PMShip time\. The ship leaves at 5:00 PM\./)
    await press('Map')
    await box.getByTestId('port-map').locator('.vg-pin span').first().waitFor()
    await p.screenshot({ path: `${OUT}/261-computer.png` })
    const v = await voyage()
    assert.deepEqual([v.money, v.clock, Object.keys(v.stops)], [250, -360, ['2028-02-07']])
    await p.keyboard.press('Escape')
    await box.waitFor({ state: 'detached' })
  } finally {
    await own.close()
  }
})

await step('Day by day (Step 261): with no signal it still opens, with every port’s map', async () => {
  const { own, p, press, fits } = await onCruise('2028-02-08T12:00:00-06:00', { serviceWorkers: 'allow' })
  try {
    await p.evaluate(() => navigator.serviceWorker.ready)
    await own.setOffline(true)
    await p.reload()
    await phoneGo(p, 'Travel')
    const seen = async (place) => {
      await p.getByRole('heading', { name: place, level: 1 }).waitFor()
      await press('Map')
      await p.getByTestId('port-map').locator('.vg-pin span').first().waitFor()
      await fits()
      await press(`‹ ${place}`)
    }
    await seen('Cozumel')
    await press('The day after')
    await seen('Galveston')
    for (const place of ['Costa Maya', 'Roatán', 'Harvest Caye']) {
      await press(/^Ports and times/)
      await p.getByTestId('stop-row').last().getByLabel('Place').fill(place)
      await press(/^‹/)
      await seen(place)
    }
  } finally {
    await own.close()
  }
})

// The Money Vault (Step 262), with made-up records.
const oldYears = {
  app: 'premium-planner', kind: 'money-vault', version: 1, through: '2027-12-31',
  rows: Array.from({ length: 24 }, (_, i) => `${2026 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`).flatMap((m, i) => [
    { id: `p${i}`, date: `${m}-01`, name: 'Test Works', category: 'Paychecks', account: 'Test Checking', type: 'in', amount: 2000 },
    { id: `f${i}`, date: `${m}-09`, name: 'Test Noodle Bar', category: 'Eating out', own: 'Miscellaneous', account: 'Test Card', type: 'out', amount: -(20 + i), notes: 'Lunch with a friend from the made-up office', from: `Made-up workbook, row ${i + 2}` },
    { id: `r${i}`, date: `${m}-03`, name: 'Test Flats', category: 'Rent and utilities', account: 'Test Checking', type: 'bill', amount: -900, notes: 'Rent' },
    { id: `t${i}`, date: `${m}-20`, name: `Test Shop ${i % 14}`, category: ['Travel', 'Shopping', 'Gas', 'Health', 'Gifts', 'Groceries and household', 'Haircuts'][i % 7], account: 'Test Card', type: 'out', amount: -(60 + 3 * i) },
  ]),
  rules: [{ find: ['test noodle'], name: 'Test Noodle Bar', category: 'Eating out' }],
  checks: [{ month: '2026-01', ok: true, inTab: 2000, outTab: 980, inRows: 2000, outRows: 980 }, { month: '2026-02', ok: false, inTab: 2000, outTab: 950, inRows: 2000, outRows: 984, note: 'the made-up tab left out one row.' }],
  notes: ['Made-up records start in January 2026.'],
}
const vaultWindow = async (options = {}, look = 'schedule') => {
  const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 1280, height: 820 }, acceptDownloads: true, ...options })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`vault: ${e.message}`))
  await p.clock.setFixedTime(new Date('2028-02-10T12:00:00'))
  const row = (id, date, description, amount, category, type = 'expense') => ({ id, date, description, amount, category, account: 'Test Card', type, notes: '' })
  const data = {
    version: 52, settings: { name: 'Test', backupAuto: false, look }, tasks: [], projects: [],
    budget: { transactions: [row('n1', '2028-01-12', 'TEST NOODLE BAR #22', -30, 'Miscellaneous'), row('n2', '2028-01-15', 'Test Works', 2100, 'Paycheck', 'income'), row('n3', '2028-02-02', 'Test Airline', -400, 'Travel')] },
  }
  await p.addInitScript((d) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
    sessionStorage.setItem('seeded', '1')
  }, JSON.stringify(data))
  await p.goto(URL)
  return {
    own, p,
    big: p.locator('.main:not(.is-picture)').getByTestId('vault-big'),
    saved: async () => (await p.waitForTimeout(350), p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))),
    fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
    bring: async (more = {}) => {
      await p.getByTestId('vault-import-input').setInputFiles({ name: 'older-years-of-money.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...oldYears, ...more })) })
    },
    ask: async (q) => {
      await p.getByTestId('vault-question').fill(q)
      await p.getByRole('button', { name: 'Ask', exact: true }).click()
    },
  }
}

await step('Money Vault (Step 262): older years come in from a file, questions are answered with their rows, and a category can be changed', async () => {
  const { own, p, big, saved, fits, bring, ask } = await vaultWindow()
  try {
    await nav('Money Vault', p)
    await p.getByRole('heading', { name: 'Add your older years' }).waitFor()
    const rowsOf = (d) => d.budget.transactions.map((t) => [t.id, t.date, t.description, t.amount, t.category, t.type])
    const before = rowsOf(await saved())
    await p.getByRole('button', { name: 'Import older years' }).click()
    await bring({ kind: 'travel' })
    await p.getByText(/not a Premium Planner older years file/).waitFor()
    await bring()
    const sure = p.getByRole('dialog', { name: 'Import older years?' })
    await sure.getByText(/^96 rows, January 1, 2026 to December 20, 2027, go into the Money Vault\./).waitFor()
    await sure.getByRole('button', { name: 'Import older years' }).click()
    await p.getByTestId('vault-headline').getByText(/^You kept \$11,\d{3} in 2027\. In 2028, you kept \$1,670\.$/).waitFor()
    await p.getByRole('heading', { name: '1 of 2 older months match your workbooks to the cent' }).waitFor()
    await p.getByText('the made-up tab left out one row.').waitFor()
    assert.deepEqual(rowsOf(await saved()), before, 'the budget and its transactions are left alone')

    // This year's row is known by the older years' name, though the bank writes it differently.
    await ask('How much did I spend on eating out in 2028?')
    await big.getByText('$30.00').waitFor()
    assert.equal(await p.getByTestId('vault-read').textContent(), 'Money spent on eating out, 2028.')
    assert.match(await p.getByTestId('vault-row').textContent(), /^Test Noodle Bar−\$30\.00January 12, 2028, Test Card\. Filed under Miscellaneous\. Eating out$/)
    await ask('eating out each year')
    await big.getByText('$786.00').waitFor()
    assert.equal(await p.getByTestId('vault-row').count(), 6)
    await p.getByRole('button', { name: 'Show more (19 left)' }).click()
    assert.equal(await p.getByTestId('vault-row').count(), 25)
    await ask('unicorns')
    await p.getByText('Nothing in your records matches “unicorns”.').waitFor()
    await fits()

    // A category changed for every row of a name, here only.
    await ask('eating out in 2028')
    await p.getByRole('button', { name: /^Category of Test Noodle Bar: Eating out/ }).click()
    const box = p.getByRole('dialog', { name: 'Change category' })
    await box.getByLabel('Category in the Vault').selectOption('Gifts')
    assert.ok(await box.getByLabel('Use it for all 25 rows from Test Noodle Bar, and new ones').isChecked())
    await box.getByRole('button', { name: 'Save' }).click()
    await big.getByText('Nothing found').waitFor()
    await ask('gifts in 2028')
    await big.getByText('$30.00').waitFor()
    const now = await saved()
    assert.deepEqual(now.moneyVault.byName, { 'Test Noodle Bar': 'Gifts' })
    assert.equal(now.budget.transactions.find((t) => t.id === 'n1').category, 'Miscellaneous')

    // The views, their numbers, and the spreadsheet.
    const spent = p.getByTestId('vault-view-categories')
    await spent.getByLabel('Year').selectOption('2027')
    await spent.getByText('$10,800.00').first().waitFor()
    const months = p.getByTestId('vault-view-months')
    await months.getByRole('img').focus()
    await p.keyboard.press('ArrowRight')
    assert.match(await p.getByTestId('vault-tip').textContent(), /January 2026In \$2,000\.00Out \$980\.00/)
    await months.getByText('See the numbers').click()
    assert.equal(await months.locator('tbody tr').count(), 26)
    const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save every row as a spreadsheet' }).click()])
    assert.equal(file.suggestedFilename(), 'money-vault-2028-02-10.csv')
    assert.equal(readFileSync(await file.path(), 'utf8').split('\r\n').length, 100)
    await p.screenshot({ path: `${OUT}/262-computer.png`, fullPage: true })

    // It is all there after a reload, and a second import replaces the first and keeps the changed category.
    await p.reload()
    await nav('Money Vault', p)
    await p.getByRole('button', { name: 'Replace the older years' }).click()
    await bring({ rows: oldYears.rows.slice(0, 48) })
    await p.getByText(/They replace the 96 older rows already there/).waitFor()
    await p.getByRole('dialog').getByRole('button', { name: 'Import older years' }).click()
    await p.getByText('2026, 2027 and 2028: 51 rows').waitFor()
    const again = (await saved()).moneyVault
    assert.deepEqual([again.past.rows.length, again.byName], [48, { 'Test Noodle Bar': 'Gifts' }])
  } finally {
    await own.close()
  }
})

await step('Money Vault (Step 262): on a phone, one view at a time and nothing sideways, with no signal too', async () => {
  const { own, p, big, fits, bring, ask } = await vaultWindow({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'allow' })
  try {
    await p.evaluate(() => navigator.serviceWorker.ready)
    await phoneGo(p, 'Money Vault')
    await p.getByRole('button', { name: 'Import older years' }).click()
    await bring()
    await p.getByRole('dialog').getByRole('button', { name: 'Import older years' }).click()
    await p.getByText('2026, 2027 and 2028: 99 rows').waitFor()
    await p.reload()
    await p.waitForFunction(() => navigator.serviceWorker.controller)
    await own.setOffline(true)
    await p.reload()
    await phoneGo(p, 'Money Vault')
    await ask('purchases over $300')
    await big.getByText('$22,000.00').waitFor()
    for (const name of ['Kept so far', 'Where it went', 'Who you paid', 'What changed', 'In and out']) {
      await p.getByRole('group', { name: 'Show', exact: true }).getByRole('button', { name }).click()
      await p.locator('.mv-view').getByText('See the numbers').waitFor()
      assert.equal(await p.locator('.mv-view').count(), 1)
      await fits()
    }
    await p.screenshot({ path: `${OUT}/262-phone.png`, fullPage: true })
  } finally {
    await own.setOffline(false)
    await own.close()
  }
})

await step('Money Vault (Step 262): page 313 of the Heirloom, with nothing to scroll whatever is asked', async () => {
  const { own, p, big, bring, ask } = await vaultWindow({}, 'wealth')
  try {
    await p.evaluate(() => localStorage.setItem('premium-planner:journal-look', 'on'))
    await p.reload()
    await bookPage(313, p)
    await p.getByRole('heading', { name: 'Money Vault' }).waitFor()
    await p.locator('.main:not(.is-picture) button', { hasText: 'Import older years' }).first().evaluate((el) => el.click())
    await bring()
    await p.getByRole('dialog').getByRole('button', { name: 'Import older years' }).click()
    await p.getByTestId('vault-view-months').waitFor()
    const still = async (what) => {
      let found
      for (let i = 0; i < 20 && (found = await p.evaluate(scrolls)).length; i++) await p.waitForTimeout(100)
      assert.equal(found.length, 0, `${what}: nothing scrolls (${found.slice(0, 4)})`)
    }
    for (const size of [{ width: 1280, height: 820 }, { width: 1180, height: 820 }]) {
      await p.setViewportSize(size)
      for (const [q, answer] of [['eating out per month', '$30.23 a month'], ['purchases over $300', '$22,000.00'], ['What do I spend the most on?', 'Rent and utilities'], ['When did I last go to Test Noodle Bar?', 'January 12, 2028']]) {
        await ask(q)
        await big.getByText(answer).waitFor()
        await still(`${q} at ${size.width}`)
        assert.ok(await big.isVisible(), 'the answer is on the page, not in a note')
      }
      for (const name of ['Kept so far', 'Where it went', 'Who you paid', 'What changed', 'In and out']) {
        await p.locator('.main:not(.is-picture) .mv-pick').getByRole('button', { name }).click()
        await still(`${name} at ${size.width}`)
        assert.ok(await p.locator('.main:not(.is-picture) .mv-view h2').isVisible(), `${name} is on the page`)
      }
    }
    await p.screenshot({ path: `${OUT}/262-heirloom.png` })
  } finally {
    await own.close()
  }
})

// Month close (Step 284), with made-up records.
const closeWindow = async (options = {}, look = 'schedule', more = {}) => {
  const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 1280, height: 860 }, ...options })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`close: ${e.message}`))
  await p.clock.setFixedTime(new Date('2028-02-02T12:00:00'))
  const row = (id, date, description, amount, category, x = {}) => ({ id, date, description, amount, category, account: 'Test Card', type: 'expense', notes: '', ...x })
  const income = { type: 'income', account: 'Test Checking' }
  const check = (id, date, projected, actual) => ({ id, name: `Paycheck ${id.slice(1)}`, projected, actual, date, lines: [] })
  const account = (id, name, group, balance) => ({ id, name, group, type: group === 'cards' ? 'Credit card' : 'Cash or savings', balance, updatedOn: '2028-01-10', start: { balance, on: '2028-01-10', seen: [] } })
  const data = {
    version: 59, settings: { name: 'Test Personwithalongername', backupAuto: false, look, moneySource: 'app' }, tasks: [], projects: [],
    bills: [{ id: 'b1', name: 'Test Internet', amount: 60, dueDate: '2028-01-20', repeat: { unit: 'month', every: 1 }, payments: [] }],
    paychecks: { months: { '2028-01': { checks: [check('c1', '2028-01-14', 900, 900), check('c2', '2028-01-28', 910, 0)] } } },
    budget: {
      transactions: [
        row('o1', '2027-12-05', 'Test Market', -100, 'Food'),
        row('p1', '2028-01-14', 'Test Works', 900, 'Paycheck', income),
        row('m1', '2028-01-12', 'Test Shop', -75, 'Miscellaneous'),
        row('f1', '2028-01-16', 'Test Market', -140, 'Food'),
        row('d1', '2028-01-18', 'Test Diner', -31, 'Food'),
        row('d2', '2028-01-18', 'Test Diner', -31, 'Food'),
      ],
      accounts: { totals: [], cardOfMonth: null, list: [account('a1', 'Test Checking', 'cash', 100), account('a2', 'Test Card', 'cards', 0)] },
      ...more,
    },
  }
  await p.addInitScript((d) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
    sessionStorage.setItem('seeded', '1')
  }, JSON.stringify(data))
  await p.goto(URL)
  return {
    own, p,
    headline: (text) => p.getByTestId('close-headline').getByText(text, { exact: true }).waitFor(),
    press: (name, exact = true) => p.locator('.mc, .modal').getByRole('button', { name, exact }).click(),
    asked: () => p.getByTestId('close-question').locator('h2').allTextContents(),
    saved: async () => (await p.waitForTimeout(350), p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))),
    fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
  }
}

await step('Month close (Step 284): each question is settled where it is asked, the month is closed, and a later change is told', async () => {
  const { own, p, headline, press, asked, saved, fits } = await closeWindow()
  try {
    await nav('Month close', p)
    await headline('January has five things for you')
    assert.deepEqual(await asked(), ['Did your second paycheck come in?', 'Was Test Internet paid?', 'Was this charged twice?', 'What was this?', 'Do these match your bank?'])
    assert.ok(await p.getByRole('button', { name: 'Close January' }).isDisabled())
    assert.match(await p.getByTestId('close-changed').textContent(), /You spent \$277\.00, about \$180 more than your December total\. Food and Miscellaneous account for all of that\./)
    await fits()
    await p.screenshot({ path: `${OUT}/284-computer.png`, fullPage: true })

    // The paycheck: what came in goes to Paychecks and Transactions, and Undo takes it back.
    await press('It came in')
    const form = p.getByTestId('close-pay-form')
    await form.getByLabel('Amount that came in').fill('905')
    await form.getByRole('button', { name: 'Save' }).click()
    await headline('January has four things for you')
    let now = await saved()
    assert.deepEqual([now.paychecks.months['2028-01'].checks[1].actual, now.budget.transactions.at(-1).amount, now.budget.transactions.at(-1).account], [905, 905, 'Test Checking'])
    await p.getByTestId('app-toast').getByRole('button', { name: 'Undo' }).click()
    await headline('January has five things for you')
    now = await saved()
    assert.deepEqual([now.paychecks.months['2028-01'].checks[1].actual, now.budget.transactions.length], [0, 6])
    await press('It came in')
    await form.getByRole('button', { name: 'Save' }).click()

    // The bill, on the day it was due.
    await press('Mark it paid')
    const paying = p.getByTestId('pay-bill-form')
    assert.equal(await paying.getByLabel('Paid on').inputValue(), '2028-01-20')
    await paying.getByLabel('Paid from').fill('Test Checking')
    await paying.getByRole('button', { name: 'Record $60.00' }).click()

    // The charges can be looked at, and are both right.
    await press('See both')
    await p.getByText('Test Diner').first().waitFor()
    await nav('Month close', p)
    await press('Both are right')

    // A purchase gets its note.
    await press('Sort Test Shop, January 12')
    await p.getByRole('dialog').getByLabel('Note').fill('A lamp')
    await p.getByRole('dialog').getByRole('button', { name: /^Save/ }).click()
    await headline('January has one thing for you')

    // The balances: one matches, one doesn't, and the page says where to look.
    const bank = async (name, amount) => {
      await p.getByLabel(`What your bank shows for ${name}`).fill(amount)
      await press(`Check ${name}`)
    }
    await bank('Test Checking', '1,850.00')
    await p.getByText('Matches', { exact: true }).waitFor()
    await bank('Test Card', '137')
    assert.match(await p.getByTestId('close-gap').textContent(), /^\$140\.00 apart\. Test Market on January 16 is that amount\./)
    await press('Type it again')
    await bank('Test Card', '280')
    await press('Use my bank’s $280.00')
    await headline('January adds up')
    assert.equal(await p.getByTestId('close-changed').isVisible(), true)
    await press('Close January')
    await headline('January is closed')
    now = await saved()
    assert.deepEqual([now.budget.closes['2028-01'].closed.out, now.budget.closes['2028-01'].closed.count, now.budget.accounts.list[1].balance], [337, 7, 280])

    // Something in it changes: the page says what, and it can be closed again.
    await p.reload()
    await nav('Month close', p)
    await headline('January is closed')
    await press('Food')
    await p.getByRole('button', { name: 'Change Test Market' }).click()
    await p.getByRole('dialog').getByLabel('Amount').first().fill('145')
    await p.getByRole('dialog').getByRole('button', { name: /^Save/ }).click()
    await nav('Month close', p)
    await headline('January changed after you closed it')
    await p.getByTestId('close-since').getByText('Changed: Test Market, January 16, $145.00. $140.00 is now $145.00.').waitFor()
    await press('Close January again')
    await headline('January is closed')

    // Other months: this one can't be closed yet, and an answer to leave something can be taken back.
    await press('The month after')
    await headline('Nothing in February yet')
    await press('The month before')
    await press('Open it again')
    await headline('January adds up')
  } finally {
    await own.close()
  }
})

await step('Month close (Step 284): on a phone, the longer questions open in a window of their own, and nothing is sideways', async () => {
  const { own, p, headline, press, saved, fits } = await closeWindow({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    // A long name in the greeting doesn't make Home wider than the screen.
    await p.locator('h1.top-title').waitFor()
    await fits()
    await phoneGo(p, 'Month close')
    await headline('Five things for you')
    await fits()
    await p.screenshot({ path: `${OUT}/284-phone.png`, fullPage: true })
    await press('It comes in February')
    await press('Not this month')
    await headline('Three things for you')
    await press('Ask again: Was Test Internet paid?')
    await headline('Four things for you')
    await press('Not this month')
    await press('Both are right')
    await press('Sort it')
    await p.getByRole('dialog', { name: 'What was this?' }).getByRole('button', { name: 'Leave it as it is' }).click()
    await headline('One thing for you')
    await press('Check them')
    const box = p.getByRole('dialog', { name: 'Do these match your bank?' })
    await box.getByTestId('close-balance').nth(1).waitFor()
    await fits()
    await box.getByLabel('What your bank shows for Test Card').fill('100')
    await box.getByRole('button', { name: 'Check Test Card' }).click()
    await box.getByTestId('close-gap').waitFor()
    await fits()
    await p.screenshot({ path: `${OUT}/284-phone-bank.png` })
    await box.getByRole('button', { name: 'Skip this' }).click()
    await headline('January adds up')
    await press('Close January')
    await headline('January is closed')
    const { closes } = (await saved()).budget
    assert.equal(closes['2028-01'].ok.length, 4)
    assert.equal(closes['2028-01'].balances.a2.bank, 100)
  } finally {
    await own.close()
  }
})

await step('Month close (Step 284): page 315 of the Heirloom, with nothing to scroll', async () => {
  const { own, p, headline, press } = await closeWindow({}, 'wealth')
  try {
    await p.evaluate(() => localStorage.setItem('premium-planner:journal-look', 'on'))
    await p.reload()
    await bookPage(315, p)
    await headline('Five things for you')
    const still = async (what) => {
      let found
      for (let i = 0; i < 20 && (found = await p.evaluate(scrolls)).length; i++) await p.waitForTimeout(100)
      assert.equal(found.length, 0, `${what}: nothing scrolls (${found.slice(0, 4)})`)
    }
    for (const size of [{ width: 1180, height: 820 }, { width: 1280, height: 820 }]) {
      await p.setViewportSize(size)
      await still(`five questions at ${size.width}`)
      assert.ok(await p.locator('.main:not(.is-picture)').getByRole('button', { name: 'It came in' }).isVisible(), 'the first question is on the page')
    }
    await p.screenshot({ path: `${OUT}/284-heirloom.png` })
    await press('It comes in February')
    await press('Not this month')
    await press('Both are right')
    await headline('Two things for you')
    await press('Check them')
    await p.getByRole('dialog', { name: 'Do these match your bank?' }).getByRole('button', { name: 'Skip this' }).click()
    await headline('One thing for you')
    await still('one question')
  } finally {
    await own.close()
  }
})

// The Card plan (Step 286), with made-up cards and purchases.
const planWindow = async (options = {}, look = 'schedule') => {
  const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 1280, height: 860 }, ...options })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`card plan: ${e.message}`))
  await p.clock.setFixedTime(new Date('2028-03-10T12:00:00'))
  const cards = ['Active Cash - Test Bank', 'Autograph - Test Bank', 'Blue Cash Everyday - Other Bank', 'Quicksilver', 'Freedom Flex']
  const row = (id, date, description, amount, category, card) => ({ id, date, description, amount, category, account: cards[card], type: 'expense', notes: '' })
  const account = (name, i) => ({ id: `a${i}`, name, group: 'cards', type: 'Credit card', balance: i === 4 ? 1500 : 0, updatedOn: '2028-03-09', start: { balance: i === 4 ? 1500 : 0, on: '2028-03-09', seen: [] } })
  const bill = (id, name, amount, on) => ({ id, name, amount, dueDate: '2028-04-02', repeat: { unit: 'month', interval: 1 }, payments: [], subscription: { category: '', account: on, started: '', endedOn: null, prices: [] } })
  const data = {
    version: 60, settings: { name: 'Test', backupAuto: false, look, moneySource: 'app' }, tasks: [], projects: [],
    bills: [bill('b1', 'Test Films', 12, cards[0]), bill('b2', 'Test Storage', 20, cards[4])],
    travel: { trips: [{ id: 'trip1', name: 'Test Island', startDate: '2028-04-20', endDate: '2028-04-27', status: 'booked' }] },
    budget: {
      transactions: [
        row('t1', '2027-04-01', 'Test Repairs', -900, 'Car', 3),
        row('t2', '2027-08-01', 'Test Repairs', -900, 'Car', 3),
        row('t3', '2027-12-20', 'Test Kitchen', -800, 'Restaurants', 3),
        row('t4', '2028-01-05', 'Amazon', -900, 'Shopping', 3),
        row('t5', '2028-02-05', 'Amazon', -900, 'Shopping', 2),
        row('t6', '2028-02-09', 'Test Cruise', -2500, 'Travel', 4),
      ],
      accounts: { totals: [], cardOfMonth: null, list: cards.map(account) },
    },
  }
  await p.addInitScript((d) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
    sessionStorage.setItem('seeded', '1')
  }, JSON.stringify(data))
  await p.goto(URL)
  const here = p.locator('.main:not(.is-picture)')
  return {
    own, p, here,
    headline: (text) => here.getByTestId('cp-headline').getByText(text, { exact: true }).waitFor(),
    carried: () => here.getByTestId('cp-carry').locator('h2').allTextContents(),
    undo: () => p.getByTestId('app-toast').getByRole('button', { name: 'Undo' }).click(),
    saved: async () => (await p.waitForTimeout(350), p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))),
    fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
  }
}

await step('Card plan (Step 286): the cards worth carrying, a bill for each of the others, and reminders for the to-do list', async () => {
  const { own, p, headline, carried, undo, saved, fits } = await planWindow()
  try {
    await nav('Card plan', p)
    await headline('Carry two cards in 2028')
    assert.deepEqual(await carried(), ['Blue Cash Everyday', 'Active Cash'])
    assert.match(await p.locator('.cp-lead').textContent(), /would earn about \$106 with these two, against about \$80 the way you used your cards/)
    assert.match(await p.getByTestId('cp-trip').textContent(), /On your trip, April 20 to 27Outside the US, pay with Autograph: it adds no fee\. Leave Blue Cash Everyday and Active Cash at home/)
    assert.deepEqual(await p.getByTestId('cp-bar').allTextContents(), ['1 card$88', '2 cards$106', '3 cards$114', '4 cards$114', 'All 5$114'])
    await fits()
    await p.screenshot({ path: `${OUT}/286-computer.png`, fullPage: true })

    // A small bill moves to a card that has none: the bill's own card changes with it, and Undo puts it back.
    const autograph = p.getByTestId('cp-home').filter({ hasText: 'Autograph' })
    assert.match(await autograph.textContent(), /Move it here from Active Cash - Test Bank\..*Not used in the planner yet/)
    assert.match(await p.getByTestId('cp-home').filter({ hasText: 'Freedom Flex' }).locator('p').textContent(), /On this card already\. Next charge April 2\. Pay off the \$1,500\.00 you owe on it first\./)
    await p.getByRole('button', { name: 'I moved Test Films to Autograph' }).click()
    await autograph.getByText('On this card already').waitFor()
    assert.equal((await saved()).bills[0].subscription.account, 'Autograph - Test Bank')
    await undo()
    await autograph.getByText('Move it here').waitFor()
    let now = await saved()
    assert.deepEqual([now.bills[0].subscription.account, now.cardRewards.plan], ['Active Cash - Test Bank', undefined])
    await p.getByLabel('Small bill for Quicksilver').selectOption({ label: 'Test Films' })
    await p.getByRole('button', { name: 'I moved Test Films to Quicksilver' }).waitFor()
    assert.equal(await p.getByLabel('Small bill for Autograph').inputValue(), 'none')

    // What a place counts as changes the sums.
    await p.getByRole('button', { name: 'What each place counts as' }).click()
    const places = p.getByTestId('cp-places')
    await places.getByLabel('What Test Repairs counts as').selectOption('dining')
    await places.getByRole('button', { name: 'Done' }).click()
    await headline('Carry two cards in 2028')
    assert.deepEqual(await carried(), ['Autograph', 'Blue Cash Everyday'])

    // Your own choice instead, and back to the suggestion.
    await p.getByRole('button', { name: 'Choose cards' }).click()
    const choose = p.getByTestId('cp-choose')
    await choose.getByLabel('Blue Cash Everyday - Other Bank').uncheck()
    await choose.getByLabel('Autograph - Test Bank').uncheck()
    assert.ok(await choose.getByRole('button', { name: 'Carry these' }).isDisabled())
    await choose.getByLabel('Active Cash - Test Bank').check()
    assert.equal(await choose.getByTestId('cp-would').textContent(), 'One card: about $88 on the same purchases.')
    await choose.getByRole('button', { name: 'Carry these' }).click()
    await headline('Carry one card in 2028')
    assert.deepEqual((await saved()).cardRewards.plan.carry, ['active cash - test bank'])
    await p.reload()
    await nav('Card plan', p)
    await headline('Carry one card in 2028')
    await p.getByRole('button', { name: 'Choose cards' }).click()
    await choose.getByRole('button', { name: 'Use the suggestion' }).click()
    await headline('Carry two cards in 2028')

    // Reminders: one, then the rest, as Finance to-dos on their days; Undo takes the last ones off again.
    const reminders = p.getByTestId('cp-reminder')
    assert.equal(await reminders.count(), 4)
    await p.getByRole('button', { name: 'Add “Check your card rates” to my to-do list' }).click()
    await reminders.filter({ hasText: 'Check your card rates' }).getByText('On your list').waitFor()
    await p.getByRole('button', { name: 'Add all to my to-do list' }).click()
    await p.getByText('Three reminders added to your to-do list').waitFor()
    now = await saved()
    assert.deepEqual(now.tasks.map((t) => [t.title, t.dueDate, t.category]).sort((a, b) => a[1].localeCompare(b[1])), [
      ['Pack the right card for Test Island', '2028-04-19', 'finance'],
      ['Check your card rates', '2028-06-01', 'finance'],
      ['Cash in your card rewards again', '2028-09-01', 'finance'],
      ['Use the right card for gifts', '2028-11-01', 'finance'],
    ])
    await undo()
    await p.getByRole('button', { name: 'Add all to my to-do list' }).waitFor()
    assert.equal((await saved()).tasks.length, 1)

    // The rates are a click away.
    await p.getByRole('button', { name: 'Check the rates once' }).click()
    await p.getByTestId('which-sheet').waitFor()
  } finally {
    await own.close()
  }
})

await step('Card plan (Step 286): on a phone, and before there is anything to go by', async () => {
  const { own, p, headline, carried, saved, fits } = await planWindow({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await phoneGo(p, 'Card plan')
    await headline('Carry two cards in 2028')
    await fits()
    await p.screenshot({ path: `${OUT}/286-phone.png`, fullPage: true })
    await p.getByRole('button', { name: 'What each place counts as' }).click()
    await p.getByTestId('cp-places').getByLabel('What Amazon counts as').waitFor()
    await fits()
    await p.getByTestId('cp-places').getByRole('button', { name: 'Done' }).click()
    // With no purchases there is no suggestion, but the cards can still be chosen.
    const now = await saved()
    now.budget.transactions = []
    await p.evaluate((d) => { sessionStorage.setItem('seeded', '1'); window.premiumPlannerStore.setItem('premium-planner:data', d) }, JSON.stringify(now))
    await p.reload()
    await phoneGo(p, 'Card plan')
    await p.getByTestId('cp-empty').getByText('No card purchases to go by yet.').waitFor()
    await p.getByRole('button', { name: 'Choose cards' }).click()
    await p.getByTestId('cp-choose').getByLabel('Quicksilver').check()
    await p.getByTestId('cp-choose').getByRole('button', { name: 'Carry these' }).click()
    await headline('Carry one card in 2028')
    assert.deepEqual(await carried(), ['Quicksilver'])
    await fits()
  } finally {
    await own.close()
  }
})

await step('Card plan (Step 286): page 317 of the Heirloom, with nothing to scroll', async () => {
  const { own, p, here, headline, carried } = await planWindow({}, 'wealth')
  try {
    await p.evaluate(() => localStorage.setItem('premium-planner:journal-look', 'on'))
    await p.reload()
    await bookPage(317, p)
    await headline('Carry two cards in 2028')
    for (const size of [{ width: 1180, height: 820 }, { width: 1280, height: 820 }]) {
      await p.setViewportSize(size)
      let found
      for (let i = 0; i < 20 && (found = await p.evaluate(scrolls)).length; i++) await p.waitForTimeout(100)
      assert.equal(found.length, 0, `nothing scrolls at ${size.width} (${found.slice(0, 4)})`)
      assert.equal((await carried()).length, 2)
      assert.ok(await here.getByRole('button', { name: 'Choose cards' }).isVisible())
    }
    await p.screenshot({ path: `${OUT}/286-heirloom.png` })
  } finally {
    await own.close()
  }
})

// The Job matcher (Step 263), with made-up marks and scores.
const jobsWindow = async (af, options = {}, look = 'schedule') => {
  const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 1280, height: 860 }, ...options })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`jobs: ${e.message}`))
  await p.addInitScript((d) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
    sessionStorage.setItem('seeded', '1')
  }, JSON.stringify({ version: 53, settings: { name: 'Test', backupAuto: false, look }, tasks: [], projects: [], ...(af ? { airforce: af } : {}) }))
  await p.goto(URL)
  const rows = p.locator('.main:not(.is-picture)').getByTestId('job-row')
  return {
    own, p, rows,
    lead: p.locator('.main:not(.is-picture)').getByTestId('jobs-lead'),
    row: (code) => p.locator(`.main:not(.is-picture) [data-testid="job-row"][data-code="${code}"]`),
    saved: async () => (await p.waitForTimeout(600), p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).airforce)),
    fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
  }
}

await step('Air Force jobs (Step 263): marks, scores and sliders decide what shows, before there is a study plan and after', async () => {
  const { own, p, rows, lead, row, saved } = await jobsWindow(null)
  try {
    await nav('Air Force', p)
    const tab = (name) => p.locator('.af-tabs').getByRole('button', { name, exact: true })
    await tab('Jobs').click()
    await lead.getByText(/^Mark the jobs you want/).waitFor()
    assert.equal(await rows.count(), 20)

    // Marks from a file: what they need together, and taking them back.
    const bring = (file) => p.getByTestId('jobs-file').setInputFiles({ name: 'jobs.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
    await bring({ app: 'premium-planner', kind: 'bills' })
    await p.getByRole('alert').getByText('This is not a file of marked Air Force jobs.').waitFor()
    await bring({ app: 'premium-planner', kind: 'air-force-jobs', marks: { '1C5X1': 2, '2T3X1': 2, '4N0X1': 1 } })
    await p.getByTestId('app-toast').getByText('3 jobs marked.').waitFor()
    await lead.getByText('Mechanical 47 and General 55 would meet the line scores for all 2 of the jobs you marked as a top choice.').waitFor()
    await p.getByTestId('app-toast').getByRole('button', { name: 'Undo' }).click()
    await lead.getByText(/^Mark the jobs you want/).waitFor()
    await bring({ app: 'premium-planner', kind: 'air-force-jobs', marks: { '1C5X1': 2, '2T3X1': 2, '4N0X1': 1 } })

    // Scores: tried, typed and dragged.
    await p.getByRole('button', { name: 'Try those scores' }).click()
    await lead.getByText(/including 2 of your 2 top choices/).waitFor()
    await p.getByLabel('General', { exact: true }).fill('54')
    await lead.getByText(/including 1 of your 2 top choices/).waitFor()
    await p.getByLabel('Jobs to show').selectOption('top')
    await row('1C5X1').getByText('1 more on General').waitFor()
    await row('2T3X1').getByText('Line scores met').waitFor()
    await p.getByLabel('General score slider').press('ArrowRight')
    await row('1C5X1').getByText('Line scores met').waitFor()
    await p.getByLabel('Mechanical', { exact: true }).fill('140')
    assert.deepEqual((await saved()).jobs.scores, { M: 99, A: 0, G: 55, E: 0 })

    // What matters: only time away counts, first one way, then the other.
    await p.getByLabel('Jobs to show').selectOption('all')
    for (const name of ['Useful in civilian life', 'Civilian pay later', 'A signing bonus']) await p.getByLabel(name).fill('0')
    await p.getByText('Nothing is counted yet, so the order means nothing.').waitFor()
    await p.getByLabel('Time away').fill('-4')
    await p.getByText('Home more: most').waitFor()
    await p.getByTestId('jobs-firm').getByText(/ is first\. In 400 tests/).waitFor()
    const home = await rows.first().getAttribute('data-code')
    await p.getByLabel('Time away').fill('4')
    await p.waitForFunction((code) => document.querySelector('[data-testid="job-row"]').dataset.code !== code, home)
    assert.equal((await saved()).jobs.weights.away, 4)

    // One job, its mark, and rules that rule it out.
    await p.getByLabel('Find a job').fill('battle management')
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="job-row"]').length === 1)
    await row('1C5X1').getByRole('button', { name: 'Battle Management Operations', exact: true }).click()
    const sheet = p.getByRole('dialog', { name: 'Battle Management Operations' })
    await sheet.getByText('General 55', { exact: true }).waitFor()
    await sheet.getByRole('button', { name: 'Interested' }).click()
    await p.keyboard.press('Escape')
    await row('1C5X1').getByText('Interested').waitFor()
    await row('1C5X1').getByRole('button', { name: 'Battle Management Operations: top choice' }).click()
    await p.getByRole('button', { name: 'Filters' }).click()
    await p.getByLabel('I don’t have a driver’s license').check()
    await p.getByRole('dialog').getByRole('button', { name: 'Show 1 job' }).click()
    await row('1C5X1').getByText('Needs a driver’s license').waitFor()
    await p.getByRole('button', { name: 'Filters (1)' }).click()
    await p.getByLabel('Hide the jobs these rule out').check()
    await p.getByRole('button', { name: 'Show 0 jobs' }).click()
    await p.getByText('No jobs fit.').waitFor()
    await p.getByRole('button', { name: 'Filters (1)' }).click()
    await p.getByLabel('I don’t have a driver’s license').uncheck()
    await p.keyboard.press('Escape')
    await p.getByLabel('Find a job').fill('')

    // Two side by side.
    await rows.nth(0).getByRole('button', { name: /^Compare / }).click()
    await p.getByRole('button', { name: 'Pick one more' }).waitFor()
    await rows.nth(1).getByRole('button', { name: /^Compare / }).click()
    await p.getByRole('button', { name: 'Compare 2 jobs' }).click()
    assert.equal(await p.getByTestId('jobs-side').getByRole('columnheader').count(), 2)
    await p.keyboard.press('Escape')

    // The recruiter's page prints by itself, on one page.
    await p.getByLabel('These are my real scores').check()
    await p.getByRole('button', { name: 'Recruiter page' }).click()
    await p.getByRole('dialog').getByText(/^My ASVAB line scores: Mechanical 99/).waitFor()
    await p.getByLabel('Also the jobs I’m interested in (1)').check()
    await p.evaluate(() => (window.print = () => {}))
    await p.getByRole('button', { name: 'Print or save as PDF' }).click()
    await p.emulateMedia({ media: 'print' })
    assert.ok(await p.locator('.jobs-print').getByText('Aerospace Medical Service').isVisible())
    assert.equal(await p.locator('#root').isVisible(), false)
    const pdf = (await p.pdf({ format: 'Letter' })).toString('latin1')
    assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length, 1, 'one page')
    await p.evaluate(() => window.dispatchEvent(new Event('afterprint')))
    await p.emulateMedia({ media: 'screen' })
    await p.keyboard.press('Escape')
    assert.ok(await p.locator('#root').isVisible())

    // Making a study plan keeps all of it, and so does opening the planner again.
    await tab('Set up a plan').click()
    await p.getByLabel('Fitness test group').selectOption({ label: 'Male, under 25' })
    await p.getByLabel('Push-ups you can do in 1 minute').fill('10')
    await p.getByLabel('Sit-ups you can do in 1 minute').fill('10')
    await p.getByRole('button', { name: 'Make my plan' }).click()
    await tab('Overview').waitFor()
    await p.reload()
    await nav('Air Force', p)
    await tab('Jobs').click()
    await lead.getByText(/including 2 of your 2 top choices/).waitFor()
    const { start, jobs } = await saved()
    assert.ok(start)
    assert.deepEqual(jobs.marks, { '1C5X1': 2, '2T3X1': 2, '4N0X1': 1 })
    assert.equal(jobs.real, true)
    await p.screenshot({ path: `${OUT}/263-jobs.png` })
  } finally {
    await own.close()
  }
})

await step('Air Force jobs (Step 263): on a phone with no signal, nothing sideways', async () => {
  const { own, p, rows, lead, row, fits, saved } = await jobsWindow({ jobs: { marks: { '1C5X1': 2 }, scores: { G: 50 } } }, { viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'allow' })
  try {
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.reload()
    await p.waitForFunction(() => navigator.serviceWorker.controller)
    await own.setOffline(true)
    await p.reload()
    await phoneGo(p, 'Air Force')
    await p.locator('.af-tabs').getByRole('button', { name: 'Jobs' }).click()
    await lead.getByText(/including 0 of your 1 top choice\./).waitFor()
    await fits()
    await p.getByText('What matters to you: set it').click()
    await p.getByLabel('Tech school').fill('-3')
    await p.getByText('Shorter: a lot').waitFor()
    await fits()
    await p.getByLabel('Jobs to show').selectOption('close')
    await row('1C5X1').or(rows.first()).first().waitFor()
    await rows.nth(0).getByRole('button', { name: /^Compare / }).click()
    await rows.nth(1).getByRole('button', { name: /^Compare / }).click()
    await p.getByRole('button', { name: 'Compare 2 jobs' }).click()
    await p.getByTestId('jobs-side').waitFor()
    await fits()
    await p.screenshot({ path: `${OUT}/263-phone-compare.png` })
    await p.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await rows.first().locator('.jobs-name').click()
    await p.getByTestId('job-details').waitFor()
    await fits()
    assert.equal((await saved()).jobs.weights.weeks, -3)
  } finally {
    await own.setOffline(false)
    await own.close()
  }
})

await step('Air Force jobs (Step 263): page 809 of the Heirloom holds the scores, the sliders and the list, with nothing to scroll', async () => {
  const { own, p, rows, lead } = await jobsWindow({ jobs: { marks: { '1C5X1': 2, '2T3X1': 2 }, scores: {} } }, { viewport: { width: 1280, height: 820 } }, 'wealth')
  try {
    await p.evaluate(() => localStorage.setItem('premium-planner:journal-look', 'on'))
    await p.reload()
    await bookPage(809, p)
    await p.getByRole('heading', { name: 'Which job?' }).waitFor()
    const main = p.locator('.main:not(.is-picture)')
    const still = async (what) => {
      let found
      for (let i = 0; i < 20 && (found = await p.evaluate(scrolls)).length; i++) await p.waitForTimeout(100)
      assert.equal(found.length, 0, `${what}: nothing scrolls (${found.slice(0, 4)})`)
      assert.ok(await main.getByTestId('jobs-scores').isVisible(), `${what}: the scores are on the page`)
      assert.ok(await main.getByLabel('Civilian pay later').isVisible(), `${what}: the sliders are on the page`)
      assert.ok(await rows.nth(3).isVisible(), `${what}: the first jobs are on the page`)
    }
    await still('to start with')
    await main.getByRole('button', { name: 'Try those scores' }).click()
    await lead.getByText(/including 2 of your 2 top choices/).waitFor()
    await still('with scores')
    await rows.nth(0).getByRole('button', { name: /^Compare / }).click()
    await rows.nth(1).getByRole('button', { name: /^Compare / }).click()
    await main.getByRole('button', { name: 'Compare 2 jobs' }).click()
    await p.getByRole('dialog', { name: 'Side by side' }).waitFor()
    await p.keyboard.press('Escape')
    await p.setViewportSize({ width: 1600, height: 1000 })
    await still('in a bigger window')
    await p.screenshot({ path: `${OUT}/263-heirloom.png` })
  } finally {
    await own.close()
  }
})

// ---------- Letting Claude use the planner (Step 265) ----------
// Made-up devices that are already signed in and in step with a pretend Drive.
const withClaude = async (work, { claude, look = 'schedule', tasks, ...options } = {}) => {
  const before = { file: fakeDrive.file, files: fakeClaude.files }
  fakeDrive.file = null
  fakeClaude.files = []
  const day = (n) => new Date(Date.UTC(2027, 2, 3 + n)).toISOString().slice(0, 10) // Wednesday, March 3, 2027
  const stamp = '2027-03-01T12:00:00.000Z'
  const task = (id, title, dueDate, more = {}) => ({ id, title, dueDate, notes: 'SECRET note', category: 'personal', createdAt: stamp, updatedAt: stamp, ...more })
  const event = (id, title, date, more = {}) => ({ id, title, date, notes: 'SECRET place', createdAt: stamp, updatedAt: stamp, ...more })
  const data = {
    version: 55, settings: { name: 'Test', backupAuto: false, look, ...(claude === undefined ? {} : { claude: { on: claude } }) }, projects: [],
    tasks: tasks ?? [task('t-read', 'Read two chapters', day(0), { time: '19:00' }), task('t-plants', 'Water the plants', day(0), { repeat: { unit: 'week', interval: 1 } })],
    calendar: { categories: [], events: [event('e-sam', 'Lunch with Sam', day(2), { time: '12:30' }), event('e-pay', 'Payday SECRET', day(1))], googleOff: true },
    notes: [{ id: 'n1', title: 'SECRET', body: 'SECRET', createdAt: stamp, updatedAt: stamp }],
    travel: { trips: [{ id: 'trip1', name: 'Lighthouse cruise', destination: 'SECRET', status: 'booked', startDate: day(20), endDate: day(24), budget: 999, createdAt: stamp, updatedAt: stamp }] },
  }
  const windows = []
  const device = async (more = {}) => {
    const own = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce', serviceWorkers: 'block', timezoneId: 'America/Chicago', ...options, ...more })
    windows.push(own)
    await useFakeGoogle(own)
    await own.addInitScript((d) => {
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('premium-planner:google', JSON.stringify({ token: 'fake-token', expiresAt: Date.UTC(2027, 2, 4), scopes: ['https://www.googleapis.com/auth/drive.appdata'] }))
      localStorage.setItem('premium-planner:sync', JSON.stringify({ enabled: true }))
      localStorage.setItem('premium-planner:data', JSON.stringify(d))
    }, data)
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`claude: ${e.message}`))
    await p.clock.install({ time: new Date('2027-03-03T10:00:00-06:00') })
    await p.goto(URL)
    return p
  }
  const note = (id, more) => fakeClaude.files.push({ id: `claude-file-${++fakeClaude.made}`, name: `claude-note-${id}.json`, createdTime: driveStamp(), content: JSON.stringify({ id, at: '2027-03-03T15:00:00.000Z', day: day(0), ...more }) })
  const names = () => fakeClaude.files.map((f) => f.name).sort()
  const shown = () => JSON.parse(fakeClaude.files.find((f) => f.name === 'claude-window.json')?.content ?? 'null')
  const inDrive = () => JSON.parse(fakeDrive.file?.content ?? '{"tasks":[]}')
  const until = async (p, check, what) => {
    for (let i = 0; i < 90; i++) {
      if (check()) return
      await p.clock.runFor(100)
      await p.waitForTimeout(50)
    }
    throw new Error(`never happened: ${what} (${names()})`)
  }
  try {
    await work({ device, note, names, shown, inDrive, until, day })
  } finally {
    for (const own of windows) await own.close()
    fakeDrive.file = before.file
    fakeClaude.files = before.files
  }
}

await step('Claude (Step 265): shares nothing until it’s switched on; then makes what Claude asked for, lists it with Undo, and switching off takes everything back', async () => {
  await withClaude(async ({ device, note, names, shown, inDrive, until, day }) => {
    const p = await device()
    await until(p, () => inDrive().tasks.length === 2, 'the first upload')
    const asked = fakeClaude.asked
    note('early', { do: 'add-task', what: 'Added the task "Too early"', title: 'Too early', date: day(1) })
    await comeBack(p)
    await p.clock.runFor(5000)
    await p.waitForTimeout(300)
    assert.equal(fakeClaude.asked, asked, 'switched off, it doesn’t even look')
    assert.deepEqual(names(), ['claude-note-early.json'])
    fakeClaude.files = []

    await openSettings('Claude', p)
    const pane = p.getByTestId('settings-pane-claude')
    await pane.getByText('Off. Nothing is shared with Claude.').waitFor()
    await pane.getByText('Nothing yet. Every change is listed here, with Undo.').waitFor()
    await p.screenshot({ path: `${OUT}/265-claude-off.png` })
    await pane.getByRole('switch', { name: 'Let Claude use the planner' }).click()
    await until(p, () => shown()?.tasks.length === 2, 'the window')
    assert.doesNotMatch(JSON.stringify(shown()), /SECRET|amount|"notes"/)
    assert.deepEqual([shown().zone, shown().calendar.events.map((e) => e.title)], ['America/Chicago', ['Lunch with Sam', 'Trip: Lighthouse cruise']])

    note('a1', { do: 'add-event', what: 'Added "Dentist" to the calendar for Tuesday, March 9, 2027 at 3:00 PM', title: 'Dentist', date: day(6), time: '15:00' })
    note('a2', { do: 'finish', what: 'Finished "Water the plants"', item: 't-plants' })
    note('a3', { do: 'move', what: 'Moved "Something gone"', item: 't-gone', date: day(3) })
    await comeBack(p)
    await p.getByTestId('app-toast').getByText('Changes by Claude: 2 done, 1 not done').waitFor()
    await until(p, () => names().join() === 'claude-window.json' && shown().fromClaude.length === 3, 'the notes to be tidied away')
    assert.deepEqual(shown().calendar.events.map((e) => e.title), ['Lunch with Sam', 'Dentist', 'Trip: Lighthouse cruise'])
    assert.deepEqual(inDrive().tasks.filter((t) => t.title === 'Water the plants').map((t) => [t.dueDate, t.completed]), [[day(0), true], [day(7), false]])
    const rows = pane.getByTestId('claude-change')
    assert.equal(await rows.count(), 3)
    await rows.filter({ hasText: 'Not done: Moved "Something gone"' }).getByText('it is no longer in the planner').waitFor()
    assert.equal(await rows.filter({ hasText: 'Something gone' }).getByRole('button').count(), 0)
    await p.screenshot({ path: `${OUT}/265-claude-changes.png` })
    await rows.filter({ hasText: 'plants' }).getByRole('button', { name: /^Undo/ }).click()
    await rows.filter({ hasText: 'plants' }).getByText('· undone').waitFor()
    await until(p, () => inDrive().tasks.filter((t) => t.title === 'Water the plants').length === 1 && shown().tasks.every((t) => !t.completed), 'the undo')
    // And after opening the planner again, everything is still there.
    await p.reload()
    await openSettings('Claude', p)
    assert.equal(await rows.count(), 3)
    await rows.filter({ hasText: 'Dentist' }).getByRole('button', { name: /^Undo/ }).click()
    await until(p, () => inDrive().calendar.events.every((e) => e.title !== 'Dentist'), 'undoing after a reload')

    note('late', { do: 'add-task', what: 'Added the task "Too late"', title: 'Too late', date: day(1) })
    await pane.getByRole('switch', { name: 'Let Claude use the planner' }).click()
    await until(p, () => names().length === 0, 'an empty folder')
    assert.ok(inDrive().tasks.every((t) => t.title !== 'Too late'))
  })
})

await step('Claude (Step 265): two devices opened together make a change once, and switching off on one stops the other', async () => {
  await withClaude(async ({ device, note, names, shown, inDrive, until, day }) => {
    const a = await device()
    await until(a, () => shown()?.tasks.length === 2, 'the first device')
    const asked = fakeClaude.asked
    const b = await device()
    await until(b, () => fakeClaude.asked > asked, 'the second device')
    note('a1', { do: 'add-task', what: 'Added the task "Buy stamps"', title: 'Buy stamps', date: day(2) })
    note('a2', { do: 'finish', what: 'Finished "Water the plants"', item: 't-plants' })
    await Promise.all([comeBack(a), comeBack(b)])
    const settled = (d) => d.tasks.filter((t) => t.title === 'Buy stamps').length === 1 && d.tasks.filter((t) => t.title === 'Water the plants').length === 2
    await until(a, () => names().length === 1 && settled(inDrive()), 'one of each')
    for (const p of [b, a, b]) {
      await comeBack(p)
      await p.clock.runFor(4000)
      await p.waitForTimeout(300)
      assert.ok(settled(await p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))), 'one of each on both devices')
    }
    assert.ok(settled(inDrive()))
    await openSettings('Claude', b)
    await b.getByTestId('settings-pane-claude').getByRole('switch').click()
    await until(b, () => names().length === 0 && inDrive().settings.claude.on === false, 'switched off')
    await comeBack(a)
    await a.clock.runFor(4000)
    await a.waitForTimeout(400)
    assert.deepEqual(names(), [], 'the first device doesn’t put it back')
  }, { claude: true })
})

await step('Claude (Step 265): fits a phone and its page of the Heirloom, and needs sync', async () => {
  const phone = withClaude(async ({ device, until, shown }) => {
    const p = await device({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    await until(p, () => shown(), 'the window')
    await p.evaluate(() => localStorage.setItem('premium-planner:sync', '{}'))
    await p.reload()
    await phoneGo(p, 'Settings')
    await p.getByTestId('settings-section').filter({ hasText: 'Claude' }).first().click()
    const pane = p.getByTestId('settings-pane-claude')
    await pane.getByRole('switch').waitFor() // it's on, so it can still be switched off
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways')
    await p.screenshot({ path: `${OUT}/265-claude-phone.png` })
    await pane.getByRole('switch').click()
    await pane.getByText('Off. Turn on sync first, under Devices & sync.').waitFor()
    assert.equal(await pane.getByRole('switch').count(), 0)
  }, { claude: true })
  await phone
  await withClaude(async ({ device, until, shown, note, names, day }) => {
    for (let i = 0; i < 12; i++) note(`m${i}`, { do: 'add-task', what: `Added the task "Made-up task number ${i}" for Friday, March 5, 2027 at 3:00 PM`, title: `Made-up task number ${i}`, date: day(2), time: '15:00' })
    const p = await device()
    await p.evaluate(() => localStorage.setItem('premium-planner:journal-look', 'on'))
    await until(p, () => shown()?.fromClaude.length === 12 && names().length === 1, 'twelve changes')
    await p.reload()
    await openBook(p)
    await openSettings('Claude', p)
    await p.locator('.main:not(.is-picture)').getByTestId('claude-switch').waitFor()
    let found
    for (let i = 0; i < 20 && (found = await p.evaluate(scrolls)).length; i++) await p.waitForTimeout(100)
    await p.screenshot({ path: `${OUT}/265-heirloom.png` })
    assert.equal(found.length, 0, `nothing scrolls (${found.slice(0, 4)})`)
  }, { claude: true, look: 'wealth' })
})

// JARVIS (Step 268), with a pretend voice and a pretend microphone: what is said is kept in window.said, and
// window.hear(text) is someone talking. `onDevice` is what the browser answers about doing it on the device.
const withJarvis = async (work, { onDevice = 'unavailable', jarvis, journal = false, look = 'wealth', reducedMotion = 'reduce', at = '10:00', open = '', tapped = true, more = {}, before = null, ...options } = {}) => {
  const own = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion, serviceWorkers: 'block', timezoneId: 'America/Chicago', ...options })
  await before?.(own)
  await own.addInitScript(
    ({ onDevice, jarvis, journal, look, more, tapped }) => {
      const voices = [['Google UK English Male', 'en-GB', false], ['Daniel', 'en-GB', true], ['Samantha', 'en-US', true]].map(([name, lang, localService]) => ({ name, lang, localService, voiceURI: name }))
      window.said = []
      window.slow = false
      // (Playwright's own commands count as a tap.)
      Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: tapped } })
      const engine = new EventTarget()
      let now = null
      Object.assign(engine, {
        getVoices: () => voices,
        speak(u) {
          if (!u.text) return
          window.said.push({ text: u.text, voice: u.voice.name, rate: u.rate, pitch: u.pitch })
          now = u
          u.onstart()
          if (!window.slow) Promise.resolve().then(() => now === u && u.onend())
        },
        cancel() {
          const was = now
          now = null
          was?.onerror({ error: 'canceled' })
        },
      })
      Object.defineProperty(window, 'speechSynthesis', { value: engine })
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text
        }
      }
      window.ears = []
      window.SpeechRecognition = class {
        static available = async () => onDevice
        static install = async () => true
        start() {
          window.ears.push({ here: this.processLocally === true })
          window.hear = (text) => {
            this.onresult({ results: [[{ transcript: text }]] })
            this.onend()
          }
          window.earsFail = (error) => {
            this.onerror({ error })
            this.onend()
          }
        }
        stop() {
          this.onend()
        }
        abort() {
          this.onend()
        }
      }
      // Step 273: a microphone that hears what window.play is given. window.mics has each time it was opened.
      window.mics = []
      navigator.mediaDevices.getUserMedia = async () => {
        const audio = new AudioContext()
        const out = audio.createMediaStreamDestination()
        const mic = { on: true, audio, out }
        const [track] = out.stream.getTracks()
        const stop = track.stop.bind(track)
        track.stop = () => {
          mic.on = false
          stop()
        }
        window.mics.push(mic)
        return out.stream
      }
      window.play = async (wav) => {
        const mic = window.mics.findLast((m) => m.on)
        if (!mic) return false
        const from = mic.audio.createBufferSource()
        from.buffer = await mic.audio.decodeAudioData(Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer)
        from.connect(mic.out)
        from.start()
        return new Promise((done) => (from.onended = () => done(true)))
      }
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      if (jarvis) localStorage.setItem('premium-planner:jarvis', JSON.stringify({ nudge: 'off', wit: 'proper', ...jarvis }))
      if (journal) localStorage.setItem('premium-planner:journal-look', 'on')
      const stamp = '2027-03-01T12:00:00.000Z'
      const made = { createdAt: stamp, updatedAt: stamp }
      localStorage.setItem(
        'premium-planner:data',
        JSON.stringify({
          version: 55,
          settings: { name: 'Test', backupAuto: false, look },
          projects: [{ id: 'p1', name: 'Paint the shed', color: '#3b8a3f', ...made }, { id: 'p2', name: 'Paint the fence', color: '#2f6fd0', ...made }],
          tasks: [
            { id: 't1', title: 'Water the plants', dueDate: '2027-03-03', category: 'personal', ...made },
            { id: 't2', title: 'Pay Pat $40', dueDate: '2027-03-03', time: '19:00', category: 'personal', ...made },
          ],
          calendar: { categories: [], events: [{ id: 'e1', title: 'Haircut', date: '2027-03-03', time: '11:30', ...made }], googleOff: true },
          ...more,
        }),
      )
    },
    { onDevice, jarvis, journal, look, more, tapped },
  )
  try {
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`jarvis: ${e.message}`))
    await p.clock.setFixedTime(new Date(`2027-03-03T${at}:00-06:00`))
    await p.goto(`${URL}${open}`)
    const window_ = p.getByTestId('jarvis')
    const is = (phase) => p.locator(`[data-testid="jarvis"][data-phase="${phase}"]`).waitFor()
    const type = async (text) => {
      await window_.getByRole('textbox').fill(text)
      await window_.getByRole('textbox').press('Enter')
    }
    const said = () => p.evaluate(() => window.said.map((s) => s.text))
    const gone = () => window_.waitFor({ state: 'detached' })
    await work({ p, jarvis: window_, is, type, said, gone, wake: () => p.getByRole('button', { name: 'Wake JARVIS' }).click(), h1: (name) => p.getByRole('heading', { level: 1, name }).waitFor() })
  } finally {
    await own.close()
  }
}
const planOf = (p) => p.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:data'))

await step('JARVIS (Step 268): J wakes it; it says what’s next in the picked voice, opens pages, asks when it could be several, and changes nothing', async () => {
  await withJarvis(async ({ p, jarvis, is, type, said, gone, wake, h1 }) => {
    await p.locator('.sidenav').waitFor()
    const before = await planOf(p)
    await p.keyboard.press('j')
    await is('ready')
    assert.equal(await jarvis.getByRole('textbox').evaluate((el) => el === document.activeElement), true, 'ready to type')
    await jarvis.getByTestId('jarvis-try').getByRole('button', { name: 'What’s next?' }).click()
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    assert.deepEqual(await said(), ['Next is Haircut, at 11:30 AM, Sir.', 'That leaves you 1 hour and 30 minutes.'])
    assert.deepEqual(await p.evaluate(() => window.said[0]), { text: 'Next is Haircut, at 11:30 AM, Sir.', voice: 'Google UK English Male', rate: 1.1, pitch: 0.8 })
    assert.deepEqual((await jarvis.getByTestId('jarvis-panel').locator('li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')), ['Haircut 11:30 AM', 'Pay Pat $40 7:00 PM', 'Water the plants today'])
    assert.equal(await jarvis.locator('.jv-say span:not(.is-lit)').count(), 0, 'every word was reached')
    await p.screenshot({ path: `${OUT}/268-jarvis.png` })
    // Something it can't do: it says so, and offers a search.
    await type('juggle')
    await jarvis.getByRole('button', { name: 'Search for “juggle”' }).waitFor()
    // Two projects start with Paint: one question, then the one you pick.
    await type('open paint')
    await jarvis.getByRole('button', { name: 'Paint the fence' }).click()
    await gone()
    await h1(/Paint the fence/)
    // The keys of the page rest while it's open, and Escape closes it, back to where you were.
    await wake()
    await is('ready')
    await jarvis.getByRole('textbox').blur()
    await p.keyboard.press('n')
    assert.equal(await p.getByRole('menu').count(), 0)
    await p.keyboard.press('Escape')
    await gone()
    assert.equal(await p.getByRole('button', { name: 'Wake JARVIS' }).evaluate((el) => el === document.activeElement), true)
    await wake()
    await is('ready')
    await type('Jarvis, open my budget please')
    await gone()
    await h1(/Budget/)
    await wake()
    await is('ready')
    await type('find plants')
    await gone()
    await p.getByText('Water the plants').first().waitFor()
    await wake()
    await is('ready')
    await type('thank you')
    await gone()
    assert.equal((await said()).at(-1), 'You are most welcome, Sir.')
    assert.equal(await planOf(p), before, 'nothing in the planner changed')
  })
})

await step('JARVIS (Step 268): the microphone stays off until you say yes, after it says where your voice goes; talking over it stops it', async () => {
  await withJarvis(async ({ p, jarvis, is, said, gone, wake, h1 }) => {
    const heard = () => p.evaluate(() => window.ears)
    const sphere = jarvis.locator('.jv-sphere')
    await wake()
    await is('ready')
    await sphere.click()
    await jarvis.getByTestId('jarvis-ears').getByText('this browser sends what you say to its maker').waitFor()
    assert.deepEqual(await heard(), [], 'nothing listens yet')
    await jarvis.getByRole('button', { name: 'I’ll type' }).click()
    assert.equal(await jarvis.getByTestId('jarvis-ears').count(), 0)
    await sphere.click()
    await jarvis.getByRole('button', { name: 'Turn on the microphone' }).click()
    await is('listening')
    assert.deepEqual(await heard(), [{ here: false }])
    await p.evaluate(() => (window.slow = true))
    await p.evaluate(() => window.hear("what's next"))
    await is('speaking')
    await sphere.click() // stops it mid-sentence
    await is('ready')
    assert.equal((await said()).length, 1)
    await p.evaluate(() => (window.slow = false))
    await sphere.click()
    await is('listening')
    await p.evaluate(() => window.hear('open notes'))
    await gone()
    await h1(/Notes/)
    // From now on it listens as soon as it's woken; leaving the page ends that at once.
    await wake()
    await is('listening')
    await p.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await is('ready')
    await sphere.click()
    await is('listening')
    await p.evaluate(() => window.earsFail('not-allowed'))
    await jarvis.getByText('The microphone is blocked for this page.').waitFor()
    await p.keyboard.press('Escape')
    await gone()
    await wake()
    await is('ready') // not tried by itself again
  })
  await withJarvis(async ({ p, jarvis, is, wake }) => {
    await wake()
    await is('ready')
    await jarvis.locator('.jv-sphere').click()
    await jarvis.getByTestId('jarvis-ears').getByText('on this device, so what you say isn’t sent anywhere').waitFor()
    await jarvis.getByRole('button', { name: 'Turn on the microphone' }).click()
    await is('listening')
    assert.deepEqual(await p.evaluate(() => window.ears), [{ here: true }])
    // It turns out it can't: it asks again, rather than sending your voice out.
    await p.evaluate(() => window.earsFail('service-not-allowed'))
    await jarvis.getByTestId('jarvis-ears').getByText('sends what you say to its maker').waitFor()
    assert.equal(await p.evaluate(() => window.ears.length), 1)
  }, { onDevice: 'downloadable' })
})

await step('JARVIS (Step 268): Settings choose how it looks, sounds and what it calls you, and can hide it', async () => {
  await withJarvis(async ({ p, jarvis, is, type, said, gone, wake }) => {
    await wake()
    await is('ready')
    await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
    await gone()
    const pane = p.getByTestId('settings-pane-jarvis')
    await pane.getByText('This voice is made online').waitFor()
    await pane.getByLabel('Voice', { exact: true }).selectOption({ label: 'Daniel (British man · no internet needed)' })
    await pane.getByText('This voice is on your device, so nothing it says is sent anywhere.').waitFor()
    await pane.getByText('Mind', { exact: true }).click()
    await pane.getByText('Ice blue', { exact: true }).click()
    await pane.getByLabel('What it calls you').selectOption('By name')
    await pane.getByRole('button', { name: 'Test' }).click()
    await p.waitForFunction(() => window.said.length === 2)
    assert.deepEqual(await p.evaluate(() => window.said.map((s) => [s.text, s.voice])), [['Good day, Test.', 'Daniel'], ['Everything is in order, and I am at your service.', 'Daniel']])
    await p.screenshot({ path: `${OUT}/268-settings.png` })
    await p.reload()
    await wake()
    await is('ready')
    assert.match(await jarvis.getAttribute('class'), /is-ice/)
    await p.keyboard.press('Escape')
    await gone()
    // Without its voice the answers are only shown.
    await openSettings('JARVIS', p)
    await pane.getByRole('switch', { name: 'Speak out loud' }).click()
    await wake()
    await is('ready')
    await type('what day is it')
    await jarvis.getByText('It is Wednesday, March 3, Test.').waitFor()
    await is('ready')
    assert.deepEqual(await said(), [])
    await p.keyboard.press('Escape')
    await gone()
    await pane.getByRole('switch', { name: 'JARVIS button' }).click()
    assert.equal(await p.getByRole('button', { name: 'Wake JARVIS' }).count(), 0)
    await pane.getByRole('heading', { name: 'JARVIS button' }).click()
    await p.keyboard.press('j')
    assert.equal(await jarvis.count(), 0)
  })
})

await step('JARVIS (Step 268): on a phone it’s one tap from every page, fits, and Back closes it; in the Heirloom it sits at the foot of the book', async () => {
  const phone = withJarvis(async ({ p, jarvis, is, type, gone, wake }) => {
    await phoneGo(p, 'Notes')
    const button = await p.getByRole('button', { name: 'Wake JARVIS' }).boundingBox()
    const bar = await p.locator('.tab-bar').boundingBox()
    assert.ok(button.width >= 44 && button.y + button.height <= bar.y, 'big enough to tap, and clear of the bottom bar')
    await wake()
    await is('ready')
    await type('what is next')
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    const fits = await p.evaluate(() => {
      const box = document.querySelector('.jv-type').getBoundingClientRect()
      return document.documentElement.scrollWidth <= innerWidth && box.bottom <= innerHeight && document.querySelector('.jv-sphere').getBoundingClientRect().height > 100
    })
    assert.ok(fits)
    await p.screenshot({ path: `${OUT}/268-phone.png` })
    await p.goBack()
    await gone()
    await p.locator('.top-title').getByText('Planner').waitFor() // still on Notes, not a page further back
  }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, look: 'schedule' })
  const book = withJarvis(async ({ p, jarvis, is, type, gone }) => {
    await openBook(p)
    await p.locator('.hb-tools').getByRole('button', { name: 'Wake JARVIS' }).click()
    await is('ready')
    await type('open settings')
    await gone()
    await p.locator('.main:not(.is-picture)').getByRole('heading', { name: 'Settings', level: 1 }).waitFor()
    await openSettings('JARVIS', p)
    await p.locator('.main:not(.is-picture)').getByTestId('jarvis-on').waitFor()
    let found
    for (let i = 0; i < 20 && (found = await p.evaluate(scrolls)).length; i++) await p.waitForTimeout(100)
    await p.screenshot({ path: `${OUT}/268-heirloom.png` })
    assert.equal(found.length, 0, `nothing scrolls (${found.slice(0, 4)})`)
    assert.equal(await jarvis.count(), 0)
    const foot = await p.evaluate(() => [...document.querySelectorAll('.hb-tools > *, .hb-ribbon')].filter((el) => el.checkVisibility()).every((el) => el.getBoundingClientRect().right <= innerWidth && el.getBoundingClientRect().left >= 0))
    assert.ok(foot, 'the foot of the book still fits')
  }, { journal: true })
  await Promise.all([phone, book])
  // With movement on, it wakes and closes too.
  await withJarvis(async ({ p, is, gone, wake }) => {
    await wake()
    await is('ready')
    await p.keyboard.press('Escape')
    await gone()
  }, { reducedMotion: 'no-preference' })
})

const DAY = {
  tasks: [
    { id: 't1', title: 'Water the plants', dueDate: '2027-03-03', category: 'personal', repeat: { unit: 'week', interval: 1 } },
    { id: 't2', title: 'Laundry', dueDate: '2027-03-03', category: 'personal' },
    { id: 't3', title: 'Return library books', dueDate: '2027-03-01', category: 'personal' },
    { id: 't4', title: 'Call the vet', dueDate: '2027-03-03', category: 'personal', completed: true, completedAt: '2027-03-03T18:00:00.000Z', closedOn: '2027-03-03' },
    { id: 't5', title: 'Gym', dueDate: '2027-03-04', time: '09:00', category: 'personal' },
  ].map((t) => ({ ...t, createdAt: '2027-03-01T12:00:00.000Z', updatedAt: '2027-03-01T12:00:00.000Z' })),
  bills: [{ id: 'b1', name: 'Rent', amount: 1200, dueDate: '2027-03-03', createdAt: '2027-03-01T12:00:00.000Z', updatedAt: '2027-03-01T12:00:00.000Z' }],
  habits: [{ id: 'h1', name: 'Read', period: 'day', target: 1, log: {}, createdAt: '2027-03-01T12:00:00.000Z' }],
}

await step('JARVIS (Step 269): “Good morning” tells the day, late things first, with the list beside it; Settings choose the parts', async () => {
  await withJarvis(async ({ p, jarvis, is, type, said, gone, wake }) => {
    await wake()
    await is('ready')
    const before = await planOf(p)
    await jarvis.getByTestId('jarvis-try').getByRole('button', { name: 'Good morning' }).click()
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    assert.deepEqual(await said(), ['Good morning, Sir.', 'It is Wednesday, March 3.', 'Return library books is late.', 'You have 3 things today, starting with Haircut at 11:30 AM.', 'At any time: Water the plants and Laundry.', 'Rent is due today.', 'Habits for today: Read.'])
    assert.deepEqual(await jarvis.getByTestId('jarvis-panel').locator('h2').allTextContents(), ['Late', 'Today', 'Money', 'Habits'])
    assert.match(await jarvis.getByTestId('jarvis-panel').innerText(), /Rent\s+today · \$1,200\.00/, 'amounts are only shown')
    await p.screenshot({ path: `${OUT}/269-morning.png` })
    // Part of the way through, only the sentence it's at shows, with its part of the list lit.
    await p.evaluate(() => (window.slow = true))
    await type('good morning')
    await is('speaking')
    assert.equal(await jarvis.getByTestId('jarvis-says').innerText().then((t) => t.trim()), 'Good morning, Sir.')
    await p.keyboard.press('Escape')
    await gone()
    await p.evaluate(() => {
      window.slow = false
      window.said = []
    })
    assert.equal(await planOf(p), before, 'nothing in the planner changed')
    await openSettings('JARVIS', p)
    for (const part of ['Bills and payday', 'Habits']) await p.getByTestId('jarvis-parts').getByText(part, { exact: true }).click()
    await wake()
    await is('ready')
    await type('brief me')
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    assert.equal((await said()).length, 5)
    assert.deepEqual(await jarvis.getByTestId('jarvis-panel').locator('h2').allTextContents(), ['Late', 'Today'])
  }, { more: DAY })
  // From the morning reminder: a browser won't let a page speak before it's tapped, so it asks for one tap.
  await withJarvis(async ({ p, jarvis, is, said }) => {
    await jarvis.waitFor()
    await is('ready')
    assert.deepEqual(await said(), [])
    await p.screenshot({ path: `${OUT}/269-reminder.png` })
    await jarvis.getByRole('button', { name: 'Hear your briefing' }).click()
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    assert.equal((await said())[0], 'Good morning, Sir.')
  }, { more: DAY, open: '?open=morning', tapped: false, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await withJarvis(async ({ p, jarvis, h1 }) => {
    await h1(/Today|March 3|Good/)
    await p.waitForTimeout(200)
    assert.equal(await jarvis.count(), 0, 'switched off, it only opens Today')
  }, { more: DAY, open: '?open=morning', jarvis: { morning: false } })
})

await step('JARVIS (Step 269): “Wrap up my day” offers to move what’s left, moves it only on a yes, and undoes it', async () => {
  await withJarvis(async ({ p, jarvis, is, type, said, gone, wake }) => {
    const dates = async () => Object.fromEntries(JSON.parse(await planOf(p)).tasks.map((t) => [t.title, t.dueDate.slice(5)]))
    const start = { 'Water the plants': '03-03', Laundry: '03-03', 'Return library books': '03-01', 'Call the vet': '03-03', Gym: '03-04' }
    const until = async (want) => {
      for (let i = 0; i < 40 && JSON.stringify(await dates()) !== JSON.stringify(want); i++) await p.waitForTimeout(50)
      assert.deepEqual(await dates(), want)
    }
    await wake()
    await is('ready')
    await jarvis.getByTestId('jarvis-try').getByRole('button', { name: 'Wrap up my day' }).click()
    await jarvis.getByRole('button', { name: 'Move to tomorrow' }).waitFor()
    await is('ready')
    assert.deepEqual(await said(), ['Good evening, Sir.', 'You finished Call the vet today.', 'Habits still open: Read.', 'Tomorrow starts with Gym at 9 AM.', '3 tasks are left: Return library books, Water the plants and Laundry.', 'Shall I move the 2 that don’t repeat to tomorrow?'])
    await p.screenshot({ path: `${OUT}/269-evening.png` })
    // Anything but a yes leaves them, and the offer is gone.
    await jarvis.getByRole('button', { name: 'Leave them' }).click()
    await jarvis.getByTestId('jarvis-says').getByText('stay').waitFor()
    await is('ready')
    assert.deepEqual((await said()).slice(-2), ['Very good, Sir.', 'They stay where they are.'])
    await type('yes')
    await jarvis.getByRole('button', { name: 'Search for “yes”' }).waitFor()
    assert.deepEqual(await dates(), start)
    await type('wrap up my day')
    await jarvis.getByRole('button', { name: 'Move to tomorrow' }).waitFor()
    await is('ready')
    await type('yes please')
    await jarvis.getByRole('button', { name: 'Undo' }).waitFor()
    const moved = { ...start, Laundry: '03-04', 'Return library books': '03-04' }
    await until(moved)
    // It can still be undone after it's closed and opened again.
    await is('ready')
    await p.keyboard.press('Escape')
    await gone()
    await wake()
    await is('ready')
    await type('undo that')
    await until(start)
    await is('ready')
    assert.deepEqual((await said()).slice(-2), ['As you were, Sir.', 'Return library books and Laundry are back where they were.'])
    await type('undo that')
    await is('ready')
    assert.equal((await said()).at(-1), 'There is nothing of mine to undo, Sir.')
    assert.deepEqual(await dates(), start)
  }, { more: DAY, at: '20:00' })
})

// Step 270: more of a made-up day, with a study plan, dinner and a grocery list.
const DUTIES = {
  ...DAY,
  airforce: { start: '2027-03-02', test: '2027-07-01' },
  recipes: {
    items: [{ id: 'r1', name: 'Lasagna', section: 'dinner', ingredients: ['1 lb ground beef', '12 noodles'], steps: ['Boil the noodles.', 'Layer it and bake.'], totalMin: 75, createdAt: '2027-03-01T12:00:00.000Z', updatedAt: '2027-03-01T12:00:00.000Z' }],
    plan: { wed: { dinner: { recipeId: 'r1', text: '' } } },
    grocery: [],
  },
}

await step('JARVIS (Step 270): adds, moves and finishes by what you say, follows “make it 7”, and undoes each', async () => {
  await withJarvis(async ({ p, jarvis, is, type, said, gone, wake }) => {
    const tasks = async () => JSON.parse(await planOf(p)).tasks
    const find = async (title) => (await tasks()).find((t) => t.title === title)
    const until = async (title, want) => {
      for (let i = 0; i < 40; i++) {
        const t = await find(title)
        if (want === null ? !t : t && Object.entries(want).every(([k, v]) => t[k] === v)) return
        await p.waitForTimeout(50)
      }
      assert.fail(`${title}: ${JSON.stringify(await find(title))}`)
    }
    const says = (text) => jarvis.getByTestId('jarvis-says').filter({ hasText: text }).waitFor()
    await wake()
    await is('ready')
    // (What the planner fills in by itself the first time it saves doesn't count.)
    const now = async () => (await tasks()).map(({ id, title, dueDate, time, completed }) => [id, title, dueDate, time ?? null, Boolean(completed)]).sort()
    const start = await now()
    await type('Add dentist Tuesday at 3')
    await says('Dentist is on your list for Tuesday at 3 PM, Sir.')
    await until('Dentist', { dueDate: '2027-03-09', time: '15:00' })
    await type('make it 4')
    await until('Dentist', { time: '16:00' })
    await p.screenshot({ path: `${OUT}/270-add.png` })
    await jarvis.getByRole('button', { name: 'Undo', exact: true }).click()
    await says('Dentist is back on Tuesday at 3 PM.')
    await until('Dentist', { time: '15:00' })
    await type('undo that')
    await until('Dentist', null)
    // A question with buttons: a tap answers it.
    await type('add oil change next Friday')
    await jarvis.getByRole('button', { name: 'Friday, March 12' }).click()
    await until('Oil change', { dueDate: '2027-03-12' })
    await type('undo that')
    await until('Oil change', null)
    await type('I finished the laundry')
    await until('Laundry', { completed: true })
    // Undo still works after it was closed.
    await is('ready')
    await p.keyboard.press('Escape')
    await gone()
    await wake()
    await is('ready')
    await type('undo that')
    await until('Laundry', { completed: false })
    assert.deepEqual(await now(), start, 'everything is as it was')
    await type('I spent 20 dollars on lunch')
    await says(/Shall I save it|Which category is Lunch/)
    assert.deepEqual(await now(), start)
    assert.ok((await said()).every((s) => !/\$/.test(s)), 'no amount was said')
    await type('what can you do?')
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    assert.deepEqual(await jarvis.getByTestId('jarvis-panel').locator('h2').allTextContents(), ['Any time', 'Planner', 'Money', 'Air Force', 'Life'])
    await p.screenshot({ path: `${OUT}/270-help.png` })
  }, { more: DUTIES })
})

await step('JARVIS (Step 270): today’s study, a chapter’s score, and today’s workout opened on the Air Force page', async () => {
  await withJarvis(async ({ p, jarvis, is, type, gone, wake, h1 }) => {
    const force = async () => JSON.parse(await planOf(p)).airforce
    const says = (text) => jarvis.getByTestId('jarvis-says').filter({ hasText: text }).waitFor()
    await wake()
    await is('ready')
    await jarvis.getByTestId('jarvis-try').getByRole('button', { name: 'What am I studying today?' }).click()
    await jarvis.getByTestId('jarvis-panel').getByText('Today’s orders').waitFor()
    await is('ready')
    await p.screenshot({ path: `${OUT}/270-study.png` })
    await type('I finished chapter 5')
    await says('How many of its 45 questions did you get right?')
    await type('40')
    await says('40 of 45, which is 89 percent')
    for (let i = 0; i < 40 && !(await force()).items?.ch05?.done; i++) await p.waitForTimeout(50)
    assert.deepEqual((({ done, right, total }) => ({ done, right, total }))((await force()).items.ch05), { done: '2027-03-03', right: 40, total: 45 })
    await type('open today’s workout')
    await gone()
    await h1('Air Force')
    await p.getByRole('dialog').getByRole('button', { name: /Start the timer|Start timer|Timer/ }).first().waitFor()
    await p.screenshot({ path: `${OUT}/270-workout.png` })
  }, { more: { ...DUTIES, airforce: { start: '2027-03-02', test: '2027-07-01', days: { '2027-03-03': { workout: true } } } } })
})

await step('JARVIS (Step 270): dinner, a recipe read step by step, and groceries, on a phone and in the book', async () => {
  const kitchen = async ({ p, jarvis, is, type, wake }, name) => {
    const says = (text) => jarvis.getByTestId('jarvis-says').filter({ hasText: text }).waitFor()
    if (name === 'book') {
      await openBook(p)
      await p.locator('.hb-tools').getByRole('button', { name: 'Wake JARVIS' }).click()
    } else await wake()
    await is('ready')
    await type('What’s for dinner?')
    await says('Dinner tonight is Lasagna')
    await jarvis.getByRole('button', { name: 'Read me the recipe' }).click()
    await says('Lasagna: 2 ingredients and 2 steps')
    await jarvis.getByRole('button', { name: 'First step' }).click()
    await says('Boil the noodles.')
    await is('ready')
    await p.screenshot({ path: `${OUT}/270-${name}.png` })
    await type('next')
    await says('Layer it and bake.')
    await type('add milk and eggs to my groceries')
    await says('Milk and Eggs are on your grocery list')
    const list = async () => (JSON.parse(await planOf(p)).recipes.grocery ?? []).map((g) => g.text)
    for (let i = 0; i < 40 && (await list()).length < 2; i++) await p.waitForTimeout(50)
    assert.deepEqual(await list(), ['Milk', 'Eggs'])
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }
  await Promise.all([
    withJarvis((t) => kitchen(t, 'phone'), { more: DUTIES, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    withJarvis((t) => kitchen(t, 'book'), { more: DUTIES, journal: true, viewport: { width: 1180, height: 820 } }),
  ])
})

const MONEY = {
  settings: { name: 'Test', backupAuto: false, look: 'wealth', moneySource: 'app' },
  budget: {
    categories: [{ id: 'home', name: 'Housing', group: 'fixed' }, { id: 'food', name: 'Groceries', group: 'variable' }, { id: 'dining', name: 'Dining', group: 'variable' }],
    plans: { '2027-03': { home: 1200, food: 400, dining: 100 } },
    transactions: [
      { id: 'm1', date: '2027-03-02', description: 'Joe’s Diner', category: 'Dining', type: 'expense', amount: -60, account: 'Gold Card', origin: 'manual' },
      { id: 'm2', date: '2027-03-02', description: 'Corner Market', category: 'Groceries', type: 'expense', amount: -80, account: 'Blue Card', origin: 'manual' },
    ],
    accounts: { list: [['c', 'Checking', 'cash', 1500], ['b', 'Blue Card', 'cards', 200], ['g', 'Gold Card', 'cards', 350]].map(([id, name, group, balance]) => ({ id, name, group, balance, updatedOn: '2027-03-01', start: { amount: balance, date: '2027-03-01' } })) },
    moneyPlans: { goals: [{ id: 'trip', name: 'Beach Trip', target: 1000, saved: 250, monthly: 100 }], debt: { loans: [] }, rotation: { 3: 'Gold Card' } },
  },
  cardRewards: { cards: { 'blue card': { rates: { groceries: 3, other: 1 } }, 'gold card': { rates: { dining: 4, other: 1.5 } } } },
  bills: [{ id: 'rent', name: 'Rent', amount: 1200, dueDate: '2027-03-05', repeat: { unit: 'month', interval: 1 }, budgetCategory: 'home', payments: [] }],
  paychecks: { months: { '2027-03': { checks: [{ name: 'Paycheck 1', projected: 900, date: '2027-03-12', lines: [{ name: 'Rent', amount: 600 }] }] } } },
}

await step('JARVIS (Step 271): spending is filled in, asked about, saved after a yes and undone; a bill the same way', async () => {
  await withJarvis(async ({ p, jarvis, is, type, said, wake }) => {
    const data = async () => JSON.parse(await planOf(p))
    const until = async (what, want) => {
      let got
      for (let i = 0; i < 60; i++) if (JSON.stringify((got = what(await data()))) === JSON.stringify(want)) return
      else await p.waitForTimeout(50)
      assert.deepEqual(got, want)
    }
    const spent = (d) => d.budget.transactions.map((t) => [t.description, t.amount])
    const says = (text) => jarvis.getByTestId('jarvis-says').filter({ hasText: text }).waitFor()
    await wake()
    await is('ready')
    const first = spent(await data())
    await type('I spent $14 at joes diner')
    await says('$14.00: Joe’s Diner, under Dining, from Gold Card')
    await jarvis.getByRole('button', { name: 'Save it', exact: true }).waitFor()
    await is('ready')
    await p.screenshot({ path: `${OUT}/271-spend.png` })
    assert.deepEqual(spent(await data()), first, 'nothing is saved before a yes')
    await type('make it 15')
    await says('$15.00')
    await jarvis.getByRole('button', { name: 'Save it', exact: true }).click()
    await says('That leaves $25.00 in Dining')
    await until(spent, [...first, ['Joe’s Diner', -15]])
    await type('undo that')
    await says('off your transactions')
    await until(spent, first)
    await type('I paid the rent')
    await says('Shall I mark Rent paid, $1,200.00')
    await type('yes')
    await says('Rent is paid')
    await until((d) => [d.bills[0].dueDate, d.bills[0].payments.length, spent(d).length], ['2027-04-05', 1, 3])
    await jarvis.getByRole('button', { name: 'Undo' }).click()
    await until((d) => [d.bills[0].dueDate, d.bills[0].payments.length, spent(d).length], ['2027-03-05', 0, 2])
    assert.doesNotMatch((await said()).join(' '), /\$|\d\d|an amount/, 'no amount was said')
  }, { more: MONEY })
})

await step('JARVIS (Step 271): money amounts are shown and silent until “Say the amounts”, or the setting', async () => {
  await withJarvis(async ({ p, jarvis, is, type, said, wake }) => {
    const says = (text) => jarvis.getByTestId('jarvis-says').filter({ hasText: text }).waitFor()
    const heard = async () => (await said()).slice()
    await wake()
    await is('ready')
    await type('How much is left to eat out?')
    await says('Dining has $40.00 left of $100.00')
    await is('ready')
    assert.deepEqual(await heard(), ['Dining still has money left, Sir.'])
    assert.equal(await jarvis.locator('.jv-say span:not(.is-lit)').count(), 0, 'every word shown is lit')
    await p.screenshot({ path: `${OUT}/271-left.png` })
    await jarvis.getByRole('button', { name: 'Say the amounts' }).click()
    await p.waitForFunction(() => window.said.length === 2)
    assert.equal((await heard())[1], 'Dining has $40.00 left of $100.00, Sir.')
    await is('ready')
    await type('What’s next?')
    await is('ready')
    assert.equal(await jarvis.getByRole('button', { name: 'Say the amounts' }).count(), 0)
  }, { more: MONEY })
  // With the setting on, they're said straight away.
  await withJarvis(async ({ p, jarvis, is, type, said, wake }) => {
    await wake()
    await is('ready')
    await type('When is my next payday?')
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    assert.equal((await said())[0], 'Payday is on March 12, $900.00, Sir.')
    assert.equal(await jarvis.getByRole('button', { name: 'Say the amounts' }).count(), 0)
    await p.keyboard.press('Escape')
    await openSettings('JARVIS', p)
    const amounts = p.getByRole('switch', { name: 'Say money amounts' })
    assert.equal(await amounts.isChecked(), true)
    await amounts.click()
    await p.getByText('only said when you tap “Say the amounts”').waitFor()
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('premium-planner:jarvis')).amounts), false)
  }, { more: MONEY, jarvis: { amounts: true } })
})

await step('JARVIS (Step 271): which card, bills and balances, on a phone and in the book', async () => {
  const money = async ({ p, jarvis, is, type, wake }, name) => {
    const says = (text) => jarvis.getByTestId('jarvis-says').filter({ hasText: text }).waitFor()
    if (name === 'book') {
      await openBook(p)
      await p.locator('.hb-tools').getByRole('button', { name: 'Wake JARVIS' }).click()
    } else await wake()
    await is('ready')
    await type('Which card should I use?')
    await says('What are you buying')
    await is('ready')
    await p.screenshot({ path: `${OUT}/271-card-${name}.png` })
    await jarvis.getByRole('button', { name: 'Groceries', exact: true }).click()
    await says('Use the Blue Card for groceries: 3 percent')
    await type('What are my balances?')
    await says('You have $1,500.00 in cash')
    await is('ready')
    await p.screenshot({ path: `${OUT}/271-balances-${name}.png` })
    await type('What bills are coming up?')
    await says('Only Rent is due in the next two weeks')
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }
  await Promise.all([
    withJarvis((t) => money(t, 'phone'), { more: MONEY, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    withJarvis((t) => money(t, 'book'), { more: MONEY, journal: true, viewport: { width: 1180, height: 820 } }),
  ])
})

// Step 273: the real listening, played a made-up voice.
const HEY = readFileSync(join(import.meta.dirname, 'sounds', 'hey-jarvis.wav')).toString('base64')
const NOT_HEY = readFileSync(join(import.meta.dirname, 'sounds', 'not-jarvis.wav')).toString('base64')
const micOn = (p) => p.evaluate(() => window.mics.filter((m) => m.on).length)
const until = (p, on) => p.waitForFunction((n) => window.mics.filter((m) => m.on).length === n, on)
const wakes = (p) => p.locator('.jv-open[data-wake="on"]:visible').first().waitFor({ timeout: 25000 })
const play = (p, wav) => p.evaluate((w) => window.play(w), wav)

await step('JARVIS (Step 273): “Hey Jarvis” is off until it’s turned on, then wakes it on any page; it lets go of the microphone when it’s turned off, hidden or locked', async () => {
  await withJarvis(async ({ p, jarvis, is, type, gone, wake }) => {
    assert.equal(await p.evaluate(() => window.mics.length), 0, 'the microphone is off')
    await openSettings('JARVIS', p)
    const row = p.getByTestId('jarvis-wake')
    await row.getByText('the microphone stays on all that time').waitFor()
    await row.getByRole('switch').click()
    await wakes(p)
    await row.getByText('On. Say “Hey Jarvis”').waitFor()
    assert.equal(await micOn(p), 1)
    await p.screenshot({ path: `${OUT}/273-settings.png` })
    // Other talk doesn't wake it; "Hey Jarvis" does, and it listens at once. That gives the microphone over.
    await play(p, NOT_HEY)
    assert.equal(await jarvis.count(), 0)
    await play(p, HEY)
    await is('listening')
    assert.equal(await micOn(p), 0)
    assert.deepEqual(await p.evaluate(() => window.ears), [{ here: true }])
    await p.evaluate(() => window.hear("what's next"))
    await jarvis.getByTestId('jarvis-panel').waitFor()
    // Not said again? It rests, and "Hey Jarvis" works from there too, even while it talks.
    await is('listening')
    await p.evaluate(() => window.earsFail('no-speech'))
    await is('ready')
    await until(p, 1)
    await jarvis.getByText('hears “Hey Jarvis”').waitFor()
    await p.evaluate(() => (window.slow = true))
    await type('what’s left today')
    await is('speaking')
    await play(p, HEY)
    await is('listening')
    await p.evaluate(() => {
      window.slow = false
      window.hear('that’s all')
    })
    await gone()
    await until(p, 1)
    // A form that's open isn't covered.
    await p.evaluate(() => document.activeElement.blur())
    await p.keyboard.press('n')
    await p.getByRole('menu', { name: 'Add new' }).waitFor()
    await p.keyboard.press('t')
    await p.getByRole('dialog').waitFor()
    await play(p, HEY)
    await p.waitForTimeout(600)
    assert.equal(await jarvis.count(), 0)
    await p.keyboard.press('Escape')
    await p.getByRole('dialog').waitFor({ state: 'detached' })
    // Hidden or locked: off. Back: on.
    const hide = (hidden) =>
      p.evaluate((h) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') })
        document.dispatchEvent(new Event('visibilitychange'))
      }, hidden)
    await hide(true)
    await until(p, 0)
    await hide(false)
    await until(p, 1)
    await p.locator('.lock-app').evaluate((el) => el.setAttribute('inert', ''))
    await until(p, 0)
    await p.locator('.lock-app').evaluate((el) => el.removeAttribute('inert'))
    await until(p, 1)
    await openSettings('JARVIS', p)
    await row.getByRole('switch').click()
    await until(p, 0)
    await p.waitForFunction(async () => !(await caches.keys()).includes('jarvis-wake-word'))
    assert.equal(await p.locator('.jv-hears').count(), 0)
    await wake()
    await is('listening') // the button still works
  }, { jarvis: { ears: 'device' } })
})

await step('JARVIS (Step 273): after it answers what you said it listens again, without a tap; quiet or stray talk ends that', async () => {
  await withJarvis(async ({ p, jarvis, is, type, said, gone, wake }) => {
    const times = () => p.evaluate(() => window.ears.length)
    const hear = (text) => p.evaluate((t) => window.hear(t), text)
    const again = async (n) => {
      await p.waitForFunction((k) => window.ears.length === k, n)
      await is('listening')
    }
    await wake()
    await again(1)
    await hear('add dentist tomorrow at 3')
    await again(2)
    assert.match(await jarvis.getByTestId('jarvis-says').innerText(), /Dentist/i, 'the answer stays up while it listens')
    await jarvis.getByRole('button', { name: 'Undo' }).waitFor()
    await hear('make it 4')
    await again(3)
    assert.match((await said()).join(' '), /at 4 PM/)
    await hear('undo that')
    await again(4)
    // Talk that wasn't meant for it is answered once, then it rests.
    await hear('the fence is purple')
    await is('ready')
    await p.waitForTimeout(500)
    assert.equal(await times(), 4)
    // Typing is answered without the microphone.
    await type('what’s next')
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    await p.waitForTimeout(500)
    assert.equal(await times(), 4)
    // Amounts that were asked for out loud, then nothing: no complaint.
    await jarvis.locator('.jv-sphere').click()
    await again(5)
    await hear('how much is left to eat out')
    await again(6)
    assert.doesNotMatch((await said()).join(' '), /\$40/)
    await hear('say the amounts')
    await again(7)
    assert.match((await said()).join(' '), /\$40/)
    await p.evaluate(() => window.earsFail('no-speech'))
    await is('ready')
    assert.equal(await jarvis.getByRole('alert').count(), 0)
    await jarvis.locator('.jv-sphere').click()
    await again(8)
    await hear('thank you')
    await gone()
    // Turned off, it waits for a tap.
    await openSettings('JARVIS', p)
    await p.getByTestId('jarvis-follow').getByRole('switch').click()
    await wake()
    await again(9)
    await hear('what’s next')
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('ready')
    await p.waitForTimeout(500)
    assert.equal(await times(), 9)
  }, { jarvis: { ears: 'online' }, more: MONEY })
})

await step('JARVIS (Step 273): “Hey Jarvis” on a phone and in the book, asking first when the microphone was never turned on', async () => {
  const hey = async ({ p, jarvis, is }, name) => {
    if (name === 'book') {
      await p.locator('.jv-sign').waitFor({ timeout: 25000 }) // the closed book says so too
      await p.screenshot({ path: `${OUT}/273-cover.png` })
      await openBook(p)
      await p.locator('.jv-sign').waitFor({ state: 'hidden' })
    }
    await wakes(p)
    await p.screenshot({ path: `${OUT}/273-${name}-sign.png` })
    assert.equal(await p.getByRole('button', { name: 'Wake JARVIS (listening for “Hey Jarvis”)' }).count(), 1)
    await play(p, HEY)
    await jarvis.getByTestId('jarvis-ears').getByText('this browser sends what you say to its maker').waitFor()
    assert.deepEqual(await p.evaluate(() => window.ears), [], 'nothing is sent before a yes')
    await jarvis.getByRole('button', { name: 'Turn on the microphone' }).click()
    await is('listening')
    await p.evaluate(() => window.hear("what's next"))
    await jarvis.getByTestId('jarvis-panel').waitFor()
    await is('listening')
    await p.screenshot({ path: `${OUT}/273-${name}.png` })
  }
  await Promise.all([
    withJarvis((t) => hey(t, 'phone'), { jarvis: { wake: true }, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    withJarvis((t) => hey(t, 'book'), { jarvis: { wake: true }, journal: true, viewport: { width: 1180, height: 820 } }),
  ])
})

// Step 274: talking freely. The planner's real service, with a pretend Google, Claude and Draco behind it.
// claude(question, n) gives Claude's answer to the n-th question. cloud.asked has all of them, cloud.voiced what was said.
const useTool = (name, input) => ({ content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: `u${Math.random()}`, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 4000, output_tokens: 80 } })
const claudeSays = (text) => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 4000, output_tokens: 80 } })
const lastTool = (q) => JSON.parse(q.messages.at(-1).content[0].content)
/** A fifth of a second of nothing, as a sound file. */
const QUIET_WAV = (() => {
  const b = Buffer.alloc(44 + 3200)
  b.write('RIFF', 0); b.writeUInt32LE(36 + 3200, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(3200, 40)
  return b
})()
const talkingFreely = async (claude, work, options = {}) => {
  const cloud = { asked: [], voiced: [], voiceUp: false, oldCode: false } // oldCode: from before Sonnet could be asked
  const who = Buffer.from(JSON.stringify({ aud: '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com', email: 'test@example.com', email_verified: true })).toString('base64url')
  const env = { GOOGLE_CLIENT_SECRET: 'fake-secret', ALLOWED_EMAIL: 'test@example.com', APP_URL: URL, ANTHROPIC_API_KEY: 'fake-key', AI: { run: async (_, { text }) => {
    if (cloud.voiceUp) throw new Error('3036: You have used up your daily free allocation of 10,000 neurons')
    cloud.voiced.push(text)
    return new Blob([QUIET_WAV]).stream()
  } } }
  const outside = async (to, init) => {
    if (to.startsWith('https://oauth2.')) return new Response(JSON.stringify({ access_token: 'a', expires_in: 3600, refresh_token: 'r', id_token: `x.${who}.x` }))
    const q = JSON.parse(init.body)
    cloud.asked.push(q)
    const answer = await claude(q, cloud.asked.length)
    return q.stream && !answer.error ? claudeStream({ ...answer, model: q.model }) : new Response(JSON.stringify(answer), { status: answer.error ? 400 : 200 })
  }
  const { handle } = await import('../service/worker.js')
  const serve = (request) => handle(request, env, outside)
  const { pass } = await (await serve(new Request('https://sign-in.test/sign-in', { method: 'POST', headers: { origin: new globalThis.URL(URL).origin }, body: '{"code":"c","verifier":"v"}' }))).json()
  await withJarvis((t) => work({ ...t, cloud }), {
    ...options,
    before: async (own) => {
      await own.route('https://sign-in.test/**', async (route) => {
        const q = route.request()
        const sent = q.postData() ?? undefined
        let res = await serve(new Request(q.url(), { method: q.method(), headers: q.headers(), body: cloud.oldCode ? sent?.replace(/,"model":"\w+"/, '') : sent }))
        if (cloud.oldCode && q.method() === 'GET') res = new Response(JSON.stringify({ ...(await res.json()), models: undefined }), res)
        await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) })
      })
      await own.addInitScript((pass) => {
        document.addEventListener('readystatechange', () => document.querySelector('meta[name="sign-in-service"]')?.setAttribute('content', 'https://sign-in.test/'), { once: true })
        localStorage.setItem('premium-planner:google', JSON.stringify({ token: 'a', expiresAt: Date.UTC(2027, 2, 9), scopes: ['x'], pass }))
      }, pass)
    },
  })
}
const FREE = { free: true, voice: 'cloud:draco', learn: false } // (learn: a question of its own after each conversation, Step 285)

await step('JARVIS (Step 287): he adds nearly everything at once, and money after a yes, in your own words or by his own rules', async () => {
  const plan = async (p) => JSON.parse(await planOf(p))
  const saved = (p, test) => p.waitForFunction(async (t) => new Function('d', `return ${t}`)(JSON.parse(await window.premiumPlannerStore.getItem('premium-planner:data'))), test)
  const claude = (q, n) =>
    [
      () => useTool('save_recipe', { name: 'Bean chili', meal: 'dinner', ingredients: ['2 cans beans', '1 onion'], steps: ['Chop the onion', 'Simmer for half an hour'], serves: '4', cook_minutes: 30 }),
      () => claudeSays('Bean chili is in your recipes.'),
      () => useTool('save_trip', { name: 'Lisbon in spring', place: 'Lisbon', from: '2027-05-10', to: '2027-05-15', to_pack: ['Sunscreen'] }),
      () => claudeSays('Lisbon is on your trips, as an idea for now.'),
      () => useTool('save_money', { items: [{ kind: 'bill', name: 'Water', amount: 40, day: '2027-03-15', repeat: 'monthly' }, { kind: 'income', name: 'Pat', amount: 50, account: 'Checking' }] }),
      () => claudeSays('Shall I save both?'),
    ][n - 1]()
  const free = async ({ p, jarvis, is, type, wake, cloud }, name) => {
    if (name === 'book') await openBook(p)
    await wake()
    await is('ready')
    await type('Make me a simple bean chili recipe and keep it')
    await jarvis.getByText('Bean chili is in your recipes.').first().waitFor()
    await is('ready')
    await saved(p, 'd.recipes.items.some((r) => r.name === "Bean chili" && r.steps.length === 2)')
    await type('We are thinking of Lisbon in May, the 10th to the 15th')
    await saved(p, 'd.travel.trips.some((t) => t.destination === "Lisbon" && t.voyage.packing.length === 1)')
    await is('ready')
    await jarvis.getByRole('button', { name: 'Undo' }).click()
    await saved(p, '!d.travel.trips.length && d.recipes.items.length === 1')
    await is('ready')
    await type('My water is forty a month from the 15th, and Pat gave me fifty')
    const panel = jarvis.getByTestId('jarvis-panel')
    await panel.getByText('New bill Water: $40.00, monthly, next due on March 15').waitFor()
    await panel.getByText('Money in from Pat: $50.00').waitFor()
    await is('ready')
    assert.ok(!(await plan(p)).bills.some((x) => x.name === 'Water'), 'nothing is saved before a yes')
    assert.ok(cloud.asked[0].tools.length <= 30)
    assert.ok(cloud.asked[0].tools.some((t) => t.name === 'save_money'))
    await p.screenshot({ path: `${OUT}/287-${name}-money.png` })
    await jarvis.getByRole('button', { name: 'Yes', exact: true }).click()
    await saved(p, 'd.bills.some((x) => x.name === "Water") && d.budget.transactions.at(-1).amount === 50')
    await is('ready')
    assert.ok(!cloud.voiced.join(' ').match(/\$|forty|fifty/), 'amounts are shown, not said')
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }
  const rules = async ({ p, jarvis, is, type, wake }) => {
    await wake()
    await is('ready')
    await type('New project: paint the fence by April 10')
    await saved(p, 'd.projects.some((x) => x.name === "Paint the fence" && x.targetDate === "2027-04-10")')
    await is('ready')
    await type('New bill: water, $40, due on the 5th')
    await jarvis.getByTestId('jarvis-panel').getByText('$40.00').waitFor()
    await is('ready')
    await p.screenshot({ path: `${OUT}/287-rules.png` })
    await type('yes')
    await saved(p, 'd.bills.some((x) => x.name === "Water")')
    await is('ready')
    await type('undo that')
    await saved(p, '!d.bills.some((x) => x.name === "Water")')
    await is('ready')
    await type('I got paid $900')
    await is('ready')
    await jarvis.getByRole('button', { name: 'Don’t save it' }).click()
    await is('ready')
    assert.equal((await plan(p)).budget.transactions.length, 2)
  }
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
  const jarvis = { ...FREE, freeMoney: true }
  await Promise.all([
    talkingFreely(claude, (t) => free(t, 'phone'), { jarvis, more: MONEY, ...phone }),
    talkingFreely(claude, (t) => free(t, 'book'), { jarvis, more: MONEY, journal: true, viewport: { width: 1180, height: 820 } }),
    withJarvis(rules, { more: MONEY }),
  ])
})

await step('JARVIS (Step 285): a conversation goes on after his window closes and after a reload, a note is made of it, and all of it can be seen and forgotten', async () => {
  await Promise.all(
    [{ name: 'computer' }, { name: 'phone', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }].map(({ name, ...size }) =>
      talkingFreely(
        (q) => {
          if (q.tools[0].name === 'write_notes') return useTool('write_notes', { summary: 'You planned the spring trip and chose Lisbon over Porto. The dates are still open.', facts: [{ fact: 'Your sister is called Dana.' }] })
          const said = q.messages.at(-1).content
          if (/^Where were we/.test(said)) return claudeSays('Choosing a city for your trip, and leaning toward Lisbon.')
          return claudeSays(/surprise/.test(said) ? 'Your secret is safe with me.' : 'Lisbon, I would say, for the light.')
        },
        async ({ p, jarvis, is, type, gone, wake, cloud }) => {
          const kept = async () => (await planOf(p)) && JSON.parse(await planOf(p))
          const noted = () => cloud.asked.filter((q) => q.tools[0].name === 'write_notes')
          await wake()
          await is('ready')
          await type('Lisbon or Porto for the trip with my sister Dana?')
          await jarvis.getByText('Lisbon, I would say, for the light.').waitFor()
          await is('ready')
          await p.keyboard.press('Escape')
          await gone()
          // Straight back: it goes on.
          await p.reload()
          await wake()
          await is('ready')
          assert.equal(noted().length, 0, 'not while it may still go on')
          await jarvis.getByRole('button', { name: 'Where were we?' }).click()
          await jarvis.getByText('leaning toward Lisbon').waitFor()
          assert.match(cloud.asked.at(-1).messages[0].content, /^Lisbon or Porto.*\n\n\(Said on Wednesday, March 3, 2027, at 10:00 AM\.\)$/)
          await is('ready')
          await p.keyboard.press('Escape')
          await gone()
          // Over: the note is made by itself.
          for (let i = 0; i < 60 && !(await kept()).jarvisTalks; i++) await p.waitForTimeout(400)
          const data = await kept()
          assert.deepEqual([data.jarvisTalks.map((t) => [t.date, t.text]), data.jarvisMemory.map((m) => [m.text, m.learned])], [[['2027-03-03', 'You planned the spring trip and chose Lisbon over Porto. The dates are still open.']], [['Your sister is called Dana.', true]]])
          assert.equal(noted()[0].model, 'claude-haiku-5-5')
          await wake()
          await is('ready')
          await jarvis.getByTestId('jarvis-picked').getByText('From last time, I noted: “Your sister is called Dana”.').waitFor()
          await p.screenshot({ path: `${OUT}/285-${name}-back.png` })
          await type('What do you know about me?')
          await jarvis.getByTestId('jarvis-panel').getByText('Your sister is called Dana.').waitFor()
          await is('ready')
          await p.screenshot({ path: `${OUT}/285-${name}-known.png` })
          await type('Help me plan a surprise for Dana')
          await jarvis.getByText('Your secret is safe with me.').waitFor()
          assert.match(cloud.asked.at(-1).messages.at(-1).content, /What you remember\.[^]*Dana[^]*chose Lisbon/)
          await is('ready')
          if (name === 'computer') {
            // Nothing is kept of this one, not even what was already noted of it.
            await type('Forget this conversation')
            await jarvis.getByText('I keep nothing of this conversation.').waitFor()
            await is('ready')
            const after = await kept()
            assert.deepEqual([after.jarvisTalks, after.jarvisMemory], [undefined, undefined])
            assert.equal(await p.evaluate(() => localStorage.getItem('premium-planner:jarvis-talk')), null)
            return
          }
          await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
          await gone()
          const row = (id) => p.getByTestId(`jarvis-${id}`)
          await row('memory').getByText('Picked up').waitFor()
          await row('talks').scrollIntoViewIfNeeded()
          await p.screenshot({ path: `${OUT}/285-${name}-settings.png` })
          await row('memory').getByRole('button', { name: 'Forget: Your sister is called Dana.' }).click()
          await row('memory').getByText('Nothing yet').waitFor()
          await row('talks').getByRole('button', { name: /^Forget: You planned/ }).click()
          await row('learn').getByRole('switch').click()
          await row('learn').getByText('Each conversation is forgotten').waitFor()
          assert.equal(await p.evaluate(() => localStorage.getItem('premium-planner:jarvis-talk')), null)
        },
        { ...size, jarvis: { ...FREE, learn: true } },
      ),
    ),
  )
})

await step('JARVIS (Step 279): Claude gets the days a question is about at once, “One moment” fills a long wait, and the first sentence’s voice isn’t held up by the rest', async () => {
  await talkingFreely(
    async (q, n) => {
      if (n === 2) await new Promise((done) => setTimeout(done, 3000))
      return claudeSays('You have the dentist on Friday afternoon, and little else. Quite a restful day.')
    },
    async ({ p, jarvis, is, type, wake, cloud }) => {
      const plays = () => p.evaluate(() => window.plays)
      await p.evaluate(() => {
        window.plays = 0
        const { play } = HTMLMediaElement.prototype
        HTMLMediaElement.prototype.play = function () {
          if (this.src.startsWith('blob:')) window.plays += 1
          return play.call(this)
        }
      })
      await wake()
      await is('ready')
      await p.waitForFunction(async () => (await (await caches.open('jarvis-said')).keys()).length === 1)
      assert.deepEqual(cloud.voiced, ['One moment, Sir.'], 'made when it wakes, one at a time')
      assert.deepEqual(cloud.asked, [])
      await type('What have I got on Friday?')
      await jarvis.getByText('Quite a restful day.').waitFor()
      await is('ready')
      assert.equal(cloud.asked.length, 1)
      assert.match(cloud.asked[0].messages.at(-1).content, /looked this up for you already.*look_at_days \{"from":"2027-03-05"/s)
      assert.equal(await plays(), 2, 'a quick answer needs no words before it')
      assert.equal(cloud.voiced[1], 'You have the dentist on Friday afternoon, and little else.')
      await type('Tell me something cheerful')
      await p.waitForFunction(() => window.plays === 3)
      assert.equal(await jarvis.getAttribute('data-phase'), 'thinking', 'it says it while Claude is still thinking')
      await jarvis.getByText('Quite a restful day.').waitFor()
      await is('ready')
      await jarvis.getByText('What Claude was given').click()
      await jarvis.getByTestId('jarvis-sent').getByText(/^\d+\.\d s before it answered\. Haiku took \d+\.\d s of that\.$/).waitFor()
      await p.screenshot({ path: `${OUT}/278-took.png` })
    },
    { jarvis: FREE },
  )
})

await step('JARVIS (Step 274): talking freely is off until it’s switched on; then Claude looks things up, offers changes, and the planner makes them after a yes', async () => {
  await talkingFreely(
    (q, n) => {
      if (n === 1) return useTool('look_at_days', { from: '2027-03-03', to: '2027-03-04' })
      if (n === 2) return useTool('propose_changes', { changes: [{ id: lastTool(q).days[0].plans.find((x) => x.title === 'Water the plants').id, day: '2027-03-04' }] })
      if (n === 3) return claudeSays('That sounds like a long day. The plants can wait. Shall I move them?')
      if (n === 4) return useTool('remember', { fact: 'Likes quiet evenings' })
      return claudeSays('Noted.')
    },
    async ({ p, jarvis, is, type, said, gone, wake, cloud }) => {
      await wake()
      await is('ready')
      await type('I am wiped, what can wait?')
      await jarvis.getByTestId('jarvis-says').getByText('can’t').waitFor()
      await is('ready')
      assert.deepEqual(cloud.asked, [], 'nothing goes to Claude before it’s switched on')
      await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
      await gone()
      const row = (id) => p.getByTestId(`jarvis-${id}`)
      await row('free').getByRole('switch').click()
      await row('voice').getByText('Lifelike, and made online').waitFor() // the voice picked for it
      assert.equal(await row('voice').getByRole('combobox').inputValue(), 'cloud:draco')
      assert.equal(await row('free').getByRole('alert').count(), 0, 'all is ready')
      const doors = ['notes', 'money', 'health', 'web', 'calendar', 'delete']
      const open = () => Promise.all(doors.map((d) => row(`free-${d}`).getByRole('switch').isChecked()))
      assert.deepEqual(await open(), doors.map(() => false))
      // Step 277: one switch for all of them, and each still by itself.
      await row('everything').getByRole('switch').click()
      assert.deepEqual(await open(), doors.map(() => true))
      await row('free-calendar').getByText('Your events are kept in the planner').waitFor()
      assert.equal(await row('free-web').getByRole('alert').count(), 0)
      await p.screenshot({ path: `${OUT}/277-everything.png`, fullPage: true })
      await row('free-money').getByRole('switch').click()
      await row('everything').getByText('5 of 6 are on.').waitFor()
      await row('everything').getByRole('switch').click()
      await row('everything').getByText('All of the switches below are on.').waitFor()
      await row('everything').getByRole('switch').click()
      assert.deepEqual(await open(), doors.map(() => false))
      await p.screenshot({ path: `${OUT}/274-settings.png`, fullPage: true })
      const spoken = (await said()).length

      await wake()
      await is('ready')
      await type('I am wiped, what can wait?')
      await jarvis.getByTestId('jarvis-panel').getByText('Water the plants is now tomorrow').waitFor()
      await is('ready')
      assert.equal((await planOf(p)).includes('"dueDate":"2027-03-04"'), false, 'nothing moves before a yes')
      assert.deepEqual(cloud.voiced.slice(-2), ['That sounds like a long day. The plants can wait.', 'Shall I move them?'])
      assert.equal((await said()).length, spoken, 'Draco says it, not the browser')
      assert.doesNotMatch(JSON.stringify(cloud.asked), /Pay Pat|Test|test@example/, 'no money, name or email')
      await jarvis.getByText('What Claude was given').click()
      await jarvis.getByTestId('jarvis-sent').getByText('Your days, 2027-03-03 to 2027-03-04').waitFor()
      await p.screenshot({ path: `${OUT}/274-offer.png` })
      await jarvis.getByRole('button', { name: 'Yes', exact: true }).click()
      await p.waitForFunction(async () => (await window.premiumPlannerStore.getItem('premium-planner:data')).includes('"dueDate":"2027-03-04"'))
      await is('ready')
      assert.equal(cloud.asked.length, 3, 'a yes needs no Claude')
      await jarvis.getByRole('button', { name: 'Undo' }).click()
      await p.waitForFunction(async () => !(await window.premiumPlannerStore.getItem('premium-planner:data')).includes('"dueDate":"2027-03-04"'))
      await is('ready')

      await type('Remember that I like quiet evenings')
      await jarvis.getByText('Noted.').waitFor()
      await is('ready')
      assert.match(JSON.stringify(cloud.asked[3].messages), /The last change is taken back/)
      await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
      await gone()
      await row('memory').getByText('Likes quiet evenings').waitFor()
      await row('cost').getByText('Less than 1¢ on this device').waitFor()
      await row('memory').getByRole('button', { name: 'Forget: Likes quiet evenings' }).click()
      await row('memory').getByText('Nothing yet').waitFor()
    },
  )
})

await step('JARVIS (Step 274): money stays on the device, and when Claude or Draco can’t, the planner’s rules and the device’s voice take over', async () => {
  await talkingFreely(
    (q, n) => (n === 1 ? claudeSays('Good day, Sir.') : { error: { type: 'invalid_request_error', message: 'You have reached your specified API usage limits.' } }),
    async ({ p, jarvis, is, type, said, wake, cloud }) => {
      await wake()
      await is('ready')
      await type('What bills are coming up?')
      await jarvis.locator('.jv-say').getByText(/Rent|bill/i).first().waitFor()
      await is('ready')
      assert.deepEqual(cloud.asked, [])
      await type('How are you today?')
      await jarvis.getByText('Good day, Sir.').waitFor()
      await is('ready')
      assert.doesNotMatch(JSON.stringify(cloud.asked[0].messages), /bill/i, 'and Claude isn’t told about it')
      // The limit is reached: the planner's own rules answer, and it says why.
      cloud.voiceUp = true
      await type('so what is late then')
      await jarvis.getByTestId('jarvis-note').getByText(/monthly limit for Claude is reached.*free part of the Draco voice is used up/).waitFor()
      await is('ready')
      await type('Tell me a story')
      await jarvis.getByText('I am afraid that is beyond me without Claude.').waitFor()
      await is('ready')
      assert.equal(await p.evaluate(() => window.said.at(-1).voice), 'Google UK English Male')
      assert.ok((await said()).some((s) => s.includes('beyond me')))
      await p.screenshot({ path: `${OUT}/274-fallback.png` })
    },
    { jarvis: FREE, more: { bills: [{ id: 'b1', name: 'Rent', amount: 1200, dueDate: '2027-03-05', type: 'bill', createdAt: '2027-03-01T12:00:00.000Z', updatedAt: '2027-03-01T12:00:00.000Z' }] } },
  )
})

await step('JARVIS (Step 274): talking freely on a phone and in the book; stopping it changes nothing', async () => {
  const free = async ({ p, jarvis, is, type, wake, cloud }, name) => {
    if (name === 'book') await openBook(p)
    await wake()
    await is('ready')
    await type('Put the haircut at one')
    await jarvis.getByText('The haircut is now at 1 PM.').waitFor()
    await is('ready')
    await p.screenshot({ path: `${OUT}/274-${name}.png` })
    assert.equal(await jarvis.getByRole('button', { name: 'Undo' }).count(), 1)
    await p.waitForFunction(async () => (await window.premiumPlannerStore.getItem('premium-planner:data')).includes('"13:00"'))
    // Stopped while Claude is thinking: what it had begun is let go.
    await type('No, put that back please')
    await jarvis.getByText('It is back where it was.').waitFor()
    await is('ready')
    await p.waitForFunction(async () => (await window.premiumPlannerStore.getItem('premium-planner:data')).includes('"11:30"'))
    const before = cloud.asked.length
    await type('And at two')
    await is('thinking')
    for (let i = 0; i < 50 && cloud.asked.length === before; i++) await p.waitForTimeout(50)
    await jarvis.getByRole('button', { name: 'Stop', exact: true }).first().click()
    await is('ready')
    await p.waitForTimeout(700)
    assert.match(await planOf(p), /"11:30"/)
    assert.doesNotMatch(await planOf(p), /"14:00"/)
    await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
    await jarvis.waitFor({ state: 'detached' })
    if (name === 'book') {
      await p.getByTestId('jarvis-on').waitFor()
      await p.screenshot({ path: `${OUT}/274-book-page.png` })
      await p.getByRole('button', { name: /more settings/ }).click()
    }
    await p.getByTestId('jarvis-free').filter({ visible: true }).scrollIntoViewIfNeeded()
    await p.waitForTimeout(400)
    await p.screenshot({ path: `${OUT}/274-${name}-settings.png` })
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }
  const claude = async (q, n) => {
    if (n === 1 || n === 6) return useTool('find', { words: 'haircut' })
    if (n === 2) return useTool('change', { id: lastTool(q).found[0].id, time: '13:00' })
    if (n === 3) return claudeSays('The haircut is now at 1 PM.')
    if (n === 4) return useTool('undo_last', {})
    if (n === 5) return claudeSays('It is back where it was.')
    if (n === 7) return useTool('change', { id: lastTool(q).found[0].id, time: '14:00' })
    await new Promise((r) => setTimeout(r, 400))
    return claudeSays('Two it is.')
  }
  await Promise.all([
    talkingFreely(claude, (t) => free(t, 'phone'), { jarvis: FREE, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    talkingFreely(claude, (t) => free(t, 'book'), { jarvis: FREE, journal: true, viewport: { width: 1180, height: 820 } }),
  ])
})

const FULL = { ...FREE, freeNotes: true, freeMoney: true, freeHealth: true, freeWeb: true, freeCalendar: true, freeDelete: true }

await step('JARVIS (Step 283): he speaks first, once for each thing and never over a form, and has as much wit as you like', async () => {
  const stamp = { createdAt: '2027-03-01T12:00:00.000Z', updatedAt: '2027-03-01T12:00:00.000Z' }
  const more = { bills: [{ id: 'b1', name: 'Rent', amount: 1200, dueDate: '2027-03-04', type: 'bill', ...stamp }] }
  const loud = { nudge: 'aloud', wit: 'dry' }
  const told = async ({ p, jarvis, is, said, gone, wake }, name) => {
    if (name === 'book') await openBook(p)
    const card = p.getByTestId('jarvis-nudge')
    await card.getByText('If I may, Sir. Rent is due tomorrow. Punctuality is so rarely regretted.').waitFor()
    await p.waitForFunction(() => window.said.length === 3)
    assert.deepEqual(await said(), ['If I may, Sir.', 'A bill is due tomorrow.', 'Punctuality is so rarely regretted.'], 'not the name, out loud')
    await p.screenshot({ path: `${OUT}/283-${name}-card.png` })
    await card.getByRole('button', { name: 'Talk to JARVIS' }).click()
    await is('ready')
    await jarvis.getByText('Rent is due tomorrow').waitFor()
    await jarvis.getByRole('button', { name: 'Open bills' }).waitFor()
    await p.keyboard.press('Escape')
    await gone()
    await p.waitForTimeout(3000)
    assert.equal(await card.count(), 0, 'once is enough')
    await wake()
    await is('ready')
    await jarvis.getByText('Good morning, Sir.').waitFor()
    await p.screenshot({ path: `${OUT}/283-${name}-hello.png` })
    await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
    await gone()
    const row = p.getByTestId('jarvis-wit').filter({ visible: true })
    await row.scrollIntoViewIfNeeded()
    await p.screenshot({ path: `${OUT}/283-${name}-settings.png` })
    await row.getByText('Cheeky', { exact: true }).click()
    await row.getByText('He teases you.').waitFor()
  }
  await Promise.all([
    withJarvis((t) => told(t, 'phone'), { jarvis: loud, more, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    withJarvis((t) => told(t, 'computer'), { jarvis: loud, more }),
    withJarvis((t) => told(t, 'book'), { jarvis: loud, more, journal: true, viewport: { width: 1180, height: 820 } }),
    // Before any tap it only shows; it's said at the first one. Not while a form is open.
    withJarvis(async ({ p, said }) => {
      await p.getByRole('button', { name: 'Add task' }).first().click()
      await p.getByRole('dialog').waitFor()
      await p.waitForTimeout(3000)
      const card = p.getByTestId('jarvis-nudge')
      assert.equal(await card.count(), 0)
      await p.keyboard.press('Escape')
      await p.getByRole('dialog').waitFor({ state: 'detached' })
      await p.evaluate(() => window.dispatchEvent(new Event('focus'))) // the clock stands still here
      await card.waitFor()
      assert.deepEqual(await said(), [])
      await p.mouse.click(700, 60)
      await p.waitForFunction(() => window.said.length === 3)
      await card.getByRole('button', { name: 'Dismiss' }).click()
      await card.waitFor({ state: 'detached' })
    }, { jarvis: loud, more, tapped: false }),
    // Late in the evening it's never said out loud, and "On screen" never is.
    ...[{ jarvis: loud, at: '22:30' }, { jarvis: { nudge: 'show' } }].map((o) =>
      withJarvis(async ({ p, said }) => {
        const card = p.getByTestId('jarvis-nudge')
        await card.getByText('Rent is due tomorrow.').waitFor()
        await p.waitForTimeout(500)
        assert.deepEqual(await said(), [])
        await card.getByRole('button', { name: 'Open bills' }).click()
        await p.getByTestId('bills-headline').waitFor()
      }, { ...o, more }),
    ),
  ])
  await withJarvis(async ({ jarvis, is, type, wake, p }) => {
    await wake()
    await is('ready')
    await type('Be serious')
    await jarvis.getByText('Strictly business.').waitFor()
    await is('ready')
    await type('Stop interrupting me')
    await jarvis.getByText('I shall wait until I am asked').waitFor()
    const kept = JSON.parse(await p.evaluate(() => localStorage.getItem('premium-planner:jarvis')))
    assert.deepEqual([kept.wit, kept.nudge], ['proper', 'off'])
  }, { jarvis: { wit: 'cheeky' }, open: '' })
  // A tapped word about tomorrow opens him on it.
  await withJarvis(async ({ jarvis }) => jarvis.getByText('Rent is due tomorrow').waitFor(), { more, open: '?open=jarvis' })
})

await step('JARVIS (Step 281): Haiku answers, or Sonnet: for one question, by saying so, or picked in Settings', async () => {
  const work = async ({ p, jarvis, is, type, wake, cloud, gone }, name) => {
    if (name === 'book') await openBook(p)
    const tell = async (words) => {
      const before = cloud.asked.length
      await type(words)
      await p.waitForTimeout(50)
      await is('ready')
      return cloud.asked.slice(before).map((q) => q.model.split('-')[1])
    }
    await wake()
    await is('ready')
    assert.deepEqual(await tell('Tell me something cheerful'), ['haiku'])
    assert.deepEqual(await tell('Ask Sonnet to plan my evening'), ['sonnet'])
    assert.match(cloud.asked.at(-1).messages.at(-1).content, /^Plan my evening\n/)
    await jarvis.getByText('What Claude was given').click()
    await jarvis.getByTestId('jarvis-sent').getByText(/Sonnet took \d/).waitFor()
    assert.deepEqual(await tell('yes please'), ['sonnet'], 'an answer to its own question goes to the same one')
    assert.deepEqual(await tell('Tell me something else'), ['haiku'])
    assert.deepEqual(await tell('Switch to Sonnet'), [])
    await jarvis.getByText('Sonnet it is').waitFor()
    await p.screenshot({ path: `${OUT}/281-${name}-switched.png` })
    assert.deepEqual(await tell('And one more thing'), ['sonnet'])
    // With the older code still in Cloudflare it's Haiku that answers, and it says so.
    cloud.oldCode = true
    assert.deepEqual(await tell('And one thing after that'), ['haiku'])
    await jarvis.getByText('Haiku answered this one').waitFor()
    await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
    await gone()
    if (name === 'book') await p.getByRole('button', { name: /more settings/ }).click()
    const row = p.getByTestId('jarvis-model').filter({ visible: true })
    await row.scrollIntoViewIfNeeded()
    await row.getByText('Haiku still answers').waitFor()
    assert.equal(await row.getByRole('radio', { name: 'Sonnet' }).isChecked(), true)
    await p.getByTestId('jarvis-cost').filter({ visible: true }).getByText(/\(Haiku .*, Sonnet \d+¢\)/).waitFor()
    await p.screenshot({ path: `${OUT}/281-${name}-settings.png` })
    await row.getByText('Haiku', { exact: true }).click()
    await row.getByText('Haiku still answers').waitFor({ state: 'detached' })
    assert.equal(JSON.parse(await p.evaluate(() => localStorage.getItem('premium-planner:jarvis'))).model, 'haiku')
  }
  const claude = (q, n) => claudeSays(n === 2 ? 'A walk, then an early night. Shall I put the walk in?' : 'Very well.')
  await Promise.all([
    talkingFreely(claude, (t) => work(t, 'phone'), { jarvis: FREE, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    talkingFreely(claude, (t) => work(t, 'book'), { jarvis: FREE, journal: true, viewport: { width: 1180, height: 820 } }),
  ])
})

await step('JARVIS (Step 280): the health log for any day, with effort and a note: on the device while health is off, and in your own words once it’s on', async () => {
  const entries = async (p) => JSON.parse(await planOf(p)).health?.entries ?? []
  const saved = (p, n) => p.waitForFunction(async (n) => (JSON.parse(await window.premiumPlannerStore.getItem('premium-planner:data')).health?.entries.length ?? 0) === n, n)
  await talkingFreely(
    (q, n) => (n === 1 ? useTool('log_health', { day: '2027-03-01', bedtime: '00:15', woke: '05:00', energy: 3, note: 'Rough night' }) : claudeSays(`That is ${lastTool(q).in.replace('’s health log', '')} written down. Go gently, Sir.`)),
    async ({ p, jarvis, is, type, wake, cloud, gone }) => {
      const log = async () => {
        await wake()
        await is('ready')
        await type('Yesterday I ran 3 miles in 27:30, effort 8, and my knee was sore')
        await jarvis.getByText('3 miles in 27:30, effort 8 and the note “My knee was sore” are in yesterday’s health log.').waitFor()
        await saved(p, 1)
        await is('ready')
      }
      await log()
      assert.deepEqual(cloud.asked, [], 'health is off, so Claude never hears of it')
      const [e] = await entries(p)
      assert.deepEqual([e.date, e.runMiles, e.runSeconds, e.effort, e.notes], ['2027-03-02', 3, 1650, 8, 'My knee was sore'])
      await p.screenshot({ path: `${OUT}/280-log.png` })
      await jarvis.getByRole('button', { name: 'Undo' }).click()
      await saved(p, 0)
      await is('ready')
      await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
      await gone()
      await p.getByTestId('jarvis-free-health').getByRole('switch').click()
      await wake()
      await is('ready')
      await type('Sunday was a rough night, in bed past midnight and up at 5')
      await jarvis.getByText('That is Monday written down.').waitFor()
      await saved(p, 1)
      const [night] = await entries(p)
      assert.deepEqual([night.date, night.bedtime, night.wake, night.energy, night.notes], ['2027-03-01', '00:15', '05:00', 3, 'Rough night'])
      await is('ready')
      await type('Open health')
      await gone()
      await p.getByText('Rough night').filter({ visible: true }).first().waitFor()
    },
    { jarvis: FREE },
  )
})

await step('JARVIS (Step 277): with full access it reads notes and spending, looks on the web, and deletes into the Trash after a yes', async () => {
  const stamp = { createdAt: '2027-03-01T12:00:00.000Z', updatedAt: '2027-03-01T12:00:00.000Z' }
  const more = { notes: [{ id: 'n1', title: 'Car', body: 'New brakes by May.', ...stamp }], bills: [{ id: 'b1', name: 'Rent', amount: 1200, dueDate: '2027-03-05', type: 'bill', ...stamp }] }
  const cited = {
    content: [
      { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'weather this Friday' } },
      { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://weather.test/friday', title: 'Friday', encrypted_content: 'x' }] },
      { type: 'text', text: 'Rain on Friday, Sir.', citations: [{ type: 'web_search_result_location', url: 'https://weather.test/friday', title: 'Friday’s weather', encrypted_index: 'y', cited_text: 'Rain' }] },
    ],
    stop_reason: 'end_turn',
    usage: { input_tokens: 9000, output_tokens: 80, server_tool_use: { web_search_requests: 1 } },
  }
  const claude = (q, n) => {
    if (n === 1) return useTool('read_notes', { words: 'car' })
    if (n === 2) return claudeSays(`You wrote: ${lastTool(q).found[0].text}`)
    if (n === 3) return useTool('money_now', {})
    if (n === 4) return claudeSays(`The next bill is ${lastTool(q).bills_next_30_days[0].name}.`)
    if (n === 5) return cited
    if (n === 6) return useTool('find', { words: 'haircut' })
    if (n === 7) return useTool('propose_changes', { changes: [{ id: lastTool(q).found[0].id, delete: true }] })
    return claudeSays('Shall I put the haircut in the Trash?')
  }
  const all = async ({ p, jarvis, is, type, wake, cloud, gone }, name) => {
    if (name === 'book') await openBook(p)
    await wake()
    await is('ready')
    await type('What did I write about the car?')
    await jarvis.getByText('New brakes by May.').first().waitFor()
    await is('ready')
    await type('Anything big I still owe soon?')
    await jarvis.getByText('The next bill is Rent.').waitFor()
    await is('ready')
    await type('Will I need an umbrella on Friday?')
    const link = jarvis.getByTestId('jarvis-sources').getByRole('link', { name: 'Friday’s weather' })
    await link.waitFor()
    await is('ready')
    assert.deepEqual([await link.getAttribute('href'), await link.getAttribute('target')], ['https://weather.test/friday', '_blank'])
    assert.equal(cloud.asked.at(-1).tools.at(-1).name, 'web_search')
    await jarvis.getByText('What Claude was given').click()
    await jarvis.getByTestId('jarvis-sent').getByText('weather this Friday').waitFor()
    await p.screenshot({ path: `${OUT}/277-${name}-web.png` })
    await type('Actually, get rid of the haircut')
    await jarvis.getByTestId('jarvis-panel').getByText('goes to the Trash').waitFor()
    await is('ready')
    assert.equal(await jarvis.getByTestId('jarvis-sources').count(), 0)
    assert.equal(JSON.parse(await planOf(p)).trash?.length ?? 0, 0, 'nothing goes before a yes')
    await p.screenshot({ path: `${OUT}/277-${name}-delete.png` })
    await jarvis.getByRole('button', { name: 'Yes', exact: true }).click()
    await p.waitForFunction(async () => JSON.parse(await window.premiumPlannerStore.getItem('premium-planner:data')).trash?.length === 1)
    await is('ready')
    await jarvis.getByRole('button', { name: 'Undo' }).click()
    await p.waitForFunction(async () => !JSON.parse(await window.premiumPlannerStore.getItem('premium-planner:data')).trash?.length)
    assert.match(await planOf(p), /[Hh]aircut/)
    await is('ready')
    await jarvis.getByRole('button', { name: 'JARVIS settings' }).click()
    await gone()
    if (name === 'book') await p.getByRole('button', { name: /more settings/ }).click()
    const row = p.getByTestId('jarvis-everything').filter({ visible: true })
    await row.scrollIntoViewIfNeeded()
    assert.equal(await row.getByRole('switch').isChecked(), true)
    await p.getByTestId('jarvis-cost').filter({ visible: true }).getByText(/1¢|\$0\.01/).first().waitFor()
    await p.waitForTimeout(400)
    await p.screenshot({ path: `${OUT}/277-${name}-settings.png` })
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }
  await Promise.all([
    talkingFreely(claude, (t) => all(t, 'phone'), { jarvis: FULL, more, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    talkingFreely(claude, (t) => all(t, 'book'), { jarvis: FULL, more, journal: true, viewport: { width: 1180, height: 820 } }),
  ])
})

await step('Books (Step 282): what to read next names one book and why, on a computer, a phone and in the Heirloom', async () => {
  const at = (n) => `2028-01-${String(n).padStart(2, '0')}`
  const book = (id, title, status, more = {}) => ({ id, title, author: 'Test Author', status, progress: 0, rating: null, finishedOn: null, notes: '', isbn: '', cover: '', genre: 'Mystery', pages: 300, skip: false, createdAt: `${at(1)}T12:00:00.000Z`, ...more })
  const items = [
    book('d1', 'First Light (Harbour Lights, #1)', 'finished', { rating: 5, finishedOn: at(20) }),
    ...[2, 3, 4].map((n) => book(`d${n}`, `Test Case ${n}`, 'finished', { author: `Writer ${n}`, rating: 4, finishedOn: at(n) })),
    book('w1', 'Low Tide (Harbour Lights, #2)', 'want', { pages: 640 }),
    book('w2', 'High Water (Harbour Lights, #3)', 'want'),
    book('w3', 'Slim Test', 'want', { author: 'New One', pages: 140 }),
    book('w4', 'Test Stars', 'want', { author: 'New Two', genre: 'Science', createdAt: '2020-03-05T12:00:00.000Z' }),
    book('w5', 'Plain Test', 'want', { author: 'New Three', genre: '', pages: null }),
  ]
  const open = async (options, { journal = false, books = items } = {}) => {
    const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 1280, height: 820 }, ...options })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`next book: ${e.message}`))
    await p.route(/openlibrary\.org/, (route) => route.fulfill({ status: 404, body: '' }).catch(() => {}))
    await p.clock.setFixedTime(new Date('2028-02-10T12:00:00'))
    await p.addInitScript(([d, j]) => {
      if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
      if (j) localStorage.setItem('premium-planner:journal-look', 'on')
      sessionStorage.setItem('seeded', '1')
    }, [JSON.stringify({ version: 57, settings: { name: 'Test', backupAuto: false, look: 'wealth' }, tasks: [], projects: [], books: { items: books, goals: { 2028: 12 }, days: [] } }), journal])
    await p.goto(URL)
    const next = p.locator('.main:not(.is-picture)').getByTestId('next-book')
    return {
      own, p, next,
      title: async (want) => next.getByTestId('next-title').filter({ hasText: new RegExp(`^${want}$`) }).waitFor(),
      kept: (id, more) => p.waitForFunction(([id, more]) => {
        const b = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).books.items.find((x) => x.id === id)
        return Object.entries(more).every(([k, v]) => b[k] === v)
      }, [id, more]),
      fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
    }
  }

  const computer = async () => {
    const { own, p, next, title, kept, fits } = await open()
    try {
      await nav('Books', p)
      await title('Low Tide')
      assert.deepEqual(await next.locator('.nb-by span').allTextContents(), ['Test Author', 'Harbour Lights, book 2', '640 pages'])
      assert.deepEqual(await next.locator('.nb-why li').allTextContents(), ['It’s book 2 of Harbour Lights. You gave book 1 five stars.', '4 of your last 4 books were mystery.', 'But: It’s long: 640 pages. Your recent books run about 300.'])
      assert.deepEqual((await next.locator('.nb-others b').allTextContents()).sort(), ['Plain Test', 'Slim Test', 'Test Stars'])
      await fits()
      await p.screenshot({ path: `${OUT}/282-next-book.png` })
      // Another; one from the side; and each way of choosing.
      await next.getByRole('button', { name: 'Show another' }).click()
      await title('Slim Test')
      await next.getByRole('button', { name: 'Show Test Stars' }).click()
      await title('Test Stars')
      for (const [way, first] of [['Something short', 'Slim Test'], ['A change', 'Test Stars'], ['Waiting longest', 'Test Stars'], ['Best match', 'Low Tide']]) {
        await next.getByRole('button', { name: way }).click()
        await title(first)
        assert.equal(await next.getByRole('button', { name: way }).getAttribute('aria-pressed'), 'true')
      }
      // Not for me: it stays on the list and isn't suggested, and it can be taken back here or in its form.
      await next.getByRole('button', { name: 'Not for me: Low Tide' }).click()
      await kept('w1', { skip: true, status: 'want' })
      await next.getByText('Low Tide won’t be suggested again. It’s still on your list.').waitFor()
      await next.getByRole('button', { name: 'Undo' }).click()
      await title('Low Tide')
      await kept('w1', { skip: false })
      await next.getByRole('button', { name: 'Not for me: Low Tide' }).click()
      await title('Slim Test')
      await p.getByTestId('book-row').getByRole('button', { name: 'Low Tide' }).click()
      const form = p.getByTestId('book-form')
      assert.ok(await form.getByLabel('Don’t suggest this one').isChecked())
      await form.getByLabel('Don’t suggest this one').uncheck()
      await form.getByLabel('Pages (optional)').fill('0')
      await form.getByRole('button', { name: 'Save' }).click()
      await form.getByText('Pages must be a whole number from 1 to 9999.').waitFor()
      await form.getByLabel('Pages (optional)').fill('310')
      await form.getByLabel('Genre (optional)').fill('Sea stories')
      await form.getByRole('button', { name: 'Save' }).click()
      await kept('w1', { skip: false, pages: 310, genre: 'Sea stories' })
      // Start reading it: the next one is up, and Undo puts it back.
      await next.getByRole('button', { name: 'Best match' }).click()
      await title('Low Tide')
      await next.getByRole('button', { name: 'Start reading Low Tide' }).click()
      await kept('w1', { status: 'reading' })
      await p.getByTestId('reading-now').getByText('Low Tide').waitFor()
      await title('High Water')
      assert.match(await next.locator('.nb-why li').first().textContent(), /^It’s book 3 of Harbour Lights\./)
      await next.getByRole('button', { name: 'Undo' }).click()
      await kept('w1', { status: 'want' })
      await title('Low Tide')
    } finally {
      await own.close()
    }
  }

  const phone = async (journal) => {
    const { own, p, next, title, kept, fits } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, { journal })
    try {
      await p.getByRole('button', { name: 'Life', exact: true }).last().click()
      await p.getByRole('button', { name: 'Books', exact: true }).first().click()
      await title('Low Tide')
      await p.getByText('You aren’t reading anything right now.').waitFor()
      await fits()
      await p.screenshot({ path: `${OUT}/282-next-book-phone${journal ? '-heirloom' : ''}.png`, fullPage: true })
      await next.getByRole('button', { name: 'Start reading Low Tide' }).click()
      await kept('w1', { status: 'reading' })
      await p.getByTestId('book-row').getByText('Low Tide').waitFor()
      await p.getByRole('tab', { name: /^Want/ }).click()
      await next.waitFor({ state: 'detached' })
    } finally {
      await own.close()
    }
  }

  // In the book it lies under the shelf, whole and on its own page, with a year of many books above it too.
  const heirloom = async (viewport, more) => {
    const many = Array.from({ length: more }, (_, n) => book(`m${n}`, `Shelf Test ${n}`, 'finished', { author: `Shelf ${n}`, rating: 4, finishedOn: at(1) }))
    const { own, p, next, title, kept } = await open({ viewport }, { journal: true, books: [...items, ...many] })
    try {
      await bookPage(501, p)
      await title('Low Tide')
      const box = await next.locator('.nb-card').boundingBox()
      const page = await p.locator('.jr-shelf').boundingBox()
      assert.ok(await next.locator('.nb-card').isVisible(), 'the card is on the page, not on a note')
      assert.ok(box.y > page.y + page.height - 1 && box.y + box.height < viewport.height - 40, 'under the shelf and above the foot of the page')
      assert.ok(box.x + box.width < viewport.width / 2, 'not across the fold')
      await p.screenshot({ path: `${OUT}/282-next-book-heirloom-${viewport.width}-${more}.png` })
      await next.getByRole('button', { name: 'Show another' }).click()
      await title('Slim Test')
      await next.getByRole('button', { name: 'Start reading Slim Test' }).click()
      await kept('w3', { status: 'reading' })
      await p.getByTestId('reading-now').getByText('Slim Test').waitFor()
    } finally {
      await own.close()
    }
  }
  await Promise.all([computer(), phone(false), phone(true), heirloom({ width: 1280, height: 820 }, 0), heirloom({ width: 1280, height: 820 }, 14), heirloom({ width: 1024, height: 768 }, 14)])
})

await step('Travel’s Map (Step 289): your trips on a globe, on a computer, a phone and in the Heirloom, with the years, a home town and a place put on it by hand', async () => {
  const stop = (id, trip, destination, state, start, more = {}) => ({ id, trip, destination, city: destination, state, country: 'United States', start, rating: null, visitAgain: '', ...more })
  const travel = {
    trips: [{ id: 't1', name: 'September 2028 Test Cruise', status: 'booked', startDate: '2028-09-01', endDate: '2028-09-08', destination: 'Aruba · Testville Bay' }],
    stops: [
      stop('s1', 'March 2020 Lakes Trip', 'Milwaukee', 'Wisconsin', '2020-03', { rating: 8, visitAgain: 'yes' }),
      stop('s2', 'March 2020 Lakes Trip', 'Duluth', 'Minnesota', '2020-03'),
      stop('s3', 'June 2024 Lakes Again', 'Milwaukee', 'Wisconsin', '2024-06'),
      stop('s4', 'Trips in my home state', '', 'Ohio', ''),
    ],
    experiences: [{ id: 'e1', name: 'Lakefront walk', city: 'Milwaukee', state: 'Wisconsin', country: 'United States', rating: 9, favorite: true }],
    places: { states: ['Wisconsin', 'Minnesota'], countries: [{ name: 'United States', kind: 'country' }] },
  }
  const open = async (options, { journal = false, data = travel } = {}) => {
    const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 1280, height: 860 }, ...options })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`map: ${e.message}`))
    await p.clock.setFixedTime(new Date('2028-02-10T12:00:00'))
    await p.addInitScript(([d, j]) => {
      if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
      if (j) localStorage.setItem('premium-planner:journal-look', 'on')
      sessionStorage.setItem('seeded', '1')
    }, [JSON.stringify({ version: 61, settings: { name: 'Test', backupAuto: false, look: 'wealth' }, tasks: [], projects: [], travel: data }), journal])
    await p.goto(URL)
    const main = p.locator('.main:not(.is-picture)')
    const globe = main.getByTestId('globe')
    return {
      own, p, main, globe,
      card: main.getByTestId('atlas-card'),
      trips: main.getByTestId('atlas-trips').getByRole('button'),
      pin: (name) => globe.getByTestId('globe-pin').filter({ hasText: name }),
      view: async () => [Number(await globe.getAttribute('data-zoom')), ...(await globe.getAttribute('data-at')).split(',').map(Number)],
      atlas: () => p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).travel.atlas),
      drawn: () => globe.locator('canvas').evaluate((c) => new Set(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).size > 20),
      fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
    }
  }

  const computer = async () => {
    const { own, p, main, globe, card, trips, pin, view, atlas, drawn, fits } = await open()
    try {
      await nav('Travel', p)
      await main.locator('.view-switch, .segmented').getByText('Map', { exact: true }).click()
      await main.getByRole('heading', { name: 'You’ve been to 2 places since 2020' }).waitFor()
      await globe.waitFor()
      assert.deepEqual(await trips.locator('span').allTextContents(), ['Test Cruise', 'Lakes Again', 'Lakes Trip'])
      assert.equal(await pin('Milwaukee').getAttribute('aria-label'), 'Milwaukee, 2 visits')
      assert.ok(await drawn(), 'the land is drawn')
      await fits()
      await p.screenshot({ path: `${OUT}/289-map.png` })
      // A place: its visits, what was done there, and the trip it was on.
      await pin('Milwaukee').click()
      await card.getByRole('heading', { name: 'Milwaukee' }).waitFor()
      assert.deepEqual(await card.locator('.at-visit').allTextContents(), ['Lakes AgainJun 2024', 'Lakes Trip8 of 10Mar 2020'])
      assert.match(await card.textContent(), /★ Lakefront walk9 of 10.*You’d go back\./)
      await card.getByRole('button', { name: /^Lakes Trip/ }).click()
      await card.getByRole('heading', { name: 'Lakes Trip' }).waitFor()
      assert.deepEqual(await card.locator('.at-stops button').allTextContents(), ['Milwaukee', 'Duluth'])
      await card.getByRole('button', { name: 'Close' }).click()
      // Turning it: by dragging, by scrolling, by the buttons and by the keys.
      const [zoom, lon] = await view()
      const box = await globe.boundingBox()
      const mid = [box.x + box.width / 2, box.y + box.height * 0.6]
      await p.mouse.move(...mid)
      await p.mouse.down()
      await p.mouse.move(mid[0] - 60, mid[1], { steps: 4 })
      await p.mouse.up()
      await p.waitForFunction((was) => Number(document.querySelector('[data-testid=globe]').dataset.at.split(',')[0]) > was + 1, lon)
      assert.equal(await card.count(), 0, 'dragging opens nothing')
      await p.mouse.wheel(0, -300)
      await p.waitForFunction((was) => Number(document.querySelector('[data-testid=globe]').dataset.zoom) > was * 1.3, zoom)
      await globe.getByRole('button', { name: 'Whole globe' }).click()
      await p.waitForFunction(() => document.querySelector('[data-testid=globe]').dataset.zoom === '1.00')
      await globe.getByRole('button', { name: 'Your trips' }).click()
      await p.waitForFunction((was) => Math.abs(Number(document.querySelector('[data-testid=globe]').dataset.zoom) - was) < 0.02, zoom)
      await globe.focus()
      await p.keyboard.press('ArrowRight')
      await p.waitForFunction((was) => Number(document.querySelector('[data-testid=globe]').dataset.at.split(',')[0]) > was + 1, lon)
      // The years: slid back, only the first trip is there; played, it ends with all of them.
      const years = main.getByTestId('atlas-years')
      await years.getByRole('slider').focus()
      await p.keyboard.press('Home')
      await main.getByTestId('atlas-when').getByText('By January 2020: 0 places').waitFor()
      for (let i = 0; i < 2; i++) await p.keyboard.press('ArrowRight')
      await main.getByTestId('atlas-when').getByText('By March 2020: 2 places').waitFor()
      assert.equal(await pin('Aruba').count(), 0)
      assert.equal(await pin('Milwaukee').getAttribute('aria-label'), 'Milwaukee')
      await years.getByRole('button', { name: 'Play the years' }).click()
      await main.getByTestId('atlas-when').getByText('All your trips').waitFor()
      await years.getByRole('button', { name: 'Play the years' }).waitFor()
      // Home starts in the middle of its state; a town makes it exact.
      await main.getByText('Trips start from the middle of Ohio for now.').waitFor()
      await main.getByRole('button', { name: 'Set your home town' }).click()
      const placing = main.getByTestId('atlas-placing')
      await placing.getByLabel('Type a town near it').fill('dayton')
      await placing.getByRole('button', { name: 'Dayton, Ohio' }).click()
      await placing.getByRole('button', { name: 'Save' }).click()
      await main.getByText('Trips start from Dayton.').waitFor()
      assert.deepEqual((await atlas()).home, { name: 'Dayton', at: [-84.19, 39.76] })
      // A place the map doesn't know is put on it by pressing the globe.
      await main.getByTestId('atlas-lost').getByRole('button', { name: 'Testville Bay' }).click()
      assert.ok(await placing.getByRole('button', { name: 'Save' }).isDisabled())
      const now = await globe.boundingBox()
      await p.mouse.click(now.x + now.width / 2, now.y + now.height * 0.7)
      await placing.getByRole('button', { name: 'Save' }).click()
      await pin('Testville Bay').waitFor({ state: 'attached' })
      assert.equal(await main.getByTestId('atlas-lost').count(), 0)
      assert.equal(Object.keys((await atlas()).pins).length, 1)
      await trips.first().click()
      await card.getByRole('button', { name: 'Open the trip plan' }).click()
      await globe.waitFor({ state: 'detached' })
      // Kept when the planner is opened again.
      await p.waitForFunction(() => Boolean(window.premiumPlannerStore))
      assert.equal((await atlas()).home.name, 'Dayton')
    } finally {
      await own.close()
    }
  }

  const phone = async (journal) => {
    const { own, p, main, globe, card, trips, pin, drawn, fits } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, { journal })
    try {
      await phoneGo(p, 'Travel')
      await main.getByTestId('trip-phone-map').click()
      await main.getByRole('heading', { name: 'You’ve been to 2 places since 2020' }).waitFor()
      await globe.waitFor()
      assert.ok(await drawn())
      await fits()
      await p.screenshot({ path: `${OUT}/289-map-phone${journal ? '-heirloom' : ''}.png`, fullPage: true })
      await pin('Duluth').tap()
      await card.getByRole('heading', { name: 'Duluth' }).waitFor()
      await trips.first().tap()
      await card.getByRole('heading', { name: 'Test Cruise' }).waitFor()
      const box = await globe.boundingBox()
      assert.ok(box.y > 0 && box.y < 300, 'the globe comes back into sight')
      await fits()
      await main.getByRole('button', { name: 'Travel', exact: true }).last().click()
      await main.getByTestId('trip-phone-map').waitFor()
    } finally {
      await own.close()
    }
  }

  const heirloom = async (viewport) => {
    const { own, p, main, globe, card, trips, pin, drawn } = await open({ viewport }, { journal: true })
    try {
      await bookPage(408, p)
      await globe.waitFor()
      assert.ok(await drawn())
      await p.waitForTimeout(400)
      for (const what of ['globe', 'atlas-years']) {
        const b = await main.getByTestId(what).boundingBox()
        assert.ok(b.x >= 0 && b.x + b.width < viewport.width / 2 + 2 && b.y + b.height < viewport.height - 30, `${what} is whole, on the left page`)
      }
      assert.ok((await trips.first().boundingBox()).x > viewport.width / 2 - 2, 'the trips are on the right page')
      await p.screenshot({ path: `${OUT}/289-map-heirloom-${viewport.width}.png` })
      await pin('Milwaukee').click()
      await card.getByRole('heading', { name: 'Milwaukee' }).waitFor()
      await card.getByRole('button', { name: 'Close' }).click()
      await trips.first().waitFor()
      // The arrow keys turn the globe while it's picked, not the page.
      await globe.focus()
      await p.keyboard.press('ArrowRight')
      await globe.waitFor()
    } finally {
      await own.close()
    }
  }

  const empty = async () => {
    const { own, main, globe, p, fits } = await open({}, { data: {} })
    try {
      await nav('Travel', p)
      await main.locator('.view-switch, .segmented').getByText('Map', { exact: true }).click()
      await globe.waitFor()
      await main.getByText('Places appear here from your trip journal and the trips you plan.').waitFor()
      await fits()
    } finally {
      await own.close()
    }
  }
  await Promise.all([computer(), phone(false), phone(true), heirloom({ width: 1280, height: 820 }), heirloom({ width: 1024, height: 768 }), empty()])
})

await step('Projects at your own pace (Step 290): a template, working on a session, pausing, a missed day, notes, a copy and a file, on a computer, a phone and in the Heirloom', async () => {
  const task = (id, title, more = {}) => ({ id, title, projectId: 'g', category: 'household', duration: 60, createdAt: '2028-02-01T12:00:00.000Z', updatedAt: '2028-02-01T12:00:00.000Z', subtasks: [{ id: `${id}a`, title: `${title} first`, done: false }, { id: `${id}b`, title: `${title} second`, done: false }], ...more })
  const seed = {
    version: 63,
    settings: { name: 'Test', backupAuto: false, look: 'wealth' },
    projects: [{ id: 'g', name: 'Test garage', color: '#ffa25e', ownPace: true, targetDate: '2028-02-05', createdAt: '2028-02-01T12:00:00.000Z' }, { id: 'x', name: 'Test taxes', color: '#7db8ff', createdAt: '2028-02-01T12:00:00.000Z' }],
    tasks: [
      task('t1', 'Tools', { completed: true, completedAt: '2028-02-03T15:00:00.000Z', closedOn: '2028-02-03' }),
      task('t2', 'Shelves', { dueDate: '2028-02-08', time: '10:00' }), // missed, two days ago
      task('t3', 'Boxes', { dueDate: '2028-02-10' }),
      task('t4', 'Floor'),
      task('x1', 'Test receipts', { projectId: 'x' }),
    ],
  }
  const open = async (options = {}, journal = false) => {
    const own = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 1280, height: 860 }, ...options })
    const p = await own.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(`own pace: ${e.message}`))
    await p.clock.setFixedTime(new Date('2028-02-10T12:00:00')) // a Thursday
    await p.addInitScript(([d, j]) => {
      if (!sessionStorage.getItem('seeded')) localStorage.setItem('premium-planner:data', d)
      if (j) localStorage.setItem('premium-planner:journal-look', 'on')
      sessionStorage.setItem('seeded', '1')
    }, [JSON.stringify(seed), journal])
    await p.goto(URL)
    const main = p.locator('.main:not(.is-picture)')
    return {
      own, p, main,
      dialog: p.getByRole('dialog'),
      saved: () => p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))),
      titles: (id) => main.getByTestId(`sessions-${id}`).locator('.op-name b').allTextContents(),
      fits: async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways'),
    }
  }
  const garage = (p) => p.locator('nav[aria-label="Projects"] .nav-item', { hasText: 'Test garage' })

  const computer = async () => {
    const { own, p, main, dialog, saved, titles, fits } = await open()
    try {
      await nav('Projects', p)
      const row = main.getByTestId('project-row').filter({ hasText: 'Test garage' })
      assert.match(await row.textContent(), /1 of 4 done.*Boxes.*Today.*your own pace/)
      assert.match(await main.getByTestId('projects-strip').textContent(), /Late0nothing late/)
      await garage(p).click()
      // The missed session is waiting again, with no day and nothing red.
      assert.deepEqual([await titles('dated'), await titles('waiting')], [['Boxes'], ['Shelves', 'Floor']])
      assert.equal((await saved()).tasks.find((t) => t.id === 't2').dueDate ?? null, null)
      assert.equal(await main.getByText(/late|overdue/i).count(), 0)
      assert.match(await main.getByTestId('project-status').textContent(), /In progress/)
      assert.match(await main.getByTestId('stat-project-started').textContent(), /Feb 3/)
      await fits()
      await p.screenshot({ path: `${OUT}/290-own-pace.png` })

      // Work on one: a step, a note, and pause.
      await main.getByRole('button', { name: 'Shelves', exact: false }).filter({ hasText: '2 steps' }).click()
      await dialog.getByText('Test garage · Session 2 of 4 · 1h').waitFor()
      await dialog.getByRole('checkbox', { name: 'Shelves first' }).click()
      await dialog.getByText('Steps, 1 of 2').waitFor()
      await dialog.getByLabel('What I got done (optional)').fill('One wall is up')
      await p.screenshot({ path: `${OUT}/290-session.png` })
      await dialog.getByRole('button', { name: 'Pause for now' }).click()
      await dialog.waitFor({ state: 'detached' })
      assert.deepEqual(await titles('begun'), ['Shelves'])
      assert.match(await main.getByTestId('project-note').first().textContent(), /Feb 10 · Shelves.*One wall is up/)
      // A note typed and not kept is asked about.
      await main.getByRole('button', { name: 'Continue Shelves' }).click()
      assert.equal(await dialog.getByRole('checkbox', { name: 'Shelves first' }).getAttribute('aria-checked'), 'true')
      await dialog.getByLabel('What I got done (optional)').fill('Oops')
      await p.keyboard.press('Escape')
      await dialog.getByTestId('modal-ask').getByRole('button', { name: 'Discard' }).click()
      // Finish it, take that back, and finish it again.
      await main.getByRole('button', { name: 'Continue Shelves' }).click()
      await dialog.getByRole('button', { name: 'Finish session' }).click()
      assert.match(await main.getByTestId('stat-project-done').textContent(), /2 of 4/)
      await p.getByRole('button', { name: 'Undo' }).click()
      assert.match(await main.getByTestId('stat-project-done').textContent(), /1 of 4/)

      // A day, a time, and neither.
      await main.getByRole('button', { name: 'Add a date to Floor' }).click()
      await dialog.getByLabel('Day', { exact: true }).and(p.locator('input')).fill('2028-02-15')
      await dialog.getByLabel('Time', { exact: true }).fill('10:00')
      await dialog.getByRole('button', { name: 'Close' }).click()
      assert.match(await main.getByTestId('sessions-dated').textContent(), /Boxes.*Floor.*Tue, Feb 15 · 10:00 AM/)
      await main.getByRole('button', { name: 'Move Floor' }).click()
      await dialog.locator('.op-opt', { hasText: 'Not scheduled' }).click()
      await dialog.getByRole('button', { name: 'Close' }).click()
      assert.deepEqual(await titles('waiting'), ['Floor'])
      const floor = (await saved()).tasks.find((t) => t.id === 't4')
      assert.deepEqual([floor.dueDate, floor.time], [null, null])

      // Pause the project; working on it goes on with it.
      await main.getByRole('button', { name: 'Pause', exact: true }).click()
      await main.getByTestId('project-status').getByText('Paused').waitFor()
      assert.match(await p.locator('nav[aria-label="Projects"] .nav-project').nth(1).textContent(), /Test garage/, 'below the ones going on')
      await main.getByRole('button', { name: 'Continue Shelves' }).click()
      await dialog.getByRole('checkbox', { name: 'Shelves second' }).click()
      await dialog.getByRole('button', { name: 'Close' }).click()
      await main.getByTestId('project-status').getByText('In progress').waitFor()

      // Notes by hand: write, change, delete.
      await main.getByRole('button', { name: '+ Add a note' }).click()
      await dialog.getByLabel('Note').fill('Buy hooks')
      await dialog.getByRole('button', { name: 'Save note' }).click()
      await main.getByTestId('project-note').filter({ hasText: 'Buy hooks' }).click()
      await dialog.getByRole('button', { name: 'Delete' }).click()
      await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
      assert.equal(await main.getByTestId('project-note').count(), 1)

      // The Agenda leaves waiting sessions out; today's opens in its own window from there.
      await nav('Today', p)
      await main.getByText('Boxes', { exact: true }).first().click()
      await dialog.getByText('Test garage · Session 3 of 4 · 1h').waitFor()
      await dialog.getByRole('button', { name: 'Edit' }).click()
      await dialog.getByText('Edit task').waitFor()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await nav('Upcoming', p)
      await main.getByTestId('upcoming-nodate').getByText('Test receipts').waitFor()
      assert.doesNotMatch(await main.getByTestId('upcoming-nodate').textContent(), /Floor|Shelves/)

      // A new one from a template, then one copied from your own.
      await nav('Projects', p)
      await main.getByRole('button', { name: 'New project' }).click()
      await dialog.locator('.op-opt', { hasText: 'Closet' }).click()
      await dialog.getByText('Adds 4 sessions with steps and times. No dates are set.').waitFor()
      assert.ok(await dialog.getByRole('switch', { name: 'At my own pace' }).isChecked())
      await p.screenshot({ path: `${OUT}/290-new-project.png` })
      await dialog.getByRole('button', { name: 'Create project' }).click()
      await main.getByRole('heading', { level: 1, name: 'Closet organizing' }).waitFor()
      assert.equal((await titles('waiting')).length, 4)
      assert.match(await main.getByTestId('project-status').textContent(), /Not started/)
      await nav('Projects', p)
      await main.getByRole('button', { name: 'New project' }).click()
      await dialog.locator('.op-opt', { hasText: 'A project I’ve done…' }).click()
      await dialog.getByLabel('Project to copy').selectOption({ label: 'Test garage' })
      assert.equal(await dialog.getByPlaceholder('e.g. Air Force Enlistment').inputValue(), 'Test garage, Feb 2028')
      await dialog.getByRole('button', { name: 'Create project' }).click()
      await main.getByRole('heading', { level: 1, name: 'Test garage, Feb 2028' }).waitFor()
      assert.deepEqual(await titles('waiting'), ['Tools', 'Shelves', 'Boxes', 'Floor'])

      // One from a file, which adds nothing the second time.
      await nav('Settings', p)
      const file = { app: 'premium-planner', kind: 'project', project: { name: 'Test attic', sessions: [{ title: 'Trunks', minutes: 45, steps: ['Open', 'Sort'] }, { title: 'Rafters', minutes: 30 }] } }
      const bring = () => p.getByTestId('project-import-input').setInputFiles({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
      await bring()
      assert.match(await dialog.getByTestId('project-import-sessions').textContent(), /New project: Test attic.*Trunks45m · 2 steps.*Rafters30m/)
      await dialog.getByRole('button', { name: 'Import project' }).click()
      await dialog.waitFor({ state: 'detached' })
      await bring()
      await dialog.getByText('Everything in this file is already in the app.').waitFor()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      const d = await saved()
      const attic = d.projects.find((x) => x.name === 'Test attic')
      assert.deepEqual([attic.ownPace, d.tasks.filter((t) => t.projectId === attic.id).length], [true, 2])
    } finally {
      await own.close()
    }
  }

  const phone = async (journal) => {
    const { own, p, main, dialog, titles, fits } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, journal)
    try {
      await phoneGo(p, 'Projects')
      await main.getByTestId('project-row').filter({ hasText: 'Test garage' }).getByRole('button').tap()
      await main.getByText('In progress · your own pace').waitFor()
      assert.deepEqual(await titles('waiting'), ['Shelves', 'Floor'])
      await fits()
      await p.screenshot({ path: `${OUT}/290-own-pace-phone${journal ? '-heirloom' : ''}.png`, fullPage: true })
      await main.getByRole('button', { name: 'Add a date to Floor' }).tap()
      await dialog.locator('.op-opt', { hasText: 'Saturday' }).tap()
      await fits()
      await p.screenshot({ path: `${OUT}/290-session-phone${journal ? '-heirloom' : ''}.png` })
      await dialog.getByRole('button', { name: 'Close' }).tap()
      assert.match(await main.getByTestId('sessions-dated').textContent(), /Boxes.*Floor.*Sat, Feb 12/)
      await main.getByRole('button', { name: 'Pause this project' }).tap()
      await main.getByText('Paused · your own pace').waitFor()
    } finally {
      await own.close()
    }
  }

  const heirloom = async () => {
    const { own, p, main, dialog } = await open({ viewport: { width: 1280, height: 820 } }, true)
    try {
      await bookPage(210, p)
      const steps = main.getByTestId('project-tasks')
      await steps.getByText('1 of 4 done · In progress').waitFor()
      assert.deepEqual(await steps.locator('.op-name b').allTextContents(), ['Boxes', 'Shelves', 'Floor'])
      assert.match(await main.getByTestId('blueprint-next').textContent(), /next: Boxes/)
      await p.waitForTimeout(400)
      const notes = await main.getByTestId('project-notes').boundingBox()
      assert.ok(notes && notes.x + notes.width < 642 && notes.y + notes.height < 790, 'the notes lie on the left page')
      await p.screenshot({ path: `${OUT}/290-own-pace-heirloom.png` })
      await steps.getByRole('button', { name: 'Move Boxes' }).click()
      await dialog.locator('.op-opt', { hasText: 'Not scheduled' }).click()
      await dialog.getByRole('button', { name: 'Finish session' }).click()
      await steps.getByText('2 of 4 done · In progress').waitFor()
    } finally {
      await own.close()
    }
  }
  await Promise.all([computer(), phone(false), phone(true), heirloom()])
})

await step('No errors in the browser console', async () => {
  assert.deepEqual(errors, [])
})

await browser.close()
server.kill()
if (COPY) rmSync(COPY, { recursive: true, force: true })

console.log(results.join('\n'))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
