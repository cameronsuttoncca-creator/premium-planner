// End-to-end test: opens the real app in a browser and clicks through it
// like a person would. Run with: npm run build && npm run test:e2e
// (Needs Playwright installed; used during development.)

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
writeFileSync(join(DIST, 'index.html'), builtPage.replace(/(name="sign-in-service" content=")[^"]*"/, '$1"'))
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
    results.push(`FAIL  ${name}\n      ${process.env.VERBOSE ? e.message.split('\n').slice(0, 8).join(' | ') : e.message.split('\n')[0]}${(e.stack ?? '').match(/e2e\.mjs:\d+/) ? ` (${e.stack.match(/e2e\.mjs:\d+/)[0]})` : ''}`)
    // A failed phone check must not leave the later computer checks at phone size.
    await page.setViewportSize({ width: 1280, height: 820 }).catch(() => {})
  } finally {
    clearTimeout(timer)
  }
  if (process.env.VERBOSE) console.log(results.at(-1))
}

const browser = await chromium.launch()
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

// Step 153: pages are reached from the navy top bar. Home, Learning and Settings sit on the bar;
// every other page is in its section's menu (Wealth, Planner or Life), opened first if it's closed.
async function nav(name, pg = page) {
  const label = name === 'Dashboard' ? 'Home' : name
  await pg.locator('.topnav-nav').waitFor() // after a reload the bar may not be drawn yet
  // Settings is always on the bar, so wait for it: a quick look can land while a page is still reloading (Step 194).
  if (label === 'Settings') return pg.locator('.topnav .nav-settings').click()
  const direct = pg.locator('.topnav-nav > .nav-item, .topnav .nav-settings', { hasText: label })
  if (await direct.count()) return direct.first().click()
  const item = pg.locator('.topnav-menu .nav-item', { hasText: label }).first()
  if (!(await item.isVisible())) await item.locator('xpath=ancestor::div[contains(@class,"topnav-section")]').locator('.topnav-link').click()
  await item.click()
}

/** Close a form with something typed in it: it asks first (Step 195). */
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
  if (category) await page.getByLabel('Category', { exact: true }).selectOption({ label: category })
  if (notes) await page.getByPlaceholder('Optional details').fill(notes)
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click()
}

await page.goto(URL)

await step('App opens on Home with a greeting; the Wealth overview is first under Wealth', async () => {
  await page.getByRole('heading', { level: 1 }).waitFor()
  // Step 154: the app opens on Home: five rooms (Wealth, Planner, Life, Savings, Learning) and the next 7 days.
  assert.match(await page.getByRole('heading', { level: 1 }).textContent(), /^Good (morning|afternoon|evening)\.$/)
  assert.equal(await page.locator('.topnav-nav > .nav-item.is-active').textContent(), 'Home')
  assert.equal(await page.getByRole('navigation', { name: 'Main' }).locator('.nav-item').first().textContent(), 'Home')
  assert.deepEqual(await page.locator('.hr-room').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label'))), ['Wealth', 'Planner', 'Life', 'Savings', 'Learning'])
  assert.equal(await page.getByTestId('home-day').count(), 7, 'the next 7 days')
  assert.equal(await page.getByTestId('life-hero-line').textContent(), 'No tasks due today')
  assert.equal(await page.getByRole('button', { name: 'Edit Dashboard' }).count(), 0, 'every panel shows on a computer')
  await page.screenshot({ path: `${OUT}/01-empty-dashboard.png` })
  // Step 155: the Wealth overview (OV1), first under Wealth, with the date in its eyebrow line.
  await nav('Wealth overview')
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Where you stand')
  assert.match(await page.locator('.wo-eyebrow').textContent(), /^Wealth · Overview · \w+day, \w+ \d+$/)
  assert.equal(await page.locator('[role=group][aria-label="Wealth"]').locator('.nav-item').first().textContent(), 'Wealth overview')
  await nav('Today')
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
  const labels = await page.getByLabel('Category', { exact: true }).locator('option').allTextContents()
  assert.deepEqual(labels, ['Personal', 'Work', 'Education', 'Health & Fitness', 'Finance', 'Household', 'Errands', 'Travel', 'Administrative', 'Air Force Prep', 'Other'])
  await page.keyboard.press('Escape')
})

await step('Upcoming (Step 78): a countdown grouped This week / Next week / Later, with No due date and Waiting on the side', async () => {
  await nav('Upcoming')
  // Step 170 (UP1): the computer headline counts the open tasks ahead.
  assert.match(await page.getByTestId('upcoming-headline').textContent(), /^\d+ open tasks? ahead$/)
  // Which group a date falls in depends on today's weekday (weeks start on Monday).
  const groupOf = (n) => {
    const d = new Date()
    const toSunday = (7 - d.getDay()) % 7
    return n <= toSunday ? 'week' : n <= toSunday + 7 ? 'next' : 'later'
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
  assert.match(await card.textContent(), /^Next up · HighBook dentist\w+, \w+ \d+ · in 4 days · Health & FitnessDone$/)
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
  await page.getByText('"Someday idea" will be permanently deleted.').waitFor()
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


// Step 92: on a phone, pages are reached through a section hub: tap Planner, Money or Life in the
// bottom bar, then the page's row in the hub.
const HUB_FOR = {
  'Wealth overview': 'Wealth', Budget: 'Wealth', Bills: 'Wealth', Paychecks: 'Wealth', 'Card Guide': 'Wealth', Transactions: 'Wealth', 'Financial Calendar': 'Wealth', 'Other Financials': 'Wealth', 'Monthly Report': 'Wealth',
  Today: 'Planner', Upcoming: 'Planner', Planner: 'Planner', 'Habits & Routines': 'Planner', 'Important Dates': 'Planner', Completed: 'Planner', Notes: 'Planner',
  Health: 'Life', Travel: 'Life', 'Bucket List': 'Life', Books: 'Life', Recipes: 'Life', Learning: 'Life', 'Year in review': 'Life', Settings: 'Life',
}
async function phoneGo(pg, label) {
  const hub = HUB_FOR[label]
  await pg.locator('.tab-bar .tab', { hasText: hub }).click()
  await pg.getByTestId(`hub-${hub === 'Wealth' ? 'money' : hub.toLowerCase()}`).waitFor()
  await pg.locator('.hub-row', { has: pg.locator('.hub-label', { hasText: new RegExp(`^${label.replace(/[&?]/g, '.')}$`) }) }).click()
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
// Step 151: Flashcards and Exams are reached from the Learning center's Practice tab.
const openFlashcards = async () => {
  await page.getByTestId('learning-index-practice').click()
  await page.getByTestId('learning-pr-decks').getByRole('button', { name: /^All cards/ }).click()
  await page.getByTestId('learning-cards').getByRole('tab', { name: /^Decks/ }).click()
}
const openExamsPage = async () => {
  await page.getByTestId('learning-index-practice').click()
  await page.getByTestId('learning-pr-saved').getByRole('button', { name: /^Question bank/ }).click()
}
// Step 151: a study plan (course) opens from its subject's Study plan tab.
const openPlan = async (subject, plan) => {
  await page.getByTestId('learning-index-subjects').click()
  await page.getByTestId('learning-studying').locator('.lc-studying', { hasText: subject }).click()
  await page.getByTestId('learning-subject').getByRole('tab', { name: /^Study plan/ }).click()
  await page.getByTestId('learning-subject-plan').filter({ hasText: plan }).getByRole('button', { name: 'Whole plan ›' }).click()
}
// Step 193: an item on Home's Needs you list, with the whole list open.
const need = async (on, id) => {
  const all = on.getByTestId('needs-box').getByRole('button', { name: 'See all' })
  if (await all.count()) await all.click()
  return on.locator(`[data-testid="needs-item"][data-need^="${id}"]`)
}
const openSettings = async (section, on = page) => {
  await nav('Settings', on)
  await on.getByTestId('settings-section').filter({ hasText: section }).first().click()
}
// Step 67: the phone's Financial Dashboard (under More) keeps the money cards: Bills & payments,
// Budget, Other Financials and Money insights. phoneMoney() switches to phone size and opens it;
// deskAgain() goes back to computer size. lifePanel() is a panel on the new (Planner & Life) Dashboard.
async function phoneMoney() {
  // Step 98: the phone's Money hub has no Financial Dashboard row, so open it on the computer first.
  await deskAgain()
  await goTo('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('heading', { name: 'Wealth overview', level: 1 }).waitFor()
}
// Step 154: the old panels are now parts of the Home rooms (Tasks, Habits and Projects in Planner; Travel, Health and Important dates in Life).
const lifePanel = (name) => page.locator(`[data-home-part="${name}"]`)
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
// Step 153: projects live in the Planner menu, so open it before clicking one.
const openPlannerMenu = async () => { if (!(await page.locator('.topnav-menu.is-open [aria-label="Projects"]').count())) await page.locator('.topnav-link', { hasText: 'Planner' }).click() }

await step('Projects: the two starter projects are in the sidebar', async () => {
  await goTo('Today')
  assert.equal(await projectNav('Air Force Preparation').count(), 1)
  assert.equal(await projectNav('Personal Finances').count(), 1)
})

await step('Projects: create a project (name required, no duplicates)', async () => {
  await openPlannerMenu()
  await page.getByRole('button', { name: 'New project' }).click()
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
  assert.match(await page.locator('.section-tab.is-active').textContent(), /^Projects$/)
  const rows = page.getByTestId('project-row')
  assert.equal(await rows.count(), 3)
  assert.match(await rows.first().textContent(), /Garage cleanup.*1 of 1 done.*All done.*30 days left/, 'the one with a target date is first')
  assert.match(await rows.filter({ hasText: 'Air Force Preparation' }).textContent(), /0 of 1 done.*Run 2 miles.*no target/)
  await page.screenshot({ path: `${OUT}/177-projects.png` })
  // The next task opens its form; the project name opens the project, still under the Projects tab.
  await rows.filter({ hasText: 'Air Force Preparation' }).locator('.pj-next').click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await rows.first().locator('.pj-name').click()
  await page.getByRole('heading', { level: 1, name: 'Garage cleanup' }).waitFor()
  assert.match(await page.locator('.section-tab.is-active').textContent(), /^Projects$/)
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
  assert.deepEqual(await secs.locator('b').allTextContents(), ['You', 'Categories', 'Money', 'Devices & sync', 'Health', 'Backups', 'Import'])
  assert.match(await secs.filter({ hasText: 'Backups' }).innerText(), /No backup yet/)
  await secs.filter({ hasText: 'You' }).first().click()
  const you = page.getByTestId('settings-pane-you')
  assert.deepEqual(await you.locator('.setting-title').allTextContents(), ['Your name', 'Look', 'Size on a phone'])
  assert.equal(await page.getByTestId('settings-pane-backups').isVisible(), false, 'only one section shows at a time')
  const nameRow = await you.locator('.setting-row').first().boundingBox()
  const nameBox = await page.getByLabel('Your name').boundingBox()
  assert.ok(nameBox.x > nameRow.x + nameRow.width / 2, 'the control sits on the right of its row')
  await secs.filter({ hasText: 'Backups' }).click()
  assert.deepEqual(await page.getByTestId('settings-pane-backups').locator('.setting-title').allTextContents(), ['Back up to Google Drive', 'Restore from Google Drive', 'Storage used', 'Pictures', 'Undo last import', 'Download a backup', 'Restore from a backup'])
  // Find a setting: typing narrows the list to sections holding a match.
  await page.getByLabel('Find a setting').fill('recipes')
  assert.deepEqual(await secs.locator('b').allTextContents(), ['Import'])
  await secs.click()
  assert.equal(await page.getByLabel('Kind of file').locator('option').count(), 7) // Learning plan added after Batch 3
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
      const gradient = s.backgroundImage.includes('gradient') && s.backgroundImage.match(/(?:rgba?|color|oklab)\([^)]*\)/)
      if (gradient) layers.push(rgba(gradient[0]))
      layers.push(rgba(s.backgroundColor))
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
  const sideColour = () => page.evaluate(() => getComputedStyle(document.querySelector('.topnav')).backgroundColor)
  assert.equal(await look(), 'wealth', 'Navy & gold is the default')
  assert.equal(await pageColour(), 'rgb(247, 243, 234)', 'cream page')
  assert.equal(await sideColour(), 'rgb(20, 33, 61)', 'navy top bar')
  assert.match(await page.evaluate(() => getComputedStyle(document.querySelector('.today-view h1')).fontFamily), /Cormorant Garamond/, 'serif page title (Cormorant Garamond)')
  await openSettings('You')
  const card = page.getByTestId('look-card')
  assert.equal(await card.getByRole('radio', { name: /Navy & gold/ }).isChecked(), true)
  await page.screenshot({ path: `${OUT}/101-look-wealth.png` })
  await card.getByText('Midnight Gold (dark)').click()
  assert.equal(await look(), 'navy')
  assert.equal(await pageColour(), 'rgb(12, 20, 36)', 'midnight page')
  await reloadToToday()
  assert.equal(await look(), 'navy', 'remembered after reopening')
  const saved = await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).settings.look)
  assert.equal(saved, 'navy', 'saved with your data')
  // Step 176: on every main page, words stand out from what is behind them in the dark look.
  for (const name of ['Home', 'Today', 'Upcoming', 'Planner', 'Projects', 'Habits', 'Notes', 'Budget', 'Transactions', 'Bills', 'Paychecks', 'Net worth', 'Savings', 'Debt', 'Card Guide', 'Calendar', 'Report', 'Travel', 'Bucket List', 'Books', 'Recipes', 'Health', 'Year in review', 'Learning']) {
    await goTo(name)
    assert.deepEqual(await page.evaluate(faintWords), [], `faint words on ${name}`)
  }
  await openSettings('You')
  await page.getByTestId('look-card').getByText('Navy & gold').click()
  assert.equal(await look(), 'wealth')
  assert.equal(await pageColour(), 'rgb(247, 243, 234)')
  await nav('Today')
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
  assert.match(await projectNav('Personal Finances').textContent(), /1/)
  const kept = await page.evaluate(() => window.premiumPlannerStore.getItem('premium-planner:copy-before-upgrade-v1'))
  assert.ok(kept && JSON.parse(kept).version === 1, 'old copy kept')
})

// ---------- Planner (Week & Month) ----------
const TODAY = plus(0)
const todayIdx = (new Date().getDay() + 6) % 7 // Monday = 0
const weekKeys = Array.from({ length: 7 }, (_, i) => plus(i - todayIdx))
// Another day this week, in the same month as today (the next day if it can be; on a Sunday at the
// start of a month, Monday can be in last month, so pick a day from this month instead).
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
  assert.ok(grid.width > 700, `the month is still roomy, got ${grid.width}`)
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
  // Long names wrap instead of being cut off with "…".
  assert.equal(await cell(TODAY).locator('.month-chip .plan-text').first().evaluate((el) => getComputedStyle(el).whiteSpace), 'normal')
})

// ---------- Times & duration ----------
const durationButton = (label) => page.getByRole('dialog').locator('label.segment').filter({ hasText: new RegExp(`^${label}$`) })
const todaySection = () => page.getByTestId('today-list')

await step('Times: add a task with a time and a quick duration', async () => {
  await nav('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').fill('Morning workout')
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
  assert.equal(await page.locator('.topnav-nav > .nav-item.is-active').textContent(), 'Home')
  assert.match(await page.getByRole('heading', { level: 1 }).textContent(), /, Cameron\.$/)
  assert.equal(await page.getByTestId('life-hero-line').textContent(), '3 tasks left today (1 overdue)')
  const panel = lifePanel('Tasks')
  assert.equal(await panel.getByTestId('life-tasks-big').textContent(), '3 left')
  assert.match(await panel.textContent(), /1 done today · 1 overdue/)
  assert.deepEqual(await panel.getByTestId('life-task').locator('.ld-title').allTextContents(), ['Old chore', 'Timed later', 'Run 2 miles'])
  assert.match(await panel.getByTestId('life-task').first().textContent(), /late$/)
  assert.match(await panel.getByTestId('life-task').nth(1).textContent(), /11:59 PM$/)
  await page.screenshot({ path: `${OUT}/23-dashboard.png` })
})

await step('Dashboard: ticking a task in the Tasks panel works and updates the numbers', async () => {
  const week = page.getByTestId('life-stat-week').locator('b')
  const before = Number(await week.textContent())
  await lifePanel('Tasks').getByRole('button', { name: 'Mark "Run 2 miles" as done' }).click()
  assert.equal(Number(await week.textContent()), before + 1)
  assert.equal(await lifePanel('Tasks').getByTestId('life-tasks-big').textContent(), '2 left')
  assert.match(await lifePanel('Tasks').textContent(), /2 done today/)
  // Put it back from Today.
  await goTo('Today')
  await page.getByRole('button', { name: 'Mark "Run 2 miles" as not done' }).click()
  await goDashboard()
  assert.equal(Number(await week.textContent()), before)
})

await step('Dashboard: the week in numbers (done, day streak, next trip)', async () => {
  assert.equal(await page.getByTestId('life-stat-week').locator('b').textContent(), '2')
  assert.equal(await page.getByTestId('life-stat-streak').locator('b').textContent(), '2')
  assert.equal(await page.getByTestId('life-stat-trip').textContent(), 'No trip planned')
})

await step('Dashboard: the Money line, what is waiting on others, and projects', async () => {
  assert.match(await page.getByTestId('life-money').textContent(), /^Money · 1 bill due in 7 days$/)
  assert.equal(await page.getByTestId('life-waiting').textContent(), '1 thing waiting on others · next: Hear back from recruiter')
  const projects = lifePanel('Projects')
  assert.equal(await projects.getByTestId('life-projects-big').textContent(), '2 active')
  assert.match(await projects.textContent(), /1 of 2 tasks done/)
  assert.deepEqual(await projects.getByTestId('life-project').allTextContents(), ['Air Force Preparation1 of 2', 'Personal FinancesNo tasks yet'])
})

await step('Dashboard: a project opens its page; the Money line opens Bills; panel links open their pages', async () => {
  await lifePanel('Projects').getByRole('button', { name: 'Air Force Preparation' }).click()
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Air Force Preparation')
  await goDashboard()
  await page.getByTestId('life-money').click()
  await page.getByTestId('bills-headline').waitFor()
  await goDashboard()
  await homeRoom('Planner').getByRole('navigation', { name: 'Planner pages' }).getByRole('button', { name: 'Today', exact: true }).click()
  assert.match(await page.locator('.nav-item.is-active').textContent(), /^Today/)
  await goDashboard()
  await homeRoom('Planner').getByRole('navigation', { name: 'Planner pages' }).getByRole('button', { name: 'Dates', exact: true }).click()
  await page.getByTestId('dates-subtitle').waitFor()
})

await step('Home: rooms open their pages, and the next 7 days lists what is coming', async () => {
  await goDashboard()
  // Each room's Open button goes to its main page.
  await page.getByRole('button', { name: 'Open Planner' }).click()
  assert.match(await page.locator('.nav-item.is-active').first().textContent(), /^Today/)
  await goDashboard()
  await page.getByRole('button', { name: 'Open Life' }).click()
  await page.getByTestId('travel-subtitle').waitFor()
  await goDashboard()
  await homeRoom('Wealth').getByRole('navigation', { name: 'Wealth pages' }).getByRole('button', { name: 'Bills', exact: true }).click()
  await page.getByTestId('bills-headline').waitFor()
  await goDashboard()
  // The strip starts today; tasks due today are listed under it, and a day opens in the Planner.
  const days = page.getByTestId('home-day')
  assert.equal(await days.count(), 7)
  assert.match(await days.first().locator('.hr-day-head').textContent(), /^Today \d+$/)
  assert.ok((await days.first().locator('.hr-day-item').count()) >= 1, 'today has something on it')
  // Step 154.1: in a 1280 × 900 window Home fits without scrolling.
  await page.setViewportSize({ width: 1280, height: 900 })
  assert.ok(await page.locator('main').evaluate((m) => m.scrollHeight <= m.clientHeight + 2), 'Home fits one screen')
  // Step 154.2: in a tall window Home stretches to the bottom, with no empty space under the week strip.
  await page.setViewportSize({ width: 1440, height: 1150 })
  const gap = await page.evaluate(() => document.querySelector('main').getBoundingClientRect().bottom - document.querySelector('.hr-week').getBoundingClientRect().bottom)
  assert.ok(gap >= 0 && gap < 40, `space under the week strip: ${gap}px`)
  await deskAgain()
  await days.nth(1).locator('.hr-day-head').click()
  await page.locator('.section-tab.is-active', { hasText: /^Planner$/ }).waitFor()
  await goDashboard()
})

// ---------- Search & category filter ----------
const searchBox = () => page.getByRole('searchbox', { name: 'Search tasks' })
const resultSection = (name) => page.locator('.task-section', { has: page.locator('h3', { hasText: new RegExp(`^${name}`) }) })

await step('Search: "/" jumps to the search box; Enter shows results from titles, notes and steps', async () => {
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
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Search tasks') // the Dashboard opens the search page first
  await page.keyboard.type('amex')
  await page.keyboard.press('Enter')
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
  assert.equal(await searchBox().inputValue(), '', 'the box is empty after leaving the results')
  assert.equal(await page.evaluate(() => document.querySelector('.main').scrollTop), 0, 'pages open at the top')
  await searchBox().focus()
  await page.keyboard.press('Enter') // an empty search opens the page with your recent searches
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

await step('Search: "/" types normally inside the task form', async () => {
  await nav('Today')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByPlaceholder('What needs to get done?').pressSequentially('a/b')
  assert.equal(await page.getByPlaceholder('What needs to get done?').inputValue(), 'a/b')
  await discardForm()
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
  await searchBox().fill('amex')
  await searchBox().press('Enter')
  assert.equal(await page.locator('.task-title').filter({ hasText: 'Bank stuff' }).count(), 0, 'admin task filtered out')
})

await step('Filter: the Dashboard always shows everything', async () => {
  await goDashboard()
  assert.equal(await page.getByTestId('filter-chip').count(), 0)
  assert.ok((await lifePanel('Tasks').locator('.ld-title').allTextContents()).includes('Run 2 miles'))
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
  assert.equal((await stored()).version, 36)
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
  if (todayIdx < 6) assert.equal(await square(card, plus(1)).isDisabled(), true)
  if (todayIdx > 0) {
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
  }, { w1: plus(-todayIdx - 7), w2: plus(-todayIdx - 14) })
  await page.reload()
  await goHabits()
  const card = habitCard('Run')
  assert.match(await card.getByTestId('habit-streak').textContent(), /2 weeks/)
  // Look back a week: that week's squares and total; you can't go past this week.
  assert.equal(await page.getByRole('button', { name: 'Next week' }).isDisabled(), true)
  await page.getByRole('button', { name: 'Previous week' }).click()
  assert.match(await card.getByTestId('habit-progress').textContent(), /3 \/ 3 that week/)
  assert.equal((await square(card, plus(-todayIdx - 7)).textContent()).trim(), '3')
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

  const other = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(todayIdx + 2) % 7]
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
  assert.match(await heads.nth(todayIdx).getAttribute('class'), /is-today/)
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
})

await step('Dashboard: Habits panel with quick +1; routines count in the greeting but stay out of Today', async () => {
  await goDashboard()
  const panel = lifePanel('Habits')
  const run = panel.getByTestId('life-habit').filter({ hasText: 'Morning run' })
  assert.match(await run.textContent(), /1 of 3/)
  assert.match(await panel.getByTestId('life-habit').filter({ hasText: 'Water' }).textContent(), /Done/)
  await run.getByRole('button', { name: 'Add 1 to "Morning run" for today' }).click()
  assert.match(await run.textContent(), /2 of 3/)
  assert.match(await page.getByTestId('life-hero-line').textContent(), /1 routine to finish/)
  await panel.screenshot({ path: `${OUT}/30-dashboard-habits.png` })
  await homeRoom('Planner').getByRole('navigation', { name: 'Planner pages' }).getByRole('button', { name: 'Habits', exact: true }).click()
  await page.getByTestId('habits-headline').waitFor()
  await nav('Today')
  assert.equal(await page.getByText('Make bed').count(), 0)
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
  await page.getByText('"Gym" and its history will be permanently deleted.').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await routineCard('Gym').waitFor({ state: 'detached' })
  await page.waitForTimeout(300) // let the save finish before reloading
  await page.reload()
  await goHabits()
  assert.deepEqual(await page.getByTestId('habit').locator('h3').allTextContents(), ['Morning run', 'Water'])
  assert.match(await habitCard('Morning run').getByTestId('habit-progress').textContent(), /2 \/ 3 this week/)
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
  assert.equal(await page.locator('main').getByText(/Phone|Pay rent/).count(), 0)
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

await step('Financial Dashboard (phone, Step 93 FD1): this month first, then Bills with its 14-day total; tapping it opens Bills', async () => {
  await phoneMoney()
  await page.getByTestId('findash-phone-summary').waitFor()
  const row = page.getByTestId('findash-bills')
  assert.match(await row.textContent(), /^Bills\$\d[\d,]*\.\d\d due in the next 14 days\d+ bills?/)
  assert.deepEqual(await page.getByTestId('findash-phone-rows').locator('.phone-row-title').allTextContents(), ['Bills', 'Budget', 'Net worth', 'Next payday'])
  const fits = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight * 1.5)
  assert.ok(fits, 'the phone Financial Dashboard is at most 1½ screens')
  await page.screenshot({ path: `${OUT}/38-dashboard-bills.png` })
  await row.click()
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
  assert.match(await page.getByTestId('storage-used').textContent(), /^Storage used\d+ (KB|MB) of about [\d.]+ (MB|GB) in this browserYour data \d+ (KB|MB) · safety copies \d+ (KB|MB)\. Old copies are cleared automatically\.$/)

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
  assert.equal(await page.locator('.nav-item', { hasText: 'Important Dates' }).locator('.nav-count').textContent(), '2')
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
  const panel = lifePanel('Important dates')
  assert.equal(await panel.getByTestId('life-dates-big').textContent(), 'Today')
  assert.match(await panel.textContent(), /Friend birthday/)
  assert.equal(await panel.getByTestId('life-date').count(), 2)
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
  const cell = page.locator(`.month-cell[data-day="${plus(2)}"]`)
  if (await cell.count()) {
    await cell.getByTestId('month-note-mark').waitFor()
    await cell.locator('.month-date').click()
    await page.getByTestId('day-panel-notes').getByText('Plumber questions').waitFor()
  }
  // The search box finds notes too.
  await searchBox().fill('sink')
  await searchBox().press('Enter')
  await page.getByTestId('search-notes').getByRole('button', { name: /Plumber questions/ }).click()
  await page.getByRole('heading', { level: 1, name: 'Notes' }).waitFor()
  assert.equal(await page.getByTestId('note-page').getByLabel('Note title').inputValue(), 'Plumber questions')
  await searchBox().fill('')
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
  await page.getByRole('button', { name: 'More options' }).click().catch(() => {})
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
  const today = DAY_NAMES[todayIdx]
  const file = {
    app: 'premium-planner',
    kind: 'workout',
    days: [
      { day: today, title: 'Test Legs', run: '2 miles', exercises: ['Squats – 2×15', 'Wall Sit – 2×30 seconds'] },
      { day: DAY_NAMES[(todayIdx + 1) % 7], title: 'Rest Day' },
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
  assert.equal(await plan.locator('ol > li').nth(todayIdx).getAttribute('data-testid'), 'health-plan-today')
  assert.match(await plan.locator('ol > li').nth(todayIdx).textContent(), /✓Test LegsDone$/)
  assert.match(await page.getByTestId('health-plan-summary').textContent(), /^1 done/)
  if (todayIdx < 6) assert.match(await plan.locator('ol > li').nth(todayIdx + 1).textContent(), /Rest DayRest day/)
  if (todayIdx > 0) assert.match(await plan.locator('ol > li').nth(todayIdx - 1).textContent(), /Nothing planned/)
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
  await dialog.getByRole('button', { name: DAY_NAMES[todayIdx].slice(0, 3), exact: true }).click()
  assert.equal(await dialog.getByLabel('Focus').inputValue(), 'Test Legs')
  await dialog.getByLabel('Focus').fill('Test Legs & Core')
  await dialog.getByLabel('Exercises').fill('Squats – 2×15\nPlank – 2×30 seconds\n')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await dialog.waitFor({ state: 'detached' })
  const day = (await storedHealth()).workout.days[todayIdx]
  assert.deepEqual(day, { title: 'Test Legs & Core', run: '2 miles', exercises: ['Squats – 2×15', 'Plank – 2×30 seconds'] })
  await goDashboard()
  assert.match(await lifePanel('Health').textContent(), /7-day average 7h 15m.*Workout todayTest Legs & Core · Done/)
  await openSettings('Health')
  await card.getByRole('switch', { name: 'Show my workout plan' }).uncheck()
  await goHealth()
  assert.equal(await page.getByTestId('workout-today').count(), 0)
  assert.equal((await storedHealth()).workout.days[todayIdx].title, 'Test Legs & Core', 'plan kept')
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
  await page.getByRole('button', { name: 'Add an activity' }).click()
  const act = page.getByTestId('itin-activity').first()
  await act.getByRole('textbox', { name: 'Activity' }).fill('Test kayak tour')
  await act.getByLabel('Place').fill('Test Bay')
  await act.getByLabel('Length').fill('2 hrs')
  await act.getByLabel('Price').fill('120')
  await act.getByLabel('Price').blur()
  await act.getByLabel('Discount').fill('20')
  await act.getByLabel('Discount').blur()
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
  assert.equal(await page.getByTestId('itin-day').count(), 4)
  assert.match(await paper.textContent(), /Test Beach Trip Itinerary.*General information.*Location: Test Coast.*Who's going: Test Friend/)
  await page.getByLabel('Flight airline').fill('Test Air')
  await page.getByLabel('Hotel', { exact: true }).fill('Test Inn')
  await page.getByRole('button', { name: 'Add a flight' }).click()
  await page.getByLabel('Route & flight').fill('AAA to BBB – Flight 12')
  await page.getByLabel('Depart').fill('9:00 AM')
  await page.getByLabel('Reservation').fill('XYZ789')
  // Booked costs print in bold; a new cost line adds to the total.
  await page.getByTestId('itin-price').first().getByLabel('Booked').check()
  await page.getByTestId('itin-price').nth(1).getByLabel('What').fill('Food')
  await page.getByTestId('itin-price').nth(1).getByLabel('Amount').fill('100')
  await page.getByTestId('itin-price').nth(1).getByLabel('Amount').blur()
  assert.equal(await page.getByTestId('itin-total').textContent(), 'Planned $650.50 · $349.50 left')
  await page.getByTestId('itin-day').first().getByRole('button', { name: 'Add a time' }).click()
  const item = page.getByTestId('itin-item').first()
  await item.getByLabel('Time').fill('10:00 AM')
  await item.getByLabel('What').fill('Kayak tour')
  await item.getByLabel('Booked').check()
  await page.getByLabel('Next step').fill('Pack the snorkel gear')
  // The live page, in the Google Docs' order, with booked items in bold.
  const text = await paper.textContent()
  assert.match(text, /Flight airline: Test Air.*Hotel: Test Inn.*Activities: Test kayak tour/)
  assert.match(text, /Flight information.*AAA to BBB – Flight 12.*Depart: 9:00 AM.*Test Air \(reservation number: XYZ789\)/)
  assert.match(text, /Prices.*Hotel: \$450\.50.*Food: \$100\.00.*Activities: \$100\.00.*Total = \$650\.50 \(budget \$1,000\.00\).*Activities.*Test kayak tour \(Test Bay, 2 hrs\): \$100\.00.*Daily schedule.*10:00 AM – Kayak tour/)
  assert.ok(!/Transportation|Hotel information/.test(text), 'empty sections are left out')
  assert.deepEqual(await paper.locator('li.is-booked').allTextContents(), ['Hotel: $450.50', 'Total = $650.50 (budget $1,000.00)', '10:00 AM – Kayak tour'])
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

await step('Bucket List (its own page under Life): add goals, tick one done (records today), and the numbers update', async () => {
  assert.deepEqual(await page.locator('[role=group][aria-label="Life"]').locator('.nav-item').allTextContents(), ['Travel', 'Bucket List', 'Books', 'Recipes', 'Health', 'Year in review'])
  assert.deepEqual(await page.locator('.finance-tabs button').allTextContents(), ['Trips', 'Journal', 'Experiences', 'Places'], 'Travel no longer has a bucket list tab')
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
  assert.deepEqual(await page.getByTestId('place-continent').filter({ has: page.locator('.place-continent-count', { hasNotText: 'still to go' }) }).allTextContents(), ['NANorth America1 territory', 'EUEurope1 country'])
  assert.deepEqual((await storedTravel()).places.states, ['Texas'])
  await page.getByRole('button', { name: 'Remove Test Isle' }).click()
  assert.match(await page.getByTestId('stat-continents').textContent(), /1\s*of 7/)
  // The Trips tab's passport and stamps follow the places (Step 69).
  await addCountry('Test Isle', 'North America', true)
  await travelTab('Trips')
  assert.match(await page.getByTestId('passport-states').textContent(), /1 \/ 50/)
  assert.match(await page.getByTestId('passport-countries').textContent(), /Countries1 \/ 195\+ 1 territory/)
  assert.deepEqual(await page.getByTestId('travel-continents').locator('li.is-on').allTextContents(), ['NA', 'EU'])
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
    assert.deepEqual(await rows.locator('.phone-row-title').allTextContents(), ['Trip basics', 'General information', 'Transportation', 'Flight information', 'Hotel information', 'Costs & budget', 'Activities & excursions', 'Daily schedule', 'Notes'])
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
  assert.match(await lifePanel('Travel').textContent(), /Test Mountain Trip.*WhenIn 10 days.*Budget\$300 of \$500.*Travel goals1 of 1 done/)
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
  // Step 93: a phone has no tabs; go back to the list and tap the area's row.
  if ((page.viewportSize()?.width ?? 1280) <= 760) {
    await page.locator('[data-testid="finance-back"], [data-testid="finance-phone-rows"]').first().waitFor()
    if (await page.getByTestId('finance-back').count()) await page.getByTestId('finance-back').click()
    const row = { Accounts: 'accounts', 'Net worth': 'netWorth', Debt: 'debt', Savings: 'savings', Goals: 'goals', Investments: 'investments' }[name]
    if (row) await page.getByTestId(`finance-row-${row}`).click()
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
  await page.getByRole('button', { name: 'Back to month' }).click()
  await page.getByTestId('budget-hero').waitFor()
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
  assert.equal(await page.getByRole('button', { name: 'Back to month' }).count(), 1)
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
  assert.match(groceries, /\$270\.00\$30\.00.*90%\$95\.50Near limit/)
  assert.equal(await budgetRow('Gas').getAttribute('data-status'), 'over')
  assert.match(await budgetRow('Gas').textContent(), /-\$10\.00/)
  assert.equal(await budgetRow('Storage').getAttribute('data-status'), 'ok') // fixed costs used in full are on track
  assert.match(await page.getByTestId('budget-group-unbudgeted').textContent(), /Pet Care\s*—\$60\.00.*Unbudgeted/)
  // Spent 270 + 110 + 130 + 60 = 570 (the card payment transfer is ignored)
  // Computer, Edit plan: no tiles on the right (Step 54.3); the tables use the full width and fit without sideways scrolling.
  assert.equal(await page.locator('.budget-side').count(), 0, 'no side tiles under Edit plan')
  const table = page.getByTestId('budget-group-variable')
  const mainBox = await page.locator('.budget-main').boundingBox()
  assert.ok((await table.boundingBox()).width > mainBox.width - 2, 'tables use the full width')
  assert.ok(await table.locator('.bill-table-wrap').evaluate((el) => el.scrollWidth <= el.clientWidth), 'table fits')
  await page.setViewportSize({ width: 1600, height: 900 })
  assert.ok(await table.locator('.bill-table-wrap').evaluate((el) => el.scrollWidth <= el.clientWidth), 'table fits when wide')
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

await step('Budget: Transactions tab lists the month with account and notes, and filters', async () => {
  const rows = page.getByTestId('tx-row')
  const summary = () => page.getByTestId('tx-summary').textContent()
  await backToMonth()
  assert.equal(await headLink('All transactions').count(), 0, 'no "All transactions" in the header (Step 54.3): the All link by This month\'s spending opens it')
  await page.getByRole('button', { name: 'All transactions', exact: true }).click()
  await page.getByRole('button', { name: 'Back to month' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Edit categories' }).count(), 0)
  assert.equal(await rows.count(), 7) // this month only; last month's row isn't here
  // Money in: 1,200 paycheck. Money out: 130 + 280 + 110 + 60, less the 10 refund; the 500 moved isn't either (Step 194).
  assert.match(await summary(), /7 transactions.*Money in \$1,200\.00.*Money out \$570\.00/)
  assert.match(await rows.first().textContent(), /Vet/) // newest first
  assert.match(await rows.nth(1).textContent(), /Supermarket\s*Weekly shop.*Groceries.*Card.*Expense.*-\$280\.00/)
  const wrap = page.locator('.tx-card')
  assert.ok(await wrap.evaluate((el) => el.scrollWidth <= el.clientWidth), 'table fits at 1280')
  // Search looks in notes too; filters combine.
  await page.getByLabel('Search transactions').fill('weekly')
  assert.equal(await rows.count(), 1)
  assert.match(await summary(), /1 of 7 transactions/)
  await page.getByLabel('Search transactions').fill('')
  await page.getByLabel('Account', { exact: true }).selectOption('Debit')
  assert.deepEqual(await rows.locator('.tx-desc').allTextContents(), ['Gas station'])
  await page.getByLabel('Account', { exact: true }).selectOption('')
  await page.getByLabel('Type', { exact: true }).selectOption('income')
  assert.deepEqual(await rows.locator('.tx-desc').allTextContents(), ['Paycheck'])
  await page.getByLabel('Search transactions').fill('nothing like this')
  await page.getByTestId('tx-empty').getByRole('button', { name: 'Clear filters' }).click()
  assert.equal(await rows.count(), 7)
  // Previous month: the month picker works here too.
  await monthPicker().selectOption(monthKey(-1))
  assert.deepEqual(await rows.locator('.tx-desc').allTextContents(), ['Supermarket'])
  await monthPicker().selectOption(thisMonthKey)
  await page.screenshot({ path: `${OUT}/41b-budget-transactions.png`, fullPage: true })
  // Clicking an envelope's name opens its transactions.
  await backToMonth()
  await envelope('Groceries').getByRole('button', { name: 'Groceries' }).click()
  assert.equal(await page.getByLabel('Category', { exact: true }).inputValue(), 'Groceries')
  assert.deepEqual(await rows.locator('.tx-desc').allTextContents(), ['Supermarket', 'Returned item'])
  assert.match(await summary(), /2 of 7 transactions.*Money in \$0\.00.*Money out \$270\.00/)
  // Phone: a compact list that fits the screen.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.locator('ul.tx-list').waitFor()
    assert.match(await rows.first().textContent(), /Supermarket.*Weekly shop.*Groceries · Card.*-\$280\.00/)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling on a phone')
    await page.screenshot({ path: `${OUT}/41c-budget-transactions-phone.png`, fullPage: true })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
  await page.getByRole('button', { name: 'Clear filters' }).first().click()
  await backToMonth()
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
  // Everyday envelopes: Groceries $30 left (near), Gas $10 over, Haircuts untouched.
  assert.deepEqual(
    await page.getByTestId('budget-envelope').evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label')}:${e.dataset.status}`)),
    ['Groceries:near', 'Gas:over', 'Haircuts:untouched'],
  )
  // Step 108 (DB1): each everyday category is a table row: plan, spent, left.
  assert.equal(await envelope('Groceries').textContent(), 'GroceriesNear limit$300$270$30')
  assert.match(await page.getByTestId('budget-envelopes').locator('tfoot').textContent(), /^Total/)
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
  assert.match(await fixedRow('Insurance').textContent(), /Test Insurer · pay by hand/)
  assert.match(await page.getByTestId('budget-fixed-summary').textContent(), /^2 of 3 paid/)
  // The rail lists the month's spending by day, with a note.
  assert.ok((await page.getByTestId('budget-day').count()) >= 3)
  await page.getByTestId('budget-note').waitFor()
  await page.screenshot({ path: `${OUT}/43a-budget-desk.png`, fullPage: true })
  // The calendar moved to its own page (Step 54): a small link opens it; it shows each day's spending and the bills.
  await page.getByRole('main').getByRole('button', { name: 'Financial Calendar', exact: true }).click()
  // Step 166 (FC1): the headline counts the month's bills and paydays; the next 7 days list sits on the right.
  assert.match(await page.getByTestId('fincal-headline').textContent(), /^[A-Z][a-z]+: \d+ bills?, \d+ paydays?$/)
  assert.match(await page.locator('.nav-item.is-active').textContent(), /Financial Calendar/)
  assert.equal(await page.locator('.fc-mini').count(), 0, 'no second, small month calendar')
  await page.getByTestId('fincal-next').waitFor()
  assert.match(await page.locator(`[data-testid="fincal-day"][data-day="${key(new Date())}"]`).textContent(), /Test Insurer/)
  const day2 = page.locator(`[data-testid="fincal-day"][data-day="${thisMonthKey}-02"]`)
  assert.match(await day2.textContent(), /\$380\.00 spent/) // 280 − 10 refund + 110
  await page.getByTestId('fincal-connect').getByRole('button', { name: 'Connect Google Calendar' }).waitFor() // not signed in to Google yet
  await page.screenshot({ path: `${OUT}/43b-financial-calendar.png` })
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
  assert.match(await page.getByTestId('overview-band').textContent(), /\d+ days? · \$\d[\d,]* a day/)
  assert.deepEqual(await page.locator('.wo-panel h2').allTextContents(), ['Needs you', 'Coming up', 'Cash flow', 'What you have and owe', 'Savings goals'])
  // Needs you either lists things to fix (each with a button) or says nothing needs you.
  const needs = page.getByRole('region', { name: 'Needs you', exact: true })
  const needRows = await page.getByTestId('overview-need').count()
  if (needRows) assert.equal(await page.getByTestId('overview-need').getByRole('button').count(), needRows)
  else await needs.getByText('Nothing needs you right now.').waitFor()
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
    // Step 85.2: planned and actual contributions by month (the same every month, so any test date works).
    ['  ACTUAL CONTRIBUTIONS BY MONTH (YOUR "ACTUAL DISTRIBUTION")'],
    ['Destination', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Total'],
    ['Test Fund', ...Array(12).fill('$120'), '$1,440'],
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
  calendars: [
    { id: 'me@test', summary: 'a.very.long.made.up.address.for.testing@example.com', primary: true, backgroundColor: '#4986e7' },
    { id: 'work', summary: 'Test Work', backgroundColor: '#9a9cff' },
  ],
  events: [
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
      fakeCal.asked.push(`${id} ${new globalThis.URL(req.url()).searchParams.get('timeMin')}`)
      return json(route, { items: fakeCal.events.filter((e) => e.cal === id).map(({ cal, ...e }) => e) })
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
  // Step 108.2: on a phone, a sync icon in the top bar (next to ＋) instead of a notice on the page.
  const syncButton = page.locator('.top-bar').getByRole('button', { name: 'Sync is paused: sign in with Google' })
  await syncButton.waitFor()
  const [syncBox, newBox] = [await syncButton.boundingBox(), await page.locator('.top-bar .top-new').boundingBox()]
  assert.ok(Math.abs(syncBox.y - newBox.y) < 2 && syncBox.x < newBox.x, 'the sync icon sits just left of ＋')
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

await step('Financial Calendar: shows your Google calendars (read-only) next to bills; tick boxes hide one; +N more opens the day', async () => {
  const goFinCal = () => nav('Financial Calendar')
  // An older sign-in without the calendar permission asks to connect.
  await page.evaluate(() => {
    const a = JSON.parse(localStorage.getItem('premium-planner:google'))
    localStorage.setItem('premium-planner:google', JSON.stringify({ ...a, scopes: a.scopes.filter((s) => !s.includes('calendar')) }))
  })
  await page.reload()
  await goFinCal()
  const connect = page.getByTestId('fincal-connect')
  await connect.waitFor()
  await connect.getByRole('button', { name: 'Connect Google Calendar' }).click()
  await page.getByTestId('fincal-status').getByText('Google Calendar · 2 calendars').waitFor()
  const side = page.getByRole('complementary', { name: 'Calendars' })
  const longName = 'a.very.long.made.up.address.for.testing@example.com'
  assert.deepEqual(await side.locator('.fc-check').allTextContents(), ['Bills', 'Paydays', 'Important dates', 'Daily spending', longName, 'Test Work'])
  // A long calendar name (an email address) stays inside the box, cut with "…", and shows in full on hover.
  const longRow = side.locator('.fc-check', { hasText: longName })
  assert.equal(await longRow.getAttribute('title'), longName)
  const fits = await side.evaluate((el) => [...el.querySelectorAll('.fc-check')].every((r) => r.getBoundingClientRect().right <= el.getBoundingClientRect().right + 0.5))
  assert.ok(fits, 'every calendar name stays inside the Calendars box')
  const dayOf = (d) => page.locator(`[data-testid="fincal-day"][data-day="${thisMonthKey}-${d}"]`)
  assert.match(await dayOf('09').textContent(), /Test dentist/)
  // Five meetings on one day: the first few show, then "+N more" opens them all. (N depends on what
  // else falls on the 16th this month, such as a test date set a few days from today.)
  assert.match(await dayOf('16').textContent(), /8am Test meeting 1.*\+\d+ more/)
  const moreLabel = (await dayOf('16').textContent()).match(/\+\d+ more/)[0]
  await page.screenshot({ path: `${OUT}/55b-financial-calendar-google.png` })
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
  await goFinCal()
  assert.match(await dayOf('09').textContent(), /Test dentist/)
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('button', { name: 'Previous month' }).click()
  assert.match(await dayOf('16').textContent(), /Test meeting 1/)
  await settled()
  assert.equal(new Set(fakeCal.asked).size, fakeCal.asked.length, 'no month is read twice')
  assert.ok(fakeCal.asked.length <= 2, 'only the month after next was read (both calendars)')
  await dayOf('16').getByRole('button', { name: moreLabel }).click()
  const dialog = page.getByRole('dialog')
  assert.match(await dialog.textContent(), /Test meeting 5/)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  // Untick Test Work: its events go; the choice is remembered.
  await side.getByLabel('Test Work').uncheck()
  assert.doesNotMatch(await dayOf('16').textContent(), /Test meeting/)
  const readsBeforeReload = await settled()
  await page.reload() // the app opens on the Dashboard…
  await page.getByRole('heading', { level: 1 }).first().waitFor()
  await settled()
  assert.ok(fakeCal.reads > readsBeforeReload, '…and reads this month from Google in the background')
  await goFinCal()
  await page.getByTestId('fincal-status').getByText('Google Calendar · 2 calendars').waitFor()
  assert.match(await dayOf('09').textContent(), /Test dentist/)
  assert.equal(await side.getByLabel('Test Work').isChecked(), false)
  await side.getByLabel('Test Work').check()
  // Events are never saved with your data.
  assert.doesNotMatch(JSON.stringify(await stored()), /Test meeting|Test dentist/)
  // The Calendar API switched off in Google Cloud: explained, and Refresh tries again.
  fakeCal.apiOff = true
  await page.locator('.fc-head').getByRole('button', { name: 'Refresh', exact: true }).click()
  const off = page.getByTestId('fincal-api-off')
  await off.waitFor()
  assert.match(await off.textContent(), /Google Calendar API → Enable/)
  fakeCal.apiOff = false
  await off.getByRole('button', { name: 'Refresh' }).click()
  await page.getByTestId('fincal-status').getByText('Google Calendar · 2 calendars').waitFor()
  // Next month and back.
  await page.getByRole('button', { name: 'Next month' }).click()
  assert.notEqual(await page.getByLabel('Month', { exact: true }).inputValue(), thisMonthKey)
  await page.locator('.fc-head').getByRole('button', { name: 'Today', exact: true }).click()
  assert.equal(await page.getByLabel('Month', { exact: true }).inputValue(), thisMonthKey)
  // Phone (Step 93, FC2): the next 14 days as a list first, starting today, with money out / in.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTestId('fincal-agenda').waitFor()
  assert.equal(await page.getByTestId('fincal-agenda-day').first().getAttribute('data-day'), key(new Date()))
  assert.match(await page.getByTestId('fincal-phone-totals').textContent(), /^Going out\$[\d,]+Coming in\$[\d,]+Events\d+$/)
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight * 1.6), 'the 14-day list starts with one week')
  await page.screenshot({ path: `${OUT}/55b-financial-calendar-phone-days.png`, fullPage: true })
  // The month grid is one tap away: dots in the grid; tapping a day lists it below; nothing scrolls sideways.
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Month', exact: true }).click()
  await dayOf('16').click()
  const list = page.getByTestId('fincal-daylist')
  assert.match(await list.textContent(), /Test meeting 1.*Test meeting 5/)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
  await page.screenshot({ path: `${OUT}/55c-financial-calendar-phone.png`, fullPage: true })
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Next 14 days', exact: true }).click()
  await page.setViewportSize({ width: 1280, height: 820 })
})


await step('Other Financials (Step 57): linking the spreadsheet also read the other tabs; on a computer each has its own page (Step 164)', async () => {
  // Step 164: on a computer Other Financials is gone from the menu; each of its tabs is its own Wealth page.
  await nav('Wealth overview')
  assert.equal(await page.locator('.section-tabs .section-tab', { hasText: 'Other Financials' }).count(), 0)
  await goFinance()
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
  assert.equal(await page.getByTestId('which-quarter').count(), 0, 'no rotating 5% card, so no quarter card')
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
  await page.getByRole('combobox', { name: 'Category' }).selectOption(chipName)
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
  const sort = page.getByTestId('tx-sort')
  await sort.getByText('Mystery Shop').waitFor()
  await sort.getByRole('button', { name: chipName, exact: true }).click()
  assert.equal((await txs()).find((x) => x.description === 'Mystery Shop').category, chipName)
  await page.keyboard.press('Escape')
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
  await page.locator('.topnav').getByRole('button', { name: 'New', exact: true }).click()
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
  // Phone: the keypad panel, and Transactions on the Money hub.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await phoneGo(page, 'Transactions')
    await page.getByRole('button', { name: '＋ Transaction' }).click()
    form = page.getByTestId('tx-form')
    const pad = form.getByRole('group', { name: 'Number pad' })
    for (const k of ['1', '2', '.', '5']) await pad.getByRole('button', { name: k, exact: true }).click()
    assert.equal(await form.getByTestId('tx-amount').textContent(), '$12.50')
    await pad.getByRole('button', { name: 'Delete last digit' }).click()
    assert.equal(await form.getByTestId('tx-amount').textContent(), '$12.00')
    await page.screenshot({ path: `${OUT}/101c-keypad-phone.png` })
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
    // Home has no "Check in your balances" line, as balances are up to date.
    await goDashboard()
    await page.getByTestId('life-hero').waitFor()
    assert.equal(await (await need(page, 'balances')).count(), 0)
    await page.keyboard.press('Escape')
    // Phone: the check-in fits the screen.
    await page.setViewportSize({ width: 390, height: 844 })
    try {
      await phoneGo(page, 'Other Financials')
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

await step('Which card? (Step 122): a 5% card keeps a calendar of quarters, switches by itself and reminds you to activate', async () => {
  const original = await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')).budget.overview.cards)
  await page.evaluate(() => {
    const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
    d.budget.overview.cards = [...d.budget.overview.cards, { card: 'Discover it' }]
    localStorage.setItem('premium-planner:data', JSON.stringify(d))
  })
  await page.reload()
  try {
    await nav('Card Guide')
    const q = page.getByTestId('which-quarter')
    // Step 137: the 5% parts stay hidden until you turn them on in Check your rates.
    await page.getByTestId('which-sheet').waitFor()
    assert.equal(await q.count(), 0)
    await page.getByRole('button', { name: 'Edit rates for Discover it' }).click()
    await page.getByTestId('which-show-rotating').getByRole('checkbox').check()
    await page.keyboard.press('Escape')
    assert.equal((await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))).cardRewards.showRotating, true)
    await q.getByText('Categories not set for this quarter').waitFor()
    await q.getByRole('button', { name: 'Set' }).click()
    let picker = page.getByTestId('which-rotating')
    assert.equal(await picker.getByRole('tab').count(), 4, 'this quarter and the next three')
    await picker.getByRole('button', { name: /Gas/ }).click()
    await picker.getByRole('button', { name: /^Save / }).click()
    await picker.waitFor({ state: 'detached' })
    await q.getByRole('button', { name: 'Change' }).click()
    picker = page.getByTestId('which-rotating')
    await picker.getByRole('tab').nth(1).click()
    await picker.getByRole('button', { name: /Groceries/ }).click()
    await picker.getByRole('button', { name: /^Save / }).click()
    await picker.waitFor({ state: 'detached' })
    // Step 194: it isn't the best card for gas until you've activated the 5%.
    assert.match(await page.getByTestId('which-row').filter({ hasText: 'Gas' }).textContent(), /Discover it pays 5% once activated/)
    await q.getByRole('checkbox').check()
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="which-row"]')].some((r) => /Gas.*Discover it.*5%/.test(r.textContent) && !/once activated/.test(r.textContent)))
    // Step 128 (WC1): next best and the 5% limit on the row, the limit on the quarter card, and what was earned.
    assert.match(await page.getByTestId('which-row').filter({ hasText: 'Gas' }).textContent(), /Next best: .*of \$1,500 used this quarter/)
    assert.match(await q.getByTestId('which-quarter-use').textContent(), /\$[\d,]+ of \$1,500 used this quarter.*days left/)
    assert.equal(await page.getByTestId('which-earned').count(), 0, 'Rewards earned this year is gone (item 2)')
    assert.match(await page.getByTestId('which-next').textContent(), /Groceries/)
    const saved = async () => (await page.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))).cardRewards.cards['discover it']
    assert.equal(Object.keys((await saved()).byQuarter).length, 2)
    // Home reminds you to activate it, until you tick Activated.
    await q.getByRole('checkbox').uncheck()
    await goDashboard()
    const cardNeed = await need(page, 'card')
    assert.match(await cardNeed.textContent(), /Activate Discover it 5%/)
    await cardNeed.getByRole('button', { name: /^Card Guide/ }).click()
    await q.getByRole('checkbox').check()
    assert.equal((await saved()).activated.length, 1)
    await page.screenshot({ path: `${OUT}/122-which-quarter.png`, fullPage: true })
  } finally {
    await page.evaluate((cards) => {
      const d = JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data'))
      d.budget.overview.cards = cards
      if (d.cardRewards) d.cardRewards.showRotating = false
      localStorage.setItem('premium-planner:data', JSON.stringify(d))
    }, original)
    await page.reload()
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
    await form.getByLabel('By (optional)').fill('2027-12')
    await form.getByTestId('goal-need').getByText('$84 a month').waitFor() // $1,000 to go over 12 months
    await form.getByRole('button', { name: 'Add goal' }).click()
    await form.waitFor({ state: 'detached' })
    const savingsId = (await stored()).budget.accounts.list.find((a) => a.name === 'Test Savings').id
    let g = (await plans()).goals.find((x) => x.name === 'Test Rainy Day')
    assert.deepEqual([g.accountId, g.target, g.targetMonth, g.monthly], [savingsId, 2000, '2027-12', 100])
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

    // Which card?: December's card comes from the rotation.
    await nav('Card Guide')
    await page.getByTestId('rotation').getByLabel('Dec card').selectOption('Test Plain Card')
    await page.getByTestId('cg-headline').getByText('Use the Test Plain Card this month').waitFor()
    assert.equal((await plans()).rotation['12'], 'Test Plain Card')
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
    // Step 195: with money kept in the app, copying again asks first.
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
      await page.getByTestId('report-check').scrollIntoViewIfNeeded()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no sideways scroll on a phone')
      await page.screenshot({ path: `${OUT}/105c-report-phone.png` })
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

await step('Switch off the spreadsheet (Step 106): a backup goes to Drive first, then App only; Back up now keeps the newest 12; restore from Drive; remove the old numbers; Link again', async () => {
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

    // Back up now, with 12 older backups already there: only the newest 12 are kept.
    for (let i = 1; i <= 12; i++) fakeBackups.files.unshift({ id: `old-${i}`, name: `Premium Planner backup 2025-${String(i).padStart(2, '0')}-01.json`, createdTime: `2025-${String(i).padStart(2, '0')}-01T00:00:00Z`, content: '{}' })
    await openSettings('Backups')
    await page.getByTestId('drive-backup').getByRole('button', { name: 'Back up now' }).click()
    await page.getByTestId('drive-backup').getByRole('button', { name: 'Back up now' }).waitFor()
    for (let i = 0; i < 40 && fakeBackups.files.length !== 12; i++) await page.waitForTimeout(100)
    assert.equal(fakeBackups.files.length, 12, 'the oldest backups were removed')
    assert.equal(fakeBackups.files.some((f) => f.id === 'old-1'), false)
    assert.equal(fakeBackups.files.filter((f) => f.id.startsWith('backup-')).length, before + 2)

    // Restore from Drive: lists the backups; picking one asks first (cancelled here).
    await page.getByRole('button', { name: 'Restore from Drive…' }).click()
    const list = page.getByTestId('drive-backup-list')
    await list.getByRole('button', { name: 'Restore' }).first().waitFor()
    assert.equal(await list.getByRole('button', { name: 'Restore' }).count(), 12)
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
  await page.keyboard.press('Enter')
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
  assert.deepEqual((await tiles.evaluateAll((els) => els.map((e) => e.dataset.state))).slice(0, 4), ['kept', 'kept', 'over', 'empty'])
  assert.match(await tiles.nth(2).textContent(), /^MarOverspent−\$300\$900 in\$1,200 out$/)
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
    await phoneGo(page, 'Other Financials') // Step 164: Other Financials is phone-only
    await page.locator('[data-testid="finance-back"], [data-testid="finance-phone-summary"]').first().waitFor()
    if (await page.getByTestId('finance-back').count()) await page.getByTestId('finance-back').click()
    // Step 93 (OF1): net worth on top, then one row per area; no strip of tabs to scroll sideways.
    await page.getByTestId('finance-phone-summary').waitFor()
    assert.equal(await page.getByRole('group', { name: 'Show' }).count(), 0)
    assert.deepEqual(await page.getByTestId('finance-phone-rows').locator('.phone-row-title').allTextContents(), [
      'Net worth over time',
      'Accounts',
      'Card of the month',
      'Debt-free',
      'Savings',
      'Goals',
      'Investments',
    ])
    assert.match(await page.getByTestId('finance-row-debt').textContent(), /Debt-free\$6,000 left · \$300 a monthMar 2029/)
    await page.screenshot({ path: `${OUT}/61b-finance-phone.png`, fullPage: true })
    await financeTab('Debt', 'debt-tab')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    // Step 108 (OP1): a plain card with the debt-free date, then one row per debt in payoff order.
    assert.equal(await page.getByTestId('stat-debt-free').textContent(), 'Mar 2029')
    assert.ok((await page.getByTestId('debt-card').count()) > 0)
    assert.equal(await page.locator('.of-view .of-hero, .of-view table').count(), 0, 'no navy box or table on a phone')
    await page.screenshot({ path: `${OUT}/62-debt-phone.png` })
    await financeTab('Net worth', 'networth-tab')
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(wide <= 0, `net worth page is ${wide}px too wide`)
    // Step 108 (OP1): net worth in a card, then month rows (no chart or table on a phone).
    assert.equal(await page.getByTestId('networth-chart').count(), 0)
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
    // Step 93 (BU1): everyday money left on top, then each everyday category with a bar; a row opens its plan.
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
    await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Year' }).click()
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
    // Step 93 (MR1): the figures, the insights, then each table as a row that opens it in a panel.
    await page.getByTestId('report-phone-row').first().waitFor()
    assert.equal(await page.getByTestId('report-section').count(), 0)
    await page.getByTestId('report-phone-row').filter({ hasText: 'Where the money came from' }).click()
    await page.getByRole('dialog').getByTestId('report-section').waitFor()
    assert.ok((await page.getByRole('dialog').getByTestId('report-row').count()) > 0)
    await page.screenshot({ path: `${OUT}/69b-report-phone-table.png` })
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    // The four figures go two across.
    const scoreTops = await Promise.all(['stat-report-income', 'stat-report-spending', 'stat-report-net'].map(async (id) => (await page.getByTestId(id).boundingBox()).y))
    assert.ok(Math.abs(scoreTops[0] - scoreTops[1]) < 2 && scoreTops[2] > scoreTops[0] + 20, 'figures sit two across')
    const report = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    assert.ok(report <= 0, `the report is ${report}px too wide`)
    await page.screenshot({ path: `${OUT}/69-report-phone.png` })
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
    await phoneGo(page, 'Other Financials')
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
  // The phone's Wealth overview (Step 93, FD1): net worth with own/owe, and two insight lines.
  await phoneMoney()
  const nw = page.getByTestId('findash-networth')
  assert.match(await nw.textContent(), /^Net worthOwn \$4,000 · owe \$5,000−\$1,000▲ \$500/)
  const insights = page.getByTestId('findash-insights')
  assert.match(await insights.textContent(), /^Worth knowingCash flow: March net -\$300\.Budget: Snacks is over budget\./)
  await insights.screenshot({ path: `${OUT}/88-money-insights.png` })
  await insights.getByRole('button', { name: 'Monthly Report ›' }).click()
  await page.getByRole('heading', { name: /Monthly Report: March 2027/, level: 1 }).waitFor() // the phone keeps its title
  await phoneMoney()
  await nw.click()
  await page.getByTestId('finance-phone-summary').waitFor()
  await deskAgain()
  await goBudget()
})

await step('Paychecks (Step 85): read from the Paycheck Log, distribution accounts from the Savings Tracker, edit a line, add a line, refresh asks first, Dashboard next payday', async () => {
  await goTo('Paychecks')
  await page.getByTestId('pay-headline').waitFor() // Step 159: the title says what's still to come
  // Step 159 (PC1): one row per paycheck; clicking a row opens its lines (the paycheck card) below the table.
  const rows = page.getByTestId('pay-desk-row')
  const card = async (i) => {
    await rows.nth(i).getByRole('button').click()
    return page.getByTestId('pay-card')
  }
  // Read this month from the Income Tracker's Paycheck Log (the button shows when nothing is stored yet).
  if (await page.getByTestId('pay-empty').count()) await page.getByTestId('pay-empty').getByRole('button').click()
  await rows.first().waitFor()
  assert.equal(await rows.count(), 3)
  assert.equal(await page.getByTestId('pay-card').count(), 1, 'one paycheck open at a time')
  assert.match(await rows.nth(0).textContent(), /Paycheck 1.*Received.*\$520\.00\+\$20\.00/)
  assert.match(await (await card(0)).textContent(), /Paycheck 1Received.*\$520\.00planned \$500\.00 · \+\$20\.00/)
  assert.match(await (await card(1)).textContent(), /Paycheck 2Next/)
  assert.match(await (await card(2)).textContent(), /Paycheck 3Expected/)
  const strip = await page.getByTestId('pay-strip').textContent()
  assert.match(strip, /Came in so far\$520\.001 of 3 paychecks · \$20\.00 more than planned/)
  assert.match(strip, /Still to come\$1,100\.002 paychecks/)
  assert.match(strip, /To savings\$620\.00bills \$750\.00 · loans \$250\.00/)
  assert.equal(await page.getByTestId('pay-headline').textContent(), '$1,100 still to come this month')
  assert.match(await page.getByTestId('pay-needs').textContent(), /^Every dollar has a job/)
  // The side column (needs a job, distribution accounts) sits beside the table.
  {
    const t = await page.getByTestId('pay-table').boundingBox()
    const n = await page.getByTestId('pay-needs').boundingBox()
    assert.ok(n.x > t.x + t.width - 1, 'side column to the right of the table')
  }
  assert.match(await (await card(2)).getByTestId('pay-line').nth(1).textContent(), /Test Fundextra\$250\.00/)
  assert.match(await page.getByTestId('pay-source').textContent(), /^As in your spreadsheet/)
  // Distribution accounts: this month's planned vs actual from the Savings Tracker.
  assert.deepEqual(
    (await page.getByTestId('pay-dist-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()),
    ['Test Fund $300.00 $120.00 −$180.00', 'Test IRA $10.00 — −$10.00'],
  )
  assert.match((await page.getByTestId('pay-dist').locator('tfoot').innerText()).replace(/\s+/g, ' '), /Total \$310\.00 \$120\.00 −\$190\.00/)
  // Step 92: on a phone, one line per paycheck; tap one to see it in a bottom panel; savings open on tap.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    const rows = page.getByTestId('pay-row')
    await rows.first().waitFor()
    assert.equal(await rows.count(), 3)
    assert.match(await rows.nth(0).textContent(), /Paycheck 1 · .*Every dollar has a job|Paycheck 1 · .*not assigned|Paycheck 1 · .*Received/)
    assert.match(await rows.nth(2).textContent(), /Paycheck 3 · .*\$\d.*plannedExpected/)
    assert.equal(await page.getByTestId('pay-card').count(), 0, 'no cards on the page itself')
    await rows.nth(2).click()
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
    assert.ok(h < 844 * 1.2, `the phone page is short (${h}px)`)
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
  // Edit a line: the card now has money not assigned, and the month counts as yours.
  await (await card(2)).getByTestId('pay-line').nth(1).click()
  const lineForm = page.getByTestId('pay-line-form')
  await lineForm.getByLabel('Amount').fill('200')
  await lineForm.getByRole('button', { name: 'Save' }).click()
  await lineForm.waitFor({ state: 'detached' })
  assert.equal(await (await card(2)).getByTestId('pay-left').textContent(), '$50.00 not assigned yet')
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
  assert.equal(await (await card(2)).getByTestId('pay-left').textContent(), '✓ Every dollar has a job')
  assert.equal(await (await card(2)).getByTestId('pay-leftover').count(), 0)
  assert.equal((await stored()).paychecks.leftoverRule.to, 'Test Fund')
  // Take the suggested line off again so the rest of this check starts from $50 not assigned.
  await (await card(2)).getByTestId('pay-line').last().click()
  await lineForm.getByRole('button', { name: 'Delete' }).click()
  await lineForm.waitFor({ state: 'detached' })
  assert.equal(await (await card(2)).getByTestId('pay-left').textContent(), '$50.00 not assigned yet')
  // Add a line: every dollar has a job again. A name and amount are needed.
  await (await card(2)).getByRole('button', { name: '+ Add a line' }).click()
  await lineForm.getByRole('button', { name: 'Add line' }).click()
  await lineForm.getByText('Please say where this money goes.').waitFor()
  await lineForm.getByLabel('Goes to').fill('Test Gym')
  await lineForm.getByLabel('Amount').fill('50')
  await lineForm.getByRole('radio', { name: 'Other' }).click()
  await lineForm.getByRole('button', { name: 'Add line' }).click()
  await lineForm.waitFor({ state: 'detached' })
  assert.equal(await (await card(2)).getByTestId('pay-left').textContent(), '✓ Every dollar has a job')
  // Mark Paycheck 2 as arrived.
  await (await card(1)).getByRole('button', { name: 'Edit Paycheck 2 amount and date' }).click()
  const checkForm = page.getByTestId('pay-check-form')
  await checkForm.getByLabel(/Amount that came in/).fill('510')
  await checkForm.getByRole('button', { name: 'Save' }).click()
  await checkForm.waitFor({ state: 'detached' })
  assert.match(await (await card(1)).textContent(), /Paycheck 2Received/)
  assert.match(await (await card(2)).textContent(), /Paycheck 3Next/)
  await page.screenshot({ path: `${OUT}/85-paychecks.png` })
  const saved = (await stored()).paychecks.months
  const key = `${payY}-${String(payM).padStart(2, '0')}`
  assert.equal(saved[key].edited, true)
  // Step 155: the Wealth overview lists the next payday under Coming up (or Needs you if it's late) and opens Paychecks.
  await goTo('Wealth overview')
  const pay = page.getByTestId('overview-coming-row').filter({ hasText: '+$600.00' }).or(page.getByTestId('overview-need').filter({ hasText: 'not in yet' })).first()
  await pay.getByRole('button').click()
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
    assert.match((await row.innerText()).replace(/\s+/g, ' '), /^Test Fund \$300\.00 \$40\.00 −\$260\.00/)
    const names = (await page.getByTestId('pay-dist-row').locator('th').allTextContents())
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
  const cards = page.getByTestId('pay-desk-row') // Step 159: a row per paycheck
  await cards.first().waitFor()
  assert.equal(await cards.count(), n)
  assert.match(await cards.nth(0).textContent(), /Paycheck 1.*Next/)
  assert.match(await cards.nth(1).textContent(), /Paycheck 2.*Planned/)
  await cards.nth(1).getByRole('button').click()
  assert.match(await page.getByTestId('pay-card').textContent(), /Paycheck 2Planned/)
  assert.ok((await page.getByTestId('pay-card').getByTestId('pay-line').count()) > 0, 'lines copied from the last paycheck')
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
      { trip: 'Test Log Weekend', city: 'Testville', state: 'Colorado', country: 'United States', start: '2026-03-06', rating: 8, cost: 300, type: 'Road trip', transport: 'Car' },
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
  await appPage.locator('.top-back', { hasText: 'Planner' }).waitFor()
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

await step('Needs you (Step 193): Home lists what is waiting, each item does something, and Later puts it off', async () => {
  const own = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 2, serviceWorkers: 'block' })
  const p = await own.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(`needs you: ${e.message}`))
  const bill = (id, days, more) => ({ id, name: `Test ${id}`, amount: 50, dueDate: plus(days), repeat: null, payments: [], done: false, ...more })
  const task = (id, days) => ({ id, title: `Test task ${id}`, dueDate: plus(days), completed: false })
  const labels = () => p.getByTestId('needs-item').locator('.ny-label').allTextContents()
  const saved = () => p.evaluate(() => JSON.parse(window.premiumPlannerStore.getItem('premium-planner:data')))
  try {
    await p.goto(URL)
    await p.evaluate((d) => localStorage.setItem('premium-planner:data', JSON.stringify(d)), {
      version: 35,
      settings: { name: 'Test', moneySource: 'app' },
      tasks: [task('a', -9), task('b', -2), task('c', 0)],
      bills: [bill('Rent', -2), bill('Power', 1), bill('Phone', 2, { autopay: true }), bill('Water', 20)],
      dates: [{ id: 'd1', title: 'Renew passport', date: plus(12), category: 'Renewal', remindDays: 30, yearly: false }, { id: 'd2', title: 'Test birthday', date: plus(12), category: 'Birthday', remindDays: 30, yearly: true }],
    })
    await p.reload()
    const box = p.getByTestId('needs-box')
    await box.getByRole('heading', { name: 'Needs you' }).waitFor()
    assert.deepEqual(await box.locator('.ny-label').allTextContents(), ['Test Rent is 2 days late', '2 tasks are overdue'])
    assert.ok(await p.locator('main').evaluate((m) => m.scrollHeight <= m.clientHeight + 2), 'Home still fits one screen')
    await p.screenshot({ path: `${OUT}/193-needs-desk.png` })
    await box.getByRole('button', { name: 'See all' }).click()
    // The year in review joins from Dec 15 to Jan 15.
    const mine = async () => (await labels()).filter((l) => !/in review is ready/.test(l))
    assert.deepEqual(await mine(), ['Test Rent is 2 days late', '2 tasks are overdue', 'Test Power is due tomorrow', 'Renew passport'])
    await p.screenshot({ path: `${OUT}/193-needs-all.png` })
    // Later hides one; it's remembered, and can be brought back.
    await p.getByRole('button', { name: /^Later: hide "2 tasks/ }).click()
    assert.equal((await mine()).length, 3)
    await p.waitForTimeout(300)
    assert.deepEqual((await saved()).settings.needsLater, { tasks: plus(1) })
    await p.reload()
    await box.waitFor()
    assert.ok(!(await box.textContent()).includes('tasks are overdue'), 'still put off after a reload')
    await box.getByRole('button', { name: 'See all' }).click()
    await p.getByRole('button', { name: 'Show it again' }).click()
    assert.equal((await mine()).length, 4)
    // Pay opens the payment panel; once paid, the bill leaves the list.
    await p.getByRole('button', { name: 'Pay: Test Rent is 2 days late' }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Record $50.00' }).click()
    await p.waitForFunction(() => !document.querySelector('[data-testid="needs-box"]').textContent.includes('Rent'))
    assert.equal((await saved()).bills.find((b) => b.id === 'Rent').payments.length, 1)
    // Phone: the first list on Home, and nothing too wide.
    await p.setViewportSize({ width: 390, height: 844 })
    await p.reload()
    const first = p.getByTestId('phone-home-section').first()
    await first.getByRole('heading', { name: 'Needs you' }).waitFor()
    assert.equal(await first.getByTestId('need').count(), 3)
    await p.screenshot({ path: `${OUT}/193-needs-phone.png` })
    await first.getByRole('button', { name: 'See all' }).click()
    await p.getByTestId('needs-all').waitFor()
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll')
    await p.screenshot({ path: `${OUT}/193-needs-phone-all.png` })
    await p.getByRole('button', { name: /^See tasks/ }).last().click()
    await p.getByTestId('task').filter({ hasText: 'Test task a' }).waitFor()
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
    // The service is down: the pass is kept, and Sign in opens Google's older window.
    google.down = true
    await age()
    await p.reload()
    await openSettings('Devices & sync', p)
    await p.getByRole('button', { name: 'Sign in with Google' }).click()
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('premium-planner:google')).token === 'fake-token')
    assert.equal((await auth()).pass, pass)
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
    // Tab → page → pop-up: Back undoes them one by one.
    await p.locator('.tab', { hasText: 'Wealth' }).click()
    await p.getByTestId('hub-row-bills').click()
    await title('Bills')
    await settled(2)
    await p.locator('.top-bar').getByRole('button', { name: /new|add/i }).first().click()
    await p.getByTestId('new-menu').waitFor()
    await settled(3)
    await back()
    await p.getByTestId('new-menu').waitFor({ state: 'detached' })
    await title('Bills')
    await back()
    await p.getByTestId('hub-money').waitFor()
    // Closing something yourself leaves no extra press behind.
    await p.getByTestId('hub-row-bills').click()
    await title('Bills')
    await settled(2)
    await p.locator('.top-back').click()
    await p.getByTestId('hub-money').waitFor()
    await settled(1)
    // A level inside a page: an open note goes back to the list, then the hub, then Home.
    await phoneGo(p, 'Notes')
    await p.locator('.note-item').first().click()
    await p.getByTestId('note-page').waitFor()
    await settled(3)
    await back()
    await p.getByTestId('note-page').waitFor({ state: 'detached' })
    await p.locator('.note-item').first().waitFor()
    await back()
    await p.getByTestId('hub-planner').waitFor()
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
    await p.getByTestId('hub-planner').waitFor()
    await back()
    await p.getByRole('heading', { name: /Good / }).waitFor()
    await settled(0)
    // Two quick presses, and a reload in the middle, leave nothing behind.
    await p.locator('.tab', { hasText: 'Wealth' }).click()
    await p.getByTestId('hub-row-bills').click()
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

await step('Phone: bottom tabs Home · Planner · Money · Life · Search; a section tab opens its hub', async () => {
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
  assert.deepEqual(await mobile.locator('.tab .tab-label').allTextContents(), ['Home', 'Wealth', 'Planner', 'Life', 'Learning'])
  assert.match(await tab('Home').getAttribute('class'), /is-active/)
  assert.equal(await tab('Planner').locator('.tab-badge').textContent(), '3', 'tasks left today')
  // A section tab opens its hub; a row opens the page; the top bar's back button returns to the hub.
  await tab('Wealth').click()
  await mobile.getByTestId('hub-money').waitFor()
  assert.equal(await mobile.locator('.top-bar .top-title').textContent(), 'Wealth')
  assert.match(await mobile.getByTestId('hub-row-bills').textContent(), /1 bill due this week/)
  await mobile.getByTestId('hub-row-bills').click()
  await mobile.getByRole('heading', { name: 'Bills', level: 1 }).waitFor()
  assert.match(await tab('Wealth').getAttribute('class'), /is-active/, 'Wealth stays lit on its pages')
  await mobile.getByRole('button', { name: 'Back to Wealth' }).click()
  await mobile.getByTestId('hub-money').waitFor()
  await tab('Planner').click()
  await mobile.getByTestId('hub-planner').waitFor()
  assert.match(await mobile.getByTestId('hub-summary').textContent(), /3\s*tasks left/)
  await mobile.getByTestId('hub-row-planner').click()
  // On a phone the Planner opens on Week (a computer opens on Month): a strip of 7 days (Step 94).
  await mobile.getByTestId('planner-strip').waitFor()
  assert.equal(await mobile.getByRole('button', { name: 'Week', exact: true }).getAttribute('aria-pressed'), 'true')
  const box = await mobile.locator('.tab-bar').boundingBox()
  const screenH = await mobile.evaluate(() => innerHeight)
  assert.ok(box.y + box.height <= screenH + 1 && box.y > screenH - 160, 'tabs sit at the bottom of the screen')
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
})

await step('Phone: the Planner, Money and Life hubs list every page; projects are in the Planner hub and Settings in Life', async () => {
  await tab('Planner').click()
  const rows = async () => (await mobile.locator('.hub-row .hub-label').allTextContents())
  assert.deepEqual(await rows(), ['Today', 'Upcoming', 'Planner', 'Habits & Routines', 'Important Dates', 'Completed', 'Notes', 'Garden project', 'New project'])
  await mobile.screenshot({ path: `${OUT}/70-phone-hub-planner.png` })
  await tab('Wealth').click()
  assert.deepEqual(await rows(), ['Budget', 'Transactions', 'Bills', 'Paychecks', 'Card Guide', 'Financial Calendar', 'Other Financials', 'Monthly Report'], 'no Financial Dashboard on a phone (Step 98)')
  await tab('Life').click()
  assert.deepEqual(await rows(), ['Health', 'Travel', 'Bucket List', 'Books', 'Recipes', 'Learning', 'Year in review', 'Settings'])
  await mobile.screenshot({ path: `${OUT}/70-phone-hub-life.png` })
  const h = await mobile.locator('.hub').evaluate((el) => el.getBoundingClientRect().bottom)
  assert.ok(h < 844 - 60, `the Life hub fits on one screen (ends at ${h})`)
  await tab('Planner').click()
  // Step 177: "All projects" opens the page with every project; tapping one opens it.
  await mobile.getByRole('button', { name: /All projects/ }).click()
  assert.match(await mobile.getByTestId('project-row').textContent(), /Garden project.*no target.*0 of 1 done.*Buy seeds/)
  await mobile.screenshot({ path: `${OUT}/177-projects-phone.png` })
  await mobile.getByTestId('project-row').getByRole('button').click()
  await mobile.getByRole('button', { name: '‹ All projects' }).waitFor()
  await tab('Planner').click()
  await mobile.locator('.hub-row', { hasText: 'Garden project' }).click()
  await mobile.getByRole('heading', { name: 'Garden project', level: 1 }).waitFor()
  assert.match(await tab('Planner').getAttribute('class'), /is-active/, 'Planner is lit while on a project')
  assert.equal(await mobile.locator('.sidebar').isVisible(), false, 'no slide-up menu any more')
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
  await mobile.locator('.notes-view .view-header').getByRole('button', { name: 'New note' }).click()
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
  // Today: a navy summary, then one list; no day ribbon.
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

await step('Phone: the round + button opens a short form in a panel that slides up from the bottom', async () => {
  const fab = mobile.getByRole('button', { name: 'Add task' })
  const b = await fab.boundingBox()
  const [screenW, screenH] = await mobile.evaluate(() => [innerWidth, innerHeight])
  assert.ok(Math.abs(b.width - 56) < 1 && Math.abs(b.height - 56) < 1, `a round button (${b.width}x${b.height})`)
  assert.ok(b.x + b.width > screenW - 60 && b.y + b.height < screenH - 62, 'bottom right, above the tabs')
  await fab.click()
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
  await fab.click()
  await mobile.getByRole('dialog').locator('.modal-header').evaluate((el) => {
    const touch = (y) => new Touch({ identifier: 1, target: el, clientX: 100, clientY: y })
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(300)], changedTouches: [touch(300)] }))
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(420)] }))
  })
  assert.equal(await mobile.getByRole('dialog').count(), 0, 'closed by swiping down')
})

await step('Phone: the + button on Bills adds a bill; Home and Planner screenshots', async () => {
  await phoneGo(mobile, 'Bills')
  await mobile.getByRole('button', { name: 'Add bill' }).click()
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

await step('Phone: Home is a curved navy band, then plain lists (Today, Habits, Coming up, You) with no cards; "Edit Dashboard" hides sections and is remembered (Step 97)', async () => {
  await tab('Home').click()
  const section = (name) => mobile.getByTestId('phone-home-section').filter({ has: mobile.getByRole('heading', { name, exact: true, level: 2 }) })
  await mobile.getByTestId('life-hero').waitFor()
  // Habits and You only show once there's something in them (this test phone has neither yet).
  assert.deepEqual(await mobile.getByTestId('phone-home-section').locator('h2').allTextContents(), ['Needs you', 'Today', 'Coming up'])
  assert.equal(await mobile.getByTestId('life-panel').count(), 0, 'no cards on a phone')
  // The band joins the top bar and has rounded bottom corners only.
  const [bar, band] = [await mobile.locator('.top-bar').boundingBox(), await mobile.getByTestId('life-hero').boundingBox()]
  assert.ok(Math.abs(band.y - (bar.y + bar.height)) <= 1, 'the band starts right under the top bar')
  assert.equal(await mobile.getByTestId('life-hero').evaluate((el) => getComputedStyle(el).borderTopLeftRadius), '0px')
  assert.notEqual(await mobile.getByTestId('life-hero').evaluate((el) => getComputedStyle(el).borderBottomLeftRadius), '0px')
  assert.equal(await mobile.getByTestId('life-stat-left').locator('dd').textContent(), '3')
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
  assert.equal(await section('Today').getByTestId('life-task').count(), 3, 'the next three tasks')
  assert.equal(await section('Today').getByTestId('life-task').locator('.ld-title').first().textContent(), 'Water the plants')
  assert.ok((await section('Coming up').getByTestId('life-coming').count()) > 0)
  const h = await mobile.evaluate(() => document.querySelector('.main').scrollHeight / window.innerHeight)
  assert.ok(h < 1.4, `Home is short (${h.toFixed(2)} screens)`)
  await mobile.screenshot({ path: `${OUT}/73a-phone-dashboard.png`, fullPage: true })
  await mobile.getByRole('button', { name: 'Edit Dashboard' }).click()
  const dialog = mobile.getByRole('dialog', { name: 'Edit Dashboard' })
  assert.equal(await dialog.getByRole('switch').count(), 5)
  await dialog.getByRole('switch', { name: 'Coming up' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()
  assert.equal(await section('Coming up').count(), 0, 'Coming up is hidden')
  await mobile.reload()
  await mobile.getByRole('heading', { name: /Good (morning|afternoon|evening), Sam/ }).waitFor()
  assert.equal(await section('Coming up').count(), 0, 'remembered')
  await mobile.getByRole('button', { name: 'Edit Dashboard' }).click()
  await dialog.getByRole('switch', { name: 'Coming up' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()
  assert.equal(await section('Coming up').count(), 1)
  // Tapping a habit chip adds 1 for today.
  const chip = section('Habits').locator('button.ph-chip:not(.is-more)').first()
  if (await chip.count()) {
    const before = await chip.textContent()
    await chip.click()
    await mobile.waitForFunction((b) => document.querySelector('.ph-chips')?.textContent !== b, await section('Habits').locator('.ph-chips').textContent())
    assert.notEqual(await section('Habits').locator('.ph-chips').textContent(), before)
  }
})

await step('Phone: the Financial Dashboard still works at phone size when opened (Step 93, FD1), though the Money hub no longer lists it (Step 98)', async () => {
  await phoneMoney()
  await page.getByTestId('findash-phone-summary').waitFor()
  assert.deepEqual(await page.getByTestId('findash-phone-rows').locator('.phone-row-title').allTextContents(), ['Bills', 'Budget', 'Net worth', 'Next payday'])
  assert.equal(await page.locator('section.dash-card').count(), 0, 'the old cards are gone')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing scrolls sideways')
  await page.screenshot({ path: `${OUT}/73b-phone-financial-dashboard.png`, fullPage: true })
  await deskAgain()
  await goDashboard()
})

await step('Phone: Budget is everyday money left, then a row per category; tapping one changes its plan (Step 93, BU1)', async () => {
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
  // Step 93 (BU1): everyday money left on top, then a row per everyday category with a bar.
  assert.match(await mobile.getByTestId('budget-phone-summary').textContent(), /\$925 over plan, everyday.*\$1,325 of \$400 everyday/)
  const rows = mobile.getByTestId('budget-phone-row')
  assert.deepEqual(await rows.locator('.phone-row-title').allTextContents(), ['Groceries', 'Gas'])
  assert.match(await rows.nth(0).textContent(), /Groceries\$935 over\$1,235 of \$300/)
  const more = mobile.locator('.phone-more', { hasText: 'with nothing planned or spent' })
  if (await more.count()) {
    await more.click()
    assert.equal(await rows.count(), 3)
  }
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
  assert.equal(await secs.count(), 7)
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
      for (const el of document.querySelectorAll('.button, .tab, .hub-row, .sc-nav-item, .view-switch button, select')) {
        if (shown(el) && el.getBoundingClientRect().height * zoom < 39.5) out.push(`button ${el.className}: ${el.textContent.slice(0, 20)}`)
      }
      return out
    })
  for (const page of ['Budget', 'Bills', 'Today', 'Important Dates', 'Books']) {
    await phoneGo(mobile, page)
    assert.deepEqual(await tooSmall(), [], `${page} at 85%`)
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

await step('Desktop: no tabs or phone top bar; the cream page and navy sidebar (like the phone), with search in a bar along the top', async () => {
  assert.equal(await page.locator('.tab-bar').isVisible(), false)
  assert.equal(await page.locator('.top-bar').isVisible(), false)
  assert.equal(await page.locator('.topnav').isVisible(), true)
  const colour = (sel) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor)
  assert.equal(await colour('body'), 'rgb(247, 243, 234)', 'cream page, same as the phone')
  assert.equal(await colour('.topnav'), 'rgb(20, 33, 61)', 'navy top bar')
  assert.equal(await page.locator('.topnav').getByRole('searchbox', { name: 'Search tasks' }).count(), 1)
  // Step 153: Home · Wealth · Planner · Life · Learning across the top, each section with its own menu.
  assert.deepEqual((await page.locator('.topnav-nav > .nav-item, .topnav-link').allTextContents()).map((t) => t.trim()), ['Home', 'Wealth', 'Planner', 'Life', 'Learning'])
})

await step('Wealth overview (Step 155 OV1): navy band, then Needs you · Coming up · Cash flow, then What you have and owe beside Savings goals; links open their pages', async () => {
  await nav('Wealth overview')
  await page.getByTestId('overview-band').waitFor()
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Where you stand')
  assert.deepEqual(await page.locator('.section-tabs .section-tab').allTextContents(), ['Overview', 'Budget', 'Transactions', 'Bills', 'Paychecks', 'Net worth', 'Savings', 'Debt', 'Investments', 'Card Guide', 'Calendar', 'Report'])
  const box = (name) => page.getByRole('region', { name, exact: true }).boundingBox()
  const band = await page.getByTestId('overview-band').boundingBox()
  const [needs, coming, flow, have, goals] = await Promise.all(['Needs you', 'Coming up', 'Cash flow', 'What you have and owe', 'Savings goals'].map(box))
  assert.ok(needs.y > band.y + band.height && Math.abs(needs.y - coming.y) < 2 && Math.abs(needs.y - flow.y) < 2 && needs.x < coming.x && coming.x < flow.x, 'three across under the band')
  assert.ok(have.y > needs.y + needs.height && Math.abs(have.y - goals.y) < 2 && have.width > goals.width * 1.8, 'What you have and owe is two columns wide')
  // Savings goals: the first three goals with a bar each.
  assert.ok((await page.getByTestId('overview-goal').count()) <= 3)
  // Nothing scrolls sideways.
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: `${OUT}/89-wealth-overview.png` })
  await page.getByRole('button', { name: 'Open Savings' }).click()
  await page.getByTestId('goals-tab').waitFor()
  await page.getByTestId('sg-headline').waitFor() // Step 161: its own page on a computer
  await nav('Wealth overview')
  await page.getByRole('button', { name: 'Open Calendar' }).click()
  await page.getByTestId('fincal-headline').waitFor() // Step 166: "<Month>: N bills, N paydays"
  await nav('Wealth overview')
  // A narrower window: the band and panels wrap to fewer columns, still no sideways scroll.
  await page.setViewportSize({ width: 1024, height: 768 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: `${OUT}/89b-wealth-overview-narrow.png` })
  await page.setViewportSize({ width: 1280, height: 820 })
})

await step('Top bar: "/" opens search, the gear opens Settings, + New → Task adds a task', async () => {
  await nav('Wealth overview')
  await page.locator('main').click({ position: { x: 5, y: 80 } })
  await page.keyboard.press('/')
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Search tasks')
  await page.keyboard.press('Escape')
  await nav('Wealth overview')
  await page.locator('.topnav-right').getByRole('button', { name: 'Settings' }).click()
  await page.locator('.topnav-right [aria-current="page"]').waitFor()
  await page.locator('.topnav').getByRole('button', { name: 'New', exact: true }).click()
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

  // The Dashboard's Reading line, which opens Books.
  await goDashboard()
  assert.equal((await page.getByTestId('life-reading').innerText()).replace(/\s+/g, ' ').trim(), 'Reading · nothing right now · 1 of 3 this year')
  await page.getByTestId('life-reading').click()
  await page.getByTestId('books-subtitle').waitFor()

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
    searched.push(q.get('title'))
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ docs: q.get('title') === 'Test Import Wish' ? [{ cover_i: 777 }] : [] }) }).catch(() => {})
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
  assert.ok(!searched.includes('Test Import Reading'), 'a book whose ISBN has a cover is not searched')
  await page.screenshot({ path: `${OUT}/90-book-covers.png` })
  await page.reload()
  await goTo('Books')
  await tiles.first().waitFor()
  // The search answer is remembered: no second search after a reload.
  const before = searched.length
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="book-tile"]')].find((t) => t.textContent.includes('Test Import Wish'))?.querySelector('img')?.naturalWidth > 0)
  assert.ok(!searched.slice(before).includes('Test Import Wish'), 'the found cover is remembered on this device')
  // Clicking a cover opens the book.
  await tiles.filter({ hasText: 'Test Import Wish' }).getByRole('button').click()
  await form.waitFor()
  assert.equal(await form.getByLabel('Title').inputValue(), 'Test Import Wish')
  await form.getByRole('button', { name: 'Cancel' }).click()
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
  assert.equal((await stored()).version, 36)

  await goTo('Recipes')
  assert.equal(await page.getByTestId('recipes-headline').textContent(), '2 recipes · 2 meals planned this week')
  assert.match(await page.getByTestId('recipes-strip').textContent(), /This week2 mealsplanned · 0 items to buy/)
  // Breakfast comes first, and the first recipe is open.
  assert.deepEqual(await page.locator('.recipe-item-name').allTextContents(), ['Test Oat Jars', 'Test Pepper Chicken'])
  await page.getByTestId('recipe-item').filter({ hasText: 'Test Pepper Chicken' }).click()
  const pg = page.getByTestId('recipe-page')
  await pg.getByRole('heading', { name: 'Test Pepper Chicken' }).waitFor()
  assert.match(await pg.getByTestId('recipe-facts').innerText(), /^Prep 10 min · Cook 20 min · Total 30 min · Serves 4 · Easy\s*❄ Freezes 3 months$/)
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
  // Filters: favourites, high protein, search by ingredient.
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

await step('Learning center (Step 110): 21 subjects in the index, disciplines and topics, objectives, a logged session and the timer, search, Home line, phone', async () => {
  await goTo('Learning')
  await page.getByTestId('learning-desk').waitFor()
  // Step 151: Today has three headline numbers and offers a study plan when there is none.
  assert.match(await page.getByTestId('learning-strip').textContent(), /this week.*day streak.*cards to study/)
  assert.match(await page.getByTestId('learning-ov-course').textContent(), /No study plan yet/)
  // Step 151: the five header tabs.
  assert.deepEqual(await page.getByTestId('learning-tabs').locator('nav button').allTextContents(), ['Today', 'Subjects', 'Library', 'Practice', 'Progress'])
  await page.getByTestId('learning-index-subjects').click()
  const subjects = page.getByTestId('learning-subjects')
  assert.equal(await subjects.locator('.lc-studying').count(), 0, 'nothing studied yet')
  assert.equal(await subjects.locator('.lc-rest-sub').count(), 21, 'the 21 starting subjects fold under Not started')
  // The category chips and the find box narrow the list.
  await subjects.getByRole('button', { name: 'Mythology', exact: true }).click()
  assert.equal(await subjects.locator('.lc-rest-sub').count(), 4)
  await subjects.getByRole('button', { name: 'All', exact: true }).click()
  await subjects.getByLabel('Find a subject or topic').fill('anat')
  assert.equal(await subjects.locator('.lc-rest-sub').count(), 1)
  await subjects.getByLabel('Find a subject or topic').fill('')

  // Open Anatomy; add a section (discipline) and a topic under it.
  await subjects.locator('.lc-rest-sub', { hasText: 'Anatomy' }).click()
  assert.equal(await page.getByTestId('learning-index-subjects').getAttribute('aria-current'), 'page', 'a subject page lights up Subjects')
  const ws = page.getByTestId('learning-subject')
  await ws.getByRole('heading', { name: 'Anatomy', level: 1 }).waitFor()
  assert.deepEqual(await ws.getByRole('tab').allTextContents(), ['Topics0', 'Notes & books0', 'Study plan'], 'Step 151: three subject tabs')
  await page.getByTestId('learning-disciplines').locator('summary').click()
  await page.getByLabel('New discipline').fill('Test gross anatomy')
  await page.getByTestId('learning-disciplines').getByRole('button', { name: 'Add' }).click()
  await page.getByTestId('learning-disciplines').getByText('Test gross anatomy').waitFor()
  await page.locator('.lc-grp', { hasText: 'Test gross anatomy' }).getByRole('button', { name: '＋ Topic' }).click()
  const tf = page.getByTestId('learning-topic-form')
  await tf.getByLabel('Name').fill('Test bones')
  assert.equal(await tf.getByLabel('Discipline').inputValue() !== '', true, 'the discipline is picked')
  await tf.getByRole('button', { name: 'Add', exact: true }).click()
  const syl = page.getByTestId('learning-syllabus')
  await syl.getByRole('button', { name: 'Test bones' }).waitFor()
  assert.equal(await syl.getByText('ANAT-01').evaluate((e) => getComputedStyle(e).fontSize), '0px', 'Step 150: codes stay off screen')
  await syl.getByRole('button', { name: 'Test bones' }).click()

  // The topic page: medical note, status, an objective ticked off.
  const tp = page.getByTestId('learning-topic')
  await tp.getByRole('heading', { name: 'Test bones', level: 1 }).waitFor()
  await page.getByTestId('learning-med-note').waitFor()
  await tp.getByRole('radio', { name: 'Learning' }).click()
  assert.equal(await tp.getByRole('radio', { name: 'Learning' }).getAttribute('aria-checked'), 'true')
  await page.getByLabel('New objective').fill('Test: name the cranial bones')
  await page.getByTestId('learning-objectives').getByRole('button', { name: 'Add' }).click()
  await page.getByLabel('Done: Test: name the cranial bones').check()
  assert.match(await page.getByTestId('learning-objectives').textContent(), /1 of 1 met/)

  // A logged 30-minute session, then the timer.
  await tp.getByRole('button', { name: 'Log session' }).click()
  const sf = page.getByTestId('learning-session-form')
  assert.equal(await sf.getByLabel('Topic (optional)').locator('option:checked').textContent(), 'Test bones')
  await sf.getByLabel('Minutes').fill('30')
  await sf.getByRole('button', { name: 'Log session' }).click()
  // Step 152: study history is folded on the topic page.
  await tp.getByTestId('learning-topic-history').locator('summary').click()
  await tp.getByTestId('learning-topic-history').getByRole('cell', { name: '30 min' }).waitFor()
  await tp.getByRole('button', { name: '▶ Study' }).click()
  const timer = page.getByTestId('learning-timer')
  await timer.waitFor()
  assert.match(await timer.textContent(), /Test bones/)
  await timer.getByRole('button', { name: 'Pause' }).click()
  await timer.getByRole('button', { name: 'Resume' }).waitFor()
  await timer.getByRole('button', { name: 'Stop & save' }).click()
  await timer.waitFor({ state: 'detached' })
  assert.match(await tp.getByTestId('learning-topic-history').locator('summary').textContent(), /^Study history ?2 sessions ·/)
  // Step 152: Practise this topic, and priority/difficulty are no longer shown on the page.
  assert.match(await tp.getByTestId('learning-topic-practice').textContent(), /no flashcards yet[\s\S]*no scores yet/)
  assert.equal(await page.getByText('Priority', { exact: true }).count(), 0)
  await page.screenshot({ path: `${OUT}/110-learning-topic.png` })

  // Today picks up where you left off, and Anatomy moves up to Studying now.
  await page.getByTestId('learning-index-today').click()
  assert.match(await page.getByTestId('learning-ov-recent').textContent(), /Test bones/)
  assert.match(await page.getByTestId('learning-strip').textContent(), /^\d+ min/)
  await page.getByTestId('learning-index-subjects').click()
  assert.match(await page.getByTestId('learning-studying').textContent(), /Anatomy/)
  await page.getByTestId('learning-index-today').click()
  await page.screenshot({ path: `${OUT}/110-learning-desk.png` })

  // Saved as data version 29.
  const saved = await stored()
  assert.equal(saved.version, 36)
  assert.equal(saved.learning.topics.length, 1)
  assert.equal(saved.learning.sessions.length, 2)

  // Search finds the topic and opens it.
  await searchBox().fill('test bones')
  await searchBox().press('Enter')
  await page.getByTestId('search-learning').getByTestId('search-hit').first().click()
  await page.getByTestId('learning-topic').getByRole('heading', { name: 'Test bones' }).waitFor()

  // The Dashboard's Learning line opens the topic.
  await goDashboard()
  assert.match(await page.getByTestId('life-learning').innerText(), /Anatomy › Test bones/)
  await page.getByTestId('life-learning').click()
  await page.getByTestId('learning-topic').waitFor()

  // Phone: the Life hub row, Desk / Library tabs and no index pane.
  await nav('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.locator('.tab-bar .tab', { hasText: 'Life' }).click()
    await page.locator('.hub-row', { hasText: 'Anatomy › Test bones' }).waitFor()
    await phoneGo(page, 'Learning')
    await page.getByTestId('learning-desk').waitFor()
    assert.equal(await page.getByTestId('learning-tabs').count(), 0)
    await page.getByRole('tab', { name: 'Subjects' }).click()
    await page.getByTestId('learning-subjects').getByRole('button', { name: /Anatomy/ }).click()
    await page.getByTestId('learning-subject').waitFor()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 1, `no sideways scrolling (${overflow}px)`)
    await page.screenshot({ path: `${OUT}/110-learning-phone.png` })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Learning library and notes (Step 111): a textbook with chapters, logging pages, a Blocks note with a definition, the Cornell switch, export, search, phone', async () => {
  await goTo('Learning')
  await page.getByTestId('learning-index-library').click()
  const lib = page.getByTestId('learning-library')
  await lib.getByRole('heading', { name: 'Library', level: 1 }).waitFor()
  await lib.getByRole('tab', { name: /^Books/ }).waitFor()
  await lib.getByRole('button', { name: '＋ Book or link' }).click()
  const sf = page.getByTestId('learning-source-form')
  await sf.getByLabel('Title').fill('Test anatomy textbook')
  await sf.getByLabel('Authors').fill('Testauthor, A.')
  await sf.getByLabel('Pages').fill('300')
  await sf.getByLabel('Add a subject').selectOption({ label: 'ANAT · Anatomy' })
  await sf.getByRole('button', { name: 'Add source' }).click()

  // The source record opens; type its chapters by pasting a list.
  const src = page.getByTestId('learning-source')
  await src.getByRole('heading', { name: 'Test anatomy textbook', level: 1 }).waitFor()
  assert.doesNotMatch(await src.textContent(), /TXT-01/) // Step 152: reference codes stay off the page
  await page.getByTestId('learning-contents').getByRole('button', { name: '＋ Add chapters' }).click()
  const cf = page.getByTestId('learning-chapters-form')
  await cf.getByLabel('Chapter list').fill('1 Test intro 1-100\n2 Test bones chapter 101-200\n3 Test joints 201-300')
  await cf.getByRole('button', { name: 'Save chapters' }).click()
  const contents = page.getByTestId('learning-contents')
  await contents.getByText('Test bones chapter').waitFor()
  assert.equal(await contents.locator('tbody tr').count(), 3)

  // Log reading to page 150 with 25 minutes: chapter 1 ticks, chapter 2 is current, a study session is added.
  await src.getByRole('button', { name: 'Log pages' }).click()
  const rf = page.getByTestId('learning-reading-form')
  await rf.getByLabel('Now on page').fill('150')
  assert.match(await rf.textContent(), /150 pages · Ch 2 Test bones chapter/)
  await rf.getByLabel('Minutes (optional)').fill('25')
  await rf.getByRole('button', { name: 'Log reading' }).click()
  await rf.waitFor({ state: 'detached' })
  assert.equal(await contents.getByLabel('Chapter 1 done').isChecked(), true)
  assert.equal(await contents.getByLabel('Chapter 2 done').isChecked(), false)
  assert.match(await src.locator('.lc-strip').textContent(), /50%p\. 150 of 300.*1 \/ 3chapters done.*25 minreading time/)
  await src.getByTestId('learning-reading-log').locator('summary').click() // Step 152: the log is folded
  await page.getByTestId('learning-reading-log').getByRole('cell', { name: '1–150' }).waitFor()

  // A Blocks note from this source: heading, text with a highlight, a definition.
  await src.getByRole('button', { name: '＋ Note' }).first().click()
  const nf = page.getByTestId('learning-note-form')
  await nf.getByLabel('Title').fill('Test skull note')
  await nf.getByRole('button', { name: 'Create note' }).click()
  const note = page.getByTestId('learning-note')
  await note.getByLabel('Note title').waitFor()
  assert.match(await note.textContent(), /N-ANAT-01/)
  await note.getByLabel('Text', { exact: true }).fill('The skull has ==22 bones==.')
  await note.getByRole('group', { name: 'Add a block' }).getByRole('button', { name: 'Definition' }).click()
  await note.getByLabel('Term').fill('Test suture')
  await note.getByLabel('Definition', { exact: true }).fill('A fibrous joint')
  await note.getByLabel('Definition page').fill('192')
  await note.getByText('Saved').waitFor()
  await note.getByRole('button', { name: 'Done' }).click()
  await note.locator('mark', { hasText: '22 bones' }).waitFor()
  assert.match(await page.getByTestId('learning-note-defs').textContent(), /Definitions · 1Test suturep\. 192A fibrous joint/)

  // The Cornell switch adds cues and a summary.
  await note.getByRole('radio', { name: 'Cornell' }).click()
  await note.getByRole('button', { name: 'Edit' }).click()
  const corn = page.getByTestId('learning-cornell')
  await corn.getByRole('button', { name: '＋ Cue' }).click()
  await corn.getByLabel('Cue', { exact: true }).fill('How many bones in the skull?')
  await corn.getByLabel('Summary').fill('Test summary line')
  await note.getByText('Saved').waitFor()
  await note.getByRole('button', { name: 'Done' }).click()
  await corn.getByText('How many bones in the skull?').waitFor()
  await page.screenshot({ path: `${OUT}/111-learning-note.png` })

  // Export: a printable page of the subject's notes.
  await note.getByRole('button', { name: 'Export' }).click()
  const ex = page.getByTestId('learning-export')
  await ex.getByRole('radio', { name: /All Anatomy notes/ }).click()
  assert.match(await ex.textContent(), /Study notes.*For study only — not medical advice.*Test skull note.*Test summary line/)
  assert.equal(await page.locator('#lc-print .lc-pr-note').count(), 1, 'the print copy is ready')
  await ex.getByRole('button', { name: 'Print / Save as PDF' }).waitFor()
  await page.keyboard.press('Escape')
  await ex.waitFor({ state: 'detached' })
  assert.equal(await page.locator('#lc-print').count(), 0, 'print copy removed when closed')

  // Saved as version 29 with the source, reading and note.
  const saved = await stored()
  assert.equal(saved.version, 36)
  assert.equal(saved.learning.sources.length, 1)
  assert.equal(saved.learning.sources[0].currentPage, 150)
  assert.equal(saved.learning.readingLog.length, 1)
  assert.equal(saved.learning.notes[0].layout, 'cornell')
  assert.equal(saved.learning.notes[0].cues.length, 1)
  assert.equal(saved.learning.sessions.at(-1).minutes, 25)

  // The subject's Notes tab lists it; the topic page and search find it.
  await page.getByTestId('learning-index-subjects').click()
  await page.getByTestId('learning-subjects').locator('.lc-subj-card', { hasText: 'Anatomy' }).click()
  await page.getByTestId('learning-subject').getByRole('tab', { name: /^Notes & books/ }).click()
  await page.getByTestId('learning-subject-notes').getByRole('button', { name: 'Test skull note' }).waitFor()
  await page.getByTestId('learning-subject-readings').getByText('Test anatomy textbook').waitFor()
  await searchBox().fill('test suture')
  await searchBox().press('Enter')
  await page.getByTestId('search-learning').getByTestId('search-hit').first().click()
  await page.getByTestId('learning-note').waitFor()
  await page.screenshot({ path: `${OUT}/111-learning-library.png` })

  // Step 195: leaving a note straight after typing keeps the last words.
  await page.getByTestId('learning-note').getByRole('button', { name: 'Edit' }).click()
  await page.getByTestId('learning-cornell').getByLabel('Summary').fill('Test last words')
  await page.getByTestId('learning-index-library').click()
  await page.getByTestId('learning-library').waitFor()
  assert.equal((await stored()).learning.notes[0].summary, 'Test last words')

  // Step 151: Library's Notes view lists every study note.
  await page.getByTestId('learning-index-library').click()
  await page.getByTestId('learning-library').getByRole('tab', { name: /^Notes/ }).click()
  await page.getByTestId('learning-all-notes').getByRole('button', { name: 'Test skull note' }).waitFor()

  // Phone: the Library tab, a row per book, no sideways scrolling.
  await nav('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.locator('.tab-bar .tab', { hasText: 'Life' }).click()
    await phoneGo(page, 'Learning')
    await page.getByRole('tab', { name: 'Library', exact: true }).click()
    await page.getByTestId('learning-reading').getByRole('button', { name: /Test anatomy textbook/ }).first().click()
    await page.getByTestId('learning-source').waitFor()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 1, `no sideways scrolling (${overflow}px)`)
    await page.screenshot({ path: `${OUT}/111-learning-phone.png` })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Flashcards (Step 112): basic and cloze cards, cards from notes, Anki/Quizlet import, a review with keys and grades, search, phone', async () => {
  await goTo('Learning')
  await openFlashcards()
  const fc = page.getByTestId('learning-cards')
  await fc.getByRole('heading', { name: 'Flashcards', level: 1 }).waitFor()

  // A basic card, then a cloze card with two blanks (two cards).
  await fc.getByRole('button', { name: '＋ Card' }).click()
  let cf = page.getByTestId('learning-card-form')
  await cf.getByLabel('Front').fill('Test flash front')
  await cf.getByLabel('Back').fill('Test flash back')
  await cf.getByLabel('Subject', { exact: true }).selectOption({ label: 'Anatomy' })
  await cf.getByRole('button', { name: 'Add card' }).click()
  await cf.waitFor({ state: 'detached' })
  await fc.getByRole('button', { name: '＋ Card' }).click()
  cf = page.getByTestId('learning-card-form')
  await cf.getByRole('radio', { name: 'Cloze' }).click()
  await cf.getByLabel('Text with blanks').fill('Test {{alpha}} joins test {{beta}}.')
  assert.match(await cf.textContent(), /2 blanks → 2 cards/)
  await cf.getByLabel('Subject', { exact: true }).selectOption({ label: 'Anatomy' })
  await cf.getByRole('button', { name: 'Add card' }).click()
  await cf.waitFor({ state: 'detached' })
  assert.equal((await stored()).learning.cards.length, 3)

  // From notes: the Step 111 note's definition, highlight and Cornell cue (which needs an answer).
  await fc.getByRole('button', { name: 'From notes' }).click()
  const fn = page.getByTestId('learning-from-notes')
  await fn.getByLabel('Subject').selectOption({ label: 'Anatomy' })
  assert.match(await fn.textContent(), /DefinitionN-ANAT-01Test suture/)
  assert.match(await fn.textContent(), /Highlight/)
  await fn.getByLabel('Answer for How many bones in the skull?').fill('22')
  const before = (await stored()).learning.cards.length
  await fn.getByRole('button', { name: /^Add \d+ cards?$/ }).click()
  await fn.getByText(/added to your decks/).waitFor()
  const fromNotes = (await stored()).learning.cards.filter((c) => c.origin)
  assert.ok(fromNotes.length >= 3, `cards made from notes (${fromNotes.length})`)
  assert.ok(fromNotes.some((c) => c.front === 'How many bones in the skull?' && c.back === '22'))
  assert.ok(fromNotes.some((c) => c.type === 'cloze' && c.front.includes('{{22 bones}}')))
  assert.equal(await fn.getByLabel('Answer for How many bones in the skull?').count(), 0, 'made cards leave the list')
  const afterNotes = before + fromNotes.length

  // Import a Quizlet-style export (tab between term and definition).
  await openFlashcards()
  await fc.getByRole('button', { name: 'Import' }).click()
  const im = page.getByTestId('learning-import-form')
  await im.getByLabel('Cards to import').fill('Test imp one\tuno\nTest imp two\tdos')
  await im.getByLabel('Subject', { exact: true }).selectOption({ label: 'Anatomy' })
  assert.match(await page.getByTestId('learning-import-preview').textContent(), /2 cards found/)
  await im.getByRole('button', { name: 'Import 2 cards' }).click()
  await im.waitFor({ state: 'detached' })
  const total = afterNotes + 2
  assert.equal((await stored()).learning.cards.length, total)
  await page.screenshot({ path: `${OUT}/112-cards.png` })

  // Review everything: Space shows the answer, 1 = Again (comes back this session), then Good.
  await page.getByTestId('learning-queue').getByRole('button', { name: 'Start review' }).click()
  const rv = page.getByTestId('learning-review')
  await rv.waitFor()
  assert.match(await rv.textContent(), new RegExp(`card 1 of ${total}`))
  await page.keyboard.press('Space')
  await rv.getByRole('group', { name: 'How well did you remember?' }).waitFor()
  await page.screenshot({ path: `${OUT}/112-review.png` })
  await page.keyboard.press('1')
  await rv.getByText(new RegExp(`card 2 of ${total + 1}`)).waitFor()
  for (let i = 0; i < total + 5 && (await rv.count()); i++) {
    await rv.getByRole('button', { name: /^Show answer/ }).click()
    await rv.getByRole('button', { name: /^Good/ }).click()
  }
  const done = page.getByTestId('learning-review-done')
  await done.getByRole('heading', { name: 'Session complete' }).waitFor()
  assert.match(await done.textContent(), new RegExp(`${total + 1}answers`))
  let saved = await stored()
  assert.ok(saved.learning.cards.every((c) => c.state === 'review' && c.due && c.reps >= 1), 'every card graded and scheduled')
  assert.ok(saved.learning.cards.some((c) => c.history.map((h) => h.grade).join() === 'again,good'))
  await done.getByRole('button', { name: 'Back to flashcards' }).click()
  assert.match(await fc.locator('.lc-strip').textContent(), new RegExp(`0in today's queue.*${total + 1}reviewed today`))

  // Search finds a card and opens it to edit.
  await searchBox().fill('test imp one')
  await searchBox().press('Enter')
  await page.getByTestId('search-learning').getByTestId('search-hit').first().click()
  cf = page.getByTestId('learning-card-form')
  assert.equal(await cf.getByLabel('Back').inputValue(), 'uno')
  await cf.getByLabel('Back').fill('uno!')
  await cf.getByRole('button', { name: 'Save' }).click()
  await cf.waitFor({ state: 'detached' })
  saved = await stored()
  assert.equal(saved.version, 36)
  assert.equal(saved.learning.cards.find((c) => c.front === 'Test imp one').back, 'uno!')

  // Phone: the Cards tab, decks as rows, no sideways scrolling.
  await nav('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.locator('.tab-bar .tab', { hasText: 'Life' }).click()
    await phoneGo(page, 'Learning')
    await page.getByRole('tab', { name: 'Practice', exact: true }).click()
    await page.getByTestId('learning-pr-decks').getByText('Anatomy').first().waitFor()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 1, `no sideways scrolling (${overflow}px)`)
    await page.screenshot({ path: `${OUT}/112-cards-phone.png` })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Exams (Step 113): four question types, build and save an exam, take it with a flag, mark a short answer, results, cards from misses, practice mode, search, phone', async () => {
  await goTo('Learning')
  await openExamsPage()
  const ex = page.getByTestId('learning-exams')
  await ex.getByRole('heading', { name: 'Exams', level: 1 }).waitFor()

  // Four questions, one of each type, all in Anatomy.
  const addQ = async (type, fill) => {
    await ex.getByRole('button', { name: '＋ Question' }).click()
    const qf = page.getByTestId('learning-question-form')
    await qf.getByRole('radio', { name: type }).click()
    await fill(qf)
    await qf.getByLabel('Subject', { exact: true }).selectOption({ label: 'Anatomy' })
    await qf.getByRole('button', { name: 'Add question' }).click()
    await qf.waitFor({ state: 'detached' })
  }
  await addQ('Multiple choice', async (qf) => {
    await qf.getByLabel('Question', { exact: true }).fill('Test exam bones in the adult skeleton?')
    await qf.getByLabel('Choice A', { exact: true }).fill('206')
    await qf.getByLabel('Choice B', { exact: true }).fill('208')
    await qf.getByLabel('Choice C', { exact: true }).fill('210')
    await qf.getByLabel('Choice A is right').check()
    await qf.getByLabel('Explanation').fill('Test exam: many bones fuse.')
  })
  await addQ('True / false', async (qf) => {
    await qf.getByLabel('Question', { exact: true }).fill('Test exam the patella is a sesamoid bone.')
    await qf.getByRole('radiogroup', { name: 'The statement is' }).getByRole('radio', { name: 'True' }).click()
  })
  await addQ('Short answer', async (qf) => {
    await qf.getByLabel('Question', { exact: true }).fill('Test exam name a heart chamber.')
    await qf.getByLabel('Model answer').fill('Left atrium')
  })
  await addQ('Calculation', async (qf) => {
    await qf.getByLabel('Question', { exact: true }).fill('Test exam what is 2 × 2.5?')
    await qf.getByLabel('Answer', { exact: true }).fill('5')
    await qf.getByLabel('Unit').fill('units')
  })
  let saved = await stored()
  assert.deepEqual(saved.learning.questions.map((q) => q.code), ['Q-ANAT-001', 'Q-ANAT-002', 'Q-ANAT-003', 'Q-ANAT-004'])
  assert.equal(saved.learning.questions[0].answer, 0)
  assert.match(await page.getByTestId('learning-bank').textContent(), /4 of 4/)

  // Build an exam (in order, no time limit) and save it.
  const bd = page.getByTestId('learning-builder')
  await bd.getByLabel('Anatomy', { exact: true }).check()
  await bd.getByLabel('Number of questions').fill('4')
  await bd.getByLabel('Shuffle questions and choices').uncheck()
  await bd.getByLabel('Exam name').fill('Test exam one')
  await bd.getByRole('button', { name: 'Save exam' }).click()
  saved = await stored()
  assert.equal(saved.learning.exams.length, 1)
  assert.equal(saved.learning.exams[0].name, 'Test exam one')
  await ex.getByRole('tab', { name: /Saved exams/ }).click()
  await page.getByTestId('learning-saved-exams').getByRole('button', { name: 'Start Test exam one' }).click()

  // Take it: MCQ right, T/F wrong, short typed (marked right later), calculation right; flag one.
  const at = page.getByTestId('learning-attempt')
  await at.waitFor()
  const answers = []
  for (let i = 0; i < 4; i++) {
    const text = await at.locator('.lc-ex-prompt').textContent()
    if (/bones/.test(text)) await at.getByRole('radio', { name: /206$/ }).click()
    else if (/patella/.test(text)) {
      await at.getByRole('radio', { name: /False$/ }).click()
      await at.getByRole('button', { name: /Flag for review/ }).click()
    } else if (/heart/.test(text)) await at.getByLabel('Your answer').fill('left atrium')
    else await at.getByLabel('Your answer').fill('5')
    answers.push(text)
    if (i < 3) await at.getByRole('button', { name: 'Next ›' }).click()
  }
  assert.match(await page.getByTestId('learning-navigator').textContent(), /4 answered · 1 flagged/)
  await page.screenshot({ path: `${OUT}/113-attempt.png` })
  assert.ok((await stored()).learning.attempt, 'the attempt is saved while you take it')
  await page.getByTestId('learning-navigator').getByRole('button', { name: 'Finish exam' }).click()

  // The short answer needs marking.
  const mk = page.getByTestId('learning-marking')
  await mk.getByRole('radiogroup', { name: /Mark question/ }).getByRole('radio', { name: /Right/ }).click()
  await mk.getByRole('button', { name: 'See results' }).click()
  const rs = page.getByTestId('learning-result')
  await rs.getByRole('heading', { name: 'Test exam one — 75%' }).waitFor()
  assert.match(await rs.textContent(), /3 of 4 correct/)
  assert.match(await page.getByTestId('learning-missed').textContent(), /patella.*Your answer: False.*Answer: True/)
  assert.match(await page.getByTestId('learning-by-topic').textContent(), /3\/4/)
  await page.screenshot({ path: `${OUT}/113-result.png` })
  saved = await stored()
  assert.equal(saved.learning.attempt, null)
  assert.equal(saved.learning.results.length, 1)
  assert.equal(saved.learning.results[0].items.length, 4)

  // One flashcard from the miss; then practise the missed question with instant feedback.
  const cardsBefore = saved.learning.cards.length
  await rs.getByRole('button', { name: 'Make 1 flashcard from misses' }).click()
  saved = await stored()
  assert.equal(saved.learning.cards.length, cardsBefore + 1)
  assert.equal(saved.learning.cards.at(-1).front, 'Test exam the patella is a sesamoid bone.')
  await rs.getByRole('button', { name: 'Practise the 1 missed' }).click()
  await at.getByRole('radio', { name: /True$/ }).click()
  await at.getByRole('button', { name: 'Check', exact: true }).click()
  assert.match(await page.getByTestId('learning-feedback').textContent(), /Right/)
  await page.getByTestId('learning-navigator').getByRole('button', { name: 'Finish practice' }).click()
  await rs.getByRole('heading', { name: 'Test exam one — missed — 100%' }).waitFor()

  // Search opens a question to edit.
  await searchBox().fill('test exam heart chamber')
  await searchBox().press('Enter')
  await page.getByTestId('search-learning').getByTestId('search-hit').first().click()
  const qf = page.getByTestId('learning-question-form')
  assert.equal(await qf.getByLabel('Model answer').inputValue(), 'Left atrium')
  await qf.getByRole('button', { name: 'Save', exact: true }).click()
  await qf.waitFor({ state: 'detached' })
  saved = await stored()
  assert.equal(saved.version, 36)
  assert.equal(saved.learning.results.length, 2)

  // Phone: the Exams tab, rows not tables, no sideways scrolling.
  await nav('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.locator('.tab-bar .tab', { hasText: 'Life' }).click()
    await phoneGo(page, 'Learning')
    await page.getByRole('tab', { name: 'Practice' }).click()
    await page.getByTestId('learning-pr-saved').getByRole('button', { name: /^Question bank/ }).click()
    await page.getByTestId('learning-exams').getByText('Test exam bones in the adult skeleton?').waitFor()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 1, `no sideways scrolling (${overflow}px)`)
    await page.screenshot({ path: `${OUT}/113-exams-phone.png` })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }
})

await step('Courses (Step 117): build a course, items tick from the library (exam at 70%), tick by hand, schedule, Home line, search, phone, delete', async () => {
  await goTo('Learning')
  // Step 151: a study plan (course) starts from Today's "＋ Study plan" card.
  await page.getByTestId('learning-index-today').click()
  await page.getByTestId('learning-ov-course').getByTestId('learning-new-plan').click()
  const cf = page.getByTestId('learning-course-form')
  await cf.getByLabel('Course name').fill('Test course')
  await cf.getByLabel('Subject', { exact: true }).selectOption({ label: 'Anatomy' })
  await cf.getByLabel('Module 1 title').fill('Test module one')
  await cf.getByLabel('Module 1 target date').fill('2099-01-20')
  const m1 = cf.getByTestId('learning-course-form-module').nth(0)
  await m1.getByRole('button', { name: '＋ Other' }).click()
  await m1.getByLabel('Item', { exact: true }).fill('Test watch the lecture')
  await m1.getByRole('button', { name: '＋ Exam' }).click()
  await m1.getByLabel('Saved exam').selectOption({ label: 'Test exam one' })
  await cf.getByRole('button', { name: '＋ Module' }).click()
  await cf.getByLabel('Module 2 title').fill('Test module two')
  await cf.getByRole('button', { name: 'Add course' }).click()
  await cf.waitFor({ state: 'detached' })

  // The new course opens as a syllabus; the exam ticked itself (best 75% ≥ 70%), the other item didn't.
  const cv = page.getByTestId('learning-course')
  await cv.getByRole('heading', { name: 'Test course', level: 1 }).waitFor()
  assert.equal(await page.getByTestId('learning-module').count(), 2)
  assert.match(await page.getByTestId('learning-course-strip').innerText(), /1 of 2[\s\S]*50%[\s\S]*On schedule/)
  assert.match(await cv.innerText(), /best 75% · ticks at 70%/)
  assert.equal(await cv.getByRole('button', { name: 'Done: Test exam one' }).isDisabled(), true)
  let saved = await stored()
  assert.equal(saved.learning.courses.length, 1)
  assert.equal(saved.learning.courses[0].modules[0].items[1].kind, 'exam')
  assert.equal(saved.learning.courses[0].modules[0].items[1].done, false, 'the exam tick is worked out, not stored')

  // Tick the other item by hand: module one is done and module two becomes current.
  await cv.getByRole('button', { name: 'Not done: Test watch the lecture' }).click()
  assert.match(await page.getByTestId('learning-course-strip').innerText(), /2 of 2/)
  assert.match(await page.getByTestId('learning-module').nth(0).innerText(), /Done/)
  assert.match(await page.getByTestId('learning-course-schedule').innerText(), /Give modules target dates|At your pace/)
  await page.screenshot({ path: `${OUT}/117-course.png` })

  // Edit: rename module two; the tick by hand stays.
  await cv.getByRole('button', { name: 'Edit course' }).click()
  await cf.getByLabel('Module 2 title').fill('Test module two renamed')
  await cf.getByRole('button', { name: 'Save course' }).click()
  await cf.waitFor({ state: 'detached' })
  saved = await stored()
  assert.equal(saved.learning.courses[0].modules[1].title, 'Test module two renamed')
  assert.equal(saved.learning.courses[0].modules[0].items[0].done, true)

  // Step 151: the subject's Study plan tab shows it, and Today shows this week's checklist.
  await page.getByTestId('learning-index-subjects').click()
  await page.getByTestId('learning-studying').locator('.lc-studying', { hasText: 'Anatomy' }).click()
  await page.getByTestId('learning-subject').getByRole('tab', { name: /^Study plan/ }).click()
  assert.match(await page.getByTestId('learning-subject-plan').innerText(), /Test course[\s\S]*Test module two renamed/)
  await page.getByTestId('learning-index-today').click()
  assert.match(await page.getByTestId('learning-ov-course').innerText(), /Test module two renamed/)

  // Home shows the course line and opens it.
  await goDashboard()
  assert.match(await page.getByTestId('life-course').innerText(), /Test course · Module 2 of 2/)
  await page.getByTestId('life-course').click()
  await cv.getByRole('heading', { name: 'Test course', level: 1 }).waitFor()

  // Search finds a module and opens the course.
  await searchBox().fill('test module two renamed')
  await searchBox().press('Enter')
  await page.getByTestId('search-learning').getByTestId('search-hit').first().click()
  await cv.getByRole('heading', { name: 'Test course', level: 1 }).waitFor()

  // Phone: the Courses tab, the course page, no sideways scrolling.
  await nav('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.locator('.tab-bar .tab', { hasText: 'Life' }).click()
    await phoneGo(page, 'Learning')
    await page.getByRole('tab', { name: 'Subjects' }).click()
    await page.getByTestId('learning-studying').locator('.lc-studying', { hasText: 'Anatomy' }).click()
    await page.getByTestId('learning-subject').getByRole('tab', { name: /^Study plan/ }).click()
    await page.getByTestId('learning-subject-plan').getByRole('button', { name: 'Whole plan ›' }).click()
    await cv.getByRole('heading', { name: 'Test course', level: 1 }).waitFor()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 1, `no sideways scrolling (${overflow}px)`)
    await page.screenshot({ path: `${OUT}/117-course-phone.png` })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }

  // Delete the course; the exam stays in the library.
  await goTo('Learning')
  await openPlan('Anatomy', 'Test course')
  await cv.getByRole('button', { name: 'Delete course' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByTestId('learning-subject').waitFor()
  saved = await stored()
  assert.equal(saved.learning.courses.length, 0)
  assert.equal(saved.learning.exams.length, 1)
})

await step('Learning plan import: one file adds a subject, topics, a textbook with chapters and a course; importing again changes nothing', async () => {
  const plan = {
    kind: 'premium-planner-learning-plan',
    version: 1,
    category: { name: 'Test Prep' },
    subject: { name: 'Test Exam', scope: 'A made-up exam.' },
    topics: [
      { key: 'w', name: 'Test Words' },
      { key: 'n', name: 'Test Numbers' },
    ],
    source: { title: 'Test Exam Guide', totalPages: 120, chapters: [{ num: 1, title: 'Test words chapter', startPage: 1, endPage: 50, topic: 'w' }, { num: 2, title: 'Test numbers chapter', startPage: 51, endPage: 110, topic: 'n' }] },
    course: {
      name: 'Test Exam Plan',
      goal: 'A made-up goal.',
      modules: [
        { title: 'Week 1 · Test words', items: [{ kind: 'reading', fromPage: 1, toPage: 50, label: 'Ch 1 (pp. 1–50)' }, { kind: 'deck', topic: 'w' }, { kind: 'other', label: 'Test practice set' }] },
        { title: 'Week 2 · Test numbers', items: [{ kind: 'reading', fromPage: 51, toPage: 110 }, { kind: 'notes', label: 'Test notes' }, { kind: 'notes', note: 'tn' }] },
      ],
    },
    notes: [{ key: 'tn', title: 'Test chapter summary', topic: 'w', pages: '1–50', blocks: [{ type: 'h2', text: 'Test big idea' }, { type: 'key', text: 'A made-up key point.' }] }],
  }
  const load = async (body) => {
    await openSettings('Import')
    await page.getByLabel('Kind of file').selectOption('learning')
    assert.match(await page.getByTestId('import-picker').textContent(), /a textbook with its chapters/)
    await page.getByTestId('plan-import-input').setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(body) })
  }
  await load('{"kind":"books"}')
  await page.getByText('That file isn’t a learning plan. Pick a file made for Learning plan import.').waitFor()
  await load(JSON.stringify(plan))
  let dialog = page.getByRole('dialog')
  assert.match(await dialog.textContent(), /New subject “Test Exam” in a new category “Test Prep”; 2 new topics; the textbook “Test Exam Guide” with 2 chapters; 1 study note; the course “Test Exam Plan” with 2 modules/)
  await dialog.getByRole('button', { name: 'Import plan' }).click()
  await page.getByText(/Learning plan imported: Test Exam with the course “Test Exam Plan”/).waitFor()
  let saved = await stored()
  const sub = saved.learning.subjects.find((x) => x.name === 'Test Exam')
  assert.deepEqual(saved.learning.topics.filter((t) => t.subjectId === sub.id).map((t) => t.name), ['Test Words', 'Test Numbers'])
  const src = saved.learning.sources.find((x) => x.title === 'Test Exam Guide')
  assert.deepEqual(src.chapters.map((c) => [c.startPage, c.endPage]), [[1, 50], [51, 110]])
  const course = saved.learning.courses.find((c) => c.name === 'Test Exam Plan')
  assert.equal(course.modules[0].items[0].sourceId, src.id)
  const tn = saved.learning.notes.find((n) => n.title === 'Test chapter summary')
  assert.deepEqual([tn.sourceId, tn.pages, tn.blocks.map((b) => b.type)], [src.id, '1–50', ['h2', 'key']])
  assert.equal(course.modules[1].items[2].noteId, tn.id)

  // The course shows in Learning, with the textbook pages as its first item.
  await goTo('Learning')
  await openPlan('Test Exam', 'Test Exam Plan')
  const cv = page.getByTestId('learning-course')
  await cv.getByText('Ch 1 (pp. 1–50)').first().waitFor()
  await page.screenshot({ path: `${OUT}/141-learning-plan.png`, fullPage: true })

  // Importing the same file again only reports what's already there.
  await load(JSON.stringify(plan))
  dialog = page.getByRole('dialog')
  assert.match(await dialog.textContent(), /Your subject “Test Exam” is kept; 0 new topics \(2 already there\); the textbook “Test Exam Guide” is already in your library.*0 study notes \(1 already there, kept as they are\).*a course called “Test Exam Plan” already exists, so it is skipped/)
  await dialog.getByRole('button', { name: 'Import plan' }).click()
  saved = await stored()
  assert.equal(saved.learning.courses.filter((c) => c.name === 'Test Exam Plan').length, 1)
  assert.equal(saved.learning.sources.filter((x) => x.title === 'Test Exam Guide').length, 1)

  // Tidy up: delete the course (the subject and textbook stay, as with any course).
  await goTo('Learning')
  await openPlan('Test Exam', 'Test Exam Plan')
  await cv.getByRole('button', { name: 'Delete course' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByTestId('learning-subject').waitFor()
})

await step('Picture flashcards (Step 133): a diagram with labelled boxes (full page, undo), a pasted picture card, review with hidden boxes and zoom, a note picture, Settings, phone', async () => {
  // A made-up test picture, drawn in the browser.
  const pngOf = async (fill) =>
    Buffer.from(
      (
        await page.evaluate((c) => {
          const cv = document.createElement('canvas')
          cv.width = 900
          cv.height = 600
          const x = cv.getContext('2d')
          x.fillStyle = c
          x.fillRect(0, 0, 900, 600)
          x.fillStyle = '#fff'
          x.fillRect(100, 100, 200, 150)
          x.fillRect(500, 300, 250, 200)
          return cv.toDataURL('image/png')
        }, fill)
      ).split(',')[1],
      'base64',
    )
  await goTo('Learning')
  await openFlashcards()
  const fc = page.getByTestId('learning-cards')
  const before = (await stored()).learning.cards.length

  // Diagram: choose the picture, drag a box, add another, name both.
  await fc.getByRole('button', { name: '＋ Card' }).click()
  let cf = page.getByTestId('learning-card-form')
  await cf.getByRole('radio', { name: 'Diagram' }).click()
  await cf.getByLabel('Picture file').setInputFiles({ name: 'test-diagram.png', mimeType: 'image/png', buffer: await pngOf('#3a6ea5') })
  const ed = cf.getByTestId('diagram-editor')
  await ed.waitFor()
  const r = await ed.boundingBox()
  assert.ok(r.width > 300 && Math.abs(r.width / r.height - 1.5) < 0.05, `the picture shows at its own shape (${Math.round(r.width)}×${Math.round(r.height)})`)
  await page.mouse.move(r.x + r.width * 0.12, r.y + r.height * 0.18)
  await page.mouse.down()
  await page.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.4, { steps: 5 })
  await page.mouse.up()
  await cf.getByLabel('Box 1 name').fill('Test part one')
  await cf.getByRole('button', { name: '＋ Add box' }).click()
  await cf.getByLabel('Box 2 name').fill('Test part two')
  // A third box, then Undo takes it away again.
  await cf.getByRole('button', { name: '＋ Add box' }).click()
  assert.equal(await cf.getByLabel('Box 3 name').count(), 1)
  await cf.getByRole('button', { name: 'Undo' }).click()
  assert.equal(await cf.getByLabel('Box 3 name').count(), 0)
  await cf.getByLabel('Subject', { exact: true }).selectOption({ label: 'Anatomy' })
  // The big page: picture in the middle, names on the right.
  await cf.getByRole('button', { name: '⤢ Open full page' }).click()
  await page.getByRole('heading', { name: 'Label the diagram' }).waitFor()
  assert.equal(await cf.getByRole('radio', { name: 'Hide all, ask one' }).getAttribute('aria-checked'), 'true')
  await page.screenshot({ path: `${OUT}/133-diagram-full.png` })
  await cf.getByRole('button', { name: 'Add 2 cards' }).click()
  await cf.waitFor({ state: 'detached' })
  let saved = await stored()
  assert.equal(saved.version, 36)
  const dg = saved.learning.cards.filter((c) => c.type === 'diagram')
  assert.equal(dg.length, 2)
  assert.equal(new Set(dg.map((c) => c.group)).size, 1)
  assert.deepEqual(dg.map((c) => c.back), ['Test part one', 'Test part two'])
  assert.ok(dg.every((c) => c.hideAll === true && c.boxes.length === 2))
  assert.equal(saved.learning.images.length, 1)
  assert.ok(saved.learning.images[0].data.startsWith('data:image/jpeg;base64,'), 'shrunk to a JPEG')
  assert.ok(saved.learning.images[0].w <= 1200)

  // Picture card from a pasted picture.
  await fc.getByRole('button', { name: '＋ Card' }).click()
  cf = page.getByTestId('learning-card-form')
  await cf.getByRole('radio', { name: 'Picture' }).click()
  const b64 = (await pngOf('#a8222d')).toString('base64')
  await page.evaluate((data) => {
    const bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([bytes], 'pasted.png', { type: 'image/png' }))
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }))
  }, b64)
  await cf.locator('.lc-pic-prev').waitFor()
  await cf.getByLabel('Question').fill('Test which shape?')
  await cf.getByLabel('Answer').fill('Test red shape')
  await cf.getByLabel('Subject', { exact: true }).selectOption({ label: 'Anatomy' })
  await cf.getByRole('button', { name: 'Add card' }).click()
  await cf.waitFor({ state: 'detached' })
  saved = await stored()
  assert.equal(saved.learning.cards.length, before + 3)
  assert.equal(saved.learning.images.length, 2)

  // Review: the asked box is gold and the other covered; the answer names it; zoom opens and closes.
  await page.getByTestId('learning-queue').getByRole('button', { name: 'Start review' }).click()
  const rv = page.getByTestId('learning-review')
  await rv.waitFor()
  let sawDiagram = false
  let sawPicture = false
  for (let i = 0; i < 40 && (await rv.count()); i++) {
    if (!sawDiagram && (await rv.locator('.lc-dg-mark.is-asked').count())) {
      sawDiagram = true
      assert.equal(await rv.locator('.lc-dg-mark.is-covered').count(), 1, 'hide all: the other box is covered')
      const fr = await rv.locator('.lc-fc-frame').boundingBox()
      assert.ok(fr.width > 300, `the review picture shows (${Math.round(fr.width)}px wide)`)
      assert.match(await rv.innerText(), /Name the labelled part/)
      await page.screenshot({ path: `${OUT}/133-review-diagram.png` })
      await rv.getByRole('button', { name: '⤢ Zoom' }).click()
      await page.getByTestId('picture-zoom').waitFor()
      await page.keyboard.press('Escape')
      await page.getByTestId('picture-zoom').waitFor({ state: 'detached' })
      await rv.waitFor()
      await rv.getByRole('button', { name: /^Show answer/ }).click()
      assert.match(await rv.locator('.lc-dg-mark.is-answer').textContent(), /^Test part (one|two)$/)
    } else if (!sawPicture && (await rv.getByText('Test which shape?').count())) {
      sawPicture = true
      await rv.getByRole('button', { name: /^Show answer/ }).click()
      await rv.getByText('Test red shape').waitFor()
    } else await rv.getByRole('button', { name: /^Show answer/ }).click()
    await rv.getByRole('button', { name: /^Good/ }).click()
  }
  assert.ok(sawDiagram && sawPicture, 'both picture cards came up in the review')
  await page.getByTestId('learning-review-done').getByRole('button', { name: 'Back to flashcards' }).click()

  // A picture in a study note, with a caption, then "Make diagram card" from it.
  await searchBox().fill('test suture')
  await searchBox().press('Enter')
  await page.getByTestId('search-learning').getByTestId('search-hit').first().click()
  const note = page.getByTestId('learning-note')
  await note.getByRole('button', { name: 'Edit', exact: true }).click()
  await note.getByRole('group', { name: 'Add a block' }).getByLabel('Picture file').setInputFiles({ name: 'test-note.png', mimeType: 'image/png', buffer: await pngOf('#2f6b4f') })
  await note.getByLabel('Picture caption').fill('Test note caption')
  await note.getByRole('button', { name: 'Done', exact: true }).click()
  await note.locator('figure.lc-nb-fig').getByText('Test note caption').waitFor()
  await page.waitForTimeout(700)
  saved = await stored()
  const noteBlock = saved.learning.notes.flatMap((n) => n.blocks).find((b) => b.type === 'image')
  assert.ok(noteBlock && noteBlock.text === 'Test note caption')
  assert.ok(saved.learning.images.some((m) => m.id === noteBlock.imageId), 'the note picture is stored')
  await note.getByRole('button', { name: '▣ Make diagram card' }).click()
  cf = page.getByTestId('learning-card-form')
  await cf.getByTestId('diagram-editor').waitFor()
  assert.equal(await cf.getByRole('radio', { name: 'Diagram' }).getAttribute('aria-checked'), 'true')
  await cf.getByRole('button', { name: 'Cancel' }).click()
  await cf.waitFor({ state: 'detached' })

  // Settings › Backups lists the pictures.
  await openSettings('Backups')
  assert.match(await page.getByTestId('pictures-used').textContent(), /^Pictures3 pictures · \d+ KB/)

  // Phone: editing the diagram card fits the screen (picture above the names), with no sideways scrolling.
  await searchBox().fill('test part two')
  await searchBox().press('Enter')
  await page.getByTestId('search-learning').getByTestId('search-hit').first().click()
  cf = page.getByTestId('learning-card-form')
  await cf.getByTestId('diagram-editor').waitFor()
  assert.equal(await cf.getByLabel('Box 2 name').inputValue(), 'Test part two')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await cf.getByRole('button', { name: '⤢ Open full page' }).click()
    await page.getByRole('heading', { name: 'Label the diagram' }).waitFor()
    const ed2 = await cf.getByTestId('diagram-editor').boundingBox()
    assert.ok(ed2.width > 250, `the picture fills the phone width (${Math.round(ed2.width)}px)`)
    const names = await cf.getByLabel('Box 1 name').boundingBox()
    assert.ok(names.y > ed2.y + ed2.height - 1, 'names sit under the picture on a phone')
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(wide <= 1, `no sideways scroll on the phone (${wide}px)`)
    await page.screenshot({ path: `${OUT}/133-diagram-phone.png` })
  } finally {
    await deskAgain()
  }
  await cf.getByRole('button', { name: 'Cancel' }).click()
  await cf.waitFor({ state: 'detached' })
})

await step('Timelines & trees (Step 132): a timeline with eras and events (ruler and list), a family tree (whole and focus), make cards, search, phone, delete', async () => {
  await goTo('Learning')
  await page.getByTestId('learning-index-subjects').click()
  await page.getByTestId('learning-subjects').locator('.lc-rest-sub', { hasText: 'Greek Mythology' }).click()
  // Step 151: a subject without timelines offers one under its topics; the tab appears once there is one.
  assert.equal(await page.getByRole('tab', { name: /^Timelines & trees/ }).count(), 0)
  await page.getByTestId('learning-subject').getByRole('button', { name: 'timeline', exact: true }).click()
  const tf = page.getByTestId('learning-timeline-form')
  await tf.getByLabel('Name').fill('Test age of heroes')
  await tf.getByRole('button', { name: 'Create' }).click()
  const tv = page.getByTestId('learning-timeline')
  await tv.getByRole('heading', { name: 'Test age of heroes', level: 1 }).waitFor()

  // Two eras, then events: BCE years, an "about" date, a span; a bad end year is caught.
  const era = async (name, from, to) => {
    await tv.getByRole('button', { name: '＋ Era' }).click()
    const f = page.getByTestId('learning-era-form')
    await f.getByLabel('Era', { exact: true }).fill(name)
    await f.getByLabel('From', { exact: true }).fill(String(from))
    await f.getByLabel('To', { exact: true }).fill(String(to))
    await f.getByRole('button', { name: 'Add era' }).click()
    await f.waitFor({ state: 'detached' })
  }
  await era('Test early age', 1600, 1100)
  await era('Test late age', 800, 480)
  const ef = page.getByTestId('learning-event-form')
  const event = async (title, year, end, about) => {
    await tv.getByRole('button', { name: '＋ Event' }).click()
    await ef.getByLabel('Event', { exact: true }).fill(title)
    await ef.getByLabel('Year', { exact: true }).fill(String(year))
    if (end) await ef.getByLabel('End year', { exact: true }).fill(String(end))
    if (about) await ef.getByLabel(/About this year/).check()
    await ef.getByRole('button', { name: 'Add event' }).click()
  }
  await event('Test bad dates', 1200, 1300)
  assert.match(await ef.getByRole('alert').innerText(), /end year must be after/)
  await ef.getByLabel('Year', { exact: true }).fill('1250')
  await ef.getByLabel('End year', { exact: true }).fill('1180')
  await ef.getByLabel('Event', { exact: true }).fill('Test long war')
  await ef.getByRole('button', { name: 'Add event' }).click()
  await ef.waitFor({ state: 'detached' })
  await event('Test palace built', 1450, null, true)
  await ef.waitFor({ state: 'detached' })
  await event('Test battle', 490)
  await ef.waitFor({ state: 'detached' })
  assert.match(await tv.innerText(), /1600 BCE – 480 BCE · 1120 years|1600 BCE – 480 BCE · 1,120 years/)
  assert.equal(await page.getByTestId('timeline-ruler').locator('.tl-era').count(), 2)
  assert.equal(await page.getByTestId('timeline-ruler').locator('.tl-ev').count(), 3)

  // Clicking an event shows it in the rail; it falls in the late age by its year.
  await page.getByRole('button', { name: 'Test battle, 490 BCE' }).click()
  const rail = page.getByTestId('timeline-rail-event')
  assert.match(await rail.innerText(), /490 BCE[\s\S]*Test battle[\s\S]*Test late age/)
  await page.screenshot({ path: `${OUT}/132-timeline-ruler.png` })

  // The list groups by era, oldest first, with c. for an about date.
  await tv.getByRole('tab', { name: 'List' }).click()
  const list = page.getByTestId('timeline-list')
  assert.match(await list.innerText(), /Test early age[\s\S]*c\. 1450 BCE[\s\S]*Test palace built[\s\S]*1250–1180 BCE[\s\S]*Test long war[\s\S]*Test late age[\s\S]*490 BCE[\s\S]*Test battle/)
  let saved = await stored()
  assert.equal(saved.version, 36)
  const tl = saved.learning.timelines[0]
  assert.equal(tl.events.find((e) => e.title === 'Test battle').year, -490)
  assert.equal(tl.events.find((e) => e.title === 'Test palace built').approx, true)

  // Make cards: untick one, add the rest; they don't come back as drafts.
  await tv.getByRole('button', { name: 'Make cards' }).click()
  const mc = page.getByTestId('timeline-make-cards')
  const drafts = await mc.locator('tbody tr').count()
  assert.ok(drafts >= 6, `${drafts} drafts`)
  await mc.getByRole('checkbox', { name: 'Add card: When did Test battle happen?' }).uncheck()
  await mc.getByRole('button', { name: `Add ${drafts - 1} cards` }).click()
  await mc.getByRole('status').waitFor()
  assert.equal(await mc.locator('tbody tr').count(), 1)
  saved = await stored()
  const made = saved.learning.cards.filter((c) => String(c.origin ?? '').startsWith('tl:'))
  assert.equal(made.length, drafts - 1)
  assert.ok(made.some((c) => c.front === 'When was Test long war?' && c.back === '1250–1180 BCE'))
  await mc.getByRole('button', { name: 'Test age of heroes' }).click()

  // A family tree: two parents, partners, children; the whole tree and the focus view.
  await page.getByRole('button', { name: 'Greek Mythology' }).first().click()
  await page.getByRole('tab', { name: /^Timelines & trees/ }).click()
  await page.getByTestId('learning-subject-trees').getByRole('button', { name: '＋ New family tree' }).click()
  const trf = page.getByTestId('learning-tree-form')
  await trf.getByLabel('Name').fill('Test sky family')
  await trf.getByRole('button', { name: 'Create' }).click()
  const trv = page.getByTestId('learning-tree')
  await trv.getByRole('heading', { name: 'Test sky family', level: 1 }).waitFor()
  const pf = page.getByTestId('learning-person-form')
  const person = async (name, desc, parents = [], partners = []) => {
    await trv.getByRole('button', { name: '＋ Person' }).click()
    await pf.getByLabel('Name').fill(name)
    if (desc) await pf.getByLabel(/Short description/).fill(desc)
    for (const [i, p] of parents.entries()) await pf.getByLabel(`Parent ${i + 1}`).selectOption({ label: p })
    for (const p of partners) await pf.getByRole('checkbox', { name: p }).check()
    await pf.getByRole('button', { name: 'Add person' }).click()
    await pf.waitFor({ state: 'detached' })
  }
  await person('Test Sky', 'The first sky')
  await person('Test Earth', 'The first land', [], ['Test Sky'])
  await person('Test Titan', 'Eldest', ['Test Sky', 'Test Earth'])
  await person('Test Titaness', 'Mother of gods', ['Test Sky', 'Test Earth'], ['Test Titan'])
  await person('Test King', 'King of gods', ['Test Titan', 'Test Titaness'])
  const whole = page.getByTestId('tree-whole')
  assert.equal(await whole.locator('.tl-person').count(), 5)
  assert.equal(await whole.locator('.tl-couple').count(), 2)
  assert.match(await trv.innerText(), /5 people · 3 generations/)
  await whole.getByRole('button', { name: /Test Titan\b/ }).first().click()
  assert.match(await page.getByTestId('tree-rail-person').innerText(), /Parents\s*Test Sky, Test Earth[\s\S]*Partners\s*Test Titaness[\s\S]*Children\s*Test King/)
  await page.screenshot({ path: `${OUT}/132-tree-whole.png` })

  // ＋ Child from the rail prefills both parents.
  await page.getByTestId('tree-rail-person').getByRole('button', { name: '＋ Child' }).click()
  assert.equal(await pf.getByLabel('Parent 2').inputValue() !== '', true)
  await pf.getByLabel('Name').fill('Test Queen')
  await pf.getByRole('button', { name: 'Add person' }).click()
  await pf.waitFor({ state: 'detached' })

  await trv.getByRole('tab', { name: 'Focus' }).click()
  const fx = page.getByTestId('tree-focus')
  await fx.getByRole('button', { name: 'Sibling: Test King' }).click()
  assert.match(await page.getByTestId('tree-focus-person').innerText(), /Test King/)
  assert.match(await fx.innerText(), /Parents\s*2[\s\S]*Test Titan[\s\S]*Siblings\s*1[\s\S]*Test Queen/i)
  await page.screenshot({ path: `${OUT}/132-tree-focus.png` })
  saved = await stored()
  const tree = saved.learning.trees[0]
  const id = (n) => tree.people.find((p) => p.name === n).id
  assert.deepEqual(tree.people.find((p) => p.name === 'Test Titan').partners, [id('Test Titaness')])
  assert.deepEqual(tree.people.find((p) => p.name === 'Test Titaness').partners, [id('Test Titan')])

  // Tree cards.
  await trv.getByRole('button', { name: 'Make cards' }).click()
  assert.match(await mc.innerText(), /Who are Test King's parents\?\s*Test Titan and Test Titaness|Who are Test King's parents\?\s*Test Titaness and Test Titan/)

  // Library lists both; search finds an event and opens its timeline.
  await page.getByTestId('learning-index-library').click()
  await page.getByTestId('learning-library').getByRole('tab', { name: /^Timelines & trees/ }).click()
  assert.match(await page.getByTestId('learning-atlas').innerText(), /Test age of heroes[\s\S]*Greek Mythology · 3 events[\s\S]*Test sky family[\s\S]*6 people · 3 generations/)
  await searchBox().fill('age of heroes')
  await searchBox().press('Enter')
  await page.getByTestId('search-learning').getByTestId('search-hit').first().click()
  await tv.getByRole('heading', { name: 'Test age of heroes', level: 1 }).waitFor()

  // Phone: the Timelines tab, the list (never the ruler) and the focus view; no sideways scrolling.
  await nav('Wealth overview')
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.locator('.tab-bar .tab', { hasText: 'Life' }).click()
    await phoneGo(page, 'Learning')
    await page.getByRole('tab', { name: 'Library', exact: true }).click()
    await page.getByTestId('learning-library').getByRole('tab', { name: /^Timelines & trees/ }).click()
    await page.getByTestId('learning-atlas').getByRole('button', { name: /Test age of heroes/ }).click()
    await page.getByTestId('timeline-list').waitFor()
    assert.equal(await page.getByTestId('timeline-ruler').count(), 0)
    await page.getByTestId('timeline-list').getByRole('button', { name: /Test battle/ }).click()
    assert.match(await page.getByTestId('timeline-event').innerText(), /Test late age/)
    let overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 1, `no sideways scrolling (${overflow}px)`)
    await page.screenshot({ path: `${OUT}/132-timeline-phone.png`, fullPage: true })
    await tv.getByRole('button', { name: '‹ Greek Mythology' }).click()
    await page.getByRole('tab', { name: /^Timelines & trees/ }).click()
    await page.getByTestId('learning-subject-trees').getByRole('button', { name: /Test sky family/ }).click()
    await page.getByTestId('tree-focus').waitFor()
    assert.equal(await page.getByTestId('tree-whole').count(), 0)
    overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 1, `no sideways scrolling (${overflow}px)`)
    await page.screenshot({ path: `${OUT}/132-tree-phone.png`, fullPage: true })
  } finally {
    await page.setViewportSize({ width: 1280, height: 820 })
  }

  // Delete an event (from its form), then both; the cards made from them stay.
  await goTo('Learning')
  await page.getByTestId('learning-index-library').click()
  await page.getByTestId('learning-library').getByRole('tab', { name: /^Timelines & trees/ }).click()
  await page.getByTestId('learning-atlas').getByRole('button', { name: /Test age of heroes/ }).click()
  await page.getByRole('button', { name: 'Test palace built, c. 1450 BCE' }).click()
  await page.getByTestId('timeline-rail-event').getByRole('button', { name: 'Edit event' }).click()
  await ef.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog', { name: /Delete Test palace built/ }).getByRole('button', { name: 'Delete' }).click()
  await ef.waitFor({ state: 'detached' })
  assert.equal(await page.getByTestId('timeline-ruler').locator('.tl-ev').count(), 2)
  await tv.getByRole('button', { name: 'Delete timeline' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByTestId('learning-subject-timelines').waitFor()
  await page.getByRole('tab', { name: /^Timelines & trees/ }).click()
  await page.getByTestId('learning-subject-trees').getByRole('button', { name: /Test sky family/ }).click()
  await trv.getByRole('button', { name: 'Delete tree' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByTestId('learning-subject').waitFor()
  saved = await stored()
  assert.equal(saved.learning.timelines.length, 0)
  assert.equal(saved.learning.trees.length, 0)
  assert.equal(saved.learning.cards.filter((c) => String(c.origin ?? '').startsWith('tl:')).length, drafts - 1)
})

await step('Study analytics (Step 118): an idle subject needs attention, its button opens it; charts, figures, range switch, Home count, phone tabs', async () => {
  // Make a subject you're learning that hasn't been studied for 30 days.
  const before = await stored()
  const data = JSON.parse(JSON.stringify(before))
  const sub = data.learning.subjects.find((x) => x.name === 'Roman Mythology')
  sub.status = 'le'
  const d = new Date()
  d.setDate(d.getDate() - 30)
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  data.learning.sessions.push({ id: 'sess-test-idle', subjectId: sub.id, topicId: null, date: key, minutes: 45, note: '', createdAt: `${key}T10:00:00.000Z` })
  await page.evaluate((x) => localStorage.setItem('premium-planner:data', JSON.stringify(x)), data)
  await page.reload()
  try {
    await goTo('Learning')
    await page.getByTestId('learning-index-progress').click()
    const an = page.getByTestId('learning-analytics')
    await an.getByRole('heading', { name: 'Progress', level: 1 }).waitFor()
    await an.getByTestId('learning-weeks').waitFor()
    // Step 152: the detailed charts fold away at the bottom of Progress.
    await an.getByTestId('learning-more-charts').locator('summary').click()
    await an.getByTestId('learning-cat-status').waitFor()
    const idle = page.getByTestId('learning-attention-item').filter({ hasText: 'Roman Mythology · not studied for 30 days' })
    assert.match(await idle.innerText(), /Last studied/)
    await page.getByTestId('learning-time-chart').waitFor()
    await page.getByTestId('learning-memory-chart').waitFor()
    assert.match(await page.getByTestId('learning-month-figures').innerText(), /studied[\s\S]*memory[\s\S]*exam average/)
    assert.match(await page.getByTestId('learning-top-subjects').innerText(), /Roman Mythology/)
    // Range: 12 months reaches back into last year.
    await an.getByRole('button', { name: '12 mo' }).click()
    assert.match(await an.locator('.lc-prog-more-h .lc-fa').innerText(), new RegExp(`^${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][(new Date().getMonth() + 1) % 12]} `))
    await page.screenshot({ path: `${OUT}/118-analytics.png` })
    // The button opens the subject.
    await idle.getByRole('button', { name: /^Open: Roman Mythology/ }).click()
    await page.getByRole('heading', { name: 'Roman Mythology', level: 1 }).waitFor()

    // Home counts what needs attention and opens Analytics.
    await goDashboard()
    assert.match(await page.getByTestId('life-attention').innerText(), /Study · \d+ things? needs? attention/)
    await page.getByTestId('life-attention').click()
    await page.getByTestId('learning-analytics').waitFor()

    // Phone: the Analytics tab with Overview / Time / Memory / Attention, no sideways scrolling.
    await nav('Wealth overview')
    await page.setViewportSize({ width: 390, height: 844 })
    try {
      await page.locator('.tab-bar .tab', { hasText: 'Life' }).click()
      await phoneGo(page, 'Learning')
      await page.getByRole('tab', { name: 'Progress' }).click()
      await page.getByTestId('learning-attention-item').filter({ hasText: 'Roman Mythology' }).waitFor()
      await page.getByTestId('learning-more-charts').locator('summary').click()
      await page.getByTestId('learning-month-figures').waitFor()
      await page.getByTestId('learning-time-chart').waitFor()
      await page.getByTestId('learning-memory-chart').waitFor()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert.ok(overflow <= 1, `no sideways scrolling (${overflow}px)`)
      await page.screenshot({ path: `${OUT}/118-analytics-phone.png` })
    } finally {
      await page.setViewportSize({ width: 1280, height: 820 })
    }
  } finally {
    await page.evaluate((x) => localStorage.setItem('premium-planner:data', JSON.stringify(x)), before)
    await page.reload()
  }
})

await step('Ask Claude (Step 119): copy a request from a note, paste a reply, keep cards; questions from a topic; explain a missed exam question into a new note; phone panel', async () => {
  const before = await stored()
  await goTo('Learning')
  await page.getByTestId('learning-index-subjects').click()
  await page.getByTestId('learning-subjects').locator('.lc-subj-card', { hasText: 'Anatomy' }).click()
  await page.getByTestId('learning-subject').getByRole('tab', { name: /^Notes/ }).click()
  await page.getByTestId('learning-subject-notes').getByRole('button', { name: 'Test skull note' }).click()
  const note = page.getByTestId('learning-note')
  await note.getByTestId('learning-ask-claude').click()
  await page.getByRole('menuitem', { name: /Flashcards/ }).click()
  const ai = page.getByTestId('learning-ai')
  // Step 1: the request holds the note's own words and asks for JSON.
  const req = await page.getByTestId('learning-ai-request').inputValue()
  assert.match(req, /Make about 10 flashcards/)
  assert.match(req, /22 bones/)
  assert.match(req, /Do not give medical advice/)
  await ai.getByRole('button', { name: 'Copy request' }).click()
  await ai.getByRole('button', { name: /Next: paste answer/ }).click()
  // Step 2: a reply that can't be read says so.
  await ai.getByLabel('Claude’s answer').fill('Sorry, I can’t help with that.')
  await ai.getByRole('button', { name: /Read answer/ }).click()
  await ai.getByRole('alert').filter({ hasText: /Couldn’t find the list/ }).waitFor()
  const reply = 'Sure:\n```json\n' + JSON.stringify({ cards: [
    { type: 'basic', front: 'Test AI front one', back: 'Test AI back one' },
    { type: 'cloze', text: 'Test AI {{c1::cloze}} card' },
    { type: 'basic', front: 'Test AI front skipped', back: 'x' },
  ], warnings: ['Test AI warning'] }) + '\n```'
  await ai.getByLabel('Claude’s answer').fill(reply)
  await ai.getByRole('button', { name: /Read answer/ }).click()
  // Step 3: review, untick one, save.
  assert.match(await page.getByTestId('learning-ai-warnings').innerText(), /Test AI warning/)
  assert.equal(await page.getByTestId('learning-ai-item').count(), 3)
  await ai.getByLabel('Keep: Test AI front skipped').uncheck()
  await page.screenshot({ path: `${OUT}/119-ai-review.png` })
  await ai.getByRole('button', { name: 'Add 2 cards' }).click()
  await page.getByTestId('learning-ai-done').filter({ hasText: 'Added 2 cards' }).waitFor()
  await page.getByRole('button', { name: 'Close' }).last().click()
  const cards = (await stored()).learning.cards.filter((c) => String(c.origin).startsWith('ai:note:'))
  assert.deepEqual(cards.map((c) => c.front).sort(), ['Test AI front one', 'Test AI {{cloze}} card'])
  assert.equal(cards[0].subjectId, before.learning.subjects.find((x) => x.name === 'Anatomy').id)

  // Exam questions from a topic page.
  await page.getByTestId('learning-index-subjects').click()
  await page.getByTestId('learning-subjects').locator('.lc-subj-card', { hasText: 'Anatomy' }).click()
  await page.getByTestId('learning-subject').getByRole('tab', { name: /^Topics/ }).click()
  await page.getByTestId('learning-subject').getByRole('button', { name: 'Test bones' }).first().click()
  await page.getByTestId('learning-topic').getByTestId('learning-ask-claude').click()
  await page.getByRole('menuitem', { name: /Exam questions/ }).click()
  assert.match(await page.getByTestId('learning-ai-request').inputValue(), /exam questions/)
  await ai.getByRole('button', { name: /Next: paste answer/ }).click()
  await ai.getByLabel('Claude’s answer').fill(JSON.stringify({ questions: [
    { type: 'mcq', level: 'easy', prompt: 'Test AI MCQ?', choices: ['A', 'B', 'C'], answer: 'B', explanation: 'Test why.' },
    { type: 'tf', level: 'hard', prompt: 'Test AI TF?', answer: 'true' },
  ] }))
  await ai.getByRole('button', { name: /Read answer/ }).click()
  await ai.getByRole('button', { name: 'Add 2 questions' }).click()
  await page.getByTestId('learning-ai-done').getByRole('button', { name: 'Open question bank' }).click()
  const qs = (await stored()).learning.questions.filter((q) => q.prompt.startsWith('Test AI'))
  assert.deepEqual(qs.map((q) => [q.type, q.answer, q.level]), [['mcq', 1, 'easy'], ['tf', true, 'hard']])

  // Explain a missed exam question; the explanation becomes a new note.
  await openExamsPage()
  await page.getByRole('tab', { name: /^Results/ }).click()
  await page.getByRole('row').filter({ hasText: 'Test exam one' }).filter({ hasText: '75%' }).first().getByRole('button', { name: 'Test exam one' }).click()
  await page.getByTestId('learning-result').getByTestId('learning-ask-claude').click()
  assert.match(await page.getByTestId('learning-ai-request').inputValue(), /questions I got wrong[\s\S]*My answer: False[\s\S]*Correct answer: True/)
  await ai.getByRole('button', { name: /Next: paste answer/ }).click()
  await ai.getByLabel('Claude’s answer').fill('## Test AI heading\nTest AI explanation with **bold**.')
  await ai.getByRole('button', { name: /Read answer/ }).click()
  await page.getByTestId('learning-ai-preview').getByText('Test AI heading').waitFor()
  await ai.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByTestId('learning-note').getByRole('heading', { name: /Explained — Test exam one/ }).waitFor()
  assert.match(await page.getByTestId('learning-note').innerText(), /From Claude[\s\S]*Test AI heading[\s\S]*Test AI explanation/)

  // Phone: the window is a bottom panel with the steps.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.getByTestId('learning-note').getByTestId('learning-ask-claude').click()
    await page.getByRole('menuitem', { name: /Study guide/ }).click()
    await page.getByRole('link', { name: /Open claude.ai/ }).waitFor()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scrolling')
    await page.screenshot({ path: `${OUT}/119-ai-phone.png` })
    await page.keyboard.press('Escape')
  } finally {
    await deskAgain()
  }

  // Put the data back as it was.
  await page.evaluate((x) => localStorage.setItem('premium-planner:data', JSON.stringify(x)), before)
  await page.reload()
})

await step('+ New menu (Step 83): seven choices; each opens its page with the add form showing; Esc closes; phone bottom panel', async () => {
  const newButton = page.locator('.topnav').getByRole('button', { name: 'New', exact: true })
  const menu = page.getByRole('menu', { name: 'Add new' })
  const pick = async (name) => {
    await newButton.click()
    await menu.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click()
  }
  await newButton.click()
  assert.equal(await newButton.getAttribute('aria-expanded'), 'true')
  assert.deepEqual(
    await menu.getByRole('menuitem').locator('b').allTextContents(),
    ['Task', 'Note', 'Important date', 'Habit', 'Routine', 'Transaction', 'Bill', 'Trip', 'Health log', 'Book', 'Recipe'],
  )
  // Step 122: grouped under Planner, Money and Life headings.
  assert.deepEqual(await menu.locator('.new-menu-heading').allTextContents(), ['Planner', 'Money', 'Life'])
  // The first choice has the focus; arrow keys move, Esc closes without adding anything.
  await page.waitForFunction(() => document.activeElement?.textContent?.startsWith('Task'))
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => document.activeElement?.textContent?.startsWith('Note'))
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' })

  await pick('Task')
  await page.getByRole('dialog').getByPlaceholder('What needs to get done?').waitFor()
  await page.keyboard.press('Escape')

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
})

await step('Year in review (Step 134): six numbers from your data, area cards, a saved reflection, the Home line, phone rows', async () => {
  await deskAgain()
  const now = new Date()
  const year = now.getFullYear()
  await goTo('Year in review')
  await page.getByRole('heading', { name: `Your ${year} in review`, level: 1 }).waitFor()

  // The six numbers come from what the app holds: tasks done this year match the saved tasks.
  const data = await stored()
  const doneThisYear = data.tasks.filter((t) => t.completed && t.completedAt && new Date(t.completedAt).getFullYear() === year).length
  const band = page.getByTestId('yr-band')
  assert.equal(await band.locator('[data-testid^="yr-six-"]').count(), 6)
  assert.equal((await page.getByTestId('yr-six-tasks').locator('dd').innerText()).replace(/,/g, ''), String(doneThisYear))
  const booksThisYear = data.books.items.filter((b) => b.status === 'finished' && b.finishedOn?.startsWith(String(year))).length
  assert.equal(await page.getByTestId('yr-six-books').locator('dd').innerText(), String(booksThisYear))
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
  assert.equal(saved.version, 36)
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

  // From Dec 15 to Jan 15, Home says the review is ready and links to it.
  const md = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  if (md >= '12-15' || md <= '01-15') {
    await nav('Dashboard')
    await (await need(page, 'review-')).getByRole('button', { name: /^See it/ }).click()
    await page.getByRole('heading', { name: /in review$/, level: 1 }).waitFor()
  }

  // Phone: a curved band with four numbers, and a row per area that opens it.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await phoneGo(page, 'Year in review')
    await page.getByTestId('yr-band').waitFor()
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
  await page.getByTestId('lt-chip-learning').click()
  const learning = await rows.count()
  assert.ok(learning <= before)
  for (const t of await rows.allInnerTexts()) assert.match(t, /Book|Exam|Finished|Passed/)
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
  assert.equal(saved.version, 36)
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

  // A finished book opens the Books page.
  await page.getByTestId('lt-chip-learning').click()
  const book = rows.filter({ hasText: /^.*Finished/ }).first()
  if (await book.count()) {
    await book.click()
    await page.getByTestId('books-subtitle').waitFor()
    await goTo('Year in review')
    await page.getByRole('tab', { name: 'Timeline' }).click()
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

await step('Scores (Step 147): goals and groups from a plan, Log score on a course item ticks it, a full test, official results and jobs, review links, edit and delete, phone', async () => {
  const plan = {
    kind: 'premium-planner-learning-plan',
    version: 1,
    category: { name: 'Test Prep' },
    subject: { name: 'Test Score Exam' },
    topics: [
      { key: 'v', name: 'Test Vocab' },
      { key: 'm', name: 'Test Maths' },
      { key: 'ms', name: 'Test Shapes', parent: 'm' },
      { key: 't', name: 'Test Tools' },
    ],
    notes: [{ key: 'sn', title: 'Test shapes notes', topic: 'ms', blocks: [{ type: 'h2', text: 'Area and volume' }, { type: 'text', text: 'Made-up notes.' }] }],
    course: {
      name: 'Test Score Plan',
      modules: [{ title: 'Week 1 · Test shapes', items: [{ kind: 'deck', topic: 'ms' }, { kind: 'other', label: "Book's 20 practice questions: do them in the book" }, { kind: 'score', label: 'Test full practice test', scoreKind: 'full' }] }],
    },
    scoreGoals: [{ topic: 'v', pct: 85 }, { topic: 'm', pct: 85 }, { topic: 't', pct: 75 }],
    scoreGroups: [{ name: 'Test core', topics: ['v', 'm'] }],
  }
  await openSettings('Import')
  await page.getByLabel('Kind of file').selectOption('learning')
  await page.getByTestId('plan-import-input').setInputFiles({ name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(plan)) })
  await page.getByRole('dialog').getByRole('button', { name: 'Import plan' }).click()
  await page.getByText(/Learning plan imported: Test Score Exam/).waitFor()
  let saved = (await stored()).learning
  assert.equal(saved.scoreGoals.length, 3)
  assert.equal(saved.scoreGroups[0].name, 'Test core')

  // The course item "Book's 20 practice questions" gets a Log score button that opens the window filled in.
  await goTo('Learning')
  await openPlan('Test Score Exam', 'Test Score Plan')
  const cv = page.getByTestId('learning-course')
  await cv.getByTestId('learning-log-score').first().click()
  let dlg = page.getByRole('dialog', { name: 'Log a score' })
  assert.equal(await dlg.getByLabel('Number of questions').inputValue(), '20')
  assert.equal(await dlg.getByLabel('What').inputValue(), "Book's 20 practice questions")
  assert.match(await dlg.getByLabel('Topic').locator('option:checked').textContent(), /Test Shapes/) // from the week's deck
  await dlg.getByLabel('Right answers').fill('16')
  await dlg.getByRole('button', { name: '＋ Add a group' }).click()
  await dlg.getByLabel('Group 1 name').fill('Area & volume')
  await dlg.getByLabel('Group 1 questions').fill('8')
  await dlg.getByLabel('Group 1 missed').fill('4')
  assert.match(await dlg.textContent(), /Saving ticks .*\(80% ≥ pass mark 70%\)/)
  await page.screenshot({ path: `${OUT}/147-log-score.png` })
  await dlg.getByRole('button', { name: 'Save score' }).click()
  await dlg.waitFor({ state: 'detached' })
  const item = cv.locator('.lc-cr-it').filter({ hasText: "Book's 20 practice questions" })
  assert.match(await item.textContent(), /best 80% · ticks at 70%/)
  assert.equal(await item.locator('.lc-cr-ck').getAttribute('aria-pressed'), 'true')

  // The full-test item opens the window on Book full test, with the subtests from the goals and groups.
  await cv.getByTestId('learning-log-score').nth(1).click()
  dlg = page.getByRole('dialog', { name: 'Log a score' })
  assert.equal(await dlg.getByRole('button', { name: 'Book full test' }).getAttribute('aria-pressed'), 'true')
  for (const [i, right, total] of [[1, 30, 35], [2, 18, 25], [3, 10, 20]]) {
    await dlg.getByLabel(`Subtest ${i} right`).fill(String(right))
    await dlg.getByLabel(`Subtest ${i} questions`).fill(String(total))
  }
  await dlg.getByRole('button', { name: 'Save score' }).click()
  await dlg.waitFor({ state: 'detached' })
  saved = (await stored()).learning
  assert.deepEqual(saved.scores.map((s) => [s.kind, s.right, s.total]), [['chapter', 16, 20], ['full', 58, 80]])

  // Step 152: scores live on Progress — the goal table in its group, recent activity, review links and the summary.
  await page.getByTestId('learning-index-progress').click()
  const sc = page.getByTestId('learning-analytics')
  const rowsOf = async () => (await sc.getByTestId('learning-goal-row').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim())
  const rows = await rowsOf()
  assert.match(rows[0], /Test Vocab.*86%.*86%.*85%.*Met/)
  assert.match(rows[1], /Test Maths.*72%.*80%.*85%.*13 to go/) // latest is the full test's 18 of 25
  assert.match(rows[2], /Test Tools.*50%.*75%.*25 to go/)
  // Step 150: the trend line opens under a topic's row when you click it, and closes again.
  assert.equal(await sc.getByTestId('learning-goal-trend').count(), 0)
  await sc.getByTestId('learning-goal-row').nth(1).click()
  const trend = sc.getByTestId('learning-goal-trend')
  await trend.locator('.lc-sc-trend').waitFor()
  assert.match(await trend.textContent(), /72%.*Test full practice test/)
  await sc.getByTestId('learning-goal-row').nth(1).click()
  await trend.waitFor({ state: 'detached' })
  const sumText = await sc.getByTestId('learning-progress-summary').textContent()
  assert.match(sumText, /Your Test core average is 79% against a 85% goal — Test Vocab is there, Test Maths needs the most work/, sumText)
  assert.equal(await sc.getByTestId('learning-activity-row').filter({ hasText: /Test full practice test|Book's 20 practice questions/ }).count(), 2)
  const review = page.getByTestId('learning-review-next')
  assert.match(await review.textContent(), /Area & volume.*4 of 8 missed/)
  await page.screenshot({ path: `${OUT}/147-scores.png`, fullPage: true })
  await review.getByRole('button', { name: 'Test shapes notes › Area and volume' }).click()
  await page.getByTestId('learning-note').waitFor()
  await page.getByTestId('learning-index-progress').click()

  // Official results and a job target: the side shows what's short.
  await page.getByRole('button', { name: '＋ Add official results' }).click()
  dlg = page.getByRole('dialog', { name: 'Official results' })
  await dlg.getByLabel('Headline score', { exact: true }).fill('72')
  await dlg.getByLabel('Line scores 1 name').fill('gt')
  await dlg.getByLabel('Line scores 1 score').fill('104')
  await dlg.getByLabel('Job 1 name').fill('Test job one')
  await dlg.getByLabel('Job 1 minimums').fill('GT 107')
  await dlg.getByLabel('Job 2 name').fill('Test job two')
  await dlg.getByLabel('Job 2 minimums').fill('GT 100')
  assert.match(await dlg.textContent(), /Short: GT 3.*Meets \(\+4\)/)
  await dlg.getByRole('button', { name: 'Save' }).click()
  await dlg.waitFor({ state: 'detached' })
  assert.match(await page.getByTestId('learning-jobs').textContent(), /Test job one.*GT −3.*Test job two.*Meets \+4/)
  assert.match(await page.getByTestId('learning-official').textContent(), /Percentile72/)

  // Goals: change one goal; the table follows.
  await sc.getByRole('button', { name: 'Goals' }).click()
  dlg = page.getByRole('dialog', { name: 'Score goals' })
  await dlg.getByLabel('Goal for Test Tools').fill('50')
  await dlg.getByRole('button', { name: 'Save goals' }).click()
  await dlg.waitFor({ state: 'detached' })
  assert.match((await rowsOf())[2], /Test Tools.*50%.*Met/)

  // An outside test logged from the tab, then edited and deleted from the history.
  await sc.getByRole('button', { name: '＋ Log a score' }).click()
  dlg = page.getByRole('dialog', { name: 'Log a score' })
  await dlg.getByRole('button', { name: 'Outside test' }).click()
  await dlg.getByLabel('What').fill('Test website quiz')
  await dlg.getByLabel('Topic').selectOption({ label: (await dlg.getByLabel('Topic').locator('option', { hasText: 'Test Vocab' }).textContent()).trim() })
  await dlg.getByLabel('Right answers').fill('9')
  await dlg.getByLabel('Number of questions').fill('8')
  await dlg.getByRole('button', { name: 'Save score' }).click()
  await dlg.getByText('Right answers must be between 0 and 8.').waitFor()
  await dlg.getByLabel('Right answers').fill('6')
  await dlg.getByRole('button', { name: 'Save score' }).click()
  await dlg.waitFor({ state: 'detached' })
  assert.match((await rowsOf())[0], /Test Vocab.*75%.*86%.*10 to go/)
  await sc.getByTestId('learning-activity').getByRole('button', { name: /^Test website quiz/ }).click()
  dlg = page.getByRole('dialog', { name: 'Edit score' })
  await dlg.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('dialog', { name: 'Delete this score?' }).getByRole('button', { name: 'Delete' }).click()
  await dlg.waitFor({ state: 'detached' })
  assert.equal((await stored()).learning.scores.length, 2)

  // Analytics counts the book scores (drawn as hollow diamonds) and lists the topic under its goal.
  await page.getByTestId('learning-more-charts').locator('summary').click()
  assert.ok((await page.getByTestId('learning-memory-chart').locator('.lc-an-book').count()) >= 2)

  // Phone: Progress is one column with the goals, official results and jobs; nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await phoneGo(page, 'Learning')
    await page.getByRole('tab', { name: 'Progress', exact: true }).click()
    await page.getByTestId('learning-analytics').waitFor()
    assert.equal(await page.getByTestId('learning-goal-row').count(), 3)
    await page.getByTestId('learning-jobs').waitFor()
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    assert.equal(wide, false)
    await page.screenshot({ path: `${OUT}/147-scores-phone.png` })
  } finally {
    await deskAgain()
  }

  // Tidy up: delete the course.
  await goTo('Learning')
  await openPlan('Test Score Exam', 'Test Score Plan')
  await cv.getByRole('button', { name: 'Delete course' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  await page.getByTestId('learning-subject').waitFor()
  {
    const l = (await stored()).learning
    const ids = new Set(l.courses.map((c) => c.id))
    assert.equal(l.scores.every((s) => !s.itemRef || ids.has(s.itemRef.courseId)), true) // links to the deleted course are dropped
  }
})

await step('Forms ask first (Step 195): a form with typing in it asks before Escape, a tap outside or Back closes it, and covers the top bar', async () => {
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
  await page.screenshot({ path: `${OUT}/195-form-asks.png` })
  await ask.getByRole('button', { name: 'Discard' }).click()
  await title.waitFor({ state: 'detached' })
  // Nothing typed, or typed and taken out again: it closes at once.
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await title.fill('x')
  await title.fill('')
  await page.keyboard.press('Escape')
  await title.waitFor({ state: 'detached' })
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
